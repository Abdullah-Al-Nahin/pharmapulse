import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Barcode,
  X,
  ShoppingCart,
  Trash2,
  Clock,
  ArrowLeftRight,
  CheckCircle2,
  Pill,
  Check,
  Snowflake,
  ShieldAlert,
  HelpCircle,
  Scan,
  TrendingUp,
  History,
  Tag,
  Glasses,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { PharmaCartItem, AlternativeDrug } from '../../types/pharmapulse';
import { PharmacyService } from '../../services/pharmacyService';
import { useAuth } from '../../context/AuthContext';
import { getCurrentLocale, subscribeLocale } from '../../utils/i18nFormatter';
import { playScannerBeep } from '../../utils/scannerAudio';
import { detectCartClinicalAlerts } from '../../utils/posClinicalAndShare';
import { focusEl, focusFirstAvailable, isCaretAtEnd, isCaretAtStart } from '../../utils/posKeyboard';
import { inventoryApi } from '../../lib/api';
import {
  mergeApiMedicinesWithCache,
  pickBackendSearchTerm,
  searchMedicinesLive,
} from '../../utils/medicineLiveSearch';

interface PharmaPulseCartProps {
  cart: PharmaCartItem[];
  onUpdateQty: (id: number, delta: number) => void;
  onSetQty: (id: number, qty: number) => void;
  onSetDisc: (id: number, disc: number) => void;
  onSetPrice?: (id: number, price: number) => void;
  onRemoveItem: (id: number) => void;
  onClearCart: () => void;
  onFastAddItem: (
    name: string,
    price: number,
    batch: string,
    exp: string,
    isUrgent?: boolean,
    extra?: Partial<PharmaCartItem>
  ) => void;
  onSwitchAlternative: (drug: AlternativeDrug) => void;
  heldCount: number;
  onHoldCart: () => void;
  onOpenHeldOrdersModal?: () => void;
  onProcessCheckout: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  showSearchDropdown: boolean;
  onSetShowSearchDropdown: (show: boolean) => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  onOpenSubstituteModal?: (item: PharmaCartItem) => void;
  onOpenPriceHistoryModal?: (drugName?: string) => void;
  onOpenSmartBarcodeModal?: () => void;
  refreshTrigger?: number;
  orderNumber?: string;
  isCompact?: boolean;
  onSetSaleUnit?: (id: number, unit: 'Piece' | 'Strip' | 'Box', newQty: number) => void;
  onMergeDuplicateGeneric?: (genericKey: string) => void;
}

