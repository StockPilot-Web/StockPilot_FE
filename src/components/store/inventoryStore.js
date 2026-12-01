/**
 * inventoryStore.js — quản lý kho: balances, movements, stock-takes, returns.
 */
import { create } from 'zustand'
import {
  apiGetInventoryBalances,
  apiGetInventoryMovements,
  apiStockIn,
  apiStockOut,
  apiAdjustStock,
  apiGetStockTakes,
  apiGetReturns,
  apiCreateReturn,
} from '../../services/inventoryService';
import { useProductStore, broadcastProductChange } from './productStore';

let balancesSeq = 0;
let movementsSeq = 0;

export const useInventoryStore = create((set, get) => ({
  // ─── Tồn kho hiện tại ───
  balances: [],
  // ─── Lịch sử nhập/xuất ───
  movements: [],
  // ─── Phiên kiểm kê (bảng stock_takes) ───
  stockTakeSessions: [],
  // ─── Đơn trả hàng (bảng return_orders) ───
  returns: [],

  isLoading: false,
  error: null,

  // ─── Lấy tồn kho (inventory_balances) ───
  fetchBalances: async (params = {}) => {
    const { silent = false, ...apiParams } = params;
    const seq = ++balancesSeq;
    const hasData = get().balances.length > 0;
    if (!silent && !hasData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const data = await apiGetInventoryBalances(apiParams);
      if (seq !== balancesSeq) return get().balances;
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ balances: items, isLoading: false });
      return items;
    } catch (err) {
      if (seq !== balancesSeq) return get().balances;
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải tồn kho', isLoading: false });
      return get().balances;
    }
  },

  // ─── Lấy lịch sử nhập/xuất (stock_movements) ───
  fetchMovements: async (params = {}) => {
    const { silent = false, ...apiParams } = params;
    const seq = ++movementsSeq;
    const hasData = get().movements.length > 0;
    if (!silent && !hasData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const data = await apiGetInventoryMovements(apiParams);
      if (seq !== movementsSeq) return get().movements;
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ movements: items, isLoading: false });
      return items;
    } catch (err) {
      if (seq !== movementsSeq) return get().movements;
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải lịch sử kho', isLoading: false });
      return get().movements;
    }
  },

  // ─── Lấy phiên kiểm kê (stock_takes) ───
  fetchStockTakes: async () => {
    try {
      const data = await apiGetStockTakes();
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ stockTakeSessions: items });
    } catch (err) {
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải phiên kiểm kê' });
    }
  },

  // ─── Lấy đơn trả hàng (return_orders) ───
  fetchReturns: async () => {
    try {
      const data = await apiGetReturns();
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ returns: items });
    } catch (err) {
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải đơn trả hàng' });
    }
  },

  // ─── Nhập kho ───
  stockIn: async (payload) => {
    const result = await apiStockIn(payload);
    useProductStore.setState({ lastFetchedAt: 0 });
    await Promise.all([
      get().fetchMovements({ silent: true }),
      get().fetchBalances({ silent: true }),
      useProductStore.getState().fetchProducts({ force: true }),
    ]);
    broadcastProductChange('STOCK_IN', result);
    return result;
  },

  // ─── Xuất kho ───
  stockOut: async (payload) => {
    const result = await apiStockOut(payload);
    useProductStore.setState({ lastFetchedAt: 0 });
    await Promise.all([
      get().fetchMovements({ silent: true }),
      get().fetchBalances({ silent: true }),
      useProductStore.getState().fetchProducts({ force: true }),
    ]);
    broadcastProductChange('STOCK_OUT', result);
    return result;
  },

  // ─── Kiểm kê / điều chỉnh (inventory/audit → stock_take_items) ───
  stockAdjustment: async (payload) => {
    const result = await apiAdjustStock(payload);
    useProductStore.setState({ lastFetchedAt: 0 });
    await Promise.all([
      get().fetchMovements({ silent: true }),
      get().fetchBalances({ silent: true }),
      useProductStore.getState().fetchProducts({ force: true }),
    ]);
    broadcastProductChange('STOCK_ADJUST', result);
    return result;
  },

  // ─── Tạo đơn trả hàng ───
  createReturn: async (payload) => {
    const result = await apiCreateReturn(payload);
    useProductStore.setState({ lastFetchedAt: 0 });
    await Promise.all([
      get().fetchReturns(),
      get().fetchBalances({ silent: true }),
      useProductStore.getState().fetchProducts({ force: true }),
    ]);
    broadcastProductChange('RETURN', result);
    return result;
  },
}));
