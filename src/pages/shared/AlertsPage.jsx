import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ShieldAlert, ShieldCheck, XCircle,
  RefreshCw, Bot, Search, Filter, X, Check, CheckCircle2, Eye, Clock,
  Package, TrendingDown, Zap, Archive, BarChart3,
  AlertCircle, Boxes, Loader2, DollarSign, Download,
} from 'lucide-react';
import { apiExportAlerts, apiExportDecisionReport, triggerCsvBlobDownload } from '../../services/analyticsService';
import { useAlertsStore } from '../../components/store/alertsStore';
import { useToast } from '../../components/common/Toast';
import { useTranslation } from '../../i18n/useTranslation';
import { useAuthStore } from '../../components/store/authStore';
import { canResolveAlerts, canRunDecisionEngine, canUseAiAssistant, canViewCostPrice } from '../../config/permissions.config';
import { useEnterSearch } from '../../hooks/useEnterSearch';
import { formatVND, formatDateTimeVN, formatNumber } from '../../utils/formatters';
import { ErrorState } from '../../components/common/StandardUI';

/* ═══ HELPERS ════════════════════════════════════════════════════ */
const TYPE_META = {
  STOCKOUT:       { labelVi: 'Hết hàng',         labelEn: 'Out of Stock',   icon: XCircle,      bg:'#fef2f2', border:'#fecaca', text:'#dc2626' },
  LOW_STOCK:      { labelVi: 'Tồn thấp',         labelEn: 'Low Stock',      icon: TrendingDown, bg:'#fff7ed', border:'#fed7aa', text:'#ea580c' },
  OVERSTOCK:      { labelVi: 'Thừa hàng',        labelEn: 'Overstock',      icon: Boxes,        bg:'#eff6ff', border:'#bfdbfe', text:'#2563eb' },
  SLOW_MOVING:    { labelVi: 'Bán chậm',         labelEn: 'Slow-Moving',    icon: Archive,      bg:'#eff6ff', border:'#bfdbfe', text:'#2563eb' },
  DEAD_STOCK:     { labelVi: 'Hàng ứ đọng',      labelEn: 'Dead Stock',     icon: Package,      bg:'#f9fafb', border:'#e5e7eb', text:'#4b5563' },
  EXPIRY:         { labelVi: 'Hạn sử dụng',      labelEn: 'Expiry Alert',   icon: Clock,        bg:'#fff1f2', border:'#fecdd3', text:'#e11d48' },
  UNUSUAL_DEMAND: { labelVi: 'Nhu cầu đột biến', labelEn: 'Unusual Demand', icon: Zap,          bg:'#fffbeb', border:'#fde68a', text:'#d97706' },
  PRICE_ANOMALY:   { labelVi: 'Giá bán bất thường', labelEn: 'Price Anomaly', icon: DollarSign, bg:'#fdf2f8', border:'#fbcfe8', text:'#be185d' },
};

const SEV = {
  CRITICAL: { dot:'#ef4444', labelVi:'Nghiêm trọng', labelEn:'Critical', cardBg:'#fef2f2', cardText:'#dc2626', cardBorder:'#fecaca', accentBar:'#ef4444', modalBg:'#fef2f2' },
  WARNING:  { dot:'#f59e0b', labelVi:'Cảnh báo',     labelEn:'Warning',  cardBg:'#fffbeb', cardText:'#d97706', cardBorder:'#fde68a', accentBar:'#f59e0b', modalBg:'#fffbeb' },
  INFO:     { dot:'#3b82f6', labelVi:'Thông tin',    labelEn:'Info',     cardBg:'#eff6ff', cardText:'#2563eb', cardBorder:'#bfdbfe', accentBar:'#3b82f6', modalBg:'#eff6ff' },
};

const REASON_KEY_LABELS = {
  type: { vi: 'Loại biến động', en: 'Fluctuation Type' },
  zScore: { vi: 'Điểm Z-Score', en: 'Z-Score Metric' },
  isAnomaly: { vi: 'Bất thường', en: 'Anomaly Flag' },
  spikeType: { vi: 'Dạng đột biến', en: 'Spike Type' },
  availableStock: { vi: 'Tồn khả dụng', en: 'Available Stock' },
  reorderPoint: { vi: 'Điểm đặt hàng', en: 'Reorder Point' },
  stockoutScore: { vi: 'Điểm hết hàng', en: 'Stockout Score' },
  daysSinceLastSale: { vi: 'Số ngày chưa bán', en: 'Days Since Last Sale' },
  overstockScore: { vi: 'Điểm thừa hàng', en: 'Overstock Score' },
  confidenceScore: { vi: 'Độ tin cậy dữ liệu', en: 'Data Confidence' },
  confidenceLevel: { vi: 'Mức độ tin cậy', en: 'Confidence Level' },
  historyDays: { vi: 'Số ngày dữ liệu', en: 'History Days' },
  dataStatus: { vi: 'Chất lượng dữ liệu', en: 'Data Quality' },
  safetyStock: { vi: 'Tồn an toàn', en: 'Safety Stock' },
  slowMovingDays: { vi: 'Ngưỡng bán chậm (ngày)', en: 'Slow-Moving Threshold (days)' },
  deadStockDays: { vi: 'Ngưỡng hàng ứ đọng (ngày)', en: 'Dead-Stock Threshold (days)' },
  lowRiskThreshold: { vi: 'Ngưỡng rủi ro thấp', en: 'Low-Risk Threshold' },
  highRiskThreshold: { vi: 'Ngưỡng rủi ro cao', en: 'High-Risk Threshold' },
  criticalRiskThreshold: { vi: 'Ngưỡng rủi ro nghiêm trọng', en: 'Critical-Risk Threshold' },
  slowMovingRiskScore: { vi: 'Điểm rủi ro bán chậm', en: 'Slow-Moving Risk Score' },
  engineVersion: { vi: 'Phiên bản phân tích', en: 'Engine Version' },
  calculatedAt: { vi: 'Phân tích gần nhất', en: 'Last Analysis' },
  costPrice: { vi: 'Giá nhập', en: 'Cost Price' },
  sellingPrice: { vi: 'Giá bán', en: 'Selling Price' },
  markupPct: { vi: 'Tỷ lệ markup', en: 'Markup Percentage' },
  thresholdPrice: { vi: 'Ngưỡng rà soát', en: 'Review Threshold Price' },
  maxCostMarkupPct: { vi: 'Markup tối đa cấu hình', en: 'Configured Maximum Markup' },
  deadStockSeverity: { vi: 'Mức độ ứ đọng', en: 'Dead Stock Severity' },
  isSlowMoving: { vi: 'Bán chậm', en: 'Slow-Moving Flag' },
  salesCount: { vi: 'Lượt bán', en: 'Sales Count' },
  revenue: { vi: 'Doanh thu', en: 'Revenue' },
  // Chi tiết thừa hàng (reasonJson.overstock)
  drivers: { vi: 'Nguyên nhân thừa hàng', en: 'Overstock Drivers' },
  daysOfCover: { vi: 'Số ngày tồn đủ bán', en: 'Days of Cover' },
  targetCoverageDays: { vi: 'Mục tiêu tồn đủ bán (ngày)', en: 'Target Cover (days)' },
  coverageMultiple: { vi: 'Gấp mấy lần mục tiêu', en: 'Cover vs Target (x)' },
  maxStockLevel: { vi: 'Tồn tối đa', en: 'Max Stock Level' },
  unitsAboveMax: { vi: 'Vượt tồn tối đa', en: 'Units Above Max' },
  unitsBeyondTargetCover: { vi: 'Dư so với mục tiêu', en: 'Units Beyond Target' },
  trendRatio: { vi: 'Tỷ lệ xu hướng (7/30 ngày)', en: 'Trend Ratio (7d/30d)' },
  reviewOnly: { vi: 'Chỉ xem xét', en: 'Review Only' },
  expiryDate: { vi: 'Ngày hết hạn', en: 'Expiration Date' },
  daysToExpiry: { vi: 'Thời hạn còn lại', en: 'Remaining Shelf Life' },
};

