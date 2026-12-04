import React, { useState, useMemo, useEffect } from 'react';
import {
  ClockAlert,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  Search,
  Trash2,
  RotateCcw,
  ShieldCheck,
  Building,
  DollarSign,
  Calendar,
  Layers,
  Plus
} from 'lucide-react';
import { Batch, Medicine, Supplier } from '../../types/pharmacy';
import { PharmacyService } from '../../services/pharmacyService';
import { inventoryApi, batchApi, supplierApi } from '../../lib/api';
import { PermissionGuard } from '../common/PermissionGuard';
import { InvoiceInwardBatchModal } from '../inventory/InvoiceInwardBatchModal';
import { AddMedicineModal } from '../inventory/AddMedicineModal';
import { getCurrentLocale, subscribeLocale } from '../../utils/i18nFormatter';

interface BatchExpiryViewProps {
  onDataChanged?: () => void;
}

export const BatchExpiryView: React.FC<BatchExpiryViewProps> = ({ onDataChanged }) => {
  const [locale, setLocaleState] = useState<'en' | 'bn'>(() => getCurrentLocale());
  useEffect(() => subscribeLocale((loc) => setLocaleState(loc)), []);
  const isBn = locale === 'bn';

  const [medicines, setMedicines] = useState<Medicine[]>(() => PharmacyService.getMedicines());
  const [batches, setBatches] = useState<Batch[]>(() => PharmacyService.getBatches());
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => PharmacyService.getSuppliers());
  const [inwardModalOpen, setInwardModalOpen] = useState(false);
  const [showAddMedModal, setShowAddMedModal] = useState(false);
  const [search, setSearch] = useState('');
  const [activeRadarTab, setActiveRadarTab] = useState<'all' | 'expired' | 'critical' | 'near' | 'healthy' | 'quarantined'>('all');

  const refreshBatches = async () => {
    try {
      const [medsData, batchesData, suppliersData] = await Promise.all([
        inventoryApi.getMedicines().catch(() => PharmacyService.getMedicines()),
        batchApi.getBatches().catch(() => PharmacyService.getBatches()),
        supplierApi.getSuppliers().catch(() => PharmacyService.getSuppliers()),
      ]);

      const mappedApiBatches: Batch[] = (batchesData || []).map((b: any) => {
        const medId = b.productId || b.medicineId;
        const batchMeta = PharmacyService.getBatchMetaOverride(b.id, medId, b.batchNumber);
        return {
          id: b.id,
          medicineId: medId,
          medicineName: b.product?.name || b.medicineName || 'Unknown',
          batchNumber: b.batchNumber,
          invoiceNumber: b.invoiceNumber || batchMeta?.invoiceNumber || undefined,
          invoiceDate: b.invoiceDate
            ? new Date(b.invoiceDate).toISOString().split('T')[0]
            : batchMeta?.invoiceDate || undefined,
          manufacturingDate: b.manufacturingDate ? String(b.manufacturingDate).split('T')[0] : '',
          expiryDate: b.expiryDate ? String(b.expiryDate).split('T')[0] : '',
          purchasePrice: Number(b.purchasePrice || 0),
          mrp: Number(b.mrp || 0),
          sellingPrice: Number(b.unitSellingPrice ?? b.sellingPrice ?? 0),
          initialQuantity: Number(b.initialQuantity || 0),
          currentStock: Number(b.currentStock || 0),
          status: String(b.status || 'active').toLowerCase() as Batch['status'],
          supplierId: b.supplierId,
          supplierName: b.supplier?.name || b.supplier?.companyName || b.supplierName || batchMeta?.supplierName || 'Unknown',
          rackLocation: b.rackLocation,
        };
      });

      const apiBatchKeys = new Set(
        mappedApiBatches.map((b) => `${b.medicineId}__${String(b.batchNumber || '').toLowerCase()}`)
      );
      const localOnlyBatches = PharmacyService.getBatches().filter(
        (b) => b.id.startsWith('bat-') && !apiBatchKeys.has(`${b.medicineId}__${String(b.batchNumber || '').toLowerCase()}`)
      );
      const mappedBatches = [...localOnlyBatches, ...mappedApiBatches];

      const mappedApiMeds: Medicine[] = (medsData || []).map((p: any) => {
        const priceOverride = PharmacyService.getMasterPriceOverride(p.id);
        const fallbackBatch =
          (Array.isArray(p.batches) && p.batches[0]) ||
          mappedBatches.find((b) => b.medicineId === p.id);
        const pCost =
          Number(p.purchasePrice || 0) ||
          Number(priceOverride?.purchasePrice || 0) ||
          Number(fallbackBatch?.purchasePrice || 0);
        const pMrp =
          Number(p.mrp || 0) ||
          Number(priceOverride?.mrp || 0) ||
          Number(fallbackBatch?.mrp || 0);
        const pSell =
          Number(p.sellingPrice || 0) ||
          Number(priceOverride?.sellingPrice || 0) ||
          Number(fallbackBatch?.sellingPrice || fallbackBatch?.unitSellingPrice || 0) ||
          pMrp;
        return {
          id: p.id,
          name: p.name,
          genericName: p.generic?.name || p.genericName || 'Unknown',
          brandName: p.name,
          barcode: p.barcode,
          category: p.category?.name || p.category || 'Other',
          dosageForm: p.dosageForm,
          strength: p.strength,
          manufacturer: p.manufacturer?.name || p.manufacturer || 'Unknown',
          unitOfMeasure: p.unitOfMeasure || 'Strip',
          packSize: p.packSize || 10,
          reorderLevel: p.reorderLevel || 20,
          rackLocation: p.defaultRackLocation || p.rackLocation || 'Unassigned',
          requiresPrescription: !!p.requiresPrescription,
          isNarcoticOrSedative: !!p.isNarcoticOrSedative,
          taxRate: Number(p.vatRate ?? p.taxRate ?? 5),
          purchasePrice: pCost,
          mrp: pMrp,
          sellingPrice: pSell,
          createdAt: p.createdAt || new Date().toISOString(),
        };
      });

      const apiMedNames = new Set(mappedApiMeds.map((m) => m.name.toLowerCase()));
      const apiMedIds = new Set(mappedApiMeds.map((m) => m.id));
      const localOnlyMeds = PharmacyService.getMedicines().filter(
        (m) => m.id.startsWith('med-') && !apiMedIds.has(m.id) && !apiMedNames.has(m.name.toLowerCase())
      );
      const mappedMeds = [...localOnlyMeds, ...mappedApiMeds];

      const mappedSuppliers = (suppliersData || []).map((s: any) => ({
        ...s,
        balancePayable: Number(s.balancePayable) || 0,
      }));

      setMedicines(mappedMeds);
      setBatches(mappedBatches);
      setSuppliers(mappedSuppliers);
    } catch {
      setMedicines(PharmacyService.getMedicines());
      setBatches(PharmacyService.getBatches());
      setSuppliers(PharmacyService.getSuppliers());
    }
    if (onDataChanged) onDataChanged();
  };

  useEffect(() => {
    refreshBatches();
    return PharmacyService.subscribe(() => {
      setMedicines(PharmacyService.getMedicines());
      setBatches(PharmacyService.getBatches());
      setSuppliers(PharmacyService.getSuppliers());
    });
  }, []);

  const nowTime = new Date().getTime();

  // Categorize batches with precise day counts
  const analyzedBatches = useMemo(() => {
    return batches.map(b => {
      const expDate = new Date(b.expiryDate);
      const diffDays = Math.ceil((expDate.getTime() - nowTime) / (1000 * 60 * 60 * 24));

      let category: 'expired' | 'critical' | 'near' | 'healthy';
      if (diffDays <= 0 || b.status === 'expired') {
        category = 'expired';
      } else if (diffDays <= 30) {
        category = 'critical';
      } else if (diffDays <= 90) {
        category = 'near';
      } else {
        category = 'healthy';
      }

      const costValue = (b.currentStock || 0) * (b.purchasePrice || 0);
      const salesValue = (b.currentStock || 0) * (b.sellingPrice || 0);

      return {
        ...b,
        diffDays,
        category,
        costValue,
        salesValue
      };
    });
  }, [batches, nowTime]);

  // Totals & Financial risk
  const riskMetrics = useMemo(() => {
    let expiredCost = 0;
    let criticalCost = 0;
    let nearCost = 0;

    let expiredCount = 0;
    let criticalCount = 0;
    let nearCount = 0;
    let healthyCount = 0;
    let quarantinedCount = 0;

    analyzedBatches.forEach(b => {
      if (b.status === 'quarantined') quarantinedCount++;

      if (b.category === 'expired') {
        expiredCount++;
        expiredCost += b.costValue;
      } else if (b.category === 'critical') {
        criticalCount++;
        criticalCost += b.costValue;
      } else if (b.category === 'near') {
        nearCount++;
        nearCost += b.costValue;
      } else {
        healthyCount++;
      }
    });

    return {
      expiredCost,
      criticalCost,
      nearCost,
      expiredCount,
      criticalCount,
      nearCount,
      healthyCount,
      quarantinedCount,
      totalAtRiskCost: criticalCost + nearCost
    };
  }, [analyzedBatches]);

  // Filtering
  const filtered = useMemo(() => {
    return analyzedBatches.filter(b => {
      const matchSearch =
        b.batchNumber.toLowerCase().includes(search.toLowerCase()) ||
        b.medicineName.toLowerCase().includes(search.toLowerCase()) ||
        (b.supplierName && b.supplierName.toLowerCase().includes(search.toLowerCase()));

      let matchTab = true;
      if (activeRadarTab === 'quarantined') {
        matchTab = b.status === 'quarantined';
      } else if (activeRadarTab !== 'all') {
        matchTab = b.category === activeRadarTab && b.status !== 'quarantined';
      }

      return matchSearch && matchTab;
    });
  }, [analyzedBatches, search, activeRadarTab]);

  // Quarantine Batch Action
  const handleQuarantine = (batch: Batch) => {
    if (confirm(`Quarantine batch ${batch.batchNumber} of ${batch.medicineName}? It will be locked from POS sales immediately.`)) {
      PharmacyService.updateBatch({
        ...batch,
        status: 'quarantined'
      });
      refreshBatches();
    }
  };

  // Dispose Expired Batch Action
  const handleDispose = (batch: Batch) => {
    if (confirm(`Dispose of ${batch.currentStock} units in batch ${batch.batchNumber}? Stock will be written off.`)) {
      PharmacyService.updateBatch({
        ...batch,
        currentStock: 0,
        status: 'depleted'
      });
      refreshBatches();
    }
  };

  return (
    <div className="p-2.5 sm:p-4 md:p-6 bg-slate-100 min-h-[calc(100vh-85px)] space-y-4 dark:bg-slate-800">

      {/* Title ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs dark:bg-[#111827] dark:border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 dark:text-white">
            <ClockAlert className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <span>FEFO Expiry Radar & Quarantine Management</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 dark:text-slate-400">
            Strict First-Expiry-First-Out enforcement, zero-tolerance expired batch lockouts, and return risk audit.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs font-bold dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/70">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Zero-Tolerance Lockout: Active</span>
          </div>
          <PermissionGuard permission="inventory:product:create">
            <button
              onClick={() => setShowAddMedModal(true)}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'নতুন ওষুধ যোগ করুন' : 'Add Medicine'}</span>
            </button>
          </PermissionGuard>
          <PermissionGuard permission="inventory:product:create">
            <button
              onClick={() => setInwardModalOpen(true)}
              className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'ব্যাচ যোগ করুন' : 'Inward Batch'}</span>
            </button>
          </PermissionGuard>
        </div>
      </div>

      {/* Financial Risk KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Expired Stock Loss */}
        <div className="bg-white p-3.5 rounded-xl border border-red-200 shadow-xs flex items-center gap-3 dark:bg-[#111827] dark:border-red-800/70">
          <div className="w-10 h-10 rounded-lg bg-red-100 flex items-center justify-center text-red-600 shrink-0 dark:bg-red-950/60 dark:text-red-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-red-700 dark:text-red-300">Expired Stock (Locked)</div>
            <div className="text-lg font-extrabold text-red-900 mt-0.5 dark:text-red-300">
              ৳{(riskMetrics?.expiredCost ?? 0).toFixed(2)}
            </div>
            <p className="text-[10px] text-red-600 dark:text-red-400">{riskMetrics?.expiredCount ?? 0} batches zero-tolerance blocked</p>
          </div>
        </div>

        {/* Critical Expiry (<30d) */}
        <div className="bg-white p-3.5 rounded-xl border border-rose-200 shadow-xs flex items-center gap-3 dark:bg-[#111827] dark:border-rose-800/70">
          <div className="w-10 h-10 rounded-lg bg-rose-100 flex items-center justify-center text-rose-600 shrink-0 dark:bg-rose-950/60 dark:text-rose-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-rose-700 dark:text-rose-300">Critical Expiry (&lt;30d)</div>
            <div className="text-lg font-extrabold text-rose-900 mt-0.5 dark:text-rose-300">
              ৳{(riskMetrics?.criticalCost ?? 0).toFixed(2)}
            </div>
            <p className="text-[10px] text-rose-600 dark:text-rose-400">{riskMetrics?.criticalCount ?? 0} batches require immediate return/use</p>
          </div>
        </div>

        {/* Near Expiry (30-90d) */}
        <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-xs flex items-center gap-3 dark:bg-[#111827] dark:border-amber-800/70">
          <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center text-amber-600 shrink-0 dark:bg-amber-950/60 dark:text-amber-400">
            <ClockAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">Near Expiry (30-90d)</div>
            <div className="text-lg font-extrabold text-amber-900 mt-0.5 dark:text-amber-300">
              ৳{(riskMetrics?.nearCost ?? 0).toFixed(2)}
            </div>
            <p className="text-[10px] text-amber-600 dark:text-amber-400">{riskMetrics.nearCount} batches in FEFO priority queue</p>
          </div>
        </div>

        {/* Safe Healthy Batches */}
        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-xs flex items-center gap-3 dark:bg-[#111827] dark:border-emerald-800/70">
          <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600 shrink-0 dark:bg-emerald-950/60 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Healthy Stock (&gt;90d)</div>
            <div className="text-lg font-extrabold text-emerald-900 mt-0.5 dark:text-emerald-300">
              {riskMetrics.healthyCount} Batches
            </div>
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400">Stable inventory with adequate shelf-life</p>
          </div>
        </div>
      </div>

      {/* Filter and Radar Tabs */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3 dark:bg-[#111827] dark:border-slate-800">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative flex-1 w-full sm:max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="batch-search-input"
              type="text"
              placeholder="Search by batch #, medicine name, distributor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  document.getElementById('batch-row-0')?.focus();
                } else if (e.key === 'ArrowRight' && (e.currentTarget.selectionStart === e.currentTarget.value.length || !search)) {
                  e.preventDefault();
                  document.getElementById('batch-radar-all')?.focus();
                }
              }}
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none w-full sm:w-auto">
            {[
              { id: 'all', label: `All (${analyzedBatches.length})` },
              { id: 'expired', label: `Expired (${riskMetrics.expiredCount})`, alert: riskMetrics.expiredCount > 0 },
              { id: 'critical', label: `Critical <30d (${riskMetrics.criticalCount})` },
              { id: 'near', label: `Near Expiry (${riskMetrics.nearCount})` },
              { id: 'healthy', label: `Healthy (${riskMetrics.healthyCount})` },
              { id: 'quarantined', label: `Quarantine (${riskMetrics.quarantinedCount})` },
            ].map((tab, idx, arr) => (
              <button
                key={tab.id}
                id={`batch-radar-${tab.id}`}
                onClick={() => setActiveRadarTab(tab.id as any)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    if (idx < arr.length - 1) {
                      document.getElementById(`batch-radar-${arr[idx + 1].id}`)?.focus();
                    }
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    if (idx > 0) {
                      document.getElementById(`batch-radar-${arr[idx - 1].id}`)?.focus();
                    } else {
                      document.getElementById('batch-search-input')?.focus();
                    }
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    document.getElementById('batch-row-0')?.focus();
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveRadarTab(tab.id as any);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 ${activeRadarTab === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  } ${tab.alert && activeRadarTab !== tab.id ? 'text-red-600 ring-1 ring-red-300' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Batches Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden dark:bg-[#111827] dark:border-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-semibold text-[11px] dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300">
                <th className="py-3 px-4">Batch Number</th>
                <th className="py-3 px-4">Medicine & Location</th>
                <th className="py-3 px-4">Expiry Date</th>
                <th className="py-3 px-4">Time Remaining</th>
                <th className="py-3 px-4">Stock Qty</th>
                <th className="py-3 px-4">Cost Value</th>
                <th className="py-3 px-4">Retail Value</th>
                <th className="py-3 px-4">FEFO Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-400">
                    No batches match the selected radar filter.
                  </td>
                </tr>
              ) : (
                filtered.map((b, idx) => {
                  const isExpired = b.category === 'expired';
                  const isQuarantined = b.status === 'quarantined';

                  return (
                    <tr
                      key={b.id}
                      id={`batch-row-${idx}`}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (idx < filtered.length - 1) {
                            document.getElementById(`batch-row-${idx + 1}`)?.focus();
                          }
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          if (idx > 0) {
                            document.getElementById(`batch-row-${idx - 1}`)?.focus();
                          } else {
                            document.getElementById('batch-search-input')?.focus();
                          }
                        }
                      }}
                      className={`hover:bg-slate-50/80 transition-colors focus:outline-none focus:bg-emerald-50/50 ${isExpired
                          ? 'bg-red-50/50'
                          : b.category === 'critical'
                            ? 'bg-rose-50/30'
                            : b.category === 'near'
                              ? 'bg-amber-50/30'
                              : ''
                        }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                        <div>{b.batchNumber}</div>
                        {b.invoiceNumber && (
                          <div className="text-[10px] font-sans font-semibold text-emerald-700 dark:text-emerald-300">
                            Inv: {b.invoiceNumber}
                          </div>
                        )}
                        {b.supplierName && (
                          <div className="text-[10px] text-slate-400 font-sans font-normal truncate max-w-[150px]">
                            {b.supplierName}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{b.medicineName}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{b.rackLocation || 'Shelf Storage'}</div>
                      </td>

                      <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200">
                        {b.expiryDate}
                      </td>

                      <td className="py-3 px-4 font-bold">
                        {isExpired ? (
                          <span className="text-red-600 font-extrabold dark:text-red-400">
                            Expired ({Math.abs(b.diffDays)} days ago)
                          </span>
                        ) : b.diffDays <= 30 ? (
                          <span className="text-rose-600 font-bold dark:text-rose-400">{b.diffDays} days left</span>
                        ) : b.diffDays <= 90 ? (
                          <span className="text-amber-600 font-semibold dark:text-amber-400">{b.diffDays} days left</span>
                        ) : (
                          <span className="text-emerald-700 font-medium dark:text-emerald-300">{b.diffDays} days left</span>
                        )}
                      </td>

                      <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-white">
                        {b.currentStock}
                      </td>

                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        ৳{Number(b.costValue ?? 0).toFixed(2)}
                        <span className="text-[10px] text-slate-400 block">@৳{Number(b.purchasePrice ?? 0).toFixed(2)}</span>
                      </td>

                      <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-100">
                        ৳{Number(b.salesValue ?? 0).toFixed(2)}
                        <span className="text-[10px] text-slate-400 block">@৳{Number(b.sellingPrice ?? 0).toFixed(2)}</span>
                      </td>

                      <td className="py-3 px-4">
                        {isQuarantined ? (
                          <span className="text-[10px] font-bold bg-purple-100 text-purple-800 px-2 py-0.5 rounded dark:bg-purple-950/60 dark:text-purple-300">
                            QUARANTINED
                          </span>
                        ) : isExpired ? (
                          <span className="text-[10px] font-black bg-red-600 text-white px-2 py-0.5 rounded animate-pulse">
                            EXPIRED • LOCKED
                          </span>
                        ) : b.category === 'critical' ? (
                          <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded dark:bg-rose-950/60 dark:text-rose-300">
                            CRITICAL FEFO
                          </span>
                        ) : b.category === 'near' ? (
                          <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded dark:bg-amber-950/60 dark:text-amber-300">
                            PRIORITY FEFO
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded dark:bg-emerald-950/60 dark:text-emerald-300">
                            HEALTHY
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {!isQuarantined && (
                            <button
                              onClick={() => handleQuarantine(b)}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold cursor-pointer dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
                              title="Quarantine this batch"
                            >
                              Quarantine
                            </button>
                          )}

                          {isExpired && (
                            <button
                              onClick={() => handleDispose(b)}
                              className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-[11px] font-bold cursor-pointer"
                              title="Dispose / Write off expired stock"
                            >
                              Dispose
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InvoiceInwardBatchModal
        isOpen={inwardModalOpen}
        onClose={() => setInwardModalOpen(false)}
        medicines={medicines}
        batches={batches}
        suppliers={suppliers}
        onSaved={refreshBatches}
      />

      <AddMedicineModal
        isOpen={showAddMedModal}
        onClose={() => setShowAddMedModal(false)}
        suppliers={suppliers}
        onSaved={refreshBatches}
      />
    </div>
  );
};
