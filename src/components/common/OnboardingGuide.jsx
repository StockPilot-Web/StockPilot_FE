import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRight, BarChart3, Boxes, CreditCard, FileUp,
  LayoutDashboard, LifeBuoy, Package, ShieldCheck, ShoppingBag,
  ShoppingCart, Store, Users, X,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { normalizeRole } from '../../config/permissions.config';
import { useTranslation } from '../../i18n/useTranslation';

export const ONBOARDING_OPEN_EVENT = 'stockpilot-open-onboarding';
const STORAGE_BASE = 'stockpilot-onboarding';

// One step = { key, icon, path (opened by the action button), vi: [title, description, action], en: [...] }.
// `key` also picks the sidebar link to highlight (see getTargetSelector).
// `pause`: the step asks the user to fill something in on that page, so its action button hides the
// guide (instead of covering the form) and the guide resumes at the next step on the next visit.
const step = (key, icon, path, vi, en, opts = {}) => ({ key, icon, path, vi, en, pause: Boolean(opts.pause) });

const ROLE_COPY = {
  store_owner: {
    // Bumped when the owner guide changed: owners who finished the old tour see the setup order once.
    version: 'v2',
    title: 'Thiết lập cửa hàng trong vài bước',
    subtitle: 'Làm theo thứ tự dưới đây để bắt đầu bán hàng: kết nối nhận tiền, thêm sản phẩm, nhập tồn kho rồi mới bán.',
    titleEn: 'Set up your store in a few steps',
    subtitleEn: 'Follow this order to start selling: connect payments, add products, enter stock, then sell.',
    steps: [
      step('payment', CreditCard, '/settings?tab=payment',
        ['Bước đầu tiên: kết nối nhận chuyển khoản', 'Vào Cài đặt → Thanh toán, nhập Client ID, API Key và Checksum Key của tài khoản PayOS rồi bấm Kiểm tra kết nối. Có bước này khách mới quét được mã VietQR để chuyển khoản tại POS; chưa kết nối thì POS chỉ thu tiền mặt.', 'Mở Cài đặt thanh toán'],
        ['First: connect bank transfers', 'Open Settings → Payment, enter your PayOS Client ID, API Key and Checksum Key, then press Test connection. Customers can only pay by scanning a VietQR code at the POS after this; until then the POS takes cash only.', 'Open payment settings'],
        { pause: true }),
      step('products', Package, '/products',
        ['Thêm sản phẩm', 'Tạo sản phẩm với tên, danh mục, mã SKU, giá vốn và giá bán. POS chỉ bán được những sản phẩm đã có ở đây.', 'Mở Sản phẩm'],
        ['Add products', 'Create products with name, category, SKU, cost price and selling price. The POS can only sell products listed here.', 'Open Products']),
      step('import', FileUp, '/import',
        ['Nhập từ Excel/CSV (không bắt buộc)', 'Đã có danh sách sản phẩm hoặc lịch sử bán hàng trong file? Tải lên, xem trước các dòng lỗi rồi mới ghi vào hệ thống, nhanh hơn nhập tay.', 'Mở Nhập dữ liệu'],
        ['Import from Excel/CSV (optional)', 'Already have products or sales history in a file? Upload it, review the rows with errors, then save. Faster than typing them in.', 'Open Data Import']),
      step('inventory', Boxes, '/inventory',
        ['Nhập tồn kho ban đầu', 'Dùng Nhập kho để ghi số lượng đang có của từng sản phẩm. Sản phẩm tồn bằng 0 sẽ không bán được ở POS. Xuất kho, điều chỉnh và kiểm kê định kỳ cũng làm ở đây.', 'Mở Quản lý kho'],
        ['Enter opening stock', 'Use Receive stock to record how many of each product you have. Products with zero stock cannot be sold at the POS. Issues, adjustments and stocktakes are done here too.', 'Open Inventory']),
      step('staff', Users, '/staff',
        ['Tạo tài khoản nhân viên', 'Cấp tài khoản cho nhân viên bán hàng và kho. Nhân viên bán được ở POS, làm việc kho, nhưng không xem giá vốn và không sửa giá bán.', 'Mở Nhân viên'],
        ['Create staff accounts', 'Give sales and warehouse staff their own accounts. Staff can sell at the POS and do warehouse work, but cannot see cost prices or change selling prices.', 'Open Staff']),
      step('pos', ShoppingBag, '/pos',
        ['Bán hàng tại POS', 'Bấm hoặc quét mã để thêm sản phẩm vào giỏ, bấm Thanh toán, chọn Tiền mặt hoặc Chuyển khoản VietQR rồi hoàn tất. Tồn kho và doanh thu được cập nhật ngay.', 'Mở POS'],
        ['Sell at the POS', 'Tap or scan products into the cart, press Checkout, choose Cash or VietQR transfer, and complete the sale. Stock and revenue update immediately.', 'Open POS']),
      step('orders', ShoppingCart, '/orders',
        ['Đơn hàng', 'Tra cứu đơn đã bán, xem chi tiết, theo dõi trạng thái và xử lý hủy hoặc trả hàng khi cần.', 'Mở Đơn hàng'],
        ['Orders', 'Look up past sales, see details, follow their status and handle cancellations or returns.', 'Open Orders']),
      step('decision', AlertTriangle, '/alerts',
        ['Cảnh báo và gợi ý giá', 'Hệ thống cảnh báo hàng sắp hết, tồn lâu và gợi ý giá bán; bạn là người quyết định có áp dụng hay không. Báo cáo và trợ lý Pilot AI nằm trong cùng nhóm.', 'Mở Cảnh báo rủi ro'],
        ['Alerts and price suggestions', 'The system flags low and slow-moving stock and suggests selling prices; you decide whether to apply them. Reports and the Pilot AI assistant are in the same group.', 'Open Risk Alerts']),
      step('dashboard', LayoutDashboard, '/dashboard',
        ['Theo dõi hằng ngày', 'Mở Tổng quan mỗi ngày để xem doanh thu, lợi nhuận, đơn hàng và những việc cần xử lý.', 'Mở Tổng quan'],
        ['Check in daily', 'Open the Dashboard each day for revenue, profit, orders and what needs your attention.', 'Open Dashboard']),
      step('support', LifeBuoy, '/support',
        ['Cần trợ giúp?', 'Tạo phiếu hỗ trợ để đội StockPilot tiếp nhận và phản hồi. Có thể mở lại hướng dẫn này bất cứ lúc nào trong mục Trợ giúp.', 'Mở Hỗ trợ'],
        ['Need help?', 'Open a support ticket and the StockPilot team will respond. You can reopen this guide any time from Help.', 'Open Support']),
    ],
  },
  warehouse_staff: {
    version: 'v2',
    title: 'Chào mừng bạn đến với StockPilot',
    subtitle: 'Đây là các màn hình bạn sẽ dùng hằng ngày tại quầy POS và trong kho.',
    titleEn: 'Welcome to StockPilot',
    subtitleEn: 'These are the screens you will use every day at the POS and in the warehouse.',
    steps: [
      step('pos', ShoppingBag, '/pos',
        ['Bán hàng tại POS', 'Bấm hoặc quét mã để thêm sản phẩm vào giỏ, bấm Thanh toán, chọn Tiền mặt hoặc Chuyển khoản VietQR. Chuyển khoản chỉ dùng được khi chủ cửa hàng đã kết nối PayOS; nếu chưa, hãy thu tiền mặt và báo chủ cửa hàng.', 'Mở POS'],
        ['Sell at the POS', 'Tap or scan products into the cart, press Checkout, choose Cash or VietQR transfer. Transfers only work once the owner has connected PayOS; until then take cash and let the owner know.', 'Open POS']),
      step('inventory', Boxes, '/inventory',
        ['Quản lý kho', 'Nhập kho khi hàng về, xuất kho khi hàng hỏng hoặc chuyển đi, và nhập số đếm thực tế ở Phiên kiểm kê để hệ thống tự tính chênh lệch.', 'Mở Quản lý kho'],
        ['Inventory', 'Receive stock when goods arrive, issue stock for damage or transfers, and enter physical counts in Stocktake so the system works out the difference.', 'Open Inventory']),
      step('products', Package, '/products',
        ['Tra cứu sản phẩm', 'Xem thông tin sản phẩm, mã SKU và tồn kho. Giá vốn được ẩn và chỉ chủ cửa hàng sửa được giá bán.', 'Mở Sản phẩm'],
        ['Look up products', 'See product details, SKUs and stock. Cost prices are hidden and only the owner can change selling prices.', 'Open Products']),
      step('orders', ShoppingCart, '/orders',
        ['Đơn hàng', 'Tra cứu các đơn đã bán và theo dõi trạng thái đơn.', 'Mở Đơn hàng'],
        ['Orders', 'Look up past sales and follow their status.', 'Open Orders']),
      step('dashboard', LayoutDashboard, '/dashboard',
        ['Tổng quan', 'Xem nhanh việc cần làm trong ngày, như hàng sắp hết cần nhập thêm.', 'Mở Tổng quan'],
        ['Dashboard', 'See what needs doing today, such as products running low.', 'Open Dashboard']),
      step('support', LifeBuoy, '/support',
        ['Cần trợ giúp?', 'Gửi phiếu hỗ trợ khi gặp sự cố. Có thể mở lại hướng dẫn này trong mục Trợ giúp.', 'Mở Hỗ trợ'],
        ['Need help?', 'Send a support ticket when something goes wrong. You can reopen this guide from Help.', 'Open Support']),
    ],
  },
  admin: {
    version: 'v1',
    title: 'Chào mừng đến khu quản trị StockPilot',
    subtitle: 'Nắm nhanh các khu vực vận hành nền tảng và hỗ trợ cửa hàng.',
    titleEn: 'Welcome to StockPilot Administration',
    subtitleEn: 'Get familiar with platform operations and store support areas.',
    steps: [
      step('dashboard', LayoutDashboard, '/dashboard', ['Tổng quan', 'Theo dõi bức tranh tổng thể của nền tảng.', 'Mở Tổng quan'], ['Dashboard', 'Follow the overall picture of the platform.', 'Open Dashboard']),
      step('users', Users, '/admin/users', ['Người dùng & Quyền', 'Quản lý tài khoản, vai trò và trạng thái truy cập.', 'Mở Người dùng'], ['Users & permissions', 'Manage accounts, roles and access status.', 'Open Users']),
      step('stores', Store, '/admin/stores', ['Cửa hàng', 'Theo dõi cửa hàng và trạng thái hoạt động ở cấp nền tảng.', 'Mở Cửa hàng'], ['Stores', 'Monitor stores and their platform-level activity status.', 'Open Stores']),
      step('support', LifeBuoy, '/admin/support', ['Hỗ trợ khách hàng', 'Tiếp nhận và xử lý các yêu cầu hỗ trợ từ cửa hàng.', 'Mở Hỗ trợ'], ['Customer support', 'Receive and handle support requests from stores.', 'Open Support']),
      step('leads', Users, '/admin/leads', ['Khách hàng tiềm năng', 'Theo dõi lead và lịch sử chăm sóc khách hàng.', 'Mở Khách hàng tiềm năng'], ['Leads', 'Track leads and customer care history.', 'Open Leads']),
      step('system', ShieldCheck, '/admin/system', ['Hệ thống & AI', 'Kiểm tra cấu hình và trạng thái các dịch vụ nền tảng.', 'Mở Hệ thống'], ['System & AI', 'Check platform configuration and service status.', 'Open System']),
      step('ops', BarChart3, '/admin/ops', ['Vận hành nền tảng', 'Theo dõi các tác vụ và tình trạng vận hành.', 'Mở Vận hành'], ['Platform operations', 'Monitor platform operations and background tasks.', 'Open Operations']),
      step('security', ShieldCheck, '/admin/security', ['Bảo mật & Kiểm soát', 'Rà soát đăng nhập bất thường và nhật ký kiểm soát.', 'Mở Bảo mật'], ['Security & controls', 'Review unusual logins and control/audit information.', 'Open Security']),
    ],
  },
};

