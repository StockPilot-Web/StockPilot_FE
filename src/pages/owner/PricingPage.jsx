import React, { useState, useMemo, useEffect } from 'react';
import {
  Tag, TrendingUp, TrendingDown, Check, X,
  Edit3, RefreshCw, AlertCircle, ShieldAlert,
  DollarSign, Eye, History,
  Search, CheckCircle2, Download
} from 'lucide-react';
import { apiExportPricingRecommendations, triggerCsvBlobDownload } from '../../services/analyticsService';
import { usePricingStore } from '../../components/store/pricingStore';
import { useToast } from '../../components/common/Toast';
import { useTranslation } from '../../i18n/useTranslation';
import { useEnterSearch } from '../../hooks/useEnterSearch';
import { StockPilotAILogo } from '../../components/common/StockPilotAILogo';
import { formatVND, formatDateTimeVN } from '../../utils/formatters';
import { LoadingState, ErrorState } from '../../components/common/StandardUI';

function formatPricingReason(text, isEn) {
  if (!text) return '';
  const cleaned = String(text).replace(/Độ phủ:\s*N\/A\s*ngày/gi, 'Chưa có lượt bán gần đây');
  if (!isEn) return cleaned;
  return cleaned
    .replace(/Chưa có lượt bán gần đây/gi, 'No recent sales')
    .replace(/Điểm rủi ro:\s*/gi, 'Risk score: ')
    .replace(/Độ phủ:\s*(\d+(?:\.\d+)?)\s*ngày/gi, 'Cover: $1 days')
    .replace(/Biên lợi nhuận gộp hiện tại \(([^)]+)\) thấp hơn mục tiêu tối thiểu \(([^)]+)\)\.\s*Đề xuất tăng giá lên mức an toàn\./i,
      'Current gross margin ($1) is below minimum target ($2). Suggested price increase to safe margin.')
    .replace(/Chưa đủ số ngày lịch sử bán hàng để đề xuất thay đổi giá theo nhu cầu/i,
      'Insufficient sales history days to recommend demand-based price adjustments.')
    .replace(/Dữ liệu lịch sử chưa đủ tin cậy \(([^)]+)\) để đưa ra đề xuất thay đổi giá an toàn/i,
      'Historical data confidence ($1) insufficient for safe price adjustment.')
    .replace(/Đề xuất tối ưu giá từ thuật toán định giá kho hàng\./i,
      'Algorithmic pricing optimization based on inventory and velocity.')
    .replace(/Sản phẩm đang bán dưới giá vốn\s*\(Giá bán:\s*([^<]+?)\s*<\s*Giá vốn:\s*([^)]+)\)\.\s*Cần điều chỉnh để bảo toàn vốn\.?/gi,
      'Product is selling below cost (Price: $1 < Cost: $2). Increase price to protect margin.')
    .replace(/Giá sàn bảo đảm biên lợi nhuận tối thiểu\s*([^:]+):\s*(.+)$/gi,
      'Price floor protecting minimum $1 margin: $2')
    .replace(/Nhu cầu tăng cao trong khi tồn kho khan hiếm\s*\(Stockout Risk:\s*([^)]+)\)/gi,
      'High demand with low inventory (Stockout Risk: $1)')
    .replace(/Hàng ứ đọng trên\s*(\d+)\s*ngày\s*\((\d+)\s*ngày không bán\)/gi,
      'Dead stock over $1 days ($2 days without sales)')
    .replace(/Hàng ứ đọng nghiêm trọng(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Critical dead stock (${p1})` : 'Critical dead stock'))
    .replace(/Cảnh báo hàng ứ đọng(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Dead stock warning (${p1})` : 'Dead stock warning'))
    .replace(/Hàng chậm luân chuyển\s*\((\d+)\s*ngày không bán\)/gi,
      'Slow-moving inventory ($1 days without sales)')
    .replace(/Hàng chậm luân chuyển(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Slow-moving inventory (${p1})` : 'Slow-moving inventory'))
    .replace(/Tồn kho dư thừa cao(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `High overstock (${p1})` : 'High overstock'))
    .replace(/Rủi ro tồn kho cao(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `High overstock risk (${p1})` : 'High overstock risk'))
    .replace(/Tồn kho dư thừa(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Overstock (${p1})` : 'Overstock'))
    .replace(/Yếu tố bảo vệ giá sàn|Bảo vệ giá sàn/gi, 'Price floor guard')
    .replace(/Nhu cầu đang có xu hướng tăng/gi, 'Demand is trending upward')
    .replace(/Nhu cầu giảm mạnh(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Sharp demand decline (${p1})` : 'Sharp demand decline'))
    .replace(/Xu hướng nhu cầu giảm mạnh/gi, 'Sharp downward demand trend')
    .replace(/Nhu cầu giảm(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Declining demand (${p1})` : 'Declining demand'))
    .replace(/Nhu cầu cao\s*[–-]\s*Tồn kho thấp(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `High demand – Low stock (${p1})` : 'High demand – Low stock'))
    .replace(/Nhu cầu tăng(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Increasing demand (${p1})` : 'Increasing demand'))
    .replace(/Xu hướng nhu cầu tăng(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Upward demand trend (${p1})` : 'Upward demand trend'))
    .replace(/Xu hướng nhu cầu giảm(?:\s*\(([^)]+)\))?/gi,
      (_, p1) => (p1 ? `Downward demand trend (${p1})` : 'Downward demand trend'));
}

