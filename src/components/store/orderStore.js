/**
 * orderStore.js — lấy dữ liệu từ backend API thật.
 */
import { create } from 'zustand';
import {
  apiGetOrders,
  apiCreateOrder,
  apiConfirmOrder,
  apiFulfillOrder,
  apiCancelOrder,
} from '../../services/orderService';
import { useProductStore, broadcastProductChange } from './productStore';
import { useInventoryStore } from './inventoryStore';
import { useAlertsStore } from './alertsStore';
import { usePricingStore } from './pricingStore';
import { useAuthStore } from './authStore';
import { QUERY_STALE_TIME, queryClient, queryKeys } from '../../lib/queryClient';
import { canRunDecisionEngine } from '../../config/permissions.config';

let ordersFetchSeq = 0;

const normalizeOrderParams = ({ page = 1, limit = 50, status = '', search = '', from = '', to = '' } = {}) => ({
  page,
  limit,
  status: status && status !== 'ALL' ? status : '',
  search: typeof search === 'string' ? search.trim() : '',
  from: from || '',
  to: to || '',
});

const getOrderSessionKey = (authState) => {
  const userId = authState?.user?.id;
  const storeId = authState?.user?.storeId;
  return userId == null || storeId == null ? null : `${userId}:${storeId}`;
};

function syncAfterOrderChange(set) {
  queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.pricing.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all(), refetchType: 'none' });
  useProductStore.setState({ lastFetchedAt: 0 });
  useAlertsStore.setState({ lastFetchedAt: 0 });
  usePricingStore.setState({ lastFetchedAt: 0 });

  const role = useAuthStore.getState().user?.role;
  const tasks = [
    useProductStore.getState().fetchProducts({ force: true }),
    useInventoryStore.getState().fetchBalances({ silent: true, force: true, throwOnError: true }),
    useInventoryStore.getState().fetchMovements({ silent: true, force: true, throwOnError: true }),
    useAlertsStore.getState().fetchAlerts({ silent: true, force: true }),
  ];
  if (canRunDecisionEngine(role)) {
    tasks.push(usePricingStore.getState().fetchRecommendations({ silent: true, force: true }));
  }

  Promise.allSettled(tasks).then((results) => {
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length > 0) {
      const msg = failed[0].reason?.response?.data?.error?.message || failed[0].reason?.message || 'Đồng bộ dữ liệu sau đơn hàng thất bại';
      console.warn('[orderStore.sync]', msg);
      set({ syncError: msg });
    } else {
      set({ syncError: null });
    }
  });
}

export const useOrderStore = create((set, get) => ({
  orders: [],
  pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
  metrics: null,
  timeframeCounts: null,
  isLoading: false,
  error: null,
  syncError: null,
  clearSyncError: () => set({ syncError: null }),

  // ─── Load danh sách đơn hàng ───
  fetchOrders: async (params = {}) => {
    const { silent = false, force = false, ...rawApiParams } = params;
    const apiParams = normalizeOrderParams(rawApiParams);
    const seq = ++ordersFetchSeq;
    const hasData = get().orders.length > 0;
    const queryKey = queryKeys.orders.list(apiParams);
    const hasCachedData = queryClient.getQueryData(queryKey) !== undefined;
    if (!silent && !hasData && !hasCachedData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const res = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => apiGetOrders(apiParams),
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== ordersFetchSeq) return get().orders;
      set({
        orders: res.items || [],
        pagination: res.pagination || { page: 1, limit: 50, total: 0, totalPages: 1 },
        metrics: res.metrics || null,
        timeframeCounts: res.timeframeCounts || null,
        isLoading: false,
      });
      return res.items || [];
    } catch (err) {
      if (seq !== ordersFetchSeq) return get().orders;
      const msg = err?.response?.data?.error?.message || err?.message || 'Lỗi tải đơn hàng';
      console.warn('[orderStore.fetchOrders]', msg);
      set({ error: msg, isLoading: false });
      return get().orders;
    }
  },

  // ─── Tạo đơn hàng ───
  createOrder: async (orderData) => {
    const order = await apiCreateOrder(orderData);
    queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(), refetchType: 'none' });
    set((state) => {
      const exists = state.orders.some((o) => o.id === order?.id);
      return {
        orders: exists ? state.orders.map((o) => (o.id === order.id ? order : o)) : [order, ...state.orders],
        pagination: {
          ...state.pagination,
          total: exists ? state.pagination.total : (state.pagination.total ?? state.orders.length) + 1,
        },
      };
    });
    broadcastProductChange('ORDER_CREATED', order);
    syncAfterOrderChange(set);
    return order;
  },

  // ─── Xác nhận đơn hàng (DRAFT → CONFIRMED) ───
  confirmOrder: async (id) => {
    const updated = await apiConfirmOrder(id);
    queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(), refetchType: 'none' });
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    return updated;
  },

  // ─── Xuất kho (CONFIRMED → FULFILLED) ───
  fulfillOrder: async (id) => {
    const updated = await apiFulfillOrder(id);
    queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(), refetchType: 'none' });
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    broadcastProductChange('ORDER_FULFILLED', updated);
    syncAfterOrderChange(set);
    return updated;
  },

  // ─── Hủy đơn hàng ───
  cancelOrder: async (id, { reason = '' } = {}) => {
    const updated = await apiCancelOrder(id, { reason });
    queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(), refetchType: 'none' });
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    broadcastProductChange('ORDER_CANCELED', updated);
    syncAfterOrderChange(set);
    return updated;
  },

  // ─── Cập nhật status (legacy compat) ───
  updateOrderStatus: async (id, newStatus) => {
    if (newStatus === 'FULFILLED') return get().fulfillOrder(id);
    if (newStatus === 'CANCELED' || newStatus === 'CANCELLED') return get().cancelOrder(id);
    if (newStatus === 'CONFIRMED') return get().confirmOrder(id);
  },
}));

useAuthStore.subscribe((state, previousState) => {
  if (getOrderSessionKey(state) === getOrderSessionKey(previousState)) return;
  ordersFetchSeq += 1;
  useOrderStore.setState({
    orders: [],
    pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
    metrics: null,
    timeframeCounts: null,
    isLoading: false,
    error: null,
    syncError: null,
  });
});