function getStorageKey(user, role, version = 'v1') {
  const userId = user?.id || user?.email || 'unknown-user';
  const storeId = user?.storeId || 'platform';
  // "stockpilot-onboarding-v1:..." is the original key, so admins are not shown the (unchanged) tour again.
  return `${STORAGE_BASE}-${version}:${role}:${storeId}:${userId}`;
}

function readCompleted(key) {
  try {
    return window.localStorage.getItem(key) === 'completed';
  } catch {
    return false;
  }
}

function writeCompleted(key) {
  try {
    window.localStorage.setItem(key, 'completed');
  } catch {
    // Onboarding vẫn phải dùng được ở chế độ riêng tư; chỉ mất trạng thái lưu lại.
  }
}

// A paused guide is stored as "step:<index>" and reopens there.
function readResumeStep(key) {
  try {
    const match = /^step:(\d+)$/.exec(window.localStorage.getItem(key) || '');
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

function writeResumeStep(key, index) {
  try {
    window.localStorage.setItem(key, `step:${index}`);
  } catch {
    // Không lưu được thì lần sau hướng dẫn bắt đầu lại từ bước 1.
  }
}

function getTargetSelector(key) {
  const paths = {
    dashboard: '/dashboard', products: '/products', import: '/import', pos: '/pos', orders: '/orders',
    inventory: '/inventory', decision: '/alerts', settings: '/settings', payment: '/settings', staff: '/staff', support: '/support',
    users: '/admin/users', stores: '/admin/stores', leads: '/admin/leads', system: '/admin/system',
    ops: '/admin/ops', security: '/admin/security',
  };
  const path = paths[key];
  return path ? `a[href="${path}"]` : null;
}

export function OnboardingGuide() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const role = normalizeRole(user?.role);
  const content = ROLE_COPY[role] || ROLE_COPY.warehouse_staff;
  const steps = useMemo(() => content.steps, [content]);
  const storageKey = user ? getStorageKey(user, role, content.version) : '';
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const closeRef = useRef(null);
  const current = steps[stepIndex];
  const targetSelector = getTargetSelector(current?.key);

  useEffect(() => {
    if (!user || !storageKey) return;
    setStepIndex(Math.min(readResumeStep(storageKey), steps.length - 1));
    setOpen(!readCompleted(storageKey));
  }, [storageKey, user, steps.length]);

  useEffect(() => {
    const reopen = () => {
      setStepIndex(0);
      setOpen(true);
    };
    window.addEventListener(ONBOARDING_OPEN_EVENT, reopen);
    return () => window.removeEventListener(ONBOARDING_OPEN_EVENT, reopen);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        writeCompleted(storageKey);
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, storageKey]);

  useLayoutEffect(() => {
    if (!open || !targetSelector) {
      setTargetRect(null);
      return undefined;
    }

    const target = document.querySelector(targetSelector);
    const box = target?.getBoundingClientRect();
    // On phones the sidebar link is off-screen (menu closed): no spotlight, just the card.
    if (!target || !box || box.width === 0 || box.height === 0 || box.right <= 0 || box.left >= window.innerWidth) {
      setTargetRect(null);
      return undefined;
    }

    target.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    let frame = window.requestAnimationFrame(() => {});
    const measure = () => {
      const rect = target.getBoundingClientRect();
      setTargetRect({ top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height });
    };
    const scheduleMeasure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    scheduleMeasure();
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
    };
  }, [open, targetSelector]);

  if (!open || !user || steps.length === 0) return null;

  const { icon: Icon, path } = current;
  const [title, description, actionLabel] = isEn ? current.en : current.vi;
  const intro = isEn ? content.subtitleEn : content.subtitle;
  const finish = () => {
    writeCompleted(storageKey);
    setOpen(false);
  };
  const next = () => {
    if (stepIndex === steps.length - 1) {
      finish();
      return;
    }
    setStepIndex((value) => value + 1);
  };
  const openCurrentPage = () => {
    navigate(path);
    if (current.pause && stepIndex < steps.length - 1) {
      writeResumeStep(storageKey, stepIndex + 1);
      setOpen(false);
      return;
    }
    next();
  };

  const isSmallScreen = window.innerWidth < 768;
  const popoverWidth = 360;
  const popoverStyle = isSmallScreen
    ? { left: 16, right: 16, bottom: 16 }
    : {
        width: popoverWidth,
        top: targetRect ? Math.min(Math.max(16, targetRect.top - 10), window.innerHeight - 400) : '50%',
        left: targetRect && targetRect.right + 20 + popoverWidth <= window.innerWidth - 16
          ? targetRect.right + 20
          : targetRect
          ? Math.max(16, targetRect.left - popoverWidth - 20)
          : '50%',
        transform: targetRect ? undefined : 'translate(-50%, -50%)',
      };

  return createPortal(
    <div className="fixed inset-0 z-[80]" role="presentation">
      {!targetRect && <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" />}
      {targetRect && (
        <div
          className="pointer-events-none fixed rounded-lg border-2 border-blue-500 ring-4 ring-blue-400/30 transition-all duration-200"
          style={{
            top: Math.max(4, targetRect.top - 8),
            left: Math.max(4, targetRect.left - 8),
            width: targetRect.width + 16,
            height: targetRect.height + 16,
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.62)',
          }}
          aria-hidden="true"
        />
      )}
      <div
        className="fixed overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        style={popoverStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        aria-describedby="onboarding-description"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-blue-50 to-white px-5 py-4">
          <div className="flex min-w-0 gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-blue-600">
                {isEn ? `Step ${stepIndex + 1} of ${steps.length}` : `Bước ${stepIndex + 1}/${steps.length}`}
              </p>
              <h2 id="onboarding-title" className="text-base font-bold text-slate-900">
                {title}
              </h2>
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={finish} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500" aria-label={isEn ? 'Close onboarding' : 'Đóng hướng dẫn'} title={isEn ? 'Close onboarding' : 'Đóng hướng dẫn'}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <div className="mb-4 flex items-center gap-1" aria-label={isEn ? 'Onboarding progress' : 'Tiến độ hướng dẫn'}>
            {steps.map((item, index) => (
              <button key={item.key} type="button" onClick={() => setStepIndex(index)} className={`h-1.5 flex-1 rounded-full transition ${index <= stepIndex ? 'bg-blue-600' : 'bg-slate-200'}`} aria-label={isEn ? `Go to step ${index + 1}` : `Đến bước ${index + 1}`} />
            ))}
          </div>
          {stepIndex === 0 && intro && (
            <p className="mb-2 text-xs font-medium text-blue-700">{intro}</p>
          )}
          <p id="onboarding-description" className="text-sm leading-6 text-slate-600">
            {description}
          </p>
          <button type="button" onClick={openCurrentPage} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
            {actionLabel}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
          <button type="button" onClick={finish} className="min-h-11 whitespace-nowrap text-sm font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-500">
            {isEn ? 'Skip' : 'Bỏ qua'}
          </button>
          <div className="flex items-center gap-2">
            {/* Phones: Back is icon-only so the row stays on one line. */}
            <button type="button" onClick={() => setStepIndex((value) => Math.max(0, value - 1))} disabled={stepIndex === 0} aria-label={isEn ? 'Back' : 'Quay lại'} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-blue-500">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{isEn ? 'Back' : 'Quay lại'}</span>
            </button>
            <button type="button" onClick={next} className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
              {stepIndex === steps.length - 1 ? (isEn ? 'Finish' : 'Hoàn tất') : (isEn ? 'Next' : 'Tiếp theo')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default OnboardingGuide;
