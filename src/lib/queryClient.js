import { QueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../components/store/authStore';

export const QUERY_STALE_TIME = 30_000;
export const QUERY_GC_TIME = 10 * 60_000;

const shouldRetry = (failureCount, error) => {
  const status = error?.response?.status;
  // Lỗi phía client (400/401/403/404/422...) thử lại cũng vô ích.
  if (status && status >= 400 && status < 500) return false;
  return failureCount < 2;
};

const normalizeQueryParams = (params = {}) => Object.keys(params)
  .sort()
  .reduce((result, key) => {
    const value = params[key];
    if (value !== undefined && value !== null) result[key] = value;
    return result;
  }, {});

export const getQueryScope = () => {
  const user = useAuthStore.getState().user;
  return {
    userId: user?.id == null ? 'anonymous' : String(user.id),
    storeId: user?.storeId == null ? 'anonymous' : String(user.storeId),
  };
};

const scopedKey = (domain) => {
  const { userId, storeId } = getQueryScope();
  return [domain, userId, storeId];
};

// Keep every server-data key tenant-scoped. Tokens are deliberately excluded because they
// rotate during a session and must never become part of cache identity.
export const queryKeys = {
  pricing: {
    all: () => scopedKey('pricing'),
    data: (params = {}) => [...scopedKey('pricing'), 'data', normalizeQueryParams(params)],
  },
  orders: {
    all: () => scopedKey('orders'),
    list: (params = {}) => [...scopedKey('orders'), 'list', normalizeQueryParams(params)],
  },
  historicalSales: {
    all: () => scopedKey('historical-sales'),
    list: (params = {}) => [...scopedKey('historical-sales'), 'list', normalizeQueryParams(params)],
  },
  products: {
    all: () => scopedKey('products'),
    list: (params = {}) => [...scopedKey('products'), 'list', normalizeQueryParams(params)],
  },
  alerts: {
    all: () => scopedKey('alerts'),
    list: (params = {}) => [...scopedKey('alerts'), 'list', normalizeQueryParams(params)],
    stats: () => [...scopedKey('alerts'), 'stats'],
  },
  inventory: {
    all: () => scopedKey('inventory'),
    balances: (params = {}) => [...scopedKey('inventory'), 'balances', normalizeQueryParams(params)],
    movements: (params = {}) => [...scopedKey('inventory'), 'movements', normalizeQueryParams(params)],
    stockTakes: (params = {}) => [...scopedKey('inventory'), 'stock-takes', normalizeQueryParams(params)],
    returns: (params = {}) => [...scopedKey('inventory'), 'returns', normalizeQueryParams(params)],
  },
  analytics: {
    all: () => scopedKey('analytics'),
    dashboard: (params = {}) => [...scopedKey('analytics'), 'dashboard', normalizeQueryParams(params)],
  },
  staff: {
    all: () => scopedKey('staff'),
    list: () => [...scopedKey('staff'), 'list'],
  },
  tax: {
    all: () => ['tax-support', ...Object.values(getQueryScope())],
  },
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_STALE_TIME,
      gcTime: QUERY_GC_TIME,
      retry: shouldRetry,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: false,
    },
  },
});

// Đa cửa hàng: đổi tài khoản hoặc đăng xuất thì xóa sạch cache, tránh shop sau thấy dữ liệu shop trước.
useAuthStore.subscribe((state, prev) => {
  const nextKey = `${state.user?.id ?? ''}:${state.user?.storeId ?? ''}`;
  const prevKey = `${prev.user?.id ?? ''}:${prev.user?.storeId ?? ''}`;
  if (nextKey !== prevKey) {
    void queryClient.cancelQueries();
    queryClient.clear();
  }
});
