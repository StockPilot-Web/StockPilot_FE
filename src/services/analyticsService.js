import { apiClient } from '../lib/apiClient';

// GET /analytics/dashboard — tổng quan doanh thu, tồn kho theo bộ lọc thời gian
export async function apiGetAnalyticsSummary(params = {}, options = {}) {
  const { data } = await apiClient.get('/analytics/dashboard', {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  });
  return data.data;
}

// GET /historical-sales — lịch sử bán hàng (bảng historical_sales)
export async function apiGetHistoricalSales({ page = 1, limit = 50, sku = '', from = '', to = '', signal } = {}) {
  const params = { page, limit };
  if (sku && sku.trim()) params.sku = sku.trim();
  if (from) params.from = from;
  if (to) params.to = to;
  const { data } = await apiClient.get('/historical-sales', {
    params,
    ...(signal ? { signal } : {}),
  });
  const items = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.items)
      ? data.items
      : [];
  const pagination = data?.pagination || {
    page,
    limit,
    total: items.length,
    totalPages: items.length > 0 ? 1 : 0,
  };
  return { items, pagination };
}

// GET /recommendations — gợi ý giá (bảng pricing_recommendations)
export async function apiGetPricingRecommendations({ page = 1, limit = 50, status = '' } = {}) {
  const params = { page, limit };
  if (status) params.status = status;
  const { data } = await apiClient.get('/recommendations', { params });
  return data.data || data;
}

// PATCH /recommendations/:id/accept
export async function apiAcceptPricingRecommendation(id) {
  const { data } = await apiClient.patch(`/recommendations/${id}/accept`);
  return data.data;
}

// PATCH /recommendations/:id/reject
export async function apiRejectPricingRecommendation(id) {
  const { data } = await apiClient.patch(`/recommendations/${id}/reject`);
  return data.data;
}

// GET /notifications — thông báo (bảng notifications)
export async function apiGetNotifications({ page = 1, limit = 20 } = {}) {
  const { data } = await apiClient.get('/notifications', { params: { page, limit } });
  return data.data || data;
}

// POST /notifications/:id/read
export async function apiMarkNotificationRead(id) {
  const { data } = await apiClient.post(`/notifications/${id}/read`);
  return data.data;
}

// POST /notifications/read-all
export async function apiMarkAllNotificationsRead() {
  const { data } = await apiClient.post('/notifications/read-all');
  return data.data;
}

// GET /users — danh sách user (admin)
export async function apiGetUsers({ page = 1, limit = 50 } = {}) {
  const { data } = await apiClient.get('/users', { params: { page, limit } });
  return data.data || data;
}

// GET /export/* — xuất file CSV
export async function apiExportProducts() {
  const response = await apiClient.get('/export/products', { responseType: 'blob' });
  return response.data;
}

export async function apiExportOrders() {
  const response = await apiClient.get('/export/orders', { responseType: 'blob' });
  return response.data;
}

export async function apiExportInventory() {
  const response = await apiClient.get('/export/inventory', { responseType: 'blob' });
  return response.data;
}

export async function apiExportSales() {
  const response = await apiClient.get('/export/sales', { responseType: 'blob' });
  return response.data;
}

export async function apiExportReturns() {
  const response = await apiClient.get('/export/returns', { responseType: 'blob' });
  return response.data;
}

export async function apiExportDecisionReport() {
  const response = await apiClient.get('/export/decision-report', { responseType: 'blob' });
  return response.data;
}

export async function apiExportAlerts() {
  const response = await apiClient.get('/export/alerts', { responseType: 'blob' });
  return response.data;
}

export async function apiExportPricingRecommendations() {
  const response = await apiClient.get('/export/recommendations', { responseType: 'blob' });
  return response.data;
}

export function triggerCsvBlobDownload(blobData, filename) {
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// GET /store-payment-config/payos
export async function apiGetPaymentConfig() {
  const { data } = await apiClient.get('/store-payment-config/payos');
  return data.data;
}

// PUT /store-payment-config/payos
export async function apiUpdatePaymentConfig(payload) {
  const { data } = await apiClient.put('/store-payment-config/payos', payload);
  return data.data;
}

// POST /store-payment-config/payos/test
export async function apiTestPaymentConfig(payload = {}) {
  const { data } = await apiClient.post('/store-payment-config/payos/test', payload);
  return data;
}

// GET /admin/audit-logs (bảng audit_logs)
export async function apiGetAuditLogs({ page = 1, limit = 50, entityType = 'ALL', search = '' } = {}) {
  const params = { page, limit };
  if (entityType && entityType !== 'ALL') params.entityType = entityType;
  if (search) params.search = search;
  const { data } = await apiClient.get('/admin/audit-logs', { params });
  return data;
}

// AI Assistant APIs (bảng ai_interactions)
export async function apiGetAssistantOverview() {
  const { data } = await apiClient.get('/assistant/overview');
  return data.data;
}

export async function apiChatWithAssistant(question, stockItemId = null, conversationId = null) {
  const body = {
    question,
    ...(stockItemId ? { stockItemId } : {}),
    ...(conversationId ? { conversationId } : {}),
  };
  const { data } = await apiClient.post('/assistant/chat', body);
  return data.data;
}

export async function apiDeleteAssistantConversation(conversationId) {
  const { data } = await apiClient.delete(`/assistant/conversations/${encodeURIComponent(conversationId)}`);
  return data.data;
}

export async function apiTranscribeAudio(audioBlob, language = 'vi') {
  const formData = new FormData();
  formData.append('audio', audioBlob, 'recording.webm');
  formData.append('language', language === 'en' ? 'en' : 'vi');
  const { data } = await apiClient.post('/assistant/transcribe', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data?.data?.text || '';
}

export async function apiGetAssistantHistory({ limit = 20, signal } = {}) {
  const { data } = await apiClient.get('/assistant/history', { params: { limit }, signal });
  return data.data;
}

// GET /assistant/suggestions — gợi ý hành động (chỉ đề xuất; duyệt bằng các endpoint nghiệp vụ có sẵn)
export async function apiGetAssistantSuggestions({ signal } = {}) {
  const { data } = await apiClient.get('/assistant/suggestions', { signal });
  return data.data;
}

// Decision Engine Config (bảng engine_configs)
export async function apiGetDecisionConfig() {
  const { data } = await apiClient.get('/decision-engine/config');
  return data.data;
}

export async function apiUpdateDecisionConfig(payload) {
  const { data } = await apiClient.put('/decision-engine/config', payload);
  return data.data;
}

// Toggle PayOS Active Status
export async function apiTogglePaymentConfig(active) {
  const { data } = await apiClient.post('/store-payment-config/payos/toggle', { active });
  return data.data;
}

// Notification Settings
export async function apiGetNotificationSettings() {
  const { data } = await apiClient.get('/notifications/settings');
  return data.data;
}

export async function apiUpdateNotificationSettings(payload) {
  const { data } = await apiClient.put('/notifications/settings', payload);
  return data.data;
}

// Store Profile
export async function apiUpdateStoreProfile(payload) {
  const { data } = await apiClient.patch('/auth/me/store', payload);
  return data.data;
}

// Change Password
export async function apiChangePassword(payload) {
  const { data } = await apiClient.post('/auth/change-password', payload);
  return data;
}