function formatHistoryReason(text, isEn) {
  const raw = String(text || '').trim();
  if (!raw) return '—';

  const acceptMatch = raw.match(/^Accepted pricing recommendation\s*\((INCREASE|DECREASE|MAINTAIN)\)$/i);
  if (acceptMatch) {
    const dir = acceptMatch[1].toUpperCase();
    if (isEn) {
      return dir === 'INCREASE'
        ? 'Accepted pricing recommendation (Increase)'
        : dir === 'DECREASE'
        ? 'Accepted pricing recommendation (Decrease)'
        : 'Accepted pricing recommendation (Maintain)';
    }
    return dir === 'INCREASE'
      ? 'Chấp nhận đề xuất tăng giá'
      : dir === 'DECREASE'
      ? 'Chấp nhận đề xuất giảm giá'
      : 'Chấp nhận đề xuất giữ nguyên giá';
  }

  const modifiedToMatch = raw.match(/^Owner modified pricing recommendation to\s+(.+)$/i);
  if (modifiedToMatch) {
    return isEn
      ? `Customized price to ${modifiedToMatch[1]}`
      : `Chủ shop tự điều chỉnh giá thành ${modifiedToMatch[1]}`;
  }
  if (/^Selling price updated from product management$/i.test(raw)) {
    return isEn ? 'Selling price updated from Product Management' : 'Cập nhật giá bán từ Quản lý sản phẩm';
  }
  if (/^Modified pricing recommendation|^Customized by Store Owner$|^Chủ shop tự điều chỉnh$/i.test(raw)) {
    return isEn ? 'Customized by Store Owner' : 'Chủ shop tự điều chỉnh giá';
  }
  if (/^Cập nhật giá theo đề xuất hệ thống\.?$/i.test(raw)) {
    return isEn ? 'Updated based on system recommendation.' : 'Cập nhật giá theo đề xuất hệ thống.';
  }
  if (/^Manual price update$|^Cập nhật giá thủ công$/i.test(raw)) {
    return isEn ? 'Manual price update' : 'Cập nhật giá thủ công';
  }

  return formatPricingReason(raw, isEn);
}

function formatFactorCategory(cat, isEn) {
  if (!cat || !isEn) return cat || '';
  const map = {
    'Tồn kho & Luân chuyển': 'Inventory & Turnover',
    'Tồn kho & Ứ đọng': 'Inventory & Dead Stock',
    'Tồn kho dư thừa': 'Overstock',
    'Bảo vệ biên lợi nhuận': 'Margin Protection',
    'Xu hướng nhu cầu': 'Demand Trend',
    'Cung – Cầu & Tồn kho': 'Supply, Demand & Stock',
    'Biên lợi nhuận': 'Profit Margin',
    'Độ tin cậy dữ liệu': 'Data Reliability',
    'Yếu tố định giá': 'Pricing Factor',
    'Vận tốc bán hàng': 'Sales Velocity',
    'Tồn kho': 'Inventory Level',
    'Thị trường & Mùa vụ': 'Market & Seasonality',
    'Biến động nhu cầu': 'Demand Fluctuation',
  };
  return map[cat] || cat;
}

function formatFactorName(name, isEn) {
  if (!name || !isEn) return name || '';
  const map = {
    'Hàng chậm luân chuyển': 'Slow-Moving Inventory',
    'Cảnh báo hàng ứ đọng': 'Dead Stock Warning',
    'Hàng ứ đọng nghiêm trọng': 'Critical Dead Stock',
    'Rủi ro tồn kho cao': 'High Overstock Risk',
    'Yếu tố bảo vệ giá sàn': 'Price Floor Guard',
    'Nhu cầu giảm mạnh': 'Sharp Demand Decline',
    'Nhu cầu giảm': 'Declining Demand',
    'Nhu cầu tăng': 'Increasing Demand',
    'Nhu cầu cao – Tồn kho thấp': 'High Demand – Low Stock',
    'Dưới biên lợi nhuận tối thiểu': 'Below Minimum Profit Margin',
    'Chưa đủ dữ liệu lịch sử': 'Insufficient Historical Data',
    'Độ tin cậy dữ liệu thấp': 'Low Data Reliability',
    'Tốc độ tiêu thụ hàng ngày': 'Daily Sales Velocity',
    'Mức độ tồn kho hiện tại': 'Current Stock Level',
    'Mục tiêu biên lợi nhuận tối thiểu': 'Minimum Margin Target',
    'Tỷ lệ co giãn nhu cầu': 'Demand Elasticity',
  };
  return map[name] || name;
}

function formatFactorImpact(impact, isEn) {
  if (!impact) return '';
  const raw = String(impact).trim();
  const decMatch = raw.match(/^GIẢM_(\d+(?:\.\d+)?)%$/i);
  if (decMatch) {
    return isEn ? `Decrease ${decMatch[1]}%` : `Giảm ${decMatch[1]}%`;
  }
  const incMatch = raw.match(/^TĂNG_(\d+(?:\.\d+)?)%$/i);
  if (incMatch) {
    return isEn ? `Increase ${incMatch[1]}%` : `Tăng ${incMatch[1]}%`;
  }
  const codeMap = {
    'BẢO_VỆ_GIÁ_SÀN': isEn ? 'Price Floor Guard' : 'Bảo vệ giá sàn',
    'TĂNG_GIÁ_ĐẠT_BIÊN': isEn ? 'Raise to Min Margin' : 'Tăng giá đạt biên',
    'CẦN_TĂNG_GIÁ_NGAY': isEn ? 'Raise Above Cost' : 'Cần tăng giá ngay',
    'GIỮ_NGUYÊN_GIÁ': isEn ? 'Keep Current Price' : 'Giữ nguyên giá',
  };
  if (codeMap[raw.toUpperCase()]) {
    return codeMap[raw.toUpperCase()];
  }
  const discountMatch = raw.match(/^\+(\d+(?:\.\d+)?)%\s*giảm giá$/i);
  if (discountMatch) {
    return isEn ? `+${discountMatch[1]}% discount` : `+${discountMatch[1]}% giảm giá`;
  }
  const markupMatch = raw.match(/^\+(\d+(?:\.\d+)?)%\s*tăng giá$/i);
  if (markupMatch) {
    return isEn ? `+${markupMatch[1]}% markup` : `+${markupMatch[1]}% tăng giá`;
  }
  const reducedDiscountMatch = raw.match(/^-(\d+(?:\.\d+)?)%\s*giảm giá$/i);
  if (reducedDiscountMatch) {
    return isEn
      ? `Reduce discount by ${reducedDiscountMatch[1]} percentage points`
      : `Giảm ${reducedDiscountMatch[1]} điểm % mức chiết khấu`;
  }
  return raw;
}

