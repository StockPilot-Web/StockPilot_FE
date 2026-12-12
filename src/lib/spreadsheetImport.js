// Đọc file Excel/CSV xuất từ phần mềm bán hàng khác (KiotViet, Sapo, MISA eShop...) hoặc file tự soạn
// và chuyển thành dữ liệu cho API nhập của StockPilot. Cột được nhận diện theo tên (không phân biệt hoa thường,
// có dấu hay không dấu, bỏ qua dấu *), nên chịu được việc mỗi phần mềm đặt tên và thứ tự cột khác nhau.

import { MAX_PRODUCT_PRICE } from '../utils/priceValidation';

export const IMPORT_KINDS = {
  PRODUCTS: 'PRODUCTS',
  SALES: 'SALES',
};

// Tên cột chuẩn hóa (bỏ dấu, chữ thường, bỏ ký tự đặc biệt) → trường của StockPilot. Thứ tự = độ ưu tiên.
const PRODUCT_COLUMNS = {
  sku: ['mahang', 'mahanghoa', 'masku', 'masp', 'masanpham', 'sku', 'mavattu'],
  productName: ['tenhang', 'tenhanghoa', 'tensanpham', 'tenvattu', 'productname', 'ten'],
  // "Loại hàng hóa" trong mẫu Excel miễn phí của KiotViet là nhóm hàng; khác "Loại hàng" (hàng hóa/dịch vụ) của file xuất.
  categoryName: ['nhomhang3cap', 'nhomhang', 'danhmuc', 'nhomsanpham', 'loaisanpham', 'loaihanghoa', 'nhomvattu', 'category', 'categoryname'],
  barcode: ['mavach', 'barcode', 'mabarcode'],
  // Sapo: "LC_CN1_Giá vốn khởi tạo" (giá vốn theo chi nhánh) được ưu tiên hơn "PL_Giá nhập".
  costPrice: ['giavon', 'giavonkhoitao', 'gianhap', 'costprice'],
  sellingPrice: ['giaban', 'giabanle', 'dongiaban', 'sellingprice', 'gia'],
  // Phiếu kiểm kho có cả số đếm thực tế lẫn số trên phần mềm cũ: số đếm thực tế đáng tin hơn nên đứng trước.
  initialQuantity: [
    'tonkhothucte', 'tonthucte', 'soluongthucte', 'thucte',
    'tonkho', 'tonkhohientai', 'tonkhobandau', 'soluongton', 'soluongtonkho', 'soluonghangcotrongkho', 'soluongtrongkho',
    'ton', 'initialquantity', 'soluong',
    'tonapp', 'tonkhotrenapp', 'tonkhohientaitrenapp',
  ],
  minStockLevel: ['tonnhonhat', 'tontoithieu', 'minstocklevel'],
  maxStockLevel: ['tonlonnhat', 'tontoida', 'maxstocklevel'],
  productType: ['loaihang'],
  isSelling: ['dangkinhdoanh'],
  // StockPilot chưa lưu đơn vị tính; ĐVT chỉ dùng để ghép giá vốn theo "Tên (ĐVT)" ở trang giá vốn.
  unit: ['dvt', 'donvitinh', 'donvi', 'unit'],
};

const SALES_COLUMNS = {
  externalOrderId: ['mahoadon', 'mahd', 'madonhang', 'sochungtu', 'chungtu', 'externalorderid', 'orderid'],
  soldAt: [
    'thoigian', 'thoigiantao', 'ngayban', 'ngaytaodon', 'ngaydathang', 'ngaychungtu', 'ngaythang', 'ngaythangphatsinh',
    'ngaytao', 'ngay', 'soldat',
  ],
  sku: ['mahang', 'mahanghoa', 'masku', 'masp', 'masanpham', 'sku'],
  quantity: ['soluong', 'soluongsanpham', 'sl', 'quantity'],
  // "Giá bán" trong chi tiết hóa đơn KiotViet là giá sau giảm; "Đơn giá" là giá niêm yết.
  unitPrice: ['giaban', 'giasanpham', 'unitprice', 'gia'],
  listPrice: ['dongia'],
  costPrice: ['giavon', 'costprice'],
  // File đơn hàng Sapo theo sản phẩm chỉ có tổng tiền dòng: suy ra đơn giá = thành tiền / số lượng.
  lineTotal: ['thanhtien', 'tongtientungsanpham', 'tongtien'],
  status: ['trangthai', 'trangthaidonhang', 'trangthaihoadon'],
};

