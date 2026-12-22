import {
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  Home,
  Layers,
  LogOut,
  Settings,
  Users,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useState,
  type FocusEvent,
  type MouseEvent,
} from 'react';
import type { NavSectionId } from '../../types/school';

export interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  schoolName: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onRequestLogout: () => void;
}

interface NavItemConfig {
  id: NavSectionId;
  label: string;
  icon: typeof Home;
}

interface TooltipState {
  label: string;
  top: number;
  right: number;
  danger?: boolean;
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'iraqi_school_absence_sidebar_collapsed';
const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'الصفحة الرئيسية', icon: Home },
  { id: 'students', label: 'إدارة الطلاب', icon: Users },
  { id: 'grades', label: 'إدارة الصفوف والشعب', icon: Layers },
  { id: 'absences', label: 'تسجيل الغيابات', icon: ClipboardCheck },
  { id: 'monthly', label: 'السجل الشهري', icon: CalendarDays },
  { id: 'reports', label: 'التقارير', icon: BarChart3 },
  { id: 'audit', label: 'سجل العمليات', icon: History },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

function readStoredCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const Sidebar = memo(function Sidebar({
  activeSection,
  onSelectSection,
  schoolName,
  mobileOpen,
  onCloseMobile,
  onRequestLogout,
}: SidebarProps) {
  // Owned inside Sidebar so toggling collapse/expand never re-renders App or active views.
  const [collapsed, setCollapsed] = useState<boolean>(readStoredCollapsed);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage quota or restricted-mode errors.
    }
    setTooltip(null);
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  useEffect(() => {
    if (!tooltip) return;
    function clearTooltip() {
      setTooltip(null);
    }
    window.addEventListener('resize', clearTooltip);
    return () => window.removeEventListener('resize', clearTooltip);
  }, [tooltip]);

  const handleToggleCollapsed = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  const handleSelect = useCallback(
    (section: NavSectionId) => {
      setTooltip(null);
      onSelectSection(section);
      onCloseMobile();
    },
    [onSelectSection, onCloseMobile],
  );

  const handleLogoutClick = useCallback(() => {
    setTooltip(null);
    onCloseMobile();
    onRequestLogout();
  }, [onCloseMobile, onRequestLogout]);

  const showTooltip = useCallback(
    (label: string, target: HTMLElement, danger = false) => {
      if (!collapsed) return;
      if (!window.matchMedia(DESKTOP_MEDIA_QUERY).matches) return;
      const rect = target.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      setTooltip({
        label,
        top: rect.top + rect.height / 2,
        right: viewportWidth - rect.left + 12,
        danger,
      });
    },
    [collapsed],
  );

  const hideTooltip = useCallback(() => {
    setTooltip(null);
  }, []);

  const handleItemMouseEnter = useCallback(
    (label: string, danger = false) =>
      (e: MouseEvent<HTMLElement>) => {
        showTooltip(label, e.currentTarget, danger);
      },
    [showTooltip],
  );

  const handleItemFocus = useCallback(
    (label: string, danger = false) =>
      (e: FocusEvent<HTMLElement>) => {
        showTooltip(label, e.currentTarget, danger);
      },
    [showTooltip],
  );

  return (
    <>
      {/* Mobile-only Backdrop (< 768px) */}
      <div
        className={`fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] transition-opacity duration-200 motion-reduce:transition-none md:hidden ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      {/* Desktop persistent floating sidebar (>= 768px) / Mobile slide-over drawer (< 768px) */}
      <aside
        aria-label="الشريط الجانبي"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`fixed inset-y-0 right-0 z-50 w-[268px] max-w-[84vw] h-dvh rounded-l-[22px] md:relative md:inset-auto md:z-30 md:my-3 md:mr-3 md:h-[calc(100dvh-1.5rem)] md:rounded-[20px] shrink-0 flex flex-col overflow-visible bg-white dark:bg-[#1E201F] border border-r-0 md:border-r border-slate-200/75 dark:border-white/[0.06] md:shadow-[0_4px_24px_rgba(15,23,42,0.06)] md:dark:shadow-[0_10px_30px_rgba(0,0,0,0.45)] transition-[width,transform] duration-200 ease-out motion-reduce:transition-none md:translate-x-0 md:visible md:pointer-events-auto ${
          collapsed ? 'md:w-[74px]' : 'md:w-[236px] lg:w-[256px]'
        } ${
          mobileOpen
            ? 'translate-x-0 visible pointer-events-auto shadow-2xl'
            : 'translate-x-full invisible pointer-events-none'
        }`}
      >
        {/* Desktop Collapse / Expand Toggle Button */}
        <button
          type="button"
          onClick={handleToggleCollapsed}
          aria-label={collapsed ? 'توسيع الشريط الجانبي' : 'طي الشريط الجانبي'}
          aria-expanded={!collapsed}
          title={collapsed ? 'توسيع الشريط الجانبي' : 'طي الشريط الجانبي'}
          className="hidden md:inline-flex items-center justify-center absolute top-[28px] -left-3.5 z-10 w-7 h-7 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-[#2A2D2B] text-slate-500 dark:text-zinc-300 hover:text-[#146C3B] dark:hover:text-[#2ECC71] hover:border-[#146C3B]/40 dark:hover:border-[#2ECC71]/40 shadow-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22A355] after:content-[''] after:absolute after:-inset-2"
        >
          {collapsed ? (
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        {/* Brand / Logo Area */}
        <div
          className={`pt-5 pb-4 md:pt-6 md:pb-6 flex items-center justify-between gap-2.5 shrink-0 ${
            collapsed ? 'px-5 md:px-0 md:justify-center' : 'px-5'
          }`}
        >
          <div
            className="flex items-center gap-3 min-w-0"
            onMouseEnter={handleItemMouseEnter(`سجل الغيابات المركزي — ${schoolName}`)}
            onMouseLeave={hideTooltip}
          >
            <div className="w-10 h-10 rounded-full bg-[#146C3B] dark:bg-[#22A355] text-white flex items-center justify-center shrink-0 shadow-sm ring-1 ring-inset ring-white/15">
              <BookOpenCheck className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            </div>
            <div className={`min-w-0 ${collapsed ? 'md:hidden' : ''}`}>
              <p className="text-[14px] font-bold text-[#146C3B] dark:text-[#2ECC71] truncate font-display leading-tight">
                سجل الغيابات المركزي
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                {schoolName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="إغلاق القائمة الجانبية"
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22A355]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Items */}
        <nav
          aria-label="القائمة الرئيسية"
          onScroll={hideTooltip}
          className="flex-1 px-3.5 py-1 space-y-1.5 overflow-y-auto overflow-x-hidden"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                onMouseEnter={handleItemMouseEnter(item.label)}
                onMouseLeave={hideTooltip}
                onFocus={handleItemFocus(item.label)}
                onBlur={hideTooltip}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`group w-full flex items-center gap-3.5 px-4 py-2.5 min-h-[42px] rounded-xl text-[13.5px] text-right transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22A355]/60 focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#1E201F] ${
                  collapsed
                    ? 'md:w-11 md:h-11 md:mx-auto md:px-0 md:py-0 md:justify-center'
                    : ''
                } ${
                  isActive
                    ? collapsed
                      ? 'bg-[#E2EDE6] text-[#143D25] dark:bg-[#22A355] dark:text-white font-semibold md:bg-transparent md:dark:bg-transparent md:hover:bg-slate-100/90 md:dark:hover:bg-white/[0.06]'
                      : 'bg-[#E2EDE6] text-[#143D25] dark:bg-[#22A355] dark:hover:bg-[#1F964E] dark:text-white font-semibold dark:shadow-sm dark:shadow-[#22A355]/25'
                    : 'text-[#5F6B66] dark:text-[#D8DBD9] font-medium hover:bg-slate-100/90 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon
                  aria-hidden="true"
                  strokeWidth={isActive ? 2.1 : 1.75}
                  className={`w-[19px] h-[19px] shrink-0 transition-colors duration-150 ${
                    isActive
                      ? collapsed
                        ? 'text-[#14532D] md:text-[#146C3B] dark:text-white md:dark:text-[#2ECC71]'
                        : 'text-[#14532D] dark:text-white'
                      : 'text-[#64746D] dark:text-[#D0D4D2] group-hover:text-slate-900 dark:group-hover:text-white'
                  }`}
                />
                <span className={`truncate whitespace-nowrap ${collapsed ? 'md:hidden' : ''}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Logout / Exit Action */}
        <div className="mt-auto px-3.5 py-4 shrink-0">
          <button
            type="button"
            onClick={handleLogoutClick}
            onMouseEnter={handleItemMouseEnter('تسجيل الخروج', true)}
            onMouseLeave={hideTooltip}
            onFocus={handleItemFocus('تسجيل الخروج', true)}
            onBlur={hideTooltip}
            aria-label="تسجيل الخروج"
            className={`group w-full flex items-center gap-3.5 px-4 py-2.5 min-h-[42px] rounded-xl text-[13.5px] font-medium text-right text-[#B9382C] dark:text-[#D94E41] hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#1E201F] ${
              collapsed
                ? 'md:w-11 md:h-11 md:mx-auto md:px-0 md:py-0 md:justify-center'
                : ''
            }`}
          >
            <LogOut
              aria-hidden="true"
              strokeWidth={1.85}
              className="w-[19px] h-[19px] shrink-0"
            />
            <span className={`truncate whitespace-nowrap ${collapsed ? 'md:hidden' : ''}`}>
              تسجيل الخروج
            </span>
          </button>
        </div>
      </aside>

      {/* Desktop Collapsed Floating Tooltip (rendered outside aside so it is never clipped) */}
      {collapsed && tooltip && (
        <div
          role="tooltip"
          style={{ top: tooltip.top, right: tooltip.right }}
          className={`hidden md:flex items-center fixed z-50 -translate-y-1/2 pointer-events-none px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shadow-lg ring-1 ${
            tooltip.danger
              ? 'bg-[#B9382C] text-white ring-red-900/20'
              : 'bg-[#1E201F] text-white dark:bg-zinc-100 dark:text-[#1E201F] ring-black/10 dark:ring-white/20'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute -right-1 top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 ${
              tooltip.danger ? 'bg-[#B9382C]' : 'bg-[#1E201F] dark:bg-zinc-100'
            }`}
          />
          {tooltip.label}
        </div>
      )}
    </>
  );
});
