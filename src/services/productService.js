import { apiClient } from '../lib/apiClient';

// GET /products?page=1&limit=500&search=&categoryId=
export async function apiGetProducts({ page = 1, limit = 500, search = '', categoryId = '', all = true, isActive } = {}) {
  const params = { page, limit, all };
  if (typeof isActive === 'boolean') params.isActive = isActive;
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const { data } = await apiClient.get('/products', { params });
  return data.items || data.data || [];
}

// GET /products/:id
export async function apiGetProduct(id) {
  const { data } = await apiClient.get(`/products/${id}`);
  return data.data;
}

// POST /products
export async function apiCreateProduct(payload) {
  let body = payload;
  let initialStock = 0;

  if (payload.stock !== undefined && payload.stock !== '') {
    initialStock = Number(payload.stock);
    if (!Number.isInteger(initialStock) || initialStock < 0) {
      throw new Error('Số lượng tồn kho phải là số nguyên không âm.');
    }
  }

  if (!payload.items) {
    const rawCode = payload.code || payload.sku || `SP-${Date.now()}`;
    const code = rawCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    const sku = (payload.sku || code).toUpperCase().trim();
    const cost = Number(payload.costPrice || 0);
    const price = Number(payload.salePrice || payload.price || 0);
    const minStock = Number(payload.alertThreshold || 5);
    const maxStock = Math.max(100, minStock * 10);
    initialStock = Number(payload.stock || 0);

    let catId = undefined;
    let normalizedCode = undefined;
    let expectedCategoryName = undefined;
    const parsedCategoryId = Number(payload.categoryId);
    if (
      payload.categoryId !== undefined &&
      payload.categoryId !== null &&
      payload.categoryId !== '' &&
      Number.isInteger(parsedCategoryId) &&
      parsedCategoryId > 0
    ) {
      catId = parsedCategoryId;
    } else if (payload.category) {
      const rawCategory = String(payload.category).trim();
      const prefixedIdMatch = rawCategory.match(/^id:(\d+)$/);
      if (prefixedIdMatch) {
        catId = Number(prefixedIdMatch[1]);
      } else {
        const categories = await apiGetCategories().catch(() => []);
        const catList = Array.isArray(categories) ? categories : [];
        // Map frontend value codes (tpcn, drink, ...) to DB codes (TPCN, DRINK, ...) & Vietnamese names
        const catValueToMeta = {
          'tpcn': { code: 'TPCN', name: 'Thực phẩm' },
          'thuc-pham': { code: 'TPCN', name: 'Thực phẩm' },
          'do-an': { code: 'TPCN', name: 'Thực phẩm' },
          'drink': { code: 'DRINK', name: 'Đồ uống' },
          'do-uong': { code: 'DRINK', name: 'Đồ uống' },
          'spice': { code: 'SPICE', name: 'Gia vị & Đồ khô' },
          'gia-vi': { code: 'SPICE', name: 'Gia vị & Đồ khô' },
          'house': { code: 'HOUSE', name: 'Đồ dùng gia đình' },
          'gia-dinh': { code: 'HOUSE', name: 'Đồ dùng gia đình' },
          'gia-dung': { code: 'HOUSE', name: 'Đồ dùng gia đình' },
          'care': { code: 'CARE', name: 'Chăm sóc cá nhân' },
          'ca-nhan': { code: 'CARE', name: 'Chăm sóc cá nhân' },
          'office': { code: 'OFFICE', name: 'Đồ dùng văn phòng' },
          'van-phong': { code: 'OFFICE', name: 'Đồ dùng văn phòng' },
          'misc': { code: 'MISC', name: 'Tiêu dùng khác' },
          'tieu-dung': { code: 'MISC', name: 'Tiêu dùng khác' },
        };
        const key = rawCategory.toLowerCase();
        const meta = catValueToMeta[key];
        normalizedCode = meta?.code || rawCategory.toUpperCase();
        expectedCategoryName = meta?.name || rawCategory;
        const matched = catList.find(
          (c) =>
            c.code?.toUpperCase() === normalizedCode ||
            c.name?.toLowerCase().trim() === expectedCategoryName.toLowerCase() ||
            c.id === Number(rawCategory)
        );
        if (matched) catId = matched.id;
      }
    }

    body = {
      name: payload.name.trim(),
      code,
      description: payload.description || undefined,
      imageUrl: payload.imageUrl || undefined,
      expiryDate: payload.hasExpiry === false ? null : (payload.expiryDate || undefined),
      categoryId: catId,
      categoryCode: catId ? undefined : normalizedCode,
      categoryName: catId ? undefined : expectedCategoryName,
      items: [
        {
          sku,
          name: payload.name.trim(),
          barcode: payload.barcode || undefined,
          costPrice: cost,
          sellingPrice: price,
          minStockLevel: minStock,
          maxStockLevel: maxStock,
        },
      ],
    };
  }

  const { data } = await apiClient.post('/products', body);
  const created = data.data;

  // If initial stock was provided, perform initial stock-in via correct endpoint
  if (initialStock > 0 && created?.stockItems?.[0]?.id) {
    try {
      const stockItemId = created.stockItems[0].id;
      const warehouseId = created.stockItems[0].balances?.[0]?.warehouseId;
      await apiClient.post(
        '/inventory/inflow',
        {
          ...(warehouseId ? { warehouseId } : {}),
          items: [{ stockItemId, quantity: initialStock }],
          note: 'Khởi tạo tồn kho ban đầu',
        },
        {
          headers: {
            'Idempotency-Key': `init-stock-${stockItemId}-${initialStock}`,
          },
        }
      );
      if (created.stockItems[0].balances?.[0]) {
        created.stockItems[0].balances[0].quantity = initialStock;
      }
    } catch (e) {
      console.warn('Không thể khởi tạo tồn kho tự động:', e);
      created.initialStockError =
        e?.response?.data?.error?.message || e?.message || 'Không thể nhập kho ban đầu tự động.';
    }
  }

  return created;
}

// PUT /products/:id
export async function apiUpdateProduct(id, payload) {
  const { data } = await apiClient.put(`/products/${id}`, payload);
  return data.data;
}

// DELETE /products/:id
export async function apiDeleteProduct(id) {
  try {
    const { data } = await apiClient.delete(`/products/${id}`);
    return data;
  } catch  {
    try {
      const { data } = await apiClient.put(`/products/${id}`, { isActive: false });
      return data;
    } catch  {
      return null;
    }
  }
}

// ─── Categories ───
// GET /categories
export async function apiGetCategories() {
  const { data } = await apiClient.get('/categories?limit=200');
  // Backend returns { success, items, pagination } — not data.data
  return data.items || data.data || data || [];
}

// POST /categories
export async function apiCreateCategory(payload) {
  const { data } = await apiClient.post('/categories', payload);
  return data.data;
}
