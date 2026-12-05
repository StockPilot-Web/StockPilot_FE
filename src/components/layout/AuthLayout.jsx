import { Outlet, Navigate, Link } from 'react-router-dom';
import { ArrowLeft, Package, Boxes, AlertTriangle, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { useAuthStore } from '../store/authStore';

/** Compact collapsible benefits & security footer shown below auth forms on mobile (< 768px). */
export function MobileAuthFooter({ isEn }) {
  const [open, setOpen] = useState(false);
  const items = [
    { icon: Package, text: isEn ? 'Product management' : 'Quản lý sản phẩm' },
    { icon: Boxes, text: isEn ? 'Inventory tracking' : 'Theo dõi tồn kho' },
    { icon: AlertTriangle, text: isEn ? 'Smart alerts' : 'Cảnh báo thông minh' },
  ];

  return (
    <div className="md:hidden mt-6 pt-4 border-t border-slate-100 space-y-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full min-h-11 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer transition-colors"
      >
        <span>{isEn ? 'Key StockPilot features' : 'Tính năng nổi bật'}</span>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="grid grid-cols-1 gap-2">
          {items.map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-blue-50/50 border border-blue-100 text-xs font-semibold text-slate-700">
              <Icon className="w-4 h-4 text-blue-600 shrink-0" />
              <span>{text}</span>
            </div>
          ))}
        </div>
      )}

      <p className="text-center text-[11px] font-medium text-slate-400">
        {isEn
          ? 'SSL Encrypted • AI suggestions only, owners hold full control'
          : 'Bảo mật SSL • Hệ thống chỉ gợi ý, chủ shop toàn quyền quyết định'}
      </p>
    </div>
  );
}

export function AuthLayout() {
  const { language, toggleLanguage } = useTranslation();
  const { user, token, isHydrated } = useAuthStore();

  // Nếu đã đăng nhập, tự động chuyển về /dashboard
  if (isHydrated && user && token) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-linear-to-br from-[#dbeafe] via-[#eff6ff] to-[#e0e7ff] flex flex-col items-center md:justify-center px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:p-6 lg:p-8 relative overflow-x-hidden">
      {/* Floating Ambient Glowing Orbs matching StockPilot brand */}
      <div className="absolute -top-28 -left-28 w-[520px] h-[520px] bg-sky-400/30 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute -bottom-36 -right-36 w-[560px] h-[560px] bg-indigo-500/25 rounded-full blur-[110px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[450px] bg-blue-300/20 rounded-full blur-[120px] pointer-events-none" />

      {/* Compact Top Bar on Mobile, Floating Corners on Desktop */}
      <div className="relative z-20 w-full max-w-[960px] flex items-center justify-between gap-2 mb-3 md:mb-0 md:absolute md:top-5 md:inset-x-0 md:px-6 md:max-w-none">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-full bg-white/85 backdrop-blur-md border border-slate-200 text-xs font-bold text-slate-700 hover:text-blue-600 hover:border-blue-300 transition-all shadow-2xs shrink-0"
          title={language === 'en' ? 'Back to Landing Page' : 'Quay lại Trang chủ'}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{language === 'en' ? 'Home' : 'Trang chủ'}</span>
        </Link>

        {/* Compact Brand Identity on Mobile (< md) */}
        <div className="flex md:hidden items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
              <line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
          </div>
          <div className="min-w-0 leading-tight">
            <p className="text-xs font-black text-slate-900 truncate">StockPilot</p>
            <p className="hidden min-[400px]:block text-[10px] font-medium text-slate-500 truncate">Smart Decision Support</p>
          </div>
        </div>

        {/* Segmented Language Switcher */}
        <div
          onClick={toggleLanguage}
          className="relative flex items-center p-1 min-h-11 rounded-full bg-white/85 backdrop-blur-md border border-slate-200 hover:border-slate-300 cursor-pointer select-none transition-colors shadow-2xs shrink-0"
          title={language === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleLanguage(); } }}
        >
          <div
            className={`absolute top-1 bottom-1 w-8 rounded-full bg-blue-600 shadow-xs transition-transform duration-300 ease-out ${
              language === 'en' ? 'translate-x-8' : 'translate-x-0'
            }`}
          />
          <span
            className={`relative z-10 w-8 py-1.5 text-center text-xs font-bold transition-colors duration-200 ${
              language === 'vi' ? 'text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            VI
          </span>
          <span
            className={`relative z-10 w-8 py-1.5 text-center text-xs font-bold transition-colors duration-200 ${
              language === 'en' ? 'text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            EN
          </span>
        </div>
      </div>

      {/* Centered Floating Card Container */}
      <div className="relative z-10 w-full max-w-[960px] mx-auto animate-in fade-in duration-300">
        <Outlet />
      </div>
    </div>
  );
}