export function PricingPage() {
  const { toast } = useToast();
  const { language } = useTranslation();
  const isEn = language === 'en';

  const {
    recommendations,
    history,
    isLoading,
    error: pricingError,
    fetchRecommendations,
    triggerRecalculate,
    acceptRecommendation,
    rejectRecommendation,
    modifyRecommendation,
    resetRecommendations: _resetRecommendations
  } = usePricingStore();

  useEffect(() => {
    fetchRecommendations({ force: true, silent: recommendations.length > 0 });
  }, [fetchRecommendations]); // eslint-disable-line react-hooks/exhaustive-deps

  const [activeTab, setActiveTab] = useState('pending'); // pending | accepted | modified | rejected | history
  const { draft: searchDraft, query: searchQuery, setDraft: setSearchDraft, apply: applySearch } = useEnterSearch();
  const [selectedAction] = useState('ALL'); // ALL | INCREASE | DECREASE | MAINTAIN

  // Modals state
  const [detailModalItem, setDetailModalItem] = useState(null);
  const [modifyModalItem, setModifyModalItem] = useState(null);
  const [modifyPriceInput, setModifyPriceInput] = useState('');
  const [modifyReason, setModifyReason] = useState('');

  useEffect(() => {
    if (!detailModalItem && !modifyModalItem) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (detailModalItem) setDetailModalItem(null);
        if (modifyModalItem) setModifyModalItem(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailModalItem, modifyModalItem]);

  // Counts
  const pendingItems = useMemo(() => recommendations.filter((r) => r.status === 'pending'), [recommendations]);
  const acceptedItems = useMemo(() => recommendations.filter((r) => r.status === 'accepted'), [recommendations]);
  const modifiedItems = useMemo(() => recommendations.filter((r) => r.status === 'modified'), [recommendations]);
  const rejectedItems = useMemo(() => recommendations.filter((r) => r.status === 'rejected'), [recommendations]);

  // Tính từ chính các đề xuất đang chờ (không có dự báo doanh thu nên không hiển thị số tiền ước tính).
  const pendingSummary = useMemo(() => {
    const priced = pendingItems.filter((r) => r.currentPrice > 0 && r.suggestedPrice > 0);
    const avgMarginChange = priced.length
      ? Number((priced.reduce((sum, r) => sum + (r.marginAfter - r.marginBefore), 0) / priced.length).toFixed(1))
      : 0;
    return {
      avgMarginChange,
      increases: pendingItems.filter((r) => r.action === 'INCREASE').length,
      decreases: pendingItems.filter((r) => r.action === 'DECREASE').length,
    };
  }, [pendingItems]);

  // Filtered items
  const filteredRecommendations = useMemo(() => {
    return recommendations.filter((item) => {
      // Tab filter
      if (activeTab === 'pending' && item.status !== 'pending') return false;
      if (activeTab === 'accepted' && item.status !== 'accepted') return false;
      if (activeTab === 'modified' && item.status !== 'modified') return false;
      if (activeTab === 'rejected' && item.status !== 'rejected') return false;

      // Action filter
      if (selectedAction !== 'ALL' && item.action !== selectedAction) return false;

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.productName.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [recommendations, activeTab, selectedAction, searchQuery]);

  // Server codes → readable text (the API keeps stable codes for other clients and tests).
  const PRICING_ERRORS = {
    STALE_PRICING_RECOMMENDATION: ['The selling price changed since this suggestion. Recalculate first.', 'Giá bán đã thay đổi sau khi có đề xuất này. Hãy bấm tính lại trước.'],
    STALE_PRICING_RECOMMENDATION_COST_CHANGED: ['The cost price changed since this suggestion. Recalculate first.', 'Giá vốn đã thay đổi sau khi có đề xuất này. Hãy bấm tính lại trước.'],
    PRICING_RECOMMENDATION_STALE_ENGINE_VERSION: ['This suggestion was generated by an older pricing engine. Recalculate first.', 'Đề xuất được tạo bởi phiên bản thuật toán cũ. Hãy tính lại trước.'],
    PRICING_RECOMMENDATION_EXPIRED: ['This suggestion has expired. Recalculate to get a new one.', 'Đề xuất đã hết hạn. Hãy tính lại để có đề xuất mới.'],
    PRICING_RECOMMENDATION_BELOW_FLOOR: ['The suggested price is below the minimum price for your margin.', 'Giá đề xuất thấp hơn giá sàn theo biên lãi tối thiểu.'],
  };
  const errorText = (err) => {
    const msg = err?.response?.data?.error?.message;
    if (!msg) return isEn ? 'Could not reach the server. Please try again.' : 'Không kết nối được máy chủ. Vui lòng thử lại.';
    if (PRICING_ERRORS[msg]) return PRICING_ERRORS[msg][isEn ? 0 : 1];
    if (msg.startsWith('Pricing recommendation is already')) {
      return isEn ? 'This suggestion was already handled. Refresh the list.' : 'Đề xuất này đã được xử lý trước đó. Hãy tải lại danh sách.';
    }
    return msg;
  };

  const handleAccept = async (item) => {
    if (item.status !== 'pending') {
      toast({
        title: isEn ? 'Suggestion already handled' : 'Đề xuất đã được xử lý',
        description: isEn
          ? 'Only pending suggestions can be accepted.'
          : 'Chỉ đề xuất đang chờ duyệt mới có thể được chấp nhận.',
        type: 'info'
      });
      return;
    }

    try {
      await acceptRecommendation(item.id);
    } catch (err) {
      toast({ title: isEn ? 'Price not applied' : 'Chưa áp dụng được giá', description: errorText(err), type: 'error' });
      return;
    }
    toast({
      title: isEn ? 'New price accepted' : 'Đã chấp nhận mức giá mới',
      description: isEn
        ? `Applied price ${formatVND(item.suggestedPrice)} for "${item.productName}".`
        : `Đã áp dụng mức giá ${formatVND(item.suggestedPrice)} cho sản phẩm "${item.productName}".`,
      type: 'success'
    });
  };

  const handleReject = async (item) => {
    try {
      await rejectRecommendation(item.id, isEn ? 'Not suitable for current business plan' : 'Chưa phù hợp kế hoạch hiện tại');
    } catch (err) {
      toast({ title: isEn ? 'Could not reject' : 'Chưa từ chối được đề xuất', description: errorText(err), type: 'error' });
      return;
    }
    toast({
      title: isEn ? 'Price recommendation rejected' : 'Đã từ chối đề xuất giá',
      description: isEn
        ? `Retained current price for "${item.productName}".`
        : `Đã giữ nguyên giá hiện tại cho "${item.productName}".`,
      type: 'info'
    });
  };

  const openModifyModal = (item) => {
    setModifyModalItem(item);
    setModifyPriceInput(String(item.suggestedPrice));
    setModifyReason('');
  };

  const handleSaveModify = async () => {
    const MAX_RETAIL_PRICE = 1_000_000_000;
    if (!modifyModalItem) return;
    const finalPriceNum = Number(String(modifyPriceInput).replace(/\D/g, '') || 0);

    if (finalPriceNum <= 0 || finalPriceNum > MAX_RETAIL_PRICE) {
      toast({
        title: isEn ? 'Invalid price' : 'Giá không hợp lệ',
        description: isEn
          ? 'Please enter a selling price between 1 đ and 1,000,000,000 đ.'
          : 'Giá bán phải từ 1 đ đến tối đa 1.000.000.000 đ.',
        type: 'error'
      });
      return;
    }

    // The server enforces the store's minimum margin (Settings → Decision Engine); no override.
    if (finalPriceNum < modifyModalItem.minPrice) {
      toast({
        title: isEn ? 'Below the minimum price' : 'Thấp hơn giá sàn',
        description: isEn
          ? `Price must be at least ${formatVND(modifyModalItem.minPrice)} to keep the store's minimum margin.`
          : `Giá phải tối thiểu ${formatVND(modifyModalItem.minPrice)} để giữ biên lãi tối thiểu của cửa hàng.`,
        type: 'error'
      });
      return;
    }

    try {
      await modifyRecommendation(
        modifyModalItem.id,
        finalPriceNum,
        false,
        modifyReason || (isEn ? 'Customized by Store Owner' : 'Chủ shop tự điều chỉnh')
      );
    } catch (err) {
      toast({ title: isEn ? 'Price not saved' : 'Chưa lưu được giá', description: errorText(err), type: 'error' });
      return;
    }

    toast({
      title: isEn ? 'Custom price saved' : 'Đã lưu giá điều chỉnh',
      description: isEn
        ? `Set price to ${formatVND(finalPriceNum)} for "${modifyModalItem.productName}".`
        : `Đã cập nhật giá bán thành ${formatVND(finalPriceNum)} cho "${modifyModalItem.productName}".`,
      type: 'success'
    });

    setModifyModalItem(null);
  };

  const parsedModifyPrice = useMemo(
    () => Number(String(modifyPriceInput || '').replace(/\D/g, '')) || 0,
    [modifyPriceInput]
  );

  const simulatedMargin = useMemo(() => {
    if (!modifyModalItem || parsedModifyPrice <= 0) return 0;
    const costNum = Number(modifyModalItem.costPrice || 0);
    const raw = ((parsedModifyPrice - costNum) / parsedModifyPrice) * 100;
    if (costNum > 0 && raw >= 99.95) return 99.9;
    return Number(raw.toFixed(1));
  }, [modifyModalItem, parsedModifyPrice]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <style>{`
        .pricing-hero-header {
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
        .pricing-hero-header::before {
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
        .pricing-hero-header::after {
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
        .pricing-hero-left {
          position: relative;
          z-index: 1;
        }
        .pricing-hero-title {
          font-size: 22px;
          font-weight: 900;
          margin: 0 0 4px 0;
          letter-spacing: -0.4px;
          color: #082f49;
        }
        .pricing-hero-desc {
          font-size: 13px;
          color: #0c4a6e;
          font-weight: 500;
          margin: 0;
          line-height: 1.45;
          max-width: none;
          white-space: nowrap;
        }
        @media (max-width: 768px) {
          .pricing-hero-desc {
            white-space: normal;
          }
        }
      `}</style>

      {/* Header */}
      <div className="pricing-hero-header page-hero flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="pricing-hero-left">
          <h1 className="pricing-hero-title">
            {isEn ? 'Smart AI Pricing Suggestions' : 'Gợi ý giá bán thông minh'}
          </h1>
          <p className="pricing-hero-desc">
            {isEn
              ? 'Algorithmic optimization recommending optimal price points based on sales velocity, inventory levels, target margins and market dynamics.'
              : 'Thuật toán phân tích đề xuất mức giá tối ưu dựa trên tốc độ bán, tồn kho, biên lợi nhuận mục tiêu và biến động thị trường.'}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              const blob = await apiExportPricingRecommendations();
              triggerCsvBlobDownload(blob, `StockPilot_DeXuatGia_${new Date().toISOString().slice(0, 10)}.csv`);
              toast({
                title: isEn ? 'Export Successful' : 'Xuất CSV thành công',
                description: isEn ? 'Pricing recommendations exported.' : 'Đã tải xuống danh sách đề xuất giá bán.',
                type: 'success',
              });
            } catch {
              toast({
                title: isEn ? 'Export Failed' : 'Xuất CSV thất bại',
                description: isEn ? 'Please try again later.' : 'Không thể xuất file lúc này.',
                type: 'error',
              });
            }
          }}
          className="relative z-[1] inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/90 hover:bg-white text-sky-700 border border-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isEn ? 'Export CSV' : 'Xuất CSV'}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4">
        <div className="bg-card p-3 sm:p-4.5 rounded-xl border border-blue-200/60 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="kpi-icon w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">{isEn ? 'Pending Approval' : 'Chờ phê duyệt'}</p>
              <h3 className="text-xl sm:text-2xl font-bold text-blue-600">{pendingItems.length} {isEn ? 'SKUs' : 'SP'}</h3>
            </div>
          </div>
          <span className="kpi-extra text-xs bg-blue-50 text-blue-700 font-semibold px-2 py-1 rounded">
            {isEn ? 'Action needed' : 'Cần quyết định'}
          </span>
        </div>

        <div className="bg-card p-3 sm:p-4.5 rounded-xl border border-emerald-200/60 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="kpi-icon w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">{isEn ? 'Average Margin Change' : 'Biên lãi trung bình thay đổi'}</p>
              <h3 className={`text-xl sm:text-2xl font-bold ${pendingSummary.avgMarginChange < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {pendingSummary.avgMarginChange > 0 ? '+' : ''}{pendingSummary.avgMarginChange.toLocaleString(isEn ? 'en-US' : 'vi-VN')}%
              </h3>
            </div>
          </div>
          <span className="kpi-extra text-xs bg-emerald-50 text-emerald-700 font-semibold px-2 py-1 rounded">
            {isEn ? 'If all pending are applied' : 'Nếu duyệt hết đề xuất chờ'}
          </span>
        </div>

        <div className="bg-card p-3 sm:p-4.5 rounded-xl border border-violet-200/60 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="kpi-icon w-10 h-10 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">{isEn ? 'Suggested Direction' : 'Hướng điều chỉnh giá'}</p>
              <h3 className="text-xl sm:text-2xl font-bold text-violet-600">
                <span className="inline-flex items-center gap-1"><TrendingUp className="w-5 h-5" />{pendingSummary.increases}</span>
                <span className="text-muted-foreground font-normal mx-2">·</span>
                <span className="inline-flex items-center gap-1"><TrendingDown className="w-5 h-5" />{pendingSummary.decreases}</span>
              </h3>
            </div>
          </div>
          <span className="kpi-extra text-xs bg-violet-50 text-violet-700 font-semibold px-2 py-1 rounded">
            {isEn ? 'Raise · Lower' : 'Tăng · Giảm giá'}
          </span>
        </div>
      </div>

      {/* Main Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-3">
        {/* Phones: one dropdown instead of five tab buttons */}
        <label className="sm:hidden flex items-center gap-2">
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">{isEn ? 'Show' : 'Xem'}</span>
          <select
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border bg-white px-3 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="pending">{isEn ? `Pending (${pendingItems.length})` : `Chờ phê duyệt (${pendingItems.length})`}</option>
            <option value="accepted">{isEn ? `Accepted (${acceptedItems.length})` : `Đã chấp nhận (${acceptedItems.length})`}</option>
            <option value="modified">{isEn ? `Modified (${modifiedItems.length})` : `Đã chỉnh sửa (${modifiedItems.length})`}</option>
            <option value="rejected">{isEn ? `Rejected (${rejectedItems.length})` : `Đã từ chối (${rejectedItems.length})`}</option>
            <option value="history">{isEn ? `Decision Log (${history.length})` : `Lịch sử đề xuất (${history.length})`}</option>
          </select>
        </label>
        <div className="hidden sm:flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveTab('pending')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
              activeTab === 'pending'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {isEn ? `Pending (${pendingItems.length})` : `Chờ phê duyệt (${pendingItems.length})`}
          </button>
          <button
            onClick={() => setActiveTab('accepted')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
              activeTab === 'accepted'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {isEn ? `Accepted (${acceptedItems.length})` : `Đã chấp nhận (${acceptedItems.length})`}
          </button>
          <button
            onClick={() => setActiveTab('modified')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
              activeTab === 'modified'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {isEn ? `Modified (${modifiedItems.length})` : `Đã chỉnh sửa (${modifiedItems.length})`}
          </button>
          <button
            onClick={() => setActiveTab('rejected')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
              activeTab === 'rejected'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {isEn ? `Rejected (${rejectedItems.length})` : `Đã từ chối (${rejectedItems.length})`}
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <History className="w-4 h-4" />
            {isEn ? `Decision Log (${history.length})` : `Lịch sử đề xuất (${history.length})`}
          </button>
        </div>

        {/* Search */}
        {activeTab !== 'history' && (
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={isEn ? "Search product, SKU..." : "Tìm sản phẩm, mã SP..."}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applySearch(); } }}
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-card border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}
      </div>

      {/* Tab: History View */}
      {activeTab === 'history' ? (
        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-border bg-muted/20 flex justify-between items-center">
            <h3 className="font-bold text-sm text-foreground">
              {isEn ? 'Price Decisions Audit Log' : 'Nhật ký quyết định giá'}
            </h3>
            <span className="text-xs text-muted-foreground">
              {isEn ? 'History of accepted, rejected, and modified prices' : 'Lưu trữ các thao tác phê duyệt, từ chối, chỉnh sửa giá'}
            </span>
          </div>
          {pricingError && history.length === 0 ? (
            <ErrorState
              title={isEn ? 'Unable to load pricing history' : 'Không thể tải nhật ký quyết định giá'}
              message={pricingError}
              onRetry={() => fetchRecommendations()}
              retryLabel={isEn ? 'Retry' : 'Thử lại'}
            />
          ) : (
            <>
              {/* Mobile Card List (< 768px) */}
              <div className="md:hidden divide-y divide-border">
                {history.map((h) => (
                  <div key={h.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-sm text-foreground leading-snug">{h.productName}</div>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                        h.decision === 'accepted'
                          ? 'bg-emerald-100 text-emerald-700'
                          : h.decision === 'modified'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-red-100 text-red-700'
                      }`}>
                        {h.decision === 'accepted' ? (isEn ? 'Accepted' : 'Đã chấp nhận') : h.decision === 'modified' ? (isEn ? 'Modified' : 'Đã chỉnh sửa') : (isEn ? 'Rejected' : 'Đã từ chối')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground font-mono">{formatDateTimeVN(h.decidedAt, { isEn })}</span>
                      <div className="tabular-nums">
                        <span className="line-through text-muted-foreground mr-1.5">{formatVND(h.oldPrice)}</span>
                        <span className="font-bold text-blue-600">{formatVND(h.newPrice)}</span>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{h.decidedBy === 'Chủ shop' ? (isEn ? 'Store Owner' : 'Chủ shop') : h.decidedBy}</span>
                      {' · '}
                      <span>{formatHistoryReason(h.reason, isEn)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">{isEn ? 'Time' : 'Thời gian'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{isEn ? 'Product' : 'Sản phẩm'}</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">{isEn ? 'Old → New Price' : 'Giá cũ → Giá mới'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{isEn ? 'Decision' : 'Quyết định'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{isEn ? 'Actor' : 'Người thực hiện'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{isEn ? 'Recorded Reason' : 'Lý do ghi nhận'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.map((h) => (
                    <tr key={h.id} className="hover:bg-muted/30">
                      <td className="py-3 px-4 text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                        {formatDateTimeVN(h.decidedAt, { isEn })}
                      </td>
                      <td className="py-3 px-4 font-semibold text-foreground">{h.productName}</td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                        <span className="line-through text-muted-foreground mr-1.5">{formatVND(h.oldPrice)}</span>
                        <span className="font-bold text-blue-600">{formatVND(h.newPrice)}</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          h.decision === 'accepted'
                            ? 'bg-emerald-100 text-emerald-700'
                            : h.decision === 'modified'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-red-100 text-red-700'
                        }`}>
                          {h.decision === 'accepted' ? (isEn ? 'Accepted' : 'Đã chấp nhận') : h.decision === 'modified' ? (isEn ? 'Modified' : 'Đã chỉnh sửa') : (isEn ? 'Rejected' : 'Đã từ chối')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-foreground whitespace-nowrap">{h.decidedBy === 'Chủ shop' ? (isEn ? 'Store Owner' : 'Chủ shop') : h.decidedBy}</td>
                      <td className="py-3 px-4 text-muted-foreground max-w-xs truncate">{formatHistoryReason(h.reason, isEn)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      ) : (
        /* Recommendations List */
        <div className="space-y-4">
          {pricingError && filteredRecommendations.length > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{pricingError}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchRecommendations()}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 font-bold text-red-700 hover:bg-red-100 transition-colors shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                {isEn ? 'Retry' : 'Thử lại'}
              </button>
            </div>
          )}
          {isLoading ? (
            <div className="bg-card border border-border rounded-xl">
              <LoadingState message={isEn ? 'Loading price recommendations from system...' : 'Đang tải đề xuất giá từ hệ thống...'} />
            </div>
          ) : pricingError && filteredRecommendations.length === 0 ? (
            <div className="bg-card border border-red-200 rounded-xl">
              <ErrorState
                title={isEn ? 'Unable to load pricing recommendations' : 'Không thể tải dữ liệu gợi ý giá'}
                message={pricingError}
                onRetry={() => fetchRecommendations()}
                retryLabel={isEn ? 'Retry' : 'Thử lại'}
              />
            </div>
          ) : filteredRecommendations.length === 0 ? (
            <div className="bg-card border border-border rounded-xl p-12 text-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <Tag className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-foreground">
                {isEn ? 'No price recommendations found' : 'Không có đề xuất giá nào'}
              </h3>
              <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                {isEn
                  ? 'Currently no price change records in the system. You can trigger a new scan to recalculate the entire warehouse catalog.'
                  : 'Hiện tại chưa có đề xuất thay đổi giá nào trong hệ thống. Bạn có thể nhấn nút quét để thuật toán phân tích lại toàn bộ kho hàng hiện có.'}
              </p>
              <button
                onClick={async () => {
                  try {
                    await triggerRecalculate();
                  } catch (err) {
                    toast({ title: isEn ? 'Recalculation failed' : 'Tính toán chưa thành công', description: errorText(err), type: 'error' });
                    return;
                  }
                  toast({
                    title: isEn ? 'Analysis Complete' : 'Đã hoàn thành',
                    description: isEn ? 'Finished scanning inventory and optimal pricing.' : 'Đã quét xong tồn kho và giá bán.',
                    type: 'success'
                  });
                }}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {isEn ? 'Scan & Recalculate Now' : 'Quét & Tính toán đề xuất ngay'}
              </button>
            </div>
          ) : (
            filteredRecommendations.map((item) => {
              const isIncrease = item.action === 'INCREASE';
              const isDecrease = item.action === 'DECREASE';
              const accentClass = isIncrease
                ? 'border-l-emerald-500'
                : isDecrease
                ? 'border-l-amber-500'
                : 'border-l-slate-400';

              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-2xl border border-slate-200/90 border-l-4 ${accentClass} p-4 sm:px-5 sm:py-4 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all`}
                >
                  <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_410px_336px] 2xl:grid-cols-[minmax(0,1fr)_440px_350px] xl:items-center gap-3.5 2xl:gap-4">
                    {/* Left: Product & Action Info */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                            isIncrease
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : isDecrease
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {isIncrease ? <TrendingUp className="w-3 h-3" /> : isDecrease ? <TrendingDown className="w-3 h-3" /> : null}
                          {isIncrease
                            ? (isEn ? 'Increase price' : 'Đề xuất tăng giá')
                            : isDecrease
                            ? (isEn ? 'Decrease price' : 'Đề xuất giảm giá')
                            : (isEn ? 'Maintain price' : 'Giữ nguyên giá')}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/70">
                          {item.sku}
                        </span>
                      </div>

                      <h3 className="text-[15px] font-bold text-slate-900 leading-snug truncate" title={item.productName}>
                        {item.productName}
                      </h3>

                      <div className="text-xs text-slate-600 flex items-start gap-1.5 leading-relaxed">
                        <span className="mt-0.5 shrink-0"><StockPilotAILogo size="xs" /></span>
                        <span className="line-clamp-2">{formatPricingReason(item.reasonSummary, isEn)}</span>
                      </div>
                    </div>

                    {/* Middle: Price Metrics Box (wraps cleanly for large VND amounts) */}
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,0.85fr)] items-center bg-slate-50/80 px-3.5 2xl:px-4 py-2.5 rounded-xl border border-slate-200/80 w-full">
                      <div className="sm:pr-3 min-w-0">
                        <span className="text-[11px] text-slate-500 block mb-0.5">{isEn ? 'Price change' : 'Giá điều chỉnh'}</span>
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
                          <span className="text-xs text-slate-400 line-through whitespace-nowrap">
                            {formatVND(item.currentPrice)}
                          </span>
                          <span className="font-bold text-[15px] text-blue-600 whitespace-nowrap">
                            {formatVND(item.suggestedPrice)}
                          </span>
                        </div>
                      </div>

                      <div className="border-t sm:border-t-0 sm:border-l border-slate-200/80 pt-2 mt-2 sm:pt-0 sm:mt-0 sm:px-3 min-w-0">
                        <span className="text-[11px] text-slate-500 block mb-0.5">{isEn ? 'Difference' : 'Chênh lệch'}</span>
                        <div className={`flex flex-wrap items-baseline gap-x-1 font-bold text-xs tabular-nums ${item.priceDiff > 0 ? 'text-emerald-600' : item.priceDiff < 0 ? 'text-amber-600' : 'text-slate-700'}`}>
                          <span className="whitespace-nowrap">{item.priceDiff > 0 ? '+' : ''}{formatVND(item.priceDiff)}</span>
                          <span className="font-medium whitespace-nowrap">({item.pctDiff > 0 ? '+' : ''}{item.pctDiff}%)</span>
                        </div>
                      </div>

                      <div className="border-t sm:border-t-0 sm:border-l border-slate-200/80 pt-2 mt-2 sm:pt-0 sm:mt-0 sm:pl-3 min-w-0">
                        <span className="text-[11px] text-slate-500 block mb-0.5">{isEn ? 'Gross margin' : 'Biên lợi nhuận'}</span>
                        <span className="text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                          {item.marginBefore}% → <strong className="font-bold text-emerald-600">{item.marginAfter}%</strong>
                        </span>
                      </div>
                    </div>

                    {/* Right: Unified Action Bar */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-1.5 2xl:gap-2 shrink-0">
                      <button
                        onClick={() => setDetailModalItem(item)}
                        className="h-9 px-2.5 2xl:px-3 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-blue-600 hover:border-blue-200 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        title={isEn ? 'View price suggestion explanation' : 'Xem giải thích đề xuất giá'}
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span>{isEn ? 'Why?' : 'Vì sao?'}</span>
                      </button>

                      {item.status === 'pending' && (
                        <>
                          <button
                            onClick={() => openModifyModal(item)}
                            className="h-9 px-2.5 2xl:px-3 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? 'Edit' : 'Sửa giá'}</span>
                          </button>

                          <button
                            onClick={() => handleReject(item)}
                            className="h-9 px-2.5 2xl:px-3 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50/60 text-rose-600 hover:bg-rose-100 transition-colors inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                          >
                            {isEn ? 'Reject' : 'Từ chối'}
                          </button>

                          <button
                            onClick={() => handleAccept(item)}
                            className="h-9 px-3 2xl:px-3.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? 'Accept' : 'Chấp nhận'}</span>
                          </button>
                        </>
                      )}

                      {item.status === 'accepted' && (
                        <span className="h-9 px-3 text-xs font-bold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {isEn ? 'Applied' : 'Đã áp dụng'}
                        </span>
                      )}

                      {item.status === 'modified' && (
                        <span className="h-9 px-3 text-xs font-bold rounded-lg bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {isEn ? `Modified (${formatVND(item.finalPrice)})` : `Đã sửa (${formatVND(item.finalPrice)})`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal 1: "Vì sao?" Detail Factors Modal */}
      {detailModalItem && (() => {
        const factors = detailModalItem.factors || [];
        const isPending = detailModalItem.status === 'pending';
        const factorGroupCount = new Set(factors.map((f) => f.category).filter(Boolean)).size;
        const factorSectionTitle = factorGroupCount === 4
          ? (isEn ? '4 Core Pricing Factor Dimensions' : '4 Nhóm yếu tố định giá cốt lõi')
          : (isEn ? 'Factors Influencing Price Suggestion' : 'Các yếu tố ảnh hưởng đến đề xuất giá');

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm animate-in fade-in-0"
            data-modal-backdrop="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pricing-detail-modal-title"
            onClick={() => setDetailModalItem(null)}
          >
            <div
              className="bg-card w-full max-w-2xl rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-3 bg-muted/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="min-w-0">
                    <h3 id="pricing-detail-modal-title" className="text-base font-bold text-foreground break-words">
                      {isEn ? 'Price Suggestion Explanation' : 'Giải thích đề xuất giá'}
                    </h3>
                    <p className="text-sm text-muted-foreground whitespace-nowrap">
                      {isEn ? 'Confidence: ' : 'Độ tin cậy: '}<span className="font-semibold text-foreground">{detailModalItem.confidence}%</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModalItem(null)}
                  aria-label={isEn ? 'Close modal' : 'Đóng hộp thoại'}
                  className="min-w-11 min-h-11 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 min-w-0">
                {/* Product Price Summary */}
                <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-3">
                  <div className="min-w-0">
                    <h4 className="text-base font-bold text-foreground break-words">{detailModalItem.productName}</h4>
                    <p className="text-sm text-muted-foreground mt-0.5 break-words">{isEn ? 'SKU: ' : 'Mã SP: '}{detailModalItem.sku}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm text-muted-foreground flex items-center justify-between sm:justify-start sm:gap-2">
                        <span>{isEn ? 'Current price:' : 'Giá hiện tại:'}</span>
                        <span className="font-semibold text-foreground tabular-nums">{formatVND(detailModalItem.currentPrice)}</span>
                      </div>
                      <div className="text-sm text-muted-foreground flex items-center justify-between sm:justify-start sm:gap-2">
                        <span>{isEn ? 'Cost price:' : 'Giá vốn:'}</span>
                        <span className="font-semibold text-foreground tabular-nums">{formatVND(detailModalItem.costPrice)}</span>
                      </div>
                    </div>
                    <div className="sm:text-right space-y-1 min-w-0">
                      <span className="text-sm text-muted-foreground block">{isEn ? 'Proposed New Price' : 'Giá đề xuất mới'}</span>
                      <span className="text-xl font-bold text-blue-600 tabular-nums block">{formatVND(detailModalItem.suggestedPrice)}</span>
                      <span className="text-sm text-emerald-600 font-semibold block tabular-nums">
                        {isEn ? 'Margin: ' : 'Biên lãi trước → sau: '}{detailModalItem.marginBefore}% → {detailModalItem.marginAfter}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Pricing Factors */}
                <div className="min-w-0">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2.5">
                    {factorSectionTitle}
                  </h4>
                  {factors.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-border bg-muted/20 text-sm text-muted-foreground text-center">
                      {isEn ? 'No factor breakdown provided by the engine.' : 'Chưa có chi tiết yếu tố từ hệ thống.'}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {factors.map((f, idx) => (
                        <div
                          key={f.code || idx}
                          className="p-3.5 rounded-xl border border-border bg-card flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            {f.category && (
                              <span className="text-xs font-bold text-blue-600 block break-words">
                                {formatFactorCategory(f.category, isEn)}
                              </span>
                            )}
                            <h5 className="text-sm font-semibold text-foreground mt-0.5 break-words">
                              {formatFactorName(f.name, isEn)}
                            </h5>
                            {(f.detail || f.label) && (
                              <p className="text-sm text-muted-foreground mt-1 break-words">
                                {formatPricingReason(f.detail || f.label, isEn)}
                              </p>
                            )}
                          </div>
                          {f.impact && (
                            <span className="text-xs sm:text-sm font-bold px-2.5 py-1 rounded-lg bg-muted text-foreground self-start shrink-0 break-words max-w-full">
                              {formatFactorImpact(f.impact, isEn)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50 text-sm text-blue-900 space-y-1">
                  <span className="font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-blue-600 shrink-0" />
                    {isEn ? 'Merchant Control Guarantee:' : 'Quyền tự quyết của người dùng:'}
                  </span>
                  <p className="break-words">
                    {isEn
                      ? 'The system never forces automated price changes. You always maintain full authority to Accept, Reject, or Customize pricing.'
                      : 'Hệ thống không bao giờ tự động áp đặt giá lên gian hàng. Bạn luôn có quyền Chấp nhận, Từ chối hoặc Tự chỉnh mức giá phù hợp.'}
                  </p>
                </div>
              </div>

              <div className="p-4 border-t border-border bg-muted/30 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDetailModalItem(null)}
                  className="min-h-11 w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-semibold border border-border text-foreground hover:bg-muted cursor-pointer"
                >
                  {isEn ? 'Close' : 'Đóng'}
                </button>
                {isPending ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleAccept(detailModalItem);
                      setDetailModalItem(null);
                    }}
                    className="min-h-11 w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
                  >
                    {isEn ? 'Accept this suggestion' : 'Chấp nhận đề xuất này'}
                  </button>
                ) : (
                  <span className={`min-h-11 w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-bold border inline-flex items-center justify-center gap-1.5 ${
                    detailModalItem.status === 'accepted'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : detailModalItem.status === 'modified'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : detailModalItem.status === 'rejected'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}>
                    <CheckCircle2 className="w-4 h-4" />
                    {detailModalItem.status === 'accepted'
                      ? (isEn ? 'Already applied' : 'Đã áp dụng')
                      : detailModalItem.status === 'modified'
                      ? (isEn ? 'Price customized' : 'Đã chỉnh sửa giá')
                      : detailModalItem.status === 'rejected'
                      ? (isEn ? 'Suggestion rejected' : 'Đã từ chối đề xuất')
                      : (isEn ? 'Already handled' : 'Đã xử lý')}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal 2: Modify Price Modal */}
      {modifyModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in-0">
          <div className="bg-card w-full max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-border flex items-center justify-between bg-muted/40">
              <h3 className="text-base font-bold text-foreground">{isEn ? 'Customize Selling Price' : 'Chỉnh sửa giá bán thủ công'}</h3>
              <button onClick={() => setModifyModalItem(null)} className="p-1 rounded-lg text-muted-foreground hover:bg-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-xs text-muted-foreground">{isEn ? 'Product' : 'Sản phẩm'}</p>
                <h4 className="text-sm font-bold text-foreground">{modifyModalItem.productName}</h4>
                <div className="flex gap-4 text-xs text-muted-foreground mt-1">
                  <span>{isEn ? 'Cost price: ' : 'Giá vốn: '}<strong>{formatVND(modifyModalItem.costPrice)}</strong></span>
                  <span>{isEn ? 'Current price: ' : 'Giá hiện tại: '}<strong>{formatVND(modifyModalItem.currentPrice)}</strong></span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground block mb-1">
                  {isEn ? 'Enter custom price (VND):' : 'Nhập mức giá bạn muốn áp dụng (VND):'}
                </label>
                <input
                  type="number"
                  value={modifyPriceInput}
                  onChange={(e) => setModifyPriceInput(e.target.value)}
                  className="w-full px-3 py-2 text-base font-bold border border-border rounded-lg bg-card focus:ring-2 focus:ring-blue-500"
                />
                {(() => {
                  const costNum = Number(modifyModalItem.costPrice || 0);
                  const prevEntry = history.find(
                    (h) =>
                      h.sku &&
                      modifyModalItem.sku &&
                      h.sku === modifyModalItem.sku &&
                      Number(h.oldPrice) >= Number(modifyModalItem.minPrice || 0) &&
                      Number(h.oldPrice) !== Number(modifyModalItem.currentPrice) &&
                      (costNum <= 0 || Number(h.oldPrice) <= costNum * 11)
                  );
                  if (!prevEntry) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => setModifyPriceInput(String(prevEntry.oldPrice))}
                      className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      {isEn
                        ? `Restore previous price: ${formatVND(prevEntry.oldPrice)}`
                        : `Khôi phục giá cũ: ${formatVND(prevEntry.oldPrice)}`}
                    </button>
                  );
                })()}
              </div>

              {/* Live Simulation Box */}
              <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{isEn ? 'Estimated gross margin:' : 'Biên lợi nhuận ước tính:'}</span>
                  <span className={`font-bold ${simulatedMargin < 10 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {simulatedMargin}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{isEn ? 'Profit per unit:' : 'Lợi nhuận trên mỗi SP:'}</span>
                  <span className="font-bold text-foreground">
                    {formatVND(parsedModifyPrice - modifyModalItem.costPrice)}
                  </span>
                </div>
              </div>

              {(() => {
                const MAX_RETAIL_PRICE = 1_000_000_000;
                const costNum = Number(modifyModalItem.costPrice || 0);
                let redNote = '';
                if (parsedModifyPrice <= 0 || parsedModifyPrice > MAX_RETAIL_PRICE) {
                  redNote = isEn
                    ? 'Selling price must be between 1 đ and 1,000,000,000 đ.'
                    : 'Giá bán phải từ 1 đ đến tối đa 1.000.000.000 đ.';
                } else if (parsedModifyPrice < modifyModalItem.minPrice) {
                  redNote = isEn
                    ? `Below minimum floor ${formatVND(modifyModalItem.minPrice)} — cannot be saved.`
                    : `Mức giá này thấp hơn giá sàn ${formatVND(modifyModalItem.minPrice)} nên không lưu được.`;
                } else if (costNum > 0 && parsedModifyPrice > costNum * 11) {
                  const multiple = Math.round(parsedModifyPrice / costNum);
                  redNote = isEn
                    ? `Warning: Selling price is ~${multiple.toLocaleString('en-US')}x higher than cost — check for extra zeros.`
                    : `Cảnh báo: Giá bán cao gấp ~${multiple.toLocaleString('vi-VN')} lần giá vốn — kiểm tra tránh nhập thừa số 0.`;
                }
                if (!redNote) return null;
                return (
                  <p role="alert" className="text-xs font-semibold text-red-600">
                    {redNote}
                  </p>
                );
              })()}

              <div>
                <label className="text-xs font-semibold text-foreground block mb-1">
                  {isEn ? 'Adjustment reason (optional):' : 'Ghi chú lý do (tùy chọn):'}
                </label>
                <input
                  type="text"
                  placeholder={isEn ? "E.g.: Summer clearance promo..." : "Ví dụ: Chiến dịch xả kho hè..."}
                  value={modifyReason}
                  onChange={(e) => setModifyReason(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-border rounded-lg bg-card"
                />
              </div>
            </div>

            <div className="p-4 border-t border-border bg-muted/30 flex justify-end gap-2">
              <button
                onClick={() => setModifyModalItem(null)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-border rounded-lg text-foreground hover:bg-muted"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                onClick={handleSaveModify}
                className="px-4 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                {isEn ? 'Save New Price' : 'Lưu giá mới'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
