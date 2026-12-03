import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ShoppingCart,
  Boxes,
  Truck,
  Wallet,
  LineChart,
  Users,
  Receipt,
  CalendarClock,
  FileText,
  RotateCcw,
  ClipboardCheck,
  Building2,
  Crown,
  Activity,
  Settings,
  Database,
  Scan,
  CheckCircle2,
  PauseCircle,
  Printer,
  Minimize2,
  Sun,
  Moon,
  Pill,
  X,
  CornerDownLeft,
} from 'lucide-react';
import { PharmaNavTab } from '../../types/pharmapulse';
import { PharmacyService } from '../../services/pharmacyService';
import { CustomerService } from '../../services/customerService';
import { useAuth } from '../../context/AuthContext';

export type PaletteQuickAction =
  | 'barcode'
  | 'hold'
  | 'dispense'
  | 'memo'
  | 'toggle_compact'
  | 'toggle_theme';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: PharmaNavTab;
  onNavigateTab: (tab: PharmaNavTab) => void;
  onQuickAddMedicine: (medId: string) => void;
  onSelectCustomer: (customerId: string) => void;
  onTriggerAction: (action: PaletteQuickAction) => void;
  isCompactPos: boolean;
  isDarkMode: boolean;
}

interface PaletteItem {
  id: string;
  group: 'Quick Actions' | 'Modules' | 'In-Stock Medicines' | 'Customers';
  label: string;
  sublabel?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  onExecute: () => void;
}

