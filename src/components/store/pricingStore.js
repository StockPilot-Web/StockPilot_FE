import { create } from 'zustand';
import { apiClient } from '../../lib/apiClient';
import { QUERY_STALE_TIME, queryClient, queryKeys } from '../../lib/queryClient';
import { useAuthStore } from './authStore';
import { captureSyncScope, emitDomainChange } from '../../lib/syncBus';

const PRICING_PAGE_SIZE = 500;

let pricingFetchSeq = 0;
let delayedPricingSyncTimer = null;

const scheduleDelayedPricingSync = (delayMs = 1200) => {
  if (typeof window === 'undefined') return;
  const scheduledSession = getPricingSessionKey(useAuthStore.getState());
  if (!scheduledSession) return;
  if (delayedPricingSyncTimer) {
    clearTimeout(delayedPricingSyncTimer);
  }
  delayedPricingSyncTimer = setTimeout(() => {
    delayedPricingSyncTimer = null;
    const authState = useAuthStore.getState();
    if (getPricingSessionKey(authState) !== scheduledSession) return;
    // Backend DecisionRecomputeQueue has a 500ms debounce before updating alerts & pricing in DB,
    // so re-emit alerts + pricing + dashboard after it settles to keep Zero-F5 in sync.
    emitDomainChange(['pricing', 'alerts', 'dashboard'], {
      storeId: authState?.user?.storeId,
      userId: authState?.user?.id,
    });
  }, delayMs);
};

// The automatic first calculation runs at most once per authenticated user/store session.
const getPricingSessionKey = (authState) => {
  const userId = authState?.user?.id;
  const storeId = authState?.user?.storeId;
  if (userId == null || storeId == null) return null;
  return `${userId}:${storeId}`;
};

let autoRecalcSessionKey = getPricingSessionKey(useAuthStore.getState());
let autoRecalcTried = false;
let autoRecalcInFlight = false;

const syncAutoRecalcSession = () => {
  const sessionKey = getPricingSessionKey(useAuthStore.getState());
  if (sessionKey !== autoRecalcSessionKey) {
    autoRecalcSessionKey = sessionKey;
    autoRecalcTried = false;
    autoRecalcInFlight = false;
  }
  return sessionKey;
};

const extractPricingItems = (response) => {
  const payload = response?.data?.data || response?.data || [];
  return Array.isArray(payload) ? payload : [];
};

const fetchAllPricingPages = async () => {
  const firstResponse = await apiClient.get('/pricing', {
    params: { page: 1, limit: PRICING_PAGE_SIZE },
  });
  const firstItems = extractPricingItems(firstResponse);
  const totalPages = Number(firstResponse.data?.pagination?.totalPages);

  if (!Number.isSafeInteger(totalPages) || totalPages <= 1) {
    return firstItems;
  }

  const remainingResponses = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      apiClient.get('/pricing', {
        params: { page: index + 2, limit: PRICING_PAGE_SIZE },
      })
    )
  );

  return firstItems.concat(...remainingResponses.map(extractPricingItems));
};

const fetchPricingSnapshot = async () => {
  const [recommendationsResult, historyResult] = await Promise.allSettled([
    fetchAllPricingPages(),
    apiClient.get('/pricing/history'),
  ]);
  const extractErr = (reason, fallback) =>
    reason?.response?.data?.error?.message || reason?.message || fallback;
  const errors = [
    recommendationsResult.status === 'rejected'
      ? `Đề xuất giá (/pricing): ${extractErr(recommendationsResult.reason, 'Lỗi kết nối')}`
      : null,
    historyResult.status === 'rejected'
      ? `Lịch sử giá (/pricing/history): ${extractErr(historyResult.reason, 'Lỗi kết nối')}`
      : null,
  ].filter(Boolean);

  if (errors.length > 0) {
    throw new Error(errors.join(' | '));
  }

  return {
    recommendations: recommendationsResult.value,
    history: historyResult.value.data?.data || [],
    errors: [],
  };
};

