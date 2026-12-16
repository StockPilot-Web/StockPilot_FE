import React, { useState, useMemo, useEffect } from "react";
import {
  Package, Plus, Search, Layers, AlertTriangle,
  Trash2, Eye, RefreshCw,
  DollarSign, LayoutGrid, List,
  ShoppingBag, X, ZoomIn, Check, Ban,
  Pencil, Upload, FileUp
} from "lucide-react";
import { useProductStore, formatCategoryName, CATEGORIES } from "../../components/store/productStore";
import { useAuthStore } from "../../store/authStore";
import { canViewCostPrice, canDeleteProduct, normalizeRole } from "../../config/permissions.config";
import { Link, useSearchParams } from "react-router-dom";
import { AddProduct } from "../../components/AddProduct";
import { useToast } from "../../components/common/Toast";
import { useTranslation } from "../../i18n/useTranslation";
import { uploadBase64ToCloudinary } from "../../services/uploadService";
import { RedLightningLogo } from "../../components/common/RedLightningLogo";
import { useEnterSearch } from '../../hooks/useEnterSearch';
import { formatVND as sharedFormatVND } from '../../utils/formatters';
import { ErrorState } from '../../components/common/StandardUI';
import { MAX_PRODUCT_PRICE } from '../../utils/priceValidation';
import { resolveProductImage, handleProductImageError } from '../../utils/productImage';
import { VietnameseDayPicker, getTodayVN } from '../../components/common/VietnameseDatePickers';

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

function formatVND(val) {
  return sharedFormatVND(safeNum(val));
}

function getCategoryBadge(category, isEn = false) {
  const catKey = (typeof category === "string" ? category : category?.code || "").toLowerCase();
  const map = {
    tpcn: { label: isEn ? "Food" : "Thực phẩm", color: "#059669", bg: "#ecfdf5", border: "#a7f3d0", gradient: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)" },
    drink: { label: isEn ? "Beverages" : "Đồ uống", color: "#2563eb", bg: "#eff6ff", border: "#bfdbfe", gradient: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)" },
    spice: { label: isEn ? "Spices" : "Gia vị", color: "#d97706", bg: "#fffbeb", border: "#fde68a", gradient: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)" },
    house: { label: isEn ? "Household" : "Gia dụng", color: "#4f46e5", bg: "#eef2ff", border: "#c7d2fe", gradient: "linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)" },
    care: { label: isEn ? "Personal Care" : "Chăm sóc", color: "#db2777", bg: "#fdf2f8", border: "#fbcfe8", gradient: "linear-gradient(135deg, #fdf2f8 0%, #fce7f3 100%)" },
    tech: { label: isEn ? "Electronics" : "Điện tử", color: "#0284c7", bg: "#f0f9ff", border: "#bae6fd", gradient: "linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)" },
    office: { label: isEn ? "Office" : "Văn phòng", color: "#0891b2", bg: "#ecfeff", border: "#a5f3fc", gradient: "linear-gradient(135deg, #ecfeff 0%, #cffafe 100%)" },
    misc: { label: isEn ? "Consumables" : "Tiêu dùng", color: "#475569", bg: "#f8fafc", border: "#cbd5e1", gradient: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)" },
    "thuc-pham": { label: isEn ? "Food" : "Thực phẩm", color: "#059669", bg: "#ecfdf5", border: "#a7f3d0", gradient: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)" },
    "do-an": { label: isEn ? "Food" : "Thực phẩm", color: "#059669", bg: "#ecfdf5", border: "#a7f3d0", gradient: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)" },
    "do-uong": { label: isEn ? "Beverages" : "Đồ uống", color: "#2563eb", bg: "#eff6ff", border: "#bfdbfe", gradient: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)" },
    "gia-vi": { label: isEn ? "Spices" : "Gia vị", color: "#d97706", bg: "#fffbeb", border: "#fde68a", gradient: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)" },
    "gia-dinh": { label: isEn ? "Household" : "Gia dụng", color: "#4f46e5", bg: "#eef2ff", border: "#c7d2fe", gradient: "linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)" },
    "ca-nhan": { label: isEn ? "Personal Care" : "Chăm sóc", color: "#db2777", bg: "#fdf2f8", border: "#fbcfe8", gradient: "linear-gradient(135deg, #fdf2f8 0%, #fce7f3 100%)" },
  };
  return map[catKey] || { label: isEn ? "Goods" : "Hàng hóa", color: "#2563eb", bg: "#eff6ff", border: "#bfdbfe", gradient: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)" };
}

function getProductImage(prod) {
  return resolveProductImage(prod);
}

