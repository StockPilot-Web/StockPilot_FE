import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { usePayosStatus, PAYMENT_SETTINGS_PATH } from '../../hooks/usePayosStatus';

/**
 * Owner-only reminder until the store can take VietQR bank transfers (PayOS connected and on).
 * Cash sales work without it, so this is a reminder, not a block.
 */
export function PaymentSetupNotice({ enabled, isEn }) {
  const { known, ready, reason } = usePayosStatus(enabled);
  if (!enabled || !known || ready) return null;

  const message = reason === 'inactive'
    ? (isEn ? 'Bank transfer (VietQR PayOS) is switched off, so the POS can only take cash.' : 'Nhận chuyển khoản (VietQR PayOS) đang tắt, POS chỉ thu được tiền mặt.')
    : reason === 'needs_reentry'
      ? (isEn ? 'Your PayOS keys need to be re-entered before customers can pay by transfer.' : 'Cần nhập lại khóa PayOS thì khách mới chuyển khoản được.')
      : (isEn ? 'Bank transfer is not set up yet: connect PayOS so customers can pay by scanning a VietQR code. Until then the POS takes cash only.' : 'Chưa kết nối nhận chuyển khoản: hãy kết nối PayOS để khách quét mã VietQR thanh toán. Hiện POS chỉ thu được tiền mặt.');

  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
        <p className="text-sm text-amber-900">{message}</p>
      </div>
      <Link
        to={PAYMENT_SETTINGS_PATH}
        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      >
        {isEn ? 'Set up payment' : 'Cấu hình thanh toán'}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