const MODULE_COMMANDS: {
  tab: PharmaNavTab;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { tab: 'pos', label: 'Cash Counter & Billing (POS)', sublabel: 'Billing, FEFO & Quick Checkout', icon: ShoppingCart },
  { tab: 'invoice_sales_ledger', label: 'Invoices & Sales Ledger', sublabel: 'Past tax memos & collections', icon: Receipt },
  { tab: 'cashbook_expenses', label: 'Cashbook & Daily Expenses', sublabel: 'Drawer reconciliation & payouts', icon: Wallet },
  { tab: 'inventory', label: 'Inventory & FEFO Master', sublabel: 'Medicines, stock lots & inward batches', icon: Boxes },
  { tab: 'purchases', label: 'Suppliers & Purchase Orders', sublabel: 'PO, GRN receiving & supplier ledger', icon: Truck },
  { tab: 'batches_expiry', label: 'Expiry Radar & Batches', sublabel: 'Near-expiry quarantine & alerts', icon: CalendarClock },
  { tab: 'prescriptions', label: 'Prescriptions & Clinical Queue', sublabel: 'Rx queue & dispense to cart', icon: FileText },
  { tab: 'returns', label: 'Returns & Refunds', sublabel: 'Customer & supplier credit notes', icon: RotateCcw },
  { tab: 'customers', label: 'Customers & Due Receivables', sublabel: 'Member tiers, loyalty & credit due', icon: Users },
  { tab: 'adjustments_audit', label: 'Audit & Stock Adjustments', sublabel: 'Compliance logs & stock counts', icon: ClipboardCheck },
  { tab: 'executive_dashboard', label: 'CEO Executive Dashboard', sublabel: 'Storewide profitability & KPIs', icon: Crown },
  { tab: 'command_center', label: 'Operations Command Center', sublabel: 'Clinical tools & quick workflows', icon: Activity },
  { tab: 'accounts', label: 'Accounts & Profit Ledger', sublabel: 'P&L, receivables & payables', icon: LineChart },
  { tab: 'multi_branch', label: 'Multi-Branch Hub (IBT)', sublabel: 'Inter-branch transfers & node stats', icon: Building2 },
  { tab: 'analytics', label: 'Analytics & AI Demand Forecast', sublabel: '14-day sales telemetry & anomalies', icon: LineChart },
  { tab: 'settings', label: 'Settings & RBAC Roles', sublabel: 'Super Admin user & permission setup', icon: Settings },
  { tab: 'database_control', label: 'Database & Reset Control', sublabel: 'Factory reset & PostgreSQL health', icon: Database },
];

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  activeTab,
  onNavigateTab,
  onQuickAddMedicine,
  onSelectCustomer,
  onTriggerAction,
  isCompactPos,
  isDarkMode,
}) => {
  const { currentUser, isSuperAdmin } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!isOpen) return [];
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    const actions: PaletteItem[] = [
      {
        id: 'act-barcode',
        group: 'Quick Actions',
        label: 'Open Smart Barcode & Camera Scanner',
        sublabel: 'Scan EAN-13 / QR with USB gun or phone camera',
        badge: 'F3',
        icon: Scan,
        onExecute: () => {
          onClose();
          onTriggerAction('barcode');
        },
      },
      {
        id: 'act-dispense',
        group: 'Quick Actions',
        label: 'Process & Dispense Active Cart',
        sublabel: 'Open dispatch & payment confirmation',
        badge: 'F10',
        icon: CheckCircle2,
        onExecute: () => {
          onClose();
          onTriggerAction('dispense');
        },
      },
      {
        id: 'act-hold',
        group: 'Quick Actions',
        label: 'Hold Active Prescription Cart',
        sublabel: 'Park current cart for later recall',
        badge: 'F8',
        icon: PauseCircle,
        onExecute: () => {
          onClose();
          onTriggerAction('hold');
        },
      },
      {
        id: 'act-memo',
        group: 'Quick Actions',
        label: 'Preview / Print Official Sales Memo',
        sublabel: 'Open 80mm POS / A4 Tax Invoice preview',
        badge: 'Ctrl+P',
        icon: Printer,
        onExecute: () => {
          onClose();
          onTriggerAction('memo');
        },
      },
      {
        id: 'act-compact',
        group: 'Quick Actions',
        label: isCompactPos ? 'Disable Compact Counter Mode' : 'Enable Compact Counter Mode (1366×768)',
        sublabel: 'Switch desktop POS row & sidebar padding density',
        icon: Minimize2,
        onExecute: () => {
          onClose();
          onTriggerAction('toggle_compact');
        },
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        label: isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sublabel: 'Toggle workspace color theme',
        icon: isDarkMode ? Sun : Moon,
        onExecute: () => {
          onClose();
          onTriggerAction('toggle_theme');
        },
      },
    ];

    for (const act of actions) {
      if (!q || act.label.toLowerCase().includes(q) || (act.sublabel || '').toLowerCase().includes(q)) {
        list.push(act);
      }
    }

    // RBAC-respecting modules
    const canAdminTab = isSuperAdmin || currentUser?.roleCode === 'super_admin';
    for (const mod of MODULE_COMMANDS) {
      if ((mod.tab === 'settings' || mod.tab === 'database_control') && !canAdminTab) continue;
      if (
        !q ||
        mod.label.toLowerCase().includes(q) ||
        mod.sublabel.toLowerCase().includes(q) ||
        mod.tab.toLowerCase().includes(q)
      ) {
        list.push({
          id: `mod-${mod.tab}`,
          group: 'Modules',
          label: mod.label,
          sublabel: mod.sublabel,
          badge: activeTab === mod.tab ? 'Active' : undefined,
          icon: mod.icon,
          onExecute: () => {
            onClose();
            onNavigateTab(mod.tab);
          },
        });
      }
    }

    // Live Medicines (add to POS cart)
    const meds = PharmacyService.getMedicines();
    let medMatches = 0;
    for (const med of meds) {
      if (medMatches >= 6) break;
      const hit =
        !q ||
        med.name.toLowerCase().includes(q) ||
        (med.genericName || '').toLowerCase().includes(q) ||
        (med.barcode || '').toLowerCase().includes(q);
      if (!hit) continue;

      const fefo = PharmacyService.getFefoBatchForMedicine(med.id, currentUser?.branchId);
      if (!fefo.batch || fefo.totalStock <= 0) continue;

      medMatches++;
      list.push({
        id: `med-${med.id}`,
        group: 'In-Stock Medicines',
        label: `${med.name}${med.strength ? ` (${med.strength})` : ''}`,
        sublabel: `${med.genericName || 'Generic'} • Batch: ${fefo.batch.batchNumber} • Stock: ${fefo.totalStock}`,
        badge: `৳${Number(fefo.batch.sellingPrice || med.sellingPrice || 0).toFixed(2)}`,
        icon: Pill,
        onExecute: () => {
          onClose();
          onQuickAddMedicine(med.id);
        },
      });
    }

    // Live Customers (attach to POS cart)
    const customers = CustomerService.getCustomers();
    let custMatches = 0;
    for (const cust of customers) {
      if (custMatches >= 4) break;
      const hit =
        !q ||
        cust.name.toLowerCase().includes(q) ||
        (cust.phone || '').toLowerCase().includes(q);
      if (!hit) continue;

      custMatches++;
      list.push({
        id: `cust-${cust.id}`,
        group: 'Customers',
        label: cust.name,
        sublabel: `${cust.phone || 'No phone'} • Due: ৳${(cust.outstandingBalance || 0).toFixed(2)}`,
        badge: `${cust.loyaltyPoints || 0} pts`,
        icon: Users,
        onExecute: () => {
          onClose();
          onSelectCustomer(cust.id);
        },
      });
    }

    return list;
  }, [isOpen, query, activeTab, isCompactPos, isDarkMode, currentUser?.branchId, currentUser?.roleCode, isSuperAdmin]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const clampedIdx = Math.min(selectedIndex, Math.max(0, items.length - 1));

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) setSelectedIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[clampedIdx]?.onExecute();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-start justify-center p-0 sm:pt-[10vh] sm:px-4 bg-slate-950/65 backdrop-blur-xs animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-[#12161f] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-modal-dvh"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5 bg-slate-50/70 dark:bg-slate-900/60">
          <Search className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to module, run action, add medicine by barcode/generic, or pick customer..."
            className="flex-1 bg-transparent text-xs sm:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-2 space-y-1 max-h-[62vh]">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No matching commands, modules, medicines, or customers found.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const showHeader = item.group !== lastGroup;
              lastGroup = item.group;
              const isSelected = idx === clampedIdx;

              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={item.onExecute}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.label}</div>
                        {item.sublabel && (
                          <div
                            className={`text-[10px] truncate ${
                              isSelected ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {item.sublabel}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.badge && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                            isSelected
                              ? 'bg-emerald-500/50 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {isSelected && <CornerDownLeft className="w-3.5 h-3.5 text-white/90" />}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
