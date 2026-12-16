/**
 * alertsStore.js — lấy cảnh báo từ backend API thật và đồng bộ với Decision Engine.
 */
import { create } from 'zustand';
import {
  apiGetAlerts,
  apiGetAlertStats,
  apiAcknowledgeAlert,
  apiResolveAlert,
  apiRecalculateAlerts,
} from '../../services/inventoryService';
import { useAuthStore } from './authStore';
import { QUERY_STALE_TIME, queryClient, queryKeys } from '../../lib/queryClient';
import { captureSyncScope, emitDomainChange } from '../../lib/syncBus';
import { canRunDecisionEngine } from '../../config/permissions.config';

const mayRunEngine = () => canRunDecisionEngine(useAuthStore.getState().user?.role);

let alertsFetchSeq = 0;
let alertsRecalculateInFlight = null;
let alertsAutoRecalcSessionKey = null;
let alertsAutoRecalcTried = false;

const getAlertsSessionKey = (authState) => {
  const userId = authState?.user?.id;
  const storeId = authState?.user?.storeId;
  return userId == null || storeId == null ? null : `${userId}:${storeId}`;
};

const syncAlertsSession = () => {
  const sessionKey = getAlertsSessionKey(useAuthStore.getState());
  if (sessionKey !== alertsAutoRecalcSessionKey) {
    alertsAutoRecalcSessionKey = sessionKey;
    alertsAutoRecalcTried = false;
  }
  return sessionKey;
};

const normalizeAlertParams = ({ page = 1, limit = 50, status = '', type = '' } = {}) => ({
  page,
  limit,
  status: status || '',
  type: type || '',
});

const fetchAlertsSnapshot = async (params) => {
  const [alertsResult, statsResult] = await Promise.allSettled([
    apiGetAlerts(params),
    apiGetAlertStats(),
  ]);
  const extractErr = (reason, fallback) =>
    reason?.response?.data?.error?.message || reason?.message || fallback;
  const raw = alertsResult.status === 'fulfilled' ? alertsResult.value : null;
  const errors = [
    alertsResult.status === 'rejected'
      ? extractErr(alertsResult.reason, 'Không thể tải danh sách cảnh báo')
      : null,
    statsResult.status === 'rejected'
      ? extractErr(statsResult.reason, 'Không tải được thống kê cảnh báo')
      : null,
  ].filter(Boolean);

  if (errors.length > 0) {
    throw new Error(errors.join(' | '));
  }

  return {
    alerts: Array.isArray(raw) ? raw : (raw.items || raw.data || []),
    stats: statsResult.value || null,
    errors: [],
  };
};

