/**
 * productStore.js — lấy dữ liệu từ backend API thật.
 * Không còn hardcode sản phẩm.
 */
import { create } from 'zustand';
import { apiGetProducts, apiGetCategories, apiCreateProduct, apiUpdateProduct, apiDeleteProduct } from '../../services/productService';
import { queryClient, queryKeys } from '../../lib/queryClient';

// ─── Categories matching Database & UI (Chính xác 7 danh mục chuẩn) ───
export const CATEGORIES = [
  { value: 'tpcn', id: 'tpcn', label: 'Thực phẩm', labelEn: 'Food & Groceries', icon: '📦', color: 'emerald' },
  { value: 'drink', id: 'drink', label: 'Đồ uống', labelEn: 'Beverages', icon: '☕', color: 'blue' },
  { value: 'spice', id: 'spice', label: 'Gia vị & Đồ khô', labelEn: 'Spices & Dry Goods', icon: '🧂', color: 'amber' },
  { value: 'house', id: 'house', label: 'Đồ dùng gia đình', labelEn: 'Household Goods', icon: '🧹', color: 'indigo' },
  { value: 'care', id: 'care', label: 'Chăm sóc cá nhân', labelEn: 'Personal Care', icon: '🧴', color: 'pink' },
  { value: 'office', id: 'office', label: 'Đồ dùng văn phòng', labelEn: 'Office Supplies', icon: '📎', color: 'cyan' },
  { value: 'misc', id: 'misc', label: 'Tiêu dùng khác', labelEn: 'Other Consumables', icon: '🔋', color: 'slate' },
];

// Mapping các tên/mã cũ hoặc biến thể về 7 danh mục chính thức
export const CATEGORY_ALIASES = {
  'thuc-pham': 'tpcn',
  'do-an': 'tpcn',
  'do-uong': 'drink',
  'gia-vi': 'spice',
  'gia-dinh': 'house',
  'gia-dung': 'house',
  'ca-nhan': 'care',
  'van-phong': 'office',
  'tieu-dung': 'misc',
};

export function getCategoryCanonical(cat) {
  if (!cat) return 'misc';
  const c = String(cat).toLowerCase().trim();
  return CATEGORY_ALIASES[c] || c;
}

export const UNIT_TRANSLATIONS = {
  'Cái': 'Piece',
  'Hộp': 'Box',
  'Chai': 'Bottle',
  'Túi': 'Bag',
  'Kg': 'Kg',
  'Gói': 'Pack',
  'Thùng': 'Carton',
  'Lọ': 'Jar',
  'Cuộn': 'Roll',
  'Đôi': 'Pair',
  'Bộ': 'Set',
  'Tờ': 'Sheet',
};

export function formatUnit(u, isEn) {
  if (!isEn) return u;
  return UNIT_TRANSLATIONS[u] || u;
}

export function formatCategoryName(nameOrValue, isEn) {
  if (!nameOrValue) return isEn ? 'Uncategorized' : 'Chưa phân loại';
  if (!isEn) return nameOrValue;
  const canonical = getCategoryCanonical(nameOrValue);
  const found = CATEGORIES.find(c => c.value === canonical || c.label.toLowerCase() === String(nameOrValue).toLowerCase());
  if (found) return found.labelEn;
  const directMap = {
    'Thực phẩm': 'Food & Groceries',
    'Đồ uống': 'Beverages',
    'Gia vị & Đồ khô': 'Spices & Dry Goods',
    'Đồ dùng gia đình': 'Household Goods',
    'Chăm sóc cá nhân': 'Personal Care',
    'Đồ dùng văn phòng': 'Office Supplies',
    'Tiêu dùng khác': 'Other Consumables',
  };
  return directMap[nameOrValue] || nameOrValue;
}

export const UNITS = ['Cái', 'Hộp', 'Chai', 'Túi', 'Kg', 'Gói', 'Thùng', 'Lọ', 'Cuộn', 'Đôi', 'Bộ', 'Tờ'];

const PRODUCT_CACHE_TTL_MS = 60_000;
let productsRequest = null;
let productsRequestKey = null;
let productsFetchSeq = 0;
let productMutationSeq = 0;
const activeItemMutations = new Map();

function getProductCacheKey() {
  try {
    const stored = JSON.parse(localStorage.getItem('stockpilot-auth') || '{}');
    const state = stored.state || stored;
    return String(state.user?.storeId || state.user?.store?.id || state.user?.id || state.token || 'anonymous');
  } catch  {
    return 'anonymous';
  }
}