const PAGE_CSS = `
.pp-root {
  padding: 20px;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  font-family: var(--font-ui);
  color: #0f172a;
}

/* ─── Hero Header: Màu xanh lợt chuẩn tinh tế ─── */
.pp-header {
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 50%, #7dd3fc 100%);
  border: 1px solid #7dd3fc;
  border-radius: 18px;
  padding: 18px 24px;
  color: #082f49;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  position: relative;
  overflow: hidden;
  box-shadow: 0 8px 22px -5px rgba(14, 165, 233, 0.22), 0 2px 6px -1px rgba(0, 0, 0, 0.04);
}
.pp-header::before {
  content: '';
  position: absolute;
  top: -60px;
  right: -60px;
  width: 220px;
  height: 220px;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 70%);
  border-radius: 50%;
  pointer-events: none;
}
.pp-header::after {
  content: '';
  position: absolute;
  bottom: -50px;
  left: 30%;
  width: 240px;
  height: 120px;
  background: radial-gradient(ellipse, rgba(255, 255, 255, 0.35) 0%, rgba(255, 255, 255, 0) 70%);
  border-radius: 50%;
  pointer-events: none;
}
.pp-header-left {
  position: relative;
  z-index: 1;
}
.pp-header-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.pp-header-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 16px;
  padding: 3px 10px;
  font-size: 11px;
  font-weight: 700;
  color: #0369a1;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
  backdrop-filter: blur(8px);
}
.pp-pulse-dot {
  width: 7px;
  height: 7px;
  background: #10b981;
  border-radius: 50%;
  animation: ppPulse 1.6s infinite;
}
@keyframes ppPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(1.3); }
}
.pp-header h1 {
  font-size: 22px;
  font-weight: 900;
  margin: 0 0 4px 0;
  letter-spacing: -0.4px;
  color: #082f49;
}
.pp-header p {
  font-size: 13px;
  color: #0c4a6e;
  font-weight: 500;
  margin: 0;
  line-height: 1.45;
  max-width: none;
  white-space: nowrap;
}
@media (max-width: 768px) {
  .pp-header p {
    white-space: normal;
  }
}
.pp-header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  position: relative;
  z-index: 1;
  flex-shrink: 0;
}
@media (max-width: 640px) {
  .pp-header { flex-direction: column; align-items: stretch; }
  .pp-header-actions { width: 100%; flex-wrap: wrap; }
  .pp-header-actions .pp-btn-refresh { flex: 1 1 calc(50% - 5px); justify-content: center; white-space: nowrap; min-width: 0; }
  .pp-header-actions .pp-btn-add { flex: 1 1 100%; justify-content: center; white-space: nowrap; min-width: 0; }
}
.pp-btn-refresh {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 15px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 12px;
  color: #0284c7;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
  backdrop-filter: blur(8px);
}
.pp-btn-refresh:hover {
  background: #ffffff;
  border-color: #38bdf8;
  color: #0369a1;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(2, 132, 199, 0.2);
}
.pp-btn-add {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 12px;
  color: #0284c7;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
  backdrop-filter: blur(8px);
}
.pp-btn-add:hover {
  background: #ffffff;
  border-color: #38bdf8;
  color: #0369a1;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(2, 132, 199, 0.2);
}

/* ─── 4 KPI Cards Row matching Screenshot ─── */
.pp-stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}
@media (max-width: 1024px) {
  .pp-stats-grid { grid-template-columns: repeat(2, 1fr); }
}
/* Phones: 2 compact columns (no icon, no sub line) instead of 4 tall stacked cards */
@media (max-width: 640px) {
  .pp-stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 8px !important; }
  .pp-stat-card { padding: 10px 12px !important; gap: 0 !important; min-width: 0; }
  .pp-stat-card > div { min-width: 0; }
  .pp-stat-icon-wrap, .pp-stat-sub { display: none !important; }
  .pp-stat-value { font-size: 15px !important; white-space: nowrap; }
}
.pp-stat-card {
  background: white;
  border: 1px solid #edf2f7;
  border-radius: 18px;
  padding: 18px 20px;
  display: flex;
  align-items: center;
  gap: 15px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}
.pp-stat-card:hover {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.07);
  transform: translateY(-2px);
  border-color: #e2e8f0;
}
.pp-stat-icon-wrap {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 26px;
}
.pp-stat-label {
  font-size: 11px;
  color: #64748b;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: 4px;
}
.pp-stat-value {
  font-size: 22px;
  font-weight: 900;
  color: #0f172a;
  line-height: 1.2;
}
.pp-stat-sub {
  font-size: 11.5px;
  font-weight: 600;
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 5px;
}

/* ─── DANH MỤC NGÀNH HÀNG Container matching Screenshot ─── */
.pp-cat-card {
  background: white;
  border: 1px solid #edf2f7;
  border-radius: 20px;
  padding: 18px 24px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  overflow: hidden;
}
.pp-cat-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pp-cat-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 800;
  color: #1e293b;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  min-width: 0;
}
.pp-cat-count-badge {
  font-size: 12px;
  color: #64748b;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
.pp-cat-pills-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding-bottom: 2px;
  min-width: 0;
  max-width: 100%;
}
.pp-cat-pills-wrap::-webkit-scrollbar {
  display: none;
}
.pp-cat-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  border: 1.5px solid #e2e8f0;
  background: #f8fafc;
  color: #334155;
  transition: all 0.18s;
  white-space: nowrap;
  flex-shrink: 0;
}
.pp-cat-pill-btn:hover {
  background: #f1f5f9;
  border-color: #cbd5e1;
}
.pp-cat-pill-btn.active {
  background: #1e3a8a;
  border-color: #1e3a8a;
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(30, 58, 138, 0.25);
}
.pp-cat-pill-count {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  font-weight: 800;
}
.pp-cat-pill-btn.active .pp-cat-pill-count {
  background: rgba(255, 255, 255, 0.25);
  color: #ffffff;
}
.pp-cat-pill-btn:not(.active) .pp-cat-pill-count {
  background: #e2e8f0;
  color: #475569;
}

/* ─── Filter & Search Toolbar ─── */
.pp-toolbar {
  background: white;
  border: 1px solid #edf2f7;
  border-radius: 18px;
  padding: 12px 18px;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  min-width: 0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.02);
}
.pp-status-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  border-radius: 12px;
  padding: 4px;
  flex-shrink: 0;
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
}
.pp-status-tab-btn {
  padding: 7px 13px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  border: none;
  background: transparent;
  color: #64748b;
  transition: all 0.18s;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.pp-status-tab-btn:hover {
  background: rgba(255, 255, 255, 0.65);
  color: #0f172a;
}
.pp-status-tab-btn.active {
  background: white;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}
.pp-search-box {
  position: relative;
  flex: 1;
  min-width: 220px;
}
@media (max-width: 640px) {
  .pp-cat-card { padding: 12px 14px; gap: 10px; border-radius: 16px; }
  .pp-toolbar { padding: 10px 12px; gap: 8px; border-radius: 16px; }
  .pp-search-box { order: -1; flex-basis: 100%; min-width: 0; }
  .pp-status-tabs { width: 100%; }
  .pp-status-tab-btn { padding: 6px 10px; font-size: 11.5px; }
  .pp-select-sort { flex: 1; min-width: 0; width: 100%; min-height: 44px; }
}
@media (max-width: 767px) {
  .pp-cat-card { display: none; }
  .pp-view-toggle { display: none; }
}
.pp-search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}
.pp-search-input {
  width: 100%;
  padding: 9px 36px 9px 36px;
  border: 1.5px solid #e2e8f0;
  border-radius: 12px;
  font-size: 12.5px;
  color: #0f172a;
  background: #f8fafc;
  outline: none;
  transition: border-color 0.18s, background 0.18s;
  box-sizing: border-box;
}
.pp-search-input:focus {
  border-color: #2563eb;
  background: white;
}
.pp-search-clear {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  color: #94a3b8;
  display: flex;
}
.pp-select-sort {
  padding: 9px 14px;
  border: 1.5px solid #e2e8f0;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  background: #f8fafc;
  outline: none;
  cursor: pointer;
}
.pp-view-toggle {
  display: flex;
  align-items: center;
  gap: 3px;
  background: #f1f5f9;
  border-radius: 12px;
  padding: 4px;
  border: 1px solid #e2e8f0;
  flex-shrink: 0;
}
.pp-view-btn {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: none;
  background: transparent;
  cursor: pointer;
  color: #64748b;
  transition: all 0.18s;
}
.pp-view-btn.active {
  background: white;
  color: #2563eb;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.pp-root {
  width: 100%;
  min-width: 0;
  max-width: 1200px;
  overflow-x: hidden;
  box-sizing: border-box;
}
@media (max-width: 639px) {
  .pp-cards-grid {
    grid-template-columns: 1fr !important;
    gap: 14px !important;
  }
  .pp-card-title, .pp-table-name {
    overflow-wrap: anywhere;
    word-break: normal;
  }
  .pp-btn-add, .pp-btn-ghost, .pp-action-btn {
    min-height: 44px;
  }
}
.pp-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 18px;
}
.pp-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04), 0 4px 12px -2px rgba(15, 23, 42, 0.03);
  transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.28s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease;
  position: relative;
}
.pp-card:hover {
  transform: translateY(-4px);
  border-color: #cbd5e1;
  box-shadow: 0 16px 32px -8px rgba(15, 23, 42, 0.12), 0 4px 12px -2px rgba(15, 23, 42, 0.05);
}
.pp-card-img-box {
  position: relative;
  aspect-ratio: 4 / 3;
  background: #f8fafc;
  overflow: hidden;
  cursor: pointer;
  border-bottom: 1px solid #f1f5f9;
}
.pp-card-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}
.pp-card:hover .pp-card-img {
  transform: scale(1.06);
}
.pp-card-fallback-box {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  transition: transform 0.4s ease;
}
.pp-card:hover .pp-card-fallback-box {
  transform: scale(1.03);
}
.pp-tag-stock {
  position: absolute;
  top: 10px;
  right: 10px;
  background: rgba(255, 255, 255, 0.94);
  color: #047857;
  border: 1px solid rgba(167, 243, 208, 0.9);
  font-size: 11px;
  font-weight: 700;
  padding: 3.5px 9px;
  border-radius: 999px;
  backdrop-filter: blur(8px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 5px;
}
.pp-tag-stock.low {
  color: #b45309;
  border-color: rgba(253, 230, 138, 0.9);
  background: rgba(255, 251, 235, 0.96);
}
.pp-tag-stock.out {
  color: #b91c1c;
  border-color: rgba(254, 205, 211, 0.9);
  background: rgba(255, 241, 242, 0.96);
}
.pp-stock-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.pp-img-hover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.22s ease;
  z-index: 1;
  backdrop-filter: blur(2px);
}
.pp-card-img-box:hover .pp-img-hover-overlay {
  opacity: 1;
}
.pp-zoom-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 255, 255, 0.95);
  color: #0f172a;
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
  transform: translateY(4px);
  transition: transform 0.22s ease;
}
.pp-card-img-box:hover .pp-zoom-pill {
  transform: translateY(0);
}

.pp-card-content {
  padding: 13px 15px 15px;
  display: flex;
  flex-direction: column;
  flex: 1;
}
.pp-card-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
}
.pp-card-cat-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  padding: 2.5px 8px;
  border-radius: 6px;
  white-space: nowrap;
  letter-spacing: 0.01em;
}
.pp-card-sku-badge {
  font-size: 10.5px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 2px 7px;
  border-radius: 6px;
  white-space: nowrap;
  flex-shrink: 0;
}
.pp-card-title {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.4;
  height: 39px;
  margin: 0 0 8px 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: pointer;
  transition: color 0.18s ease;
}
.pp-card-title:hover {
  color: #2563eb;
}
.pp-price-section {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px dashed #f1f5f9;
  margin-top: auto;
}
.pp-sale-price {
  font-size: 16.5px;
  font-weight: 800;
  color: #0f172a;
  white-space: nowrap;
  letter-spacing: -0.02em;
}
.pp-cost-price {
  font-size: 11px;
  color: #64748b;
  font-weight: 600;
  white-space: nowrap;
}
.pp-card-actions-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 9px;
  padding-top: 9px;
  border-top: 1px solid #f8fafc;
}
.pp-margin-tag {
  font-size: 10.5px;
  font-weight: 700;
  color: #047857;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 2.5px 7px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}
.pp-card-icon-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
}
.pp-card-btn-icon {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.18s ease;
  flex-shrink: 0;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #64748b;
}
.pp-card-btn-icon:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
  transform: translateY(-1px);
}
.pp-card-btn-icon.zoom:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #2563eb;
}
.pp-card-btn-icon.edit:hover {
  background: #fffbeb;
  border-color: #fde68a;
  color: #d97706;
}
.pp-card-btn-icon.trash:hover {
  background: #fff1f2;
  border-color: #fecdd3;
  color: #e11d48;
}

/* ─── Table View Mode ─── */
.pp-table-container {
  background: white;
  border: 1px solid #edf2f7;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
}
.pp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.pp-table thead tr {
  background: #f8fafc;
  border-bottom: 2px solid #e2e8f0;
}
.pp-table thead th {
  padding: 14px 18px;
  font-size: 11px;
  font-weight: 800;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  white-space: nowrap;
}
.pp-table tbody tr {
  border-bottom: 1px solid #f1f5f9;
  transition: background 0.15s;
  cursor: pointer;
}
.pp-table tbody tr:hover {
  background: #f8faff;
}
.pp-table td {
  padding: 13px 18px;
  vertical-align: middle;
}
.pp-tbl-thumb {
  width: 50px;
  height: 50px;
  border-radius: 12px;
  object-fit: cover;
  border: 1px solid #e2e8f0;
  cursor: pointer;
}
.pp-tbl-btn {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  border: 1px solid transparent;
  cursor: pointer;
  background: transparent;
  transition: all 0.18s;
}
.pp-tbl-btn.zoom:hover { background: #eff6ff; color: #2563eb; }
.pp-tbl-btn.edit:hover { background: #fffbeb; color: #d97706; }
.pp-tbl-btn.trash:hover { background: #fff1f2; color: #e11d48; }

/* ─── Lightbox / Zoom Modal ─── */
.pp-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(15, 23, 42, 0.7);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  animation: ppFade 0.15s ease;
}
@keyframes ppFade { from { opacity: 0; } to { opacity: 1; } }

.pp-zoom-modal {
  background: white;
  border-radius: 24px;
  width: 100%;
  max-width: 560px;
  overflow: hidden;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.35);
  animation: ppScale 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  display: flex;
  flex-direction: column;
}
@keyframes ppScale { from { transform: scale(0.94); opacity: 0; } to { transform: scale(1); opacity: 1; } }

.pp-zoom-header {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #f1f5f9;
  background: #fafafa;
}
.pp-zoom-close-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: none;
  background: #f1f5f9;
  color: #475569;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.18s;
}
.pp-zoom-close-btn:hover {
  background: #e2e8f0;
  color: #0f172a;
}
.pp-zoom-img-wrap {
  position: relative;
  background: #090d16;
  max-height: 60vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.pp-zoom-img {
  max-width: 100%;
  max-height: 60vh;
  object-fit: contain;
  transition: transform 0.3s ease;
}
.pp-zoom-img:hover {
  transform: scale(1.03);
}
.pp-zoom-footer {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: white;
  border-top: 1px solid #f1f5f9;
}

/* ─── Delete Modal ─── */
.pp-delete-dialog {
  background: white;
  border-radius: 22px;
  padding: 28px;
  max-width: 420px;
  width: 100%;
  text-align: center;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.3);
  animation: ppScale 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
.pp-delete-warn-icon {
  width: 60px;
  height: 60px;
  border-radius: 18px;
  background: #fff1f2;
  color: #e11d48;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 16px;
}

/* ─── Empty state ─── */
.pp-empty-box {
  background: white;
  border: 1px solid #edf2f7;
  border-radius: 20px;
  padding: 60px 24px;
  text-align: center;
}
`;

