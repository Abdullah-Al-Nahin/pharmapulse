import React, { useState, useMemo, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  AlertTriangle, 
  Boxes, 
  MapPin, 
  Snowflake, 
  FileText, 
  Layers, 
  Clock, 
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  X,
  Filter,
  ArrowRightLeft,
  ShieldAlert,
  Calculator,
  ClipboardCheck,
  PackageCheck,
  Barcode,
  Pencil,
  Trash2
} from 'lucide-react';
import { Medicine, Batch, Supplier } from '../../types/pharmacy';
import { MaskedCost, PermissionGuard } from '../common/PermissionGuard';
import { usePermission } from '../../hooks/usePermission';
import { useAuth } from '../../context/AuthContext';
import { BatchStockFefoTable } from './BatchStockFefoTable';
import { InventoryAnalyticsEoqView } from './InventoryAnalyticsEoqView';
import { StockSegregationHub } from './StockSegregationHub';
import { StockTransferHub } from './StockTransferHub';
import { RackBinManager } from './RackBinManager';
import { InvoiceInwardBatchModal } from './InvoiceInwardBatchModal';
import { AddMedicineModal } from './AddMedicineModal';
import { inventoryApi, batchApi, supplierApi } from '../../lib/api';
import { PharmacyService } from '../../services/pharmacyService';
import { InventoryAdvancedService } from '../../services/inventoryAdvancedService';
import { getCurrentLocale, subscribeLocale } from '../../utils/i18nFormatter';
import { printBarcodeStickersWindow } from '../../utils/posClinicalAndShare';
import { 
  QuarantineRecord, 
  DamagedStockRecord, 
  BonusStockRecord, 
  ReservedStockRecord, 
  NegativeStockConfig, 
  NegativeStockOverrideAudit,
  RackBinLocation,
  StockTransfer
} from '../../types/inventoryAdvanced';

interface InventoryViewProps {
  onDataChanged?: () => void;
  externalSearch?: { query: string; nonce: number } | null;
}

