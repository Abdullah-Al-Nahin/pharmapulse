import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Barcode,
  Clock,
  Bell,
  Sun,
  Moon,
  Printer,
  Search,
  AlertTriangle,
  Keyboard,
  Scan,
  ShieldCheck,
  Building2,
  Menu,
  Minimize2,
  Maximize2,
  X,
  Loader2,
  Pill,
  Snowflake,
  Plus,
  Boxes,
  CornerDownLeft,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BranchService } from '../../services/branchService';
import { PharmacyService } from '../../services/pharmacyService';
import { inventoryApi } from '../../lib/api';
import { Batch, Medicine } from '../../types/pharmacy';
import {
  LiveMedicineSearchResult,
  mergeApiMedicinesWithCache,
  pickBackendSearchTerm,
  searchMedicinesLive,
} from '../../utils/medicineLiveSearch';
import { playScannerBeep } from '../../utils/scannerAudio';

interface PharmaPulseHeaderProps {
  isDarkMode: boolean;
  onToggleDarkMode: (isDark: boolean) => void;
  onFefoAuditClick?: () => void;
  onPrinterStatusClick?: () => void;
  onSearchFocus?: () => void;
  onOpenCommandPalette?: () => void;
  activeTab?: string;
  onQuickAddMedicine?: (med: Medicine, fefoBatch: Batch | null, totalStock: number) => void;
  onInspectMedicineInInventory?: (med: Medicine) => void;
  isCompactPos?: boolean;
  onToggleCompactPos?: () => void;
  language: 'EN' | 'BN';
  onToggleLanguage: (lang: 'EN' | 'BN') => void;
  onOpenSettings?: () => void;
  onOpenShortcuts?: () => void;
  onHoldOrder?: () => void;
  onOpenBarcodeScanner?: () => void;
  onOpenInventoryAnomalies?: () => void;
  onOpenMobileMenu?: () => void;
  anomalyCount?: number;
}