const PRICING_FACTOR_META = {
  SLOW_MOVING: { category: 'Tồn kho & Luân chuyển', name: 'Hàng chậm luân chuyển' },
  DEAD_STOCK_WARNING: { category: 'Tồn kho & Ứ đọng', name: 'Cảnh báo hàng ứ đọng' },
  DEAD_STOCK_CRITICAL: { category: 'Tồn kho & Ứ đọng', name: 'Hàng ứ đọng nghiêm trọng' },
  OVERSTOCK_RISK: { category: 'Tồn kho dư thừa', name: 'Rủi ro tồn kho cao' },
  PRICE_FLOOR_GUARD: { category: 'Bảo vệ biên lợi nhuận', name: 'Yếu tố bảo vệ giá sàn' },
  TREND_STRONG_DOWN: { category: 'Xu hướng nhu cầu', name: 'Nhu cầu giảm mạnh' },
  TREND_DOWN: { category: 'Xu hướng nhu cầu', name: 'Nhu cầu giảm' },
  TREND_UP: { category: 'Xu hướng nhu cầu', name: 'Nhu cầu tăng' },
  HIGH_DEMAND_LOW_STOCK: { category: 'Cung – Cầu & Tồn kho', name: 'Nhu cầu cao – Tồn kho thấp' },
  SELLING_AT_LOSS: { category: 'Biên lợi nhuận', name: 'Đang bán dưới giá vốn' },
  BELOW_MINIMUM_MARGIN: { category: 'Biên lợi nhuận', name: 'Dưới biên lợi nhuận tối thiểu' },
  INSUFFICIENT_DATA: { category: 'Độ tin cậy dữ liệu', name: 'Chưa đủ dữ liệu lịch sử' },
  LOW_CONFIDENCE: { category: 'Độ tin cậy dữ liệu', name: 'Độ tin cậy dữ liệu thấp' },
};

export function normalizePricingFactor(rawFactor) {
  const factor = rawFactor && typeof rawFactor === 'object' ? rawFactor : {};
  const code = factor.code || '';
  const meta = PRICING_FACTOR_META[code];

  return {
    code,
    category: factor.category || meta?.category || 'Yếu tố định giá',
    name: factor.name || meta?.name || code || 'Yếu tố định giá',
    detail: factor.detail || factor.label || '',
    impact: factor.impact ?? '',
    value: factor.value ?? null,
  };
}

