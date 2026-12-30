import React, { Component, Suspense, lazy, useState, useEffect, useRef } from 'react';
import { PharmaPulseSidebar } from './PharmaPulseSidebar';
import { PharmaPulseHeader } from './PharmaPulseHeader';
import { PharmaPulseCart } from './PharmaPulseCart';
import { PharmaPulseCheckout } from './PharmaPulseCheckout';
import {
  F10DispatchModal,
  ThermalReceiptModal,
  GenericSubstitutionModal,
  RxWarningModal,
  REGISTERED_DOCTORS,
} from './PharmaPulseModals';
import {
  PharmaCartItem,
  AlternativeDrug,
  FefoQueueItem,
  PharmaNavTab,
  DoctorInfo,
  GenericSubstituteOption,
} from '../../types/pharmapulse';
import {
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
  Building2,
  Clock,
  ShoppingCart,
  Receipt,
  Wallet,
  Boxes,
  Menu,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AuditService } from '../../services/auditService';
import { PharmacyService } from '../../services/pharmacyService';
import { BranchService } from '../../services/branchService';
import { CustomerService } from '../../services/customerService';
import { Customer } from '../../types/customer';
import { getCurrentLocale, setLocale, subscribeLocale } from '../../utils/i18nFormatter';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';
import { extractGenericKey, buildWhatsAppReceiptUrl } from '../../utils/posClinicalAndShare';
import type { PaletteQuickAction } from '../common/CommandPaletteModal';

const CHUNK_RELOAD_KEY = 'pharmapulse_chunk_reload_ts';

function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|MIME type/i.test(
    msg
  );
}

function reloadForNewDeploymentOnce(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - lastReload > 10000) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    window.location.reload();
    return true;
  }
  return false;
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(() =>
    importer().catch((err) => {
      if (isChunkLoadError(err) && reloadForNewDeploymentOnce()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    })
  );
}