const LiveHeaderClock: React.FC = React.memo(() => {
  const [currentTime, setCurrentTime] = useState<string>(() =>
    new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(
        new Date().toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      data-no-translate="true"
      className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs"
    >
      <Clock className="w-3.5 h-3.5 text-slate-400" />
      <span className="font-mono text-[11px] font-semibold">{currentTime}</span>
    </div>
  );
});

export const PharmaPulseHeader: React.FC<PharmaPulseHeaderProps> = ({
  isDarkMode,
  onToggleDarkMode,
  onFefoAuditClick = () => {},
  onPrinterStatusClick = () => {},
  onSearchFocus,
  onOpenCommandPalette,
  activeTab = 'pos',
  onQuickAddMedicine,
  onInspectMedicineInInventory,
  isCompactPos = false,
  onToggleCompactPos,
  language,
  onToggleLanguage,
  onOpenSettings,
  onOpenShortcuts,
  onHoldOrder,
  onOpenBarcodeScanner,
  onOpenInventoryAnomalies,
  onOpenMobileMenu,
  anomalyCount = 3,
}) => {
  const { currentUser } = useAuth();
  const [branches, setBranches] = useState(() => BranchService.getBranches());
  const [liveCashBalance, setLiveCashBalance] = useState<number>(() =>
    BranchService.computeMetricsForBranch(currentUser?.branchId || 'all').cashBalance
  );

  // Live Top Omnibox Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [isFetchingLive, setIsFetchingLive] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [catalogTick, setCatalogTick] = useState(0);
  const [remoteProducts, setRemoteProducts] = useState<any[]>([]);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const resultsListRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchTimerRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const refreshMetrics = () => {
      setBranches(BranchService.getBranches());
      setLiveCashBalance(
        BranchService.computeMetricsForBranch(currentUser?.branchId || 'all').cashBalance
      );
      setCatalogTick((t) => t + 1);
    };
    refreshMetrics();
    const unsubB = BranchService.subscribe(refreshMetrics);
    const unsubP = PharmacyService.subscribe(refreshMetrics);
    return () => {
      unsubB();
      unsubP();
    };
  }, [currentUser?.branchId]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch live matching medicines from backend on every character typed
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (fetchTimerRef.current !== null) {
      window.clearTimeout(fetchTimerRef.current);
      fetchTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (!trimmed) {
      setRemoteProducts([]);
      setIsFetchingLive(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setIsFetchingLive(true);

    fetchTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const apiTerm = pickBackendSearchTerm(trimmed);
      try {
        const res = await inventoryApi.getMedicines(
          { search: apiTerm, take: 500 },
          { signal: controller.signal }
        );
        if (requestSeqRef.current !== seq) return;
        if (Array.isArray(res)) {
          setRemoteProducts(res);
        }
      } catch (err: any) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      } finally {
        if (requestSeqRef.current === seq) {
          setIsFetchingLive(false);
        }
      }
    }, 65);

    return () => {
      if (fetchTimerRef.current !== null) {
        window.clearTimeout(fetchTimerRef.current);
        fetchTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [searchQuery]);

  const allMatches = useMemo(() => {
    if (!searchQuery.trim()) return [] as LiveMedicineSearchResult[];
    const merged = mergeApiMedicinesWithCache(
      remoteProducts,
      PharmacyService.getMedicines(),
      PharmacyService.getBatches()
    );
    return searchMedicinesLive(
      searchQuery,
      merged.medicines,
      merged.batches,
      currentUser?.branchId
    );
  }, [searchQuery, remoteProducts, catalogTick, currentUser?.branchId]);

  const visibleMatches = useMemo(() => {
    const filtered = inStockOnly ? allMatches.filter((r) => r.totalStock > 0) : allMatches;
    return filtered.slice(0, 150);
  }, [allMatches, inStockOnly]);

  const inStockMatchCount = useMemo(
    () => allMatches.reduce((count, r) => count + (r.totalStock > 0 ? 1 : 0), 0),
    [allMatches]
  );

  useEffect(() => {
    setHighlightedIdx(0);
  }, [searchQuery, inStockOnly]);

  useEffect(() => {
    if (!isSearchOpen || visibleMatches.length === 0) return;
    const activeEl = resultsListRef.current?.querySelector(
      `[data-top-search-idx="${highlightedIdx}"]`
    ) as HTMLElement | null;
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIdx, isSearchOpen, visibleMatches.length]);

  const handleAddResultToPos = useCallback(
    (res: LiveMedicineSearchResult) => {
      if (!onQuickAddMedicine) return;
      onQuickAddMedicine(res.medicine, res.fefoBatch, res.totalStock);
      playScannerBeep(res.totalStock > 0 ? 'success' : 'alert');
      setSearchQuery('');
      setIsSearchOpen(false);
      searchInputRef.current?.focus();
    },
    [onQuickAddMedicine]
  );

  const handleInspectResult = useCallback(
    (res: LiveMedicineSearchResult) => {
      if (onInspectMedicineInInventory) {
        onInspectMedicineInInventory(res.medicine);
      }
      setIsSearchOpen(false);
    },
    [onInspectMedicineInInventory]
  );

  const handlePrimaryResultAction = useCallback(
    (res: LiveMedicineSearchResult) => {
      if (activeTab === 'pos' && res.totalStock > 0 && onQuickAddMedicine) {
        handleAddResultToPos(res);
        return;
      }
      if (onInspectMedicineInInventory) {
        handleInspectResult(res);
        return;
      }
      if (res.totalStock > 0 && onQuickAddMedicine) {
        handleAddResultToPos(res);
      }
    },
    [activeTab, onQuickAddMedicine, onInspectMedicineInInventory, handleAddResultToPos, handleInspectResult]
  );

  const currentBranch = branches.find(
    (b) =>
      (currentUser?.branchId && b.id === currentUser.branchId) ||
      (currentUser?.branchName && b.name.toLowerCase() === currentUser.branchName.toLowerCase()) ||
      (currentUser?.branchId && b.code.toLowerCase() === currentUser.branchId.toLowerCase())
  );

  const displayBranchName = currentUser?.branchName || currentBranch?.name || 'Central Dispensary';
  const displayBranchCode =
    currentBranch?.code ||
    (currentUser?.branchId && currentUser.branchId !== 'main'
      ? currentUser.branchId.toUpperCase()
      : 'REG-01');

  const userInitials = currentUser?.name
    ? currentUser.name
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'PH';

  return (
    <header className="h-14 sm:h-16 px-2.5 sm:px-4 lg:px-6 bg-white dark:bg-[#12161f] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 z-30">
      {/* Left: Mobile Drawer Toggle + Store Node & Live Top Medicine Searchbar */}
      <div className="flex items-center gap-2 sm:gap-2.5 lg:gap-3 flex-1 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open Navigation Menu"
            className="lg:hidden p-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 hover:text-emerald-600 transition cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Branch / Terminal Pill (only on very wide screens so laptop searchbar always has full width) */}
        <div
          className="hidden 2xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-xs shadow-2xs shrink-0"
          title={`Active Branch: ${displayBranchName} (${displayBranchCode})`}
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span className="font-bold text-slate-700 dark:text-slate-200 truncate max-w-[140px]">
            {displayBranchName}
          </span>
          <span className="text-slate-400 dark:text-slate-600">•</span>
          <span className="font-mono text-emerald-600 dark:text-emerald-400 font-extrabold uppercase text-[11px] bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-200/80 dark:border-emerald-800/60">
            {displayBranchCode}
          </span>
        </div>

        {/* Live Global Medicine Searchbar */}
        <div ref={searchContainerRef} className="relative flex-1 min-w-[150px] max-w-xl">
          <div
            onClick={() => {
              searchInputRef.current?.focus();
              if (searchQuery.trim()) setIsSearchOpen(true);
            }}
            className={`w-full min-w-0 overflow-hidden flex items-center rounded-xl border px-2.5 sm:px-3.5 py-1.5 sm:py-2 transition ${
              isSearchOpen && searchQuery.trim()
                ? 'bg-white dark:bg-slate-800 border-emerald-500 ring-2 ring-emerald-500/20'
                : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/80 hover:border-emerald-500 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            {isFetchingLive ? (
              <Loader2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mr-1.5 sm:mr-2 shrink-0 animate-spin" />
            ) : (
              <Search className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mr-1.5 sm:mr-2 shrink-0" />
            )}
            <input
              id="top-global-medicine-search"
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              autoComplete="off"
              spellCheck={false}
              aria-label="Live Medicine & Barcode Search"
              placeholder={
                language === 'BN'
                  ? 'ওষুধ, জেনেরিক বা বারকোড খুঁজুন...'
                  : 'Search Medicine, Barcode...'
              }
              onFocus={() => {
                if (searchQuery.trim()) {
                  setIsSearchOpen(true);
                } else if (onSearchFocus) {
                  // keep header focus intact; dropdown opens automatically on first typed character
                }
              }}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                setIsSearchOpen(Boolean(next.trim()));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (isSearchOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsSearchOpen(false);
                  } else if (searchQuery) {
                    setSearchQuery('');
                  }
                  return;
                }

                if (e.key === 'ArrowDown') {
                  if (!isSearchOpen && searchQuery.trim()) {
                    setIsSearchOpen(true);
                  }
                  if (visibleMatches.length > 0) {
                    e.preventDefault();
                    setHighlightedIdx((prev) => (prev + 1) % visibleMatches.length);
                  }
                  return;
                }

                if (e.key === 'ArrowUp') {
                  if (visibleMatches.length > 0) {
                    e.preventDefault();
                    setHighlightedIdx(
                      (prev) => (prev - 1 + visibleMatches.length) % visibleMatches.length
                    );
                  }
                  return;
                }

                if (e.key === 'Enter') {
                  const qLower = searchQuery.trim().toLowerCase();
                  if (!qLower) return;
                  e.preventDefault();

                  // Prioritize exact barcode/SKU scan match for instant POS addition
                  const exactBarcode = allMatches.find(
                    (r) =>
                      (r.medicine.barcode && r.medicine.barcode.trim().toLowerCase() === qLower) ||
                      (r.medicine.sku && r.medicine.sku.trim().toLowerCase() === qLower)
                  );
                  if (exactBarcode && exactBarcode.totalStock > 0 && onQuickAddMedicine) {
                    handleAddResultToPos(exactBarcode);
                    return;
                  }

                  const clamped = Math.min(
                    highlightedIdx,
                    Math.max(0, visibleMatches.length - 1)
                  );
                  const picked = visibleMatches[clamped];
                  if (picked) {
                    handlePrimaryResultAction(picked);
                  }
                }
              }}
              className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear top search"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearchQuery('');
                  setRemoteProducts([]);
                  setIsSearchOpen(false);
                  searchInputRef.current?.focus();
                }}
                className="p-0.5 mr-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                if (onOpenCommandPalette) {
                  e.stopPropagation();
                  onOpenCommandPalette();
                }
              }}
              title="Open Global Command Palette (Ctrl+K)"
              className="hidden md:inline-block px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600 text-[10px] font-mono font-bold shadow-2xs shrink-0 cursor-pointer transition"
            >
              ⌘K
            </button>
          </div>

          {/* Live Medicine Search Dropdown */}
          {isSearchOpen && searchQuery.trim().length > 0 && (
            <div className="fixed sm:absolute left-2 right-2 sm:left-0 sm:right-auto top-14 sm:top-full sm:mt-2 sm:w-[580px] sm:max-w-[calc(100vw-2rem)] z-50 bg-white dark:bg-[#12161f] rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden flex flex-col">
              {/* Dropdown Toolbar */}
              <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span>
                    {allMatches.length} {allMatches.length === 1 ? 'medicine' : 'medicines'} matched
                  </span>
                  {isFetchingLive && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      Live DB
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setInStockOnly(false)}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                      !inStockOnly
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    All ({allMatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setInStockOnly(true)}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                      inStockOnly
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    In Stock ({inStockMatchCount})
                  </button>
                </div>
              </div>

              {/* Scrollable Results List */}
              <div
                ref={resultsListRef}
                className="overflow-y-auto max-h-[65vh] p-1.5 space-y-1 divide-y divide-slate-100/80 dark:divide-slate-800/60"
              >
                {visibleMatches.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isFetchingLive
                      ? `Searching live database for "${searchQuery.trim()}"...`
                      : `No medicines matched "${searchQuery.trim()}". Try another name, generic, company, or barcode.`}
                  </div>
                ) : (
                  visibleMatches.map((res, idx) => {
                    const { medicine: med, fefoBatch, totalStock, allStockExpired, sellingPrice, isLowStock, isColdChain, matchReason } = res;
                    const isSelected = idx === Math.min(highlightedIdx, visibleMatches.length - 1);
                    const hasStock = totalStock > 0;

                    return (
                      <div
                        key={med.id}
                        data-top-search-idx={idx}
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={() => handlePrimaryResultAction(res)}
                        className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl transition cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/40 ring-1 ring-emerald-500/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div
                            className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                              isColdChain
                                ? 'bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400'
                                : hasStock
                                ? 'bg-emerald-100/80 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {isColdChain ? (
                              <Snowflake className="w-4 h-4" />
                            ) : (
                              <Pill className="w-4 h-4" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                                {med.name}
                              </span>
                              {med.strength && (
                                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                  {med.strength}
                                </span>
                              )}
                              {med.dosageForm && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-semibold uppercase">
                                  {med.dosageForm}
                                </span>
                              )}
                              {matchReason && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 text-[9px] font-bold">
                                  {matchReason}
                                </span>
                              )}
                              {med.requiresPrescription && (
                                <span className="px-1 py-0.2 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/60 text-[9px] font-bold">
                                  Rx
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {med.genericName || 'Generic'}
                              {med.manufacturer ? ` • ${med.manufacturer}` : ''}
                              {med.rackLocation && med.rackLocation !== 'Unassigned'
                                ? ` • ${med.rackLocation}`
                                : ''}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500">
                              {fefoBatch ? (
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                  Batch: {fefoBatch.batchNumber} (Exp {fefoBatch.expiryDate})
                                </span>
                              ) : (
                                <span>{allStockExpired ? 'All batches expired' : 'No active batch'}</span>
                              )}
                              {med.barcode && <span>• #{med.barcode}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Right: Price, Stock Badge & Quick Actions */}
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                              ৳{sellingPrice.toFixed(2)}
                            </div>
                            <span
                              className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                !hasStock
                                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60'
                                  : isLowStock
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60'
                                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
                              }`}
                            >
                              {hasStock
                                ? `Stock: ${totalStock}`
                                : allStockExpired
                                ? 'Expired'
                                : 'Out of Stock'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            {hasStock && onQuickAddMedicine && (
                              <button
                                type="button"
                                title="Add 1 unit to POS Cart"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAddResultToPos(res);
                                }}
                                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold shadow-2xs transition cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>POS</span>
                              </button>
                            )}
                            {onInspectMedicineInInventory && (
                              <button
                                type="button"
                                title="View in Inventory & FEFO"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleInspectResult(res);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold transition cursor-pointer"
                              >
                                <Boxes className="w-3 h-3" />
                                <span className="hidden sm:inline">Stock</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer Hint */}
              <div className="px-3.5 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
                <span className="flex items-center gap-2">
                  <span>↑↓ Navigate</span>
                  <span className="inline-flex items-center gap-0.5">
                    <CornerDownLeft className="w-2.5 h-2.5" />
                    {activeTab === 'pos' ? 'Add to POS' : 'View in Inventory'}
                  </span>
                  <span>Esc Close</span>
                </span>
                {allMatches.length > visibleMatches.length && (
                  <span>
                    Showing top {visibleMatches.length} of {allMatches.length}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Register Metrics, Quick Action Tools & Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Live Drawer Cash */}
        <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-xs">
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            {language === 'BN' ? 'ক্যাশ ড্রয়ার:' : 'Drawer Cash:'}
          </span>
          <span className="font-mono font-black text-emerald-800 dark:text-emerald-300 text-xs">
            ৳{liveCashBalance.toLocaleString()}
          </span>
        </div>

        {/* Smart Barcode Scanner Shortcut */}
        {onOpenBarcodeScanner && (
          <button
            onClick={onOpenBarcodeScanner}
            title="Smart Barcode Scanner (F3)"
            className="flex items-center gap-1.5 px-2 xl:px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-300 dark:hover:border-emerald-800 transition cursor-pointer"
          >
            <Scan className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden xl:inline">Scanner</span>
            <kbd className="hidden xl:inline font-mono text-[9px] font-bold px-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500">
              F3
            </kbd>
          </button>
        )}

        {/* AI Anomalies Pill */}
        {onOpenInventoryAnomalies && (
          <button
            onClick={onOpenInventoryAnomalies}
            title="AI Inventory Alerts"
            className="flex items-center gap-1 sm:gap-1.5 px-2 xl:px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 transition cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="hidden xl:inline">Alerts</span>
            <span className="w-4 h-4 rounded-full bg-amber-500 text-white text-[10px] flex items-center justify-center font-bold">
              {anomalyCount}
            </span>
          </button>
        )}

        {/* Hotkeys Modal / Help */}
        {onOpenShortcuts && (
          <button
            onClick={onOpenShortcuts}
            title="Keyboard Shortcuts"
            className="hidden lg:flex items-center gap-1 px-2 xl:px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden xl:inline text-[11px]">Hotkeys</span>
          </button>
        )}

        {/* High-Density PC Counter Mode Toggle */}
        {onToggleCompactPos && (
          <button
            type="button"
            onClick={onToggleCompactPos}
            title={isCompactPos ? 'Standard POS Spacing' : 'Compact Counter Mode (1366×768)'}
            className={`hidden lg:flex items-center gap-1 px-2 xl:px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              isCompactPos
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {isCompactPos ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline text-[11px]">Compact</span>
          </button>
        )}

        {/* Isolated 1-second Clock (doesn't re-render parent header) */}
        <LiveHeaderClock />

        {/* Light / Dark Mode Toggle */}
        <button
          onClick={() => onToggleDarkMode(!isDarkMode)}
          aria-label="Toggle Theme"
          title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
        >
          {isDarkMode ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-slate-600" />
          )}
        </button>

        {/* Language Toggle */}
        <div
          data-no-translate="true"
          className="flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 text-[11px] sm:text-xs font-bold"
        >
          <button
            onClick={() => onToggleLanguage('EN')}
            className={`px-1.5 sm:px-2 py-1 rounded-lg transition cursor-pointer ${
              language === 'EN'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            EN
          </button>
          <button
            onClick={() => onToggleLanguage('BN')}
            className={`px-1.5 sm:px-2 py-1 rounded-lg transition cursor-pointer ${
              language === 'BN'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            বাং
          </button>
        </div>

        {/* Pharmacist / Active User Profile */}
        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center font-bold text-xs shadow-xs">
            {userInitials}
          </div>
          <div className="hidden md:flex flex-col text-left leading-tight min-w-0 max-w-[140px]">
            <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
              {currentUser?.name || 'Administrator'}
            </span>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {currentUser?.roleName || 'System Admin'}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