function safeNum(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (typeof val === 'object') {
    if (typeof val.toNumber === 'function') return val.toNumber();
    if (Array.isArray(val.d) && val.d.length > 0) {
      return Number(val.d[0]) * (val.s < 0 ? -1 : 1);
    }
    return 0;
  }
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

export function normalizeProduct(p) {
  if (!p) return null;
  const si = p.stockItems?.[0] || {};
  const stockQty = p.stockItems && p.stockItems.length > 0
    ? p.stockItems.reduce((acc, item) => acc + (item.balances?.reduce((sum, b) => sum + (b.quantity || 0), 0) ?? 0), 0)
    : (p.stock || 0);
  const cost = safeNum(si.costPrice ?? p.costPrice);
  const sale = safeNum(si.sellingPrice ?? p.salePrice ?? p.price);
  const rawCat = p.category?.code?.toLowerCase() || (typeof p.category === 'string' ? p.category.toLowerCase() : '') || 'misc';
  const catCode = getCategoryCanonical(rawCat);
  const matchedCat = CATEGORIES.find(c => c.value === catCode);
  const catName = p.category?.name || matchedCat?.label || (typeof p.category === 'string' ? p.category : 'Khác');

  return {
    ...p,
    id: p.id,
    name: p.name,
    code: p.code || si.sku || `SP-${p.id}`,
    sku: si.sku || p.code || `SP-${p.id}`,
    barcode: si.barcode || p.barcode || p.code || '',
    stock: stockQty,
    costPrice: cost,
    salePrice: sale,
    price: sale,
    sellingPrice: sale,
    imageUrl: p.imageUrl || '',
    expiryDate: p.expiryDate || null,
    hasExpiry: Boolean(p.expiryDate),
    unit: p.unit || 'Cái',
    status: (p.isActive ?? true) ? 'active' : 'inactive',
    alertThreshold: si.minStockLevel ?? p.alertThreshold ?? 10,
    category: catCode,
    categoryLabel: catName,
    categoryName: catName,
    stockItems: p.stockItems || [],
  };
}

export function notifyPricingSync(reason = 'PRODUCT_CHANGED') {
  if (typeof window === 'undefined') return;
  queryClient.invalidateQueries({ queryKey: queryKeys.pricing.all(), refetchType: 'none' });
  queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all(), refetchType: 'none' });
  try {
    window.dispatchEvent(new CustomEvent('stockpilot_pricing_sync', { detail: { reason } }));
  } catch {}
}

import { captureSyncScope, emitDomainChange } from '../../lib/syncBus';
import { useAuthStore } from './authStore';

let delayedProductDecisionSyncTimer = null;

export function broadcastProductChange(action, _data, scope) {
  if (typeof window === 'undefined') return;
  emitDomainChange(['products', 'inventory', 'alerts', 'pricing', 'dashboard'], {
    ...scope,
    reason: action,
  });
  const scheduledStoreId = scope?.storeId ?? useAuthStore.getState()?.user?.storeId;
  if (delayedProductDecisionSyncTimer) {
    clearTimeout(delayedProductDecisionSyncTimer);
  }
  delayedProductDecisionSyncTimer = setTimeout(() => {
    delayedProductDecisionSyncTimer = null;
    const currentStoreId = useAuthStore.getState()?.user?.storeId;
    if (scheduledStoreId != null && String(currentStoreId ?? '') !== String(scheduledStoreId)) return;
    emitDomainChange(['alerts', 'pricing', 'dashboard'], {
      ...scope,
      storeId: currentStoreId,
      reason: `${action}_delayed`,
    });
  }, 1200);
}