// Lazy-load secondary modules & modals so initial POS load stays lightweight on both Mobile & PC
const PharmaPulseKpiRow = lazyWithRetry(() =>
  import('./PharmaPulseKpiRow').then((m) => ({ default: m.PharmaPulseKpiRow }))
);
const SmartBarcodeModal = lazyWithRetry(() =>
  import('./SmartBarcodeModal').then((m) => ({ default: m.SmartBarcodeModal }))
);
const PriceHistoryModal = lazyWithRetry(() =>
  import('./PriceHistoryModal').then((m) => ({ default: m.PriceHistoryModal }))
);
const PharmacyCommandCenter = lazyWithRetry(() =>
  import('./PharmacyCommandCenter').then((m) => ({ default: m.PharmacyCommandCenter }))
);
const InventoryView = lazyWithRetry(() =>
  import('../inventory/InventoryView').then((m) => ({ default: m.InventoryView }))
);
const PrescriptionView = lazyWithRetry(() =>
  import('../prescriptions/PrescriptionView').then((m) => ({ default: m.PrescriptionView }))
);
const PurchaseOrdersView = lazyWithRetry(() =>
  import('../purchases/PurchaseOrdersView').then((m) => ({ default: m.PurchaseOrdersView }))
);
const AccountingAnalyticsView = lazyWithRetry(() =>
  import('../accounting/AccountingAnalyticsView').then((m) => ({ default: m.AccountingAnalyticsView }))
);
const DashboardView = lazyWithRetry(() =>
  import('../dashboard/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const RoleManagementView = lazyWithRetry(() =>
  import('../rbac/RoleManagementView').then((m) => ({ default: m.RoleManagementView }))
);
const SalesReturnView = lazyWithRetry(() =>
  import('../returns/SalesReturnView').then((m) => ({ default: m.SalesReturnView }))
);
const CustomerManagementView = lazyWithRetry(() =>
  import('../customers/CustomerManagementView').then((m) => ({ default: m.CustomerManagementView }))
);
const StockAdjustmentAuditView = lazyWithRetry(() =>
  import('../inventory/StockAdjustmentAuditView').then((m) => ({ default: m.StockAdjustmentAuditView }))
);
const BatchExpiryView = lazyWithRetry(() =>
  import('../batches/BatchExpiryView').then((m) => ({ default: m.BatchExpiryView }))
);
const MultiBranchHub = lazyWithRetry(() =>
  import('../branches/MultiBranchHub').then((m) => ({ default: m.MultiBranchHub }))
);
const ExecutiveDashboardView = lazyWithRetry(() =>
  import('../executive/ExecutiveDashboardView').then((m) => ({ default: m.ExecutiveDashboardView }))
);
const InvoiceSalesCashLedgerView = lazyWithRetry(() =>
  import('../sales/InvoiceSalesCashLedgerView').then((m) => ({ default: m.InvoiceSalesCashLedgerView }))
);
const DailyCashbookExpensesView = lazyWithRetry(() =>
  import('../sales/DailyCashbookExpensesView').then((m) => ({ default: m.DailyCashbookExpensesView }))
);
const InventoryAnomalyModal = lazyWithRetry(() =>
  import('../inventory/InventoryAnomalyModal').then((m) => ({ default: m.InventoryAnomalyModal }))
);
const DatabaseControlView = lazyWithRetry(() =>
  import('../admin/DatabaseControlView').then((m) => ({ default: m.DatabaseControlView }))
);
const CommandPaletteModal = lazyWithRetry(() =>
  import('../common/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);

const TabLoadingFallback: React.FC = () => (
  <div className="p-8 rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-center min-h-[260px]">
    <div className="flex items-center gap-3 text-xs font-bold text-slate-500 dark:text-slate-400">
      <div className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      <span>Loading workspace module...</span>
    </div>
  </div>
);

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface PharmaPulseDashboardProps {
  onNavigateToTab?: (tab: string) => void;
}

interface TabErrorBoundaryProps {
  tabId: string;
  children: React.ReactNode;
}

interface TabErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

class TabErrorBoundary extends Component<TabErrorBoundaryProps, TabErrorBoundaryState> {
  public state: TabErrorBoundaryState = { hasError: false, isChunkError: false };
  declare props: Readonly<TabErrorBoundaryProps>;
  declare setState: Component<TabErrorBoundaryProps, TabErrorBoundaryState>['setState'];

  static getDerivedStateFromError(error: unknown): TabErrorBoundaryState {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidCatch(error: unknown) {
    if (isChunkLoadError(error)) {
      reloadForNewDeploymentOnce();
    }
  }

  componentDidUpdate(prevProps: TabErrorBoundaryProps) {
    if (prevProps.tabId !== this.props.tabId && this.state.hasError) {
      this.setState({ hasError: false, isChunkError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs text-center space-y-3">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {this.state.isChunkError
              ? 'A newer version of PharmaPulse was deployed. Reloading workspace...'
              : 'This module encountered a temporary display issue.'}
          </p>
          <button
            onClick={() => {
              if (this.state.isChunkError) {
                window.location.reload();
              } else {
                this.setState({ hasError: false, isChunkError: false });
              }
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
          >
            {this.state.isChunkError ? 'Refresh App' : 'Reload Module'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const PharmaPulseDashboard: React.FC<PharmaPulseDashboardProps> = ({
  onNavigateToTab,
}) => {
  const { currentUser, isSuperAdmin, maxDiscountPercent } = useAuth();

  // Navigation
  const [activeTab, setActiveTab] = useState<PharmaNavTab>('pos');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Analytics Branch Filter Scope
  const [analyticsBranchId, setAnalyticsBranchId] = useState<string>('all');
  const branches = BranchService.getBranches();

  // Theme & Language
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pharmapulse_dark_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [language, setLanguage] = useState<'EN' | 'BN'>(() =>
    getCurrentLocale() === 'bn' ? 'BN' : 'EN'
  );

  // Active Cart State featuring cold chain, 28-day open expiry, and Rx metadata
  const [cart, setCart] = useState<PharmaCartItem[]>([]);
  const cartRef = useRef<PharmaCartItem[]>(cart);
  cartRef.current = cart;

  // Prescribing Doctor & Bengali Thermal Receipt State (doctor shown only for Prescription Hub sales)
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorInfo | null>(null);
  const [isPrescriptionHubSale, setIsPrescriptionHubSale] = useState<boolean>(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isBengaliReceipt, setIsBengaliReceipt] = useState<boolean>(() =>
    getCurrentLocale() === 'bn'
  );

  useEffect(() => {
    return subscribeLocale((loc) => {
      const next = loc === 'bn' ? 'BN' : 'EN';
      setLanguage(next);
      setIsBengaliReceipt(loc === 'bn');
    });
  }, []);

  const createNextInvoiceNumber = () => {
    const year = new Date().getFullYear();
    const sales = PharmacyService.getSales();
    let seq = 1001 + sales.length;
    const existing = new Set(sales.map((s) => s.invoiceNumber));
    let candidate = `INV-${year}-${seq}`;
    while (existing.has(candidate)) {
      seq += 1;
      candidate = `INV-${year}-${seq}`;
    }
    return candidate;
  };

  // Modals & Power UI states
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [inventorySearchTarget, setInventorySearchTarget] = useState<{ query: string; nonce: number } | null>(null);
  const [isMobileCheckoutOpen, setIsMobileCheckoutOpen] = useState(false);
  const [isCompactPos, setIsCompactPos] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pharmapulse_compact_pos') === 'true';
    } catch {
      return false;
    }
  });
  const handleToggleCompactPos = () => {
    setIsCompactPos((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pharmapulse_compact_pos', next ? 'true' : 'false');
      } catch {}
      return next;
    });
  };
  const [isAnomalyModalOpen, setIsAnomalyModalOpen] = useState(false);
  const [isF10ModalOpen, setIsF10ModalOpen] = useState(false);
  const [isHeldOrdersModalOpen, setIsHeldOrdersModalOpen] = useState(false);
  const [isThermalModalOpen, setIsThermalModalOpen] = useState(false);
  const [autoPrintThermal, setAutoPrintThermal] = useState(false);
  const [showCompletedMemo, setShowCompletedMemo] = useState(false);
  const [draftInvoiceNumber, setDraftInvoiceNumber] = useState<string>(() => createNextInvoiceNumber());
  const [lastCompletedMemo, setLastCompletedMemo] = useState<{
    orderNumber: string;
    invoiceDate: string;
    cart: PharmaCartItem[];
    subtotal: number;
    discount: number;
    discountPercent: number;
    tax: number;
    vatPercent: number;
    roundOff: number;
    grandTotal: number;
    paymentMethod: string;
    paymentStatus: 'paid' | 'partially_paid' | 'due';
    tenderedAmount: number;
    changeDue: number;
    cashPaid: number;
    mfsOrCardPaid: number;
    mfsOrCardRef?: string;
    dueAmount: number;
    doctor: DoctorInfo | null;
    customerName: string;
    customerPhone: string;
    customerCode?: string;
    customerLoyaltyPoints?: number;
    cashierName: string;
    cashierRole: string;
    branchId: string;
    branchName: string;
  } | null>(null);
  const [isRxWarningModalOpen, setIsRxWarningModalOpen] = useState(false);
  const [substituteTargetItem, setSubstituteTargetItem] = useState<PharmaCartItem | null>(null);
  const [isSmartBarcodeModalOpen, setIsSmartBarcodeModalOpen] = useState(false);
  const [isPriceHistoryModalOpen, setIsPriceHistoryModalOpen] = useState(false);
  const [priceHistoryTargetDrug, setPriceHistoryTargetDrug] = useState<string>('Napa 500');

  // Checkout calculations
  const [loyaltyApplied, setLoyaltyApplied] = useState(false);
  const [specialDiscPercent, setSpecialDiscPercent] = useState<number>(0);
  const [isVatEnabled, setIsVatEnabled] = useState<boolean>(false);
  const [vatPercent, setVatPercent] = useState<number>(5);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'mfs' | 'due_credit' | 'split'>('cash');
  const [mfsProvider, setMfsProvider] = useState<'bKash' | 'Nagad' | 'Rocket'>('bKash');
  const [mfsTrxId, setMfsTrxId] = useState<string>('');
  const [splitCash, setSplitCash] = useState<number>(0);
  const [splitMfs, setSplitMfs] = useState<number>(0);
  const [splitCard, setSplitCard] = useState<number>(0);
  const [tenderedAmount, setTenderedAmount] = useState<number>(1000);
  const [heldCount, setHeldCount] = useState<number>(() => PharmacyService.getHeldSales().length);


  // Search & Dialogs
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  
  // Live catalog trigger
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Toast Notification Stack
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  // Synchronize with PharmacyService purges/stock changes and clear cart if inventory is empty
  useEffect(() => {
    return PharmacyService.subscribe(() => {
      setRefreshTrigger((t) => t + 1);
      setHeldCount(PharmacyService.getHeldSales().length);
      const hasAnyStock = PharmacyService.getBatches().some((b) => (Number(b.currentStock) || 0) > 0);
      if (!hasAnyStock) {
        setCart((prev) => (prev.length > 0 ? [] : prev));
      }
    });
  }, []);

  // Synchronize Dark Mode with DOM and localStorage
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('pharmapulse_dark_mode', isDarkMode ? 'true' : 'false');
    } catch {}
  }, [isDarkMode]);

  // Real-time calculation engine (paisa-rounded to prevent floating-point 1 Tk floor drift)
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  const subtotal = round2(
    cart.reduce((sum, item) => {
      const itemTotal = item.price * item.qty * (1 - item.disc / 100);
      return sum + itemTotal;
    }, 0)
  );

  const loyaltyDiscount = loyaltyApplied && selectedCustomer
    ? Math.min(
        subtotal,
        round2((selectedCustomer.loyaltyPoints || 0) * CustomerService.getLoyaltyConfig().redemptionRatePerPoint)
      )
    : 0.00;
  const specialDiscount = round2((subtotal * Math.max(0, specialDiscPercent)) / 100);
  const discount = round2(specialDiscount + loyaltyDiscount);

  const taxableAmount = Math.max(0, round2(subtotal - discount));
  const tax = isVatEnabled ? round2(taxableAmount * (vatPercent / 100)) : 0;

  const calculatedTotal = round2(taxableAmount + tax);
  const grandTotal = Math.floor(calculatedTotal + 1e-9);
  const roundOff = round2(calculatedTotal - grandTotal);

  const changeDue = Math.max(0, round2(tenderedAmount - grandTotal));

  // Item management callbacks
  const handleUpdateQty = (id: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.qty + delta;
            if (newQty <= 0) return null;
            if (item.stock !== undefined && item.stock > 0 && newQty > item.stock) {
              addToast(`Cannot exceed available stock (${item.stock} units)`, 'error');
              return item;
            }
            return { ...item, qty: newQty };
          }
          return item;
        })
        .filter(Boolean) as PharmaCartItem[]
    );
  };

  const handleSetQty = (id: number, qty: number) => {
    if (qty <= 0) {
      handleRemoveItem(id);
      return;
    }
    const target = cart.find((i) => i.id === id);
    if (target && target.stock !== undefined && target.stock > 0 && qty > target.stock) {
      addToast(`Cannot exceed available stock (${target.stock} units)`, 'error');
    }
    setCart((prev) =>
      prev.map((item) => (item.id === id ? { ...item, qty } : item))
    );
  };

  const maxAllowedDisc = isSuperAdmin ? 100 : (maxDiscountPercent ?? 5);

  const handleSetDisc = (id: number, disc: number) => {
    if (disc > maxAllowedDisc) {
      addToast(`Discount capped at ${maxAllowedDisc}% for role ${currentUser?.roleName || 'Staff'}`, 'error');
    }
    const clamped = Math.max(0, Math.min(maxAllowedDisc, disc));
    setCart((prev) =>
      prev.map((item) => (item.id === id ? { ...item, disc: clamped } : item))
    );
  };

  const handleRemoveItem = (id: number) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
    addToast('Item removed from cart', 'info');
  };

  const handleClearCart = () => {
    setCart([]);
    setSelectedDoctor(null);
    setIsPrescriptionHubSale(false);
    setSpecialDiscPercent(0);
    setIsVatEnabled(false);
    setLoyaltyApplied(false);
    addToast('Prescription cart cleared', 'info');
  };

  const handleSetPrice = (id: number, price: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, price: Math.max(0, price) } : item
      )
    );
  };

  const handleSetSaleUnit = (id: number, unit: 'Piece' | 'Strip' | 'Box', newQty: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const maxStock = item.stock && item.stock > 0 ? item.stock : newQty;
        const clampedQty = Math.max(1, Math.min(maxStock, newQty));
        return { ...item, saleUnit: unit, qty: clampedQty };
      })
    );
  };

  const handleMergeDuplicateGeneric = (genericKey: string) => {
    setCart((prev) => {
      const matching = prev.filter((item) => extractGenericKey(item.sub, item.genericMolecule) === genericKey);
      if (matching.length < 2) return prev;
      const keep = matching[0];
      const totalRequested = matching.reduce((sum, item) => sum + item.qty, 0);
      const maxStock = keep.stock && keep.stock > 0 ? keep.stock : totalRequested;
      const mergedQty = Math.min(maxStock, totalRequested);
      const dropIds = new Set(matching.slice(1).map((m) => m.id));
      return prev
        .filter((item) => !dropIds.has(item.id))
        .map((item) => (item.id === keep.id ? { ...item, qty: mergedQty } : item));
    });
    addToast('Merged duplicate molecule entries into the primary FEFO line', 'success');
  };

  const handleFastAddItem = (
    name: string,
    price: number,
    batch: string,
    exp: string,
    isUrgent: boolean = false,
    extra?: Partial<PharmaCartItem>
  ) => {
    const cleanName = name.trim().toLowerCase();
    const cleanBarcode = extra?.barcode?.trim().toLowerCase();
    const currentCart = cartRef.current;

    const existing = currentCart.find(
      (i) =>
        (extra?.medicineId && i.medicineId === extra.medicineId) ||
        (cleanBarcode && i.barcode && i.barcode.trim().toLowerCase() === cleanBarcode) ||
        i.name.trim().toLowerCase() === cleanName
    );

    const allMeds = PharmacyService.getMedicines();
    const matchedMed = extra?.medicineId
      ? allMeds.find((m) => m.id === extra.medicineId)
      : allMeds.find(
          (m) =>
            (cleanBarcode && m.barcode && m.barcode.trim().toLowerCase() === cleanBarcode) ||
            m.name.trim().toLowerCase() === cleanName ||
            m.name.toLowerCase().includes(cleanName) ||
            cleanName.includes(m.name.toLowerCase())
        );

    const medId = extra?.medicineId || existing?.medicineId || matchedMed?.id;
    const fefoResult = medId
      ? PharmacyService.getFefoBatchForMedicine(medId, currentUser?.branchId)
      : null;
    const resolvedBatch = fefoResult?.batch || null;
    const availableStock = resolvedBatch
      ? fefoResult?.totalStock ?? resolvedBatch.currentStock ?? 0
      : extra?.stock ?? existing?.stock ?? 0;

    if (existing) {
      const maxStock = existing.stock && existing.stock > 0 ? existing.stock : availableStock;
      const nextQty = existing.qty + 1;
      if (maxStock > 0 && nextQty > maxStock) {
        addToast(`Cannot exceed available stock (${maxStock} units) for ${existing.name}`, 'error');
        return;
      }
      const nextCart = currentCart.map((item) =>
        item.id === existing.id
          ? {
              ...item,
              qty: nextQty,
              ...(maxStock > 0 ? { stock: maxStock } : {}),
            }
          : item
      );
      cartRef.current = nextCart;
      setCart(nextCart);
      addToast(`${existing.name} — Qty: ${nextQty}`, 'info');
      return;
    }

    if ((!resolvedBatch && !extra?.batchId) || availableStock <= 0) {
      addToast(`"${name}" is out of stock — no active inventory batch available`, 'error');
      return;
    }

    const newItem: PharmaCartItem = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      name,
      sub: extra?.sub || matchedMed?.genericName || 'Formulation Molecule',
      company: extra?.company || matchedMed?.manufacturer || 'Approved Pharma',
      batch: resolvedBatch?.batchNumber || batch || '',
      exp: resolvedBatch?.expiryDate || exp || '',
      price: resolvedBatch ? Number(resolvedBatch.sellingPrice) || price : price,
      qty: 1,
      disc: 0,
      isUrgent,
      isColdChain: extra?.isColdChain,
      storageTemp: extra?.storageTemp,
      isOphthalmic: extra?.isOphthalmic,
      afterOpeningDays: extra?.afterOpeningDays,
      isRxRequired: extra?.isRxRequired,
      dosageEn: extra?.dosageEn,
      dosageBn: extra?.dosageBn,
      medicineId: medId,
      batchId: extra?.batchId || resolvedBatch?.id,
      purchasePrice:
        extra?.purchasePrice ??
        (resolvedBatch ? Number(resolvedBatch.purchasePrice) : matchedMed?.purchasePrice) ??
        0,
      stock: availableStock,
      barcode: extra?.barcode || matchedMed?.barcode,
      packSize: extra?.packSize ?? matchedMed?.packSize ?? 10,
    };
    const nextCart = [...currentCart, newItem];
    cartRef.current = nextCart;
    setCart(nextCart);
    addToast(`Added ${name} (Qty: 1)`, 'success');
  };

  const handleSwitchAlternative = (alt: AlternativeDrug) => {
    const allMeds = PharmacyService.getMedicines();
    const matchedMed = allMeds.find(
      (m) => m.id === alt.id || m.name.toLowerCase() === alt.name.toLowerCase()
    );

    const fefoResult = matchedMed
      ? PharmacyService.getFefoBatchForMedicine(matchedMed.id, currentUser?.branchId)
      : null;

    if (!matchedMed || !fefoResult?.batch || fefoResult.totalStock <= 0) {
      addToast(`"${alt.name}" is out of stock`, 'error');
      return;
    }

    const activeBatch = fefoResult.batch;
    const targetGeneric = (matchedMed.genericName || '').toLowerCase().trim();

    setCart((prev) => {
      const filtered = targetGeneric
        ? prev.filter((i) => !i.sub.toLowerCase().includes(targetGeneric))
        : prev;
      const switchedItem: PharmaCartItem = {
        id: Date.now(),
        name: matchedMed.name,
        sub: matchedMed.genericName || matchedMed.strength || '',
        company: alt.company || matchedMed.manufacturer || 'Approved Pharma',
        batch: activeBatch.batchNumber,
        exp: activeBatch.expiryDate,
        price: alt.price || Number(activeBatch.sellingPrice) || matchedMed.sellingPrice || 0,
        qty: Math.min(1, activeBatch.currentStock),
        disc: 0,
        isUrgent: false,
        medicineId: matchedMed.id,
        batchId: activeBatch.id,
        purchasePrice: Number(activeBatch.purchasePrice) || matchedMed.purchasePrice || 0,
        stock: fefoResult.totalStock,
        dosageEn: matchedMed.description || '',
        dosageBn: matchedMed.description || '',
      };
      return [...filtered, switchedItem];
    });
    addToast(`Switched molecule to ${matchedMed.name} (${alt.company})`, 'success');
  };

  // Handle generic substitute selection from GenericSubstitutionModal with Pharmacist Confirmation Gate
  const handleSelectSubstitute = (originalItem: PharmaCartItem, alt: GenericSubstituteOption) => {
    const allMeds = PharmacyService.getMedicines();

    const matchedMed = allMeds.find(
      (m) =>
        (alt.medicineId && m.id === alt.medicineId) ||
        m.name.toLowerCase() === alt.brandName.toLowerCase() ||
        m.name.toLowerCase().includes(alt.brandName.toLowerCase()) ||
        alt.brandName.toLowerCase().includes(m.name.toLowerCase())
    );

    const medId = alt.medicineId || matchedMed?.id;
    const fefoResult = medId
      ? PharmacyService.getFefoBatchForMedicine(medId, currentUser?.branchId)
      : null;

    if (!fefoResult?.batch || fefoResult.totalStock <= 0) {
      addToast(`"${alt.brandName}" is out of stock`, 'error');
      return;
    }

    const activeBatch = fefoResult.batch;
    const isInCart = cart.some((i) => i.id === originalItem.id);
    const desiredQty = Math.min(originalItem.qty || 1, fefoResult.totalStock);
    const newSubItem: PharmaCartItem = {
      id: isInCart ? originalItem.id : Date.now(),
      name: `${alt.brandName} ${alt.strength}`.trim(),
      sub: `${alt.genericName} • ${alt.strength}`,
      company: alt.company || alt.manufacturer || matchedMed?.manufacturer || 'Approved Pharma',
      price: alt.price || Number(activeBatch.sellingPrice) || matchedMed?.sellingPrice || originalItem.price,
      batch: activeBatch.batchNumber,
      exp: activeBatch.expiryDate,
      qty: desiredQty,
      disc: 0,
      isUrgent: false,
      medicineId: medId,
      batchId: activeBatch.id,
      stock: fefoResult.totalStock,
      purchasePrice:
        alt.purchasePrice ||
        Number(activeBatch.purchasePrice) ||
        matchedMed?.purchasePrice ||
        originalItem.purchasePrice,
      isColdChain: alt.isColdChain ?? originalItem.isColdChain,
      storageTemp: alt.storageTemp ?? originalItem.storageTemp,
      isOphthalmic: alt.isOphthalmic ?? originalItem.isOphthalmic,
      afterOpeningDays: alt.afterOpeningDays ?? originalItem.afterOpeningDays,
      isRxRequired: alt.isRxRequired ?? originalItem.isRxRequired,
      dosageBn: alt.dosageBn ?? originalItem.dosageBn,
      dosageEn: alt.dosageEn ?? originalItem.dosageEn,
    };

    if (isInCart) {
      setCart((prev) => prev.map((item) => (item.id === originalItem.id ? newSubItem : item)));
    } else {
      setCart((prev) => [...prev, newSubItem]);
    }
    setSubstituteTargetItem(null);
    addToast(`ফার্মাসিস্ট অনুমোদিত বিকল্প: ${alt.brandName} (${alt.company || alt.manufacturer}) কার্টে যুক্ত হয়েছে`, 'success');
  };

  // Feature ① Smart Barcode item added handler
  const handleAddFromSmartBarcode = (item: PharmaCartItem) => {
    const cleanName = item.name.toLowerCase().trim();
    const cleanBarcode = item.barcode?.trim().toLowerCase();
    const currentCart = cartRef.current;
    const existing = currentCart.find(
      (i) =>
        (item.medicineId && i.medicineId === item.medicineId) ||
        (cleanBarcode && i.barcode && i.barcode.trim().toLowerCase() === cleanBarcode) ||
        i.name.toLowerCase().trim() === cleanName
    );
    const deltaQty = Math.max(1, item.qty || 1);

    if (existing) {
      const maxStock = existing.stock && existing.stock > 0 ? existing.stock : item.stock || 0;
      const nextQty = existing.qty + deltaQty;
      if (maxStock > 0 && nextQty > maxStock) {
        addToast(`Cannot exceed available stock (${maxStock} units) for ${existing.name}`, 'error');
        return;
      }
      const nextCart = currentCart.map((c) =>
        c.id === existing.id ? { ...c, qty: nextQty, ...(maxStock > 0 ? { stock: maxStock } : {}) } : c
      );
      cartRef.current = nextCart;
      setCart(nextCart);
      addToast(`${existing.name} — Qty: ${nextQty}`, 'info');
    } else {
      const nextCart = [...currentCart, item];
      cartRef.current = nextCart;
      setCart(nextCart);
      addToast(`Added ${item.name} (Qty: ${deltaQty})`, 'success');
    }
  };

  // Feature ② Smart Substitute handler for unavailable/out-of-stock drug
  const handleOpenSubstituteForDrug = (drugName: string) => {
    setIsSmartBarcodeModalOpen(false);
    const existing = cart.find((i) => i.name.toLowerCase().includes(drugName.toLowerCase()));
    if (existing) {
      setSubstituteTargetItem(existing);
    } else {
      const isNapa = drugName.toLowerCase().includes('napa');
      const tempItem: PharmaCartItem = {
        id: Date.now(),
        name: drugName,
        sub: isNapa ? 'Paracetamol 500mg' : 'Esomeprazole 20mg',
        company: isNapa ? 'Beximco Pharmaceuticals Ltd' : 'Healthcare Pharma',
        batch: 'OOS-BATCH',
        exp: 'N/A (Out of Stock)',
        price: isNapa ? 3.50 : 7.00,
        qty: 1,
        disc: 0,
        isUrgent: false,
      };
      setSubstituteTargetItem(tempItem);
    }
  };

  // Feature ③ Price History modal opener
  const handleOpenPriceHistory = (drugName: string = 'Napa 500') => {
    setPriceHistoryTargetDrug(drugName);
    setIsPriceHistoryModalOpen(true);
  };

  const handleOpenSmartBarcode = () => {
    setIsSmartBarcodeModalOpen(true);
  };

  const handleAddFefoItem = (item: FefoQueueItem) => {
    handleFastAddItem(item.name, item.price || 22.00, item.batch, item.exp, item.isUrgent, {
      isColdChain: item.isColdChain,
      medicineId: item.medicineId,
      batchId: item.batchId,
      purchasePrice: item.purchasePrice,
    });
  };

  const handleHoldOrder = () => {
    if (cart.length === 0) {
      addToast('Cannot hold an empty cart', 'error');
      return;
    }

    const mappedItems: any = cart.map(item => ({
      ...item,
      medicineId: item.medicineId || 'unknown-med',
      medicineName: item.name,
      genericName: item.sub,
      strength: item.strength || '',
      dosageForm: 'TABLET',
      rackLocation: item.storageTemp || 'General Storage',
      requiresPrescription: Boolean(item.isRxRequired),
      batchId: item.batchId || 'unknown-batch',
      batchNumber: item.batch,
      expiryDate: item.exp,
      currentBatchStock: item.stock || 0,
      isExpired: false,
      daysToExpiry: 365,
      quantity: item.qty,
      unitPrice: item.price,
      unitCost: item.purchasePrice || 0,
      mrp: item.price,
      discountPercent: item.disc || 0,
      taxRate: 0,
      subtotal: item.price * item.qty,
      taxAmount: 0,
      total: (item.price * item.qty) * (1 - ((item.disc || 0) / 100))
    }));

    const held = PharmacyService.holdSale(mappedItems, 'Walk-In Customer');
    setHeldCount(PharmacyService.getHeldSales().length);
    setCart([]);
    addToast(`Order #${held.holdNumber} placed on hold. Total held: ${PharmacyService.getHeldSales().length}`, 'info');
  };

  // F10 Checkout with DGDA Prescription Check Guardrail
  const handleProcessDispense = () => {
    if (cart.length === 0) {
      addToast('Cannot dispense: Prescription cart is empty', 'error');
      return;
    }

    // Over-selling Guardrail: Block dispatch if any cart item quantity exceeds stock
    const overStockItem = cart.find((i) => i.stock !== undefined && i.stock > 0 && i.qty > i.stock);
    if (overStockItem) {
      addToast(`Cannot dispense ${overStockItem.name}: Requested quantity (${overStockItem.qty}) exceeds available stock (${overStockItem.stock}).`, 'error');
      return;
    }

    const splitPaid = Number(splitCash || 0) + Number(splitMfs || 0) + Number(splitCard || 0);
    const splitRemainingDue = Math.max(0, Number((grandTotal - splitPaid).toFixed(2)));
    if ((paymentMethod === 'due_credit' || (paymentMethod === 'split' && splitRemainingDue > 0.01)) && !selectedCustomer) {
      addToast('Select or search a registered customer phone to record credit due balance', 'error');
      return;
    }

    setIsMobileCheckoutOpen(false);

    // DGDA Guardrail: Only prompt for missing doctor info when sale came from Prescription Hub without a prescriber
    const rxRestrictedItems = cart.filter((i) => i.isRxRequired);
    if (isPrescriptionHubSale && rxRestrictedItems.length > 0 && !selectedDoctor) {
      setIsRxWarningModalOpen(true);
      return;
    }

    setIsF10ModalOpen(true);
  };

  const handleConfirmF10Dispatch = async (method: string, phoneOverride?: string) => {
    setIsF10ModalOpen(false);
    const invoiceNumber = draftInvoiceNumber;
    const rawGrossSubtotal = Number(cart.reduce((sum, item) => sum + item.price * item.qty, 0).toFixed(2));
    const itemLevelDiscount = Number(Math.max(0, rawGrossSubtotal - subtotal).toFixed(2));
    const totalDiscount = Number((itemLevelDiscount + discount).toFixed(2));
    const splitPaidSum = Number(splitCash || 0) + Number(splitMfs || 0) + Number(splitCard || 0);
    const splitRemainingDue =
      paymentMethod === 'split'
        ? Math.max(0, Number((grandTotal - splitPaidSum).toFixed(2)))
        : 0;
    const splitChangeReturn =
      paymentMethod === 'split'
        ? Math.max(0, Number((splitPaidSum - grandTotal).toFixed(2)))
        : 0;

    const resolvedCashTendered =
      paymentMethod === 'cash'
        ? tenderedAmount >= grandTotal
          ? tenderedAmount
          : grandTotal
        : paymentMethod === 'split'
        ? Number(splitCash || 0)
        : 0;
    const resolvedChangeGiven =
      paymentMethod === 'cash'
        ? Number(Math.max(0, resolvedCashTendered - grandTotal).toFixed(2))
        : splitChangeReturn;
    const resolvedTimestamp = new Date().toISOString();
    const resolvedPaymentMethod =
      paymentMethod === 'mfs'
        ? 'bkash_nagad'
        : paymentMethod === 'card'
        ? 'card'
        : paymentMethod === 'due_credit'
        ? 'credit'
        : paymentMethod === 'split'
        ? 'split'
        : 'cash';

    const cashPaidAmount =
      paymentMethod === 'cash'
        ? grandTotal
        : paymentMethod === 'split'
        ? Math.max(0, Number(splitCash || 0) - splitChangeReturn)
        : 0;
    const mfsOrCardPaidAmount =
      paymentMethod === 'card' || paymentMethod === 'mfs'
        ? grandTotal
        : paymentMethod === 'split'
        ? Number(splitMfs || 0) + Number(splitCard || 0)
        : 0;
    const duePaidAmount =
      paymentMethod === 'due_credit'
        ? grandTotal
        : paymentMethod === 'split'
        ? splitRemainingDue
        : 0;

    const resolvedPaymentStatus: 'paid' | 'partially_paid' | 'due' =
      duePaidAmount >= grandTotal - 0.01 && grandTotal > 0
        ? 'due'
        : duePaidAmount > 0.01
        ? 'partially_paid'
        : 'paid';

    const resolvedTrxRef =
      paymentMethod === 'mfs' || (paymentMethod === 'split' && splitMfs > 0)
        ? mfsTrxId.trim()
          ? `${mfsProvider}: ${mfsTrxId.trim()}`
          : mfsProvider
        : undefined;

    const resolvedCashierName = currentUser?.name || 'Duty Pharmacist';
    const activeBranch = BranchService.resolveBranch(currentUser?.branchId, currentUser?.branchName);
    const resolvedBranchId = activeBranch?.id || currentUser?.branchId || 'HQ-MAIN';
    const resolvedBranchName = activeBranch?.name || currentUser?.branchName || 'Main Branch';
    const resolvedBranchCode = activeBranch?.code || 'HQ-MAIN';
    const resolvedBranchAddress = activeBranch?.address || '';
    const resolvedBranchPhone = activeBranch?.phone || '';
    const resolvedDgdaLicense = activeBranch?.licenseNo || '';

    const memoSnapshot = {
      orderNumber: invoiceNumber,
      invoiceDate: resolvedTimestamp,
      cart: [...cart],
      subtotal: rawGrossSubtotal,
      discount: totalDiscount,
      discountPercent: specialDiscPercent,
      tax,
      vatPercent: isVatEnabled ? vatPercent : 0,
      roundOff,
      grandTotal,
      paymentMethod: resolvedPaymentMethod,
      paymentStatus: resolvedPaymentStatus,
      tenderedAmount: resolvedCashTendered,
      changeDue: resolvedChangeGiven,
      cashPaid: cashPaidAmount,
      mfsOrCardPaid: mfsOrCardPaidAmount,
      mfsOrCardRef: resolvedTrxRef,
      dueAmount: duePaidAmount,
      doctor: isPrescriptionHubSale ? selectedDoctor : null,
      customerName: selectedCustomer?.name || 'Walk-In Customer',
      customerPhone: phoneOverride?.trim() || selectedCustomer?.phone || '',
      customerCode: selectedCustomer?.id,
      customerLoyaltyPoints: selectedCustomer?.loyaltyPoints,
      cashierName: resolvedCashierName,
      cashierRole: currentUser?.roleName || 'Pharmacist',
      branchId: resolvedBranchId,
      branchName: resolvedBranchName,
      branchCode: resolvedBranchCode,
      branchAddress: resolvedBranchAddress,
      branchPhone: resolvedBranchPhone,
      dgdaLicense: resolvedDgdaLicense,
    };

    try {
      const totalCost = cart.reduce((sum, item) => sum + ((item.purchasePrice || 0) * item.qty), 0);

      const newSale: any = {
        id: `sale-${Date.now()}`,
        invoiceNumber,
        date: resolvedTimestamp.split('T')[0],
        timestamp: resolvedTimestamp,
        customerId: selectedCustomer?.id,
        customerName: memoSnapshot.customerName,
        customerPhone: memoSnapshot.customerPhone,
        dueAmount: memoSnapshot.dueAmount,
        cashTendered: resolvedCashTendered,
        changeGiven: resolvedChangeGiven,
        roundOff,
        notes: resolvedTrxRef ? `METHOD:${resolvedPaymentMethod} | ${resolvedTrxRef}` : `METHOD:${resolvedPaymentMethod}`,
        splitDetails:
          paymentMethod === 'split'
            ? {
                cashAmount: cashPaidAmount,
                mobileAmount: Number(splitMfs || 0),
                mobileProvider: splitMfs > 0 ? mfsProvider : undefined,
                mobileTrxId: mfsTrxId.trim() || undefined,
                cardAmount: Number(splitCard || 0),
              }
            : paymentMethod === 'mfs'
            ? {
                mobileAmount: grandTotal,
                mobileProvider: mfsProvider,
                mobileTrxId: mfsTrxId.trim() || undefined,
              }
            : undefined,
        items: cart.map(item => ({
          medicineId: item.medicineId || 'unknown-med',
          medicineName: item.name,
          genericName: item.sub,
          batchId: item.batchId || 'unknown-batch',
          batchNumber: item.batch,
          expiryDate: item.exp,
          quantity: item.qty,
          unitPrice: item.price,
          unitCost: item.purchasePrice || 0,
          mrp: item.price, // assuming MRP is price
          discountPercent: item.disc,
          taxRate: 0,
          subtotal: Number((item.price * item.qty).toFixed(2)),
          taxAmount: 0,
          total: Number(((item.price * item.qty) * (1 - (item.disc / 100))).toFixed(2))
        })),
        subtotal: rawGrossSubtotal,
        discountTotal: totalDiscount,
        taxTotal: tax,
        grandTotal,
        totalCost,
        grossProfit: grandTotal - tax - totalCost,
        paymentMethod: resolvedPaymentMethod,
        paymentStatus: resolvedPaymentStatus,
        cashierId: currentUser?.id || 'user-super-admin-01',
        cashierName: resolvedCashierName,
        branchId: resolvedBranchId,
        branchName: resolvedBranchName,
      };

      await PharmacyService.completeSale(newSale);
      if (selectedCustomer) {
        if (loyaltyApplied && (selectedCustomer.loyaltyPoints || 0) > 0) {
          CustomerService.redeemLoyaltyPoints(
            selectedCustomer.id,
            selectedCustomer.loyaltyPoints,
            invoiceNumber,
            currentUser?.name
          );
          setLoyaltyApplied(false);
        }
        if (duePaidAmount > 0.01) {
          CustomerService.recordCreditSale({
            customerId: selectedCustomer.id,
            invoiceNumber,
            totalAmount: grandTotal,
            amountPaidNow: Math.max(0, Number((grandTotal - duePaidAmount).toFixed(2))),
            dueAmount: duePaidAmount,
            collectedBy: currentUser?.name,
          });
        } else {
          CustomerService.awardLoyaltyPoints(
            selectedCustomer.id,
            invoiceNumber,
            grandTotal,
            currentUser?.name
          );
        }
      }
      setRefreshTrigger(prev => prev + 1); // Trigger catalog refresh

      AuditService.recordAuditLog({
        userId: currentUser?.id || 'usr-cashier-01',
        userName: resolvedCashierName,
        userRole: currentUser?.roleName || 'Cashier',
        action: 'DISPENSE',
        module: 'pos',
        targetEntityId: invoiceNumber,
        targetEntityType: 'SaleInvoice',
        summary: `Dispensed & checked out ${cart.length} item(s) (৳${grandTotal.toFixed(2)}) via ${method.toUpperCase()} tender at Counter 01`,
        beforeState: null,
        afterState: {
          totalAmount: grandTotal,
          subtotal,
          discount,
          tax,
          paymentMethod,
          dispatchMethod: method,
          itemsCount: cart.length,
          doctorAssigned: isPrescriptionHubSale && selectedDoctor?.name ? selectedDoctor.name : 'Over The Counter (OTC)',
          status: 'completed'
        }
      });
    } catch (error) {
      console.error("Checkout processing failed", error);
    }

    setLastCompletedMemo(memoSnapshot);
    setDraftInvoiceNumber(createNextInvoiceNumber());
    setMfsTrxId('');
    setSplitCash(0);
    setSplitMfs(0);
    setSplitCard(0);
    setCart([]);
    setSelectedDoctor(null);
    setIsPrescriptionHubSale(false);
    setSpecialDiscPercent(0);
    setIsVatEnabled(false);
    setLoyaltyApplied(false);

    addToast(
      method === 'save_show'
        ? `Sale saved (${invoiceNumber}) — showing receipt`
        : `Dispensed verified! Receipt dispatched via ${method.toUpperCase()}`,
      'success'
    );

    if (method === 'whatsapp') {
      const waLabel =
        resolvedPaymentMethod === 'split'
          ? 'SPLIT SETTLEMENT'
          : resolvedPaymentMethod === 'bkash_nagad'
          ? `MFS (${mfsProvider})`
          : resolvedPaymentMethod === 'credit'
          ? 'CREDIT / DUE'
          : resolvedPaymentMethod.toUpperCase();
      const waUrl = buildWhatsAppReceiptUrl({
        phone: memoSnapshot.customerPhone,
        branchName: resolvedBranchName,
        orderNumber: memoSnapshot.orderNumber,
        dateTimeText: new Date(memoSnapshot.invoiceDate).toLocaleString('en-GB'),
        customerName: memoSnapshot.customerName,
        cart: memoSnapshot.cart,
        subtotal: memoSnapshot.subtotal,
        discount: memoSnapshot.discount,
        tax: memoSnapshot.tax,
        grandTotal: memoSnapshot.grandTotal,
        paymentMethodLabel: waLabel,
        paidAmount: Math.max(0, memoSnapshot.grandTotal - memoSnapshot.dueAmount),
        dueAmount: memoSnapshot.dueAmount,
        trxRef: memoSnapshot.mfsOrCardRef,
      });
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } else if (method === 'save_show') {
      setShowCompletedMemo(true);
      setAutoPrintThermal(false);
      setIsThermalModalOpen(true);
    } else if (method === 'print' || method === 'both') {
      setShowCompletedMemo(true);
      setAutoPrintThermal(true);
      setIsThermalModalOpen(true);
    }
  };

  useEffect(() => {
    setLastCompletedMemo(null);
    setShowCompletedMemo(false);
    setAutoPrintThermal(false);
  }, [currentUser?.id, currentUser?.branchId]);

  useEffect(() => {
    if (activeTab === 'pos') {
      const t = setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [activeTab]);

  // Stable global keyboard shortcut listener (avoids re-attaching on every cart/doctor tick)
  const shortcutRef = useRef({
    handleHoldOrder: () => {},
    handleProcessDispense: () => {},
    activeTab: 'pos' as PharmaNavTab,
  });
  shortcutRef.current = { handleHoldOrder, handleProcessDispense, activeTab };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'F2') {
        e.preventDefault();
        if (shortcutRef.current.activeTab !== 'pos') {
          setActiveTab('pos');
        }
        setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (e.key === 'F3') {
        e.preventDefault();
        setIsSmartBarcodeModalOpen(true);
      } else if (e.key === 'F8') {
        e.preventDefault();
        shortcutRef.current.handleHoldOrder();
      } else if (e.key === 'F10') {
        e.preventDefault();
        shortcutRef.current.handleProcessDispense();
      } else if (e.key === 'Escape') {
        setIsCommandPaletteOpen(false);
        setIsMobileCheckoutOpen(false);
        setShowSearchDropdown(false);
        setIsF10ModalOpen(false);
        setIsThermalModalOpen(false);
        setShowCompletedMemo(false);
        setIsRxWarningModalOpen(false);
        setSubstituteTargetItem(null);
        setIsSmartBarcodeModalOpen(false);
        setIsPriceHistoryModalOpen(false);
        setIsMobileMenuOpen(false);
        if (shortcutRef.current.activeTab === 'pos') {
          setTimeout(() => searchInputRef.current?.focus(), 50);
        }
      } else if (e.ctrlKey && e.key === 'p') {
        e.preventDefault();
        setShowCompletedMemo(false);
        setAutoPrintThermal(false);
        setIsThermalModalOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Global Hardware Barcode Gun Wedge Listener (HID Scanner support)
  useBarcodeScanner({
    enabled:
      activeTab === 'pos' &&
      !isF10ModalOpen &&
      !isThermalModalOpen &&
      !isRxWarningModalOpen &&
      !isSmartBarcodeModalOpen &&
      !isHeldOrdersModalOpen &&
      !isCommandPaletteOpen &&
      !substituteTargetItem &&
      !isAnomalyModalOpen &&
      !isPriceHistoryModalOpen,
    onScan: (scannedCode) => {
      const code = scannedCode.trim().toLowerCase();
      if (!code) return false;

      // 1. Search live medicines & FEFO batches
      const liveMeds = PharmacyService.getMedicines();
      const matched = liveMeds.find(
        (m) =>
          (m.barcode && m.barcode.trim().toLowerCase() === code) ||
          (m.sku && m.sku.trim().toLowerCase() === code) ||
          (m.name && m.name.trim().toLowerCase() === code)
      );

      let itemToAdd: any = null;

      if (matched) {
        const fefo = PharmacyService.getFefoBatchForMedicine(matched.id, currentUser?.branchId);
        if (!fefo.batch || fefo.totalStock <= 0) {
          addToast(`"${matched.name}" is out of stock`, 'error');
          return false;
        }
        itemToAdd = {
          name: matched.name,
          price: Number(fefo.batch.sellingPrice) || matched.sellingPrice || 0,
          batch: fefo.batch.batchNumber,
          exp: fefo.batch.expiryDate,
          isUrgent: false,
          extra: {
            medicineId: matched.id,
            batchId: fefo.batch.id,
            sub: matched.genericName || matched.strength || '',
            company: matched.manufacturer || '',
            isColdChain: (matched.rackLocation || '').toLowerCase().includes('fridge'),
            storageTemp: matched.rackLocation || 'Room Temp',
            isRxRequired: matched.requiresPrescription || false,
            dosageEn: matched.description || '',
            dosageBn: matched.description || '',
            purchasePrice: Number(fefo.batch.purchasePrice) || matched.purchasePrice || 0,
            stock: fefo.totalStock,
            barcode: matched.barcode || matched.sku || code,
            packSize: matched.packSize || 10,
          },
        };
      }

      if (itemToAdd) {
        handleFastAddItem(
          itemToAdd.name,
          itemToAdd.price,
          itemToAdd.batch,
          itemToAdd.exp,
          itemToAdd.isUrgent,
          itemToAdd.extra
        );
        setSearchQuery('');
        setShowSearchDropdown(false);
        searchInputRef.current?.focus();
        return true;
      } else {
        addToast(`Barcode not recognized: "${scannedCode}"`, 'error');
        setSearchQuery(scannedCode);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return false;
      }
    }
  });

  const handleNavSelect = (tab: PharmaNavTab) => {
    setActiveTab(tab);
    setIsMobileMenuOpen(false);
    if (onNavigateToTab) {
      onNavigateToTab(tab);
    }
  };

  return (
    <div className="app-dvh w-full overflow-hidden flex bg-[#F4F7FA] dark:bg-[#0c1017] text-slate-800 dark:text-slate-100 font-sans antialiased selection:bg-emerald-500 selection:text-white">
      {/* Toast Notification Stack */}
      <div className="fixed bottom-20 lg:bottom-5 left-3 right-3 sm:left-auto sm:right-6 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg pointer-events-auto transition-all animate-slide-up ${
              t.type === 'success'
                ? 'bg-emerald-600 text-white shadow-emerald-700/25'
                : t.type === 'error'
                ? 'bg-rose-600 text-white shadow-rose-700/25'
                : 'bg-slate-900 text-white dark:bg-slate-800'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {t.type === 'error' && <AlertTriangle className="w-4 h-4 shrink-0" />}
            {t.type === 'info' && <Info className="w-4 h-4 shrink-0" />}
            <span className="flex-1">{t.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((toast) => toast.id !== t.id))}
              className="ml-2 hover:opacity-75 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Primary Sidebar (Desktop + Mobile Slide-Over Drawer) */}
      <PharmaPulseSidebar
        activeTab={activeTab}
        onSelectTab={handleNavSelect}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onExpiringClick={() => setActiveTab('batches_expiry')}
        language={language}
      />

      {/* Main App Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top App Header */}
        <PharmaPulseHeader
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
          language={language}
          onToggleLanguage={(nextLang) => {
            const target = nextLang || (language === 'EN' ? 'BN' : 'EN');
            setLanguage(target);
            setIsBengaliReceipt(target === 'BN');
            setLocale(target === 'BN' ? 'bn' : 'en');
          }}
          onOpenSettings={() => setActiveTab('settings')}
          onOpenShortcuts={() =>
            addToast('Hotkeys: Ctrl+K / F2 (Search), F3 (Smart Barcode), F8 (Hold), F10 (Dispense), Ctrl+P (Sales Memo)', 'info')
          }
          onHoldOrder={handleHoldOrder}
          onOpenBarcodeScanner={handleOpenSmartBarcode}
          onOpenInventoryAnomalies={() => setIsAnomalyModalOpen(true)}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          activeTab={activeTab}
          onQuickAddMedicine={(med, fefoBatch, totalStock) => {
            if (!fefoBatch || totalStock <= 0) {
              addToast(`"${med.name}" is out of stock`, 'error');
              return;
            }
            setActiveTab('pos');
            handleFastAddItem(
              med.name,
              Number(fefoBatch.sellingPrice) || Number(med.sellingPrice || med.mrp) || 0,
              fefoBatch.batchNumber,
              fefoBatch.expiryDate,
              false,
              {
                medicineId: med.id,
                batchId: fefoBatch.id,
                sub: med.genericName || med.strength || '',
                company: med.manufacturer || '',
                isColdChain: (med.rackLocation || '').toLowerCase().includes('fridge'),
                storageTemp: med.rackLocation || 'Room Temp',
                isRxRequired: med.requiresPrescription || false,
                purchasePrice: Number(fefoBatch.purchasePrice) || Number(med.purchasePrice) || 0,
                stock: totalStock,
                barcode: med.barcode || med.sku,
                packSize: med.packSize || 10,
              }
            );
          }}
          onInspectMedicineInInventory={(med) => {
            setInventorySearchTarget({ query: med.name, nonce: Date.now() });
            setActiveTab('inventory');
          }}
          isCompactPos={isCompactPos}
          onToggleCompactPos={handleToggleCompactPos}
          anomalyCount={3}
          onSearchFocus={() => {
            if (activeTab !== 'pos') {
              setIsCommandPaletteOpen(true);
              return;
            }
            setTimeout(() => {
              searchInputRef.current?.focus();
            }, 80);
          }}
        />

        {/* Scrollable Content View */}
        <main className="flex-1 overflow-y-auto px-2.5 sm:px-4 md:px-6 py-3 sm:py-5 pb-28 lg:pb-6 flex flex-col gap-4 sm:gap-5 w-full">
          <TabErrorBoundary tabId={activeTab}>
            <Suspense fallback={<TabLoadingFallback />}>
            <div key={activeTab} className="w-full flex flex-col gap-4 sm:gap-5">
              {/* Main POS Interface */}
              {activeTab === 'pos' && (
            <>
              {/* Central Layout: 8 cols Cart & Search + 4 cols Sticky Checkout & Billing */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
                {/* Left 8 Cols: Omnibox Search, Hotkeys Ribbon & Active Cart */}
                <div className="lg:col-span-8 flex flex-col gap-4">
                  <PharmaPulseCart
                    cart={cart}
                    orderNumber={draftInvoiceNumber}
                    onUpdateQty={handleUpdateQty}
                    onSetQty={handleSetQty}
                    onSetDisc={handleSetDisc}
                    onSetPrice={handleSetPrice}
                    onRemoveItem={handleRemoveItem}
                    onClearCart={handleClearCart}
                    onFastAddItem={handleFastAddItem}
                    onSwitchAlternative={handleSwitchAlternative}
                    heldCount={heldCount}
                    onHoldCart={handleHoldOrder}
                    onOpenHeldOrdersModal={() => setIsHeldOrdersModalOpen(true)}
                    onProcessCheckout={handleProcessDispense}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    showSearchDropdown={showSearchDropdown}
                    onSetShowSearchDropdown={setShowSearchDropdown}
                    searchInputRef={searchInputRef}
                    onOpenSubstituteModal={(item) => setSubstituteTargetItem(item)}
                    onOpenPriceHistoryModal={handleOpenPriceHistory}
                    onOpenSmartBarcodeModal={handleOpenSmartBarcode}
                    refreshTrigger={refreshTrigger}
                    isCompact={isCompactPos}
                    onSetSaleUnit={handleSetSaleUnit}
                    onMergeDuplicateGeneric={handleMergeDuplicateGeneric}
                  />
                </div>

                {/* Right 4 Cols: Sticky Checkout & Billing on PC (Desktop only — Mobile opens Slide-Up Sheet) */}
                <div id="pos-checkout-section" className="hidden lg:flex lg:col-span-4 flex-col gap-4 lg:sticky lg:top-0">
                  <PharmaPulseCheckout
                    subtotal={subtotal}
                    discount={discount}
                    tax={tax}
                    roundOff={roundOff}
                    grandTotal={grandTotal}
                    loyaltyApplied={loyaltyApplied}
                    onToggleLoyalty={() => {
                      setLoyaltyApplied(!loyaltyApplied);
                      addToast(
                        loyaltyApplied
                          ? 'Removed loyalty points discount'
                          : selectedCustomer && selectedCustomer.loyaltyPoints
                          ? `Applied ${selectedCustomer.loyaltyPoints} Member Points (-৳${loyaltyDiscount.toFixed(2)})`
                          : 'Applied loyalty discount',
                        'success'
                      );
                    }}
                    specialDiscPercent={specialDiscPercent}
                    onChangeSpecialDiscPercent={(pct) => {
                      if (pct > maxAllowedDisc) {
                        addToast(`Special discount capped at ${maxAllowedDisc}% for your role`, 'error');
                      }
                      setSpecialDiscPercent(Math.max(0, Math.min(maxAllowedDisc, pct)));
                    }}
                    onToggleSpecialDisc={() => {
                      const targetDisc = specialDiscPercent === 5 ? 10 : 5;
                      const newDisc = Math.min(maxAllowedDisc, targetDisc);
                      if (targetDisc > maxAllowedDisc) {
                        addToast(`Special discount capped at ${maxAllowedDisc}% for your role`, 'error');
                      }
                      setSpecialDiscPercent(newDisc);
                      addToast(`Special discount adjusted to ${newDisc}%`, 'info');
                    }}
                    isVatEnabled={isVatEnabled}
                    onToggleVat={() => {
                      setIsVatEnabled(!isVatEnabled);
                      addToast(
                        !isVatEnabled ? `Govt VAT (${vatPercent}%) applied` : 'Govt VAT removed (0%)',
                        'info'
                      );
                    }}
                    vatPercent={vatPercent}
                    onChangeVatPercent={setVatPercent}
                    paymentMethod={paymentMethod}
                    onSelectPaymentMethod={(m) => {
                      setPaymentMethod(m);
                      if (m === 'split') {
                        const half = Math.round(grandTotal / 2);
                        setSplitCash(half);
                        setSplitMfs(Math.max(0, grandTotal - half));
                        setSplitCard(0);
                      }
                      if (m === 'card') addToast('Card POS terminal ready', 'info');
                      if (m === 'mfs') addToast('bKash/Nagad merchant QR active', 'info');
                    }}
                    isCompact={isCompactPos}
                    mfsProvider={mfsProvider}
                    onChangeMfsProvider={setMfsProvider}
                    mfsTrxId={mfsTrxId}
                    onChangeMfsTrxId={setMfsTrxId}
                    splitCash={splitCash}
                    onChangeSplitCash={setSplitCash}
                    splitMfs={splitMfs}
                    onChangeSplitMfs={setSplitMfs}
                    splitCard={splitCard}
                    onChangeSplitCard={setSplitCard}
                    tenderedAmount={tenderedAmount}
                    onChangeTendered={setTenderedAmount}
                    changeDue={changeDue}
                    onProcessDispense={handleProcessDispense}
                    onPrintThermal={() => {
                      setShowCompletedMemo(false);
                      setAutoPrintThermal(false);
                      setIsThermalModalOpen(true);
                    }}
                    onHoldOrder={handleHoldOrder}
                    onAddFefoItem={handleAddFefoItem}
                    selectedDoctor={selectedDoctor}
                    onSelectDoctor={setSelectedDoctor}
                    selectedCustomer={selectedCustomer}
                    onSelectCustomer={setSelectedCustomer}
                    isBengaliReceipt={isBengaliReceipt}
                    onToggleBengaliReceipt={() => setIsBengaliReceipt(!isBengaliReceipt)}
                  />
                </div>
              </div>
            </>
          )}

          {/* Sub-Module Views inside PharmaPulse Enterprise Layout */}
          {activeTab === 'invoice_sales_ledger' && (
            <div className="w-full">
              <InvoiceSalesCashLedgerView
                onOpenFullPos={() => setActiveTab('pos')}
                onNavigateTab={(tab) => setActiveTab(tab as PharmaNavTab)}
              />
            </div>
          )}

          {activeTab === 'cashbook_expenses' && (
            <div className="w-full">
              <DailyCashbookExpensesView
                onOpenFullPos={() => setActiveTab('pos')}
                onNavigateTab={(tab) => setActiveTab(tab as PharmaNavTab)}
              />
            </div>
          )}

          {activeTab === 'executive_dashboard' && (
            <div className="w-full">
              <ExecutiveDashboardView onNavigateToTab={(tab) => setActiveTab(tab as PharmaNavTab)} />
            </div>
          )}

          {activeTab === 'prescriptions' && (
            <div className="w-full">
              <PrescriptionView
                onDispenseRxInPOS={(rx) => {
                  const medicines = PharmacyService.getMedicines();
                  const rawMedications = (rx as any).medications || (rx as any).items || [];
                  const rxCartItems: PharmaCartItem[] = rawMedications.map((item: any, idx: number) => {
                    const med = medicines.find(m => (item.medicineId && m.id === item.medicineId) || m.name.toLowerCase() === (item.medicineName || '').toLowerCase());
                    const medId = med ? med.id : (item.medicineId || '');
                    const fefo = medId ? PharmacyService.getFefoBatchForMedicine(medId) : { batch: null, totalStock: 0 };
                    const batch = fefo.batch;

                    return {
                      id: Date.now() + idx,
                      medicineId: medId,
                      batchId: batch ? batch.id : undefined,
                      name: med ? med.name : (item.medicineName || 'Medicine'),
                      sub: med?.genericName || '',
                      company: med?.manufacturer || '',
                      batch: batch ? batch.batchNumber : 'BATCH-01',
                      exp: batch ? batch.expiryDate : '2026-12-31',
                      price: batch ? Number(batch.sellingPrice) : ((med as any)?.sellingPrice || 10),
                      purchasePrice: batch ? Number(batch.purchasePrice) : 0,
                      qty: item.quantity || 1,
                      disc: 0,
                      isRxRequired: true,
                      stock: batch ? batch.currentStock : (fefo.totalStock || 50),
                      dosageEn: item.dosage || '',
                    };
                  });

                  setCart((prev) => [...prev, ...rxCartItems]);
                  setIsPrescriptionHubSale(true);
                  setSelectedDoctor(
                    rx.doctorName?.trim()
                      ? {
                          id: rx.id,
                          name: rx.doctorName.trim(),
                          degrees: '',
                          bmdcReg: rx.doctorRegNumber?.trim() || '',
                          speciality: rx.diagnosis?.trim() || '',
                          hospital: rx.clinicHospital?.trim() || '',
                        }
                      : null
                  );
                  setActiveTab('pos');
                  addToast(`Loaded ${rxCartItems.length} item(s) from prescription #${rx.id || rx.prescriptionNumber} into cart`, 'success');
                }}
              />
            </div>
          )}

          {activeTab === 'inventory' && (
            <div className="w-full">
              <InventoryView externalSearch={inventorySearchTarget} />
            </div>
          )}

          {activeTab === 'purchases' && (
            <div className="w-full">
              <PurchaseOrdersView />
            </div>
          )}

          {activeTab === 'multi_branch' && (
            <div className="w-full">
              <MultiBranchHub onOpenPosForBranch={(_branchId) => setActiveTab('pos')} />
            </div>
          )}

          {activeTab === 'accounts' && (
            <div className="w-full">
              <AccountingAnalyticsView />
            </div>
          )}

          {activeTab === 'analytics' && (
            <div className="flex flex-col gap-5 w-full">
              {/* Pharmacy Analytics & Intelligence Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      AI &amp; Real-Time Telemetry
                    </span>
                    <span className="text-xs text-slate-400">• DGDA / Hospital Grade</span>
                  </div>
                  <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                    Pharmacy Analytics &amp; Intelligence
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Comprehensive operational intelligence, dynamic AI stock safety thresholds, margins, and sales telemetry.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {/* Multi-Branch Filter Selector */}
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="analytics-branch-selector"
                      value={analyticsBranchId}
                      onChange={(e) => setAnalyticsBranchId(e.target.value)}
                      className="pl-8 pr-7 py-2 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs focus:ring-2 focus:ring-indigo-500 cursor-pointer appearance-none"
                    >
                      <option value="all">🌐 All Branches (Consolidated)</option>
                      {branches.map(b => (
                        <option key={b.id} value={b.id}>
                          🏥 {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={() => setIsAnomalyModalOpen(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>AI Inventory Anomalies (5)</span>
                  </button>
                </div>
              </div>

              {/* Operational KPI Metric Strip */}
              <PharmaPulseKpiRow selectedBranchId={analyticsBranchId} />

              {/* Main Analytics Body */}
              <div className="w-full">
                <DashboardView 
                  selectedBranchId={analyticsBranchId}
                  hideHeaderBanner={true}
                  onNavigateTab={(tab) => setActiveTab(tab as PharmaNavTab)} 
                />
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            (isSuperAdmin || currentUser?.roleCode === 'super_admin') ? (
              <div className="w-full">
                <RoleManagementView />
              </div>
            ) : (
              <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-red-200 dark:border-red-900/50 m-6 max-w-lg mx-auto shadow-lg">
                <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center mx-auto mb-3">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Access Restricted</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Settings & Roles is strictly restricted to Super Admin only.
                </p>
                <button
                  onClick={() => setActiveTab('pos')}
                  className="mt-4 px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 transition"
                >
                  Return to POS Billing
                </button>
              </div>
            )
          )}

          {activeTab === 'database_control' && (
            (isSuperAdmin || currentUser?.roleCode === 'super_admin') ? (
              <div className="w-full">
                <DatabaseControlView />
              </div>
            ) : (
              <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-red-200 dark:border-red-900/50 m-6 max-w-lg mx-auto shadow-lg">
                <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center mx-auto mb-3">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Access Restricted</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Database Control &amp; Purge Center is strictly restricted to Super Admin only.
                </p>
                <button
                  onClick={() => setActiveTab('pos')}
                  className="mt-4 px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 transition"
                >
                  Return to POS Billing
                </button>
              </div>
            )
          )}

          {/* Operations Sub-Menu Views */}
          {activeTab === 'command_center' && (
            <div className="w-full">
              <PharmacyCommandCenter
                onOpenPos={() => setActiveTab('pos')}
                onOpenBarcodeScanner={handleOpenSmartBarcode}
                onOpenPriceHistory={(name) => handleOpenPriceHistory(name || 'Napa 500')}
                onOpenSubstitute={(name) => handleOpenSubstituteForDrug(name || 'Napa 500')}
                onOpenExpiryView={() => setActiveTab('batches_expiry')}
                onNavigateTab={(tab) => setActiveTab(tab as any)}
              />
            </div>
          )}

          {activeTab === 'returns' && (
            <div className="w-full">
              <SalesReturnView />
            </div>
          )}

          {activeTab === 'customers' && (
            <div className="w-full">
              <CustomerManagementView />
            </div>
          )}

          {activeTab === 'adjustments_audit' && (
            <div className="w-full">
              <StockAdjustmentAuditView />
            </div>
          )}

          {activeTab === 'batches_expiry' && (
            <div className="w-full">
              <BatchExpiryView />
            </div>
          )}
            </div>
            </Suspense>
          </TabErrorBoundary>
        </main>

        {/* Mobile Floating Quick-Checkout Strip (visible on < lg when POS cart has items) */}
        {activeTab === 'pos' && cart.length > 0 && (
          <div className="lg:hidden px-3 py-2 bg-slate-900 dark:bg-slate-950 text-white border-t border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] text-slate-400 font-semibold">
                {cart.length} item(s) • {cart.reduce((s, i) => s + i.qty, 0)} unit(s)
              </span>
              <span className="font-mono text-sm font-black text-emerald-400">
                Net: ৳{grandTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsMobileCheckoutOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-700 transition cursor-pointer"
              >
                Checkout ▲
              </button>
              <button
                type="button"
                onClick={handleProcessDispense}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
              >
                Dispense
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom Quick-Navigation Bar (< lg) */}
        <nav
          aria-label="Mobile quick navigation"
          data-no-translate="true"
          className="lg:hidden bg-white dark:bg-[#12161f] border-t border-slate-200 dark:border-slate-800 px-1 pt-1.5 pb-1.5 pb-safe grid grid-cols-5 gap-1 shrink-0 z-20"
        >
          {[
            { id: 'pos' as PharmaNavTab, label: 'POS', icon: ShoppingCart, badge: cart.length },
            { id: 'invoice_sales_ledger' as PharmaNavTab, label: 'Sales', icon: Receipt },
            { id: 'cashbook_expenses' as PharmaNavTab, label: 'Cashbook', icon: Wallet },
            { id: 'inventory' as PharmaNavTab, label: 'Stock', icon: Boxes },
          ].map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => handleNavSelect(nav.id)}
                className={`relative flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>{nav.label}</span>
                {nav.badge && nav.badge > 0 ? (
                  <span className="absolute top-0.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-black flex items-center justify-center">
                    {nav.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${
              isMobileMenuOpen
                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Menu className="w-4 h-4 mb-0.5" />
            <span>Menu</span>
          </button>
        </nav>
      </div>

      {/* F10 Dispatch Modal */}
      <F10DispatchModal
        isOpen={isF10ModalOpen}
        onClose={() => {
          setIsF10ModalOpen(false);
          setTimeout(() => searchInputRef.current?.focus(), 50);
        }}
        orderNumber={draftInvoiceNumber}
        totalAmount={grandTotal}
        customerPhone={selectedCustomer?.phone || ''}
        onConfirmDispatch={handleConfirmF10Dispatch}
      />

      {/* Official English Sales Memo / Tax Invoice Modal */}
      {(() => {
        const useCompleted = Boolean(
          lastCompletedMemo && (autoPrintThermal || showCompletedMemo)
        );
        const liveGrossSubtotal = Number(cart.reduce((sum, item) => sum + item.price * item.qty, 0).toFixed(2));
        const liveItemDisc = Number(Math.max(0, liveGrossSubtotal - subtotal).toFixed(2));
        const liveTotalDisc = Number((liveItemDisc + discount).toFixed(2));

        const memoProps = useCompleted && lastCompletedMemo
          ? {
              cart: lastCompletedMemo.cart,
              subtotal: lastCompletedMemo.subtotal,
              discount: lastCompletedMemo.discount,
              discountPercent: lastCompletedMemo.discountPercent,
              tax: lastCompletedMemo.tax,
              vatPercent: lastCompletedMemo.vatPercent,
              roundOff: lastCompletedMemo.roundOff,
              grandTotal: lastCompletedMemo.grandTotal,
              orderNumber: lastCompletedMemo.orderNumber,
              invoiceDate: lastCompletedMemo.invoiceDate,
              paymentMethod: lastCompletedMemo.paymentMethod,
              paymentStatus: lastCompletedMemo.paymentStatus,
              tenderedAmount: lastCompletedMemo.tenderedAmount,
              changeDue: lastCompletedMemo.changeDue,
              cashPaid: lastCompletedMemo.cashPaid,
              mfsOrCardPaid: lastCompletedMemo.mfsOrCardPaid,
              mfsOrCardRef: lastCompletedMemo.mfsOrCardRef,
              dueAmount: lastCompletedMemo.dueAmount,
              doctor: lastCompletedMemo.doctor,
              customerName: lastCompletedMemo.customerName,
              customerPhone: lastCompletedMemo.customerPhone,
              customerCode: lastCompletedMemo.customerCode,
              customerLoyaltyPoints: lastCompletedMemo.customerLoyaltyPoints,
              cashierName: lastCompletedMemo.cashierName,
              cashierRole: lastCompletedMemo.cashierRole,
              branchId: lastCompletedMemo.branchId,
              branchName: lastCompletedMemo.branchName,
              branchCode: (lastCompletedMemo as any).branchCode,
              branchAddress: (lastCompletedMemo as any).branchAddress,
              branchPhone: (lastCompletedMemo as any).branchPhone,
              dgdaLicense: (lastCompletedMemo as any).dgdaLicense,
            }
          : (() => {
              const splitPaidPreview = Number(splitCash || 0) + Number(splitMfs || 0) + Number(splitCard || 0);
              const splitDuePreview = paymentMethod === 'split' ? Math.max(0, Number((grandTotal - splitPaidPreview).toFixed(2))) : 0;
              const draftBranch = BranchService.resolveBranch(currentUser?.branchId, currentUser?.branchName);
              return {
                cart,
                subtotal: liveGrossSubtotal,
                discount: liveTotalDisc,
                discountPercent: specialDiscPercent,
                tax,
                vatPercent: isVatEnabled ? vatPercent : 0,
                roundOff,
                grandTotal,
                orderNumber: draftInvoiceNumber,
                invoiceDate: new Date().toISOString(),
                paymentMethod,
                paymentStatus: 'draft' as const,
                tenderedAmount: paymentMethod === 'cash' ? tenderedAmount : paymentMethod === 'split' ? splitCash : 0,
                changeDue: paymentMethod === 'split' ? Math.max(0, splitPaidPreview - grandTotal) : changeDue,
                cashPaid: paymentMethod === 'cash' ? grandTotal : paymentMethod === 'split' ? splitCash : 0,
                mfsOrCardPaid:
                  paymentMethod === 'card' || paymentMethod === 'mfs'
                    ? grandTotal
                    : paymentMethod === 'split'
                    ? splitMfs + splitCard
                    : 0,
                mfsOrCardRef:
                  paymentMethod === 'mfs' || (paymentMethod === 'split' && splitMfs > 0)
                    ? mfsTrxId.trim()
                      ? `${mfsProvider}: ${mfsTrxId.trim()}`
                      : mfsProvider
                    : undefined,
                dueAmount: paymentMethod === 'due_credit' ? grandTotal : splitDuePreview,
                doctor: isPrescriptionHubSale ? selectedDoctor : null,
                customerName: selectedCustomer?.name || 'Walk-In Customer',
                customerPhone: selectedCustomer?.phone || '',
                customerCode: selectedCustomer?.id,
                customerLoyaltyPoints: selectedCustomer?.loyaltyPoints,
                cashierName: currentUser?.name || 'Duty Pharmacist',
                cashierRole: currentUser?.roleName || 'Pharmacist',
                branchId: draftBranch?.id || currentUser?.branchId || 'HQ-MAIN',
                branchName: draftBranch?.name || currentUser?.branchName || 'Main Branch',
                branchCode: draftBranch?.code,
                branchAddress: draftBranch?.address,
                branchPhone: draftBranch?.phone,
                dgdaLicense: draftBranch?.licenseNo,
              };
            })();

        return (
          <ThermalReceiptModal
            isOpen={isThermalModalOpen}
            onClose={() => {
              setIsThermalModalOpen(false);
              setShowCompletedMemo(false);
              if (autoPrintThermal) {
                setAutoPrintThermal(false);
              }
              if (activeTab === 'pos') {
                setTimeout(() => searchInputRef.current?.focus(), 50);
              }
            }}
            autoPrint={autoPrintThermal}
            {...memoProps}
          />
        );
      })()}

      {/* DGDA Scheduled Medicine / Prescription Guardrail Warning Modal */}
      <RxWarningModal
        isOpen={isRxWarningModalOpen}
        onClose={() => setIsRxWarningModalOpen(false)}
        restrictedItems={cart.filter((i) => i.isRxRequired)}
        doctors={REGISTERED_DOCTORS}
        selectedDoctor={selectedDoctor}
        onSelectDoctor={(doc) => setSelectedDoctor(doc)}
        onProceedWithDoctor={() => {
          setIsRxWarningModalOpen(false);
          setIsF10ModalOpen(true);
          addToast(`Proceeding with Doctor: ${selectedDoctor?.name || 'Unknown'}`, 'success');
        }}
        onProceedWithOverride={(reason) => {
          setIsRxWarningModalOpen(false);
          setIsF10ModalOpen(true);
          addToast(`Emergency Override Logged: ${reason}`, 'info');
        }}
      />

      {/* Feature ② Generic Substitution Modal with Pharmacist Gate */}
      <GenericSubstitutionModal
        isOpen={substituteTargetItem !== null}
        onClose={() => setSubstituteTargetItem(null)}
        currentItem={substituteTargetItem}
        onSelectSubstitute={(alt) => {
          if (substituteTargetItem) {
            handleSelectSubstitute(substituteTargetItem, alt);
          }
        }}
      />

      {/* Feature ① Smart Barcode Modal (Lazy) */}
      {isSmartBarcodeModalOpen && (
        <Suspense fallback={null}>
          <SmartBarcodeModal
            isOpen={isSmartBarcodeModalOpen}
            onClose={() => setIsSmartBarcodeModalOpen(false)}
            onAddToCart={handleAddFromSmartBarcode}
            onOpenSubstituteForUnavailable={handleOpenSubstituteForDrug}
            onOpenPriceHistory={handleOpenPriceHistory}
          />
        </Suspense>
      )}

      {/* Feature ③ Price History Modal (Lazy) */}
      {isPriceHistoryModalOpen && (
        <Suspense fallback={null}>
          <PriceHistoryModal
            isOpen={isPriceHistoryModalOpen}
            onClose={() => setIsPriceHistoryModalOpen(false)}
            initialMedicineName={priceHistoryTargetDrug}
          />
        </Suspense>
      )}

      {/* Feature ④ AI Forecast Dynamic Inventory Anomaly Modal (Lazy) */}
      {isAnomalyModalOpen && (
        <Suspense fallback={null}>
          <InventoryAnomalyModal
            isOpen={isAnomalyModalOpen}
            onClose={() => setIsAnomalyModalOpen(false)}
            onToast={addToast}
          />
        </Suspense>
      )}

      {/* Recall Held Orders Modal (F8) */}
      {isHeldOrdersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-modal-dvh">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-orange-500" />
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  Recall Held Orders ({PharmacyService.getHeldSales().length})
                </h3>
              </div>
              <button
                onClick={() => setIsHeldOrdersModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-3">
              {PharmacyService.getHeldSales().length === 0 ? (
                <div className="text-center py-12 text-slate-400">No held orders currently queued.</div>
              ) : (
                PharmacyService.getHeldSales().map((held) => (
                  <div
                    key={held.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 hover:border-orange-300 dark:hover:border-orange-700/50 flex items-center justify-between gap-4 transition shadow-2xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {held.holdNumber}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 font-semibold">
                          {held.items.length} items
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Customer: <span className="font-medium text-slate-700 dark:text-slate-300">{held.customerName}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {held.items.map((i: any) => `${i.name || i.medicineName || 'Item'} (x${i.qty ?? i.quantity ?? 1})`).join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          const restoredCart: PharmaCartItem[] = held.items.map((i: any, idx: number) => ({
                            id: i.id ?? (Date.now() + idx),
                            medicineId: i.medicineId,
                            batchId: i.batchId,
                            name: i.name || i.medicineName || 'Medicine',
                            sub: i.sub || i.genericName || '',
                            company: i.company || '',
                            batch: i.batch || i.batchNumber || 'BATCH-01',
                            exp: i.exp || i.expiryDate || '2026-12-31',
                            price: Number(i.price ?? i.unitPrice ?? 0),
                            purchasePrice: Number(i.purchasePrice ?? i.unitCost ?? 0),
                            qty: Number(i.qty ?? i.quantity ?? 1),
                            disc: Number(i.disc ?? i.discountPercent ?? 0),
                            isRxRequired: Boolean(i.isRxRequired ?? i.requiresPrescription),
                            stock: Number(i.stock ?? i.currentBatchStock ?? 50),
                            dosageEn: i.dosageEn || '',
                            dosageBn: i.dosageBn || '',
                            strength: i.strength || '',
                            storageTemp: i.storageTemp || i.rackLocation || '',
                          }));
                          setCart(restoredCart);
                          PharmacyService.removeHeldSale(held.id);
                          setHeldCount(PharmacyService.getHeldSales().length);
                          setIsHeldOrdersModalOpen(false);
                          addToast(`Restored held cart ${held.holdNumber} into POS`, 'success');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs shadow-xs transition"
                      >
                        Restore Cart
                      </button>
                      <button
                        onClick={() => {
                          PharmacyService.removeHeldSale(held.id);
                          setHeldCount(PharmacyService.getHeldSales().length);
                          addToast(`Discarded held cart ${held.holdNumber}`, 'info');
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30 flex justify-end">
              <button
                onClick={() => setIsHeldOrdersModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-300 dark:hover:bg-slate-600 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up Checkout Drawer (< lg) */}
      {isMobileCheckoutOpen && activeTab === 'pos' && (
        <div
          onClick={() => setIsMobileCheckoutOpen(false)}
          className="lg:hidden fixed inset-0 z-40 flex items-end bg-slate-950/65 backdrop-blur-xs animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white dark:bg-[#12161f] rounded-t-2xl border-t border-slate-200 dark:border-slate-800 shadow-2xl max-h-modal-dvh flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900 shrink-0">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Checkout &amp; Billing
                </h3>
                <p className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  Net Payable: ৳{grandTotal.toFixed(2)} • {cart.length} line(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileCheckoutOpen(false)}
                aria-label="Close mobile checkout drawer"
                className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-3 pb-safe">
              <PharmaPulseCheckout
                subtotal={subtotal}
                discount={discount}
                tax={tax}
                roundOff={roundOff}
                grandTotal={grandTotal}
                loyaltyApplied={loyaltyApplied}
                onToggleLoyalty={() => setLoyaltyApplied(!loyaltyApplied)}
                specialDiscPercent={specialDiscPercent}
                onChangeSpecialDiscPercent={(pct) =>
                  setSpecialDiscPercent(Math.max(0, Math.min(maxAllowedDisc, pct)))
                }
                isVatEnabled={isVatEnabled}
                onToggleVat={() => setIsVatEnabled(!isVatEnabled)}
                vatPercent={vatPercent}
                onChangeVatPercent={setVatPercent}
                paymentMethod={paymentMethod}
                onSelectPaymentMethod={(m) => {
                  setPaymentMethod(m);
                  if (m === 'split') {
                    const half = Math.round(grandTotal / 2);
                    setSplitCash(half);
                    setSplitMfs(Math.max(0, grandTotal - half));
                    setSplitCard(0);
                  }
                }}
                isCompact={isCompactPos}
                mfsProvider={mfsProvider}
                onChangeMfsProvider={setMfsProvider}
                mfsTrxId={mfsTrxId}
                onChangeMfsTrxId={setMfsTrxId}
                splitCash={splitCash}
                onChangeSplitCash={setSplitCash}
                splitMfs={splitMfs}
                onChangeSplitMfs={setSplitMfs}
                splitCard={splitCard}
                onChangeSplitCard={setSplitCard}
                tenderedAmount={tenderedAmount}
                onChangeTendered={setTenderedAmount}
                changeDue={changeDue}
                onProcessDispense={handleProcessDispense}
                onPrintThermal={() => {
                  setIsMobileCheckoutOpen(false);
                  setShowCompletedMemo(false);
                  setAutoPrintThermal(false);
                  setIsThermalModalOpen(true);
                }}
                onHoldOrder={() => {
                  setIsMobileCheckoutOpen(false);
                  handleHoldOrder();
                }}
                onAddFefoItem={(fefoItem) => {
                  handleAddFefoItem(fefoItem);
                  setIsMobileCheckoutOpen(false);
                }}
                selectedDoctor={selectedDoctor}
                onSelectDoctor={setSelectedDoctor}
                selectedCustomer={selectedCustomer}
                onSelectCustomer={setSelectedCustomer}
                isBengaliReceipt={isBengaliReceipt}
                onToggleBengaliReceipt={() => setIsBengaliReceipt(!isBengaliReceipt)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Global Ctrl+K Spotlight Command Palette */}
      {isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            activeTab={activeTab}
            onNavigateTab={handleNavSelect}
            isCompactPos={isCompactPos}
            isDarkMode={isDarkMode}
            onQuickAddMedicine={(medId) => {
              const med = PharmacyService.getMedicines().find((m) => m.id === medId);
              if (!med) return;
              const fefo = PharmacyService.getFefoBatchForMedicine(med.id, currentUser?.branchId);
              if (!fefo.batch || fefo.totalStock <= 0) {
                addToast(`"${med.name}" is out of stock`, 'error');
                return;
              }
              setActiveTab('pos');
              handleFastAddItem(med.name, Number(fefo.batch.sellingPrice) || med.sellingPrice || 0, fefo.batch.batchNumber, fefo.batch.expiryDate, false, {
                medicineId: med.id,
                batchId: fefo.batch.id,
                sub: med.genericName || med.strength || '',
                company: med.manufacturer || '',
                isColdChain: (med.rackLocation || '').toLowerCase().includes('fridge'),
                storageTemp: med.rackLocation || 'Room Temp',
                isRxRequired: med.requiresPrescription || false,
                purchasePrice: Number(fefo.batch.purchasePrice) || med.purchasePrice || 0,
                stock: fefo.totalStock,
                barcode: med.barcode || med.sku,
                packSize: med.packSize || 10,
              });
            }}
            onSelectCustomer={(custId) => {
              const found = CustomerService.getCustomers().find((c) => c.id === custId);
              if (found) {
                setSelectedCustomer(found);
                setActiveTab('pos');
                addToast(`Attached customer ${found.name} to POS`, 'success');
              }
            }}
            onTriggerAction={(act: PaletteQuickAction) => {
              if (act === 'barcode') setIsSmartBarcodeModalOpen(true);
              else if (act === 'hold') handleHoldOrder();
              else if (act === 'dispense') handleProcessDispense();
              else if (act === 'memo') {
                setShowCompletedMemo(false);
                setAutoPrintThermal(false);
                setIsThermalModalOpen(true);
              }
              else if (act === 'toggle_compact') handleToggleCompactPos();
              else if (act === 'toggle_theme') setIsDarkMode((d) => !d);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
