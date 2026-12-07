import { create } from 'zustand';
import { apiClient } from '../../lib/apiClient';
import { useProductStore, broadcastProductChange } from './productStore';

let pricingFetchSeq = 0;

// The automatic first calculation runs at most once per page session.
let autoRecalcTried = false;

const PRICING_FACTOR_META = {
  SLOW_MOVING: { category: 'Tồn kho & Luân chuyển', name: 'Hàng chậm luân chuyển' },
  DEAD_STOCK_WARNING: { category: 'Tồn kho & Ứ đọng', name: 'Cảnh báo hàng ứ đọng' },
  DEAD_STOCK_CRITICAL: { category: 'Tồn kho & Ứ đọng', name: 'Hàng ứ đọng nghiêm trọng' },
  OVERSTOCK_RISK: { category: 'Tồn kho dư thừa', name: 'Rủi ro tồn kho cao' },
  PRICE_FLOOR_GUARD: { category: 'Bảo vệ biên lợi nhuận', name: 'Yếu tố bảo vệ giá sàn' },
  TREND_STRONG_DOWN: { category: 'Xu hướng nhu cầu', name: 'Nhu cầu giảm mạnh' },
  TREND_DOWN: { category: 'Xu hướng nhu cầu', name: 'Nhu cầu giảm' },
  TREND_UP: { category: 'Xu hướng nhu cầu', name: 'Nhu cầu tăng' },
  HIGH_DEMAND_LOW_STOCK: { category: 'Cung – Cầu & Tồn kho', name: 'Nhu cầu cao – Tồn kho thấp' },
  BELOW_MINIMUM_MARGIN: { category: 'Biên lợi nhuận', name: 'Dưới biên lợi nhuận tối thiểu' },
  INSUFFICIENT_DATA: { category: 'Độ tin cậy dữ liệu', name: 'Chưa đủ dữ liệu lịch sử' },
  LOW_CONFIDENCE: { category: 'Độ tin cậy dữ liệu', name: 'Độ tin cậy dữ liệu thấp' },
};

export function normalizePricingFactor(rawFactor) {
  const factor = rawFactor && typeof rawFactor === 'object' ? rawFactor : {};
  const code = factor.code || '';
  const meta = PRICING_FACTOR_META[code];

  return {
    code,
    category: factor.category || meta?.category || 'Yếu tố định giá',
    name: factor.name || meta?.name || code || 'Yếu tố định giá',
    detail: factor.detail || factor.label || '',
    impact: factor.impact ?? '',
    value: factor.value ?? null,
  };
}