export const FIELD_LABELS = {
  sku: 'Mã hàng',
  productName: 'Tên hàng',
  categoryName: 'Nhóm hàng',
  barcode: 'Mã vạch',
  costPrice: 'Giá vốn',
  sellingPrice: 'Giá bán',
  initialQuantity: 'Tồn kho',
  minStockLevel: 'Tồn nhỏ nhất',
  maxStockLevel: 'Tồn lớn nhất',
  productType: 'Loại hàng',
  isSelling: 'Đang kinh doanh',
  unit: 'ĐVT (để ghép giá vốn)',
  externalOrderId: 'Mã hóa đơn',
  soldAt: 'Thời gian bán',
  quantity: 'Số lượng',
  unitPrice: 'Giá bán',
  listPrice: 'Đơn giá',
  status: 'Trạng thái',
  lineTotal: 'Thành tiền',
};

const REQUIRED = {
  PRODUCTS: ['productName'],
  SALES: ['sku', 'quantity', 'soldAt'],
};

const MAX_HEADER_SCAN_ROWS = 10;
const DEFAULT_MAX_STOCK = 1000;
// Loại hàng KiotViet không có tồn kho thật: bỏ qua khi nhập.
const NON_STOCK_TYPES = ['dichvu', 'combodonggoi', 'combo'];

// Sapo đặt tiền tố cho cột giá/tồn: "PL_" (bảng giá) và "LC_<mã chi nhánh>_" (theo chi nhánh).
const SAPO_PREFIX = /^\s*(PL|LC_[A-Za-z0-9]+)_/i;