function ProductCard({ prod, onZoom, onEdit, onDelete, onDetail }) {
  const { t, language } = useTranslation();
  const isEn = language === 'en';
  const { user } = useAuthStore();
  const canSeeCost = canViewCostPrice(user?.role);
  const canDelete = canDeleteProduct(user?.role);

  const badge = getCategoryBadge(prod.category, isEn);
  const isLow = prod.stock > 0 && prod.stock <= (prod.alertThreshold || 10);
  const isOut = prod.stock === 0;
  const marginPct = canSeeCost && prod.salePrice && prod.costPrice && prod.salePrice > prod.costPrice
    ? Math.round(((prod.salePrice - prod.costPrice) / prod.salePrice) * 100) : null;
  const imgSrc = getProductImage(prod);

  return (
    <div className={`pp-card ${(prod.isActive === false || prod.status === "inactive") ? "is-inactive" : ""}`} style={(prod.isActive === false || prod.status === "inactive") ? { opacity: 0.82, border: "1px dashed #fca5a5" } : undefined}>
      <div className="pp-card-img-box" onClick={() => onZoom(prod)}>
        <img
          src={imgSrc}
          alt={prod.name}
          className="pp-card-img"
          loading="lazy"
          onError={handleProductImageError}
        />

        {/* Huy hiệu NGƯNG BÁN rõ ràng nổi bật */}
        {prod.isActive === false || prod.status === "inactive" ? (
          <div
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
              color: "#ffffff",
              padding: "4px 9px",
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.03em",
              textTransform: "uppercase",
              boxShadow: "0 2px 8px rgba(220, 38, 38, 0.4)",
              zIndex: 4,
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Ban style={{ width: 12, height: 12 }} /> {isEn ? 'Inactive' : 'Ngưng bán'}
          </div>
        ) : null}

        {/* Status stock pill */}
        <div className={`pp-tag-stock${isOut ? " out" : isLow ? " low" : ""}`}>
          <span>
            {isOut
              ? (isEn ? 'Out of Stock' : t('outOfStock', 'Hết hàng'))
              : isLow
              ? `${isEn ? 'Left' : t('lowStock', 'Còn')} ${prod.stock}`
              : `${isEn ? 'Stock' : t('tableStock', 'Tồn kho')}: ${prod.stock}`}
          </span>
        </div>

        {/* Hover Zoom pill */}
        <div className="pp-img-hover-overlay">
          <div className="pp-zoom-pill">
            <ZoomIn style={{ width: 13, height: 13 }} />
            <span>{t('zoomImage', 'Xem chi tiết ảnh')}</span>
          </div>
        </div>
      </div>

      <div className="pp-card-content">
        <div className="pp-card-meta-row">
          <span
            className="pp-card-cat-badge"
            style={{
              background: badge.bg,
              color: badge.color,
              border: `1px solid ${badge.border}`
            }}
          >
            <span>{badge.label}</span>
          </span>
          <span className="pp-card-sku-badge" title={isEn ? "Product code / SKU" : "Mã sản phẩm / SKU"}>
            {prod.code || prod.sku || `SP${prod.id}`}
          </span>
        </div>

        <h3
          className="pp-card-title"
          onClick={() => onDetail(prod)}
          title={prod.name}
        >
          {prod.name}
        </h3>

        <div className="pp-price-section">
          <span className="pp-sale-price">{formatVND(prod.salePrice)}</span>
          {canSeeCost && (
            <span className="pp-cost-price" title="Giá nhập / Giá vốn">
              {t('costPrice', 'Vốn')}: {formatVND(prod.costPrice)}
            </span>
          )}
        </div>

        <div className="pp-card-actions-bar">
          <div>
            {marginPct !== null && (
              <span className="pp-margin-tag" title="Biên lợi nhuận gộp">
                +{marginPct}% LN
              </span>
            )}
          </div>
          <div className="pp-card-icon-actions">
            <button
              className="pp-card-btn-icon zoom"
              onClick={(e) => {
                e.stopPropagation();
                onZoom(prod);
              }}
              title={t('zoomImage', 'Phóng to ảnh')}
            >
              <Eye style={{ width: 14, height: 14 }} />
            </button>
            <button
              className="pp-card-btn-icon edit"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(prod);
              }}
              title={t('edit', 'Sửa sản phẩm')}
            >
              <Pencil style={{ width: 13, height: 13 }} />
            </button>
            {canDelete && prod.status !== 'inactive' && prod.isActive !== false && (
              <button
                className="pp-card-btn-icon trash"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(prod.id);
                }}
                title={t('delete', 'Xóa sản phẩm')}
              >
                <Trash2 style={{ width: 14, height: 14 }} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProductsPage() {
  const { t, language } = useTranslation();
  const isEn = language === 'en';
  const { user } = useAuthStore();
  const canSeeCost = canViewCostPrice(user?.role);
  const canDelete = canDeleteProduct(user?.role);

  const { products, deleteProduct, updateProduct, toggleProductStatus, fetchProducts, isLoading, error: productsError } = useProductStore();
  const { toast } = useToast();

  useEffect(() => {
    fetchProducts({ force: true });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchProducts({ force: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewModeState] = useState(() => (searchParams.get("new") ? "add" : "list"));
  // Bỏ ?new=1 khỏi URL khi rời form thêm, để tải lại trang không mở lại form.
  const setViewMode = (mode) => {
    setViewModeState(mode);
    if (mode !== "add" && searchParams.has("new")) {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  };
  const { draft: searchDraft, query: searchQuery, setDraft: setSearchDraft, apply: applySearch, clear: clearSearch } = useEnterSearch();
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [statusTab, setStatusTab] = useState("all");
  const [sortBy, setSortBy] = useState("code_asc");
  // Phones start in the compact list (the photo grid made each product ~440px tall); the toggle still switches.
  const [displayLayout, setDisplayLayout] = useState(() =>
    typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches ? "table" : "grid"
  );
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [zoomImageProduct, setZoomImageProduct] = useState(null);

  const [editingProduct, setEditingProduct] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    category: "misc",
    sku: "",
    barcode: "",
    description: "",
    salePrice: 0,
    costPrice: 0,
    alertThreshold: 5,
    isActive: true,
    imageUrl: "",
    hasExpiry: false,
    expiryDate: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [confirmBelowCost, setConfirmBelowCost] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const handleOpenEdit = (prod) => {
    setEditingProduct(prod);
    setEditForm({
      name: prod.name || "",
      category: prod.category || "misc",
      sku: prod.sku || prod.code || "",
      barcode: prod.barcode || "",
      description: prod.description || "",
      salePrice: prod.salePrice || 0,
      costPrice: prod.costPrice || 0,
      alertThreshold: prod.alertThreshold ?? 5,
      isActive: prod.status !== "inactive" && prod.isActive !== false,
      imageUrl: prod.imageUrl || "",
      hasExpiry: Boolean(prod.expiryDate),
      expiryDate: prod.expiryDate || "",
    });
    setConfirmBelowCost(false);
  };

  const handleSaveEdit = async (e) => {
    e?.preventDefault?.();
    if (!editingProduct) return;
    if (!editForm.name.trim()) {
      toast({ type: "warning", title: "Thiếu tên sản phẩm", message: "Vui lòng nhập tên sản phẩm!" });
      return;
    }
    // An emptied price field must not silently save a 0 đ selling price (POS would sell it for free).
    if (canSeeCost && !(Number(editForm.salePrice) > 0)) {
      toast({ type: "warning", title: "Giá bán chưa hợp lệ", message: "Vui lòng nhập giá bán lớn hơn 0." });
      return;
    }
    if (canSeeCost && Number(editForm.salePrice) > MAX_PRODUCT_PRICE) {
      toast({ type: "warning", title: "Giá bán vượt giới hạn", message: "Giá bán tối đa cho phép là 1.000.000.000 đ." });
      return;
    }
    if (canSeeCost && Number(editForm.costPrice) > MAX_PRODUCT_PRICE) {
      toast({
        type: "warning",
        title: "Giá vốn vượt giới hạn",
        message: "Giá vốn tối đa cho phép là 1.000.000.000 đ (kiểm tra lại nếu dán nhầm mã vạch).",
      });
      return;
    }
    if (
      canSeeCost &&
      Number(editForm.costPrice) > 0 &&
      Number(editForm.salePrice) < Number(editForm.costPrice) &&
      !confirmBelowCost
    ) {
      toast({
        type: "warning",
        title: "Giá bán thấp hơn giá vốn",
        message: "Vui lòng tick xác nhận bán dưới giá nhập trước khi lưu.",
      });
      return;
    }
    if (editForm.hasExpiry && !editForm.expiryDate) {
      toast({
        type: "warning",
        title: isEn ? "Missing expiration date" : "Chưa chọn ngày hết hạn",
        message: isEn
          ? "Please select an expiration date or untick 'Has expiry' before saving."
          : "Vui lòng chọn ngày hết hạn hoặc bỏ tích 'Có HSD' trước khi lưu.",
      });
      return;
    }
    if (
      editForm.hasExpiry &&
      editForm.expiryDate &&
      editForm.expiryDate < getTodayVN().dateStr &&
      editForm.expiryDate !== (editingProduct.expiryDate || "")
    ) {
      toast({
        type: "warning",
        title: isEn ? "Invalid expiration date" : "Ngày hết hạn không hợp lệ",
        message: isEn
          ? "Expiration date cannot be earlier than today."
          : "Không được chọn ngày hết hạn trước ngày hôm nay.",
      });
      return;
    }
    setIsSaving(true);
    try {
      let finalImageUrl = editForm.imageUrl.trim();
      if (finalImageUrl.startsWith("data:image/")) {
        setIsUploadingImage(true);
        try {
          finalImageUrl = await uploadBase64ToCloudinary(finalImageUrl);
        } catch (uploadErr) {
          throw new Error(uploadErr?.message || "Không thể tải ảnh lên");
        } finally {
          setIsUploadingImage(false);
        }
      }

      const matchedCategory = CATEGORIES.find((c) => c.value === editForm.category);
      const cleanSku = editForm.sku.trim().toUpperCase();
      if (cleanSku && !/^SP[0-9]+$/.test(cleanSku)) {
        toast({ type: "warning", title: "Mã SP chưa đúng định dạng", message: "Mã sản phẩm phải bắt đầu bằng SP kèm số (VD: SP1, SP2)." });
        setIsSaving(false);
        return;
      }

      // Staff may only edit operational fields: the server rejects price fields from warehouse staff.
      await updateProduct(editingProduct.id, {
        name: editForm.name.trim(),
        categoryCode: editForm.category,
        categoryName: matchedCategory?.label,
        ...(cleanSku ? { sku: cleanSku } : {}),
        barcode: editForm.barcode.trim() || null,
        description: editForm.description.trim(),
        minStockLevel: Math.max(0, Number(editForm.alertThreshold) || 0),
        isActive: Boolean(editForm.isActive),
        expiryDate: editForm.hasExpiry && editForm.expiryDate ? editForm.expiryDate : null,
        ...(canSeeCost
          ? { salePrice: Number(editForm.salePrice), costPrice: Number(editForm.costPrice) || 0 }
          : {}),
        imageUrl: finalImageUrl || "",
      });
      toast({
        type: "success",
        title: "Cập nhật thành công",
        message: `Đã lưu thông tin mới cho "${editForm.name.trim()}"!`,
      });
      setEditingProduct(null);
    } catch (err) {
      toast({
        type: "error",
        title: "Lỗi cập nhật",
        message: err?.response?.data?.error?.message || err?.message || "Không thể lưu sản phẩm",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const filteredProducts = useMemo(() => {
    return products
      .filter((item) => {
        const q = searchQuery.toLowerCase().trim();
        const matchSearch =
          !q ||
          item.name.toLowerCase().includes(q) ||
          (item.sku && item.sku.toLowerCase().includes(q)) ||
          (item.barcode && item.barcode.toLowerCase().includes(q)) ||
          (item.supplier && item.supplier.toLowerCase().includes(q));

        const matchCategory = selectedCategory === "all" || (item.categoryName || "Khác") === selectedCategory;

        const isInactive = item.isActive === false || item.status === "inactive";
        let matchStatus = !isInactive;
        if (statusTab === "active") {
          // Phần đang bán: CHỈ hiển thị sản phẩm đang bán, ngưng bán không hiện
          matchStatus = !isInactive;
        } else if (statusTab === "inactive") {
          // Phần ngưng bán: chỉ hiển thị sản phẩm đã soft-archive / ngưng bán
          matchStatus = isInactive;
        } else if (statusTab === "low_stock") {
          matchStatus = !isInactive && item.stock > 0 && item.stock <= (item.alertThreshold || 5);
        } else if (statusTab === "out_of_stock") {
          matchStatus = !isInactive && item.stock === 0;
        }
        // statusTab === "all": ẩn sản phẩm đã xóa mềm / ngưng bán (đồng bộ với bộ đếm Tất cả & BUG-01)
        return matchSearch && matchCategory && matchStatus;
      })
      .sort((a, b) => {
        // QUY TẮC CỐT LÕI: Sản phẩm ngưng bán LUÔN đứng ở cuối bảng (cả trong Tất cả lẫn khi lọc từng mặt hàng)
        const aInactive = (a.isActive === false || a.status === "inactive") ? 1 : 0;
        const bInactive = (b.isActive === false || b.status === "inactive") ? 1 : 0;
        if (aInactive !== bInactive) {
          return aInactive - bInactive; // 0 (đang bán) đứng trước, 1 (ngưng bán) đứng sau
        }
        if (sortBy === "code_asc" || !sortBy) {
          const numA = parseInt(String(a.code || a.id).replace(/\D/g, ''), 10) || Number(a.id) || 0;
          const numB = parseInt(String(b.code || b.id).replace(/\D/g, ''), 10) || Number(b.id) || 0;
          return numA - numB;
        }
        if (sortBy === "newest") return (Number(b.id) || 0) - (Number(a.id) || 0);
        if (sortBy === "price_asc") return (a.salePrice || 0) - (b.salePrice || 0);
        if (sortBy === "price_desc") return (b.salePrice || 0) - (a.salePrice || 0);
        if (sortBy === "stock_asc") return (a.stock || 0) - (b.stock || 0);
        if (sortBy === "stock_desc") return (b.stock || 0) - (a.stock || 0);
        return 0;
      });
  }, [products, searchQuery, selectedCategory, statusTab, sortBy]);

  const stats = useMemo(() => {
    const activeProducts = products.filter((p) => p.isActive !== false && p.status !== "inactive");
    const total = activeProducts.length;
    const lowStock = activeProducts.filter((p) => p.stock > 0 && p.stock <= (p.alertThreshold || 5)).length;
    const totalInventoryValue = activeProducts.reduce((acc, p) => acc + ((p.costPrice || 0) * (p.stock || 0)), 0);
    const activeCount = activeProducts.length;
    const outOfStock = activeProducts.filter((p) => (p.stock || 0) <= 0).length;

    return {
      total,
      lowStock,
      totalInventoryValue,
      activeCount,
      outOfStock,
    };
  }, [products]);

  // Nhóm hàng thật của cửa hàng, nhiều sản phẩm nhất trước.
  const categoryPills = useMemo(() => {
    const activeProducts = products.filter((p) => p.isActive !== false && p.status !== "inactive");
    const counts = new Map();
    activeProducts.forEach((p) => {
      const name = p.categoryName || "Khác";
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    return [
      { key: "all", label: t('catAll', 'Tất cả'), count: activeProducts.length },
      ...[...counts.entries()]
        .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "vi"))
        .map(([name, count]) => ({ key: name, label: formatCategoryName(name, isEn), count })),
    ];
  }, [products, t, isEn]);

  if (viewMode === "add") {
    return (
      <div style={{ padding: 24, maxWidth: 960, margin: "0 auto" }}>
        <AddProduct onBack={() => setViewMode("list")} />
      </div>
    );
  }

  return (
    <div className="pp-root">
      <style>{PAGE_CSS}</style>

      {/* ─── Hero Header Banner (screenshot 1) ─── */}
      <div className="pp-header page-hero">
        <div className="pp-header-left">
          <h1>{t('heroTitle', 'Danh mục Sản phẩm & Kho hàng')}</h1>
          <p>
            {t('heroSubtitle', 'Quản lý mặt hàng, theo dõi tồn kho, giá vốn và giá bán lẻ chính xác, cảnh báo sắp hết hàng.')}
          </p>
        </div>
        <div className="pp-header-actions">
          <button
            className="pp-btn-refresh"
            onClick={() => {
              fetchProducts({ force: true });
              toast({
                type: "info",
                title: t('refreshSuccessTitle', 'Làm mới thành công'),
                message: t('refreshSuccessMsg', 'Đã cập nhật danh sách kho hàng và số lượng tồn mới nhất!'),
              });
            }}
          >
            <RefreshCw style={{ width: 14, height: 14 }} /> {t('refresh', 'Làm mới')}
          </button>
          {normalizeRole(user?.role) === "store_owner" && (
            <Link to="/import?type=PRODUCTS" className="pp-btn-refresh" style={{ textDecoration: "none" }}>
              <FileUp style={{ width: 14, height: 14 }} /> {isEn ? 'Import from file' : t('importFromFile', 'Nhập từ file')}
            </Link>
          )}
          {normalizeRole(user?.role) === "store_owner" && (
            <button className="pp-btn-add" onClick={() => setViewMode("add")}>
              <Plus style={{ width: 16, height: 16, strokeWidth: 3 }} /> {t('addNewProduct', 'Thêm sản phẩm mới')}
            </button>
          )}
        </div>
      </div>

      {/* ─── 4 KPI Cards (screenshot 1) ─── */}
      <div className="pp-stats-grid">
        {/* Card 1: Tổng mặt hàng */}
        <div className="pp-stat-card">
          <div className="pp-stat-icon-wrap" style={{ background: "#eff6ff", color: "#2563eb" }}>
            <Package style={{ width: 26, height: 26 }} />
          </div>
          <div>
            <div className="pp-stat-label">{t('productsTotal', 'TỔNG MẶT HÀNG')}</div>
            <div className="pp-stat-value">{stats.total} {isEn ? 'items' : t('itemsCount', 'SP')}</div>
          </div>
        </div>

        {/* Card 2: Hết hàng */}
        <div className="pp-stat-card">
          <div className="pp-stat-icon-wrap" style={{ background: "#fef2f2", color: "#c31c2e" }}>
            <RedLightningLogo style={{ width: 28, height: 29, color: "#c31c2e" }} />
          </div>
          <div>
            <div className="pp-stat-label">{isEn ? 'OUT OF STOCK' : t('productsOutOfStock', 'HẾT HÀNG')}</div>
            <div className="pp-stat-value">{stats.outOfStock} {isEn ? 'items' : t('itemsCount', 'SP')}</div>
          </div>
        </div>

        {/* Card 3: Cảnh báo sắp hết */}
        <div className="pp-stat-card">
          <div className="pp-stat-icon-wrap" style={{ background: "#fffbeb", color: "#d97706" }}>
            <AlertTriangle style={{ width: 26, height: 26 }} />
          </div>
          <div>
            <div className="pp-stat-label">{t('productsLowStock', 'CẢNH BÁO SẮP HẾT')}</div>
            <div className="pp-stat-value">{stats.lowStock} {isEn ? 'items' : t('itemsCount', 'SP')}</div>
          </div>
        </div>

        {/* Card 4: Tổng vốn tồn kho (Ẩn đối với Nhân viên WAREHOUSE_STAFF) */}
        {canSeeCost && (
          <div className="pp-stat-card">
            <div className="pp-stat-icon-wrap" style={{ background: "#f0fdf4", color: "#16a34a" }}>
              <DollarSign style={{ width: 26, height: 26 }} />
            </div>
            <div>
              <div className="pp-stat-label">{t('productsTotalInventoryValue', 'TỔNG VỐN TỒN KHO')}</div>
              <div className="pp-stat-value" style={{ fontSize: 19 }}>
                {formatVND(stats.totalInventoryValue)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ─── DANH MỤC NGÀNH HÀNG (Desktop/Tablet >= 768px; mobile dùng dropdown gọn trong toolbar) ─── */}
      <div className="pp-cat-card">
        <div className="pp-cat-card-header">
          <div className="pp-cat-title">
            <Layers style={{ width: 16, height: 16, color: "#2563eb" }} />
            <span>{t('categorySection', 'DANH MỤC NGÀNH HÀNG')}</span>
          </div>
          <div className="pp-cat-count-badge">
            {filteredProducts.length} <span className="hidden sm:inline">{isEn ? 'matching products' : t('matchingProducts', 'sản phẩm phù hợp')}</span><span className="sm:hidden">{isEn ? 'items' : 'SP'}</span>
          </div>
        </div>

        <div className="pp-cat-pills-wrap">
          {categoryPills.map((cp) => (
            <button
              key={cp.key}
              className={`pp-cat-pill-btn ${selectedCategory === cp.key ? "active" : ""}`}
              onClick={() => setSelectedCategory(cp.key)}
            >
              <span>{cp.label}</span>
              <span className="pp-cat-pill-count">{cp.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ─── Filter & Toolbar ─── */}
      <div className="pp-toolbar">
        <div className="pp-status-tabs">
          {[
            { key: "all", label: t('tabAll', 'Tất cả') },
            { key: "active", label: t('tabActive', 'Đang bán') },
            { key: "inactive", label: isEn ? 'Inactive' : t('tabInactive', 'Ngưng bán') },
            { key: "low_stock", label: t('tabLowStock', 'Sắp hết') },
            { key: "out_of_stock", label: t('tabOutOfStock', 'Hết hàng') },
          ].map((tab) => (
            <button
              key={tab.key}
              className={`pp-status-tab-btn ${statusTab === tab.key ? "active" : ""}`}
              onClick={() => setStatusTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="pp-search-box">
          <Search className="pp-search-icon" style={{ width: 15, height: 15 }} />
          <input
            className="pp-search-input"
            type="text"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applySearch(); } }}
            placeholder={t('searchProductInput', 'Tìm tên, mã SP, mã vạch...')}
          />
          {searchDraft && (
            <button className="pp-search-clear" onClick={clearSearch} type="button">
              <X style={{ width: 14, height: 14 }} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 w-full md:contents">
          <select
            className="pp-select-sort md:hidden"
            aria-label={isEn ? 'Filter by category' : 'Lọc theo danh mục'}
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
          >
            {categoryPills.map((cp) => (
              <option key={cp.key} value={cp.key}>
                {cp.label} ({cp.count})
              </option>
            ))}
          </select>

          <select
            className="pp-select-sort"
            aria-label={isEn ? 'Sort products' : 'Sắp xếp sản phẩm'}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="code_asc">{isEn ? 'Product code (1 onwards)' : t('sortCodeAsc', 'Mã sản phẩm (từ 1 trở đi)')}</option>
            <option value="newest">{t('sortNewest', 'Mới nhất')}</option>
            <option value="price_asc">{t('sortPriceAsc', 'Giá thấp → cao')}</option>
            <option value="price_desc">{t('sortPriceDesc', 'Giá cao → thấp')}</option>
            <option value="stock_desc">{t('sortStockDesc', 'Tồn kho nhiều')}</option>
            <option value="stock_asc">{t('sortStockAsc', 'Tồn kho ít')}</option>
          </select>
        </div>

        <div className="pp-view-toggle">
          <button
            className={`pp-view-btn ${displayLayout === "grid" ? "active" : ""}`}
            onClick={() => setDisplayLayout("grid")}
            title="Dạng thẻ"
          >
            <LayoutGrid style={{ width: 16, height: 16 }} />
          </button>
          <button
            className={`pp-view-btn ${displayLayout === "table" ? "active" : ""}`}
            onClick={() => setDisplayLayout("table")}
            title="Dạng danh sách bảng"
          >
            <List style={{ width: 16, height: 16 }} />
          </button>
        </div>
      </div>

      {/* ─── Product Listing ─── */}
      {productsError && products.length > 0 && (
        <div style={{ marginBottom: 12, padding: "10px 14px", borderRadius: 12, border: "1px solid #fecaca", background: "#fef2f2", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, fontSize: 12.5, color: "#b91c1c" }}>
          <span>{productsError}</span>
          <button
            type="button"
            onClick={() => fetchProducts({ force: true })}
            style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid #fecaca", background: "#ffffff", color: "#b91c1c", fontWeight: 700, cursor: "pointer" }}
          >
            {isEn ? 'Retry' : 'Thử lại'}
          </button>
        </div>
      )}

      {isLoading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>
          <RefreshCw className="pp-spin" style={{ width: 28, height: 28, margin: "0 auto 12px" }} />
          <p style={{ fontWeight: 600 }}>{t('syncingInventory', 'Đang đồng bộ dữ liệu kho hàng...')}</p>
        </div>
      ) : productsError && products.length === 0 ? (
        <div className="pp-empty-box">
          <ErrorState
            title={isEn ? 'Unable to load products' : 'Không thể tải danh sách sản phẩm'}
            message={productsError}
            onRetry={() => fetchProducts({ force: true })}
            retryLabel={isEn ? 'Retry' : 'Thử lại'}
          />
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="pp-empty-box">
          <ShoppingBag style={{ width: 44, height: 44, color: "#94a3b8", margin: "0 auto 14px" }} />
          <h3 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 6px" }}>{t('noProductsTitle', 'Không tìm thấy sản phẩm nào')}</h3>
          <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px" }}>
            {t('noProductsSub', 'Hãy thử tìm bằng từ khóa khác hoặc bỏ chọn bộ lọc danh mục.')}
          </p>
          <button
            style={{
              padding: "9px 18px",
              borderRadius: 10,
              background: "#f1f5f9",
              border: "1px solid #cbd5e1",
              fontWeight: 700,
              fontSize: 12.5,
              cursor: "pointer",
            }}
            onClick={() => {
              clearSearch();
              setSelectedCategory("all");
              setStatusTab("all");
            }}
          >
            {t('clearFilter', 'Xóa bộ lọc')}
          </button>
        </div>
      ) : displayLayout === "grid" ? (
        <div className="pp-cards-grid">
          {filteredProducts.map((prod) => (
            <ProductCard
              key={prod.id}
              prod={prod}
              onZoom={setZoomImageProduct}
              onEdit={handleOpenEdit}
              onDelete={setDeleteConfirmId}
              onDetail={setSelectedProduct}
            />
          ))}
        </div>
      ) : (
        <>
          {/* Mobile Card List (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {filteredProducts.map((prod) => {
              const badge = getCategoryBadge(prod.category, isEn);
              const isLow = prod.stock > 0 && prod.stock <= (prod.alertThreshold || 5);
              const isOut = prod.stock === 0;
              const imgSrc = getProductImage(prod);
              const isActiveStatus = prod.status === "active" && prod.isActive !== false;
              return (
                <div
                  key={prod.id}
                  onClick={() => setSelectedProduct(prod)}
                  className="bg-white rounded-xl border border-slate-200/90 p-3 shadow-xs space-y-2.5 active:bg-slate-50"
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={imgSrc}
                      alt={prod.name}
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                      onError={handleProductImageError}
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomImageProduct(prod);
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-slate-900 text-sm leading-snug line-clamp-2">{prod.name}</div>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[11px] font-mono font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {prod.sku || "SP"}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold"
                          style={{ background: badge.bg, color: badge.color }}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-400 text-[11px]">{t('tableSalePrice', 'Giá bán')}</div>
                      <div className="font-extrabold text-slate-900 text-sm">{formatVND(prod.salePrice)}</div>
                      {canSeeCost && (
                        <div className="text-[11px] text-slate-500">
                          {t('tableCostPrice', 'Giá vốn')}: {formatVND(prod.costPrice)}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-slate-400 text-[11px]">{t('tableStock', 'Tồn kho')}</div>
                      <div className={`font-extrabold text-sm ${isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {prod.stock} {prod.unit || t('unitPiece', 'Cái')}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={async () => {
                        try {
                          await toggleProductStatus(prod.id);
                        } catch (err) {
                          toast({
                            type: "error",
                            title: isEn ? "Status update failed" : "Cập nhật trạng thái thất bại",
                            message: err?.response?.data?.error?.message || err?.message || (isEn ? "Could not update status." : "Không thể cập nhật trạng thái sản phẩm."),
                          });
                        }
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                        isActiveStatus
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {isActiveStatus ? (isEn ? 'Selling' : t('statusSelling', 'Đang bán')) : (isEn ? 'Inactive' : 'Ngưng bán')}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        className="pp-tbl-btn zoom"
                        onClick={() => setZoomImageProduct(prod)}
                        title={t('zoomImage', 'Phóng to ảnh')}
                      >
                        <Eye style={{ width: 15, height: 15 }} />
                      </button>
                      <button
                        className="pp-tbl-btn edit"
                        onClick={() => handleOpenEdit(prod)}
                        title={t('edit', 'Sửa')}
                      >
                        <Pencil style={{ width: 15, height: 15 }} />
                      </button>
                      {canDelete && prod.status !== 'inactive' && prod.isActive !== false && (
                        <button
                          className="pp-tbl-btn trash"
                          onClick={() => setDeleteConfirmId(prod.id)}
                          title={t('delete', 'Xóa')}
                        >
                          <Trash2 style={{ width: 15, height: 15 }} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= 768px) */}
          <div className="pp-table-container hidden md:block">
            <div style={{ overflowX: "auto" }}>
              <table className="pp-table">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>{t('tableProduct', 'Sản phẩm')}</th>
                  <th style={{ textAlign: "left" }}>{t('tableCategory', 'Danh mục')}</th>
                  {canSeeCost && <th style={{ textAlign: "right" }}>{t('tableCostPrice', 'Giá vốn')}</th>}
                  <th style={{ textAlign: "right" }}>{t('tableSalePrice', 'Giá bán')}</th>
                  <th style={{ textAlign: "center" }}>{t('tableStock', 'Tồn kho')}</th>
                  <th style={{ textAlign: "center" }}>{t('tableStatus', 'Trạng thái')}</th>
                  <th style={{ textAlign: "right" }}>{t('tableActions', 'Thao tác')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((prod) => {
                  const badge = getCategoryBadge(prod.category, isEn);
                  const isLow = prod.stock > 0 && prod.stock <= (prod.alertThreshold || 5);
                  const isOut = prod.stock === 0;
                  const imgSrc = getProductImage(prod);
                  return (
                    <tr key={prod.id} onClick={() => setSelectedProduct(prod)}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <img
                            src={imgSrc}
                            alt={prod.name}
                            className="pp-tbl-thumb"
                            onClick={(e) => {
                              e.stopPropagation();
                              setZoomImageProduct(prod);
                            }}
                            onError={handleProductImageError}
                          />
                          <div>
                            <div style={{ fontWeight: 800, color: "#0f172a", marginBottom: 3 }}>
                              {prod.name}
                            </div>
                            <span style={{ fontSize: 10.5, color: "#64748b", fontFamily: "monospace", background: "#f1f5f9", padding: "2px 6px", borderRadius: 4 }}>
                              {prod.sku || "SP"}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 8, background: badge.bg, color: badge.color, fontSize: 11.5, fontWeight: 700 }}>
                          {badge.label}
                        </span>
                      </td>
                      {canSeeCost && (
                        <td style={{ textAlign: "right", color: "#64748b", fontWeight: 600 }}>
                          {formatVND(prod.costPrice)}
                        </td>
                      )}
                      <td style={{ textAlign: "right", fontWeight: 800, color: "#0f172a" }}>
                        {formatVND(prod.salePrice)}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <span style={{ fontWeight: 800, color: isOut ? "#dc2626" : isLow ? "#d97706" : "#16a34a" }}>
                          {prod.stock} {prod.unit || t('unitPiece', 'Cái')}
                        </span>
                      </td>
                      <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={async () => {
                            try {
                              await toggleProductStatus(prod.id);
                            } catch (err) {
                              toast({
                                type: "error",
                                title: isEn ? "Status update failed" : "Cập nhật trạng thái thất bại",
                                message: err?.response?.data?.error?.message || err?.message || (isEn ? "Could not update status." : "Không thể cập nhật trạng thái sản phẩm."),
                              });
                            }
                          }}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 20,
                            border: prod.status === "active" ? "1px solid #bbf7d0" : "1px solid #e2e8f0",
                            background: prod.status === "active" ? "#dcfce7" : "#f1f5f9",
                            color: prod.status === "active" ? "#166534" : "#64748b",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {prod.status === "active" && prod.isActive !== false ? (isEn ? 'Selling' : t('statusSelling', 'Đang bán')) : (isEn ? 'Inactive' : 'Ngưng bán')}
                        </button>
                      </td>
                      <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                          <button
                            className="pp-tbl-btn zoom"
                            onClick={() => setZoomImageProduct(prod)}
                            title={t('zoomImage', 'Phóng to ảnh')}
                          >
                            <Eye style={{ width: 15, height: 15 }} />
                          </button>
                          <button
                            className="pp-tbl-btn edit"
                            onClick={() => handleOpenEdit(prod)}
                            title={t('edit', 'Sửa')}
                          >
                            <Pencil style={{ width: 15, height: 15 }} />
                          </button>
                          {canDelete && prod.status !== 'inactive' && prod.isActive !== false && (
                            <button
                              className="pp-tbl-btn trash"
                              onClick={() => setDeleteConfirmId(prod.id)}
                              title={t('delete', 'Xóa')}
                            >
                              <Trash2 style={{ width: 15, height: 15 }} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* ─── Lightbox Zoom Modal (Hình cái mắt để phóng to ảnh để xem) ─── */}
      {zoomImageProduct && (
        <div className="pp-modal-overlay" onClick={() => setZoomImageProduct(null)}>
          <div className="pp-zoom-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pp-zoom-header">
              <div>
                <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                  {zoomImageProduct.name}
                </h4>
                <span style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>
                  Mã SP: {zoomImageProduct.sku || "N/A"}
                </span>
              </div>
              <button className="pp-zoom-close-btn" onClick={() => setZoomImageProduct(null)}>
                <X style={{ width: 18, height: 18 }} />
              </button>
            </div>

            <div className="pp-zoom-img-wrap" style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#f8fafc" }}>
              <img
                src={getProductImage(zoomImageProduct)}
                alt={zoomImageProduct.name}
                className="pp-zoom-img"
                onError={handleProductImageError}
              />
            </div>

            <div className="pp-zoom-footer">
              <div>
                <div style={{ fontSize: 18, fontWeight: 900, color: "#0f172a" }}>
                  {formatVND(zoomImageProduct.salePrice)}
                </div>
                <div style={{ fontSize: 11.5, color: "#64748b", display: "flex", alignItems: "center", gap: 8 }}>
                  <span>Tồn kho: <strong>{zoomImageProduct.stock} {zoomImageProduct.unit || "cái"}</strong></span>
                  {zoomImageProduct.isActive === false || zoomImageProduct.status === "inactive" ? (
                    <span style={{ padding: "2px 8px", borderRadius: 6, background: "#fee2e2", color: "#b91c1c", fontSize: 11, fontWeight: 800 }}>
                      Ngưng bán
                    </span>
                  ) : (
                    <span style={{ padding: "2px 8px", borderRadius: 6, background: "#dcfce7", color: "#166534", fontSize: 11, fontWeight: 800 }}>
                      Đang bán
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  style={{
                    padding: "9px 18px",
                    borderRadius: 10,
                    background: "#2563eb",
                    color: "white",
                    border: "none",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                  onClick={() => setZoomImageProduct(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Product Detail Modal ─── */}
      {selectedProduct && (
        <div className="pp-modal-overlay" onClick={() => setSelectedProduct(null)}>
          <div
            style={{
              background: "white",
              borderRadius: 24,
              maxWidth: 500,
              width: "100%",
              overflow: "hidden",
              boxShadow: "0 25px 60px rgba(0, 0, 0, 0.35)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ position: "relative", height: 210, background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img
                src={getProductImage(selectedProduct)}
                alt={selectedProduct.name}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                onError={handleProductImageError}
              />
              <button
                className="pp-zoom-close-btn"
                style={{ position: "absolute", top: 12, right: 12, background: "rgba(0,0,0,0.6)", color: "white" }}
                onClick={() => setSelectedProduct(null)}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            <div style={{ padding: 22 }}>
              <span style={{ fontSize: 11, fontFamily: "monospace", color: "#2563eb", fontWeight: 700 }}>
                {selectedProduct.sku}
              </span>
              <h3 style={{ fontSize: 18, fontWeight: 900, color: "#0f172a", margin: "4px 0 10px" }}>
                {selectedProduct.name}
              </h3>
              {selectedProduct.description && (
                <p style={{ fontSize: 12.5, color: "#64748b", margin: "0 0 14px", lineHeight: 1.5 }}>
                  {selectedProduct.description}
                </p>
              )}

              <div style={{ display: "grid", gridTemplateColumns: canSeeCost ? "1fr 1fr" : "1fr", gap: 10, marginBottom: 16 }}>
                {canSeeCost && (
                  <div style={{ background: "#f8fafc", padding: "10px 14px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                    <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>GIÁ VỐN NHẬP</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{formatVND(selectedProduct.costPrice)}</div>
                  </div>
                )}
                <div style={{ background: "#f8fafc", padding: "10px 14px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>GIÁ BÁN LẺ</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#2563eb", marginTop: 2 }}>{formatVND(selectedProduct.salePrice)}</div>
                </div>
                <div style={{ background: "#f8fafc", padding: "10px 14px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>TỒN KHO THỰC TẾ</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#059669", marginTop: 2 }}>{selectedProduct.stock} {selectedProduct.unit}</div>
                </div>
                <div style={{ background: "#f8fafc", padding: "10px 14px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>HẠN SỬ DỤNG</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: selectedProduct.expiryDate ? "#be123c" : "#334155", marginTop: 2 }}>
                    {selectedProduct.expiryDate
                      ? selectedProduct.expiryDate.split("-").reverse().join("/")
                      : "Không giới hạn"}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <button
                  style={{
                    flex: 1,
                    padding: "11px",
                    borderRadius: 12,
                    background: "#eff6ff",
                    color: "#2563eb",
                    border: "1px solid #dbeafe",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                  onClick={() => {
                    const p = selectedProduct;
                    setSelectedProduct(null);
                    setZoomImageProduct(p);
                  }}
                >
                  <Eye style={{ width: 15, height: 15 }} /> Phóng to ảnh
                </button>
                <button
                  style={{
                    padding: "11px 22px",
                    borderRadius: 12,
                    background: "#0f172a",
                    color: "white",
                    border: "none",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                  onClick={() => setSelectedProduct(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Delete Confirmation Modal (thùng rác để xóa hàng hóa đó ra khỏi sản phẩm) ─── */}
      {deleteConfirmId && (() => {
        const item = products.find((p) => p.id === deleteConfirmId);
        return (
          <div className="pp-modal-overlay" onClick={() => setDeleteConfirmId(null)}>
            <div className="pp-delete-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="pp-delete-warn-icon">
                <Trash2 style={{ width: 28, height: 28 }} />
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0f172a", margin: "0 0 8px" }}>
                {t('deleteConfirmTitle', 'Xác nhận xóa hàng hóa?')}
              </h3>
              <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 8px", lineHeight: 1.5 }}>
                {t('deleteConfirmDesc', 'Bạn có chắc chắn muốn xóa sản phẩm này ra khỏi kho sản phẩm?')}
              </p>
              <p style={{ fontSize: 12, color: "#e11d48", fontWeight: 600, margin: "0 0 20px" }}>
                {item?.name ? `"${item.name}"` : ""}
              </p>

              <div style={{ display: "flex", gap: 10 }}>
                <button
                  style={{
                    flex: 1,
                    padding: "11px",
                    borderRadius: 12,
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1px solid #cbd5e1",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                  onClick={() => setDeleteConfirmId(null)}
                >
                  {t('cancel', 'Hủy bỏ')}
                </button>
                <button
                  style={{
                    flex: 1,
                    padding: "11px",
                    borderRadius: 12,
                    background: "linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)",
                    color: "white",
                    border: "none",
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
                  }}
                  onClick={async () => {
                    const idToDelete = deleteConfirmId;
                    setDeleteConfirmId(null);
                    try {
                      await deleteProduct(idToDelete);
                      toast({
                        type: "success",
                        title: t('delete', 'Đã xóa hàng hóa'),
                        message: `"${item?.name || ""}"`,
                      });
                    } catch (err) {
                      toast({
                        type: "error",
                        title: isEn ? "Delete failed" : "Xóa hàng hóa thất bại",
                        message: err?.response?.data?.error?.message || err?.message || (isEn ? "Could not delete product." : "Không thể xóa hàng hóa này."),
                      });
                    }
                  }}
                >
                  {t('confirmDelete', 'Xác nhận xóa')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Edit Product Modal (đầy đủ thông tin như form thêm sản phẩm) ─── */}
      {editingProduct && (
        <div className="pp-modal-overlay" onClick={() => setEditingProduct(null)}>
          <div
            style={{
              background: "white",
              borderRadius: 24,
              maxWidth: 640,
              width: "100%",
              maxHeight: "92vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 60px rgba(0, 0, 0, 0.35)",
              animation: "ppScale 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "18px 22px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                borderBottom: "1px solid #f1f5f9",
                background: "#fafafa",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "#fffbeb",
                    color: "#d97706",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Pencil style={{ width: 18, height: 18 }} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#0f172a" }}>
                    {t('editProductTitle', 'Chỉnh sửa sản phẩm')}
                  </h4>
                  <span style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>
                    Mã SP: {editingProduct.sku || "N/A"}
                  </span>
                </div>
              </div>
              <button className="pp-zoom-close-btn" onClick={() => setEditingProduct(null)}>
                <X style={{ width: 18, height: 18 }} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>
              {/* 1. Tên sản phẩm */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                  Tên sản phẩm <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  placeholder="Nhập tên sản phẩm..."
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 12,
                    border: "1.5px solid #cbd5e1",
                    fontSize: 14,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {/* 2. Danh mục & Trạng thái kinh doanh */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Danh mục hàng
                  </label>
                  <select
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: "#0f172a",
                      background: "#fff",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {isEn ? c.labelEn : c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Trạng thái kinh doanh
                  </label>
                  <select
                    value={editForm.isActive ? "active" : "inactive"}
                    onChange={(e) => setEditForm({ ...editForm, isActive: e.target.value === "active" })}
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: editForm.isActive ? "#15803d" : "#64748b",
                      background: editForm.isActive ? "#f0fdf4" : "#f8fafc",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  >
                    <option value="active">{isEn ? "Active (Selling)" : "Đang bán"}</option>
                    <option value="inactive">{isEn ? "Inactive (Paused)" : "Tạm ngưng"}</option>
                  </select>
                </div>
              </div>

              {/* 3. Mã sản phẩm & Mã vạch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Mã sản phẩm (SKU)
                  </label>
                  <input
                    type="text"
                    value={editForm.sku}
                    onChange={(e) => setEditForm({ ...editForm, sku: e.target.value.toUpperCase() })}
                    placeholder="VD: SP1, SP2..."
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13.5,
                      fontWeight: 700,
                      fontFamily: "monospace",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Mã vạch (Barcode)
                  </label>
                  <input
                    type="text"
                    value={editForm.barcode}
                    onChange={(e) => setEditForm({ ...editForm, barcode: e.target.value })}
                    placeholder="Quét hoặc nhập mã vạch..."
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13.5,
                      fontWeight: 600,
                      fontFamily: "monospace",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              </div>

              {/* 2. Giá bán & Giá vốn (Phân quyền: Nhân viên không được sửa giá bán và không được xem giá vốn) */}
              <div style={{ display: "grid", gridTemplateColumns: canSeeCost ? "1fr 1fr" : "1fr", gap: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Giá bán lẻ (VNĐ) <span style={{ color: "#dc2626" }}>*</span> {!canSeeCost && <span style={{ color: "#e11d48", fontSize: 11, fontWeight: 500 }}>(Chỉ Chủ shop mới được sửa giá)</span>}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    disabled={!canSeeCost}
                    value={editForm.salePrice}
                    onChange={(e) => {
                      setEditForm({ ...editForm, salePrice: e.target.value });
                      setConfirmBelowCost(false);
                    }}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: "#2563eb",
                      outline: "none",
                      boxSizing: "border-box",
                      background: !canSeeCost ? "#f1f5f9" : "#fff",
                      cursor: !canSeeCost ? "not-allowed" : "text",
                    }}
                  />
                  <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                    {formatVND(editForm.salePrice)}
                  </div>
                </div>

                {canSeeCost && (
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                      Giá vốn nhập (VNĐ)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={editForm.costPrice}
                      onChange={(e) => {
                        setEditForm({ ...editForm, costPrice: e.target.value });
                        setConfirmBelowCost(false);
                      }}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: 12,
                        border: "1.5px solid #cbd5e1",
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: "#475569",
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                      {formatVND(editForm.costPrice)}
                    </div>
                  </div>
                )}
              </div>

              {canSeeCost && (Number(editForm.salePrice) > 0 || Number(editForm.costPrice) > MAX_PRODUCT_PRICE) && (() => {
                const sp = Number(editForm.salePrice) || 0;
                const cp = Number(editForm.costPrice) || 0;
                if (cp > MAX_PRODUCT_PRICE) {
                  return (
                    <p role="alert" style={{ fontSize: 12, fontWeight: 600, color: "#dc2626", margin: 0 }}>
                      {isEn
                        ? "Cost price exceeds maximum limit of 1,000,000,000 đ — check for accidental barcode paste."
                        : "Giá vốn vượt quá giới hạn tối đa 1.000.000.000 đ — kiểm tra lại nếu dán nhầm mã vạch."}
                    </p>
                  );
                }
                if (sp > MAX_PRODUCT_PRICE) {
                  return (
                    <p role="alert" style={{ fontSize: 12, fontWeight: 600, color: "#dc2626", margin: 0 }}>
                      {isEn
                        ? "Selling price exceeds maximum limit of 1,000,000,000 đ — please double-check."
                        : "Giá bán vượt quá giới hạn tối đa 1.000.000.000 đ — vui lòng kiểm tra lại."}
                    </p>
                  );
                }
                if (!(sp > 0 && cp > 0)) return null;
                const rawMargin = ((sp - cp) / sp) * 100;
                const marginPctEdit = cp > 0 && rawMargin >= 99.95 ? 99.9 : Number(rawMargin.toFixed(1));
                if (sp < cp) {
                  return (
                    <div
                      role="alert"
                      style={{
                        padding: "10px 12px",
                        borderRadius: 12,
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        color: "#b91c1c",
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>
                        Cảnh báo: Giá bán đang thấp hơn giá nhập (lỗ {formatVND(cp - sp)}/sp, biên {marginPctEdit}%)
                      </div>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 600, color: "#991b1b" }}>
                        <input
                          type="checkbox"
                          checked={confirmBelowCost}
                          onChange={(e) => setConfirmBelowCost(e.target.checked)}
                        />
                        <span>Tôi xác nhận lưu giá bán thấp hơn giá nhập (thanh lý / xả lỗ)</span>
                      </label>
                    </div>
                  );
                }
                if (sp > cp * 11) {
                  const multiple = Math.round(sp / cp);
                  return (
                    <p role="alert" style={{ fontSize: 12, fontWeight: 600, color: "#dc2626", margin: 0 }}>
                      {isEn
                        ? `Warning: Selling price (+${marginPctEdit}%) is ~${multiple.toLocaleString("en-US")}x higher than cost — check for extra zeros.`
                        : `Cảnh báo: Giá bán (+${marginPctEdit}%) đang cao gấp ~${multiple.toLocaleString("vi-VN")} lần giá vốn — kiểm tra tránh nhập thừa số 0.`}
                    </p>
                  );
                }
                if (marginPctEdit < 20) {
                  return (
                    <div
                      style={{
                        padding: "9px 12px",
                        borderRadius: 12,
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        color: "#92400e",
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      Lưu ý: Biên lợi nhuận (+{marginPctEdit}%) đang thấp hơn ngưỡng tham chiếu mặc định 20%.
                    </div>
                  );
                }
                return null;
              })()}

              {/* 5. Ngưỡng cảnh báo, Hạn sử dụng & Mô tả sản phẩm */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Ngưỡng cảnh báo hết hàng
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editForm.alertThreshold}
                    onChange={(e) => setEditForm({ ...editForm, alertThreshold: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: "#d97706",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      {isEn ? "Expiration Date" : "Hạn sử dụng"}
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, color: "#475569", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.hasExpiry)}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            hasExpiry: e.target.checked,
                            expiryDate: e.target.checked ? editForm.expiryDate : "",
                          })
                        }
                      />
                      <span>{isEn ? "Has expiry" : "Có HSD"}</span>
                    </label>
                  </div>
                  <VietnameseDayPicker
                    disabled={!editForm.hasExpiry}
                    value={editForm.hasExpiry ? editForm.expiryDate : ""}
                    onChange={(val) => setEditForm({ ...editForm, hasExpiry: Boolean(val) || editForm.hasExpiry, expiryDate: val })}
                    isEn={isEn}
                    mode="expiry"
                    minDate={getTodayVN().dateStr}
                    fullWidth
                    popoverPosition="top"
                    placeholder={isEn ? "Select expiration date..." : "Chọn ngày hết hạn..."}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Mô tả sản phẩm
                  </label>
                  <textarea
                    rows={2}
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    placeholder="Ghi chú quy cách đóng gói, xuất xứ, vị trí kệ hàng..."
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: 12,
                      border: "1.5px solid #cbd5e1",
                      fontSize: 13,
                      outline: "none",
                      resize: "vertical",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              </div>

              {/* 6. Ảnh sản phẩm */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                  Hình ảnh sản phẩm
                </label>
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 14,
                      border: "1.5px solid #e2e8f0",
                      overflow: "hidden",
                      background: "#f8fafc",
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src={resolveProductImage(editForm.imageUrl || editingProduct)}
                      alt="Preview"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      onError={handleProductImageError}
                    />
                  </div>

                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                    <input
                      type="text"
                      value={editForm.imageUrl}
                      onChange={(e) => setEditForm({ ...editForm, imageUrl: e.target.value })}
                      placeholder="Dán link ảnh hoặc đường dẫn (/api/... / https://...)"
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: 10,
                        border: "1.5px solid #cbd5e1",
                        fontSize: 12,
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 12px",
                          borderRadius: 8,
                          background: isUploadingImage ? "#e2e8f0" : "#f1f5f9",
                          border: "1px solid #cbd5e1",
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: "#334155",
                          cursor: isUploadingImage ? "not-allowed" : "pointer",
                          opacity: isUploadingImage ? 0.7 : 1,
                        }}
                      >
                        {isUploadingImage ? (
                          <RefreshCw className="pp-spin" style={{ width: 13, height: 13 }} />
                        ) : (
                          <Upload style={{ width: 13, height: 13 }} />
                        )}
                        {isUploadingImage ? "Đang tải ảnh..." : "Tải ảnh từ máy"}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingImage}
                          style={{ display: "none" }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file || !file.type.startsWith("image/")) return;
                            const reader = new FileReader();
                            reader.onload = (ev) => {
                              setEditForm((prev) => ({ ...prev, imageUrl: ev.target.result }));
                            };
                            reader.readAsDataURL(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {editForm.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setEditForm({ ...editForm, imageUrl: "" })}
                          style={{
                            padding: "6px 10px",
                            borderRadius: 8,
                            background: "transparent",
                            border: "1px solid #fecdd3",
                            color: "#e11d48",
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Xóa ảnh
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  style={{
                    flex: 1,
                    padding: "12px",
                    borderRadius: 12,
                    background: "linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)",
                    color: "white",
                    border: "none",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.3)",
                  }}
                >
                  {t('cancel', 'Hủy bỏ')}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  style={{
                    flex: 1.5,
                    padding: "12px",
                    borderRadius: 12,
                    background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                    color: "white",
                    border: "none",
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(37, 99, 235, 0.35)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <Check style={{ width: 16, height: 16 }} />
                  {isSaving ? t('saving', 'Đang lưu...') : t('saveChanges', 'Lưu thay đổi')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
