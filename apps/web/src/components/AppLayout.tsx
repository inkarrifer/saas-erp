import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTheme } from 'next-themes';
import {
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';

export interface NavGroup {
  title?: string;
  items: Array<{ to: string; label: string; icon: LucideIcon }>;
}

export interface AppLayoutProps {
  brandName: string;
  navGroups: NavGroup[];
  sidebarHex?: string;
  onLogout?: () => void;
  branchSlot?: ReactNode;
  userSlot?: ReactNode;
}

export default function AppLayout({
  brandName,
  navGroups,
  sidebarHex = '#4f46e5',
  onLogout,
  branchSlot,
  userSlot,
}: AppLayoutProps) {
  const location = useLocation();
  const isPosRoute = location.pathname.startsWith('/pos');

  const [collapsed, setCollapsed] = useState(isPosRoute);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  // Auto-colapsar sidebar al entrar al terminal POS para foco operativo
  useEffect(() => {
    setCollapsed(location.pathname.startsWith('/pos'));
    setMobileOpen(false);
  }, [location.pathname]);

  const sidebarStyle = {
    background: `linear-gradient(180deg, ${sidebarHex} 0%, color-mix(in srgb, ${sidebarHex} 68%, #020617) 100%)`,
  };

  const renderNav = (isCollapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex-1 py-3 px-2.5 space-y-3.5 overflow-y-auto custom-scrollbar">
      {navGroups.map((group, idx) => (
        <div key={group.title || idx} className="space-y-0.5">
          {group.title && !isCollapsed && (
            <div className="px-2.5 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white/50">
              {group.title}
            </div>
          )}
          <div className="space-y-0.5">
            {group.items.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={onNavigate}
                title={isCollapsed ? link.label : undefined}
                className={({ isActive }) =>
                  `${
                    isCollapsed
                      ? 'justify-center px-2 py-2'
                      : 'px-2.5 py-1.5 gap-2.5'
                  } rounded-lg flex items-center text-xs sm:text-[13px] transition-colors ${
                    isActive
                      ? 'bg-white/15 text-white font-semibold border border-white/20 shadow-inner'
                      : 'text-white/75 hover:bg-white/10 hover:text-white font-medium'
                  }`
                }
              >
                <link.icon className="w-4 h-4 shrink-0" />
                {!isCollapsed && <span className="truncate">{link.label}</span>}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-[#090e1a] text-slate-900 dark:text-slate-100 overflow-hidden print:h-auto print:block print:overflow-visible">
      {/* Sidebar Desktop Flotante */}
      <aside
        style={sidebarStyle}
        className={`${
          collapsed ? 'w-[72px]' : 'w-64'
        } m-4 mr-0 hidden md:flex print:hidden flex-col rounded-2xl border border-slate-200/20 dark:border-slate-800 shadow-xl overflow-hidden transition-all duration-200 shrink-0`}
      >
        <div
          className={`h-14 flex items-center border-b border-white/10 ${
            collapsed ? 'justify-center px-2' : 'gap-2.5 px-4'
          }`}
        >
          <div className="w-8 h-8 rounded-lg bg-white/15 text-white flex items-center justify-center font-bold text-sm shrink-0">
            {brandName.charAt(0).toUpperCase()}
          </div>
          {!collapsed && (
            <span className="text-base font-bold tracking-tight text-white truncate">
              {brandName}
            </span>
          )}
        </div>

        {renderNav(collapsed)}

        {onLogout && (
          <div className="p-3 border-t border-white/10">
            <button
              type="button"
              onClick={onLogout}
              className={`w-full rounded-lg flex items-center font-medium text-xs sm:text-[13px] text-white/75 hover:bg-white/10 hover:text-white transition-colors cursor-pointer ${
                collapsed ? 'justify-center px-2 py-2' : 'px-2.5 py-1.5 gap-2.5'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Cerrar Sesión</span>}
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden print:h-auto print:overflow-visible">
        <header className="h-14 shrink-0 flex print:hidden items-center justify-between px-4 sm:px-6 md:px-8 border-b border-slate-200/60 dark:border-slate-800/60 bg-white/40 dark:bg-slate-900/40 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="hidden md:inline-flex p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>

            {!isPosRoute && (
              <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 w-60 text-sm bg-slate-100 dark:bg-slate-800/50 text-slate-500 border border-slate-200 dark:border-slate-700/60 rounded-md">
                <Search className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left truncate">Buscar...</span>
                <kbd className="px-1.5 py-0.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                  ⌘K
                </kbd>
              </div>
            )}

            {branchSlot}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() =>
                setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
              }
              className="p-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Cambiar tema"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-5 h-5" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>
            {userSlot}
          </div>
        </header>

        <main
          className={`flex-1 overflow-y-auto custom-scrollbar ${isPosRoute ? 'p-3 lg:p-4' : 'p-4 sm:p-6 md:p-8'} print:p-0 print:overflow-visible`}
        >
          <Outlet />
        </main>
      </div>

      {/* Overlay Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm animate-fade-in-backdrop"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            style={sidebarStyle}
            className="relative w-64 m-4 flex flex-col rounded-2xl border border-slate-200/20 shadow-xl overflow-hidden z-20"
          >
            <div className="h-14 flex items-center justify-between px-4 border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/15 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  {brandName.charAt(0).toUpperCase()}
                </div>
                <span className="text-base font-bold tracking-tight text-white truncate">
                  {brandName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-white/75 hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar menú"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNav(false, () => setMobileOpen(false))}
            {onLogout && (
              <div className="p-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full rounded-lg flex items-center font-medium text-xs text-white/75 hover:bg-white/10 hover:text-white transition-colors px-2.5 py-1.5 gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Cerrar Sesión</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
