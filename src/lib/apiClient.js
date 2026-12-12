/**
 * Axios API client với interceptor tự động gắn token và refresh khi hết hạn.
 * Pure JavaScript — không dùng TypeScript types.
 */
import axios from 'axios';
import { getDeviceHeaders } from './deviceIdentity';

function normalizeApiUrl(raw) {
  // 1. Nếu có VITE_API_URL được truyền vào
  if (raw && typeof raw === 'string' && raw.trim() !== '') {
    let url = raw.trim().replace(/\/+$/, '');
    if (!url.endsWith('/api/v1')) {
      url = url.endsWith('/api') ? `${url}/v1` : `${url}/api/v1`;
    }

    // Tự động thích ứng nếu môi trường chạy khác với biến build tĩnh
    if (typeof window !== 'undefined' && window.location) {
      const hostname = window.location.hostname;
      const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';

      // Đang truy cập bằng domain (stockpilot.name.vn) nhưng bundle chứa localhost -> tự chuyển sang domain hiện tại
      if (!isLocalHost && (url.includes('localhost') || url.includes('127.0.0.1'))) {
        return `${window.location.origin}/api/v1`;
      }

      // Đang chạy ở localhost nhưng bundle chứa domain ngoài -> tự chuyển về localhost:5000
      if (isLocalHost && (url.includes('taphoasandg.com') || url.includes('stockpilot.name.vn') || url.includes('onrender.com'))) {
        return 'http://localhost:5000/api/v1';
      }
    }
    return url;
  }

  // 2. Không có biến môi trường -> tự động phát hiện theo URL trình duyệt
  if (typeof window !== 'undefined' && window.location) {
    const { hostname, port, origin } = window.location;
    // Chạy dev server local (vite dev port 5173 / 5174)
    if ((hostname === 'localhost' || hostname === '127.0.0.1') && (port === '5173' || port === '5174')) {
      return 'http://localhost:5000/api/v1';
    }
    // Chạy qua Nginx hoặc Domain trực tiếp
    return `${origin}/api/v1`;
  }

  return 'http://localhost:5000/api/v1';
}

const API_URL = normalizeApiUrl(import.meta.env.VITE_API_URL);

// Giữ token trong bộ nhớ cho phiên không chọn "Ghi nhớ đăng nhập" (localStorage sẽ lưu null)
let memoryAuth = { token: null, refreshToken: null };

export function setMemoryAuthTokens(token, refreshToken) {
  memoryAuth = {
    token: token || null,
    refreshToken: refreshToken || null,
  };
}

export function getStoredAccessToken() {
  if (memoryAuth.token) return memoryAuth.token;
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('stockpilot-auth') : null;
    if (stored) {
      return JSON.parse(stored)?.state?.token || null;
    }
  } catch {}
  return null;
}

export function getStoredRefreshToken() {
  if (memoryAuth.refreshToken) return memoryAuth.refreshToken;
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('stockpilot-auth') : null;
    if (stored) {
      return JSON.parse(stored)?.state?.refreshToken || null;
    }
  } catch {}
  return null;
}

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45000,
});

// ─── Request Interceptor: gắn access token vào mọi request ───
apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Gắn mã thiết bị + vân tay phần cứng (dùng cho tính năng Admin chặn thiết bị) ───
apiClient.interceptors.request.use(async (config) => {
  try {
    Object.assign(config.headers, await getDeviceHeaders());
  } catch {
    // Không lấy được thông tin thiết bị: vẫn gửi request bình thường.
  }
  return config;
});

// ─── Response Interceptor: tự động refresh khi 401 ───
let refreshPromise = null;

export async function refreshAuthSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const stored = localStorage.getItem('stockpilot-auth');
      const parsed = stored ? JSON.parse(stored) : null;
      const refreshToken = getStoredRefreshToken();

      if (!refreshToken) {
        throw new Error('NO_REFRESH_TOKEN');
      }

      const { data } = await axios.post(`${API_URL}/auth/refresh`, { refreshToken }, { timeout: 20000 });
      const newAccessToken = data.data.accessToken;
      const newRefreshToken = data.data.refreshToken;

      setMemoryAuthTokens(newAccessToken, newRefreshToken);

      // Cập nhật token trong localStorage nếu đang bật Ghi nhớ đăng nhập
      if (parsed?.state && parsed.state.rememberMe !== false) {
        parsed.state.token = newAccessToken;
        parsed.state.refreshToken = newRefreshToken;
        localStorage.setItem('stockpilot-auth', JSON.stringify(parsed));
      }

      // Bắn sự kiện cập nhật authStore trong bộ nhớ
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('stockpilot-auth-refresh', {
            detail: { token: newAccessToken, refreshToken: newRefreshToken },
          })
        );
      }

      apiClient.defaults.headers.common.Authorization = `Bearer ${newAccessToken}`;
      return newAccessToken;
    })()
      .catch((refreshError) => {
        const status = refreshError.response?.status;
        // Chỉ xóa phiên và chuyển về login khi refreshToken thực sự không hợp lệ hoặc hết hạn (401 / 403)
        // Tuyệt đối không đăng xuất khi gặp lỗi mạng, timeout, hoặc lỗi 500 / 429 tạm thời!
        if (status === 401 || status === 403 || refreshError.message === 'NO_REFRESH_TOKEN') {
          console.warn('[StockPilot Auth] Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Điều hướng về /login.');
          setMemoryAuthTokens(null, null);
          localStorage.removeItem('stockpilot-auth');
          if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
            window.location.href = '/login';
          }
        } else {
          console.warn('[StockPilot Auth] Refresh token gặp lỗi tạm thời (mạng/timeout/server):', refreshError.message);
        }
        throw refreshError;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Không can thiệp nếu không có config hoặc request auth bị lỗi (login/register)
    if (!originalRequest) {
      return Promise.reject(error);
    }

    // Server overloaded (503 SERVER_BUSY): nothing was saved, so retry reads and requests that carry
    // an Idempotency-Key (same key → never a duplicate order), at most twice after Retry-After.
    const headers = originalRequest.headers || {};
    const hasIdempotencyKey = Boolean(
      (typeof headers.get === 'function' && headers.get('Idempotency-Key')) || headers['Idempotency-Key']
    );
    const isRead = (originalRequest.method || 'get').toLowerCase() === 'get';
    if (
      error.response?.status === 503 &&
      error.response?.data?.error?.code === 'SERVER_BUSY' &&
      (isRead || hasIdempotencyKey) &&
      (originalRequest._busyRetries || 0) < 2
    ) {
      originalRequest._busyRetries = (originalRequest._busyRetries || 0) + 1;
      const waitSec = Math.min(5, Number(error.response.headers?.['retry-after']) || 2);
      await new Promise((resolve) => setTimeout(resolve, waitSec * 1000 + Math.random() * 500));
      return apiClient(originalRequest);
    }

    const isAuthEndpoint =
      originalRequest.url?.includes('/auth/login') ||
      originalRequest.url?.includes('/auth/register') ||
      originalRequest.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;

      try {
        const token = await refreshAuthSession();
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return apiClient(originalRequest);
      } catch (err) {
        return Promise.reject(err);
      }
    }

    return Promise.reject(error);
  }
);

// ─── Helper lấy error message từ response ───
export function getApiError(error) {
  if (axios.isAxiosError(error)) {
    return (
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      'Đã có lỗi xảy ra'
    );
  }
  if (error instanceof Error) return error.message;
  return 'Đã có lỗi xảy ra';
}