export const usePricingStore = create((set, get) => ({
  recommendations: [],
  history: [],
  isLoading: false,
  lastFetchedAt: 0,
  error: null,

  getPendingCount: () => {
    return get().recommendations.filter((r) => r.status?.toLowerCase() === 'pending').length;
  },

  fetchRecommendations: async (options = {}) => {
    const { silent = false, force = false } = options;
    const sessionKey = syncAutoRecalcSession();
    const seq = ++pricingFetchSeq;
    const queryKey = queryKeys.pricing.data({ pageSize: PRICING_PAGE_SIZE });
    const hasData = get().recommendations.length > 0 || get().history.length > 0;
    const hasCachedSnapshot = queryClient.getQueryData(queryKey) !== undefined;
    if (!silent && !hasData && !hasCachedSnapshot) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const snapshot = await queryClient.fetchQuery({
        queryKey,
        queryFn: fetchPricingSnapshot,
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== pricingFetchSeq) return false;

      const recommendationsFetched = snapshot.recommendations !== null;
      const historyFetched = snapshot.history !== null;
      const failedParts = snapshot.errors || [];

      let mapped = [];
      if (recommendationsFetched) {
        const items = snapshot.recommendations;

        mapped = items.map((item) => {
          const reason = item.reasonJson || {};
          const currentPrice = Number(item.currentPrice || 0);
          const suggestedPrice = Number(item.recommendedPrice || 0);
          const costPrice = Number(item.stockItem?.costPrice ?? reason.costPrice ?? 0);
          const factors = Array.isArray(reason.factors)
            ? reason.factors.map(normalizePricingFactor)
            : [];

          return {
            id: item.id,
            productId: item.stockItemId || item.stockItem?.id,
            productName: item.stockItem?.name || item.stockItem?.product?.name || `Mã hàng #${item.stockItemId}`,
            sku: item.stockItem?.sku || `SP-${item.stockItemId}`,
            category: item.stockItem?.product?.category?.name || item.stockItem?.category || 'Chung',
            currentPrice,
            costPrice,
            suggestedPrice,
            minPrice: Number(reason.minimumPrice || costPrice),
            action: item.action || 'MAINTAIN',
            priceDiff: suggestedPrice - currentPrice,
            pctDiff: currentPrice > 0 ? Number((((suggestedPrice - currentPrice) / currentPrice) * 100).toFixed(1)) : 0,
            marginBefore: currentPrice > 0
              ? (() => {
                  const raw = ((currentPrice - costPrice) / currentPrice) * 100;
                  return costPrice > 0 && raw >= 99.95 ? 99.9 : Number(raw.toFixed(1));
                })()
              : 0,
            marginAfter: suggestedPrice > 0
              ? (() => {
                  const raw = ((suggestedPrice - costPrice) / suggestedPrice) * 100;
                  return costPrice > 0 && raw >= 99.95 ? 99.9 : Number(raw.toFixed(1));
                })()
              : 0,
            confidence: Math.round(Number(item.confidence || 100)),
            status: String(item.status || 'PENDING').toLowerCase(),
            engineVersion: item.engineVersion || 'DecisionEngine',
            createdAt: item.createdAt || new Date().toISOString(),
            reasonSummary: factors[0]?.detail || factors[0]?.name || 'Đề xuất tối ưu giá từ thuật toán định giá kho hàng.',
            factors,
          };
        });
      }

      let history = [];
      if (historyFetched) {
        const hItems = snapshot.history;
        history = hItems.map((h) => {
          const src = String(h.source || '').toUpperCase();
          const reasonStr = String(h.reason || '');
          let decision = 'accepted';
          if (src === 'RECOMMENDATION_REJECT' || reasonStr.toLowerCase().includes('reject')) {
            decision = 'rejected';
          } else if (
            src === 'RECOMMENDATION_MODIFY' ||
            src === 'MANUAL_UPDATE' ||
            reasonStr.toLowerCase().includes('modified')
          ) {
            decision = 'modified';
          }
          return {
            id: h.id,
            recommendationId: h.recommendationId,
            productName: h.stockItem?.name || `Mã hàng #${h.stockItemId}`,
            sku: h.stockItem?.sku || '',
            oldPrice: Number(h.oldPrice),
            newPrice: Number(h.newPrice),
            action: Number(h.newPrice) > Number(h.oldPrice) ? 'TĂNG_GIÁ' : 'GIẢM_GIÁ',
            decision,
            decidedAt: h.changedAt,
            decidedBy: h.changedBy?.fullName || h.changedBy?.email || 'Chủ shop',
            reason: h.reason || 'Cập nhật giá theo đề xuất hệ thống.',
          };
        });
      }

      set({
        recommendations: recommendationsFetched ? mapped : get().recommendations,
        history: historyFetched ? history : get().history,
        isLoading: false,
        lastFetchedAt: Date.now(),
        error: failedParts.length ? failedParts.join(' | ') : null,
      });

      // If there are no current pending recommendations, trigger one calculation. This also refreshes
      // pending rows created by an older decision-engine version after a pricing formula changes.
      // The session guard prevents a store with nothing to suggest from recalculating on every refresh.
      const hasPendingRecommendations = mapped.some((item) => item.status === 'pending');
      if (
        sessionKey &&
        getPricingSessionKey(useAuthStore.getState()) === sessionKey &&
        recommendationsFetched &&
        !hasPendingRecommendations &&
        !get().isCalculating &&
        !autoRecalcTried &&
        !autoRecalcInFlight
      ) {
        autoRecalcInFlight = true;
        void get()
          .triggerRecalculate({ background: true, sessionKey })
          .then((succeeded) => {
            if (succeeded && getPricingSessionKey(useAuthStore.getState()) === sessionKey) {
              autoRecalcTried = true;
            }
          })
          .catch(() => {})
          .finally(() => {
            if (getPricingSessionKey(useAuthStore.getState()) === sessionKey) {
              autoRecalcInFlight = false;
            }
          });
      }
      return recommendationsFetched;
    } catch (err) {
      if (seq !== pricingFetchSeq) return false;
      console.warn('Could not fetch pricing recommendations from backend:', err?.message);
      set({ isLoading: false, error: err?.response?.data?.error?.message || err?.message || 'Lỗi tải đề xuất giá' });
      return false;
    }
  },

  acceptRecommendation: async (id) => {
    const scope = captureSyncScope();
    try {
      await apiClient.post(`/pricing/${id}/accept`, { applyToStockItem: true });
      set((state) => ({
        recommendations: state.recommendations.map((r) =>
          r.id === id ? { ...r, status: 'accepted', decidedAt: new Date().toISOString() } : r
        ),
      }));
      emitDomainChange(['pricing', 'products', 'alerts', 'dashboard'], scope);
      scheduleDelayedPricingSync(1200);
    } catch (err) {
      console.error('Error accepting recommendation:', err);
      throw err;
    }
  },

  rejectRecommendation: async (id, reason = '') => {
    const scope = captureSyncScope();
    try {
      await apiClient.post(`/pricing/${id}/reject`, { reason });
      set((state) => ({
        recommendations: state.recommendations.map((r) =>
          r.id === id ? { ...r, status: 'rejected', rejectReason: reason, decidedAt: new Date().toISOString() } : r
        ),
      }));
      emitDomainChange(['pricing', 'products', 'alerts', 'dashboard'], scope);
      scheduleDelayedPricingSync(1200);
    } catch (err) {
      console.error('Error rejecting recommendation:', err);
      throw err;
    }
  },

  modifyRecommendation: async (id, customPrice, overrideMinMargin = false, reason = '') => {
    const scope = captureSyncScope();
    try {
      await apiClient.post(`/pricing/${id}/modify`, {
        customPrice: Number(customPrice),
        overrideMinMargin,
        reason,
      });
      set((state) => ({
        recommendations: state.recommendations.map((r) =>
          r.id === id
            ? {
                ...r,
                status: 'modified',
                finalPrice: customPrice,
                modifyReason: reason,
                decidedAt: new Date().toISOString(),
              }
            : r
        ),
      }));
      emitDomainChange(['pricing', 'products', 'alerts', 'dashboard'], scope);
      scheduleDelayedPricingSync(1200);
    } catch (err) {
      console.error('Error modifying recommendation:', err);
      throw err;
    }
  },

  triggerRecalculate: async (options = {}) => {
    const expectedSessionKey = options.sessionKey || null;
    if (!options.background) {
      set({ isLoading: true });
    }
    set({ isCalculating: true });
    try {
      let afterId = null;
      let pages = 0;
      do {
        if (expectedSessionKey && getPricingSessionKey(useAuthStore.getState()) !== expectedSessionKey) {
          return false;
        }
        const res = await apiClient.post(
          '/decision-engine/recalculate',
          afterId ? { afterId } : {}
        );
        afterId = res?.data?.data?.nextCursor ?? null;
        pages += 1;
      } while (afterId && pages < 50);
      if (expectedSessionKey && getPricingSessionKey(useAuthStore.getState()) !== expectedSessionKey) {
        return false;
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.pricing.all(), refetchType: 'none' });
      const fetchSucceeded = await get().fetchRecommendations({ silent: Boolean(options.background), force: true });
      // No product-change broadcast here: recalculating suggestions changes no product, and the
      // broadcast made the sidebar refetch → auto-recalculate → broadcast again (an endless loop
      // that kept reloading the POS product grid).
      return fetchSucceeded === true;
    } catch (err) {
      console.error('Error recalculating pricing engine:', err);
      // Background refreshes stay silent; a user-triggered recalculation must see the failure.
      if (!options.background) throw err;
      return false;
    } finally {
      if (!expectedSessionKey || getPricingSessionKey(useAuthStore.getState()) === expectedSessionKey) {
        set({ isLoading: false, isCalculating: false });
      }
    }
  },

  resetRecommendations: () => {
    return get().triggerRecalculate();
  },
}));

useAuthStore.subscribe((state, previousState) => {
  const nextSessionKey = getPricingSessionKey(state);
  const previousSessionKey = getPricingSessionKey(previousState);
  if (nextSessionKey === previousSessionKey) return;

  autoRecalcSessionKey = nextSessionKey;
  autoRecalcTried = false;
  autoRecalcInFlight = false;
  if (delayedPricingSyncTimer) {
    clearTimeout(delayedPricingSyncTimer);
    delayedPricingSyncTimer = null;
  }
  pricingFetchSeq += 1;
  usePricingStore.setState({
    recommendations: [],
    history: [],
    isLoading: false,
    isCalculating: false,
    lastFetchedAt: 0,
    error: null,
  });
});

if (typeof window !== 'undefined') {
  window.addEventListener('stockpilot_pricing_sync', () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.pricing.all(), refetchType: 'none' });
    usePricingStore.getState().fetchRecommendations({ silent: true, force: true }).catch(() => {});
    scheduleDelayedPricingSync(1200);
  });
}
