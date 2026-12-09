import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { initSyncBusListener } from '../../lib/syncBus';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileBottomNav } from './MobileBottomNav';
import { PlatformAnnouncement } from './PlatformAnnouncement';
import { AIChatBox } from '../common/AIChatBox';
import { OnboardingGuide } from '../common/OnboardingGuide';
import { useUIStore } from '../store/uiStore';
import { useAuthStore } from '../store/authStore';
import { normalizeRole, canUseAiAssistant } from '../../config/permissions.config';
import { cn } from '../lib/utils';

export function MainLayout() {
  const { sidebarCollapsed } = useUIStore();
  const { user } = useAuthStore();
  const isAdmin = normalizeRole(user?.role) === 'admin';
  const location = useLocation();
  const isAIAssistant = location.pathname.startsWith('/ai-assistant');
  const isPosPage = location.pathname.startsWith('/pos');
  const canUseAi = canUseAiAssistant(user?.role);

  useEffect(() => {
    return initSyncBusListener();
  }, []);

  return (
    <div
      style={isAIAssistant ? { height: '100dvh' } : undefined}
      className={cn(
        'font-sans transition-colors duration-200',
        isAIAssistant
          ? 'h-dvh overflow-hidden flex flex-col'
          : isPosPage
          ? 'min-h-screen lg:h-dvh lg:overflow-hidden flex flex-col'
          : 'min-h-screen flex flex-col',
        isAdmin
          ? 'admin-ui bg-[#F7F8FA] text-[#475569]'
          : 'bg-linear-to-br from-[#f0f6ff] via-[#f8fafc] to-[#eef4ff] text-foreground'
      )}
    >
      <Sidebar />

      <div
        className={cn(
          'flex-1 flex flex-col transition-all duration-200 ease-in-out min-h-0 w-full min-w-0 max-w-full overflow-x-hidden',
          isAIAssistant && 'h-full overflow-hidden',
          isPosPage && 'lg:h-full lg:overflow-hidden',
          sidebarCollapsed ? 'lg:pl-18' : 'lg:pl-64'
        )}
      >
        <Topbar />
        <PlatformAnnouncement />

        <main
          className={cn(
            'flex-1 w-full min-w-0 max-w-full overflow-x-hidden mx-auto flex flex-col min-h-0 box-border',
            isAIAssistant
              ? 'p-0 pb-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0 max-w-none flex-1 min-h-0 overflow-hidden'
              : isPosPage
              ? 'p-3 sm:p-4 lg:p-3 pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))] lg:pb-3 lg:flex-1 lg:min-h-0 lg:overflow-hidden max-w-[1760px]'
              : canUseAi
              ? 'p-3 sm:p-5 lg:p-6 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] lg:pb-6 max-w-[1720px]'
              : 'p-3 sm:p-5 lg:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-6 max-w-[1720px]'
          )}
        >
          {/* Only the content area waits for a page's code; sidebar and top bar stay put. */}
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center min-h-[40vh]" role="status" aria-label="Đang tải trang">
                <div className="w-8 h-8 rounded-full border-[3px] border-slate-200 border-t-blue-600 animate-spin" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Thanh điều hướng dưới cùng kiểu ZaloPay cho mobile hiển thị trên mọi trang */}
      <MobileBottomNav />

      {/* Floating AI Assistant Chat Box (chỉ chủ cửa hàng, ẩn khi đang ở trang AI hoặc POS để không che nút Thanh toán) */}
      {canUseAi && !isAIAssistant && !isPosPage && <AIChatBox />}
      <OnboardingGuide />
    </div>
  );
}