export const PharmaPulseCart: React.FC<PharmaPulseCartProps> = ({
  cart,
  onUpdateQty,
  onSetQty,
  onSetDisc,
  onSetPrice,
  onRemoveItem,
  onClearCart,
  onFastAddItem,
  onSwitchAlternative,
  heldCount,
  onHoldCart,
  onOpenHeldOrdersModal,
  onProcessCheckout,
  searchQuery,
  onSearchChange,
  showSearchDropdown,
  onSetShowSearchDropdown,
  searchInputRef,
  onOpenSubstituteModal,
  onOpenPriceHistoryModal,
  onOpenSmartBarcodeModal,
  refreshTrigger = 0,
  orderNumber = 'LIVE POS',
  isCompact = false,
  onSetSaleUnit,
  onMergeDuplicateGeneric,
}) => {
  const { canViewProfits, canViewCosts, currentUser } = useAuth();
  const [showProfitBreakdown, setShowProfitBreakdown] = useState<boolean>(true);
  const autoScanTimerRef = useRef<number | null>(null);
  const omniboxContainerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (omniboxContainerRef.current && !omniboxContainerRef.current.contains(e.target as Node)) {
        onSetShowSearchDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      if (autoScanTimerRef.current !== null) {
        window.clearTimeout(autoScanTimerRef.current);
      }
    };
  }, [onSetShowSearchDropdown]);
  const [showGenericComp, setShowGenericComp] = useState<boolean>(true);
  const [locale, setLocaleState] = useState<'en' | 'bn'>(() => getCurrentLocale());
  React.useEffect(() => subscribeLocale((l) => setLocaleState(l)), []);
  React.useEffect(() => {
    setShowGenericComp(!isCompact);
  }, [isCompact]);
  const isBn = locale === 'bn';
  const totalUnits = cart.reduce((sum, item) => sum + item.qty, 0);

  const clinicalAlerts = useMemo(() => detectCartClinicalAlerts(cart), [cart]);
  const duplicateItemIds = useMemo(() => {
    const ids = new Set<number>();
    clinicalAlerts.duplicateGenerics.forEach((d) => d.itemIds.forEach((id) => ids.add(id)));
    return ids;
  }, [clinicalAlerts]);

  const selectUnitMode = (item: PharmaCartItem, nextUnit: 'Piece' | 'Strip' | 'Box') => {
    const stripSize = Math.max(1, item.packSize || 10);
    const boxSize = stripSize * 3;
    const maxStock = item.stock && item.stock > 0 ? item.stock : 9999;
    let targetQty = item.qty;
    if (nextUnit === 'Strip') {
      const snapped = Math.round(item.qty / stripSize) * stripSize;
      targetQty = Math.min(maxStock, Math.max(stripSize, snapped || stripSize));
    } else if (nextUnit === 'Box') {
      const snapped = Math.round(item.qty / boxSize) * boxSize;
      targetQty = Math.min(maxStock, Math.max(boxSize, snapped || boxSize));
    }
    if (onSetSaleUnit) {
      onSetSaleUnit(item.id, nextUnit, targetQty);
    } else {
      onSetQty(item.id, targetQty);
    }
  };

  // Calculate cart profit economics
  const totalCartCost = cart.reduce((sum, item) => {
    const cost = item.purchasePrice ?? (item.price * 0.8);
    return sum + (cost * item.qty);
  }, 0);

  const totalCartRevenue = cart.reduce((sum, item) => {
    return sum + (item.price * item.qty * (1 - item.disc / 100));
  }, 0);

  const totalCartProfit = totalCartRevenue - totalCartCost;
  const overallCartMargin = totalCartRevenue > 0 ? ((totalCartProfit / totalCartRevenue) * 100) : 0;

  const [stockTick, setStockTick] = useState(0);
  React.useEffect(() => {
    return PharmacyService.subscribe(() => setStockTick((t) => t + 1));
  }, []);

  const { alternativeDrugs, activeMoleculeLabel } = useMemo(() => {
    const meds = PharmacyService.getMedicines();
    const inStockEntries = meds
      .map((m) => ({
        med: m,
        fefo: PharmacyService.getFefoBatchForMedicine(m.id),
      }))
      .filter((entry) => entry.fefo.hasStock && entry.fefo.totalStock > 0 && entry.fefo.batch);

    if (inStockEntries.length === 0) {
      return {
        alternativeDrugs: [] as AlternativeDrug[],
        activeMoleculeLabel: 'No Active Stock',
      };
    }

    const activeCartItem = cart[cart.length - 1];
    const activeCartMed = activeCartItem?.medicineId
      ? meds.find((m) => m.id === activeCartItem.medicineId)
      : undefined;

    const moleculeRaw =
      activeCartMed?.genericName ||
      activeCartItem?.sub?.split('•')[0]?.trim() ||
      inStockEntries[0].med.genericName ||
      '';
    const moleculeKey = moleculeRaw.toLowerCase().trim();

    let matching = moleculeKey
      ? inStockEntries.filter((entry) => {
          const gen = (entry.med.genericName || '').toLowerCase();
          return gen && (gen.includes(moleculeKey) || moleculeKey.includes(gen));
        })
      : inStockEntries;

    if (matching.length === 0 && !activeCartItem) {
      matching = inStockEntries;
    }

    const mapped: AlternativeDrug[] = matching.slice(0, 3).map(({ med, fefo }) => {
      const inCart = cart.some(
        (c) => c.medicineId === med.id || c.name.toLowerCase() === med.name.toLowerCase()
      );
      return {
        id: med.id,
        name: med.name,
        company: med.manufacturer || 'Approved Pharma',
        inStock: fefo.totalStock,
        price: Number(fefo.batch?.sellingPrice) || Number(med.sellingPrice) || 0,
        unit: (med.dosageForm || 'unit').toLowerCase().slice(0, 4),
        isActive: inCart,
      };
    });

    return {
      alternativeDrugs: mapped,
      activeMoleculeLabel: moleculeRaw || 'Inventory Stock',
    };
  }, [cart, stockTick, refreshTrigger]);

  // Live catalog from backend + cancellable per-character live fetch
  const [searchCatalog, setSearchCatalog] = React.useState<any[]>([]);
  const [remoteSearchProducts, setRemoteSearchProducts] = React.useState<any[]>([]);
  const [isLiveSearching, setIsLiveSearching] = React.useState(false);
  const liveAbortRef = useRef<AbortController | null>(null);
  const liveTimerRef = useRef<number | null>(null);
  const liveSeqRef = useRef(0);

  React.useEffect(() => {
    let mounted = true;
    PharmacyService.fetchLiveCatalog().then((data) => {
      if (mounted) {
        setSearchCatalog((data || []).filter((m) => (Number(m.stock) || 0) > 0));
      }
    });
    return () => {
      mounted = false;
    };
  }, [refreshTrigger, stockTick]);

  React.useEffect(() => {
    const trimmed = searchQuery.trim();
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (liveAbortRef.current) {
      liveAbortRef.current.abort();
      liveAbortRef.current = null;
    }
    if (!trimmed) {
      setRemoteSearchProducts([]);
      setIsLiveSearching(false);
      return;
    }

    const seq = ++liveSeqRef.current;
    setIsLiveSearching(true);
    liveTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      liveAbortRef.current = controller;
      try {
        const res = await inventoryApi.getMedicines(
          { search: pickBackendSearchTerm(trimmed), take: 500 },
          { signal: controller.signal }
        );
        if (liveSeqRef.current !== seq) return;
        if (Array.isArray(res)) setRemoteSearchProducts(res);
      } catch (err: any) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      } finally {
        if (liveSeqRef.current === seq) setIsLiveSearching(false);
      }
    }, 65);

    return () => {
      if (liveTimerRef.current !== null) {
        window.clearTimeout(liveTimerRef.current);
        liveTimerRef.current = null;
      }
      if (liveAbortRef.current) {
        liveAbortRef.current.abort();
        liveAbortRef.current = null;
      }
    };
  }, [searchQuery]);

  const inStockCatalog = searchCatalog.filter((m) => (Number(m.stock) || 0) > 0);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const merged = mergeApiMedicinesWithCache(
      remoteSearchProducts,
      PharmacyService.getMedicines(),
      PharmacyService.getBatches()
    );
    const liveMatches = searchMedicinesLive(
      q,
      merged.medicines,
      merged.batches,
      currentUser?.branchId
    );
    // Show in-stock matches first, then out-of-stock matches so searching e.g. "be" never goes silently blank
    const ordered = [
      ...liveMatches.filter((r) => r.totalStock > 0),
      ...liveMatches.filter((r) => r.totalStock <= 0),
    ];
    return ordered.slice(0, 80).map((r) => {
      const med = r.medicine;
      const batch = r.fefoBatch;
      const expDays = batch?.expiryDate
        ? Math.ceil((new Date(batch.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null;
      return {
        medicineId: med.id,
        batchId: batch?.id,
        name: med.name,
        sub: med.genericName || med.strength || 'Formulation Molecule',
        company: med.manufacturer || 'Approved Pharma',
        batch: batch ? batch.batchNumber : r.allStockExpired ? 'EXPIRED' : 'OOS',
        exp: batch ? batch.expiryDate : 'N/A',
        price: r.sellingPrice,
        purchasePrice: Number(batch?.purchasePrice || med.purchasePrice || 0),
        stock: r.totalStock,
        allStockExpired: r.allStockExpired,
        barcode: med.barcode || '',
        sku: med.sku || '',
        isUrgent: expDays !== null && expDays > 0 && expDays < 30,
        isColdChain: r.isColdChain,
        storageTemp: med.rackLocation || 'Room Temp',
        isOphthalmic:
          (med.dosageForm || '').toLowerCase().includes('drop') ||
          (med.category || '').toLowerCase().includes('ophthalmic'),
        afterOpeningDays:
          (med.dosageForm || '').toLowerCase().includes('drop') ||
          (med.category || '').toLowerCase().includes('ophthalmic')
            ? 28
            : undefined,
        isRxRequired: Boolean(med.requiresPrescription),
        dosageEn: med.description || '',
        dosageBn: med.description || '',
        packSize: med.packSize || 10,
      };
    });
  }, [searchQuery, remoteSearchProducts, stockTick, refreshTrigger, currentUser?.branchId]);

  const triggerBarcodeOrItemAdd = useCallback(
    (rawQuery: string, exactBarcodeOnly: boolean): boolean => {
      const q = rawQuery.trim().toLowerCase();
      if (!q) return false;

      let matched = inStockCatalog.find(
        (m) =>
          (m.barcode && String(m.barcode).trim().toLowerCase() === q) ||
          (m.sku && String(m.sku).trim().toLowerCase() === q)
      );

      if (!matched && !exactBarcodeOnly) {
        const currentFiltered = inStockCatalog.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.sub && m.sub.toLowerCase().includes(q)) ||
            (m.batch && m.batch.toLowerCase().includes(q)) ||
            (m.barcode && String(m.barcode).toLowerCase().includes(q)) ||
            (m.sku && String(m.sku).toLowerCase().includes(q))
        );
        if (currentFiltered.length > 0) {
          matched = currentFiltered[0];
        }
      }

      if (!matched) {
        const med = PharmacyService.getMedicines().find(
          (m) =>
            (m.barcode && m.barcode.trim().toLowerCase() === q) ||
            (m.sku && m.sku.trim().toLowerCase() === q) ||
            (!exactBarcodeOnly && m.name.trim().toLowerCase() === q)
        );
        if (med) {
          const fefo = PharmacyService.getFefoBatchForMedicine(med.id, currentUser?.branchId);
          if (fefo.batch && fefo.totalStock > 0) {
            matched = {
              medicineId: med.id,
              batchId: fefo.batch.id,
              name: med.name,
              sub: med.genericName || 'Formulation Molecule',
              company: med.manufacturer || 'Approved Pharma',
              batch: fefo.batch.batchNumber,
              exp: fefo.batch.expiryDate,
              price: Number(fefo.batch.sellingPrice) || Number(med.sellingPrice || med.mrp) || 0,
              purchasePrice: Number(fefo.batch.purchasePrice) || Number(med.purchasePrice) || 0,
              stock: fefo.totalStock,
              barcode: med.barcode || med.sku || '',
              sku: med.sku || '',
              isUrgent: false,
              isColdChain: (med.rackLocation || '').toLowerCase().includes('fridge'),
              storageTemp: med.rackLocation || 'Room Temp',
              isOphthalmic: (med.dosageForm || '').toLowerCase().includes('drop'),
              afterOpeningDays: 28,
              isRxRequired: med.requiresPrescription || false,
              dosageEn: med.description || '',
              dosageBn: med.description || '',
              packSize: med.packSize || 10,
            };
          }
        }
      }

      if (matched && (Number(matched.stock) || 0) > 0) {
        onFastAddItem(matched.name, matched.price, matched.batch, matched.exp, matched.isUrgent, {
          medicineId: (matched as any).medicineId,
          batchId: (matched as any).batchId,
          sub: matched.sub,
          company: matched.company,
          isColdChain: matched.isColdChain,
          storageTemp: matched.storageTemp,
          isOphthalmic: matched.isOphthalmic,
          afterOpeningDays: matched.afterOpeningDays,
          isRxRequired: matched.isRxRequired,
          dosageEn: matched.dosageEn,
          dosageBn: matched.dosageBn,
          purchasePrice: (matched as any).purchasePrice,
          stock: matched.stock,
          barcode: (matched as any).barcode,
          packSize: (matched as any).packSize,
        });
        playScannerBeep('success');
        onSearchChange('');
        onSetShowSearchDropdown(false);
        searchInputRef.current?.focus();
        return true;
      }

      return false;
    },
    [inStockCatalog, currentUser?.branchId, onFastAddItem, onSearchChange, onSetShowSearchDropdown, searchInputRef]
  );

  return (
    <div className={`flex flex-col ${isCompact ? 'gap-2.5' : 'gap-4'}`}>
      {/* Keyboard Hotkeys Ribbon (scrollable single-strip on mobile, wrapped on desktop) */}
      <div className={`${isCompact ? 'p-2' : 'p-2.5 sm:p-3'} rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2`}>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none sm:flex-wrap text-xs pb-0.5 sm:pb-0">
          {(() => {
            const hotkeyIds = [
              'hotkey-f2',
              'hotkey-f3',
              ...(canViewCosts ? ['hotkey-price-history'] : []),
              'hotkey-hold',
              ...(heldCount > 0 && onOpenHeldOrdersModal ? ['hotkey-recall'] : []),
              'hotkey-complete',
              'hotkey-clear',
            ];
            const handleHotkeyKey = (id: string) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
              const i = hotkeyIds.indexOf(id);
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                if (i === hotkeyIds.length - 1) {
                  focusFirstAvailable(['customer-phone-input', 'pay-method-cash']);
                } else {
                  focusEl(hotkeyIds[i + 1], false);
                }
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                focusEl(hotkeyIds[(i - 1 + hotkeyIds.length) % hotkeyIds.length], false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                focusEl('pos-omnibox-search');
              }
            };
            return (
              <>
                <button
                  id="hotkey-f2"
                  onClick={() => focusEl('pos-omnibox-search')}
                  onKeyDown={handleHotkeyKey('hotkey-f2')}
                  className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium flex items-center gap-1.5 shadow-2xs hover:bg-white dark:hover:bg-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none transition whitespace-nowrap shrink-0"
                >
                  <kbd className="hidden sm:inline text-emerald-600 dark:text-emerald-400 font-mono font-bold bg-white dark:bg-slate-900 px-1 rounded border border-slate-200 dark:border-slate-700 text-[10px]">
                    F2
                  </kbd>
                  <span>Quick Search</span>
                </button>
                <button
                  id="hotkey-f3"
                  onClick={onOpenSmartBarcodeModal}
                  onKeyDown={handleHotkeyKey('hotkey-f3')}
                  className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5 shadow-2xs hover:bg-emerald-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none transition whitespace-nowrap shrink-0"
                >
                  <kbd className="hidden sm:inline text-emerald-700 dark:text-emerald-300 font-mono font-bold bg-white dark:bg-slate-900 px-1 rounded border border-emerald-300 text-[10px]">
                    F3
                  </kbd>
                  <Scan className="w-3 h-3 text-emerald-600" />
                  <span>Smart Barcode</span>
                </button>
                {canViewCosts && (
                  <button
                    id="hotkey-price-history"
                    onClick={() => onOpenPriceHistoryModal && onOpenPriceHistoryModal('Napa 500')}
                    onKeyDown={handleHotkeyKey('hotkey-price-history')}
                    className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium flex items-center gap-1.5 shadow-2xs hover:bg-white dark:hover:bg-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none transition whitespace-nowrap shrink-0"
                  >
                    <History className="w-3 h-3 text-indigo-600" />
                    <span>Price History</span>
                  </button>
                )}
                <div className="hidden md:flex px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0">
                  <kbd className="text-emerald-600 dark:text-emerald-400 font-mono font-bold bg-white dark:bg-slate-900 px-1 rounded border border-slate-200 dark:border-slate-700 text-[10px]">
                    ↑↓←→
                  </kbd>
                  <span>Enter Nav</span>
                </div>
                <button
                  id="hotkey-hold"
                  onClick={onHoldCart}
                  onKeyDown={handleHotkeyKey('hotkey-hold')}
                  className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium flex items-center gap-1.5 shadow-2xs hover:bg-white dark:hover:bg-slate-700 focus:ring-2 focus:ring-orange-500 focus:outline-none transition whitespace-nowrap shrink-0"
                >
                  <kbd className="hidden sm:inline text-orange-600 dark:text-orange-400 font-mono font-bold bg-white dark:bg-slate-900 px-1 rounded border border-slate-200 dark:border-slate-700 text-[10px]">
                    F8
                  </kbd>
                  <span>Hold ({heldCount})</span>
                </button>
                {heldCount > 0 && onOpenHeldOrdersModal && (
                  <button
                    id="hotkey-recall"
                    onClick={onOpenHeldOrdersModal}
                    onKeyDown={handleHotkeyKey('hotkey-recall')}
                    className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-orange-50 dark:bg-orange-950/40 border border-orange-300 dark:border-orange-800 text-orange-700 dark:text-orange-300 font-bold flex items-center gap-1.5 shadow-2xs hover:bg-orange-100 focus:ring-2 focus:ring-orange-500 focus:outline-none transition whitespace-nowrap shrink-0"
                  >
                    <Clock className="w-3 h-3 text-orange-600" />
                    <span>Recall Held ({heldCount})</span>
                  </button>
                )}
                <button
                  id="hotkey-complete"
                  onClick={onProcessCheckout}
                  onKeyDown={handleHotkeyKey('hotkey-complete')}
                  className="hidden sm:flex px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium items-center gap-1.5 shadow-2xs hover:bg-white dark:hover:bg-slate-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none transition whitespace-nowrap shrink-0"
                >
                  <kbd className="text-emerald-600 dark:text-emerald-400 font-mono font-bold bg-white dark:bg-slate-900 px-1 rounded border border-slate-200 dark:border-slate-700 text-[10px]">
                    F10
                  </kbd>
                  <span>Complete ↵</span>
                </button>
                <button
                  id="hotkey-clear"
                  onClick={onClearCart}
                  onKeyDown={handleHotkeyKey('hotkey-clear')}
                  className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium flex items-center gap-1.5 shadow-2xs hover:bg-white dark:hover:bg-slate-700 focus:ring-2 focus:ring-rose-500 focus:outline-none transition whitespace-nowrap shrink-0"
                >
                  <kbd className="hidden sm:inline text-rose-600 dark:text-rose-400 font-mono font-bold bg-white dark:bg-slate-900 px-1 rounded border border-slate-200 dark:border-slate-700 text-[10px]">
                    Esc
                  </kbd>
                  <span>Clear</span>
                </button>
              </>
            );
          })()}
        </div>

        <div className="hidden sm:flex items-center gap-3 text-slate-500 dark:text-slate-400 text-[11px] font-medium">
          <span className="flex items-center gap-1">
            <Snowflake className="w-3.5 h-3.5 text-sky-500" />
            <span>Cold Chain Monitor Active</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Scanner Ready</span>
          </span>
        </div>
      </div>

      {/* Omnibox Search Section with Dropdown & Fast Add Pills */}
      <div ref={omniboxContainerRef} className={`${isCompact ? 'p-2.5 gap-2' : 'p-4 gap-3'} rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col relative`}>
        <div className="relative w-full">
          <div className={`flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 ${isCompact ? 'px-3 py-1.5' : 'px-3.5 py-2.5'} transition-all focus-within:border-emerald-500 focus-within:bg-white dark:focus-within:bg-slate-800`}>
            <Barcode className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mr-2.5 shrink-0" />
            <input
              id="pos-omnibox-search"
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                if (autoScanTimerRef.current !== null) {
                  window.clearTimeout(autoScanTimerRef.current);
                  autoScanTimerRef.current = null;
                }
                onSearchChange(val);
                onSetShowSearchDropdown(Boolean(val.trim()));
                if (val.trim().length >= 6) {
                  autoScanTimerRef.current = window.setTimeout(() => {
                    autoScanTimerRef.current = null;
                    triggerBarcodeOrItemAdd(val, true);
                  }, 80);
                }
              }}
              onFocus={() => {
                if (searchQuery.trim()) onSetShowSearchDropdown(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (showSearchDropdown && searchQuery.trim() && filteredCatalog.length > 0) {
                    focusEl('search-result-0', false);
                  } else {
                    focusFirstAvailable(['cart-qty-0', 'alt-drug-0', 'customer-phone-input']);
                  }
                } else if (e.key === 'ArrowRight' && isCaretAtEnd(e.currentTarget)) {
                  e.preventDefault();
                  onSetShowSearchDropdown(false);
                  focusFirstAvailable(['customer-phone-input', 'pay-method-cash']);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  onSetShowSearchDropdown(false);
                  focusEl('hotkey-f2', false);
                } else if (e.key === 'Escape') {
                  if (autoScanTimerRef.current !== null) {
                    window.clearTimeout(autoScanTimerRef.current);
                    autoScanTimerRef.current = null;
                  }
                  onSetShowSearchDropdown(false);
                } else if (e.key === 'Enter') {
                  if (autoScanTimerRef.current !== null) {
                    window.clearTimeout(autoScanTimerRef.current);
                    autoScanTimerRef.current = null;
                  }
                  const query = searchQuery.trim();
                  if (!query) {
                    e.preventDefault();
                    focusFirstAvailable(
                      cart.length > 0 ? ['cart-qty-0', 'customer-phone-input'] : ['customer-phone-input', 'pay-method-cash']
                    );
                    return;
                  }
                  e.preventDefault();

                  if (!triggerBarcodeOrItemAdd(query, false)) {
                    playScannerBeep('alert');
                    searchInputRef.current?.select();
                  }
                }
              }}
              placeholder="Scan Barcode (UPC) or Search Medicine, Generic (e.g. Latanoprost, Moxacin, Insulin, Sergel)... [F2]"
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  onSearchChange('');
                  onSetShowSearchDropdown(false);
                }}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Search Results Dropdown with Rich Specialty Badges & Empty/OOS Feedback */}
          {showSearchDropdown && searchQuery.trim().length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1.5 z-30 bg-white dark:bg-[#161b26] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl max-h-80 overflow-y-auto p-1.5 flex flex-col gap-1 animate-scale-in">
              <div className="px-2.5 py-1 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400">
                <span>
                  {filteredCatalog.length} {filteredCatalog.length === 1 ? 'medicine' : 'medicines'} starting with "{searchQuery.trim()}"
                </span>
                {isLiveSearching && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    Live DB
                  </span>
                )}
              </div>
              {filteredCatalog.length === 0 ? (
                <div className="py-6 px-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isLiveSearching
                    ? `Searching live database for "${searchQuery.trim()}"...`
                    : `No medicines starting with "${searchQuery.trim()}".`}
                </div>
              ) : filteredCatalog.map((item, idx) => (
                <div
                  key={idx}
                  id={`search-result-${idx}`}
                  tabIndex={0}
                  role="button"
                  onClick={() => {
                    onFastAddItem(item.name, item.price, item.batch, item.exp, item.isUrgent, {
                      medicineId: (item as any).medicineId,
                      batchId: (item as any).batchId,
                      sub: item.sub,
                      company: item.company,
                      isColdChain: item.isColdChain,
                      storageTemp: item.storageTemp,
                      isOphthalmic: item.isOphthalmic,
                      afterOpeningDays: item.afterOpeningDays,
                      isRxRequired: item.isRxRequired,
                      dosageEn: item.dosageEn,
                      dosageBn: item.dosageBn,
                      purchasePrice: (item as any).purchasePrice,
                      stock: item.stock,
                      barcode: (item as any).barcode,
                    });
                    const hasItemStock = (Number(item.stock) || 0) > 0;
                    if (!hasItemStock) {
                      playScannerBeep('alert');
                      return;
                    }
                    playScannerBeep('success');
                    onSearchChange('');
                    onSetShowSearchDropdown(false);
                    setTimeout(() => {
                      const targetRowIdx = cart.findIndex(
                        (c) =>
                          ((item as any).medicineId && c.medicineId === (item as any).medicineId) ||
                          c.name.trim().toLowerCase() === item.name.trim().toLowerCase()
                      );
                      focusEl(`cart-qty-${targetRowIdx >= 0 ? targetRowIdx : cart.length}`);
                    }, 50);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (idx < filteredCatalog.length - 1) {
                        focusEl(`search-result-${idx + 1}`, false);
                      }
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (idx > 0) {
                        focusEl(`search-result-${idx - 1}`, false);
                      } else {
                        focusEl('pos-omnibox-search');
                      }
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      onSetShowSearchDropdown(false);
                      focusFirstAvailable(['customer-phone-input', 'pay-method-cash']);
                    } else if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onFastAddItem(item.name, item.price, item.batch, item.exp, item.isUrgent, {
                        medicineId: (item as any).medicineId,
                        batchId: (item as any).batchId,
                        sub: item.sub,
                        company: item.company,
                        isColdChain: item.isColdChain,
                        storageTemp: item.storageTemp,
                        isOphthalmic: item.isOphthalmic,
                        afterOpeningDays: item.afterOpeningDays,
                        isRxRequired: item.isRxRequired,
                        dosageEn: item.dosageEn,
                        dosageBn: item.dosageBn,
                        purchasePrice: (item as any).purchasePrice,
                        stock: item.stock,
                        barcode: (item as any).barcode,
                      });
                      const hasItemStock = (Number(item.stock) || 0) > 0;
                      if (!hasItemStock) {
                        playScannerBeep('alert');
                        return;
                      }
                      playScannerBeep('success');
                      onSearchChange('');
                      onSetShowSearchDropdown(false);
                      setTimeout(() => {
                        const targetRowIdx = cart.findIndex(
                          (c) =>
                            ((item as any).medicineId && c.medicineId === (item as any).medicineId) ||
                            c.name.trim().toLowerCase() === item.name.trim().toLowerCase()
                        );
                        focusEl(`cart-qty-${targetRowIdx >= 0 ? targetRowIdx : cart.length}`);
                      }, 50);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      onSetShowSearchDropdown(false);
                      focusEl('pos-omnibox-search');
                    }
                  }}
                  className={`flex items-center justify-between p-2.5 rounded-xl transition cursor-pointer outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-emerald-50 dark:focus:bg-slate-800 ${
                    item.isUrgent
                      ? 'bg-orange-50/70 dark:bg-orange-950/40 hover:bg-orange-100/70 border border-orange-200 dark:border-orange-800'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`p-1.5 rounded-lg ${
                        item.isColdChain
                          ? 'bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400'
                          : item.isUrgent
                          ? 'bg-orange-100 text-orange-600'
                          : 'bg-emerald-50 text-emerald-600'
                      }`}
                    >
                      {item.isColdChain ? <Snowflake className="w-4 h-4" /> : <Pill className="w-4 h-4" />}
                    </div>
                    <div className="flex flex-col text-left">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">
                          {item.name}
                        </span>
                        {item.isColdChain && (
                          <span className="px-1.5 py-0.2 rounded bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 border border-sky-200 text-[9px] font-bold flex items-center gap-0.5">
                            <Snowflake className="w-2.5 h-2.5" /> ২°-৮° সে.
                          </span>
                        )}
                        {item.afterOpeningDays && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 border border-amber-200 text-[9px] font-bold flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" /> খোলার পর ২৮ দিন
                          </span>
                        )}
                        {item.isRxRequired && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 border border-rose-200 text-[9px] font-bold">
                            💊 Rx
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.sub} • {item.company}
                      </span>
                      {(item.dosageBn || item.dosageEn) && (
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-sans">
                          {isBn ? `মাত্রা: ${item.dosageBn || item.dosageEn}` : `Dosage: ${item.dosageEn || 'As directed by physician'}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-right">
                    <div className="flex flex-col">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        ৳ {item.price.toFixed(2)}
                      </span>
                      <span className={`text-[10px] font-semibold ${(Number(item.stock) || 0) <= 0 ? 'text-rose-500' : 'text-slate-400'}`}>
                        {(Number(item.stock) || 0) > 0
                          ? `Stock: ${item.stock}`
                          : item.allStockExpired
                          ? 'Expired'
                          : 'Out of Stock'}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                        (Number(item.stock) || 0) <= 0
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          : item.isUrgent
                          ? 'bg-orange-500 text-white'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {(Number(item.stock) || 0) > 0 ? `${item.batch} (${item.exp})` : item.batch}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* Active Prescription Cart Table */}
      <div className="rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col">
        {/* Table Header Bar */}
        <div className={`${isCompact ? 'px-3.5 py-2' : 'px-4 py-3'} bg-slate-50/70 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2`}>
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-bold text-xs text-slate-800 dark:text-white">
              Active Prescription Cart
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
              {cart.length} Items
            </span>
            {/* Profit by Medicine Indicator (Admin/Manager only) */}
            {canViewProfits && (
              <button
                onClick={() => setShowProfitBreakdown(!showProfitBreakdown)}
                title="Toggle Profit by Medicine breakdown"
                className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 text-[10px] font-bold flex items-center gap-1 hover:bg-emerald-200 transition"
              >
                <TrendingUp className="w-3 h-3 text-emerald-600" />
                <span>Profit by Medicine ({showProfitBreakdown ? 'ON' : 'OFF'})</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs">
            {canViewProfits && (
              <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                Profit: ৳{totalCartProfit.toFixed(2)} ({overallCartMargin.toFixed(0)}%)
              </span>
            )}
            <span className="font-mono text-[11px] text-slate-400 font-semibold">
              {orderNumber}
            </span>
            <button
              onClick={onClearCart}
              title="Clear Cart"
              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Clinical Safety Banner: Duplicate Generic Molecules & Drug Interactions */}
        {(clinicalAlerts.duplicateGenerics.length > 0 || clinicalAlerts.interactions.length > 0) && (
          <div className="px-3 sm:px-4 py-2 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/60 flex flex-col gap-1.5">
            {clinicalAlerts.duplicateGenerics.map((dup) => (
              <div key={dup.generic} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200 min-w-0">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="truncate">
                    <strong>Duplicate Generic:</strong> {dup.displayGeneric} ({dup.itemNames.join(' + ')})
                  </span>
                </div>
                {onMergeDuplicateGeneric && (
                  <button
                    type="button"
                    onClick={() => onMergeDuplicateGeneric(dup.generic)}
                    className="px-2 py-0.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] shrink-0 cursor-pointer transition shadow-2xs"
                  >
                    Merge &amp; Keep First
                  </button>
                )}
              </div>
            ))}
            {clinicalAlerts.interactions.map((inter) => (
              <div
                key={inter.id}
                className={`flex flex-wrap items-center gap-1.5 text-[11px] ${
                  inter.severity === 'high'
                    ? 'text-rose-800 dark:text-rose-200'
                    : 'text-amber-900 dark:text-amber-200'
                }`}
              >
                <span
                  className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase ${
                    inter.severity === 'high'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {inter.severity === 'high' ? 'HIGH RISK' : 'CAUTION'}
                </span>
                <span className="font-bold">{inter.title}:</span>
                <span>{inter.detail}</span>
                <span className="text-[10px] opacity-80">({inter.involvedNames.join(', ')})</span>
              </div>
            ))}
          </div>
        )}

        {/* Mobile Touch-Optimized Cart Cards (< 768px) */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/70">
          {cart.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">
              Cart is empty. Search or scan a barcode above to add medicines.
            </div>
          ) : (
            cart.map((item) => {
              const lineTotal = item.price * item.qty * (1 - item.disc / 100);
              const stripSize = Math.max(1, item.packSize || 10);
              const boxSize = stripSize * 3;
              const activeUnit = item.saleUnit || 'Piece';
              const unitStep = activeUnit === 'Box' ? boxSize : activeUnit === 'Strip' ? stripSize : 1;
              const showUnitSelector = !item.isOphthalmic && stripSize > 1;
              const isDupGeneric = duplicateItemIds.has(item.id);
              return (
                <div
                  key={`mobile-${item.id}`}
                  className={`p-3 space-y-2.5 ${
                    item.isUrgent ? 'bg-orange-50/40 dark:bg-orange-950/20' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {item.name}
                        </span>
                        {isDupGeneric && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-bold text-[9px]">
                            Duplicate Molecule
                          </span>
                        )}
                        {item.isRxRequired && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold text-[9px]">
                            Rx
                          </span>
                        )}
                        {item.isColdChain && (
                          <span className="px-1.5 py-0.2 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold text-[9px]">
                            2°C–8°C
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.sub} • {item.company}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="font-mono font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      Batch: {item.batch}
                    </span>
                    <span className="font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      Exp: {item.exp}
                    </span>
                    {showUnitSelector && (
                      <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-md p-0.5 border border-slate-200 dark:border-slate-700">
                        {(['Piece', 'Strip', 'Box'] as const).map((u) => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => selectUnitMode(item, u)}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer transition ${
                              activeUnit === u
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {u === 'Piece' ? 'Pc' : u}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="ml-auto font-mono font-bold text-slate-700 dark:text-slate-200">
                      Rate: ৳{(item.price || 0).toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, -unitStep)}
                        className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white font-black text-sm shadow-2xs flex items-center justify-center"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          onSetQty(item.id, isNaN(val) ? 1 : val);
                        }}
                        className="w-11 bg-transparent text-center font-mono text-sm font-black text-slate-900 dark:text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, unitStep)}
                        className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white font-black text-sm shadow-2xs flex items-center justify-center"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500">Disc%</span>
                      <input
                        type="number"
                        min="0"
                        value={item.disc}
                        onChange={(e) => onSetDisc(item.id, parseFloat(e.target.value) || 0)}
                        className="w-12 text-right bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-slate-900 dark:text-white font-mono text-xs"
                      />
                    </div>

                    <div className="text-right">
                      <div className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400">
                        ৳{lineTotal.toFixed(2)}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenSubstituteModal && onOpenSubstituteModal(item)}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                      >
                        <ArrowLeftRight className="w-2.5 h-2.5" />
                        <span>Substitute</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table Body (>= 768px — untouched 2D keyboard nav) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-4">{canViewProfits ? 'Medicine, Specialty & Profit Breakdown' : 'Medicine & Specialty Details'}</th>
                <th className="py-2.5 px-2.5">Batch & FEFO</th>
                <th className="py-2.5 px-2.5">Exp. Date</th>
                <th className="py-2.5 px-2.5 text-right">Unit (৳)</th>
                <th className="py-2.5 px-2.5 text-center">Qty</th>
                <th className="py-2.5 px-2.5 text-right">Disc %</th>
                <th className="py-2.5 px-3.5 text-right">Total (৳)</th>
                <th className="py-2.5 px-2.5 text-center">Substitute</th>
                <th className="py-2.5 px-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {cart.map((item, idx) => {
                const lineTotal = item.price * item.qty * (1 - item.disc / 100);
                const stripSize = Math.max(1, item.packSize || 10);
                const boxSize = stripSize * 3;
                const activeUnit = item.saleUnit || 'Piece';
                const unitStep = activeUnit === 'Box' ? boxSize : activeUnit === 'Strip' ? stripSize : 1;
                const showUnitSelector = !item.isOphthalmic && stripSize > 1;
                const isDupGeneric = duplicateItemIds.has(item.id);
                const rowPadY = isCompact ? 'py-1.5' : 'py-3';

                // Feature ④ Profit by Medicine calculation
                const pPrice = item.purchasePrice ?? (
                  item.price === 3.5 ? 2.8 :
                  item.price === 3.0 ? 2.4 :
                  item.price === 7.0 ? 5.6 :
                  item.price === 15.0 ? 12.0 :
                  item.price === 420.0 ? 340.0 :
                  item.price === 820.0 ? 680.0 :
                  Number((item.price * 0.8).toFixed(2))
                );
                const sPrice = item.price;
                const unitProfit = Number((sPrice - pPrice).toFixed(2));
                const marginPct = sPrice > 0 ? ((unitProfit / sPrice) * 100).toFixed(0) : '0';

                return (
                  <tr
                    key={item.id}
                    className={`transition-colors ${
                      item.isUrgent
                        ? 'bg-orange-50/50 dark:bg-orange-950/20 hover:bg-orange-100/40'
                        : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className={`${rowPadY} px-4`}>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {item.name}
                          </span>
                          {isDupGeneric && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-bold text-[9px]">
                              Duplicate Molecule
                            </span>
                          )}
                          {item.isUrgent && (
                            <span className="px-1.5 py-0.2 rounded bg-orange-500 text-white font-bold text-[9px] uppercase tracking-wider shadow-2xs">
                              FEFO Priority
                            </span>
                          )}
                          {/* Cold Chain ❄️ Badge */}
                          {item.isColdChain && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-800 font-bold text-[9px] flex items-center gap-0.5">
                              <Snowflake className="w-2.5 h-2.5" />
                              ২°-৮° সে. (Cold Chain)
                            </span>
                          )}
                          {/* 28-day after-opening expiry badge */}
                          {(item.afterOpeningDays || item.isOphthalmic) && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-bold text-[9px] flex items-center gap-0.5">
                              <Clock className="w-2.5 h-2.5" />
                              খোলার পর ২৮ দিন
                            </span>
                          )}
                          {/* Rx Required DGDA Badge */}
                          {item.isRxRequired && (
                            <span className="px-1.5 py-0.2 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 font-bold text-[9px] flex items-center gap-0.5">
                              <ShieldAlert className="w-2.5 h-2.5" />
                              Rx Required
                            </span>
                          )}
                          {/* Negotiable Optical Frame Badge */}
                          {item.isNegotiable && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-bold text-[9px] flex items-center gap-1">
                              <Glasses className="w-2.5 h-2.5" />
                              Negotiable Frame (দরদাম)
                            </span>
                          )}
                        </div>

                        <span className="text-[11px] text-slate-400">
                          {item.sub} • {item.company}
                        </span>

                        {/* Feature ④ Profit by Medicine display (Masked for Cashiers) */}
                        {showProfitBreakdown && canViewProfits && (
                          <div className="mt-1 p-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/40 flex items-center justify-between text-[10px] text-emerald-900 dark:text-emerald-300 font-mono">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-slate-500 dark:text-slate-400">
                                Purchase: <strong className="text-slate-800 dark:text-slate-200 font-bold">৳{pPrice.toFixed(2)}</strong>
                              </span>
                              <span>•</span>
                              <span className="text-slate-500 dark:text-slate-400">
                                Sale: <strong className="text-slate-800 dark:text-slate-200 font-bold">৳{sPrice.toFixed(2)}</strong>
                              </span>
                              <span>•</span>
                              <span>
                                Profit: <strong className="text-emerald-700 dark:text-emerald-400 font-bold">৳{unitProfit.toFixed(2)}</strong>
                              </span>
                              <span>•</span>
                              <span className="font-bold bg-emerald-100 dark:bg-emerald-900/60 px-1 py-0.2 rounded">
                                Margin: {marginPct}%
                              </span>
                            </div>
                            <button
                              onClick={() => onOpenPriceHistoryModal && onOpenPriceHistoryModal(item.name)}
                              title="Purchase Price Trend History"
                              className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5 ml-2 font-sans font-semibold shrink-0"
                            >
                              <History className="w-2.5 h-2.5" />
                              <span>Trend</span>
                            </button>
                          </div>
                        )}

                        {/* Dosage guidance in Bengali & English */}
                        {(item.dosageBn || item.dosageEn) && (
                          <div className="flex items-center gap-1.5 text-[10px] text-emerald-700 dark:text-emerald-400 font-sans mt-0.5">
                            <span className="font-semibold">{isBn ? 'মাত্রা:' : 'Dosage:'}</span>
                            <span>{isBn ? (item.dosageBn || item.dosageEn) : (item.dosageEn || '1+0+1 as directed')}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className={`${rowPadY} px-2.5`}>
                      <span
                        className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                          item.isUrgent
                            ? 'text-orange-600 bg-white dark:bg-slate-800 border border-orange-200'
                            : 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        {item.batch}
                      </span>
                    </td>
                    <td className={`${rowPadY} px-2.5`}>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 w-fit ${
                          item.isUrgent
                            ? 'bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 font-bold border border-orange-200'
                            : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200'
                        }`}
                      >
                        {item.isUrgent && <Clock className="w-3 h-3" />}
                        <span>{item.exp}</span>
                      </span>
                    </td>
                    <td className={`${rowPadY} px-2.5 text-right font-mono text-slate-600 dark:text-slate-300 font-medium`}>
                      {item.isNegotiable ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <div className="flex items-center gap-1 justify-end">
                            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">৳</span>
                            <input
                              id={`cart-price-${idx}`}
                              type="number"
                              min="0"
                              step="10"
                              value={item.price}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                onSetPrice?.(item.id, val);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'ArrowRight' && isCaretAtEnd(e.currentTarget)) {
                                  e.preventDefault();
                                  focusEl(`cart-qty-${idx}`);
                                } else if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  if (idx > 0) focusFirstAvailable([`cart-price-${idx - 1}`, `cart-qty-${idx - 1}`]);
                                  else focusEl('pos-omnibox-search');
                                } else if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  if (idx < cart.length - 1) focusFirstAvailable([`cart-price-${idx + 1}`, `cart-qty-${idx + 1}`]);
                                  else focusFirstAvailable(['alt-drug-0', 'customer-phone-input']);
                                } else if (e.key === 'Enter') {
                                  e.preventDefault();
                                  focusEl(`cart-qty-${idx}`);
                                }
                              }}
                              className="w-20 px-1.5 py-0.5 text-right font-mono font-bold text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-md focus:ring-1 focus:ring-amber-500 focus:outline-hidden text-amber-950 dark:text-amber-200"
                              title="Negotiated Price: Click to adjust agreed price"
                            />
                          </div>
                          <span className="text-[8.5px] font-sans text-amber-600 dark:text-amber-400 font-bold">
                            Negotiated (দরদাম)
                          </span>
                        </div>
                      ) : (
                        <span>{(item.price || 0).toFixed(2)}</span>
                      )}
                    </td>
                    <td className={`${rowPadY} px-2.5`}>
                      <div className="flex flex-col items-center gap-1">
                        <div className="flex items-center justify-center gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 w-24 mx-auto">
                          <button
                            onClick={() => onUpdateQty(item.id, -unitStep)}
                            className="w-5 h-5 rounded bg-white dark:bg-slate-700 hover:bg-emerald-600 hover:text-white flex items-center justify-center text-slate-700 dark:text-slate-200 font-bold text-xs shadow-2xs"
                          >
                            -
                          </button>
                          <input
                            id={`cart-qty-${idx}`}
                            type="text"
                            inputMode="numeric"
                            value={item.qty}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              onSetQty(item.id, isNaN(val) ? 1 : val);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                if (idx > 0) {
                                  focusEl(`cart-qty-${idx - 1}`);
                                } else {
                                  focusEl('pos-omnibox-search');
                                }
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                if (idx < cart.length - 1) {
                                  focusEl(`cart-qty-${idx + 1}`);
                                } else {
                                  focusFirstAvailable(['alt-drug-0', 'customer-phone-input']);
                                }
                              } else if (e.key === 'ArrowLeft' && isCaretAtStart(e.currentTarget)) {
                                e.preventDefault();
                                focusEl(`cart-price-${idx}`);
                              } else if (e.key === 'ArrowRight' && isCaretAtEnd(e.currentTarget)) {
                                e.preventDefault();
                                focusEl(`cart-disc-${idx}`);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                focusEl(`cart-disc-${idx}`);
                              }
                            }}
                            className="w-8 bg-transparent text-center font-mono text-xs font-bold text-slate-900 dark:text-white outline-none border border-transparent focus:border-emerald-500 focus:bg-emerald-50/30 dark:focus:bg-emerald-950/30 rounded p-0"
                          />
                          <button
                            onClick={() => onUpdateQty(item.id, unitStep)}
                            className="w-5 h-5 rounded bg-white dark:bg-slate-700 hover:bg-emerald-600 hover:text-white flex items-center justify-center text-slate-700 dark:text-slate-200 font-bold text-xs shadow-2xs"
                          >
                            +
                          </button>
                        </div>
                        {showUnitSelector && (
                          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded p-0.5 border border-slate-200 dark:border-slate-700">
                            {(['Piece', 'Strip', 'Box'] as const).map((u) => (
                              <button
                                key={u}
                                type="button"
                                onClick={() => selectUnitMode(item, u)}
                                title={
                                  u === 'Box'
                                    ? `Box (${boxSize} pcs)`
                                    : u === 'Strip'
                                    ? `Strip (${stripSize} pcs)`
                                    : 'Loose Piece (1 pc)'
                                }
                                className={`px-1 py-0.2 rounded text-[9px] font-bold cursor-pointer transition ${
                                  activeUnit === u
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {u === 'Piece' ? 'Pc' : u}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className={`${rowPadY} px-2.5 text-right`}>
                      <input
                        id={`cart-disc-${idx}`}
                        type="number"
                        value={item.disc}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => onSetDisc(item.id, parseFloat(e.target.value) || 0)}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowLeft' && isCaretAtStart(e.currentTarget)) {
                            e.preventDefault();
                            focusEl(`cart-qty-${idx}`);
                          } else if (e.key === 'ArrowRight' && isCaretAtEnd(e.currentTarget)) {
                            e.preventDefault();
                            focusFirstAvailable([`cart-sub-${idx}`, `cart-del-${idx}`], false);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            if (idx > 0) {
                              focusEl(`cart-disc-${idx - 1}`);
                            } else {
                              focusEl('pos-omnibox-search');
                            }
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (idx < cart.length - 1) {
                              focusEl(`cart-disc-${idx + 1}`);
                            } else {
                              focusFirstAvailable(['alt-drug-0', 'customer-phone-input']);
                            }
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            if (idx < cart.length - 1) {
                              focusEl(`cart-qty-${idx + 1}`);
                            } else {
                              focusFirstAvailable(['customer-phone-input', 'pay-method-cash']);
                            }
                          }
                        }}
                        className="w-10 text-right bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1 py-0.5 text-slate-800 dark:text-slate-200 font-mono text-xs outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                      />
                    </td>
                    <td
                      className={`py-3 px-3.5 text-right font-mono text-xs font-bold ${
                        item.isUrgent ? 'text-orange-600' : 'text-emerald-600'
                      }`}
                    >
                      {lineTotal.toFixed(2)}
                    </td>

                    {/* Generic Substitute Trigger */}
                    <td className="py-3 px-2.5 text-center">
                      <button
                        id={`cart-sub-${idx}`}
                        onClick={() => onOpenSubstituteModal && onOpenSubstituteModal(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            focusEl(`cart-disc-${idx}`);
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            focusEl(`cart-del-${idx}`, false);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            if (idx > 0) focusEl(`cart-sub-${idx - 1}`, false);
                            else focusEl('pos-omnibox-search');
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (idx < cart.length - 1) focusEl(`cart-sub-${idx + 1}`, false);
                            else focusFirstAvailable(['alt-drug-0', 'customer-phone-input']);
                          }
                        }}
                        title="Generic Substitution / বিকল্প ওষুধ খুঁজুন"
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 dark:text-slate-300 font-medium text-[11px] border border-slate-200 dark:border-slate-700 flex items-center gap-1 mx-auto focus:ring-2 focus:ring-emerald-500 focus:outline-none transition"
                      >
                        <ArrowLeftRight className="w-3 h-3 text-emerald-600" />
                        <span>বিকল্প</span>
                      </button>
                    </td>

                    <td className="py-3 px-2.5 text-center">
                      <button
                        id={`cart-del-${idx}`}
                        onClick={() => {
                          onRemoveItem(item.id);
                          setTimeout(() => {
                            if (cart.length <= 1) {
                              focusEl('pos-omnibox-search');
                            } else {
                              focusEl(`cart-qty-${Math.min(idx, cart.length - 2)}`);
                            }
                          }, 40);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            focusFirstAvailable([`cart-sub-${idx}`, `cart-disc-${idx}`], false);
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            if (idx === 0) focusFirstAvailable(['customer-phone-input', 'pay-method-cash']);
                            else if (idx === 1) focusFirstAvailable(['checkout-special-disc', 'pay-method-cash']);
                            else focusFirstAvailable(['pay-method-cash', 'checkout-dispense-btn']);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            if (idx > 0) focusEl(`cart-del-${idx - 1}`, false);
                            else focusEl('pos-omnibox-search');
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (idx < cart.length - 1) focusEl(`cart-del-${idx + 1}`, false);
                            else focusFirstAvailable(['alt-drug-0', 'customer-phone-input']);
                          }
                        }}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 focus:ring-2 focus:ring-rose-500 focus:outline-none transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Dynamic Cart Bottom Status Bar with Profit Economics */}
        <div className="p-3 bg-slate-50/70 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-medium gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span>
              Total Units:{' '}
              <strong className="text-slate-800 dark:text-slate-200 font-mono font-bold">
                {totalUnits} units
              </strong>
            </span>
            {canViewProfits && (
              <>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Bill Profit: <strong className="font-bold">৳{totalCartProfit.toFixed(2)}</strong> ({overallCartMargin.toFixed(1)}% Margin)
                </span>
              </>
            )}
            {canViewCosts && (
              <>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="text-slate-500">
                  Purchase Cost: <strong className="font-mono text-slate-700 dark:text-slate-300">৳{totalCartCost.toFixed(2)}</strong>
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold">
              <Snowflake className="w-3 h-3" />
              Cold Chain Packaging Enforced
            </span>
            <div className="flex items-center gap-1.5 text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>FEFO Enforced</span>
            </div>
          </div>
        </div>
      </div>

      {/* Generic Alternative & Price Comparison Card */}
      <div className={`${isCompact ? 'p-3' : 'p-4'} rounded-2xl bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col gap-3`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-bold text-xs text-slate-800 dark:text-white">
              Generic Alternative & Price Comparison
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
              Active Molecule: {activeMoleculeLabel}
            </span>
            <button
              type="button"
              onClick={() => setShowGenericComp((prev) => !prev)}
              aria-label="Toggle generic comparison"
              className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              {showGenericComp ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {showGenericComp && (alternativeDrugs.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
            No in-stock generic alternatives available in inventory.
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {alternativeDrugs.map((drug, idx) => {
            const activeCartQty =
              cart.find(
                (c) => c.medicineId === drug.id || c.name.toLowerCase() === drug.name.toLowerCase()
              )?.qty || 0;
            return (
            <div
              key={drug.id}
              id={`alt-drug-${idx}`}
              tabIndex={0}
              role="button"
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  if (idx > 0) {
                    document.getElementById(`alt-drug-${idx - 1}`)?.focus();
                  }
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  if (idx < alternativeDrugs.length - 1) {
                    document.getElementById(`alt-drug-${idx + 1}`)?.focus();
                  } else {
                    document.getElementById('customer-phone-input')?.focus();
                  }
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (cart.length > 0) {
                    document.getElementById(`cart-qty-${cart.length - 1}`)?.focus();
                  } else {
                    searchInputRef.current?.focus();
                  }
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (cart.length > 0) {
                    document.getElementById('cart-qty-0')?.focus();
                  } else {
                    document.getElementById('customer-phone-input')?.focus();
                  }
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!drug.isActive) {
                    onSwitchAlternative(drug);
                  }
                }
              }}
              className={`p-3 rounded-xl flex flex-col justify-between transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 ${
                drug.isActive
                  ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-2 border-emerald-500 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:border-emerald-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">
                    {drug.name}
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                      drug.isActive
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {drug.isActive ? `In Cart (${activeCartQty})` : `In Stock (${drug.inStock})`}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400">{drug.company}</span>
              </div>

              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                  ৳ {drug.price.toFixed(2)} / {drug.unit}
                </span>
                {drug.isActive ? (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase flex items-center gap-0.5">
                    <CheckCircle2 className="w-3 h-3" /> ACTIVE
                  </span>
                ) : (
                  <button
                    onClick={() => onSwitchAlternative(drug)}
                    className="px-2.5 py-1 rounded bg-white dark:bg-slate-700 hover:bg-emerald-600 hover:text-white border border-slate-200 dark:border-slate-600 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition shadow-2xs"
                  >
                    + Switch
                  </button>
                )}
              </div>
            </div>
            );
          })}
        </div>
        ))}
      </div>
    </div>
  );
};