export const InventoryView: React.FC<InventoryViewProps> = ({ onDataChanged, externalSearch }) => {
  const { canViewCosts } = usePermission();
  const { currentUser, isSuperAdmin } = useAuth();
  const roleCodeLower = (currentUser?.roleCode || '').toLowerCase();
  const roleNameLower = (currentUser?.roleName || '').toLowerCase();
  const canEditMedicine =
    isSuperAdmin ||
    roleCodeLower === 'super_admin' ||
    roleCodeLower === 'admin' ||
    roleNameLower === 'super admin' ||
    roleNameLower === 'admin' ||
    /\badmin\b/.test(roleNameLower);
  const [locale, setLocaleState] = useState<'en' | 'bn'>(() => getCurrentLocale());
  useEffect(() => subscribeLocale((loc) => setLocaleState(loc)), []);
  const isBn = locale === 'bn';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);

  // Active Module Tab
  const [activeModule, setActiveModule] = useState<
    'batch_fefo' | 'master_catalog' | 'eoq_analytics' | 'segregation' | 'transfers' | 'rack_bins'
  >('batch_fefo');

  useEffect(() => {
    if (!externalSearch) return;
    setActiveModule('batch_fefo');
    setSearch(externalSearch.query);
  }, [externalSearch]);

  // Sub-component state
  const [quarantineRecords, setQuarantineRecords] = useState<QuarantineRecord[]>(() => InventoryAdvancedService.getQuarantineRecords());
  const [damagedRecords, setDamagedRecords] = useState<DamagedStockRecord[]>(() => InventoryAdvancedService.getDamagedRecords());
  const [bonusRecords, setBonusRecords] = useState<BonusStockRecord[]>(() => InventoryAdvancedService.getBonusRecords());
  const [reservedRecords, setReservedRecords] = useState<ReservedStockRecord[]>(() => InventoryAdvancedService.getReservedRecords());
  const [negativeStockConfig, setNegativeStockConfig] = useState<NegativeStockConfig>(() => InventoryAdvancedService.getNegativeStockConfig());
  const [negativeOverrides, setNegativeOverrides] = useState<NegativeStockOverrideAudit[]>(() => InventoryAdvancedService.getNegativeOverrides());
  const [rackLocations, setRackLocations] = useState<RackBinLocation[]>(() => InventoryAdvancedService.getRackLocations());
  const [transfers, setTransfers] = useState<StockTransfer[]>(() => InventoryAdvancedService.getTransfers());

  useEffect(() => {
    const unsub = InventoryAdvancedService.subscribe(() => {
      setQuarantineRecords(InventoryAdvancedService.getQuarantineRecords());
      setDamagedRecords(InventoryAdvancedService.getDamagedRecords());
      setBonusRecords(InventoryAdvancedService.getBonusRecords());
      setReservedRecords(InventoryAdvancedService.getReservedRecords());
      setNegativeStockConfig(InventoryAdvancedService.getNegativeStockConfig());
      setNegativeOverrides(InventoryAdvancedService.getNegativeOverrides());
      setRackLocations(InventoryAdvancedService.getRackLocations());
      setTransfers(InventoryAdvancedService.getTransfers());
    });
    return unsub;
  }, []);

  // Handlers for StockSegregationHub
  const handleQuarantineBatch = (med: Medicine, batch: Batch, qty: number, reason: any, details: string, pharmacist: string) => {
    InventoryAdvancedService.quarantineBatch(med, batch, qty, reason, details, pharmacist);
    setQuarantineRecords(InventoryAdvancedService.getQuarantineRecords());
    refreshData();
  };

  const handleReleaseQuarantine = (id: string, pharmacist: string, notes: string) => {
    InventoryAdvancedService.releaseFromQuarantine(id, pharmacist, notes);
    setQuarantineRecords(InventoryAdvancedService.getQuarantineRecords());
    refreshData();
  };

  const handleLogDamagedStock = (record: any) => {
    InventoryAdvancedService.logDamagedStock(record);
    setDamagedRecords(InventoryAdvancedService.getDamagedRecords());
    refreshData();
  };

  const handleAddReservedStock = (res: any) => {
    InventoryAdvancedService.addReservedStock(res);
    setReservedRecords(InventoryAdvancedService.getReservedRecords());
  };

  const handleReleaseReservedStock = (id: string) => {
    InventoryAdvancedService.releaseReservedStock(id);
    setReservedRecords(InventoryAdvancedService.getReservedRecords());
  };

  const handleToggleNegativeStockPrevention = (enabled: boolean) => {
    const updated = { ...negativeStockConfig, preventNegativeSales: enabled };
    InventoryAdvancedService.setNegativeStockConfig(updated);
    setNegativeStockConfig(updated);
  };

  // Handlers for StockTransferHub
  const handleCreateTransfer = (transfer: StockTransfer) => {
    InventoryAdvancedService.createTransfer(transfer);
    setTransfers(InventoryAdvancedService.getTransfers());
    refreshData();
  };

  const handleDispatchTransfer = (id: string, dispatcherName: string) => {
    InventoryAdvancedService.dispatchTransfer(id, dispatcherName);
    setTransfers(InventoryAdvancedService.getTransfers());
  };

  const handleReceiveTransfer = (id: string, receiverName: string) => {
    InventoryAdvancedService.receiveTransfer(id, receiverName);
    setTransfers(InventoryAdvancedService.getTransfers());
    refreshData();
  };

  // Handlers for RackBinManager
  const handleAddLocation = (loc: RackBinLocation) => {
    InventoryAdvancedService.addRackLocation(loc);
    setRackLocations(InventoryAdvancedService.getRackLocations());
  };

  const handleRelocateMedicine = async (medicineId: string, newLocation: string) => {
    const med = medicines.find(m => m.id === medicineId);
    if (med) {
      const updated = { ...med, defaultRackLocation: newLocation, rackLocation: newLocation };
      await inventoryApi.updateMedicine(medicineId, updated).catch(e => console.error(e));
      refreshData();
    }
  };


  // Search & Filter
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<'all' | 'low_stock' | 'cold_chain' | 'rx_only'>('all');

  // Accordion expanded medicine IDs
  const [expandedMedIds, setExpandedMedIds] = useState<Set<string>>(new Set());

  // Add/Edit/Delete Medicine Master Modal & Invoice-Wise Inward Batch Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [deleteTargetMed, setDeleteTargetMed] = useState<Medicine | null>(null);
  const [isDeletingMed, setIsDeletingMed] = useState(false);
  const [deleteMedError, setDeleteMedError] = useState<string | null>(null);
  const [inwardModalOpen, setInwardModalOpen] = useState(false);

  // Selected medicine for Invoice-Wise Inward Batch Modal
  const [batchModalMed, setBatchModalMed] = useState<Medicine | null>(null);

  // Deduct Batch Modal
  const [deductModal, setDeductModal] = useState<{ batch: any; med: Medicine } | null>(null);
  const [deductForm, setDeductForm] = useState({ quantity: 1, reason: 'Wrong Entry' });

  const refreshData = async () => {
    try {
      setLoading(true);
      const [medsData, batchesData, suppliersData] = await Promise.all([
        inventoryApi.getMedicines(),
        batchApi.getBatches(),
        supplierApi.getSuppliers()
      ]);
      
      // Map backend batches first so product price fallback can inspect batch pricing as well
      const mappedApiBatches: Batch[] = (batchesData || [])
        .filter((b: any) => b?.product?.isActive !== false)
        .map((b: any) => {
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
          supplierName: b.supplier?.name || b.supplier?.companyName || batchMeta?.supplierName || 'Unknown',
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

      // Map backend products to frontend Medicine interface (preserving local master pricing & metadata overrides or batch pricing)
      const mappedApiMeds: Medicine[] = (medsData || []).map((p: any) => {
        const priceOverride = PharmacyService.getMasterPriceOverride(p.id);
        const medOverride = PharmacyService.getMedicineOverride(p.id);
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
          genericName: medOverride?.genericName || p.generic?.name || 'Unknown',
          brandName: medOverride?.brandName || p.name,
          barcode: medOverride?.barcode !== undefined ? medOverride.barcode : p.barcode,
          category: (medOverride?.category || p.category?.name || 'Other') as Medicine['category'],
          dosageForm: p.dosageForm,
          strength: p.strength,
          manufacturer: medOverride?.manufacturer || p.manufacturer?.name || 'Unknown',
          unitOfMeasure: p.unitOfMeasure,
          packSize: Number(medOverride?.packSize ?? p.packSize ?? 10) || 10,
          reorderLevel: p.reorderLevel,
          rackLocation: p.defaultRackLocation || 'Unassigned',
          requiresPrescription: p.requiresPrescription,
          isNarcoticOrSedative: p.isNarcoticOrSedative,
          taxRate: Number(medOverride?.taxRate ?? p.vatRate ?? 5),
          purchasePrice: pCost,
          mrp: pMrp,
          sellingPrice: pSell,
          description: medOverride?.description !== undefined ? medOverride.description : p.description,
          createdAt: p.createdAt,
        };
      });

      const apiMedNames = new Set(mappedApiMeds.map((m) => m.name.toLowerCase()));
      const apiMedIds = new Set(mappedApiMeds.map((m) => m.id));
      const localOnlyMeds = PharmacyService.getMedicines().filter(
        (m) => m.id.startsWith('med-') && !apiMedIds.has(m.id) && !apiMedNames.has(m.name.toLowerCase())
      );
      const mappedMeds = [...localOnlyMeds, ...mappedApiMeds];

      const mappedSuppliers = suppliersData.map((s: any) => ({
        ...s,
        balancePayable: Number(s.balancePayable) || 0,
      }));

      setMedicines(mappedMeds);
      setBatches(mappedBatches);
      setSuppliers(mappedSuppliers);

      // Sync merged data to localStorage for PharmacyService
      localStorage.setItem('rx_medicines_v1', JSON.stringify(mappedMeds));
      localStorage.setItem('rx_batches_v1', JSON.stringify(mappedBatches));
      localStorage.setItem('rx_suppliers_v1', JSON.stringify(mappedSuppliers));

      if (onDataChanged) onDataChanged();
    } catch {
      setMedicines(PharmacyService.getMedicines());
      setBatches(PharmacyService.getBatches());
      setSuppliers(PharmacyService.getSuppliers());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
    return PharmacyService.subscribe(() => {
      setMedicines(PharmacyService.getMedicines());
      setBatches(PharmacyService.getBatches());
      setSuppliers(PharmacyService.getSuppliers());
    });
  }, []);

  // Toggle accordion
  const toggleExpand = (id: string) => {
    const next = new Set(expandedMedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpandedMedIds(next);
  };

  // Calculate stock per medicine
  const medStockMap = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const map: Record<string, { totalStock: number; activeBatches: Batch[]; isLowStock: boolean }> = {};
    medicines.forEach(m => {
      const medBatches = batches.filter(b => b.medicineId === m.id);
      const nonExpiredStock = medBatches
        .filter(b => b.status !== 'expired' && b.expiryDate > todayStr)
        .reduce((sum, b) => sum + b.currentStock, 0);
      map[m.id] = {
        totalStock: nonExpiredStock,
        activeBatches: medBatches,
        isLowStock: nonExpiredStock <= m.reorderLevel
      };
    });
    return map;
  }, [medicines, batches]);

  // Filtered medicines
  const filteredMedicines = useMemo(() => {
    return medicines.filter(m => {
      const matchSearch = 
        m.name.toLowerCase().includes(search.toLowerCase()) ||
        m.genericName.toLowerCase().includes(search.toLowerCase()) ||
        (m.brandName && m.brandName.toLowerCase().includes(search.toLowerCase())) ||
        (m.barcode && m.barcode.toLowerCase().includes(search.toLowerCase())) ||
        m.rackLocation.toLowerCase().includes(search.toLowerCase());

      const matchCat = categoryFilter === 'All' || m.category === categoryFilter;

      let matchFilter = true;
      if (stockFilter === 'low_stock') {
        matchFilter = (medStockMap[m.id]?.totalStock || 0) <= m.reorderLevel;
      } else if (stockFilter === 'cold_chain') {
        matchFilter = m.rackLocation.toLowerCase().includes('fridge') || m.rackLocation.toLowerCase().includes('cold');
      } else if (stockFilter === 'rx_only') {
        matchFilter = m.requiresPrescription;
      }

      return matchSearch && matchCat && matchFilter;
    });
  }, [medicines, search, categoryFilter, stockFilter, medStockMap]);

  const handleConfirmDeleteMedicine = async () => {
    if (!deleteTargetMed) return;
    setIsDeletingMed(true);
    setDeleteMedError(null);
    try {
      await PharmacyService.deleteMedicineMaster(deleteTargetMed.id);
      setDeleteTargetMed(null);
      await refreshData();
    } catch (err: any) {
      setDeleteMedError(
        err?.response?.data?.error || err?.message || 'Failed to remove medicine. Please try again.'
      );
    } finally {
      setIsDeletingMed(false);
    }
  };

  // Submit Stock Deduction / Write-off
  const handleDeductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deductModal) return;
    
    try {
      const quantityToDeduct = Number(deductForm.quantity);
      if (quantityToDeduct <= 0 || quantityToDeduct > deductModal.batch.currentStock) {
        alert("Invalid quantity or exceeds available stock.");
        return;
      }
      
      const newQuantity = deductModal.batch.currentStock - quantityToDeduct;
      
      // Update backend
      await batchApi.updateBatch(deductModal.batch.id, { currentStock: newQuantity });
      
      // Update local storage and create accounting entry
      PharmacyService.deductBatchStock(deductModal.batch.id, quantityToDeduct, deductForm.reason);
      
      refreshData();
      setDeductModal(null);
      setDeductForm({ quantity: 1, reason: 'Wrong Entry' });
    } catch (e) {
      console.error("Failed to deduct stock", e);
      alert("Failed to deduct stock. See console.");
    }
  };

  return (
    <div className="space-y-4 w-full">
      
      {/* Advanced Inventory Master Navigation Bar */}
      <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 dark:bg-[#111827] dark:border-slate-800">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 sm:pb-0 w-full sm:w-auto">
          <button
            onClick={() => setActiveModule('batch_fefo')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeModule === 'batch_fefo'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Batch Stock & FEFO</span>
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${activeModule === 'batch_fefo' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {batches.length}
            </span>
          </button>

          <button
            onClick={() => setActiveModule('master_catalog')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeModule === 'master_catalog'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Medicine Master</span>
          </button>

          <button
            onClick={() => setActiveModule('eoq_analytics')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeModule === 'eoq_analytics'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span>EOQ & Analytics</span>
          </button>

          <button
            onClick={() => setActiveModule('segregation')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeModule === 'segregation'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Stock Segregation</span>
          </button>

          <button
            onClick={() => setActiveModule('transfers')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeModule === 'transfers'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>Stock Transfers</span>
          </button>

          <button
            onClick={() => setActiveModule('rack_bins')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeModule === 'rack_bins'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Rack & Bins</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <PermissionGuard permission="inventory:product:create">
            <button
              onClick={() => {
                setEditingMed(null);
                setShowAddModal(true);
              }}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'নতুন ওষুধ যোগ করুন' : 'Add Medicine'}</span>
            </button>
          </PermissionGuard>
          <PermissionGuard permission="inventory:product:create">
            <button
              onClick={() => {
                setBatchModalMed(null);
                setInwardModalOpen(true);
              }}
              className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'ব্যাচ যোগ করুন' : 'Inward Batch'}</span>
            </button>
          </PermissionGuard>
        </div>
      </div>

      {/* MODULE 1: BATCH STOCK & FEFO AUTO-PICKING */}
      {activeModule === 'batch_fefo' && (
        <BatchStockFefoTable
          medicines={medicines}
          batches={batches}
          reservedBatches={[]}
          quarantinedBatchNumbers={[]}
          bonusBatches={[]}
          onAddBatch={(med) => {
            setBatchModalMed(med);
            setInwardModalOpen(true);
          }}
          onTransferBatch={() => {}}
          onQuarantineBatch={() => {}}
          onReserveBatch={() => {}}
          onRelocateBatch={() => {}}
          onDeductBatch={(med, batch) => {
            setDeductModal({ med, batch });
          }}
          canEditMedicine={canEditMedicine}
          onEditMedicine={(med) => {
            setEditingMed(med);
            setShowAddModal(true);
          }}
          onDeleteMedicine={(med) => {
            setDeleteMedError(null);
            setDeleteTargetMed(med);
          }}
          externalSearch={externalSearch}
        />
      )}



      {/* MODULE 7: MEDICINE MASTER CATALOG */}
      {activeModule === 'master_catalog' && (
        <div className="space-y-4">
          {/* Header ribbon */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs dark:bg-[#111827] dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 dark:text-white">
                <Boxes className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>Medicine Master & Stock Directory</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 dark:text-slate-400">
                Manage pharmaceutical formulas, rack locations, reorder thresholds, and active batch inventories.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <PermissionGuard permission="inventory:product:create">
                <button
                  onClick={() => {
                    setEditingMed(null);
                    setShowAddModal(true);
                  }}
                  className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isBn ? 'প্রোডাক্ট মাস্টার নিবন্ধন' : 'Add Product Master'}</span>
                </button>
              </PermissionGuard>
              <PermissionGuard permission="inventory:product:create">
                <button
                  onClick={() => {
                    setBatchModalMed(null);
                    setInwardModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isBn ? 'ইনভয়েস ভিত্তিক ব্যাচ এন্ট্রি' : 'Inward Batch Entry'}</span>
                </button>
              </PermissionGuard>
            </div>
          </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3 dark:bg-[#111827] dark:border-slate-800">
        <div className="flex flex-col md:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by drug name, generic formula, brand or rack location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="flex items-center gap-1 bg-slate-50 px-2 py-1.5 border border-slate-300 rounded-lg text-xs dark:bg-slate-900 dark:border-slate-700">
              <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-transparent text-slate-800 font-medium focus:outline-none text-xs dark:text-slate-100"
              >
                <option value="All">All Categories</option>
                <option value="Antibiotics">Antibiotics</option>
                <option value="Analgesics & Antipyretics">Analgesics & Antipyretics</option>
                <option value="Cardiovascular">Cardiovascular</option>
                <option value="Antidiabetic">Antidiabetic</option>
                <option value="Respiratory">Respiratory</option>
                <option value="Gastrointestinal">Gastrointestinal</option>
              </select>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'all', label: 'All Items' },
                { id: 'low_stock', label: 'Low Stock' },
                { id: 'cold_chain', label: 'Cold Storage' },
                { id: 'rx_only', label: 'Rx Required' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setStockFilter(f.id as any)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                    stockFilter === f.id
                      ? 'bg-slate-900 text-white dark:bg-emerald-600'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Medicines Listing Table / Cards */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden dark:bg-[#111827] dark:border-slate-800">
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {filteredMedicines.map(med => {
            const stockInfo = medStockMap[med.id] || { totalStock: 0, activeBatches: [], isLowStock: false };
            const isExpanded = expandedMedIds.has(med.id);
            const isColdChain = med.rackLocation.toLowerCase().includes('fridge') || med.rackLocation.toLowerCase().includes('cold');

            return (
              <div key={med.id} className="transition-colors hover:bg-slate-50/50 dark:hover:bg-slate-800/60">
                {/* Main Row */}
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  {/* Left: Edit / Remove (Admin / Super Admin) + Info */}
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    {canEditMedicine && (
                      <div className="mt-0.5 shrink-0 flex sm:flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMed(med);
                            setShowAddModal(true);
                          }}
                          title="Edit Medicine Details (Admin / Super Admin)"
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-[11px] font-bold transition shadow-2xs cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteMedError(null);
                            setDeleteTargetMed(med);
                          }}
                          title="Remove Medicine (Admin / Super Admin)"
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition shadow-2xs cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{med.name}</h3>
                      {med.brandName && (
                        <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-800">
                          Brand: {med.brandName}
                        </span>
                      )}
                      <span className="text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/70">
                        {med.category}
                      </span>
                      {med.requiresPrescription && (
                        <span className="text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/70">
                          Rx
                        </span>
                      )}
                      {med.barcode && (
                        <span className="flex items-center gap-1 text-[10px] font-mono font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700" title="EAN-13 / GTIN Barcode">
                          <Barcode className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                          {med.barcode}
                        </span>
                      )}
                      {isColdChain && (
                        <span className="flex items-center gap-1 text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 px-1.5 py-0.5 rounded dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/70">
                          <Snowflake className="w-3 h-3 text-sky-500" />
                          2°C-8°C
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 italic dark:text-slate-400">
                      Formula: <strong className="text-slate-700 font-medium dark:text-slate-200">{med.genericName}</strong> • {med.dosageForm} ({med.strength})
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-0.5 dark:text-slate-400">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        Rack: <strong className="text-slate-700 dark:text-slate-200">{med.rackLocation}</strong>
                      </span>
                      <span>•</span>
                      <span>Mfr: {med.manufacturer}</span>
                      <span>•</span>
                      <span>Pack: {med.packSize} / {med.unitOfMeasure}</span>
                      <span>•</span>
                      <span>Tax: {med.taxRate}%</span>
                    </div>
                  </div>
                  </div>

                  {/* Right: Stock Status & Controls */}
                  <div className="flex items-center gap-4 shrink-0 justify-between md:justify-end">
                    <div className="text-right">
                      <div className="flex items-center gap-1.5 justify-end">
                        {stockInfo.isLowStock && (
                          <AlertTriangle className="w-4 h-4 text-amber-500 animate-pulse" />
                        )}
                        <span className={`text-base font-extrabold ${
                          stockInfo.isLowStock ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'
                        }`}>
                          {stockInfo.totalStock} {med.unitOfMeasure}s
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Min threshold: {med.reorderLevel} | {stockInfo.activeBatches.length} batch(es)
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const topBatch = stockInfo.activeBatches[0];
                          printBarcodeStickersWindow({
                            name: med.name,
                            genericName: med.genericName,
                            strength: med.strength,
                            barcode: med.barcode || med.sku || med.id.slice(0, 12).toUpperCase(),
                            batchNumber: topBatch?.batchNumber || 'MASTER',
                            expiryDate: topBatch?.expiryDate || 'N/A',
                            mrp: Number(topBatch?.mrp || topBatch?.sellingPrice || med.mrp || med.sellingPrice || 0),
                          });
                        }}
                        title="Print Shelf / Strip Barcode Labels"
                        className="bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 text-slate-700 border border-slate-300 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 flex items-center gap-1"
                      >
                        <Barcode className="w-3.5 h-3.5" />
                        <span>Labels</span>
                      </button>

                      <button
                        onClick={() => {
                          setBatchModalMed(med);
                          setInwardModalOpen(true);
                        }}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700"
                      >
                        + Batch
                      </button>

                      <button
                        onClick={() => toggleExpand(med.id)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer dark:hover:bg-slate-700 dark:text-slate-400"
                        title="Expand Batches"
                      >
                        {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Collapsible Batches Drawer */}
                {isExpanded && (
                  <div className="bg-slate-50/80 px-4 py-3 border-t border-slate-200 dark:bg-slate-900/70 dark:border-slate-800">
                    <div className="flex items-center justify-between pb-2">
                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide flex items-center gap-1.5 dark:text-slate-200">
                        <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        <span>Batches for {med.name} (FEFO Ordered)</span>
                      </h4>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Earliest expiring batches are automatically prioritized in POS
                      </span>
                    </div>

                    {stockInfo.activeBatches.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-2">No active batches recorded for this medicine.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500 font-semibold text-[11px] dark:border-slate-800 dark:text-slate-400">
                              <th className="py-1.5">Batch #</th>
                              <th className="py-1.5">Expiry Date</th>
                              <th className="py-1.5">Days Left</th>
                              <th className="py-1.5">Cost Price</th>
                              <th className="py-1.5">MRP</th>
                              <th className="py-1.5">Sell Price</th>
                              <th className="py-1.5 text-right">Available Stock</th>
                              <th className="py-1.5 text-center">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60">
                            {stockInfo.activeBatches.map(b => {
                              const todayStr = new Date().toISOString().split('T')[0];
                              const isExpired = b.expiryDate <= todayStr || b.status === 'expired';
                              const daysLeft = Math.ceil((new Date(b.expiryDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));

                              return (
                                <tr key={b.id} className={isExpired ? 'bg-red-50/70 text-red-900 dark:bg-red-950/40 dark:text-red-300' : ''}>
                                  <td className="py-2 font-mono font-bold text-slate-800 dark:text-slate-100">{b.batchNumber}</td>
                                  <td className="py-2">{b.expiryDate}</td>
                                  <td className="py-2">
                                    {isExpired ? (
                                      <span className="font-bold text-red-600 dark:text-red-400">Expired ({Math.abs(daysLeft)}d ago)</span>
                                    ) : (
                                      <span className={daysLeft <= 90 ? 'text-amber-600 font-semibold dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-300'}>
                                        {daysLeft} days
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 text-slate-600 font-medium dark:text-slate-300">
                                    <MaskedCost value={b.purchasePrice} />
                                  </td>
                                  <td className="py-2 text-slate-600 dark:text-slate-300">৳{Number(b.mrp ?? b.sellingPrice ?? 0).toFixed(2)}</td>
                                  <td className="py-2 font-bold text-slate-900 dark:text-white">৳{Number(b.sellingPrice ?? 0).toFixed(2)}</td>
                                  <td className="py-2 text-right font-extrabold">{b.currentStock}</td>
                                  <td className="py-2 text-center">
                                    <div className="flex items-center justify-center gap-2">
                                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                        isExpired
                                          ? 'bg-red-600 text-white'
                                          : daysLeft <= 90
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}>
                                        {isExpired ? 'EXPIRED' : daysLeft <= 90 ? 'NEAR EXPIRY' : 'HEALTHY'}
                                      </span>
                                      {b.currentStock > 0 && (
                                        <button
                                          onClick={() => setDeductModal({ batch: b, med })}
                                          className="text-[10px] bg-red-100 hover:bg-red-200 text-red-700 px-2 py-0.5 rounded font-bold cursor-pointer transition-colors dark:bg-red-950/60 dark:text-red-300"
                                          title="Deduct or write-off stock"
                                        >
                                          Deduct
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
    )}

      {/* MODULE 3: EOQ & ANALYTICS */}
      {activeModule === 'eoq_analytics' && (
        <InventoryAnalyticsEoqView
          medicines={medicines}
          batches={batches}
        />
      )}

      {/* MODULE 4: STOCK SEGREGATION & QUARANTINE */}
      {activeModule === 'segregation' && (
        <StockSegregationHub
          quarantineRecords={quarantineRecords}
          damagedRecords={damagedRecords}
          bonusRecords={bonusRecords}
          reservedRecords={reservedRecords}
          negativeStockConfig={negativeStockConfig}
          negativeOverrides={negativeOverrides}
          medicines={medicines}
          batches={batches}
          onQuarantineBatch={handleQuarantineBatch}
          onReleaseQuarantine={handleReleaseQuarantine}
          onLogDamagedStock={handleLogDamagedStock}
          onAddReservedStock={handleAddReservedStock}
          onReleaseReservedStock={handleReleaseReservedStock}
          onToggleNegativeStockPrevention={handleToggleNegativeStockPrevention}
        />
      )}

      {/* MODULE 5: MULTI-BRANCH STOCK TRANSFERS */}
      {activeModule === 'transfers' && (
        <StockTransferHub
          transfers={transfers}
          medicines={medicines}
          batches={batches}
          onCreateTransfer={handleCreateTransfer}
          onDispatchTransfer={handleDispatchTransfer}
          onReceiveTransfer={handleReceiveTransfer}
        />
      )}

      {/* MODULE 6: RACK & BIN LOCATION MANAGER */}
      {activeModule === 'rack_bins' && (
        <RackBinManager
          locations={rackLocations}
          medicines={medicines}
          batches={batches}
          onAddLocation={handleAddLocation}
          onRelocateMedicine={handleRelocateMedicine}
        />
      )}


      {/* --- ADD / EDIT MEDICINE MODAL --- */}
      <AddMedicineModal
        isOpen={showAddModal}
        onClose={() => {
          setShowAddModal(false);
          setEditingMed(null);
        }}
        suppliers={suppliers}
        editingMedicine={editingMed}
        onSaved={async (saved) => {
          const wasEditing = Boolean(editingMed);
          setEditingMed(null);
          await PharmacyService.syncDatabase();
          await refreshData();
          if (!wasEditing) {
            const hasBatchForCreated = PharmacyService.getBatches().some(
              (b) => b.medicineId === saved.id && Number(b.currentStock || 0) > 0
            );
            if (!hasBatchForCreated && activeModule !== 'master_catalog') {
              setActiveModule('master_catalog');
            }
          }
        }}
      />

      {/* --- INVOICE-WISE INWARD BATCH ENTRY MODAL --- */}
      <InvoiceInwardBatchModal
        isOpen={inwardModalOpen}
        onClose={() => {
          setInwardModalOpen(false);
          setBatchModalMed(null);
        }}
        medicines={medicines}
        batches={batches}
        suppliers={suppliers}
        initialMedicine={batchModalMed}
        onSaved={refreshData}
      />

      {/* --- REMOVE MEDICINE CONFIRMATION MODAL (Admin / Super Admin) --- */}
      {deleteTargetMed && (() => {
        const targetStock = medStockMap[deleteTargetMed.id] || { totalStock: 0, activeBatches: [] };
        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-rose-200 dark:border-rose-900">
              <div className="bg-rose-900 dark:bg-rose-950 text-white px-5 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-300" />
                  <div>
                    <h3 className="text-sm font-bold text-white">Remove Medicine</h3>
                    <p className="text-[11px] text-rose-200">Admin / Super Admin Duplicate & Catalog Cleanup</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDeletingMed}
                  onClick={() => setDeleteTargetMed(null)}
                  className="text-rose-200 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-600 dark:text-slate-300">
                  Are you sure you want to remove this medicine from the catalog and active inventory?
                </p>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{deleteTargetMed.name}</div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Generic: <strong className="text-slate-700 dark:text-slate-200">{deleteTargetMed.genericName}</strong>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Company: <strong className="text-slate-700 dark:text-slate-200">{deleteTargetMed.manufacturer}</strong> • Batches: <strong>{targetStock.activeBatches.length}</strong> • Stock: <strong>{targetStock.totalStock} {deleteTargetMed.unitOfMeasure}s</strong>
                  </div>
                </div>

                {targetStock.totalStock > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-start gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Warning: This entry still has {targetStock.totalStock} {deleteTargetMed.unitOfMeasure}(s) in active stock. Removing it will deplete its linked batches and hide it from POS.
                    </span>
                  </div>
                )}

                {deleteMedError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 font-semibold">
                    {deleteMedError}
                  </div>
                )}

                <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isDeletingMed}
                    onClick={() => setDeleteTargetMed(null)}
                    className="px-4 py-2 border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingMed}
                    onClick={handleConfirmDeleteMedicine}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeletingMed ? 'Removing...' : 'Remove Medicine'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* --- DEDUCT BATCH MODAL --- */}
      {deductModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden border border-red-200 dark:border-red-900 placeholder:text-slate-400 dark:placeholder:text-slate-500">
            <div className="bg-red-900 text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Deduct / Write-off Stock</h3>
                <p className="text-xs text-red-200">{deductModal.med.name} (Batch {deductModal.batch.batchNumber})</p>
              </div>
              <button onClick={() => setDeductModal(null)} className="text-red-300 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDeductSubmit} className="p-5 space-y-4 text-sm text-slate-900 dark:text-slate-100">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">Quantity to Deduct (Max: {deductModal.batch.currentStock})</label>
                <input
                  type="number"
                  min="1"
                  max={deductModal.batch.currentStock}
                  value={deductForm.quantity}
                  onChange={(e) => setDeductForm({ ...deductForm, quantity: parseInt(e.target.value) || 1 })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg font-bold placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">Reason for Deduction</label>
                <select
                  value={deductForm.reason}
                  onChange={(e) => setDeductForm({ ...deductForm, reason: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500"
                >
                  <option value="Damaged / Broken">Damaged / Broken</option>
                  <option value="Expired Stock Write-off">Expired Stock Write-off</option>
                  <option value="Wrong Entry">Wrong Entry / Discrepancy</option>
                  <option value="Promotional Sample">Promotional Sample</option>
                  <option value="Stolen / Lost">Stolen / Lost</option>
                </select>
              </div>

              <div className={`p-3 rounded-lg border text-xs ${deductForm.reason === 'Wrong Entry' ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-800 text-blue-800 dark:text-blue-200' : 'bg-red-50 dark:bg-red-950/50 border-red-100 dark:border-red-800 text-red-800 dark:text-red-200'}`}>
                <span className="font-bold">Financial Impact:</span> {deductForm.reason === 'Wrong Entry' 
                  ? `This will log a non-expense Inventory Correction of ৳${((deductForm.quantity || 0) * (deductModal.batch.purchasePrice || 0)).toFixed(2)}. It will not hit the profit & loss statement.`
                  : `Deducting this stock will automatically log an accounting expense (loss) of ৳${((deductForm.quantity || 0) * (deductModal.batch.purchasePrice || 0)).toFixed(2)} to keep your profit reports accurate.`
                }
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeductModal(null)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold shadow-xs cursor-pointer"
                >
                  Confirm Deduction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