// Trường nội bộ của quy trình xử lý (ai tiếp nhận/đóng, lúc nào): đã hiện ở dòng thời gian, không phải chỉ số.
const HIDDEN_REASON_KEYS = new Set(['lifecycle', 'auto', 'engineVersion', 'alertSubType', 'expiryStage']);

function getEffectiveAlertType(alert) {
  return alert?.reasonJson?.alertSubType === 'EXPIRY' ? 'EXPIRY' : alert?.type;
}

/** Gom chỉ số từ reasonJson: mở các object lồng (vd. `overstock`) thành từng ô, bỏ trường nội bộ và giá trị trống. */
function reasonMetrics(reason) {
  const out = new Map();
  const add = (k, v) => {
    if (v == null || HIDDEN_REASON_KEYS.has(k) || out.has(k)) return;
    if (Array.isArray(v)) {
      if (v.length) out.set(k, v);
    } else if (typeof v === 'object') {
      Object.entries(v).forEach(([ck, cv]) => add(ck, cv));
    } else {
      out.set(k, v);
    }
  };
  const entries = Object.entries(reason || {});
  // Chỉ số chính (giá trị đơn) trước, chi tiết mở từ object lồng sau.
  entries.filter(([, v]) => v === null || typeof v !== 'object' || Array.isArray(v)).forEach(([k, v]) => add(k, v));
  entries.filter(([, v]) => v !== null && typeof v === 'object' && !Array.isArray(v)).forEach(([k, v]) => add(k, v));
  return [...out.entries()];
}

const REASON_VAL_LABELS = {
  HIGH_SPIKE: { vi: 'Tăng đột biến', en: 'High Spike' },
  DEMAND_DROP: { vi: 'Giảm đột ngột', en: 'Demand Drop' },
  LOW_SPIKE: { vi: 'Giảm đột ngột', en: 'Sharp Decline' },
  CRITICAL_SPIKE: { vi: 'Đột biến nghiêm trọng', en: 'Critical Spike' },
  NEW_DEMAND_SPIKE: { vi: 'Bán mới trở lại', en: 'Renewed Demand' },
  NEW_SALE_AFTER_INACTIVITY: { vi: 'Bán mới sau thời gian ngừng', en: 'Sale After Inactivity' },
  CRITICAL: { vi: 'Nghiêm trọng', en: 'Critical' },
  ABOVE_MAX_LEVEL: { vi: 'Vượt tồn tối đa', en: 'Above max level' },
  EXCESS_COVERAGE: { vi: 'Tồn đủ bán quá lâu', en: 'Excess coverage' },
  FALLING_DEMAND: { vi: 'Nhu cầu đang giảm', en: 'Falling demand' },
  WARNING: { vi: 'Cảnh báo', en: 'Warning' },
  INFO: { vi: 'Thông tin', en: 'Info' },
};

