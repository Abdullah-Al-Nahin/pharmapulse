import React from 'react';
import {
  ShoppingCart,
  FileText,
  Boxes,
  Truck,
  Wallet,
  LineChart,
  Settings,
  ChevronRight,
  Menu,
  Clock,
  RotateCcw,
  Users,
  ClipboardCheck,
  ShieldCheck,
  CalendarClock,
  Activity,
  Building2,
  Crown,
  LogOut,
  Database,
  Receipt,
  X,
} from 'lucide-react';
import { PharmaNavTab } from '../../types/pharmapulse';
import { useAuth } from '../../context/AuthContext';
import { Permission } from '../../types/rbac';
import { BranchService } from '../../services/branchService';
import { PharmacyService } from '../../services/pharmacyService';

const TAB_PERMISSIONS: Partial<Record<PharmaNavTab, Permission[]>> = {
  pos: ['pos:sale:create', 'pos:sale:view'],
  invoice_sales_ledger: ['pos:sale:view', 'reports:sales:view'],
  cashbook_expenses: ['pos:sale:view', 'pos:sale:create', 'accounting:ledger:view', 'reports:sales:view'],
  prescriptions: ['prescriptions:rx:view', 'prescriptions:rx:dispense'],
  returns: ['returns:sale:process', 'returns:sale:view'],
  customers: ['customers:profile:view', 'customers:profile:manage'],
  inventory: ['inventory:stock:view', 'inventory:product:create'],
  purchases: ['purchases:po:view', 'purchases:po:create', 'purchases:grn:receive'],
  batches_expiry: ['inventory:batch:manage', 'inventory:stock:view'],
  adjustments_audit: ['audit:logs:view'],
  executive_dashboard: ['reports:profit:view', 'reports:sales:view'],
  command_center: ['reports:sales:view', 'inventory:stock:view'],
  accounts: ['accounting:ledger:view', 'accounting:statements:view'],
  multi_branch: ['inventory:stock:view', 'rbac:roles:manage'],
  analytics: ['reports:sales:view', 'reports:profit:view'],
  settings: ['rbac:roles:manage', 'rbac:users:manage'],
};

interface PharmaPulseSidebarProps {
  activeTab: PharmaNavTab;
  onSelectTab: (tab: PharmaNavTab) => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onExpiringClick?: () => void;
  language?: 'EN' | 'BN';
}

interface SidebarGroup {
  title: string;
  titleBn: string;
  items: {
    id: PharmaNavTab;
    label: string;
    labelBn: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeBn?: string;
    badgeColor?: string;
  }[];
}

/**
 * Brand emblem shared across expanded/collapsed sidebar and mobile drawer.
 * Uses React.useId() so hidden desktop and mobile SVG defs never collide.
 */
const PharmaPulseLogoMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => {
  const uid = React.useId().replace(/:/g, '');
  const gradId = `pp-logo-grad-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="55%" stopColor="#0d9488" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${gradId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke="#6ee7b7"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <rect x="25" y="12" width="14" height="40" rx="4.5" fill="#ffffff" />
      <rect x="12" y="25" width="40" height="14" rx="4.5" fill="#ffffff" />
      <path
        d="M 15.5 32 L 23.5 32 L 26.5 25.5 L 30.5 38.5 L 34.5 27.5 L 37.5 34.5 L 40.5 32 L 48.5 32"
        stroke="#0d9488"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="47.5" cy="16.5" r="3.5" fill="#a7f3d0" />
    </svg>
  );
};

export const PharmaPulseSidebar: React.FC<PharmaPulseSidebarProps> = ({
  activeTab,
  onSelectTab,
  isCollapsed = false,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
  onExpiringClick,
  language = 'EN',
}) => {
  const { hasAnyPermission, isSuperAdmin, currentUser, logout } = useAuth();
  const isBn = language === 'BN';

  const computeExpiringCount = () => {
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    return PharmacyService.getBatches().filter((b) => {
      if ((b.currentStock || 0) <= 0) return false;
      const expTime = new Date(b.expiryDate).getTime();
      return expTime > now && expTime <= now + thirtyDaysMs;
    }).length;
  };

  const [expiringLotsCount, setExpiringLotsCount] = React.useState<number>(computeExpiringCount);
  const [branchCount, setBranchCount] = React.useState<number>(() => BranchService.getBranches().length);

  React.useEffect(() => {
    const unsubPharm = PharmacyService.subscribe(() => setExpiringLotsCount(computeExpiringCount()));
    const unsubBranch = BranchService.subscribe(() => setBranchCount(BranchService.getBranches().length));
    return () => {
      unsubPharm();
      unsubBranch();
    };
  }, []);

  const isTabAllowed = (tabId: PharmaNavTab) => {
    // ONLY Super Admin can view or access Settings & Roles or Database Control
    if (tabId === 'settings' || tabId === 'database_control') {
      return isSuperAdmin || currentUser?.roleCode === 'super_admin';
    }
    if (isSuperAdmin || currentUser?.roleCode === 'super_admin') return true;
    const perms = TAB_PERMISSIONS[tabId];
    if (!perms || perms.length === 0) return true;
    return hasAnyPermission(perms);
  };
  const sidebarGroups: SidebarGroup[] = [
    {
      title: 'Sales & POS',
      titleBn: 'বিক্রয় ও কাউন্টার',
      items: [
        { id: 'pos', label: 'POS Billing', labelBn: 'ক্যাশ কাউন্টার', icon: ShoppingCart },
        {
          id: 'invoice_sales_ledger',
          label: 'Sales & Cash Ledger',
          labelBn: 'ইনভয়েস ও ক্যাশ লেজার',
          icon: Receipt,
          badge: 'Live',
          badgeBn: 'লাইভ',
          badgeColor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800',
        },
        {
          id: 'cashbook_expenses',
          label: 'Cashbook & Expenses',
          labelBn: 'ক্যাশবুক ও খরচ',
          icon: Wallet,
          badge: 'Register',
          badgeBn: 'রেজিস্টার',
          badgeColor: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800',
        },
        { id: 'prescriptions', label: 'Prescription Hub', labelBn: 'প্রেসক্রিপশন', icon: FileText },
        { id: 'returns', label: 'Returns & Refunds', labelBn: 'রিটার্ন ও রিফান্ড', icon: RotateCcw },
        { id: 'customers', label: 'Customers & Dues', labelBn: 'কাস্টমার ও বাকি', icon: Users },
      ]
    },
    {
      title: 'Inventory & Supply',
      titleBn: 'স্টক ও সাপ্লাই',
      items: [
        {
          id: 'inventory',
          label: 'Inventory & FEFO',
          labelBn: 'ইনভেন্টরি ও ফেফো',
          icon: Boxes,
          badge: 'Alerts',
          badgeBn: 'সতর্কতা',
          badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
        },
        { id: 'purchases', label: 'Suppliers & Purchase', labelBn: 'সাপ্লায়ার ও ক্রয়', icon: Truck },
        { id: 'batches_expiry', label: 'Batches & Expiry', labelBn: 'ব্যাচ ও মেয়াদ', icon: CalendarClock },
        {
          id: 'adjustments_audit',
          label: 'Audit Logs & Trail',
          labelBn: 'অডিট ও ট্রেইল',
          icon: ShieldCheck,
          badge: 'Live',
          badgeBn: 'লাইভ',
          badgeColor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800',
        },
      ]
    },
    {
      title: 'Management & Finance',
      titleBn: 'ম্যানেজমেন্ট ও হিসাব',
      items: [
        {
          id: 'executive_dashboard',
          label: 'Executive Dashboard',
          labelBn: 'সিইও ড্যাশবোর্ড',
          icon: Crown,
          badge: 'VIP',
          badgeBn: 'ভিআইপি',
          badgeColor: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800',
        },
        { id: 'command_center', label: 'Command Center', labelBn: 'কমান্ড সেন্টার', icon: Activity },
        { id: 'accounts', label: 'Accounts & Ledger', labelBn: 'হিসাব ও লেজার', icon: Wallet },
        {
          id: 'multi_branch',
          label: 'Multi-Branch (IBT)',
          labelBn: 'মাল্টি-ব্রাঞ্চ',
          icon: Building2,
          badge: `${branchCount} Br`,
          badgeBn: `${branchCount}টি শাখা`,
          badgeColor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800',
        },
        {
          id: 'analytics',
          label: 'Analytics & AI',
          labelBn: 'অ্যানালিটিক্স ও এআই',
          icon: LineChart,
          badge: 'AI',
          badgeBn: 'এআই',
          badgeColor: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-200 dark:border-purple-800',
        },
        { id: 'settings', label: 'Settings & Roles', labelBn: 'সেটিংস ও রোল', icon: Settings },
        {
          id: 'database_control',
          label: 'Database & Reset',
          labelBn: 'ডাটাবেস ও রিসেট',
          icon: Database,
          badge: 'ROOT',
          badgeBn: 'রুট',
          badgeColor: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800',
        },
      ]
    }
  ];

  const renderSidebarInner = (collapsedMode: boolean, mobileDrawer: boolean) => (
    <>
      <div className="flex-1 flex flex-col min-h-0">
        {/* Brand Logo Header */}
        {collapsedMode && !mobileDrawer ? (
          <div className="h-16 px-2 flex items-center justify-center border-b border-slate-100 dark:border-slate-800 shrink-0">
            <button
              type="button"
              onClick={onToggleCollapse}
              title={isBn ? 'মেনু বড় করুন' : 'Expand Sidebar'}
              aria-label="Expand sidebar"
              className="group relative flex items-center justify-center p-1 rounded-2xl hover:bg-slate-100 dark:hover:bg-slate-800/80 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <PharmaPulseLogoMark className="w-10 h-10 shrink-0 shadow-xs rounded-xl transition-transform duration-200 group-hover:scale-105" />
            </button>
          </div>
        ) : (
          <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <PharmaPulseLogoMark className="w-9 h-9 shrink-0 shadow-xs rounded-xl" />
              <div className="flex flex-col leading-tight min-w-0">
                <span className="font-black text-base tracking-tight text-slate-900 dark:text-white truncate">
                  {isBn ? 'ফার্মাপালস' : 'PharmaPulse'}
                </span>
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 tracking-wider">
                  {isBn ? 'হাসপাতাল ও রিটেইল ওএস' : 'HOSPITAL & RETAIL OS'}
                </span>
              </div>
            </div>
            {mobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Toggle sidebar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Scrollable Navigation Area */}
        <div className="flex-1 overflow-y-auto py-3 px-3 flex flex-col gap-4 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
          {/* Active Branch Pill or Collapsed Menu Toggle */}
          {collapsedMode ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={isBn ? 'সাইডবার খুলুন' : 'Expand Menu'}
              aria-label="Expand sidebar"
              className="w-full flex items-center justify-center py-2.5 px-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-300 dark:hover:border-emerald-700 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <Menu className="w-4 h-4 shrink-0" />
            </button>
          ) : (
            <div className="px-1">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span className="text-xs font-bold truncate">
                    {currentUser.branchName || 'Central Hub'}
                  </span>
                </div>
                <span className="font-mono text-[9px] font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-100/80 dark:bg-emerald-950/80 px-1.5 py-0.5 rounded border border-emerald-300 dark:border-emerald-800 uppercase">
                  {currentUser.branchId || 'HQ'}
                </span>
              </div>
            </div>
          )}

          {/* Categorized Navigation Groups */}
          {(() => {
            const allVisibleTabIds = sidebarGroups.flatMap((g) =>
              g.items.filter((item) => isTabAllowed(item.id)).map((item) => item.id)
            );

            return sidebarGroups.map((group, gIdx) => {
              const visibleItems = group.items.filter((item) => isTabAllowed(item.id));
              if (visibleItems.length === 0) return null;

              return (
                <div key={gIdx} className="flex flex-col gap-1">
                  {!collapsedMode && (
                    <div className="px-2 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
                      <span>{isBn ? group.titleBn : group.title}</span>
                    </div>
                  )}

                  <div className="flex flex-col gap-0.5">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      const displayLabel = isBn ? item.labelBn : item.label;
                      const displayBadge = isBn ? (item.badgeBn || item.badge) : item.badge;
                      const currentTabIdx = allVisibleTabIds.indexOf(item.id);

                      return (
                        <button
                          key={item.id}
                          id={mobileDrawer ? `mobile-nav-${item.id}` : `sidebar-nav-${item.id}`}
                          onClick={() => {
                            onSelectTab(item.id);
                            if (mobileDrawer) onCloseMobile?.();
                          }}
                          onKeyDown={(e) => {
                            if (mobileDrawer) return;
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              if (currentTabIdx < allVisibleTabIds.length - 1) {
                                document.getElementById(`sidebar-nav-${allVisibleTabIds[currentTabIdx + 1]}`)?.focus();
                              }
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              if (currentTabIdx > 0) {
                                document.getElementById(`sidebar-nav-${allVisibleTabIds[currentTabIdx - 1]}`)?.focus();
                              }
                            } else if (e.key === 'ArrowRight') {
                              e.preventDefault();
                              const target =
                                (document.querySelector('input[placeholder*="Scan Barcode"]') as HTMLElement | null) ||
                                (document.querySelector('input[placeholder*="Search"]') as HTMLElement | null) ||
                                document.getElementById('alt-drug-0') ||
                                document.getElementById('customer-phone-input');
                              target?.focus();
                            } else if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectTab(item.id);
                            }
                          }}
                          title={displayLabel}
                          className={`flex items-center gap-3 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                            isActive
                              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-700/20'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                          } ${collapsedMode ? 'justify-center px-2 py-2.5' : ''}`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                          {!collapsedMode && (
                            <>
                              <span className="truncate flex-1 text-left">{displayLabel}</span>
                              {displayBadge && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${item.badgeColor}`}>
                                  {displayBadge}
                                </span>
                              )}
                              {isActive && <ChevronRight className="w-3.5 h-3.5 text-white/80 shrink-0" />}
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* Bottom Expiring Alert & Cloud Status */}
      <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 shrink-0 pb-safe">
        {!collapsedMode ? (
          <div className="flex flex-col gap-2">
            <button
              onClick={() => {
                onExpiringClick?.();
                if (mobileDrawer) onCloseMobile?.();
              }}
              className="w-full p-2 rounded-xl bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-900/60 shadow-2xs flex items-center justify-between hover:border-amber-400 transition cursor-pointer text-left"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col leading-tight truncate">
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {isBn ? 'মেয়াদ শেষের পথে' : 'Expiring Soon'}
                  </span>
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    {isBn ? `${expiringLotsCount}টি লট < ৩০ দিন` : `${expiringLotsCount} Lots < 30d`}
                  </span>
                </div>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
            <div className="flex items-center justify-between px-1 text-slate-400 dark:text-slate-500 text-[10px] font-medium">
              <span>{isBn ? 'টার্মিনাল সংস্করণ ৪.১২' : 'Terminal v4.12'}</span>
              <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                {isBn ? 'অনলাইন' : 'Online'}
              </span>
            </div>

            {/* User Account & Sign Out */}
            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                  {currentUser.name}
                </span>
                <span className="text-[10px] text-slate-400 truncate">
                  {currentUser.roleName}
                </span>
              </div>
              <button
                onClick={logout}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer shrink-0"
                title="Sign Out / Lock Terminal"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={onExpiringClick}
              title={`Expiring Soon: ${expiringLotsCount} Lots < 30d`}
              className="w-full flex items-center justify-center p-2 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950 cursor-pointer"
            >
              <Clock className="w-4 h-4" />
            </button>
            <button
              onClick={logout}
              title="Sign Out / Lock Terminal"
              className="w-full flex items-center justify-center p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar (lg+) */}
      <aside
        id="pharmapulse-sidebar"
        data-no-translate="true"
        className={`hidden lg:flex shrink-0 app-dvh bg-white dark:bg-[#12161f] border-r border-slate-200 dark:border-slate-800 flex-col justify-between transition-all duration-300 shadow-xs select-none z-30 ${
          isCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        {renderSidebarInner(isCollapsed, false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Navigation Drawer (< lg) */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside
            id="pharmapulse-mobile-drawer"
            data-no-translate="true"
            className="relative z-10 w-72 max-w-[85vw] app-dvh bg-white dark:bg-[#12161f] border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between shadow-2xl select-none animate-fade-in"
          >
            {renderSidebarInner(false, true)}
          </aside>
        </div>
      )}
    </>
  );
};