export const useProductStore = create((set, get) => ({
  products: [],
  categories: [],
  isLoading: false,
  error: null,
  pagination: { page: 1, limit: 500, total: 0 },
  lastFetchedAt: 0,
  cacheKey: null,

  // ─── Load sản phẩm từ API ───
  fetchProducts: async (params = {}) => {
    const { force = false, ...requestParams } = params;
    const cacheKey = getProductCacheKey();
    let state = get();
    if (state.cacheKey !== cacheKey) {
      set({ products: [], lastFetchedAt: 0, cacheKey });
      state = get();
    }
    const hasFreshCache = state.products.length > 0 && (Date.now() - state.lastFetchedAt) < PRODUCT_CACHE_TTL_MS;
    if (!force && hasFreshCache) return state.products;
    if (productsRequest && productsRequestKey === cacheKey) return productsRequest;

    const seq = ++productsFetchSeq;
    set({ isLoading: state.products.length === 0, error: null });
    productsRequestKey = cacheKey;
    productsRequest = (async () => {
    try {
      const data = await apiGetProducts({ page: 1, limit: 500, ...requestParams });
      if (seq !== productsFetchSeq) return get().products;
      const rawItems = Array.isArray(data) ? data : (data.items || data.data || []);
      const items = rawItems.map(normalizeProduct).filter(Boolean);
      // Sort products ascending from 1 onwards (SP1, SP2, SP3...)
      items.sort((a, b) => {
        const numA = parseInt(String(a.code || a.id).replace(/\D/g, ''), 10) || Number(a.id) || 0;
        const numB = parseInt(String(b.code || b.id).replace(/\D/g, ''), 10) || Number(b.id) || 0;
        return numA - numB;
      });
      set({
        products: items,
        isLoading: false,
        lastFetchedAt: Date.now(),
        cacheKey,
        pagination: { total: data.total ?? items.length, page: data.page || 1, limit: data.limit || 500 }
      });
      return items;
    } catch (err) {
      if (seq !== productsFetchSeq) return get().products;
      const msg = err?.response?.data?.error?.message || err?.message || 'Lỗi tải sản phẩm';
      console.warn('[productStore.fetchProducts]', msg);
      set({ error: msg, isLoading: false });
      return get().products;
    } finally {
      productsRequest = null;
      productsRequestKey = null;
    }
    })();
    return productsRequest;
  },

  // ─── Load categories từ API ───
  fetchCategories: async () => {
    try {
      const data = await apiGetCategories();
      const items = Array.isArray(data) ? data : (data.items || []);
      set({ categories: items });
    } catch  {}
  },

  // ─── Thêm sản phẩm ───
  addProduct: async (payload) => {
    const scope = captureSyncScope();
    const data = await apiCreateProduct(payload);
    const item = normalizeProduct(data) || data;
    if (String(useAuthStore.getState().user?.storeId ?? '') !== String(scope.storeId ?? '')) {
      return item;
    }
    try { localStorage.removeItem('stockpilot_overrides'); } catch  {}
    set((state) => {
      const exists = state.products.some((p) => p.id === item?.id);
      const nextProducts = exists
        ? state.products.map((p) => (p.id === item.id ? item : p))
        : [item, ...state.products];
      return {
        products: nextProducts,
        lastFetchedAt: Date.now(),
        pagination: {
          ...state.pagination,
          total: exists ? state.pagination.total : (state.pagination.total || state.products.length) + 1,
        },
      };
    });
    broadcastProductChange('CREATE', item, scope);
    return item;
  },

  // ─── Cập nhật sản phẩm ───
  updateProduct: async (id, payload) => {
    const scope = captureSyncScope();
    try { localStorage.removeItem('stockpilot_overrides'); } catch  {}
    const updated = await apiUpdateProduct(id, payload);
    if (String(useAuthStore.getState().user?.storeId ?? '') !== String(scope.storeId ?? '')) {
      return updated;
    }
    const normalized = normalizeProduct(updated);
    if (normalized) {
      set((state) => ({
        products: state.products.map((p) => (p.id === id ? normalized : p)),
      }));
    } else {
      set((state) => ({
        products: state.products.map((p) =>
          p.id === id
            ? {
                ...p,
                ...payload,
                name: payload.name ?? p.name,
                salePrice: payload.salePrice !== undefined ? Number(payload.salePrice) : p.salePrice,
                price: payload.salePrice !== undefined ? Number(payload.salePrice) : p.price,
                sellingPrice: payload.salePrice !== undefined ? Number(payload.salePrice) : p.sellingPrice,
                costPrice: payload.costPrice !== undefined ? Number(payload.costPrice) : p.costPrice,
                imageUrl: payload.imageUrl !== undefined ? payload.imageUrl : p.imageUrl,
                stockItems: p.stockItems?.map((si) => ({
                  ...si,
                  sellingPrice: payload.salePrice !== undefined ? Number(payload.salePrice) : si.sellingPrice,
                  costPrice: payload.costPrice !== undefined ? Number(payload.costPrice) : si.costPrice,
                })),
              }
            : p
        ),
      }));
    }
    broadcastProductChange('UPDATE', { id, payload }, scope);
    return updated;
  },

  // ─── Xóa sản phẩm (optimistic) ───
  removeProduct: (id) => {
    const scope = captureSyncScope();
    set((state) => ({ products: state.products.filter((p) => p.id !== id) }));
    broadcastProductChange('DELETE', { id }, scope);
  },

  // ─── Aliases tương thích với code cũ (rollback đúng item theo mutationId, không ghi đè thao tác mới hơn) ───
  deleteProduct: async (id) => {
    const scope = captureSyncScope();
    const currentList = get().products;
    const targetIndex = currentList.findIndex((p) => p.id === id);
    const targetSnapshot = targetIndex >= 0 ? currentList[targetIndex] : null;
    const mutationId = ++productMutationSeq;
    activeItemMutations.set(id, mutationId);

    set((state) => ({
      products: state.products.filter((p) => p.id !== id),
      pagination: {
        ...state.pagination,
        total: Math.max(0, (state.pagination.total ?? state.products.length) - (targetSnapshot ? 1 : 0)),
      },
    }));

    try {
      await apiDeleteProduct(id);
      if (activeItemMutations.get(id) === mutationId) {
        activeItemMutations.delete(id);
      }
      broadcastProductChange('DELETE', { id }, scope);
    } catch (e) {
      // Chỉ rollback đúng item này nếu chưa có mutation mới hơn tác động lên chính item id này
      if (
        activeItemMutations.get(id) === mutationId &&
        String(useAuthStore.getState().user?.storeId ?? '') === String(scope.storeId ?? '')
      ) {
        activeItemMutations.delete(id);
        if (targetSnapshot) {
          set((state) => {
            if (state.products.some((p) => p.id === id)) return state;
            const next = [...state.products];
            const insertAt = Math.min(Math.max(0, targetIndex), next.length);
            next.splice(insertAt, 0, targetSnapshot);
            return {
              products: next,
              pagination: {
                ...state.pagination,
                total: (state.pagination.total ?? state.products.length) + 1,
              },
            };
          });
        }
      }
      throw e;
    }
  },

  toggleProductStatus: async (id) => {
    const scope = captureSyncScope();
    const p = get().products.find((item) => item.id === id);
    if (!p) return;
    const prevIsActive = p.isActive ?? (p.status === 'active');
    const prevStatus = p.status ?? (prevIsActive ? 'active' : 'inactive');
    const nextActive = !prevIsActive;
    const mutationId = ++productMutationSeq;
    activeItemMutations.set(id, mutationId);

    set((state) => ({
      products: state.products.map((item) =>
        item.id === id
          ? {
              ...item,
              isActive: nextActive,
              status: nextActive ? 'active' : 'inactive',
            }
          : item
      ),
    }));

    try {
      await apiUpdateProduct(id, { isActive: nextActive });
      if (activeItemMutations.get(id) === mutationId) {
        activeItemMutations.delete(id);
      }
      broadcastProductChange('UPDATE', { id, isActive: nextActive, status: nextActive ? 'active' : 'inactive' }, scope);
    } catch (e) {
      // Chỉ rollback đúng item id nếu mutationId vẫn là mới nhất cho item đó
      if (
        activeItemMutations.get(id) === mutationId &&
        String(useAuthStore.getState().user?.storeId ?? '') === String(scope.storeId ?? '')
      ) {
        activeItemMutations.delete(id);
        set((state) => ({
          products: state.products.map((item) =>
            item.id === id
              ? {
                  ...item,
                  isActive: prevIsActive,
                  status: prevStatus,
                }
              : item
          ),
        }));
      }
      throw e;
    }
  },

  resetToDefault: () => {
    get().fetchProducts();
  },
}));

useAuthStore.subscribe((state, prevState) => {
  const nextKey = `${state.user?.id ?? ''}:${state.user?.storeId ?? ''}`;
  const prevKey = `${prevState.user?.id ?? ''}:${prevState.user?.storeId ?? ''}`;
  if (nextKey === prevKey) return;
  productMutationSeq += 1;
  activeItemMutations.clear();
  useProductStore.setState({
    products: [],
    categories: [],
    isLoading: false,
    error: null,
    lastFetchedAt: 0,
    pagination: { page: 1, limit: 500, total: 0 },
  });
});