export function normalizeHeader(value) {
  return String(value ?? '')
    .replace(SAPO_PREFIX, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function matchColumns(headerRow, columns) {
  const normalized = headerRow.map(normalizeHeader);
  const mapping = {};
  const used = new Set();
  for (const [field, aliases] of Object.entries(columns)) {
    for (const alias of aliases) {
      const index = normalized.findIndex((h, i) => h === alias && !used.has(i));
      if (index !== -1) {
        mapping[field] = index;
        used.add(index);
        break;
      }
    }
  }
  return mapping;
}

function missingFields(mapping, kind) {
  const missing = REQUIRED[kind].filter((field) => mapping[field] === undefined);
  // Hóa đơn cần ít nhất một cột giá: "Giá bán" hoặc "Đơn giá".
  if (kind === IMPORT_KINDS.SALES && mapping.unitPrice === undefined && mapping.listPrice === undefined && mapping.lineTotal === undefined) {
    missing.push('unitPrice');
  }
  return missing;
}

function isComplete(mapping, kind) {
  return missingFields(mapping, kind).length === 0;
}

/**
 * Tìm dòng tiêu đề (trong 10 dòng đầu) và đoán loại file.
 * Trả về { kind, headerIndex, headers, mapping, missing } hoặc kind = null nếu không nhận ra.
 */
export function detectSheet(rows, preferredKind) {
  const kinds = preferredKind ? [preferredKind] : [IMPORT_KINDS.SALES, IMPORT_KINDS.PRODUCTS];
  let best = null;

  for (let i = 0; i < Math.min(rows.length, MAX_HEADER_SCAN_ROWS); i += 1) {
    for (const kind of kinds) {
      const mapping = matchColumns(rows[i] || [], kind === IMPORT_KINDS.SALES ? SALES_COLUMNS : PRODUCT_COLUMNS);
      const score = Object.keys(mapping).length + (isComplete(mapping, kind) ? 100 : 0);
      if (!best || score > best.score) best = { kind, headerIndex: i, mapping, score };
    }
  }

  if (!best || best.score < 2) return { kind: null, headerIndex: -1, headers: [], mapping: {}, missing: [] };
  const missing = missingFields(best.mapping, best.kind);
  return {
    kind: best.kind,
    headerIndex: best.headerIndex,
    headers: (rows[best.headerIndex] || []).map((h) => String(h ?? '')),
    mapping: best.mapping,
    missing,
  };
}

function cell(row, mapping, field) {
  const index = mapping[field];
  if (index === undefined) return undefined;
  const value = row[index];
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  return value;
}

function text(value) {
  return value === undefined ? '' : String(value).trim();
}

/** "1.250.000", "1,250,000", "1250000.5", 1250000 → số. Trả về undefined nếu không đọc được. */
export function parseNumber(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  let s = String(value).trim().replace(/\s|₫|đ|vnd/gi, '');
  if (s === '') return undefined;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    // Dấu xuất hiện sau cùng là dấu thập phân.
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma !== -1) {
    s = /,\d{3}(,|$)/.test(s) && !/,\d{1,2}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (lastDot !== -1 && /\.\d{3}(\.|$)/.test(s) && !/\.\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** Date của Excel, "dd/MM/yyyy[ HH:mm[:ss]]" (kiểu KiotViet) hoặc ISO → Date. */
export function parseDate(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    // read-excel-file returns the cell's wall-clock time as UTC; the cell is Vietnam time (UTC+7).
    return new Date(Date.UTC(
      value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(),
      value.getUTCHours() - 7, value.getUTCMinutes(), value.getUTCSeconds()
    ));
  }
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const [, d, mo, y, h = '0', mi = '0', se = '0'] = m;
    // Giờ trong file KiotViet là giờ Việt Nam (UTC+7).
    const date = new Date(Date.UTC(+y, +mo - 1, +d, +h - 7, +mi, +se));
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  const iso = new Date(s);
  return Number.isNaN(iso.getTime()) ? undefined : iso;
}

function slugCode(name) {
  return (
    normalizeHeader(name)
      .toUpperCase()
      .slice(0, 40) || 'KHAC'
  );
}

const formatQuantity = (n) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

/**
 * Đọc một ô số của dòng: ô trống → undefined; ô có chữ không đọc được (vd. "#VALUE!") → undefined kèm cảnh báo.
 */
function numberCell(row, mapping, field, onUnreadable) {
  const raw = cell(row, mapping, field);
  const value = parseNumber(raw);
  if (raw !== undefined && value === undefined) onUnreadable(`${FIELD_LABELS[field]} "${text(raw)}" không đọc được, tạm để 0`, field);
  return value;
}

/** StockPilot chỉ lưu tồn kho số nguyên ≥ 0: trả về số sẽ lưu và lý do nếu phải đổi so với file. */
function toStockQuantity(quantity) {
  if (quantity === undefined) return { value: 0 };
  if (quantity < 0) return { value: 0, warning: `Tồn kho âm ${formatQuantity(quantity)} được đưa về 0` };
  const value = Math.round(quantity);
  if (value !== quantity) {
    return { value, warning: `Tồn kho ${formatQuantity(quantity)} được làm tròn thành ${formatQuantity(value)} (chỉ lưu số nguyên)` };
  }
  return { value };
}

/**
 * Chuyển các dòng dữ liệu thành payload cho POST /import/preview (sản phẩm).
 * Trả về { items, skipped: [{ row, reason }], warnings: [{ row, sku, field, message }] }.
 * Mỗi item có thêm `excelRow`, `hasQuantity`, `hasCostPrice`, `unit` chỉ dùng phía trình duyệt: xem `toProductPayload`.
 * `warnings` là các dòng vẫn được nhập nhưng giá trị bị đổi so với file. `row` là số dòng trong Excel (bắt đầu từ 1).
 */
export function toProductItems(rows, detection) {
  const { headerIndex, mapping } = detection;
  const items = [];
  const skipped = [];
  const warnings = [];

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const excelRow = headerIndex + i + 2;
    if (!row || row.every((v) => v === null || v === undefined || String(v).trim() === '')) return;

    const sku = text(cell(row, mapping, 'sku'));
    const productName = text(cell(row, mapping, 'productName'));
    if (!productName) {
      skipped.push({ row: excelRow, reason: 'Thiếu tên hàng' });
      return;
    }
    const type = normalizeHeader(cell(row, mapping, 'productType'));
    if (type && NON_STOCK_TYPES.includes(type)) {
      skipped.push({ row: excelRow, reason: `Bỏ qua loại hàng "${text(cell(row, mapping, 'productType'))}" (không quản lý tồn kho)` });
      return;
    }

    // KiotViet ghi nhóm nhiều cấp dạng "Đồ uống>>Trà": lấy cấp cuối làm danh mục.
    const categoryPath = text(cell(row, mapping, 'categoryName'));
    const categoryName = categoryPath ? categoryPath.split('>>').map((s) => s.trim()).filter(Boolean).pop() : 'Chưa phân loại';
    const warn = (message, field) => warnings.push({ row: excelRow, sku, field, message });
    const quantityInFile = numberCell(row, mapping, 'initialQuantity', warn);
    const quantity = toStockQuantity(quantityInFile);
    if (quantity.warning) warn(quantity.warning, 'initialQuantity');
    const costPrice = numberCell(row, mapping, 'costPrice', warn);
    const sellingPrice = numberCell(row, mapping, 'sellingPrice', warn);
    if (costPrice !== undefined && costPrice > MAX_PRODUCT_PRICE) {
      warn(
        `Giá vốn (${costPrice.toLocaleString('vi-VN')} đ) vượt quá 1.000.000.000 đ — nghi ngờ lệch cột mã vạch`,
        'costPrice'
      );
    }
    if (sellingPrice !== undefined && sellingPrice > MAX_PRODUCT_PRICE) {
      warn(
        `Giá bán (${sellingPrice.toLocaleString('vi-VN')} đ) vượt quá 1.000.000.000 đ — nghi ngờ lệch cột mã vạch`,
        'sellingPrice'
      );
    }
    const minStock = parseNumber(cell(row, mapping, 'minStockLevel'));
    const maxStock = parseNumber(cell(row, mapping, 'maxStockLevel'));
    const min = minStock !== undefined && minStock > 0 ? Math.round(minStock) : 0;
    const max = maxStock !== undefined && maxStock > 0 ? Math.round(maxStock) : DEFAULT_MAX_STOCK;

    items.push({
      categoryName,
      categoryCode: slugCode(categoryName),
      productName,
      productCode: sku,
      sku,
      barcode: text(cell(row, mapping, 'barcode')) || undefined,
      // Empty price cells stay empty: the server keeps an existing SKU's price instead of writing 0.
      costPrice: costPrice === undefined ? undefined : Math.max(0, costPrice),
      sellingPrice: sellingPrice === undefined ? undefined : Math.max(0, sellingPrice),
      // Tồn âm trong KiotViet (bán khi chưa nhập) được đưa về 0.
      initialQuantity: quantity.value,
      minStockLevel: min,
      maxStockLevel: Math.max(max, min),
      // Chỉ dùng phía trình duyệt (bỏ trước khi gửi API): số dòng Excel để báo lỗi đúng dòng, và ô tồn kho
      // có số đọc được hay không. Phiếu kiểm kho để trống ô "Thực tế" nghĩa là chưa đếm, không phải tồn = 0.
      excelRow,
      hasQuantity: quantityInFile !== undefined,
      hasCostPrice: costPrice !== undefined,
      unit: text(cell(row, mapping, 'unit')) || undefined,
    });
  });

  return { items, skipped, warnings };
}

export const PRODUCT_IMPORT_MODES = {
  CREATE_ONLY: 'CREATE_ONLY',
  UPSERT_METADATA: 'UPSERT_METADATA',
  REPLACE_STOCK: 'REPLACE_STOCK',
};

/**
 * Payload cho POST /import/preview theo chế độ nhập, kèm `rows`: số dòng Excel của từng phần tử
 * (API báo lỗi theo vị trí trong payload, bắt đầu từ 1).
 * - UPSERT_METADATA: không gửi tồn kho.
 * - REPLACE_STOCK: tồn kho = số đếm trong file; dòng không có số đếm bị bỏ qua (`uncounted`).
 * `excludedRows`: các dòng Excel người dùng đã loại khỏi lần nhập này.
 */
export function toProductPayload(items, mode, excludedRows = new Set()) {
  const payload = [];
  const rows = [];
  const uncounted = [];
  // hasCostPrice và unit chỉ dùng cho applyCostLookup, không gửi API.
  for (const { excelRow, hasQuantity, hasCostPrice: _hasCostPrice, unit: _unit, ...item } of items) {
    if (excludedRows.has(excelRow)) continue;
    if (mode === PRODUCT_IMPORT_MODES.REPLACE_STOCK) {
      if (!hasQuantity) {
        uncounted.push(excelRow);
        continue;
      }
      payload.push({ ...item, initialQuantity: 0, countedQuantity: item.initialQuantity });
    } else if (mode === PRODUCT_IMPORT_MODES.UPSERT_METADATA) {
      payload.push({ ...item, initialQuantity: 0 });
    } else {
      payload.push(item);
    }
    rows.push(excelRow);
  }
  return { payload, rows, uncounted };
}

// ─── Bảng giá vốn ở trang khác ───
// File kiểm kho KiotViet để giá vốn ở trang riêng ("cost": Tên hàng hóa | Giá vốn), không có mã hàng,
// nên chỉ ghép được theo tên.

/**
 * So khớp tên hàng: giữ dấu tiếng Việt ("Bơ" khác "Bò"), chỉ bỏ khác biệt hoa thường và khoảng trắng,
 * kể cả khoảng trắng trong ngoặc: "Bánh Burger ( nhập hàng)" = "bánh burger (nhập hàng)".
 */
export function normalizeProductName(value) {
  return String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*\(/g, ' (')
    .trim();
}

/**
 * Tìm trang tính chỉ gồm tên hàng + giá vốn (không có mã hàng) để bổ sung giá vốn cho trang sản phẩm.
 * Trả về { index, detection } hoặc null.
 */
export function findCostSheet(sheets, productSheetIndex) {
  let best = null;
  sheets.forEach((sheet, index) => {
    if (index === productSheetIndex) return;
    const detection = detectSheet(sheet.data, IMPORT_KINDS.PRODUCTS);
    const { mapping } = detection;
    if (mapping.productName === undefined || mapping.costPrice === undefined || mapping.sku !== undefined) return;
    const name = normalizeHeader(sheet.sheet);
    const score = (['cost', 'giavon', 'banggia', 'price'].some((h) => name.includes(h)) ? 10 : 0) - Object.keys(mapping).length;
    if (!best || score > best.score) best = { index, detection, score };
  });
  return best && { index: best.index, detection: best.detection };
}

/**
 * Bảng tên → giá vốn. Tên có nhiều giá khác nhau (vd. giá theo kg và theo gram) bị đưa vào `ambiguous`
 * thay vì đoán; ô giá trống hoặc không đọc được bị bỏ qua.
 */
export function buildCostLookup(rows, detection) {
  const { headerIndex, mapping } = detection;
  const values = new Map();
  rows.slice(headerIndex + 1).forEach((row) => {
    const name = normalizeProductName(cell(row || [], mapping, 'productName'));
    const cost = parseNumber(cell(row || [], mapping, 'costPrice'));
    if (!name || cost === undefined || cost < 0) return;
    if (!values.has(name)) values.set(name, new Set());
    values.get(name).add(cost);
  });
  const costs = new Map();
  const ambiguous = new Map();
  for (const [name, set] of values) {
    if (set.size === 1) costs.set(name, [...set][0]);
    else ambiguous.set(name, [...set].sort((a, b) => a - b));
  }
  return { costs, ambiguous };
}

const UNIT_SYNONYMS = [
  ['g', 'gr', 'gram', 'gam'],
  ['kg', 'kilogram', 'kilo'],
  ['l', 'lít', 'lit', 'liter'],
  ['ml', 'mililit'],
];

/** Các cách viết của một ĐVT: "Kilogram (kg)" → kilogram (kg), kg, kilogram, kilo. */
function unitVariants(unit) {
  const raw = normalizeProductName(unit);
  if (!raw) return [];
  const inner = raw.match(/\(([^)]+)\)/)?.[1]?.trim();
  const bare = raw.replace(/\s*\([^)]*\)/, '').trim();
  const variants = new Set([raw, inner, bare].filter(Boolean));
  for (const v of variants) {
    const group = UNIT_SYNONYMS.find((g) => g.includes(v));
    if (group) group.forEach((g) => variants.add(g));
  }
  return [...variants];
}

