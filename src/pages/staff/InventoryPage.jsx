import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, RefreshCw,
  Search, ClipboardList, Package, DollarSign, AlertTriangle, ShieldOff,
  TrendingUp, X, Check, ArrowRight, BarChart3, FileUp
} from 'lucide-react';
import { useProductStore, formatCategoryName, formatUnit } from '../../components/store/productStore';
import { useInventoryStore } from '../../components/store/inventoryStore';
import { useToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/authStore';
import { canViewCostPrice, normalizeRole } from '../../config/permissions.config';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../i18n/useTranslation';
import { useEnterSearch } from '../../hooks/useEnterSearch';
import { formatVND, formatDateTimeVN } from '../../utils/formatters';
import { ErrorState } from '../../components/common/StandardUI';

/* ─────────────────────────── helpers ─────────────────────────── */
function fmtVND(n) {
  return formatVND(n);
}
function fmtDate(d, isEn = false) {
  return formatDateTimeVN(d, { isEn });
}
function formatMovementNote(note, isEn = false) {
  if (!note || !isEn) return note || '—';
  return String(note)
    .replace(/Nhập kho thủ công/g, 'Manual stock inflow')
    .replace(/Xuất kho thủ công/g, 'Manual stock outflow')
    .replace(/Điều chỉnh tồn kho/g, 'Inventory adjustment')
    .replace(/Kiểm kê kho thực tế/g, 'Physical stocktake audit')
    .replace(/Xuất bán lẻ/g, 'Retail sale')
    .replace(/Xuất sỉ \/ đại lý/g, 'Wholesale')
    .replace(/Xuất hủy hàng hỏng \/ hết hạn/g, 'Damaged / Expired disposal')
    .replace(/Hàng mẫu trưng bày/g, 'Display sample')
    .replace(/Xuất nội bộ \/ sử dụng/g, 'Internal use')
    .replace(/Xuất chênh lệch kiểm kê/g, 'Stocktake variance');
}
function movTypeBadge(type, isEn = false) {
  const map = {
    INFLOW: { label: isEn ? 'Inflow' : 'Nhập kho', cls: 'bg-emerald-100 text-emerald-800' },
    OUTFLOW: { label: isEn ? 'Outflow' : 'Xuất kho', cls: 'bg-amber-100 text-amber-800' },
    AUDIT_ADJUSTMENT: { label: isEn ? 'Adjustment' : 'Điều chỉnh', cls: 'bg-sky-100 text-sky-800' },
    SALE: { label: isEn ? 'Sale' : 'Bán hàng', cls: 'bg-purple-100 text-purple-800' },
    RETURN: { label: isEn ? 'Return' : 'Trả hàng', cls: 'bg-pink-100 text-pink-800' },
  };
  const d = map[type] || { label: type, cls: 'bg-slate-100 text-slate-700' };
  return <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${d.cls}`}>{d.label}</span>;
}

const CSS = `
.inv-root { width:100%; min-width:0; max-width:100%; overflow-x:hidden; box-sizing:border-box; font-family:var(--font-ui); padding:20px; }
@media (max-width:639px) {
  .inv-root { padding:12px 12px 24px; }
  .inv-header { padding:16px !important; flex-direction:column !important; align-items:flex-start !important; gap:12px !important; }
  .inv-header h1 { font-size:20px !important; overflow-wrap:anywhere; word-break:normal; }
  .inv-tab-bar { overflow-x:auto; max-width:100%; }
  .inv-tab { white-space:nowrap; min-height:44px; flex-shrink:0; }
  .inv-btn-primary, .inv-action-btn, .inv-cancel-btn { min-height:44px; }
  .inv-header { padding:12px 14px !important; gap:10px !important; }
  .inv-header h1 { font-size:18px !important; margin:0 !important; }
  .inv-header p { display:none; }
  .inv-kpi-grid { grid-template-columns:repeat(2,minmax(0,1fr)) !important; gap:10px !important; }
  .inv-kpi { padding:12px !important; gap:0 !important; }
  .inv-kpi-icon, .inv-kpi-sub { display:none !important; }
  .inv-kpi-value { font-size:17px !important; }
}
.inv-header {
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 50%, #7dd3fc 100%);
  border: 1px solid #7dd3fc; border-radius: 18px; padding: 18px 24px;
  color: #082f49; display: flex; align-items: center; justify-content: space-between; gap: 20px;
  position: relative; overflow: hidden;
  box-shadow: 0 8px 22px -5px rgba(14, 165, 233, 0.22), 0 2px 6px -1px rgba(0, 0, 0, 0.04);
}
.inv-header::before {
  content: ''; position: absolute; top: -60px; right: -60px; width: 220px; height: 220px;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 70%);
  border-radius: 50%; pointer-events: none;
}
.inv-header::after {
  content: ''; position: absolute; bottom: -50px; left: 30%; width: 240px; height: 120px;
  background: radial-gradient(ellipse, rgba(255, 255, 255, 0.35) 0%, rgba(255, 255, 255, 0) 70%);
  border-radius: 50%; pointer-events: none;
}
.inv-header h1 { font-size:22px; font-weight:900; margin:0 0 3px; letter-spacing:-.4px; color:#082f49; }
.inv-header p  { font-size:12.5px; color:#0c4a6e; margin:0; font-weight:500; white-space:nowrap; }
@media (max-width:768px) { .inv-header p { white-space:normal; } }
.inv-tag {
  display:inline-flex; align-items:center; gap:5px;
  background:rgba(255,255,255,.88); border:1px solid rgba(255,255,255,.95);
  border-radius:14px; padding:3px 10px; font-size:11px; font-weight:700; color:#0369a1;
}
.inv-btn-primary {
  display:flex; align-items:center; gap:6px; padding:9px 16px;
  background:rgba(255,255,255,.92); border:1px solid rgba(255,255,255,.95);
  border-radius:12px; color:#0284c7; font-size:12.5px; font-weight:700;
  cursor:pointer; transition:all .2s; box-shadow:0 2px 6px rgba(0,0,0,.05); backdrop-filter:blur(8px);
}
.inv-btn-primary:hover { background:#fff; border-color:#38bdf8; color:#0369a1; transform:translateY(-1px); box-shadow:0 4px 12px rgba(2,132,199,.2); }
.inv-kpi { background:#fff; border:1px solid #edf2f7; border-radius:18px; padding:18px 20px; display:flex; align-items:center; gap:14px; box-shadow:0 2px 8px rgba(0,0,0,.03); transition:all .25s; }
.inv-kpi-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; }
@media (max-width:900px) { .inv-kpi-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
.inv-kpi:hover { box-shadow:0 8px 24px rgba(0,0,0,.07); transform:translateY(-2px); }
.inv-kpi-icon { width:48px; height:48px; border-radius:14px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.inv-kpi-label { font-size:11px; color:#64748b; font-weight:800; text-transform:uppercase; letter-spacing:.05em; margin-bottom:3px; }
.inv-kpi-value { font-size:20px; font-weight:900; color:#0f172a; line-height:1.2; }
.inv-kpi-sub { font-size:11px; font-weight:600; margin-top:3px; color:#94a3b8; }
.inv-tab-bar { display:flex; border-bottom:2px solid #e2e8f0; gap:2px; }
.inv-tab { padding:10px 18px; font-size:13px; font-weight:700; border-bottom:2px solid transparent; margin-bottom:-2px; cursor:pointer; transition:all .18s; color:#64748b; display:flex; align-items:center; gap:6px; background:none; border-top:none; border-left:none; border-right:none; }
.inv-tab.active { border-bottom-color:#0ea5e9; color:#0284c7; }
.inv-tab:hover:not(.active) { color:#0f172a; border-bottom-color:#cbd5e1; }
.inv-card { background:#fff; border:1px solid #edf2f7; border-radius:18px; overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,.03); }
.inv-table { width:100%; text-align:left; border-collapse:collapse; font-size:12.5px; }
.inv-table thead tr { background:#f8fafc; border-bottom:1px solid #edf2f7; }
.inv-table thead th { padding:11px 14px; font-size:11px; font-weight:800; text-transform:uppercase; letter-spacing:.05em; color:#64748b; white-space:nowrap; }
.inv-table tbody tr { border-bottom:1px solid #f1f5f9; transition:background .15s; }
.inv-table tbody tr:last-child { border-bottom:none; }
.inv-table tbody tr:hover { background:#f8fafc; }
.inv-table td { padding:11px 14px; color:#0f172a; }
.inv-status-pill { display:inline-flex; align-items:center; gap:4px; padding:3px 10px; border-radius:20px; font-size:11px; font-weight:700; white-space:nowrap; }
.inv-modal-overlay { position:fixed; inset:0; z-index:9999; background:rgba(15,23,42,.55); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px; animation:fadeIn .15s ease; }
@keyframes fadeIn { from { opacity:0; } to { opacity:1; } }
.inv-modal { background:#fff; border-radius:20px; padding:24px; width:100%; max-width:480px; box-shadow:0 24px 64px rgba(0,0,0,.15),0 8px 20px rgba(0,0,0,.08); animation:slideUp .18s ease; }
@keyframes slideUp { from { transform:translateY(16px); opacity:0; } to { transform:translateY(0); opacity:1; } }
.inv-field-label { font-size:12px; font-weight:700; color:#374151; margin-bottom:5px; display:block; }
.inv-input { width:100%; padding:9px 13px; border:1.5px solid #e2e8f0; border-radius:12px; font-size:13px; background:#f8fafc; transition:border-color .18s,box-shadow .18s; box-sizing:border-box; }
.inv-input:focus { outline:none; border-color:#38bdf8; box-shadow:0 0 0 3px rgba(56,189,248,.15); background:#fff; }
.inv-action-btn { display:inline-flex; align-items:center; gap:6px; padding:9px 18px; border-radius:12px; font-size:13px; font-weight:700; cursor:pointer; border:none; transition:all .2s; }
.inv-btn-in  { background:linear-gradient(135deg,#059669,#10b981); color:#fff; box-shadow:0 4px 12px rgba(5,150,105,.25); }
.inv-btn-in:hover  { transform:translateY(-1px); box-shadow:0 6px 16px rgba(5,150,105,.35); }
.inv-btn-out { background:linear-gradient(135deg,#d97706,#f59e0b); color:#fff; box-shadow:0 4px 12px rgba(217,119,6,.25); }
.inv-btn-out:hover { transform:translateY(-1px); box-shadow:0 6px 16px rgba(217,119,6,.35); }
.inv-btn-adj { background:linear-gradient(135deg,#2563eb,#3b82f6); color:#fff; box-shadow:0 4px 12px rgba(37,99,235,.25); }
.inv-btn-adj:hover { transform:translateY(-1px); box-shadow:0 6px 16px rgba(37,99,235,.35); }
.inv-btn-take { background:linear-gradient(135deg,#7c3aed,#8b5cf6); color:#fff; box-shadow:0 4px 12px rgba(124,58,237,.25); }
.inv-btn-take:hover { transform:translateY(-1px); box-shadow:0 6px 16px rgba(124,58,237,.35); }
.inv-cancel-btn { padding:9px 16px; border-radius:12px; border:1.5px solid #e2e8f0; background:#f8fafc; font-size:13px; font-weight:600; color:#64748b; cursor:pointer; transition:all .15s; }
.inv-cancel-btn:hover { background:#fff; border-color:#cbd5e1; color:#0f172a; }
.inv-empty { text-align:center; padding:48px 24px; color:#94a3b8; }
.inv-empty-icon { width:48px; height:48px; margin:0 auto 12px; opacity:.35; }
.inv-search-wrap { position:relative; }
.inv-search-icon { position:absolute; left:12px; top:50%; transform:translateY(-50%); width:15px; height:15px; color:#94a3b8; pointer-events:none; }
.inv-search-input { width:100%; padding:9px 12px 9px 36px; border:1.5px solid #e2e8f0; border-radius:12px; font-size:13px; background:#f8fafc; transition:all .18s; }
.inv-search-input:focus { outline:none; border-color:#38bdf8; box-shadow:0 0 0 3px rgba(56,189,248,.12); background:#fff; }
.inv-filter-select { display:none; }
@media (max-width:639px) {
  .inv-filter-row { flex-wrap:nowrap !important; }
  .inv-filter-pills { display:none !important; }
  .inv-filter-select { display:block; flex:0 0 42%; min-width:0; min-height:44px; padding:0 10px; border:1.5px solid #e2e8f0; border-radius:12px; background:#fff; font-weight:600; color:#0f172a; }
  .inv-filter-row .inv-search-wrap { width:auto !important; flex:1 1 0; min-width:0; }
  .inv-search-input { min-height:44px; }
}
.inv-filter-pill { padding:5px 14px; border-radius:20px; border:1.5px solid #e2e8f0; font-size:12px; font-weight:600; cursor:pointer; transition:all .15s; background:#fff; color:#64748b; }
.inv-filter-pill.active { background:#eff6ff; border-color:#bfdbfe; color:#1d4ed8; }
.inv-filter-pill:hover:not(.active) { background:#f8fafc; color:#374151; border-color:#cbd5e1; }
.inv-loading { display:flex; align-items:center; justify-content:center; gap:8px; padding:32px; color:#94a3b8; font-size:13px; }
.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
`;

/* ─────────────────── Main Component ─────────────────── */
export function InventoryPage() {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const canSeeCost = canViewCostPrice(user?.role);
  const { products, fetchProducts, isLoading: productsLoading, error: productsError } = useProductStore();
  const { movements, stockIn, stockOut, stockAdjustment, fetchMovements, fetchBalances, isLoading, error: inventoryError, syncError, retrySync } = useInventoryStore();
  const savingRef = useRef(false);

  /* load */
  useEffect(() => {
    if (!products.length) fetchProducts();
    fetchMovements({ limit: 50 });
    fetchBalances({ limit: 100 });
  }, []);

  /* tabs */
  const [tab, setTab] = useState('balances');

  /* search / filter */
  const { draft: searchDraft, query: search, setDraft: setSearchDraft, apply: applySearch } = useEnterSearch();
  const [stockFilter, setStockFilter] = useState('ALL');

  /* modal: which one open + loading state */
  const [modal, setModal] = useState(null); // 'in' | 'out' | 'adj' | 'take'
  const [saving, setSaving] = useState(false);

  /* form shared state */
  const [selProductId, setSelProductId] = useState('');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [outReason, setOutReason] = useState('Xuất bán lẻ');

  /* stock-take counts */
  const [takeCounts, setTakeCounts] = useState({});

  /* ─── derived ─── */
  const activeProducts = useMemo(
    () => products.filter(p => p.isActive !== false && p.status !== 'inactive'),
    [products]
  );
  const selProduct = useMemo(() => activeProducts.find(p => String(p.id) === String(selProductId)), [activeProducts, selProductId]);

  const kpiOut  = useMemo(() => activeProducts.filter(p => p.stock === 0).length, [activeProducts]);
  const kpiLow  = useMemo(() => activeProducts.filter(p => p.stock > 0 && p.stock <= (p.alertThreshold || 10)).length, [activeProducts]);
  const kpiOver = useMemo(() => activeProducts.filter(p => p.stock >= 50).length, [activeProducts]);
  const kpiVal  = useMemo(() => activeProducts.reduce((s, p) => s + (p.stock||0)*(p.costPrice||0), 0), [activeProducts]);

  const filteredProducts = useMemo(() => {
    return activeProducts.filter(p => {
      if (stockFilter === 'OUT'    && p.stock !== 0) return false;
      if (stockFilter === 'LOW'    && (p.stock === 0 || p.stock > (p.alertThreshold||10))) return false;
      if (stockFilter === 'OVER'   && p.stock < 50) return false;
      if (stockFilter === 'NORMAL' && (p.stock <= (p.alertThreshold||10) || p.stock >= 50)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (p.name||'').toLowerCase().includes(q) || (p.sku||'').toLowerCase().includes(q) || (p.categoryLabel||'').toLowerCase().includes(q);
      }
      return true;
    });
  }, [products, stockFilter, search]);

  /* ─── helpers ─── */
  const resetForm = () => { setSelProductId(''); setQty(''); setNote(''); setOutReason('Xuất bán lẻ'); };
  const closeModal = () => { setModal(null); resetForm(); };

  /* Get stockItemId from product */
  const getStockItemId = (productId) => {
    const p = products.find(pr => String(pr.id) === String(productId));
    return p?.stockItems?.[0]?.id || null;
  };

  /* ─── actions ─── */
  const ensureProductActive = () => {
    if (selProduct && (selProduct.isActive === false || selProduct.status === 'inactive')) {
      toast({
        type: 'warning',
        title: isEn ? 'Product discontinued' : 'Sản phẩm đã ngừng bán',
        message: isEn
          ? `"${selProduct.name}" is discontinued. Please re-enable it in Products to import, export, or adjust stock.`
          : `Sản phẩm "${selProduct.name}" đã ngừng bán. Vui lòng mở bán lại để nhập, xuất hoặc điều chỉnh kho.`,
      });
      return false;
    }
    return true;
  };

  const handleStockIn = async () => {
    if (savingRef.current || saving) return;
    if (!ensureProductActive()) return;
    const stockItemId = getStockItemId(selProductId);
    if (!stockItemId || !qty || Number(qty) <= 0) {
      toast({
        type: 'warning',
        title: isEn ? 'Missing information' : 'Thiếu thông tin',
        message: isEn ? 'Please select a product and enter a quantity > 0.' : 'Vui lòng chọn sản phẩm và nhập số lượng > 0.',
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await stockIn({ items: [{ stockItemId, quantity: Number(qty) }], note: note || (isEn ? 'Manual stock inflow' : 'Nhập kho thủ công') });
      toast({
        type: 'success',
        title: isEn ? 'Stock received' : 'Nhập kho thành công',
        message: isEn ? `Added ${qty} ${formatUnit(selProduct?.unit, isEn)} to inventory.` : `Đã nhập thêm ${qty} ${selProduct?.unit||''} vào kho.`,
      });
      closeModal();
    } catch (err) {
      toast({
        type: 'error',
        title: isEn ? 'Stock In error' : 'Lỗi nhập kho',
        message: err?.response?.data?.error?.message || err?.message || (isEn ? 'Failed to receive stock.' : 'Không thể nhập kho.'),
      });
    } finally { savingRef.current = false; setSaving(false); }
  };

  const handleStockOut = async () => {
    if (savingRef.current || saving) return;
    if (!ensureProductActive()) return;
    const stockItemId = getStockItemId(selProductId);
    if (!stockItemId || !qty || Number(qty) <= 0) {
      toast({
        type: 'warning',
        title: isEn ? 'Missing information' : 'Thiếu thông tin',
        message: isEn ? 'Please select a product and enter a quantity > 0.' : 'Vui lòng chọn sản phẩm và nhập số lượng > 0.',
      });
      return;
    }
    if (selProduct && Number(qty) > selProduct.stock) {
      toast({
        type: 'warning',
        title: isEn ? 'Exceeds stock' : 'Vượt tồn kho',
        message: isEn ? `Current stock is only ${selProduct.stock} ${formatUnit(selProduct.unit, isEn)}.` : `Tồn hiện tại chỉ còn ${selProduct.stock} ${selProduct.unit||''}.`,
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await stockOut({ items: [{ stockItemId, quantity: Number(qty) }], note: `${outReason}${note ? ': ' + note : ''}` });
      toast({
        type: 'success',
        title: isEn ? 'Stock issued' : 'Xuất kho thành công',
        message: isEn ? `Dispatched ${qty} ${formatUnit(selProduct?.unit, isEn)} from inventory.` : `Đã xuất ${qty} ${selProduct?.unit||''} khỏi kho.`,
      });
      closeModal();
    } catch (err) {
      toast({
        type: 'error',
        title: isEn ? 'Stock Out error' : 'Lỗi xuất kho',
        message: err?.response?.data?.error?.message || err?.message || (isEn ? 'Failed to issue stock.' : 'Không thể xuất kho.'),
      });
    } finally { savingRef.current = false; setSaving(false); }
  };

  const handleAdjust = async () => {
    if (savingRef.current || saving) return;
    if (!ensureProductActive()) return;
    const stockItemId = getStockItemId(selProductId);
    if (!stockItemId || qty === '' || Number(qty) < 0) {
      toast({
        type: 'warning',
        title: isEn ? 'Missing information' : 'Thiếu thông tin',
        message: isEn ? 'Please select a product and enter new stock count >= 0.' : 'Vui lòng chọn sản phẩm và nhập số tồn mới >= 0.',
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await stockAdjustment({ items: [{ stockItemId, countedQuantity: Number(qty) }], note: note || (isEn ? 'Inventory adjustment' : 'Điều chỉnh tồn kho') });
      toast({
        type: 'success',
        title: isEn ? 'Adjustment completed' : 'Điều chỉnh thành công',
        message: isEn ? `Stock count updated to ${qty} ${formatUnit(selProduct?.unit, isEn)}.` : `Số tồn đã được cập nhật thành ${qty} ${selProduct?.unit||''}.`,
      });
      closeModal();
    } catch (err) {
      toast({
        type: 'error',
        title: isEn ? 'Adjustment error' : 'Lỗi điều chỉnh',
        message: err?.response?.data?.error?.message || err?.message || (isEn ? 'Failed to adjust stock.' : 'Không thể điều chỉnh tồn.'),
      });
    } finally { savingRef.current = false; setSaving(false); }
  };

  // Phones: lift the floating AI button above the stocktake bar (see index.css).
  useEffect(() => {
    document.body.classList.toggle('mobile-action-bar', tab === 'stocktake');
    return () => document.body.classList.remove('mobile-action-bar');
  }, [tab]);

  const handleStockTake = async () => {
    if (savingRef.current || saving) return;
    const keys = Object.keys(takeCounts).filter(id => takeCounts[id] !== '' && takeCounts[id] !== undefined);
    if (keys.length === 0) {
      toast({
        type: 'info',
        title: isEn ? 'No changes' : 'Chưa có thay đổi',
        message: isEn ? 'Enter physical count for at least 1 product.' : 'Nhập số đếm thực tế cho ít nhất 1 sản phẩm.',
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const items = [];
      for (const productId of keys) {
        const stockItemId = getStockItemId(productId);
        if (stockItemId) {
          items.push({ stockItemId, countedQuantity: Number(takeCounts[productId]) });
        }
      }
      if (items.length === 0) throw new Error(isEn ? 'Could not retrieve stock item ID for selected products' : 'Không lấy được stockItemId cho sản phẩm đã chọn');
      await stockAdjustment({ items, note: isEn ? 'Physical stocktake audit' : 'Kiểm kê kho thực tế' });
      setTakeCounts({});
      toast({
        type: 'success',
        title: isEn ? 'Stocktake completed' : 'Hoàn tất kiểm kê',
        message: isEn ? `Synchronized ${items.length} items with physical count.` : `Đã đồng bộ ${items.length} mặt hàng theo số đếm thực tế.`,
      });
    } catch (err) {
      toast({
        type: 'error',
        title: isEn ? 'Stocktake error' : 'Lỗi kiểm kê',
        message: err?.response?.data?.error?.message || err?.message || (isEn ? 'Failed to perform stocktake.' : 'Không thể thực hiện kiểm kê.'),
      });
    } finally { savingRef.current = false; setSaving(false); }
  };

  /* ─── render ─── */
  return (
    <div className={`inv-root ${tab === 'stocktake' ? 'has-mobile-action-bar' : ''} max-w-[1200px] mx-auto flex flex-col gap-[18px]`}>
      <style>{CSS}</style>

      {/* HEADER */}
      <div className="inv-header">
        <div className="relative z-[1]">
          <h1>{isEn ? 'Warehouse & Inventory Management' : 'Quản lý Kho hàng & Tồn kho'}</h1>
          <p>
            {isEn
              ? 'Stock inflow, outflow, inventory adjustment, routine stocktaking — track every item accurately.'
              : 'Nhập kho, xuất kho, điều chỉnh tồn, kiểm kê định kỳ — theo dõi chính xác từng mặt hàng.'}
          </p>
        </div>
        <div className="flex gap-2.5 shrink-0 flex-wrap relative z-[1]">
          {normalizeRole(user?.role) === 'store_owner' && (
            <Link to="/import?type=PRODUCTS" className="inv-btn-primary no-underline">
              <FileUp className="w-[13px] h-[13px]" aria-hidden /> {isEn ? 'Import from file' : 'Nhập từ file'}
            </Link>
          )}
          <button type="button" className="inv-btn-primary" onClick={async () => { await fetchProducts({ force: true }); await fetchMovements({ limit: 50 }); toast({ type: 'info', title: isEn ? 'Refreshed' : 'Đã làm mới', message: isEn ? 'Inventory data updated.' : 'Dữ liệu kho đã được cập nhật.' }); }}>
            <RefreshCw className="w-[13px] h-[13px]" aria-hidden /> {isEn ? 'Refresh' : 'Làm mới'}
          </button>
        </div>
      </div>

      {/* KPI (Phân quyền: Nhân viên ẩn thẻ Giá trị tồn kho) */}
      <div className="inv-kpi-grid">
        {canSeeCost && (
          <div className="inv-kpi">
            <div className="inv-kpi-icon" style={{ background: '#eff6ff', color: '#2563eb' }}><DollarSign style={{ width: 22, height: 22 }} /></div>
            <div>
              <div className="inv-kpi-label">{isEn ? 'Inventory Value' : 'Giá trị tồn kho'}</div>
              <div className="inv-kpi-value" style={{ fontSize: 16 }}>{fmtVND(kpiVal)}</div>
              <div className="inv-kpi-sub">{isEn ? 'Total warehouse capital' : 'Tổng vốn trong kho'}</div>
            </div>
          </div>
        )}
        <div className="inv-kpi">
          <div className="inv-kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}><ShieldOff style={{ width: 22, height: 22 }} /></div>
          <div>
            <div className="inv-kpi-label">{isEn ? 'Out of stock' : 'Hết hàng'}</div>
            <div className="inv-kpi-value" style={{ color: '#dc2626' }}>{kpiOut} {isEn ? 'items' : 'SP'}</div>
            <div className="inv-kpi-sub">{isEn ? 'Restock immediately' : 'Cần nhập ngay'}</div>
          </div>
        </div>
        <div className="inv-kpi">
          <div className="inv-kpi-icon" style={{ background: '#fffbeb', color: '#d97706' }}><AlertTriangle style={{ width: 22, height: 22 }} /></div>
          <div>
            <div className="inv-kpi-label">{isEn ? 'Low stock' : 'Sắp hết hàng'}</div>
            <div className="inv-kpi-value" style={{ color: '#d97706' }}>{kpiLow} {isEn ? 'items' : 'SP'}</div>
            <div className="inv-kpi-sub">{isEn ? 'Below safety threshold' : 'Dưới ngưỡng an toàn'}</div>
          </div>
        </div>
        <div className="inv-kpi">
          <div className="inv-kpi-icon" style={{ background: '#eff6ff', color: '#2563eb' }}><TrendingUp style={{ width: 22, height: 22 }} /></div>
          <div>
            <div className="inv-kpi-label">{isEn ? 'Overstock' : 'Tồn nhiều'}</div>
            <div className="inv-kpi-value" style={{ color: '#2563eb' }}>{kpiOver} {isEn ? 'items' : 'SP'}</div>
            <div className="inv-kpi-sub">{isEn ? 'Tied capital, needs clearance' : 'Vốn đọng, cần xả'}</div>
          </div>
        </div>
      </div>

      {syncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px]"
        >
          <span>
            {isEn ? `Background sync issue: ${syncError}` : `Đồng bộ nền chưa hoàn tất: ${syncError}`}
          </span>
          <button
            type="button"
            onClick={() => retrySync()}
            className="px-3 py-1.5 rounded-lg border border-amber-500 bg-white text-amber-700 font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            {isEn ? 'Retry sync' : 'Đồng bộ lại'}
          </button>
        </div>
      )}

      {/* TAB BAR */}
      <div className="inv-tab-bar">
        {[
          { id: 'balances', label: isEn ? `Inventory (${products.length} items)` : `Tồn kho (${products.length} SP)`, icon: <Package className="w-3.5 h-3.5" aria-hidden /> },
          { id: 'movements', label: isEn ? `Movement History (${movements.length})` : `Lịch sử xuất nhập (${movements.length})`, icon: <BarChart3 className="w-3.5 h-3.5" aria-hidden /> },
          { id: 'stocktake', label: isEn ? 'Stocktake Audits' : 'Phiên kiểm kê', icon: <ClipboardList className="w-3.5 h-3.5" aria-hidden /> },
        ].map(t => (
          <button key={t.id} className={`inv-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {/* ── TAB 1: BALANCES ── */}
      {tab === 'balances' && (
        <div className="flex flex-col gap-3">
          {/* Filters */}
          <div className="inv-filter-row flex items-center justify-between flex-wrap gap-2.5">
            {/* Phones: one dropdown instead of five pills */}
            <select
              className="inv-filter-select"
              aria-label={isEn ? 'Stock status' : 'Trạng thái tồn'}
              value={stockFilter}
              onChange={e => setStockFilter(e.target.value)}
            >
              <option value="ALL">{isEn ? 'All' : 'Tất cả'}</option>
              <option value="OUT">{isEn ? `Out of stock (${kpiOut})` : `Hết hàng (${kpiOut})`}</option>
              <option value="LOW">{isEn ? `Low stock (${kpiLow})` : `Sắp hết (${kpiLow})`}</option>
              <option value="OVER">{isEn ? `Overstock (${kpiOver})` : `Tồn nhiều (${kpiOver})`}</option>
              <option value="NORMAL">{isEn ? 'Normal' : 'Bình thường'}</option>
            </select>
            <div className="inv-filter-pills flex gap-2 flex-wrap">
              {[
                { k: 'ALL',    l: isEn ? 'All' : 'Tất cả' },
                { k: 'OUT',    l: isEn ? `Out of stock (${kpiOut})` : `Hết hàng (${kpiOut})` },
                { k: 'LOW',    l: isEn ? `Low stock (${kpiLow})` : `Sắp hết (${kpiLow})` },
                { k: 'OVER',   l: isEn ? `Overstock (${kpiOver})` : `Tồn nhiều (${kpiOver})` },
                { k: 'NORMAL', l: isEn ? 'Normal' : 'Bình thường' },
              ].map(f => (
                <button key={f.k} className={`inv-filter-pill ${stockFilter === f.k ? 'active' : ''}`} onClick={() => setStockFilter(f.k)}>{f.l}</button>
              ))}
            </div>
            <div className="inv-search-wrap w-60">
              <Search className="inv-search-icon" />
              <input className="inv-search-input" placeholder={isEn ? "Search product, SKU..." : "Tìm sản phẩm, mã SP..."} value={searchDraft} onChange={e => setSearchDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applySearch(); } }} title={isEn ? 'Press Enter to search' : 'Nhấn Enter để tìm kiếm'} />
            </div>
          </div>

          <div className="inv-card">
            {/* Mobile Card List (< 768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {productsLoading && products.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">{isEn ? 'Loading inventory...' : 'Đang tải tồn kho...'}</div>
              ) : productsError && products.length === 0 ? (
                <ErrorState
                  title={isEn ? 'Unable to load inventory' : 'Không thể tải dữ liệu tồn kho'}
                  message={productsError}
                  onRetry={() => fetchProducts({ force: true })}
                  retryLabel={isEn ? 'Retry' : 'Thử lại'}
                />
              ) : filteredProducts.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">{isEn ? 'No matching products found' : 'Không có sản phẩm nào phù hợp'}</div>
              ) : filteredProducts.map(p => {
                const isOut  = p.stock === 0;
                const isLow  = p.stock > 0 && p.stock <= (p.alertThreshold || 10);
                const isOver = p.stock >= 50;
                return (
                  <div key={p.id} className="p-3.5 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm leading-snug">{p.name}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{p.sku}</span>
                          <span className="text-xs text-slate-500">{formatCategoryName(p.categoryLabel, isEn)}</span>
                        </div>
                      </div>
                      <span className="inv-status-pill shrink-0" style={{ whiteSpace: 'nowrap', ...(
                        isOut  ? { background: '#fef2f2', color: '#dc2626' } :
                        isLow  ? { background: '#fffbeb', color: '#d97706' } :
                        isOver ? { background: '#eff6ff', color: '#2563eb' } :
                                 { background: '#f0fdf4', color: '#16a34a' })
                      }}>
                        {isOut ? (isEn ? '⚠ Out' : '⚠ Hết') : isLow ? (isEn ? '↓ Low' : '↓ Sắp hết') : isOver ? (isEn ? '↑ Over' : '↑ Tồn nhiều') : (isEn ? '✓ OK' : '✓ Ổn định')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-400">{isEn ? 'Stock:' : 'Tồn:'} </span>
                        <strong className={isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-slate-900'}>
                          {p.stock} {formatUnit(p.unit, isEn)}
                        </strong>
                        <span className="text-slate-400 ml-1">({isEn ? 'Min' : 'Ngưỡng'}: {p.alertThreshold || 10})</span>
                      </div>
                      {canSeeCost && (
                        <div className="text-right">
                          <span className="text-slate-400">{isEn ? 'Value:' : 'Giá trị:'} </span>
                          <strong className="text-slate-900">{fmtVND(p.stock * p.costPrice)}</strong>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        className="flex-1 min-h-10 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-bold text-xs"
                        onClick={() => { setSelProductId(String(p.id)); setModal('in'); }}
                      >
                        {isEn ? '+ Receive' : '+ Nhập'}
                      </button>
                      <button
                        className="flex-1 min-h-10 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-bold text-xs"
                        onClick={() => { setSelProductId(String(p.id)); setModal('out'); }}
                      >
                        {isEn ? '- Issue' : '- Xuất'}
                      </button>
                      <button
                        className="flex-1 min-h-10 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-bold text-xs"
                        onClick={() => { setSelProductId(String(p.id)); setQty(String(p.stock)); setModal('adj'); }}
                      >
                        {isEn ? '⚙ Adjust' : '⚙ Điều chỉnh'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>{isEn ? 'Product / SKU' : 'Sản phẩm / Mã SP'}</th>
                    <th>{isEn ? 'Category' : 'Danh mục'}</th>
                    <th style={{ textAlign: 'center' }}>{isEn ? 'Current Stock' : 'Tồn hiện tại'}</th>
                    <th style={{ textAlign: 'center' }}>{isEn ? 'Safety Threshold' : 'Ngưỡng an toàn'}</th>
                    {canSeeCost && <th style={{ textAlign: 'right' }}>{isEn ? 'Cost Price' : 'Giá vốn'}</th>}
                    {canSeeCost && <th style={{ textAlign: 'right' }}>{isEn ? 'Total Value' : 'Tổng giá trị'}</th>}
                    <th style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Status' : 'Trạng thái'}</th>
                    <th>{isEn ? 'Actions' : 'Thao tác'}</th>
                  </tr>
                </thead>
                <tbody>
                  {productsLoading && products.length === 0 ? (
                    <tr><td colSpan={canSeeCost ? 8 : 6} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>{isEn ? 'Loading inventory...' : 'Đang tải tồn kho...'}</td></tr>
                  ) : productsError && products.length === 0 ? (
                    <tr>
                      <td colSpan={canSeeCost ? 8 : 6}>
                        <ErrorState
                          title={isEn ? 'Unable to load inventory' : 'Không thể tải dữ liệu tồn kho'}
                          message={productsError}
                          onRetry={() => fetchProducts({ force: true })}
                          retryLabel={isEn ? 'Retry' : 'Thử lại'}
                        />
                      </td>
                    </tr>
                  ) : filteredProducts.length === 0 ? (
                    <tr><td colSpan={canSeeCost ? 8 : 6} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>{isEn ? 'No matching products found' : 'Không có sản phẩm nào phù hợp'}</td></tr>
                  ) : filteredProducts.map(p => {
                    const isOut  = p.stock === 0;
                    const isLow  = p.stock > 0 && p.stock <= (p.alertThreshold || 10);
                    const isOver = p.stock >= 50;
                    return (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{p.name}</div>
                          <div style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' }}>{p.sku}</div>
                        </td>
                        <td style={{ color: '#64748b', fontSize: 12 }}>{formatCategoryName(p.categoryLabel, isEn)}</td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ fontWeight: 700, fontSize: 13, color: isOut ? '#dc2626' : isLow ? '#d97706' : '#0f172a' }}>
                            {p.stock} {formatUnit(p.unit, isEn)}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center', color: '#64748b', fontSize: 12 }}>{p.alertThreshold || 10} {formatUnit(p.unit, isEn)}</td>
                        {canSeeCost && <td style={{ textAlign: 'right', color: '#64748b', fontSize: 12 }}>{fmtVND(p.costPrice)}</td>}
                        {canSeeCost && <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtVND(p.stock * p.costPrice)}</td>}
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="inv-status-pill" style={{ whiteSpace: 'nowrap', ...(
                            isOut  ? { background: '#fef2f2', color: '#dc2626' } :
                            isLow  ? { background: '#fffbeb', color: '#d97706' } :
                            isOver ? { background: '#eff6ff', color: '#2563eb' } :
                                     { background: '#f0fdf4', color: '#16a34a' })
                          }}>
                            {isOut ? (isEn ? '⚠ Out of stock' : '⚠ Hết hàng') : isLow ? (isEn ? '↓ Low stock' : '↓ Sắp hết') : isOver ? (isEn ? '↑ Overstock' : '↑ Tồn nhiều') : (isEn ? '✓ Normal' : '✓ Ổn định')}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button title={isEn ? "Receive stock" : "Nhập kho"} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #d1fae5', background: '#f0fdf4', color: '#16a34a', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}
                              onClick={() => { setSelProductId(String(p.id)); setModal('in'); }}>{isEn ? '+ Receive' : '+ Nhập'}</button>
                            <button title={isEn ? "Issue stock" : "Xuất kho"} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #fde68a', background: '#fffbeb', color: '#b45309', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}
                              onClick={() => { setSelProductId(String(p.id)); setModal('out'); }}>{isEn ? '- Issue' : '- Xuất'}</button>
                            <button title={isEn ? "Adjust stock" : "Điều chỉnh tồn"} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}
                              onClick={() => { setSelProductId(String(p.id)); setQty(String(p.stock)); setModal('adj'); }}>{isEn ? '⚙ Adjust' : '⚙ Điều chỉnh'}</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: MOVEMENTS ── */}
      {tab === 'movements' && (
        <div className="inv-card">
          <div className="px-[18px] py-3.5 border-b border-slate-100 flex flex-wrap justify-between items-center gap-2">
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-slate-900">
                {isEn ? 'Stock Movement Log' : 'Nhật ký xuất nhập tồn kho'}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {isEn ? 'All warehouse movements are tracked automatically' : 'Toàn bộ biến động kho được ghi lại tự động'}
              </div>
            </div>
            <button type="button" className="inv-filter-pill shrink-0 inline-flex items-center gap-1" onClick={() => fetchMovements({ limit: 100 })}>
              <RefreshCw className="w-3 h-3" aria-hidden />
              {isEn ? 'Load more' : 'Tải thêm'}
            </button>
          </div>
          {isLoading ? (
            <div className="inv-loading">
              <RefreshCw className="spin w-4 h-4" aria-hidden />
              {isEn ? 'Loading history...' : 'Đang tải lịch sử...'}
            </div>
          ) : inventoryError && movements.length === 0 ? (
            <ErrorState
              title={isEn ? 'Unable to load stock movements' : 'Không thể tải lịch sử xuất nhập'}
              message={inventoryError}
              onRetry={() => fetchMovements({ limit: 50 })}
              retryLabel={isEn ? 'Retry' : 'Thử lại'}
            />
          ) : movements.length === 0 ? (
            <div className="inv-empty">
              <BarChart3 className="inv-empty-icon" />
              <div className="font-bold text-slate-500 mb-1">
                {isEn ? 'No transactions yet' : 'Chưa có giao dịch nào'}
              </div>
              <div className="text-xs">
                {isEn ? 'Perform stock in/out to view history here' : 'Thực hiện nhập/xuất kho để xem lịch sử tại đây'}
              </div>
            </div>
          ) : (
            <>
              {/* Mobile Card List (< 768px) */}
              <div className="md:hidden divide-y divide-slate-100">
                {movements.map(m => {
                  const delta = Number(m.delta ?? 0);
                  const isPos = delta >= 0;
                  const productName = m.stockItem?.product?.name || m.stockItem?.name || `SP #${m.stockItemId}`;
                  const sku = m.stockItem?.sku || '—';
                  return (
                    <div key={m.id} className="p-3.5 space-y-2 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm leading-snug break-words">{productName}</div>
                          <div className="mt-1">
                            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{sku}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {movTypeBadge(m.type, isEn)}
                          <span className={`font-extrabold text-sm tabular-nums ${isPos ? 'text-emerald-600' : 'text-red-600'}`}>
                            {isPos ? `+${delta}` : delta}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-xs">
                        <div className="text-slate-500">{fmtDate(m.createdAt, isEn)}</div>
                        <div className="text-right tabular-nums text-slate-500">
                          {m.beforeQuantity} <ArrowRight className="w-3 h-3 inline align-middle" aria-hidden /> <strong className="text-slate-900">{m.afterQuantity}</strong>
                        </div>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words">{formatMovementNote(m.note, isEn)}</span>
                        <span className="shrink-0 text-slate-600">{m.createdBy?.fullName || m.createdBy?.email || '—'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th>{isEn ? 'Time' : 'Thời gian'}</th>
                      <th>{isEn ? 'Movement Type' : 'Loại giao dịch'}</th>
                      <th>{isEn ? 'Product / SKU' : 'Sản phẩm / Mã SP'}</th>
                      <th style={{ textAlign: 'center' }}>{isEn ? 'Quantity (Δ)' : 'Số lượng (Δ)'}</th>
                      <th style={{ textAlign: 'center' }}>{isEn ? 'Before → After' : 'Trước → Sau'}</th>
                      <th>{isEn ? 'Note' : 'Ghi chú'}</th>
                      <th>{isEn ? 'Performed By' : 'Người thực hiện'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map(m => {
                      const delta = Number(m.delta ?? 0);
                      const isPos = delta >= 0;
                      const productName = m.stockItem?.product?.name || m.stockItem?.name || `SP #${m.stockItemId}`;
                      const sku = m.stockItem?.sku || '—';
                      return (
                        <tr key={m.id}>
                          <td style={{ fontSize: 11.5, color: '#64748b', whiteSpace: 'nowrap' }}>{fmtDate(m.createdAt, isEn)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{movTypeBadge(m.type, isEn)}</td>
                          <td>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{productName}</div>
                            <div style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' }}>{sku}</div>
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 900, fontSize: 14, color: isPos ? '#16a34a' : '#dc2626' }}>
                            {isPos ? `+${delta}` : delta}
                          </td>
                          <td style={{ textAlign: 'center', fontSize: 12, color: '#64748b' }}>
                            {m.beforeQuantity} <ArrowRight style={{ width: 12, height: 12, display: 'inline', verticalAlign: 'middle' }} /> <strong style={{ color: '#0f172a' }}>{m.afterQuantity}</strong>
                          </td>
                          <td style={{ fontSize: 12, color: '#64748b', maxWidth: 200 }}>{formatMovementNote(m.note, isEn)}</td>
                          <td style={{ fontSize: 12, color: '#64748b' }}>{m.createdBy?.fullName || m.createdBy?.email || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB 3: STOCK-TAKE ── */}
      {tab === 'stocktake' && (
        <div className="flex flex-col gap-3.5">
          <div className="bg-sky-50 border border-sky-200 rounded-2xl px-5 py-3.5 flex justify-between items-center flex-wrap gap-3">
            <div>
              <div className="font-extrabold text-sm text-sky-950">
                {isEn ? '📋 Physical Stocktake Sheet' : '📋 Bảng kiểm kê kho thực tế'}
              </div>
              <div className="text-xs text-sky-900 mt-0.5">
                {isEn
                  ? 'Enter actual physical count. The system automatically computes variance and syncs stock levels.'
                  : 'Nhập số đếm thực tế. Hệ thống tự tính chênh lệch và đồng bộ tồn kho.'}
              </div>
            </div>
            {/* Phones: this action lives in the sticky bar at the bottom instead */}
            <div className="hidden sm:block">
            <button type="button" className="inv-action-btn inv-btn-take" onClick={handleStockTake} disabled={saving}>
              {saving ? <RefreshCw className="spin w-3.5 h-3.5" aria-hidden /> : <Check className="w-3.5 h-3.5" aria-hidden />}
              {saving
                ? (isEn ? 'Processing...' : 'Đang xử lý...')
                : (isEn ? `Complete Stocktake (${Object.keys(takeCounts).filter(k => takeCounts[k] !== '').length} SP)` : `Hoàn tất kiểm kê (${Object.keys(takeCounts).filter(k => takeCounts[k] !== '').length} SP)`)}
            </button>
            </div>
          </div>

          <div className="inv-card">
            {/* Mobile stocktake list (< 768px): count input per product, same state and maths as the table */}
            <div className="md:hidden divide-y divide-slate-100">
              {productsLoading && products.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">{isEn ? 'Loading inventory...' : 'Đang tải tồn kho...'}</div>
              ) : productsError && products.length === 0 ? (
                <ErrorState
                  title={isEn ? 'Unable to load inventory' : 'Không thể tải dữ liệu tồn kho'}
                  message={productsError}
                  onRetry={() => fetchProducts({ force: true })}
                  retryLabel={isEn ? 'Retry' : 'Thử lại'}
                />
              ) : products.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">{isEn ? 'No products to count yet' : 'Chưa có sản phẩm để kiểm kê'}</div>
              ) : products.map(p => {
                const actual = takeCounts[p.id];
                const hasEntered = actual !== undefined && actual !== '';
                const diff = hasEntered ? Number(actual) - p.stock : null;
                return (
                  <div key={p.id} className="flex items-center gap-3 bg-white p-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold leading-snug text-slate-900">{p.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                        <span className="font-mono">{p.sku}</span>
                        <span>{isEn ? 'System' : 'Hệ thống'}: <strong className="text-slate-900">{p.stock}</strong></span>
                        {diff !== null && (
                          <span className={`rounded-full px-2 py-0.5 font-bold ${diff === 0 ? 'bg-slate-100 text-slate-600' : diff > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                            {diff === 0 ? (isEn ? '✓ Matched' : '✓ Khớp') : diff > 0 ? (isEn ? `Surplus ${diff}` : `Thừa ${diff}`) : (isEn ? `Deficit ${Math.abs(diff)}` : `Thiếu ${Math.abs(diff)}`)}
                          </span>
                        )}
                      </div>
                    </div>
                    <label htmlFor={`take-count-${p.id}`} className="sr-only">
                      {isEn ? `Counted quantity of ${p.name}` : `Số đếm thực tế của ${p.name}`}
                    </label>
                    <input
                      id={`take-count-${p.id}`}
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder={String(p.stock)}
                      value={actual ?? ''}
                      onChange={e => setTakeCounts(prev => ({ ...prev, [p.id]: e.target.value }))}
                      className={`min-h-11 w-20 shrink-0 rounded-xl border text-center font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-400 ${hasEntered ? 'border-sky-400 bg-white' : 'border-slate-200 bg-slate-50'}`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>{isEn ? 'Product / SKU' : 'Sản phẩm / Mã SP'}</th>
                    <th style={{ textAlign: 'center' }}>{isEn ? 'System Stock' : 'Tồn hệ thống'}</th>
                    <th style={{ textAlign: 'center', width: 160 }}>{isEn ? 'Actual Count' : 'Số đếm thực tế'}</th>
                    <th style={{ textAlign: 'center' }}>{isEn ? 'Variance' : 'Chênh lệch'}</th>
                    <th style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Status' : 'Trạng thái'}</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => {
                    const actual = takeCounts[p.id];
                    const hasEntered = actual !== undefined && actual !== '';
                    const diff = hasEntered ? Number(actual) - p.stock : null;
                    return (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{p.name}</div>
                          <div style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' }}>{p.sku}</div>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 900, fontSize: 15 }}>{p.stock}</td>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="number" min="0"
                            placeholder={String(p.stock)}
                            value={actual ?? ''}
                            onChange={e => setTakeCounts(prev => ({ ...prev, [p.id]: e.target.value }))}
                            style={{ width: 90, padding: '6px 10px', textAlign: 'center', fontWeight: 700, border: '1.5px solid #e2e8f0', borderRadius: 10, fontSize: 13, background: hasEntered ? '#fff' : '#f8fafc', borderColor: hasEntered ? '#38bdf8' : '#e2e8f0' }}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {diff === null ? <span style={{ color: '#94a3b8' }}>—</span> : (
                            <span style={{ fontWeight: 800, padding: '3px 10px', borderRadius: 20, fontSize: 12,
                              background: diff === 0 ? '#f1f5f9' : diff > 0 ? '#f0fdf4' : '#fef2f2',
                              color: diff === 0 ? '#64748b' : diff > 0 ? '#16a34a' : '#dc2626'
                            }}>
                              {diff > 0 ? `+${diff}` : diff}
                            </span>
                          )}
                        </td>
                        <td>
                          {diff === null ? <span style={{ color: '#94a3b8', fontSize: 12 }}>{isEn ? 'Not entered' : 'Chưa nhập'}</span>
                          : diff === 0 ? <span style={{ color: '#16a34a', fontWeight: 700, fontSize: 12 }}>{isEn ? '✓ Matched' : '✓ Khớp'}</span>
                          : diff > 0 ? <span style={{ color: '#2563eb', fontWeight: 700, fontSize: 12 }}>{isEn ? `↑ Surplus ${diff}` : `↑ Thừa ${diff}`}</span>
                          : <span style={{ color: '#dc2626', fontWeight: 700, fontSize: 12 }}>{isEn ? `↓ Deficit ${Math.abs(diff)}` : `↓ Thiếu ${Math.abs(diff)}`}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══════ MODAL: NHẬP KHO ═══════ */}
      {modal === 'in' && (
        <div
          className="inv-modal-overlay"
          data-modal-backdrop="true"
          role="dialog"
          aria-modal="true"
          onClick={e => e.target === e.currentTarget && closeModal()}
        >
          <div className="inv-modal">
            <div className="flex justify-between items-center mb-[18px] pb-3.5 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[10px] bg-emerald-50 flex items-center justify-center shrink-0">
                  <ArrowDownToLine className="w-[18px] h-[18px] text-emerald-600" aria-hidden />
                </div>
                <div>
                  <div className="font-black text-base text-slate-900">{isEn ? 'Stock Inflow Slip' : 'Phiếu Nhập Kho'}</div>
                  <div className="text-xs text-slate-400">{isEn ? 'Add stock to warehouse' : 'Bổ sung hàng hóa vào kho'}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label={isEn ? 'Close stock inflow dialog' : 'Đóng phiếu nhập kho'}
                className="min-w-11 min-h-11 flex items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition-colors cursor-pointer shrink-0 border-0"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            <div className="flex flex-col gap-3.5">
              <div>
                <label className="inv-field-label">{isEn ? 'Product' : 'Sản phẩm'} <span className="text-red-500">*</span></label>
                <select className="inv-input" value={selProductId} onChange={e => setSelProductId(e.target.value)}>
                  <option value="">{isEn ? '— Select product —' : '— Chọn sản phẩm —'}</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name} ({isEn ? 'Stock' : 'Tồn'}: {p.stock} {formatUnit(p.unit, isEn)})</option>)}
                </select>
                {selProduct && (
                  <div className="mt-1.5 px-3 py-2 bg-emerald-50 rounded-[10px] text-xs text-emerald-600 font-semibold">
                    {isEn ? 'Current stock:' : 'Tồn hiện tại:'} <strong>{selProduct.stock}</strong> {formatUnit(selProduct.unit, isEn)}{canSeeCost ? ` | ${isEn ? 'Cost price' : 'Giá vốn'}: ${fmtVND(selProduct.costPrice)}` : ''}
                  </div>
                )}
              </div>
              <div>
                <label className="inv-field-label">{isEn ? 'Additional quantity' : 'Số lượng nhập thêm'} <span className="text-red-500">*</span></label>
                <input className="inv-input" type="number" min="1" placeholder={isEn ? "E.g.: 50" : "Ví dụ: 50"} value={qty} onChange={e => setQty(e.target.value)} />
              </div>
              <div>
                <label className="inv-field-label">{isEn ? 'Note / Source' : 'Ghi chú / Nguồn hàng'}</label>
                <input className="inv-input" type="text" placeholder={isEn ? "E.g.: Received from Acecook, batch Oct 2026" : "Ví dụ: Nhập từ NCC Acecook, lô tháng 10/2026"} value={note} onChange={e => setNote(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 mt-5 pt-4 border-t border-slate-100">
              <button type="button" className="inv-cancel-btn" onClick={closeModal}>{isEn ? 'Cancel' : 'Hủy'}</button>
              <button type="button" className="inv-action-btn inv-btn-in" onClick={handleStockIn} disabled={saving}>
                {saving ? <RefreshCw className="spin w-3.5 h-3.5" aria-hidden /> : <Check className="w-3.5 h-3.5" aria-hidden />}
                {saving ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Confirm Stock In' : 'Xác nhận Nhập kho')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════ MODAL: XUẤT KHO ═══════ */}
      {modal === 'out' && (
        <div
          className="inv-modal-overlay"
          data-modal-backdrop="true"
          role="dialog"
          aria-modal="true"
          onClick={e => e.target === e.currentTarget && closeModal()}
        >
          <div className="inv-modal">
            <div className="flex justify-between items-center mb-[18px] pb-3.5 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[10px] bg-amber-50 flex items-center justify-center shrink-0">
                  <ArrowUpFromLine className="w-[18px] h-[18px] text-amber-600" aria-hidden />
                </div>
                <div>
                  <div className="font-black text-base text-slate-900">{isEn ? 'Stock Outflow Slip' : 'Phiếu Xuất Kho'}</div>
                  <div className="text-xs text-slate-400">{isEn ? 'Manual stock dispatch from warehouse' : 'Xuất hàng thủ công khỏi kho'}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label={isEn ? 'Close stock outflow dialog' : 'Đóng phiếu xuất kho'}
                className="min-w-11 min-h-11 flex items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition-colors cursor-pointer shrink-0 border-0"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            <div className="flex flex-col gap-3.5">
              <div>
                <label className="inv-field-label">{isEn ? 'Product' : 'Sản phẩm'} <span className="text-red-500">*</span></label>
                <select className="inv-input" value={selProductId} onChange={e => setSelProductId(e.target.value)}>
                  <option value="">{isEn ? '— Select product —' : '— Chọn sản phẩm —'}</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name} ({isEn ? 'Stock' : 'Tồn'}: {p.stock} {formatUnit(p.unit, isEn)})</option>)}
                </select>
                {selProduct && (
                  <div className="mt-1.5 px-3 py-2 bg-amber-50 rounded-[10px] text-xs text-amber-700 font-semibold">
                    {isEn ? 'Available stock:' : 'Tồn khả dụng:'} <strong>{selProduct.stock}</strong> {formatUnit(selProduct.unit, isEn)}
                    {selProduct.stock === 0 && <span className="text-red-600 ml-2">{isEn ? '⚠ Out of stock!' : '⚠ Đã hết hàng!'}</span>}
                  </div>
                )}
              </div>
              <div>
                <label className="inv-field-label">{isEn ? 'Outflow quantity' : 'Số lượng xuất'} <span className="text-red-500">*</span></label>
                <input className="inv-input" type="number" min="1" max={selProduct?.stock || undefined} placeholder={isEn ? "E.g.: 10" : "Ví dụ: 10"} value={qty} onChange={e => setQty(e.target.value)} />
              </div>
              <div>
                <label className="inv-field-label">{isEn ? 'Outflow reason' : 'Lý do xuất'}</label>
                <select className="inv-input" value={outReason} onChange={e => setOutReason(e.target.value)}>
                  <option value="Xuất bán lẻ">{isEn ? 'Retail sale' : 'Xuất bán lẻ'}</option>
                  <option value="Xuất sỉ / đại lý">{isEn ? 'Wholesale' : 'Xuất sỉ / đại lý'}</option>
                  <option value="Xuất hủy hàng hỏng / hết hạn">{isEn ? 'Damaged / Expired disposal' : 'Xuất hủy hàng hỏng / hết hạn'}</option>
                  <option value="Hàng mẫu trưng bày">{isEn ? 'Display sample' : 'Hàng mẫu trưng bày'}</option>
                  <option value="Xuất nội bộ / sử dụng">{isEn ? 'Internal use' : 'Xuất nội bộ / sử dụng'}</option>
                  <option value="Xuất chênh lệch kiểm kê">{isEn ? 'Stocktake variance' : 'Xuất chênh lệch kiểm kê'}</option>
                </select>
              </div>
              <div>
                <label className="inv-field-label">{isEn ? 'Additional note' : 'Ghi chú thêm'}</label>
                <input className="inv-input" type="text" placeholder={isEn ? "Optional note..." : "Ghi chú tùy chọn..."} value={note} onChange={e => setNote(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 mt-5 pt-4 border-t border-slate-100">
              <button type="button" className="inv-cancel-btn" onClick={closeModal}>{isEn ? 'Cancel' : 'Hủy'}</button>
              <button type="button" className="inv-action-btn inv-btn-out" onClick={handleStockOut} disabled={saving || (selProduct && selProduct.stock === 0)}>
                {saving ? <RefreshCw className="spin w-3.5 h-3.5" aria-hidden /> : <Check className="w-3.5 h-3.5" aria-hidden />}
                {saving ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Confirm Stock Out' : 'Xác nhận Xuất kho')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════ MODAL: ĐIỀU CHỈNH TỒN ═══════ */}
      {modal === 'adj' && (
        <div
          className="inv-modal-overlay"
          data-modal-backdrop="true"
          role="dialog"
          aria-modal="true"
          onClick={e => e.target === e.currentTarget && closeModal()}
        >
          <div className="inv-modal">
            <div className="flex justify-between items-center mb-[18px] pb-3.5 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[10px] bg-blue-50 flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-[18px] h-[18px] text-blue-600" aria-hidden />
                </div>
                <div>
                  <div className="font-black text-base text-slate-900">{isEn ? 'Adjust Inventory' : 'Điều chỉnh Tồn kho'}</div>
                  <div className="text-xs text-slate-400">{isEn ? 'Update physical stock count (overwrite)' : 'Cập nhật số tồn thực tế (ghi đè)'}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label={isEn ? 'Close stock adjustment dialog' : 'Đóng điều chỉnh tồn kho'}
                className="min-w-11 min-h-11 flex items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition-colors cursor-pointer shrink-0 border-0"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            <div className="flex flex-col gap-3.5">
              <div>
                <label className="inv-field-label">{isEn ? 'Product' : 'Sản phẩm'} <span className="text-red-500">*</span></label>
                <select className="inv-input" value={selProductId} onChange={e => { setSelProductId(e.target.value); const p = products.find(pr => String(pr.id) === e.target.value); if (p) setQty(String(p.stock)); }}>
                  <option value="">{isEn ? '— Select product —' : '— Chọn sản phẩm —'}</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name} ({isEn ? 'Stock' : 'Tồn'}: {p.stock} {formatUnit(p.unit, isEn)})</option>)}
                </select>
              </div>
              {selProduct && (
                <div className="px-3.5 py-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs flex justify-between">
                  <span className="text-slate-500">{isEn ? 'Current system stock:' : 'Tồn hệ thống hiện tại:'}</span>
                  <span className="font-extrabold text-slate-900">{selProduct.stock} {formatUnit(selProduct.unit, isEn)}</span>
                </div>
              )}
              <div>
                <label className="inv-field-label">{isEn ? 'Actual stock count (new)' : 'Số tồn thực tế (mới)'} <span className="text-red-500">*</span></label>
                <input className="inv-input" type="number" min="0" placeholder={isEn ? "Enter exact physical count" : "Nhập số tồn chính xác thực tế"} value={qty} onChange={e => setQty(e.target.value)} />
                {selProduct && qty !== '' && (
                  <div className={`mt-1.5 text-xs font-semibold ${Number(qty) > selProduct.stock ? 'text-emerald-600' : Number(qty) < selProduct.stock ? 'text-red-600' : 'text-slate-500'}`}>
                    {isEn ? 'Variance:' : 'Chênh lệch:'} {Number(qty) - selProduct.stock > 0 ? '+' : ''}{Number(qty) - selProduct.stock} {formatUnit(selProduct.unit, isEn)}
                  </div>
                )}
              </div>
              <div>
                <label className="inv-field-label">{isEn ? 'Adjustment reason' : 'Lý do điều chỉnh'}</label>
                <input className="inv-input" type="text" placeholder={isEn ? "E.g.: Stocktake audit, damaged goods..." : "Ví dụ: Kiểm kê ngày 13/10, hao hụt do vỡ..."} value={note} onChange={e => setNote(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 mt-5 pt-4 border-t border-slate-100">
              <button type="button" className="inv-cancel-btn" onClick={closeModal}>{isEn ? 'Cancel' : 'Hủy'}</button>
              <button type="button" className="inv-action-btn inv-btn-adj" onClick={handleAdjust} disabled={saving}>
                {saving ? <RefreshCw className="spin w-3.5 h-3.5" aria-hidden /> : <Check className="w-3.5 h-3.5" aria-hidden />}
                {saving ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Save Adjustment' : 'Lưu điều chỉnh')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Phones: stocktake action pinned to the bottom so it is reachable after counting a long list */}
      {tab === 'stocktake' && (
        <div className="sm:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_24px_-12px_rgb(15_23_42/0.25)]">
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-slate-600">
              {isEn ? 'Counted' : 'Đã đếm'}{' '}
              <strong className="text-slate-900">{Object.keys(takeCounts).filter(k => takeCounts[k] !== '').length}</strong>
              {' / '}{products.length} {isEn ? 'products' : 'sản phẩm'}
            </p>
            <button
              type="button"
              onClick={handleStockTake}
              disabled={saving || Object.keys(takeCounts).filter(k => takeCounts[k] !== '').length === 0}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white shadow-md shadow-sky-600/25 active:bg-sky-700 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
            >
              {saving ? <RefreshCw className="spin size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
              {saving ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Complete stocktake' : 'Hoàn tất kiểm kê')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
