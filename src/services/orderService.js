import { apiClient } from '../lib/apiClient';

const pendingOrderKeys = new Map();
function stableKey(operation, payload) {
  const fingerprint = `${operation}:${JSON.stringify(payload)}`;
  return pendingOrderKeys.get(fingerprint) || (() => {
    const key = `${operation.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    pendingOrderKeys.set(fingerprint, key);
    return key;
  })();
}

// GET /orders — backend trả { success, items, pagination, metrics, timeframeCounts }
export async function apiGetOrders({ page = 1, limit = 50, status = '', search = '', from = '', to = '', signal } = {}) {
  const params = { page, limit };
  if (status && status !== 'ALL') params.status = status;
  if (search && search.trim()) params.search = search.trim();
  if (from) params.from = from;
  if (to) params.to = to;
  const { data } = await apiClient.get('/orders', {
    params,
    ...(signal ? { signal } : {}),
  });
  return {
    items: data.items || data.data || [],
    pagination: data.pagination || { page: 1, limit, total: 0, totalPages: 1 },
    metrics: data.metrics || null,
    timeframeCounts: data.timeframeCounts || null,
  };
}

// GET /orders/:id — backend trả { success, data: order }
export async function apiGetOrder(id) {
  const { data } = await apiClient.get(`/orders/${id}`);
  return data.data || data;
}

// POST /orders
export async function apiCreateOrder(payload) {
  const fingerprint = `ORDER_CREATE:${JSON.stringify(payload)}`;
  try {
    const { data } = await apiClient.post('/orders', payload, { headers: { 'Idempotency-Key': stableKey('ORDER_CREATE', payload) } });
    pendingOrderKeys.delete(fingerprint);
    return data.data;
  } catch (error) {
    if (error?.response) pendingOrderKeys.delete(fingerprint);
    throw error;
  }
}

// POST /orders/:id/confirm
export async function apiConfirmOrder(id) {
  const payload = { id };
  const fingerprint = `ORDER_CONFIRM:${JSON.stringify(payload)}`;
  try {
    const { data } = await apiClient.post(`/orders/${id}/confirm`, {}, { headers: { 'Idempotency-Key': stableKey('ORDER_CONFIRM', payload) } });
    pendingOrderKeys.delete(fingerprint);
    return data.data;
  } catch (error) {
    if (error?.response) pendingOrderKeys.delete(fingerprint);
    throw error;
  }
}

// POST /orders/:id/fulfill
export async function apiFulfillOrder(id) {
  const { data } = await apiClient.post(`/orders/${id}/fulfill`);
  return data.data;
}

// POST /orders/:id/cancel
export async function apiCancelOrder(id, { reason = 'Khách hủy đơn' } = {}) {
  const cancelReason = (typeof reason === 'string' && reason.trim()) ? reason.trim() : 'Khách hủy đơn';
  const payload = { id, cancelReason };
  const fingerprint = `ORDER_CANCEL:${JSON.stringify(payload)}`;
  try {
    const { data } = await apiClient.post(`/orders/${id}/cancel`, { cancelReason }, { headers: { 'Idempotency-Key': stableKey('ORDER_CANCEL', payload) } });
    pendingOrderKeys.delete(fingerprint);
    return data.data;
  } catch (error) {
    if (error?.response) pendingOrderKeys.delete(fingerprint);
    throw error;
  }
}