/**
 * Điền giá vốn từ bảng tên → giá cho các dòng mà trang sản phẩm không có giá vốn (giá trong trang sản phẩm luôn được ưu tiên).
 * Thứ tự ghép:
 * 1. "Tên (ĐVT)" khớp đúng đơn vị của dòng, vd. "Kem vị dừa (nhập hàng) (kg)" cho mã tính theo kg.
 * 2. Chỉ theo tên, nhưng không áp dụng khi tên đó dùng cho nhiều mã trong trang sản phẩm (vd. "Nho đen" theo kg
 *    và theo quả), vì một giá theo tên không thể đúng cho cả hai.
 * Trả về { items, matched, unmatched: [{ row, sku, name }], ambiguous: [{ row, sku, name, values?, sharedName? }] }.
 */
export function applyCostLookup(items, lookup) {
  const nameCount = new Map();
  items.forEach((item) => {
    const name = normalizeProductName(item.productName);
    nameCount.set(name, (nameCount.get(name) || 0) + 1);
  });
  let matched = 0;
  const unmatched = [];
  const ambiguous = [];
  const next = items.map((item) => {
    if (item.hasCostPrice) return item;
    const name = normalizeProductName(item.productName);
    const unitCosts = new Set(
      unitVariants(item.unit)
        .map((u) => normalizeProductName(`${item.productName} (${u})`))
        .filter((key) => lookup.costs.has(key))
        .map((key) => lookup.costs.get(key))
    );
    if (unitCosts.size === 1) {
      matched += 1;
      return { ...item, costPrice: [...unitCosts][0] };
    }
    if (unitCosts.size > 1) {
      ambiguous.push({ row: item.excelRow, sku: item.sku, name: item.productName, values: [...unitCosts].sort((a, b) => a - b) });
      return item;
    }
    if (nameCount.get(name) > 1 && (lookup.costs.has(name) || lookup.ambiguous.has(name))) {
      ambiguous.push({ row: item.excelRow, sku: item.sku, name: item.productName, sharedName: true });
      return item;
    }
    if (lookup.costs.has(name)) {
      matched += 1;
      return { ...item, costPrice: lookup.costs.get(name) };
    }
    const entry = { row: item.excelRow, sku: item.sku, name: item.productName };
    if (lookup.ambiguous.has(name)) ambiguous.push({ ...entry, values: lookup.ambiguous.get(name) });
    else unmatched.push(entry);
    return item;
  });
  return { items: next, matched, unmatched, ambiguous };
}