export const useAlertsStore = create((set, get) => ({
  alerts: [],
  stats: {
    criticalCount: 0,
    warningCount: 0,
    infoCount: 0,
    openCount: 0,
    acknowledgedCount: 0,
    resolvedCount: 0,
    totalCount: 0,
    activeCount: 0,
  },
  isLoading: false,
  isRecalculating: false,
  lastFetchedAt: 0,
  error: null,

  fetchAlerts: async (params = {}) => {
    const { silent = false, force = false, ...rawApiParams } = params;
    const apiParams = normalizeAlertParams(rawApiParams);
    const sessionKey = syncAlertsSession();
    const seq = ++alertsFetchSeq;
    const hasData = get().alerts.length > 0;
    const queryKey = queryKeys.alerts.list(apiParams);
    const hasCachedData = queryClient.getQueryData(queryKey) !== undefined;
    if (!silent && !hasData && !hasCachedData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const snapshot = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => fetchAlertsSnapshot(apiParams),
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== alertsFetchSeq || syncAlertsSession() !== sessionKey) return;

      const items = snapshot.alerts;
      const stats = snapshot.stats || get().stats;

      set({
        alerts: items,
        stats,
        isLoading: false,
        lastFetchedAt: Date.now(),
        error: snapshot.errors.length ? snapshot.errors.join(' | ') : null,
      });

      // Only attempt the initial empty-state calculation once per session. The in-flight guard
      // prevents a zero-alert response from recursively scheduling itself.
      if (
        sessionKey &&
        items.length === 0 &&
        !alertsAutoRecalcTried &&
        !alertsRecalculateInFlight &&
        mayRunEngine()
      ) {
        void get()
          .recalculate({ background: true })
          .then((succeeded) => {
            if (succeeded && getAlertsSessionKey(useAuthStore.getState()) === sessionKey) {
              alertsAutoRecalcTried = true;
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      if (seq !== alertsFetchSeq || syncAlertsSession() !== sessionKey) return;
      set({ error: err?.response?.data?.error?.message || err?.message || 'Lỗi tải cảnh báo', isLoading: false });
    }
  },

  // Trigger Decision Engine → tạo/cập nhật alerts → sau đó fetch lại. Trả về false nếu phân tích thất bại.
  recalculate: async (options = {}) => {
    if (!mayRunEngine()) return false;
    if (alertsRecalculateInFlight) return alertsRecalculateInFlight;

    const recalculateSessionKey = syncAlertsSession();
    set({ isRecalculating: true, error: options.background ? get().error : null });
    const recalculatePromise = (async () => {
      let analyzed = true;
      try {
        await apiRecalculateAlerts();
      } catch (err) {
        analyzed = false;
        console.warn('Recalculate warning:', err?.response?.data?.error?.message || err.message);
      }

      if (getAlertsSessionKey(useAuthStore.getState()) !== recalculateSessionKey) return false;
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all(), refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: queryKeys.pricing.all(), refetchType: 'none' });
      await get().fetchAlerts({ force: true, silent: true });
      return analyzed;
    })();
    alertsRecalculateInFlight = recalculatePromise;

    try {
      return await recalculatePromise;
    } catch (err) {
      set({ error: err?.response?.data?.error?.message || err?.message || 'Lỗi tải cảnh báo' });
      return false;
    } finally {
      if (alertsRecalculateInFlight === recalculatePromise) alertsRecalculateInFlight = null;
      if (getAlertsSessionKey(useAuthStore.getState()) === recalculateSessionKey) {
        set({ isRecalculating: false });
      }
    }
  },

  // acknowledgeAlert / resolveAlert ném lỗi API ra ngoài để trang báo đúng kết quả.
  acknowledgeAlert: async (id) => {
    const scope = captureSyncScope();
    const updated = await apiAcknowledgeAlert(id);
    set((state) => ({
      alerts: state.alerts.map((a) => (a.id === id ? { ...a, status: 'ACKNOWLEDGED', ...updated } : a)),
      stats: {
        ...state.stats,
        openCount: Math.max(0, state.stats.openCount - 1),
        acknowledgedCount: state.stats.acknowledgedCount + 1,
      },
    }));
    emitDomainChange(['alerts', 'pricing', 'dashboard'], scope);
  },

  resolveAlert: async (id) => {
    const scope = captureSyncScope();
    await apiResolveAlert(id);
    set((state) => {
      const wasOpen = state.alerts.find((a) => a.id === id)?.status === 'OPEN';
      return {
        alerts: state.alerts.filter((a) => a.id !== id),
        stats: {
          ...state.stats,
          openCount: wasOpen ? Math.max(0, state.stats.openCount - 1) : state.stats.openCount,
          acknowledgedCount: wasOpen ? state.stats.acknowledgedCount : Math.max(0, state.stats.acknowledgedCount - 1),
          resolvedCount: state.stats.resolvedCount + 1,
          activeCount: Math.max(0, state.stats.activeCount - 1),
        },
      };
    });
    emitDomainChange(['alerts', 'pricing', 'dashboard'], scope);
  },

  dismissAlert: (id) => {
    set((state) => ({ alerts: state.alerts.filter((a) => a.id !== id) }));
  },

  resetAlerts: () => {
    get().recalculate();
  },

  // Đếm từ /alerts/stats: danh sách chỉ là trang đầu (50 dòng, lẫn cả cảnh báo đã xử lý).
  getOpenCount: () => get().stats.openCount || 0,
}));

useAuthStore.subscribe((state, previousState) => {
  const nextSessionKey = getAlertsSessionKey(state);
  if (nextSessionKey === getAlertsSessionKey(previousState)) return;
  alertsFetchSeq += 1;
  alertsRecalculateInFlight = null;
  alertsAutoRecalcSessionKey = nextSessionKey;
  alertsAutoRecalcTried = false;
  useAlertsStore.setState({
    alerts: [],
    stats: {
      criticalCount: 0,
      warningCount: 0,
      infoCount: 0,
      openCount: 0,
      acknowledgedCount: 0,
      resolvedCount: 0,
      totalCount: 0,
      activeCount: 0,
    },
    isLoading: false,
    isRecalculating: false,
    lastFetchedAt: 0,
    error: null,
  });
});
