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

let ordersFetchSeq = 0;

export const useOrderStore = create((set, get) => ({
  orders: [],
  pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
  metrics: null,
  timeframeCounts: null,
  isLoading: false,
  error: null,

  // ─── Load danh sách đơn hàng ───
  fetchOrders: async (params = {}) => {
    const { silent = false, ...apiParams } = params;
    const seq = ++ordersFetchSeq;
    const hasData = get().orders.length > 0;
    if (!silent && !hasData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const res = await apiGetOrders(apiParams);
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
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải đơn hàng', isLoading: false });
      return get().orders;
    }
  },

  // ─── Tạo đơn hàng ───
  createOrder: async (orderData) => {
    const order = await apiCreateOrder(orderData);
    set((state) => ({
      orders: [order, ...state.orders],
      pagination: { ...state.pagination, total: (state.pagination.total || state.orders.length) + 1 },
    }));
    useProductStore.setState({ lastFetchedAt: 0 });
    broadcastProductChange('ORDER_CREATED', order);
    return order;
  },

  // ─── Xác nhận đơn hàng (DRAFT → CONFIRMED) ───
  confirmOrder: async (id) => {
    const updated = await apiConfirmOrder(id);
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    return updated;
  },

  // ─── Xuất kho (CONFIRMED → FULFILLED) ───
  fulfillOrder: async (id) => {
    const updated = await apiFulfillOrder(id);
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    useProductStore.setState({ lastFetchedAt: 0 });
    broadcastProductChange('ORDER_FULFILLED', updated);
    return updated;
  },

  // ─── Hủy đơn hàng ───
  cancelOrder: async (id, { reason = '' } = {}) => {
    const updated = await apiCancelOrder(id, { reason });
    set((state) => ({
      orders: state.orders.map((o) => (o.id === id ? { ...o, ...updated } : o)),
    }));
    useProductStore.setState({ lastFetchedAt: 0 });
    broadcastProductChange('ORDER_CANCELED', updated);
    return updated;
  },

  // ─── Cập nhật status (legacy compat) ───
  updateOrderStatus: async (id, newStatus) => {
    if (newStatus === 'FULFILLED') return get().fulfillOrder(id);
    if (newStatus === 'CANCELED' || newStatus === 'CANCELLED') return get().cancelOrder(id);
    if (newStatus === 'CONFIRMED') return get().confirmOrder(id);
  },
}));
