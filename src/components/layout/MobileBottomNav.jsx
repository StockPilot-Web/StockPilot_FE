import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Boxes,
  ShoppingCart,
  Users,
  Store,
  LifeBuoy,
  ShieldCheck,
  LayoutGrid,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { useTranslation } from '../../i18n/useTranslation';
import { normalizeRole } from '../../config/permissions.config';
import { cn } from '../lib/utils';

export function MobileBottomNav() {
  const location = useLocation();
  const { user } = useAuthStore();
  const { setSidebarMobileOpen } = useUIStore();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const role = normalizeRole(user?.role);

  const itemsByRole = {
    store_owner: [
      { href: '/dashboard', label: isEn ? 'Home' : 'Tổng quan', icon: LayoutDashboard },
      { href: '/products', label: isEn ? 'Products' : 'Sản phẩm', icon: Package },
      { href: '/pos', label: 'POS', icon: ShoppingBag, featured: true },
      { href: '/inventory', label: isEn ? 'Stock' : 'Kho', icon: Boxes },
    ],
    warehouse_staff: [
      { href: '/dashboard', label: isEn ? 'Home' : 'Tổng quan', icon: LayoutDashboard },
      { href: '/inventory', label: isEn ? 'Stock' : 'Kho', icon: Boxes },
      { href: '/pos', label: 'POS', icon: ShoppingBag, featured: true },
      { href: '/orders', label: isEn ? 'Orders' : 'Đơn hàng', icon: ShoppingCart },
    ],
    admin: [
      { href: '/admin/users', label: isEn ? 'Users' : 'Người dùng', icon: Users },
      { href: '/admin/support', label: isEn ? 'Support' : 'Hỗ trợ', icon: LifeBuoy },
      { href: '/admin/stores', label: isEn ? 'Stores' : 'Cửa hàng', icon: Store, featured: true },
      { href: '/admin/security', label: isEn ? 'Security' : 'Bảo mật', icon: ShieldCheck },
    ],
  };

  const tabs = itemsByRole[role] || itemsByRole.store_owner;
  const firstTwo = tabs.slice(0, 2);
  const centerTab = tabs[2];
  const fourthTab = tabs[3];

  const renderRegularTab = (tab) => {
    const Icon = tab.icon;
    const isActive =
      location.pathname === tab.href ||
      (tab.href !== '/' && location.pathname.startsWith(`${tab.href}/`));
    return (
      <Link
        key={tab.href}
        to={tab.href}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'relative flex flex-col items-center justify-center gap-0.5 min-h-14 px-1 py-1.5 text-[11px] font-semibold transition-colors select-none',
          isActive ? 'text-blue-600' : 'text-slate-500 hover:text-slate-800'
        )}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-blue-600"
          />
        )}
        <Icon className={cn('w-5 h-5 shrink-0', isActive && 'stroke-[2.3]')} />
        <span className="truncate max-w-full leading-tight">{tab.label}</span>
      </Link>
    );
  };

  const CenterIcon = centerTab.icon;
  const isCenterActive =
    location.pathname === centerTab.href ||
    (centerTab.href !== '/' && location.pathname.startsWith(`${centerTab.href}/`));

  return (
    <nav
      aria-label={isEn ? 'Mobile navigation' : 'Điều hướng di động'}
      className="fixed inset-x-0 bottom-0 z-30 lg:hidden overflow-visible bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_20px_-4px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-5 items-end max-w-lg mx-auto overflow-visible">
        {firstTwo.map(renderRegularTab)}

        {/* Center raised ZaloPay-style action button */}
        <Link
          key={centerTab.href}
          to={centerTab.href}
          aria-current={isCenterActive ? 'page' : undefined}
          className="relative flex flex-col items-center justify-end gap-0.5 min-h-14 px-1 pb-1.5 text-[11px] font-bold select-none group"
        >
          <span
            className={cn(
              '-mt-5 w-12 h-12 rounded-full flex items-center justify-center text-white ring-4 ring-white transition-all duration-200 group-active:scale-95',
              isCenterActive
                ? 'bg-linear-to-br from-blue-600 to-indigo-700 shadow-[0_8px_20px_-2px_rgba(37,99,235,0.55)] scale-105'
                : 'bg-linear-to-br from-blue-500 to-blue-600 shadow-[0_6px_16px_-2px_rgba(37,99,235,0.4)]'
            )}
          >
            <CenterIcon className="w-5 h-5 stroke-[2.2]" />
          </span>
          <span className={cn('truncate max-w-full leading-tight', isCenterActive ? 'text-blue-600' : 'text-slate-600')}>
            {centerTab.label}
          </span>
        </Link>

        {renderRegularTab(fourthTab)}

        <button
          type="button"
          onClick={() => setSidebarMobileOpen(true)}
          aria-label={isEn ? 'More pages' : 'Mở thêm trang'}
          className="flex flex-col items-center justify-center gap-0.5 min-h-14 px-1 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 transition-colors select-none cursor-pointer"
        >
          <LayoutGrid className="w-5 h-5 shrink-0" />
          <span className="truncate max-w-full leading-tight">{isEn ? 'More' : 'Thêm'}</span>
        </button>
      </div>
    </nav>
  );
}