function cleanAlertText(str, isEn) {
  if (!str) return '';
  let res = String(str)
    .replace(/\bSKU\s+SP/gi, 'SP')
    .replace(/\bSKU\s+/gi, 'SP ');

  if (isEn) {
    res = res
      // Prefixes
      .replace(/^(?:Cảnh báo hết hàng|Hết hàng):\s*/i, 'Out of Stock: ')
      .replace(/^(?:Cảnh báo thừa hàng|Thừa hàng):\s*/i, 'Overstock Alert: ')
      .replace(/^(?:Cảnh báo tồn kho thấp|Tồn kho thấp|Tồn thấp):\s*/i, 'Low Stock Alert: ')
      .replace(/^(?:Cảnh báo hàng bán chậm|Hàng bán chậm|Cảnh báo bán chậm|Bán chậm):\s*/i, 'Slow-Moving Alert: ')
      .replace(/^(?:Hàng tồn kho ứ đọng|Cảnh báo hàng tồn kho ứ đọng|Cảnh báo hàng ứ đọng|Hàng ứ đọng|Hàng tồn ứ đọng):\s*/i, 'Dead Stock Alert: ')
      .replace(/^(?:Cảnh báo biến động nhu cầu|Biến động nhu cầu|Cảnh báo nhu cầu bất thường|Nhu cầu bất thường):\s*/i, 'Unusual Demand: ')
      .replace(/^Giá bán bất thường:\s*/i, 'Abnormal Price: ')

      // Price anomaly descriptions
      .replace(/^Giá bán\s+([^\s]+)\s+\(([^)]+)\)\s+cao hơn đáng kể so với giá nhập\s+\(([^)]+)\)\s+—\s+markup\s+([^%]+%),\s+vượt ngưỡng\s+([^.]+)\.?\s*Vui lòng kiểm tra lại\.?/i, 'Selling price of $1 ($2) is significantly higher than cost ($3) — markup $4, exceeding review threshold $5. Please double-check.')

      // Out of stock descriptions
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+(?:hiện\s+)?có sẵn\s+(\d+)\s*(?:sản phẩm|đơn vị)?\s*trong kho[.\s]*Cần nhập hàng khẩn cấp\.?/i, 'Product $1 currently has $2 available units in stock. Urgent replenishment required.')
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+đã hết hàng hoàn toàn trong kho\.?/i, 'Product $1 is completely out of stock in warehouse.')

      // Unusual demand descriptions
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+có biến động nhu cầu đột biến\s*\((?:Độ lệch chuẩn Z|Z-Score):\s*([^)]+)\)\.?/i, 'Product $1 has unusual demand fluctuation (Z-Score std dev: $2).')
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+bất ngờ phát sinh lượt bán mới sau thời gian dài không có nhu cầu\.?/i, 'Product $1 unexpectedly had new sales after a long period of inactivity.')

      // Low stock descriptions
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+chỉ còn\s+(\d+)\s+đơn vị khả dụng,\s*dưới điểm đặt hàng\s+(\d+)\.?/i, 'Product $1 has only $2 available units left, below the reorder point of $3.')

      // Overstock descriptions (compound describeOverstock)
      .replace(/^(?:Sản phẩm\s+)?([^:]+):\s*(.+)$/i, (match, sku, body) => {
        if (!/tồn khả dụng|đủ bán khoảng|sức bán/i.test(body)) return match;
        let translated = body
          .replace(/tồn khả dụng\s+(\d+)\s+vượt mức tối đa\s+(\d+)(?:\s*\(dư\s+(\d+)\))?/gi, 'available stock $1 exceeds maximum of $2 (surplus $3)')
          .replace(/đủ bán khoảng\s+([\d.]+)\s+ngày,\s*gấp\s+([\d.]+)\s+lần mục tiêu\s+([\d.]+)\s+ngày(?:\s*\(dư khoảng\s+([\d.]+)\s+đơn vị\))?/gi, 'coverage for ~$1 days, $2x vs target of $3 days (~$4 surplus units)')
          .replace(/sức bán 7 ngày gần đây chỉ bằng\s+([\d.]+)%\s+trung bình 30 ngày/gi, 'recent 7-day sales velocity is only $1% of 30-day average');
        return 'Product ' + sku + ': ' + translated;
      })
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+có mức tồn kho vượt ngưỡng an toàn so với tốc độ tiêu thụ hiện tại\.?/i, 'Product $1 stock level exceeds safe threshold relative to current sales velocity.')

      // Slow moving descriptions
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+không ghi nhận doanh số bán trong\s+(\d+|nhiều)\s+ngày\.?/i, (m, sku, days) => {
        return days === 'nhiều'
          ? 'Product ' + sku + ' has recorded no sales in recent days.'
          : 'Product ' + sku + ' has recorded no sales in the past ' + days + ' days.';
      })

      // Dead stock descriptions
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+không có giao dịch bán hàng trong\s+(\d+)\s+ngày qua[.\s]*Cần xem xét giảm giá xả hàng\.?/i, 'Product $1 has had no sales transactions in the past $2 days. Consider discount clearance.')
      .replace(/^(?:Sản phẩm\s+)?(\S+)\s+hoàn toàn không có giao dịch trong\s+(\d+)\s+ngày\.?/i, 'Product $1 has had zero transactions for $2 days.')

      // Expiry descriptions
      .replace(/^Sắp hết hạn\s*\((\d+)\s*ngày\):\s*/i, 'Expiring Soon ($1 days): ')
      .replace(/^Cận hạn khẩn cấp\s*\((\d+)\s*ngày\):\s*/i, 'Critical Expiry ($1 days): ')
      .replace(/^Hết hạn sử dụng hôm nay:\s*/i, 'Expires Today: ')
      .replace(/^Đã quá hạn sử dụng:\s*/i, 'Expired Product: ')
      .replace(/^Sản phẩm\s+(\S+)\s+còn\s+(\d+)\s+ngày nữa đến hạn sử dụng\s*\(([^)]+)\),\s*tồn khả dụng\s+(\d+)\s+đơn vị\.\s*Cần theo dõi và ưu tiên đẩy bán\.?/i, 'Product $1 has $2 days left until expiration ($3), with $4 available units. Prioritize selling soon.')
      .replace(/^Sản phẩm\s+(\S+)\s+chỉ còn\s+(\d+)\s+ngày nữa là hết hạn sử dụng\s*\(([^)]+)\),\s*tồn khả dụng\s+(\d+)\s+đơn vị\.\s*Cần xả hàng hoặc xử lý ngay\.?/i, 'Product $1 has only $2 days left until expiration ($3), with $4 available units. Urgent clearance or action required.')
      .replace(/^Sản phẩm\s+(\S+)\s+hết hạn sử dụng ngay hôm nay\s*\(([^)]+)\),\s*còn tồn\s+(\d+)\s+đơn vị trong kho\.\s*Cần kiểm tra và xử lý khẩn cấp\.?/i, 'Product $1 expires today ($2), with $3 units remaining in stock. Urgent inspection and disposal required.')
      .replace(/^Sản phẩm\s+(\S+)\s+\(HSD:\s*([^)]+)\)\s+đã quá hạn\s+(\d+)\s+ngày,\s*còn tồn\s+(\d+)\s+đơn vị trong kho\.\s*Cần thu hồi và xuất hủy ngay\.?/i, 'Product $1 (Exp: $2) is $3 days past expiration, with $4 units in stock. Recall and dispose immediately.')

      // Standalone Z-Score replace
      .replace(/\(Độ lệch chuẩn Z:\s*([^)]+)\)/gi, '(Z-Score std dev: $1)')
      .replace(/\(Z-Score:\s*([^)]+)\)/gi, '(Z-Score std dev: $1)');
  } else {
    res = res.replace(/\(Z-Score:\s*([^)]+)\)/gi, '(Độ lệch chuẩn Z: $1)');
  }
  return res;
}

function formatMetricKey(k, isEn) {
  const item = REASON_KEY_LABELS[k];
  if (item) return isEn ? item.en : item.vi;
  return k.replace(/([A-Z])/g, ' $1').trim();
}

function formatMetricVal(v, isEn, key) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? (isEn ? '✓ Yes' : '✓ Có') : (isEn ? '✗ No' : '✗ Không');
  if (typeof v === 'string' && REASON_VAL_LABELS[v]) return isEn ? REASON_VAL_LABELS[v].en : REASON_VAL_LABELS[v].vi;
  if (v === 'OK') return isEn ? 'Sufficient data' : 'Đủ dữ liệu';
  if (v === 'INSUFFICIENT_DATA') return isEn ? 'Insufficient data' : 'Chưa đủ dữ liệu';
  if (v === 'LOW') return isEn ? 'Low' : 'Thấp';
  if (v === 'MEDIUM') return isEn ? 'Medium' : 'Trung bình';
  if (v === 'HIGH') return isEn ? 'High' : 'Cao';
  if (key === 'confidenceScore') return `${Number(v).toFixed(0)}%`;
  if (key === 'calculatedAt') return fmtDate(v, isEn);
  if (key === 'expiryDate' && typeof v === 'string') {
    const parts = v.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : v;
  }
  if (key === 'daysToExpiry' && typeof v === 'number') {
    if (v < 0) return isEn ? `Expired ${Math.abs(v)} day(s) ago` : `Đã quá hạn ${Math.abs(v)} ngày`;
    if (v === 0) return isEn ? 'Expires today' : 'Hết hạn hôm nay';
    return isEn ? `${v} day(s) left` : `Còn ${v} ngày`;
  }
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return '—';
    return Number.isInteger(v) ? formatNumber(v) : Number(v.toFixed(2));
  }
  if (Array.isArray(v)) return v.length ? v.map((x) => formatMetricVal(x, isEn)).join(', ') : '—';
  if (typeof v === 'object') return '—';
  return String(v);
}

function riskBand(score, reason, isEn) {
  const s = Number(score || 0);
  const low = Number(reason?.lowRiskThreshold ?? 25);
  const high = Number(reason?.highRiskThreshold ?? 50);
  const critical = Number(reason?.criticalRiskThreshold ?? 75);
  if (s >= critical) return isEn ? 'Very High' : 'Rất cao';
  if (s >= high) return isEn ? 'High' : 'Cao';
  if (s >= low) return isEn ? 'Medium' : 'Trung bình';
  return isEn ? 'Low' : 'Thấp';
}

function getMeta(type, isEn) {
  const m = TYPE_META[type];
  if (!m) return { label: type, icon: AlertCircle, bg:'#f9fafb', border:'#e5e7eb', text:'#4b5563' };
  return { ...m, label: isEn ? m.labelEn : m.labelVi };
}

function getSev(sev, isEn) {
  const s = SEV[(sev||'').toUpperCase()] || SEV.INFO;
  return { ...s, label: isEn ? s.labelEn : s.labelVi };
}

function riskColor(s) {
  s = Number(s || 0);
  return s >= 80 ? '#ef4444' : s >= 60 ? '#f59e0b' : s >= 40 ? '#3b82f6' : '#22c55e';
}

function fmtDate(iso, isEn) {
  return formatDateTimeVN(iso, { isEn });
}

