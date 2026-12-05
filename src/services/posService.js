import { apiClient } from '../lib/apiClient';

/**
 * Tạo đơn bán hàng trực tiếp tại quầy POS
 * POST /api/v1/pos/sales
 * @param {Object} payload { warehouseId, customerName, customerPhone, discountAmount, taxAmount, note, paymentMethod, items }
 */
// One Idempotency-Key per cart until the server answers: if the response is lost (timeout, network
// drop) and the cashier presses Pay again, the same key returns the already-recorded sale instead of
// creating a second order. Any server answer (success or error) ends that key.
const pendingSaleKeys = new Map();
const pendingPaymentKeys = new Map();

function paymentKey(operation, payload) {
  const fingerprint = `${operation}:${JSON.stringify(payload)}`;
  return pendingPaymentKeys.get(fingerprint) || (() => {
    const key = `${operation.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    pendingPaymentKeys.set(fingerprint, key);
    return key;
  })();
}

export async function apiCreatePosSale(payload) {
  const cartKey = JSON.stringify(payload);
  const idempotencyKey =
    pendingSaleKeys.get(cartKey) || `pos-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  pendingSaleKeys.set(cartKey, idempotencyKey);
  try {
    const { data } = await apiClient.post('/pos/sales', payload, {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    });
    pendingSaleKeys.delete(cartKey);
    return data.data; // { order, payment, warehouse, receipt }
  } catch (err) {
    if (err?.response) pendingSaleKeys.delete(cartKey);
    throw err;
  }
}

export async function apiGetPosProducts({ search = '', categoryId = '' } = {}) {
  const params = { page: 1, limit: 500 };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const { data } = await apiClient.get('/products', { params });
  return data.items || data.data || [];
}

/**
 * Tạo link và mã VietQR PayOS
 * POST /api/v1/pos/payos/create-link
 */
export async function apiCreatePayosLink(payload) {
  const key = paymentKey('POS_PAYOS_CREATE', payload);
  try {
    const { data } = await apiClient.post('/pos/payos/create-link', payload, { headers: { 'Idempotency-Key': key } });
    pendingPaymentKeys.delete(`POS_PAYOS_CREATE:${JSON.stringify(payload)}`);
    return data.data;
  } catch (error) {
    if (error?.response) pendingPaymentKeys.delete(`POS_PAYOS_CREATE:${JSON.stringify(payload)}`);
    throw error;
  }
}

/**
 * Kiểm tra trạng thái thanh toán đơn PayOS
 * GET /api/v1/pos/payos/status/:orderCode
 */
export async function apiCheckPayosStatus(orderCode) {
  const { data } = await apiClient.get(`/pos/payos/status/${orderCode}`);
  return data.data;
}

/**
 * Tạo yêu cầu thanh toán mã QR Ví MoMo
 * POST /api/v1/pos/momo/create-payment
 */
export async function apiCreateMomoPayment(payload) {
  const key = paymentKey('POS_MOMO_CREATE', payload);
  try {
    const { data } = await apiClient.post('/pos/momo/create-payment', payload, { headers: { 'Idempotency-Key': key } });
    pendingPaymentKeys.delete(`POS_MOMO_CREATE:${JSON.stringify(payload)}`);
    return data.data;
  } catch (error) {
    if (error?.response) pendingPaymentKeys.delete(`POS_MOMO_CREATE:${JSON.stringify(payload)}`);
    throw error;
  }
}

/**
 * Kiểm tra trạng thái thanh toán MoMo
 * GET /api/v1/pos/momo/status/:momoOrderId
 */
export async function apiCheckMomoStatus(momoOrderId) {
  const { data } = await apiClient.get(`/pos/momo/status/${momoOrderId}`);
  return data.data;
}

/**
 * Lấy cấu hình Ví MoMo nhận tiền của cửa hàng
 * GET /api/v1/pos/momo/config
 */
export async function apiGetMomoConfig() {
  const { data } = await apiClient.get('/pos/momo/config');
  return data.data;
}

/**
 * Lưu cấu hình Ví MoMo nhận tiền của cửa hàng
 * POST /api/v1/pos/momo/config
 */
export async function apiSaveMomoConfig(payload) {
  const { data } = await apiClient.post('/pos/momo/config', payload);
  return data.data;
}

/**
 * Xác nhận thanh toán MoMo thành công (dành cho mô phỏng / xác nhận nhanh)
 * POST /api/v1/pos/momo/confirm-success/:momoOrderId
 */
export async function apiConfirmMomoSuccess(momoOrderId) {
  const { data } = await apiClient.post(`/pos/momo/confirm-success/${momoOrderId}`);
  return data.data;
}