export const usePricingStore = create((set, get) => ({
  recommendations: [],
  history: [],
  isLoading: false,
  lastFetchedAt: 0,
  error: null,

  getPendingCount: () => {
    return get().recommendations.filter((r) => r.status?.toLowerCase() === 'pending').length;
  },

  fetchRecommendations: async (options = {}) => {
    const { silent = false } = options;
    const seq = ++pricingFetchSeq;
    const hasData = get().recommendations.length > 0;
    if (!silent && !hasData) {
      set({ isLoading: true, error: null });
    } else {
      set({ error: null });
    }
    try {
      const [resRecs, resHist] = await Promise.allSettled([
        apiClient.get('/pricing'),
        apiClient.get('/pricing/history'),
      ]);
      if (seq !== pricingFetchSeq) return;

      const extractErr = (reason, fallback) =>
        reason?.response?.data?.error?.message || reason?.message || fallback;

      const failedParts = [];
      if (resRecs.status === 'rejected') {
        failedParts.push(`Đề xuất giá (/pricing): ${extractErr(resRecs.reason, 'Lỗi kết nối')}`);
      }
      if (resHist.status === 'rejected') {
        failedParts.push(`Lịch sử giá (/pricing/history): ${extractErr(resHist.reason, 'Lỗi kết nối')}`);
      }

      let mapped = [];
      if (resRecs.status === 'fulfilled') {
        const payload = resRecs.value.data?.data || resRecs.value.data || [];
        const items = Array.isArray(payload) ? payload : [];

        mapped = items.map((item) => {
          const reason = item.reasonJson || {};
          const currentPrice = Number(item.currentPrice || 0);
          const suggestedPrice = Number(item.recommendedPrice || 0);
          const costPrice = Number(item.stockItem?.costPrice ?? reason.costPrice ?? 0);
          const factors = Array.isArray(reason.factors)
            ? reason.factors.map(normalizePricingFactor)
            : [];

          return {
            id: item.id,
            productId: item.stockItemId || item.stockItem?.id,
            productName: item.stockItem?.name || item.stockItem?.product?.name || `Mã hàng #${item.stockItemId}`,
            sku: item.stockItem?.sku || `SP-${item.stockItemId}`,
            category: item.stockItem?.product?.category?.name || item.stockItem?.category || 'Chung',
            currentPrice,
            costPrice,
            suggestedPrice,
            minPrice: Number(reason.minimumPrice || costPrice),
            action: item.action || 'MAINTAIN',
            priceDiff: suggestedPrice - currentPrice,
            pctDiff: currentPrice > 0 ? Number((((suggestedPrice - currentPrice) / currentPrice) * 100).toFixed(1)) : 0,
            marginBefore: currentPrice > 0 ? Number((((currentPrice - costPrice) / currentPrice) * 100).toFixed(1)) : 0,
            marginAfter: suggestedPrice > 0 ? Number((((suggestedPrice - costPrice) / suggestedPrice) * 100).toFixed(1)) : 0,
            confidence: Math.round(Number(item.confidence || 100)),
            status: String(item.status || 'PENDING').toLowerCase(),
            engineVersion: item.engineVersion || 'DecisionEngine',
            createdAt: item.createdAt || new Date().toISOString(),
            reasonSummary: factors[0]?.detail || factors[0]?.name || 'Đề xuất tối ưu giá từ thuật toán định giá kho hàng.',
            factors,
          };
        });
      }

      let history = [];
      if (resHist.status === 'fulfilled') {
        const hItems = resHist.value.data?.data || [];
        history = hItems.map((h) => ({
          id: h.id,
          recommendationId: h.recommendationId,
          productName: h.stockItem?.name || `Mã hàng #${h.stockItemId}`,
          sku: h.stockItem?.sku || '',
          oldPrice: Number(h.oldPrice),
          newPrice: Number(h.newPrice),
          action: Number(h.newPrice) > Number(h.oldPrice) ? 'TĂNG_GIÁ' : 'GIẢM_GIÁ',
          decidedAt: h.changedAt,
          decidedBy: h.changedBy?.fullName || h.changedBy?.email || 'Chủ shop',
          reason: h.reason || 'Cập nhật giá theo đề xuất hệ thống.',
        }));
      }

      set({
        recommendations: resRecs.status === 'fulfilled' ? mapped : get().recommendations,
        history: resHist.status === 'fulfilled' ? history : get().history,
        isLoading: false,
        error: failedParts.length ? failedParts.join(' | ') : null,
      });

      // If there are no current pending recommendations, trigger one calculation. This also refreshes
      // pending rows created by an older decision-engine version after a pricing formula changes.
      // The session guard prevents a store with nothing to suggest from recalculating on every refresh.
      const hasPendingRecommendations = mapped.some((item) => item.status === 'pending');
      if (resRecs.status === 'fulfilled' && !hasPendingRecommendations && !get().isCalculating && !autoRecalcTried) {
        autoRecalcTried = true;
        get().triggerRecalculate({ background: true });
      }
    } catch (err) {
      console.warn('Could not fetch pricing recommendations from backend:', err?.message);
      set({ recommendations: [], isLoading: false, error: err?.message });
    }
  },

  acceptRecommendation: async (id) => {
    try {
      await apiClient.post(`/pricing/${id}/accept`, { applyToStockItem: true });
      set((state) => ({
        recommendations: state.recommendations.map((r) =>
          r.id === id ? { ...r, status: 'accepted', decidedAt: new Date().toISOString() } : r
        ),
      }));
      await get().fetchRecommendations();
      useProductStore.setState({ lastFetchedAt: 0 });
      broadcastProductChange('PRICE_ACCEPTED', { id });
    } catch (err) {
      console.error('Error accepting recommendation:', err);
      throw err;
    }
  },

  rejectRecommendation: async (id, reason = '') => {
    try {
      await apiClient.post(`/pricing/${id}/reject`, { reason });
      set((state) => ({
        recommendations: state.recommendations.map((r) =>
          r.id === id ? { ...r, status: 'rejected', rejectReason: reason, decidedAt: new Date().toISOString() } : r
        ),
      }));
      await get().fetchRecommendations();
      useProductStore.setState({ lastFetchedAt: 0 });
      broadcastProductChange('PRICE_ACCEPTED', { id });
    } catch (err) {
      console.error('Error rejecting recommendation:', err);
      throw err;
    }
  },

  modifyRecommendation: async (id, customPrice, overrideMinMargin = false, reason = '') => {
    try {
      await apiClient.post(`/pricing/${id}/modify`, {
        customPrice: Number(customPrice),
        overrideMinMargin,
        reason,
      });
      set((state) => ({
        recommendations: state.recommendations.map((r) =>
          r.id === id
            ? {
                ...r,
                status: 'modified',
                finalPrice: customPrice,
                modifyReason: reason,
                decidedAt: new Date().toISOString(),
              }
            : r
        ),
      }));
      await get().fetchRecommendations();
      useProductStore.setState({ lastFetchedAt: 0 });
      broadcastProductChange('PRICE_ACCEPTED', { id });
    } catch (err) {
      console.error('Error modifying recommendation:', err);
      throw err;
    }
  },

  triggerRecalculate: async (options = {}) => {
    if (!options.background) {
      set({ isLoading: true });
    }
    set({ isCalculating: true });
    try {
      await apiClient.post('/decision-engine/recalculate');
      await get().fetchRecommendations();
      // No product-change broadcast here: recalculating suggestions changes no product, and the
      // broadcast made the sidebar refetch → auto-recalculate → broadcast again (an endless loop
      // that kept reloading the POS product grid).
    } catch (err) {
      console.error('Error recalculating pricing engine:', err);
      // Background refreshes stay silent; a user-triggered recalculation must see the failure.
      if (!options.background) throw err;
    } finally {
      set({ isLoading: false, isCalculating: false });
    }
  },

  resetRecommendations: () => {
    return get().triggerRecalculate();
  },
}));