/** Chuyển chi tiết hóa đơn thành payload cho POST /historical-sales/preview. Hóa đơn đã hủy bị bỏ qua. */
export function toSalesRows(rows, detection) {
  const { headerIndex, mapping } = detection;
  const salesRows = [];
  const skipped = [];

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const excelRow = headerIndex + i + 2;
    if (!row || row.every((v) => v === null || v === undefined || String(v).trim() === '')) return;

    const status = normalizeHeader(cell(row, mapping, 'status'));
    if (status && (status.includes('huy') || status.includes('cancel'))) {
      skipped.push({ row: excelRow, reason: 'Hóa đơn đã hủy' });
      return;
    }
    const sku = text(cell(row, mapping, 'sku'));
    const quantity = parseNumber(cell(row, mapping, 'quantity'));
    const lineTotal = parseNumber(cell(row, mapping, 'lineTotal'));
    const unitPrice =
      parseNumber(cell(row, mapping, 'unitPrice')) ??
      parseNumber(cell(row, mapping, 'listPrice')) ??
      (lineTotal !== undefined && quantity > 0 ? lineTotal / quantity : undefined);
    const soldAt = parseDate(cell(row, mapping, 'soldAt'));
    if (!sku || !quantity || quantity <= 0 || unitPrice === undefined || !soldAt) {
      skipped.push({ row: excelRow, reason: 'Thiếu hoặc sai mã hàng, số lượng, giá bán hay thời gian' });
      return;
    }
    const costPrice = parseNumber(cell(row, mapping, 'costPrice'));

    salesRows.push({
      externalOrderId: text(cell(row, mapping, 'externalOrderId')) || undefined,
      sku,
      quantity: Math.round(quantity),
      unitPrice: Math.max(0, unitPrice),
      ...(costPrice !== undefined && costPrice >= 0 ? { costPrice } : {}),
      soldAt: soldAt.toISOString(),
      source: 'KIOTVIET',
    });
  });

  return { rows: salesRows, skipped };
}


