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
import { useAuthStore } from './authStore';
import { QUERY_STALE_TIME, queryClient, queryKeys } from '../../lib/queryClient';
import { captureSyncScope, emitDomainChange } from '../../lib/syncBus';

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
    const scope = captureSyncScope();
    const order = await apiCreateOrder(orderData);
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
    emitDomainChange(['orders', 'inventory', 'products', 'alerts', 'pricing', 'dashboard'], scope);
    return order;
  },

  // ─── Xác nhận đơn hàng (DRAFT → CONFIRMED) ───
  confirmOrder: async (id) => {
    const scope = captureSyncScope();
    const updated = await apiConfirmOrder(id);
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    emitDomainChange(['orders', 'inventory', 'products', 'alerts', 'pricing', 'dashboard'], scope);
    return updated;
  },

  // ─── Xuất kho (CONFIRMED → FULFILLED) ───
  fulfillOrder: async (id) => {
    const scope = captureSyncScope();
    const updated = await apiFulfillOrder(id);
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    emitDomainChange(['orders', 'inventory', 'products', 'alerts', 'pricing', 'dashboard'], scope);
    return updated;
  },

  // ─── Hủy đơn hàng ───
  cancelOrder: async (id, { reason = '' } = {}) => {
    const scope = captureSyncScope();
    const updated = await apiCancelOrder(id, { reason });
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    emitDomainChange(['orders', 'inventory', 'products', 'alerts', 'pricing', 'dashboard'], scope);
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