/* ═══ RISK RING ══════════════════════════════════════════════════ */
function RiskRing({ score, size = 56 }) {
  const s = Number(score || 0);
  const fill = (s / 100) * 87.96;
  const color = riskColor(s);
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg viewBox="0 0 36 36" style={{ width: size, height: size, transform: 'rotate(-90deg)' }}>
        <circle cx="18" cy="18" r="14" fill="none" stroke="#e2e8f0" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r="14"
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeDasharray={fill + ' ' + (87.96 - fill)}
          strokeLinecap="round"
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: size > 60 ? 17 : 11, fontWeight: 900, color, lineHeight: 1 }}>{Math.round(s)}</span>
        {size > 60 && <span style={{ fontSize: 9, color: '#94a3b8' }}>/100</span>}
      </div>
    </div>
  );
}

/* ═══ KPI CARD ════════════════════════════════════════════════════ */
function KpiCard({ icon: Icon, label, value, sub, bg, text, border, pulse }) {
  return (
    <div
      style={{
        borderRadius: 16,
        border: '1px solid ' + border,
        padding: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        background: '#ffffff',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        transition: 'box-shadow .2s',
      }}
      className="kpi-compact hover:shadow-md"
    >
      <div className="kpi-icon" style={{ position: 'relative', flexShrink: 0 }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon style={{ width: 24, height: 24, color: text }} />
        </div>
        {pulse && (
          <>
            <span style={{ position: 'absolute', top: -4, right: -4, width: 12, height: 12, borderRadius: '50%', background: text, opacity: 0.6 }} className="animate-ping" />
            <span style={{ position: 'absolute', top: -4, right: -4, width: 12, height: 12, borderRadius: '50%', background: text }} />
          </>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 11, fontWeight: 500, color: '#64748b', margin: 0 }}>{label}</p>
        <p style={{ fontSize: 28, fontWeight: 900, color: text, margin: 0, lineHeight: 1 }}>{value}</p>
      </div>
      {sub && <span className="kpi-extra" style={{ fontSize: 11, fontWeight: 600, padding: '4px 8px', borderRadius: 8, background: bg, color: text, flexShrink: 0 }}>{sub}</span>}
    </div>
  );
}

/* ═══ ALERT CARD ═════════════════════════════════════════════════ */
function AlertCard({ alert, onView, isEn }) {
  const effectiveType = getEffectiveAlertType(alert);
  const meta = getMeta(effectiveType, isEn);
  const sevCfg = getSev(alert.severity, isEn);
  const Icon = meta.icon;
  const rs = Number(alert.riskScore || 0);
  const status = (alert.status || '').toUpperCase();

  const productName = alert.stockItem?.name?.trim();
  const skuCode = alert.stockItem?.sku?.trim();
  const rawTitle = cleanAlertText(alert.title, isEn);
  const displayTitle = productName
    ? `${productName}`
    : (rawTitle || `${meta.label}${skuCode ? ` — ${skuCode}` : ''}`);
  const displayMsg = cleanAlertText(alert.message, isEn);

  const sevColor = sevCfg.accentBar || sevCfg.cardText || '#2563eb';
  const barColor = sevColor;
  const barWidth = rs > 0 ? Math.min(100, Math.max(8, rs)) : 35;

  return (
    <div
      onClick={() => onView(alert)}
      style={{
        borderLeftColor: meta.text,
      }}
      className="bg-white rounded-2xl border border-slate-200/90 border-l-4 px-4 py-3.5 sm:px-5 sm:py-4 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all cursor-pointer group"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_220px_auto] lg:items-center gap-3.5 lg:gap-5">
        {/* Left: Icon + Badges + Product Title + Message */}
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            style={{ background: meta.bg, border: `1px solid ${meta.border}` }}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
          >
            <Icon style={{ width: 19, height: 19, color: meta.text }} />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                style={{ background: meta.bg, border: `1px solid ${meta.border}`, color: meta.text }}
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full leading-tight"
              >
                {meta.label}
              </span>
              {skuCode && (
                <span className="text-[11px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200/70 px-2 py-0.5 rounded-md leading-tight">
                  {skuCode}
                </span>
              )}
              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 ml-0.5">
                <Clock className="w-3 h-3" />
                {fmtDate(alert.openedAt, isEn)}
              </span>
            </div>

            <h4 className="text-[15px] font-bold text-slate-900 line-clamp-1 group-hover:text-blue-600 transition-colors">
              {displayTitle}
            </h4>

            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
              {displayMsg}
            </p>
          </div>
        </div>

        {/* Middle: Clean Risk Meter Box (replaces sparse floating ring & broken 0-ring) */}
        <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 font-medium">{isEn ? 'Risk level' : 'Mức độ rủi ro'}</span>
            {rs > 0 ? (
              <span style={{ color: sevColor }} className="font-bold tabular-nums">
                {rs}/100
              </span>
            ) : (
              <span style={{ color: sevColor }} className="font-semibold text-[11px]">
                {sevCfg.label}
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
            <div
              style={{ width: `${barWidth}%`, backgroundColor: barColor }}
              className="h-full rounded-full transition-all duration-500"
            />
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center justify-end gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => onView(alert)}
            className="h-9 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{isEn ? 'Details' : 'Chi tiết'}</span>
          </button>
          {status === 'RESOLVED' && (
            <span className="h-9 px-3 text-xs font-semibold rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>{isEn ? 'Resolved' : 'Đã xử lý'}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ═══ DETAIL MODAL ═══════════════════════════════════════════════ */
function AlertDetailModal({ alert, onClose, onAcknowledge, onResolve, onAskAI, isEn }) {
  if (!alert) return null;
  const effectiveType = getEffectiveAlertType(alert);
  const meta = getMeta(effectiveType, isEn);
  const sevCfg = getSev(alert.severity, isEn);
  const Icon = meta.icon;
  const rs = Number(alert.riskScore || 0);
  const conf = Number(alert.confidence || 0);
  const status = (alert.status || '').toUpperCase();

  const displayTitle = cleanAlertText(alert.title, isEn) || (meta.label + ' — ' + (alert.stockItem?.name || (isEn ? 'SKU: ' : 'Mã SP: ') + alert.stockItem?.sku));
  const displayMsg = cleanAlertText(alert.message, isEn);

  let reason = {};
  try { reason = typeof alert.reasonJson === 'string' ? JSON.parse(alert.reasonJson) : (alert.reasonJson || {}); } catch {}
  const entries = reasonMetrics(reason);

  return (
    <div
      data-modal-backdrop="true"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] rounded-[20px] shadow-2xl border border-slate-200 bg-white flex flex-col max-h-[90vh] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* header */}
        <div
          className="px-5 py-[18px] flex items-start justify-between gap-3 border-b border-slate-200"
          style={{ background: sevCfg.cardBg }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: meta.bg }}
            >
              <Icon className="w-6 h-6" style={{ color: meta.text }} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span
                  className="text-[11px] font-bold px-2 py-0.5 rounded-full inline-flex items-center"
                  style={{ background: sevCfg.cardBg, color: sevCfg.cardText }}
                >
                  {sevCfg.label}
                </span>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full border"
                  style={{ background: meta.bg, borderColor: meta.border, color: meta.text }}
                >
                  {meta.label}
                </span>
              </div>
              <h3 className="text-[15px] font-extrabold text-slate-900 m-0 leading-snug break-words">
                {displayTitle}
              </h3>
              <p className="text-[11px] text-slate-500 mt-[3px] m-0">
                {isEn ? 'Decision Engine · Confidence: ' : 'Hệ thống phân tích · Độ tin cậy: '}
                <span className="whitespace-nowrap">
                  {Math.round(conf)}%
                  {reason.confidenceLevel ? ` (${formatMetricVal(reason.confidenceLevel, isEn)})` : ''}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close alert details' : 'Đóng chi tiết cảnh báo'}
            className="min-w-11 min-h-11 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* body */}
        <div className="flex-1 overflow-y-auto p-5 bg-white space-y-5">
          {/* product info */}
          <div className="rounded-xl border border-slate-200 p-4 bg-slate-50">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: isEn ? 'Product Name' : 'Tên sản phẩm', val: alert.stockItem?.name || '—', fullMobile: true },
                { label: isEn ? 'SKU' : 'Mã SP', val: alert.stockItem?.sku || '—', mono: true },
                { label: isEn ? 'Cost Price' : 'Giá nhập', val: alert.stockItem?.costPrice != null ? formatVND(alert.stockItem.costPrice) : '—' },
                { label: isEn ? 'Selling Price' : 'Giá bán', val: alert.stockItem?.sellingPrice != null ? formatVND(alert.stockItem.sellingPrice) : '—' },
              ].map(item => (
                <div key={item.label} className={item.fullMobile ? 'col-span-2 sm:col-span-1 min-w-0' : 'min-w-0'}>
                  <span className="block text-[11px] text-slate-500 font-medium mb-0.5">{item.label}</span>
                  <span className={`text-[13px] font-extrabold text-slate-900 break-words ${item.mono ? 'font-mono' : ''}`}>
                    {item.val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* risk gauge */}
          <div className="flex items-center gap-5">
            <RiskRing score={rs} size={80} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-slate-900">{isEn ? 'Risk Severity Level' : 'Mức độ rủi ro'}</span>
                <span className="text-xs font-bold ml-auto" style={{ color: riskColor(rs) }}>
                  {riskBand(rs, reason, isEn)}
                </span>
              </div>
              <div className="h-2.5 bg-slate-200 rounded-lg overflow-hidden">
                <div
                  className="h-full rounded-lg transition-all duration-700"
                  style={{ width: `${rs}%`, background: `linear-gradient(90deg,${riskColor(rs)}88,${riskColor(rs)})` }}
                />
              </div>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">{displayMsg}</p>
            </div>
          </div>

          {/* reason data */}
          {entries.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500 flex items-center gap-1.5 mb-2.5">
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" /> {isEn ? 'Analytical Metrics' : 'Chỉ số phân tích'}
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {entries.map(([k, v]) => (
                  <div key={k} className="rounded-[10px] border border-slate-200 px-3 py-2.5 bg-white shadow-2xs">
                    <span className="block text-[10px] text-slate-500 font-medium mb-0.5">
                      {formatMetricKey(k, isEn)}
                    </span>
                    <span className="text-[13px] font-bold text-slate-900 break-words">{formatMetricVal(v, isEn, k)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* timeline */}
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-[0.07em] text-slate-500 flex items-center gap-1.5 mb-2.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" /> {isEn ? 'Activity Timeline' : 'Lịch sử thời gian'}
            </h4>
            <div className="flex flex-col gap-2">
              {[
                { color: '#ef4444', label: isEn ? 'Detected at:' : 'Phát hiện lúc:', val: alert.openedAt },
                { color: '#f59e0b', label: isEn ? 'Acknowledged at:' : 'Tiếp nhận lúc:', val: alert.acknowledgedAt },
                { color: '#22c55e', label: isEn ? 'Resolved at:' : 'Xử lý lúc:', val: alert.resolvedAt },
              ].filter(r => r.val).map(row => (
                <div key={row.label} className="flex items-center gap-2.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: row.color }} />
                  <span className="text-slate-500 w-[120px] shrink-0">{row.label}</span>
                  <span className="font-bold text-slate-900">{fmtDate(row.val, isEn)}</span>
                </div>
              ))}
            </div>
            {status === 'RESOLVED' && (
              <div className="mt-3 px-3 py-2.5 rounded-xl bg-green-50 border border-green-200">
                <div className="text-[11px] font-bold text-green-700 uppercase tracking-[0.04em] mb-1">
                  {isEn ? 'Resolution Summary' : 'Cách đã xử lý'}
                </div>
                <div className="text-xs text-green-800 font-semibold">
                  {reason?.lifecycle?.resolvedBy === 'ENGINE'
                    ? (isEn
                        ? 'Automatically closed by the system after stock returned to a safe level.'
                        : 'Hệ thống tự động đóng sau khi tồn kho quay về ngưỡng an toàn.')
                    : (isEn
                        ? 'Manually confirmed as resolved by the store owner.'
                        : 'Chủ cửa hàng đã xác nhận xử lý thủ công.')}
                </div>
                {(reason?.lifecycle?.acknowledgementNote || reason?.lifecycle?.ackNote) && (
                  <div className="text-[11px] text-green-700 mt-1">
                    {isEn ? 'Note: ' : 'Ghi chú: '}{reason.lifecycle.acknowledgementNote || reason.lifecycle.ackNote}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {status === 'RESOLVED' ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-green-700">
              <CheckCircle2 className="w-[15px] h-[15px] shrink-0" aria-hidden="true" /> {isEn ? 'This alert has been resolved' : 'Cảnh báo này đã được xử lý'}
            </span>
          ) : onAskAI ? (
            <button
              type="button"
              onClick={() => onAskAI(alert)}
              className="min-h-11 px-4 py-2.5 w-full sm:w-auto justify-center inline-flex items-center gap-2 text-xs font-bold rounded-xl bg-violet-50 text-violet-600 border border-violet-200 hover:bg-violet-100 transition-colors cursor-pointer"
            >
              <Bot className="w-4 h-4 shrink-0" aria-hidden="true" /> {isEn ? 'Ask Pilot AI about this alert' : 'Hỏi Pilot AI về cảnh báo này'}
            </button>
          ) : (
            <p className="text-xs text-slate-500 m-0">
              {isEn ? 'Acknowledge to notify the store owner, who closes the alert.' : 'Bấm "Tiếp nhận" để báo chủ cửa hàng; chủ cửa hàng sẽ đóng cảnh báo.'}
            </p>
          )}
          <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {status === 'RESOLVED' ? (
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 px-4 py-2.5 w-full sm:w-auto justify-center inline-flex items-center gap-1.5 text-xs font-bold rounded-xl bg-slate-200 text-slate-900 hover:bg-slate-300 transition-colors cursor-pointer"
              >
                {isEn ? 'Close' : 'Đóng'}
              </button>
            ) : (
              <>
                {status === 'OPEN' && onAcknowledge && (
                  <button
                    type="button"
                    onClick={() => { onAcknowledge(alert.id); onClose(); }}
                    className="min-h-11 px-4 py-2.5 w-full sm:w-auto justify-center inline-flex items-center gap-1.5 text-xs font-bold rounded-xl bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                  >
                    {isEn ? 'Acknowledge' : 'Tiếp nhận'}
                  </button>
                )}
                {onResolve && (
                  <button
                    type="button"
                    onClick={() => { onResolve(alert.id); onClose(); }}
                    className="min-h-11 px-4 py-2.5 w-full sm:w-auto justify-center inline-flex items-center gap-1.5 text-xs font-bold rounded-xl bg-green-600 text-white hover:bg-green-700 transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {isEn ? 'Confirm Resolved' : 'Xác nhận đã xử lý'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══ MAIN PAGE ══════════════════════════════════════════════════ */
export function AlertsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { language } = useTranslation();
  const isEn = language === 'en';

  const { alerts, isLoading, isRecalculating, error: alertsError, acknowledgeAlert, resolveAlert, fetchAlerts, recalculate } = useAlertsStore();
  const role = useAuthStore((state) => state.user?.role);
  const canResolve = canResolveAlerts(role);
  const canAnalyze = canRunDecisionEngine(role);
  const canAskAI = canUseAiAssistant(role);
  const canSeeCost = canViewCostPrice(role);

  const [activeTab, setActiveTab] = useState('ALL');
  const [selType, setSelType] = useState('ALL');
  const [selSev, setSelSev] = useState('ALL');
  const { draft: searchDraft, query: search, setDraft: setSearchDraft, apply: applySearch, clear: clearSearch } = useEnterSearch();
  const [modalAlert, setModalAlert] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingType, setExportingType] = useState(null);

  useEffect(() => {
    fetchAlerts({ force: true });

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchAlerts({ silent: true, force: true });
      }
    }, 20_000);

    return () => {
      clearInterval(intervalId);
    };
  }, [fetchAlerts]);

  const visibleAlerts = useMemo(
    () => (canSeeCost ? alerts : alerts.filter((a) => a.type !== 'PRICE_ANOMALY')),
    [alerts, canSeeCost]
  );

  useEffect(() => {
    if (!canSeeCost && selType === 'PRICE_ANOMALY') {
      setSelType('ALL');
    }
  }, [canSeeCost, selType]);

  const critCount = useMemo(() => visibleAlerts.filter(a => ['OPEN', 'open'].includes(a.status) && a.severity === 'CRITICAL').length, [visibleAlerts]);
  const warnCount = useMemo(() => visibleAlerts.filter(a => ['OPEN', 'open'].includes(a.status) && a.severity === 'WARNING').length, [visibleAlerts]);
  const infoCount = useMemo(() => visibleAlerts.filter(a => ['OPEN', 'open'].includes(a.status) && (a.severity || '').toUpperCase() === 'INFO').length, [visibleAlerts]);
  const openCount = useMemo(() => visibleAlerts.filter(a => ['OPEN', 'open'].includes(a.status)).length, [visibleAlerts]);
  const ackCount = useMemo(() => visibleAlerts.filter(a => a.status === 'ACKNOWLEDGED').length, [visibleAlerts]);
  const resolvedCount = useMemo(() => visibleAlerts.filter(a => (a.status || '').toUpperCase() === 'RESOLVED').length, [visibleAlerts]);

  const filtered = useMemo(() => {
    return visibleAlerts.filter(a => {
      const st = (a.status || '').toUpperCase();
      if (activeTab === 'ALL' && st === 'RESOLVED') return false;
      if (activeTab === 'OPEN' && st !== 'OPEN') return false;
      if (activeTab === 'ACKNOWLEDGED' && st !== 'ACKNOWLEDGED') return false;
      if (activeTab === 'RESOLVED' && st !== 'RESOLVED') return false;
      const effectiveType = getEffectiveAlertType(a);
      if (selType !== 'ALL' && effectiveType !== selType) return false;
      if (selSev !== 'ALL' && (a.severity || '').toUpperCase() !== selSev) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          (a.title || '').toLowerCase().includes(q) ||
          (a.message || '').toLowerCase().includes(q) ||
          (a.stockItem?.sku || '').toLowerCase().includes(q) ||
          (a.stockItem?.name || '').toLowerCase().includes(q) ||
          (a.type || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [visibleAlerts, activeTab, selType, selSev, search]);

  const apiErrorMessage = (err) =>
    err?.response?.data?.error?.message || (isEn ? 'Could not reach the server.' : 'Không kết nối được máy chủ.');

  const handleAck = useCallback(async id => {
    try {
      await acknowledgeAlert(id);
      toast({
        title: isEn ? 'Alert Acknowledged' : 'Đã tiếp nhận cảnh báo',
        description: canResolve
          ? (isEn ? 'Alert moved to Acknowledged tracking state.' : 'Cảnh báo chuyển sang Đang theo dõi.')
          : (isEn ? 'The store owner has been notified.' : 'Đã báo cho chủ cửa hàng.'),
        type: 'info'
      });
    } catch (err) {
      toast({ title: isEn ? 'Could not acknowledge' : 'Không tiếp nhận được cảnh báo', description: apiErrorMessage(err), type: 'error' });
    }
  }, [acknowledgeAlert, toast, isEn, canResolve]);

  const handleResolve = useCallback(async id => {
    try {
      await resolveAlert(id);
      toast({
        title: isEn ? '✓ Alert Resolved' : '✓ Đã xử lý xong',
        description: isEn ? 'Alert has been closed and saved to history.' : 'Cảnh báo đã đóng và lưu lịch sử.',
        type: 'success'
      });
    } catch (err) {
      toast({ title: isEn ? 'Could not resolve' : 'Không đóng được cảnh báo', description: apiErrorMessage(err), type: 'error' });
    }
  }, [resolveAlert, toast, isEn]);

  // Chủ cửa hàng: chạy lại Decision Engine. Nhân viên: chỉ tải lại kết quả mới nhất.
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    if (!canAnalyze) {
      await fetchAlerts();
      setRefreshing(false);
      return;
    }
    const analyzed = await recalculate();
    setRefreshing(false);
    toast(analyzed
      ? {
          title: isEn ? 'Alerts Synchronized' : 'Đã đồng bộ cảnh báo',
          description: isEn ? 'Engine has re-analyzed entire inventory catalog.' : 'Hệ thống đã phân tích lại toàn bộ kho hàng.',
          type: 'success'
        }
      : {
          title: isEn ? 'Analysis failed' : 'Phân tích thất bại',
          description: isEn ? 'Showing the last saved results. Please try again.' : 'Đang hiển thị kết quả đã lưu gần nhất. Hãy thử lại.',
          type: 'error'
        });
  }, [canAnalyze, fetchAlerts, recalculate, toast, isEn]);

  const handleAskAI = useCallback(a => {
    navigate('/ai-assistant', {
      state: {
        presetQuery: isEn
          ? `Analyze risk alert: "${a.title}" — ${a.message}. What actions do you recommend?`
          : `Phân tích cảnh báo: "${a.title}" — ${a.message} Tôi nên làm gì?`
      }
    });
  }, [navigate, isEn]);

  const handleExportCsv = useCallback(async (kind) => {
    setExportingType(kind);
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (kind === 'decision') {
        const blob = await apiExportDecisionReport();
        triggerCsvBlobDownload(blob, `StockPilot_BaoCaoQuyetDinh_${today}.csv`);
      } else {
        const blob = await apiExportAlerts();
        triggerCsvBlobDownload(blob, `StockPilot_CanhBao_${today}.csv`);
      }
      toast({
        title: isEn ? 'Export Successful' : 'Xuất CSV thành công',
        description: isEn ? 'Downloaded report file.' : 'Đã tải xuống tệp báo cáo CSV.',
        type: 'success',
      });
    } catch {
      toast({
        title: isEn ? 'Export Failed' : 'Xuất CSV thất bại',
        description: isEn ? 'Please try again later.' : 'Không thể tải báo cáo lúc này.',
        type: 'error',
      });
    } finally {
      setExportingType(null);
    }
  }, [isEn, toast]);

  const clearFilters = () => { setSelType('ALL'); setSelSev('ALL'); clearSearch(); };

  const TYPE_TABS = [
    { key: 'ALL', label: isEn ? 'All' : 'Tất cả' },
    { key: 'STOCKOUT', label: isEn ? 'Out of Stock' : 'Hết hàng' },
    { key: 'LOW_STOCK', label: isEn ? 'Low Stock' : 'Tồn thấp' },
    { key: 'OVERSTOCK', label: isEn ? 'Overstock' : 'Thừa hàng' },
    { key: 'SLOW_MOVING', label: isEn ? 'Slow-Moving' : 'Bán chậm' },
    { key: 'DEAD_STOCK', label: isEn ? 'Dead Stock' : 'Ứ đọng' },
    { key: 'EXPIRY', label: isEn ? 'Expiry' : 'Hạn sử dụng' },
    { key: 'UNUSUAL_DEMAND', label: isEn ? 'Unusual' : 'Đột biến' },
    ...(canSeeCost ? [{ key: 'PRICE_ANOMALY', label: isEn ? 'Price anomaly' : 'Giá bất thường' }] : []),
  ];

  const SEV_TABS = [
    { key: 'ALL', label: isEn ? 'All Levels' : 'Mọi mức' },
    { key: 'CRITICAL', label: isEn ? 'Critical' : 'Nghiêm trọng' },
    { key: 'WARNING', label: isEn ? 'Warning' : 'Cảnh báo' },
    { key: 'INFO', label: isEn ? 'Info' : 'Thông tin' },
  ];

  const Pill = ({ label, active, onClick, meta }) => (
    <button
      onClick={onClick}
      style={{
        fontSize: 11,
        fontWeight: 600,
        padding: '4px 10px',
        borderRadius: 20,
        cursor: 'pointer',
        transition: 'all .15s',
        background: active && meta ? meta.bg : active ? '#f1f5f9' : '#ffffff',
        border: active && meta ? '1px solid ' + meta.border : active ? '1px solid #94a3b8' : '1px solid #e2e8f0',
        color: active && meta ? meta.text : active ? '#0f172a' : '#64748b',
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <style>{`
        .alerts-hero-header {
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
        @media (max-width: 768px) {
          .alerts-hero-header {
            align-items: stretch;
            flex-direction: column;
            gap: 14px;
            padding: 16px;
          }
          .alerts-btn-refresh {
            justify-content: center;
            width: 100%;
          }
        }
        .alerts-hero-header::before {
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
        .alerts-hero-header::after {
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
        .alerts-hero-left {
          position: relative;
          z-index: 1;
        }
        .alerts-hero-title {
          font-size: 22px;
          font-weight: 900;
          margin: 0 0 4px 0;
          letter-spacing: -0.4px;
          color: #082f49;
        }
        .alerts-hero-desc {
          font-size: 13px;
          color: #0c4a6e;
          font-weight: 500;
          margin: 0;
          line-height: 1.45;
          max-width: none;
          white-space: nowrap;
        }
        @media (max-width: 768px) {
          .alerts-hero-desc {
            white-space: normal;
          }
        }
        .alerts-btn-refresh {
          display: inline-flex;
          align-items: center;
          gap: 7px;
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
          position: relative;
          z-index: 1;
          flex-shrink: 0;
        }
        .alerts-btn-refresh:hover:not(:disabled) {
          background: #ffffff;
          border-color: #38bdf8;
          color: #0369a1;
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(2, 132, 199, 0.2);
        }
        .alerts-btn-refresh:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
      `}</style>

      {/* HEADER */}
      <div className="alerts-hero-header page-hero">
        <div className="alerts-hero-left">
          <h1 className="alerts-hero-title">{isEn ? 'Risk Alerts' : 'Cảnh báo rủi ro'}</h1>
          <p className="alerts-hero-desc">
            {isEn
              ? 'Early detection of stockout, overstock, tied capital and abnormal demand fluctuations via intelligent analysis.'
              : 'Phát hiện sớm nguy cơ hết hàng, thừa hàng, ứ đọng và biến động bất thường từ hệ thống phân tích thông minh.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 relative z-[1]">
          <button
            type="button"
            onClick={() => handleExportCsv('alerts')}
            disabled={exportingType !== null}
            className="alerts-btn-refresh"
          >
            {exportingType === 'alerts' ? (
              <Loader2 className="w-[15px] h-[15px] animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-[15px] h-[15px]" aria-hidden="true" />
            )}
            <span>{isEn ? 'Alerts CSV' : 'Xuất cảnh báo'}</span>
          </button>
          {canAnalyze && (
            <button
              type="button"
              onClick={() => handleExportCsv('decision')}
              disabled={exportingType !== null}
              className="alerts-btn-refresh"
            >
              {exportingType === 'decision' ? (
                <Loader2 className="w-[15px] h-[15px] animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-[15px] h-[15px]" aria-hidden="true" />
              )}
              <span>{isEn ? 'Decision CSV' : 'Báo cáo rủi ro'}</span>
            </button>
          )}
          <button
            onClick={handleRefresh}
            disabled={refreshing || isLoading || isRecalculating}
            className="alerts-btn-refresh"
          >
            {refreshing || isLoading || isRecalculating ? (
              <Loader2 className="w-[15px] h-[15px] animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-[15px] h-[15px]" aria-hidden="true" />
            )}
            <span>{isRecalculating ? (isEn ? 'Analyzing...' : 'Đang phân tích...') : canAnalyze ? (isEn ? 'Sync Data' : 'Đồng bộ dữ liệu') : (isEn ? 'Refresh' : 'Tải lại')}</span>
          </button>
        </div>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          icon={ShieldAlert}
          label={isEn ? 'Critical' : 'Nghiêm trọng'}
          value={critCount}
          sub={isEn ? 'Action needed' : 'Xử lý ngay'}
          bg="#fef2f2"
          text="#dc2626"
          border="#fecaca"
          pulse={critCount > 0}
        />
        <KpiCard
          icon={AlertTriangle}
          label={isEn ? 'Warning' : 'Cảnh báo'}
          value={warnCount}
          sub={isEn ? 'Monitor' : 'Theo dõi'}
          bg="#fffbeb"
          text="#d97706"
          border="#fde68a"
        />
        <KpiCard
          icon={AlertCircle}
          label={isEn ? 'Info' : 'Thông tin'}
          value={infoCount}
          sub={isEn ? 'Notice' : 'Lưu ý'}
          bg="#eff6ff"
          text="#2563eb"
          border="#bfdbfe"
        />
        <KpiCard
          icon={CheckCircle2}
          label={isEn ? 'Resolved' : 'Đã xử lý'}
          value={resolvedCount}
          sub={isEn ? 'Completed' : 'Hoàn tất'}
          bg="#f0fdf4"
          text="#16a34a"
          border="#bbf7d0"
        />
      </div>

      {/* TABS + SEARCH */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {[
            { key: 'ALL', label: isEn ? 'All Active' : 'Tất cả', count: openCount + ackCount },
            { key: 'OPEN', label: isEn ? 'Pending' : 'Chưa xử lý', count: openCount },
            { key: 'RESOLVED', label: isEn ? 'Resolved' : 'Đã xử lý', count: resolvedCount },
          ].map(tab => (
            <button
              type="button"
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-[7px] min-h-11 sm:min-h-0 rounded-xl text-xs font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                activeTab === tab.key
                  ? 'bg-blue-600 text-white shadow-[0_1px_4px_rgba(37,99,235,0.25)]'
                  : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300'
              }`}
            >
              {tab.label}
              <span
                className={`text-[10px] font-extrabold px-1.5 py-[1px] rounded-[10px] ${
                  activeTab === tab.key
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-900'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64 lg:w-72 shrink-0">
          <Search className="w-[15px] h-[15px] text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            placeholder={isEn ? "Search product, SKU, risk type..." : "Tìm kiếm tên SP, mã SP, loại rủi ro..."}
            value={searchDraft}
            onChange={e => setSearchDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applySearch(); } }}
            className="w-full pl-[34px] pr-10 py-2 min-h-11 sm:min-h-0 text-[13px] rounded-xl border border-slate-200 bg-white text-slate-900 outline-none box-border focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
          {searchDraft && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label={isEn ? 'Clear search' : 'Xóa tìm kiếm'}
              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-10 min-h-10 flex items-center justify-center rounded-lg border-0 bg-transparent cursor-pointer text-slate-500 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Phones: two dropdowns instead of eleven pills */}
      <div className="sm:hidden grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
          {isEn ? 'Type' : 'Loại'}
          <select value={selType} onChange={e => setSelType(e.target.value)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500">
            {TYPE_TABS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
          {isEn ? 'Severity' : 'Mức độ'}
          <select value={selSev} onChange={e => setSelSev(e.target.value)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500">
            {SEV_TABS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
      </div>

      {/* FILTER PILLS (from 640px) */}
      <div className="hidden sm:flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
          <Filter className="w-[13px] h-[13px]" aria-hidden="true" /> {isEn ? 'Type:' : 'Loại:'}
        </span>
        {TYPE_TABS.map(f => (
          <Pill key={f.key} label={f.label} active={selType === f.key} onClick={() => setSelType(f.key)} meta={f.key !== 'ALL' ? getMeta(f.key, isEn) : null} />
        ))}
        <span className="w-px h-4 bg-slate-200 mx-1" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-500">{isEn ? 'Severity:' : 'Mức độ:'}</span>
        {SEV_TABS.map(f => (
          <Pill key={f.key} label={f.label} active={selSev === f.key} onClick={() => setSelSev(f.key)} meta={null} />
        ))}
      </div>

      {/* COUNT INFO */}
      <p className="text-xs text-slate-500 m-0">
        {isEn ? 'Showing ' : 'Đang hiển thị '}
        <strong className="text-slate-900">{filtered.length}</strong>
        {isEn ? ' alerts' : ' cảnh báo'}
      </p>

      {/* ALERT LIST */}
      {alertsError && visibleAlerts.length > 0 && (
        <div style={{ borderRadius: 12, border: '1px solid #fecaca', background: '#fef2f2', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#b91c1c' }}>{alertsError}</span>
          <button
            type="button"
            onClick={() => fetchAlerts()}
            style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: '1px solid #fecaca', background: '#ffffff', color: '#b91c1c', cursor: 'pointer' }}
          >
            {isEn ? 'Retry' : 'Thử lại'}
          </button>
        </div>
      )}

      {(isLoading || isRecalculating) && visibleAlerts.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 0', gap: 16 }}>
          <Loader2 style={{ width: 40, height: 40, color: '#3b82f6' }} className="animate-spin" />
          <p style={{ fontSize: 13, color: '#64748b' }}>
            {isRecalculating ? (isEn ? 'Analyzing warehouse stock...' : 'Đang phân tích tồn kho...') : (isEn ? 'Loading alerts from engine...' : 'Đang tải cảnh báo từ hệ thống...')}
          </p>
        </div>
      ) : alertsError && visibleAlerts.length === 0 ? (
        <div style={{ borderRadius: 20, border: '1px solid #fecaca', background: '#ffffff' }}>
          <ErrorState
            title={isEn ? 'Unable to load risk alerts' : 'Không thể tải dữ liệu cảnh báo'}
            message={alertsError}
            onRetry={() => fetchAlerts()}
            retryLabel={isEn ? 'Retry' : 'Thử lại'}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ borderRadius: 20, border: '1px solid #e2e8f0', background: '#ffffff', padding: '60px 24px', textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <ShieldCheck style={{ width: 32, height: 32, color: '#16a34a' }} />
          </div>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>
            {visibleAlerts.length === 0 ? (isEn ? 'No alert data found' : 'Chưa có dữ liệu cảnh báo') : (isEn ? 'Warehouse Healthy' : 'Kho hàng an toàn')}
          </h3>
          <p style={{ fontSize: 13, color: '#64748b', maxWidth: 400, margin: '0 auto 16px', lineHeight: 1.6 }}>
            {visibleAlerts.length === 0
              ? canAnalyze
                ? (isEn
                    ? 'System has no alert data yet. Click "Run Analysis" to scan entire stock and generate automated alerts.'
                    : 'Hệ thống chưa có dữ liệu cảnh báo. Nhấn "Chạy phân tích" để quét toàn bộ tồn kho và tạo cảnh báo tự động.')
                : (isEn
                    ? 'No risks detected in the latest analysis. New alerts appear here after the store owner runs an analysis.'
                    : 'Lần phân tích gần nhất chưa phát hiện rủi ro nào. Cảnh báo mới sẽ hiện ở đây sau khi chủ cửa hàng chạy phân tích.')
              : (isEn
                  ? 'No alerts match the selected filters. All products are operating stably.'
                  : 'Không có cảnh báo phù hợp với bộ lọc hiện tại. Tất cả sản phẩm đang hoạt động ổn định.')}
          </p>
          {visibleAlerts.length === 0 ? (
            canAnalyze && <button
              onClick={handleRefresh}
              disabled={isRecalculating}
              style={{ padding: '10px 24px', fontSize: 13, fontWeight: 700, borderRadius: 12, background: '#2563eb', color: '#fff', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              {isRecalculating ? <Loader2 style={{ width: 14, height: 14 }} className="animate-spin" /> : <RefreshCw style={{ width: 14, height: 14 }} />}
              {isRecalculating ? (isEn ? 'Analyzing...' : 'Đang phân tích...') : (isEn ? 'Run Analysis Now' : 'Chạy phân tích ngay')}
            </button>
          ) : (
            (selType !== 'ALL' || selSev !== 'ALL' || search) && (
              <button
                onClick={clearFilters}
                style={{ padding: '8px 20px', fontSize: 13, fontWeight: 700, borderRadius: 12, background: '#2563eb', color: '#fff', border: 'none', cursor: 'pointer' }}
              >
                {isEn ? 'Clear filters' : 'Xóa bộ lọc'}
              </button>
            )
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(a => (
            <AlertCard
              key={a.id}
              alert={a}
              onAcknowledge={handleAck}
              onResolve={canResolve && activeTab !== 'ALL' ? handleResolve : undefined}
              onView={setModalAlert}
              isEn={isEn}
            />
          ))}
        </div>
      )}

      {/* MODAL */}
      {modalAlert && (
        <AlertDetailModal
          alert={modalAlert}
          onClose={() => setModalAlert(null)}
          onAcknowledge={handleAck}
          onResolve={canResolve ? handleResolve : undefined}
          onAskAI={canAskAI ? handleAskAI : undefined}
          isEn={isEn}
        />
      )}
    </div>
  );
}