/**
 * Đọc CSV (UTF-8, có hoặc không BOM). Tự nhận dấu phân cách , ; hoặc tab theo dòng đầu.
 * Hỗ trợ ô có ngoặc kép, dấu phân cách và xuống dòng bên trong ngoặc kép.
 */
export function parseCsv(content) {
  const textContent = content.replace(/^\uFEFF/, '');
  const firstLine = textContent.split(/\r?\n/, 1)[0] || '';
  const delimiter = [',', ';', '\t'].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ',');

  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < textContent.length; i += 1) {
    const ch = textContent[i];
    if (quoted) {
      if (ch === '"' && textContent[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        value += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(value);
      value = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && textContent[i + 1] === '\n') i += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += ch;
    }
  }
  if (value !== '' || row.length > 0) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

const TEMPLATES = {
  PRODUCTS: [
    ['Mã hàng', 'Tên hàng', 'Nhóm hàng', 'Mã vạch', 'Giá bán', 'Giá vốn', 'Tồn kho', 'Tồn nhỏ nhất', 'Tồn lớn nhất'],
    ['SP001', 'Trà xanh 0 độ 455ml', 'Đồ uống', '8934563000011', '12000', '8000', '25', '5', '200'],
  ],
  SALES: [
    ['Mã hóa đơn', 'Thời gian', 'Mã hàng', 'Số lượng', 'Giá bán', 'Giá vốn'],
    ['HD0001', '21/10/2026 14:30', 'SP001', '2', '11000', '8000'],
  ],
};

/** File mẫu CSV (UTF-8 có BOM để Excel hiển thị đúng tiếng Việt). */
export function buildTemplateCsv(kind) {
  const quote = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return '\uFEFF' + TEMPLATES[kind].map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';
}

// Tên trang tính gợi ý nội dung: trang "Nhập hàng" có cùng cột với trang "Xuất hàng" nhưng là hàng mua vào,
// nên không bao giờ được chọn làm lịch sử bán hàng.
const SALES_SHEET_HINTS = ['xuat', 'ban', 'hoadon', 'donhang', 'sales', 'order', 'invoice'];
const PURCHASE_SHEET_HINTS = ['nhap', 'muahang', 'purchase'];
const PRODUCT_SHEET_HINTS = ['danhmuc', 'hanghoa', 'sanpham', 'product', 'tonkho'];

/**
 * Chọn trang tính phù hợp nhất với loại dữ liệu trong file nhiều trang (vd. mẫu Excel có các trang
 * Danh mục / Nhập hàng / Xuất hàng / Báo cáo). Trả về { index, detection } hoặc index = -1 nếu không trang nào khớp.
 */
export function pickSheet(sheets, kind) {
  let best = { index: -1, detection: null, score: -Infinity };
  sheets.forEach((sheet, index) => {
    const name = normalizeHeader(sheet.sheet);
    if (kind === IMPORT_KINDS.SALES && PURCHASE_SHEET_HINTS.some((h) => name.includes(h))) return;
    const detection = detectSheet(sheet.data, kind);
    if (!detection.kind) return;
    const hints = kind === IMPORT_KINDS.SALES ? SALES_SHEET_HINTS : PRODUCT_SHEET_HINTS;
    const score =
      (detection.missing.length === 0 ? 100 : 0) +
      Object.keys(detection.mapping).length +
      (hints.some((h) => name.includes(h)) ? 10 : 0);
    if (score > best.score) best = { index, detection, score };
  });
  return { index: best.index, detection: best.detection };
}
