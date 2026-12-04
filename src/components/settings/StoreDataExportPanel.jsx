import React, { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { useToast } from '../common/Toast';
import { apiDownloadStoreDataExport } from '../../services/storeDataService';

const INCLUDED = {
  vi: ['Hàng hóa: mã, tên, nhóm, giá bán, giá vốn, tồn kho', 'Tồn kho theo từng kho', 'Đơn hàng và chi tiết bán hàng (đơn hoàn thành)', 'Trả hàng, thanh toán', 'Lịch sử biến động kho', 'Danh sách nhân viên (không có mật khẩu)'],
  en: ['Products: code, name, category, price, cost, stock', 'Stock by warehouse', 'Orders and sales lines (completed orders)', 'Returns and payments', 'Stock movement history', 'Staff list (no passwords)'],
};
const EXCLUDED = {
  vi: ['Mật khẩu và phiên đăng nhập', 'Khóa kết nối cổng thanh toán PayOS', 'Nội dung trò chuyện với Trợ lý AI'],
  en: ['Passwords and login sessions', 'PayOS gateway credentials', 'AI assistant conversations'],
};

/**
 * Tab "Dữ liệu" trong Cài đặt của chủ cửa hàng: tải bản sao dữ liệu cửa hàng (Excel/JSON).
 * Dùng các class `st-*` sẵn có của SettingsPage để đồng bộ giao diện.
 */
export function StoreDataExportPanel({ isEn = false }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(null) // null | 'xlsx' | 'json';
  const lang = isEn ? 'en' : 'vi';

  const download = async (format) => {
    setLoading(format);
    try {
      const fileName = await apiDownloadStoreDataExport(format);
      toast({ type: 'success', title: isEn ? 'Export ready' : 'Đã tải dữ liệu', message: fileName });
    } catch (err) {
      toast({
        type: 'error',
        title: isEn ? 'Export failed' : 'Không xuất được dữ liệu',
        message: err?.response?.data?.error?.message || (isEn ? 'Please try again later.' : 'Vui lòng thử lại sau.'),
      });
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="st-fade" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="st-card" style={{ padding: 22 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb', flexShrink: 0 }}>
            <FileSpreadsheet size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="st-section-title">{isEn ? 'Download a copy of your store data' : 'Tải bản sao dữ liệu cửa hàng'}</div>
            <div className="st-section-desc" style={{ marginTop: 4 }}>
              {isEn
                ? 'An Excel file that opens in Excel or Google Sheets, one sheet per data type. Use it for archiving, reconciliation or sending to your accountant. The Products and Sales sheets can be re-imported into StockPilot under Import data. Up to 50,000 rows per sheet.'
                : 'File Excel mở được bằng Excel/Google Sheets, mỗi loại dữ liệu một sheet. Dùng để lưu trữ, đối soát, gửi kế toán. Sheet Hàng hóa và Bán hàng có thể nhập lại vào StockPilot tại Nhập dữ liệu. Tối đa 50.000 dòng mỗi sheet.'}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
            <button type="button" className="st-btn-primary" onClick={() => download('xlsx')} disabled={!!loading} aria-busy={loading === 'xlsx'}>
              {loading === 'xlsx' ? <Loader2 size={14} className="st-spinning" /> : <Download size={14} />}
              {loading === 'xlsx' ? (isEn ? 'Preparing…' : 'Đang chuẩn bị…') : isEn ? 'Download Excel file (.xlsx)' : 'Tải file Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={() => download('json')}
              disabled={!!loading}
              aria-busy={loading === 'json'}
              style={{ background: 'none', border: 'none', padding: 0, fontSize: 12, color: '#64748b', textDecoration: 'underline', cursor: loading ? 'not-allowed' : 'pointer' }}
            >
              {loading === 'json' ? (isEn ? 'Preparing…' : 'Đang chuẩn bị…') : isEn ? 'JSON version (for technical use / system migration)' : 'Bản JSON (cho kỹ thuật / chuyển hệ thống)'}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginTop: 20 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>{isEn ? 'Included' : 'Bao gồm'}</div>
            {INCLUDED[lang].map((t) => (
              <div key={t} style={{ display: 'flex', gap: 8, fontSize: 12.5, color: '#334155', marginBottom: 6 }}>
                <CheckCircle2 size={14} style={{ color: '#059669', flexShrink: 0, marginTop: 2 }} /> {t}
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>{isEn ? 'Never included' : 'Không bao giờ xuất'}</div>
            {EXCLUDED[lang].map((t) => (
              <div key={t} style={{ display: 'flex', gap: 8, fontSize: 12.5, color: '#334155', marginBottom: 6 }}>
                <XCircle size={14} style={{ color: '#94a3b8', flexShrink: 0, marginTop: 2 }} /> {t}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="st-info-box" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <ShieldCheck size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          {isEn
            ? 'File contains cost prices and customer phone numbers — store it securely. Each export is recorded in the audit log; limited to 5 exports per hour (shared by Excel and JSON).'
            : 'File có giá vốn và số điện thoại khách hàng — hãy lưu ở nơi an toàn. Mỗi lần xuất đều được ghi nhật ký; tối đa 5 lần mỗi giờ (tính chung cho cả Excel và JSON).'}
        </span>
      </div>
    </div>
  );
}

export default StoreDataExportPanel;
