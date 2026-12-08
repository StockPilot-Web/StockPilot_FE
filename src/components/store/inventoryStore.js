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
import { useAlertsStore } from './alertsStore';
import { usePricingStore } from './pricingStore';
import { useAuthStore } from './authStore';
import { QUERY_STALE_TIME, queryClient, queryKeys } from '../../lib/queryClient';
import { canRunDecisionEngine } from '../../config/permissions.config';

let balancesSeq = 0;
let movementsSeq = 0;
let stockTakesSeq = 0;
let returnsSeq = 0;

function extractErrMsg(err, fallback) {
  return err?.response?.data?.error?.message || err?.message || fallback;
}

const normalizeBalanceParams = ({ page = 1, limit = 500, productId = '' } = {}) => ({
  page,
  limit,
  productId: productId || '',
});

const normalizeMovementParams = ({ page = 1, limit = 50 } = {}) => ({ page, limit });

const normalizePagedParams = ({ page = 1, limit = 20 } = {}) => ({ page, limit });

const getInventorySessionKey = (authState) => {
  const userId = authState?.user?.id;
  const storeId = authState?.user?.storeId;
  return userId == null || storeId == null ? null : `${userId}:${storeId}`;
};

async function runCrossStoreInventorySync(get) {
  queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.pricing.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all(), refetchType: 'none' });
  useProductStore.setState({ lastFetchedAt: 0 });
  useAlertsStore.setState({ lastFetchedAt: 0 });
  usePricingStore.setState({ lastFetchedAt: 0 });

  const role = useAuthStore.getState().user?.role;
  const tasks = [
    get().fetchMovements({ silent: true, force: true, throwOnError: true }),
    get().fetchBalances({ silent: true, force: true, throwOnError: true }),
    useProductStore.getState().fetchProducts({ force: true }),
    useAlertsStore.getState().fetchAlerts({ silent: true, force: true }),
  ];
  if (canRunDecisionEngine(role)) {
    tasks.push(usePricingStore.getState().fetchRecommendations({ silent: true, force: true }));
  }

  const results = await Promise.allSettled(tasks);
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length > 0) {
    const firstMsg = extractErrMsg(failed[0].reason, 'Đồng bộ dữ liệu nền thất bại');
    console.warn('[inventoryStore.sync] Một số dữ liệu nền chưa đồng bộ được:', firstMsg);
    return firstMsg;
  }
  return null;
}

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
  syncError: null,
  clearSyncError: () => set({ syncError: null }),

  retrySync: async () => {
    const errMsg = await runCrossStoreInventorySync(get);
    set({ syncError: errMsg });
    return !errMsg;
  },

  // ─── Lấy tồn kho (inventory_balances) ───
  fetchBalances: async (params = {}) => {
    const { silent = false, force = false, throwOnError = false, ...rawApiParams } = params;
    const apiParams = normalizeBalanceParams(rawApiParams);
    const queryKey = queryKeys.inventory.balances(apiParams);
    const seq = ++balancesSeq;
    const hasData = get().balances.length > 0;
    const hasCachedData = queryClient.getQueryData(queryKey) !== undefined;
    if (!silent && !hasData && !hasCachedData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const data = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => apiGetInventoryBalances(apiParams),
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== balancesSeq) return get().balances;
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ balances: items, isLoading: false, syncError: null });
      return items;
    } catch (err) {
      if (seq !== balancesSeq) return get().balances;
      const msg = extractErrMsg(err, 'Lỗi tải tồn kho');
      console.warn('[inventoryStore.fetchBalances]', msg);
      set({ error: msg, syncError: silent ? msg : get().syncError, isLoading: false });
      if (throwOnError) throw err;
      return get().balances;
    }
  },

  // ─── Lấy lịch sử nhập/xuất (stock_movements) ───
  fetchMovements: async (params = {}) => {
    const { silent = false, force = false, throwOnError = false, ...rawApiParams } = params;
    const apiParams = normalizeMovementParams(rawApiParams);
    const queryKey = queryKeys.inventory.movements(apiParams);
    const seq = ++movementsSeq;
    const hasData = get().movements.length > 0;
    const hasCachedData = queryClient.getQueryData(queryKey) !== undefined;
    if (!silent && !hasData && !hasCachedData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const data = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => apiGetInventoryMovements(apiParams),
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== movementsSeq) return get().movements;
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ movements: items, isLoading: false, syncError: null });
      return items;
    } catch (err) {
      if (seq !== movementsSeq) return get().movements;
      const msg = extractErrMsg(err, 'Lỗi tải lịch sử kho');
      console.warn('[inventoryStore.fetchMovements]', msg);
      set({ error: msg, syncError: silent ? msg : get().syncError, isLoading: false });
      if (throwOnError) throw err;
      return get().movements;
    }
  },

  // ─── Lấy phiên kiểm kê (stock_takes) ───
  fetchStockTakes: async (params = {}) => {
    const { force = false, ...rawApiParams } = params;
    const apiParams = normalizePagedParams(rawApiParams);
    const queryKey = queryKeys.inventory.stockTakes(apiParams);
    const seq = ++stockTakesSeq;
    const sessionKey = getInventorySessionKey(useAuthStore.getState());
    try {
      const data = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => apiGetStockTakes(apiParams),
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== stockTakesSeq || sessionKey !== getInventorySessionKey(useAuthStore.getState())) {
        return get().stockTakeSessions;
      }
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ stockTakeSessions: items });
    } catch (err) {
      if (seq !== stockTakesSeq || sessionKey !== getInventorySessionKey(useAuthStore.getState())) {
        return get().stockTakeSessions;
      }
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải phiên kiểm kê' });
    }
  },

  // ─── Lấy đơn trả hàng (return_orders) ───
  fetchReturns: async (params = {}) => {
    const { force = false, ...rawApiParams } = params;
    const apiParams = normalizePagedParams(rawApiParams);
    const queryKey = queryKeys.inventory.returns(apiParams);
    const seq = ++returnsSeq;
    const sessionKey = getInventorySessionKey(useAuthStore.getState());
    try {
      const data = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => apiGetReturns(apiParams),
        staleTime: force ? 0 : QUERY_STALE_TIME,
      });
      if (seq !== returnsSeq || sessionKey !== getInventorySessionKey(useAuthStore.getState())) {
        return get().returns;
      }
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ returns: items });
    } catch (err) {
      if (seq !== returnsSeq || sessionKey !== getInventorySessionKey(useAuthStore.getState())) {
        return get().returns;
      }
      set({ error: err?.response?.data?.error?.message || 'Lỗi tải đơn trả hàng' });
    }
  },

  // ─── Nhập kho ───
  stockIn: async (payload) => {
    const result = await apiStockIn(payload);
    const syncErr = await runCrossStoreInventorySync(get);
    set({ syncError: syncErr });
    broadcastProductChange('STOCK_IN', result);
    return result;
  },

  // ─── Xuất kho ───
  stockOut: async (payload) => {
    const result = await apiStockOut(payload);
    const syncErr = await runCrossStoreInventorySync(get);
    set({ syncError: syncErr });
    broadcastProductChange('STOCK_OUT', result);
    return result;
  },

  // ─── Kiểm kê / điều chỉnh (inventory/audit → stock_take_items) ───
  stockAdjustment: async (payload) => {
    const result = await apiAdjustStock(payload);
    const syncErr = await runCrossStoreInventorySync(get);
    set({ syncError: syncErr });
    broadcastProductChange('STOCK_ADJUST', result);
    return result;
  },

  // ─── Tạo đơn trả hàng ───
  createReturn: async (payload) => {
    const result = await apiCreateReturn(payload);
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.returns(), refetchType: 'none' });
    await get().fetchReturns({ force: true });
    const syncErr = await runCrossStoreInventorySync(get);
    set({ syncError: syncErr });
    broadcastProductChange('RETURN', result);
    return result;
  },
}));

useAuthStore.subscribe((state, previousState) => {
  const nextSessionKey = getInventorySessionKey(state);
  const previousSessionKey = getInventorySessionKey(previousState);
  if (nextSessionKey === previousSessionKey) return;
  balancesSeq += 1;
  movementsSeq += 1;
  stockTakesSeq += 1;
  returnsSeq += 1;
  useInventoryStore.setState({
    balances: [],
    movements: [],
    stockTakeSessions: [],
    returns: [],
    isLoading: false,
    error: null,
    syncError: null,
  });
});
