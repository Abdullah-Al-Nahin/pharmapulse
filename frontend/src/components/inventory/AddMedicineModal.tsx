import React, { useState, useEffect, useRef } from 'react';
import { X, Barcode, Sparkles, AlertTriangle, Camera, ChevronDown, Check } from 'lucide-react';
import { Medicine, MedicineCategory, Supplier } from '../../types/pharmacy';
import { PharmacyService } from '../../services/pharmacyService';
import { sanitizeSupplierList } from '../../lib/api';
import { CameraBarcodeScanner } from '../common/CameraBarcodeScanner';

interface AddMedicineModalProps {
  isOpen: boolean;
  onClose: () => void;
  suppliers?: Supplier[];
  editingMedicine?: Medicine | null;
  onSaved?: (created: Medicine) => Promise<void> | void;
}

const CATEGORY_OPTIONS = [
  'Antibiotics',
  'Analgesics & Antipyretics',
  'Cardiovascular',
  'Antidiabetic',
  'Respiratory',
  'Gastrointestinal',
  'Dermatology',
  'Neurology & Psych',
  'Vitamins & Supplements',
  'Ophthalmic & ENT',
];

const UNIT_OPTIONS = ['Strip', 'Box', 'Piece', 'Bottle', 'Vial', 'Tube'];

function normalizeFormDosage(raw?: string): string {
  const key = String(raw || '').trim().toLowerCase();
  const map: Record<string, string> = {
    tablet: 'TABLET',
    capsule: 'CAPSULE',
    syrup: 'SYRUP',
    suspension: 'SUSPENSION',
    injection: 'INJECTION',
    ointment_cream: 'OINTMENT_CREAM',
    'ointment / cream': 'OINTMENT_CREAM',
    ointment: 'OINTMENT_CREAM',
    cream: 'OINTMENT_CREAM',
    eye_ear_drops: 'EYE_EAR_DROPS',
    'eye / ear drops': 'EYE_EAR_DROPS',
    ophthalmic_drop: 'EYE_EAR_DROPS',
    'ophthalmic drop': 'EYE_EAR_DROPS',
    ophthalmic_ointment: 'OINTMENT_CREAM',
    ophthalmic_gel: 'OINTMENT_CREAM',
    inhaler_respule: 'INHALER_RESPULE',
    'inhaler / respule': 'INHALER_RESPULE',
    inhaler: 'INHALER_RESPULE',
    iv_infusion: 'IV_INFUSION',
    'iv infusion': 'IV_INFUSION',
  };
  if (map[key]) return map[key];
  const upper = key.toUpperCase();
  if (
    ['TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'OINTMENT_CREAM', 'EYE_EAR_DROPS', 'INHALER_RESPULE', 'IV_INFUSION'].includes(upper)
  ) {
    return upper;
  }
  return 'TABLET';
}

const createInitialMedicineState = () => ({
  name: '',
  genericName: '',
  brandName: '',
  category: 'Antibiotics' as MedicineCategory,
  dosageForm: 'TABLET',
  strength: '500mg',
  manufacturer: '',
  rackLocation: 'Rack A-01',
  unitOfMeasure: 'Strip' as Medicine['unitOfMeasure'],
  packSize: 10,
  reorderLevel: 20,
  taxRate: 5,
  purchasePrice: 0,
  mrp: 0,
  sellingPrice: 0,
  barcode: '',
  requiresPrescription: true,
});

export const AddMedicineModal: React.FC<AddMedicineModalProps> = ({
  isOpen,
  onClose,
  suppliers,
  editingMedicine,
  onSaved,
}) => {
  const [form, setForm] = useState(createInitialMedicineState);
  const [addOpeningBatch, setAddOpeningBatch] = useState(true);
  const [openingBatchNo, setOpeningBatchNo] = useState(() => `BAT-${Math.floor(1000 + Math.random() * 9000)}`);
  const [openingQty, setOpeningQty] = useState<number>(100);
  const [openingExpiry, setOpeningExpiry] = useState<string>(() => {
    const dt = new Date();
    dt.setFullYear(dt.getFullYear() + 2);
    return dt.toISOString().split('T')[0];
  });
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBarcodeCamera, setShowBarcodeCamera] = useState(false);
  const [showCompanyMenu, setShowCompanyMenu] = useState(false);
  const [companyTyped, setCompanyTyped] = useState(false);
  const companyBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showCompanyMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (companyBoxRef.current && !companyBoxRef.current.contains(e.target as Node)) {
        setShowCompanyMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showCompanyMenu]);

  const rawSuppliers = sanitizeSupplierList(
    suppliers && suppliers.length > 0 ? suppliers : PharmacyService.getSuppliers()
  );
  const seenCompanyKeys = new Set<string>();
  const supplierOptions = rawSuppliers.filter((sup) => {
    const key = String(sup.companyName || sup.name || '').trim().toLowerCase();
    if (!key || seenCompanyKeys.has(key)) return false;
    seenCompanyKeys.add(key);
    return true;
  });

  const filteredCompanyOptions =
    !companyTyped || !form.manufacturer.trim()
      ? supplierOptions
      : supplierOptions.filter((sup) => {
          const q = form.manufacturer.trim().toLowerCase();
          return (
            String(sup.companyName || '').toLowerCase().includes(q) ||
            String(sup.name || '').toLowerCase().includes(q)
          );
        });

  const isEditMode = Boolean(editingMedicine);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      setShowBarcodeCamera(false);
      setShowCompanyMenu(false);
      setCompanyTyped(false);
      return;
    }

    const currentEditId = editingMedicine?.id ?? null;
    const justOpened = !wasOpenRef.current;
    const editTargetChanged = currentEditId !== lastEditIdRef.current;

    if (!justOpened && !editTargetChanged) {
      return;
    }

    wasOpenRef.current = true;
    lastEditIdRef.current = currentEditId;

    setErrorMsg(null);
    setShowCompanyMenu(false);
    setCompanyTyped(false);
    if (editingMedicine) {
      setForm({
        name: editingMedicine.name || '',
        genericName: editingMedicine.genericName || '',
        brandName: editingMedicine.brandName || '',
        category: (editingMedicine.category || 'Antibiotics') as MedicineCategory,
        dosageForm: normalizeFormDosage(editingMedicine.dosageForm),
        strength: editingMedicine.strength || '500mg',
        manufacturer: editingMedicine.manufacturer || '',
        rackLocation: editingMedicine.rackLocation || 'Rack A-01',
        unitOfMeasure: (editingMedicine.unitOfMeasure || 'Strip') as Medicine['unitOfMeasure'],
        packSize: Number(editingMedicine.packSize) || 10,
        reorderLevel: Number(editingMedicine.reorderLevel) || 20,
        taxRate: Number(editingMedicine.taxRate ?? 5),
        purchasePrice: Number(editingMedicine.purchasePrice) || 0,
        mrp: Number(editingMedicine.mrp) || 0,
        sellingPrice: Number(editingMedicine.sellingPrice) || 0,
        barcode: editingMedicine.barcode || '',
        requiresPrescription: Boolean(editingMedicine.requiresPrescription),
      });
      setAddOpeningBatch(false);
    } else {
      setForm(createInitialMedicineState());
      setAddOpeningBatch(true);
      setOpeningBatchNo(`BAT-${Math.floor(1000 + Math.random() * 9000)}`);
      setOpeningQty(100);
      const dt = new Date();
      dt.setFullYear(dt.getFullYear() + 2);
      setOpeningExpiry(dt.toISOString().split('T')[0]);
    }
  }, [isOpen, editingMedicine]);

  if (!isOpen) return null;

  const handleGenerateBarcode = () => {
    const randomDigits = Math.floor(1000000000 + Math.random() * 9000000000).toString();
    setForm((prev) => ({ ...prev, barcode: `890${randomDigits.slice(0, 10)}` }));
  };

  const handleSave = async () => {
    setErrorMsg(null);

    if (!form.name.trim() || !form.genericName.trim()) {
      setErrorMsg('Please fill out Commercial / Product Name and Generic / Chemical Name.');
      return;
    }

    if (!editingMedicine && addOpeningBatch) {
      if (!openingBatchNo.trim() || !openingExpiry || openingQty <= 0) {
        setErrorMsg('Please enter a valid Batch #, Opening Quantity (> 0), and future Expiry Date.');
        return;
      }
      const expDate = new Date(openingExpiry);
      const todayMidnight = new Date();
      todayMidnight.setHours(0, 0, 0, 0);
      if (isNaN(expDate.getTime()) || expDate <= todayMidnight) {
        setErrorMsg('Regulatory Block: Opening batch expiry date must be in the future.');
        return;
      }
    }

    setIsSaving(true);
    try {
      let savedMedicine: Medicine;
      if (editingMedicine) {
        savedMedicine = await PharmacyService.updateMedicineMaster(editingMedicine.id, {
          name: form.name.trim(),
          genericName: form.genericName.trim(),
          brandName: form.brandName.trim() || undefined,
          category: form.category,
          dosageForm: form.dosageForm as any,
          strength: form.strength.trim() || '500mg',
          manufacturer: form.manufacturer.trim() || 'General Manufacturer',
          rackLocation: form.rackLocation.trim() || 'Rack A-01',
          unitOfMeasure: form.unitOfMeasure,
          packSize: Math.max(1, Number(form.packSize) || 10),
          reorderLevel: Math.max(1, Number(form.reorderLevel) || 20),
          taxRate: Math.max(0, Number(form.taxRate) || 0),
          purchasePrice: Number(form.purchasePrice) || 0,
          mrp: Number(form.mrp) || 0,
          sellingPrice: Number(form.sellingPrice) || Number(form.mrp) || 0,
          barcode: form.barcode.trim(),
          requiresPrescription: form.requiresPrescription,
        });
      } else {
        savedMedicine = await PharmacyService.registerMasterMedicine({
          name: form.name.trim(),
          genericName: form.genericName.trim(),
          brandName: form.brandName.trim() || undefined,
          category: form.category,
          dosageForm: form.dosageForm as any,
          strength: form.strength.trim() || '500mg',
          manufacturer: form.manufacturer.trim() || 'General Manufacturer',
          rackLocation: form.rackLocation.trim() || 'Rack A-01',
          unitOfMeasure: form.unitOfMeasure,
          packSize: Math.max(1, Number(form.packSize) || 10),
          reorderLevel: Math.max(1, Number(form.reorderLevel) || 20),
          taxRate: Math.max(0, Number(form.taxRate) || 0),
          purchasePrice: Number(form.purchasePrice) || 0,
          mrp: Number(form.mrp) || 0,
          sellingPrice: Number(form.sellingPrice) || Number(form.mrp) || 0,
          barcode: form.barcode.trim() || undefined,
          requiresPrescription: form.requiresPrescription,
        });

        if (addOpeningBatch && savedMedicine?.id) {
          const todayIso = new Date().toISOString();
          const todayDate = todayIso.split('T')[0];
          const qtyVal = Math.max(1, Number(openingQty) || 1);
          const costVal = Number(form.purchasePrice) || 0;
          const mrpVal = Number(form.mrp) || 0;
          const sellVal = Number(form.sellingPrice) || mrpVal || costVal;
          await PharmacyService.submitInwardBatch(
            {
              productId: savedMedicine.id,
              batchNumber: openingBatchNo.trim().toUpperCase(),
              manufacturingDate: todayIso,
              expiryDate: new Date(openingExpiry).toISOString(),
              purchasePrice: costVal,
              mrp: mrpVal,
              unitSellingPrice: sellVal,
              initialQuantity: qtyVal,
              currentStock: qtyVal,
              status: 'ACTIVE',
              rackLocation: savedMedicine.rackLocation || 'Rack A-01',
            },
            {
              id: `bat-${Date.now()}`,
              medicineId: savedMedicine.id,
              medicineName: savedMedicine.name,
              batchNumber: openingBatchNo.trim().toUpperCase(),
              manufacturingDate: todayDate,
              expiryDate: openingExpiry,
              purchasePrice: costVal,
              mrp: mrpVal,
              sellingPrice: sellVal,
              initialQuantity: qtyVal,
              currentStock: qtyVal,
              status: 'active',
              rackLocation: savedMedicine.rackLocation || 'Rack A-01',
            }
          );
        }
      }

      setForm(createInitialMedicineState());
      setAddOpeningBatch(true);
      if (onSaved) {
        await onSaved(savedMedicine);
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error || err?.message || 'Failed to save medicine. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const inputBaseCls =
    'w-full mt-1 px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-700 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500';

  return (
    <div
      data-no-translate="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-medicine-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col max-h-modal-dvh">
        {/* Dark Navy Header */}
        <div className="bg-[#0f172a] dark:bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h3 id="add-medicine-modal-title" className="text-sm font-bold text-white">
              {isEditMode ? 'Edit Pharmaceutical Product' : 'Add New Pharmaceutical Product'}
            </h3>
            <p className="text-xs text-slate-400">
              {isEditMode
                ? 'Update all master medicine specifications & pricing'
                : 'Register master medicine specifications'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
              e.preventDefault();
            }
          }}
          className="p-5 space-y-4 overflow-y-auto text-xs text-slate-900 dark:text-slate-100"
        >
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-start gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Commercial / Product Name */}
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Commercial / Product Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Amoxicillin + Clavulanate 625mg"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputBaseCls}
              />
            </div>

            {/* Generic / Chemical Name */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Generic / Chemical Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Amoxicillin & Potassium Clavulanate"
                value={form.genericName}
                onChange={(e) => setForm({ ...form, genericName: e.target.value })}
                className={inputBaseCls}
              />
            </div>

            {/* Brand Name (Optional) */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Brand Name (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g., Augmentin Duo"
                value={form.brandName}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                className={inputBaseCls}
              />
            </div>

            {/* Therapeutic Category */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Therapeutic Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as MedicineCategory })}
                className={inputBaseCls}
              >
                {!CATEGORY_OPTIONS.includes(form.category) && form.category && (
                  <option value={form.category}>{form.category}</option>
                )}
                <option value="Antibiotics">Antibiotics</option>
                <option value="Analgesics & Antipyretics">Analgesics &amp; Antipyretics</option>
                <option value="Cardiovascular">Cardiovascular</option>
                <option value="Antidiabetic">Antidiabetic</option>
                <option value="Respiratory">Respiratory</option>
                <option value="Gastrointestinal">Gastrointestinal</option>
                <option value="Dermatology">Dermatology</option>
                <option value="Neurology & Psych">Neurology &amp; Psych</option>
                <option value="Vitamins & Supplements">Vitamins &amp; Supplements</option>
                <option value="Ophthalmic & ENT">Ophthalmic &amp; ENT</option>
              </select>
            </div>

            {/* Dosage Form */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">Dosage Form</label>
              <select
                value={form.dosageForm}
                onChange={(e) => setForm({ ...form, dosageForm: e.target.value })}
                className={inputBaseCls}
              >
                <option value="TABLET">Tablet</option>
                <option value="CAPSULE">Capsule</option>
                <option value="SYRUP">Syrup</option>
                <option value="SUSPENSION">Suspension</option>
                <option value="INJECTION">Injection</option>
                <option value="OINTMENT_CREAM">Ointment / Cream</option>
                <option value="EYE_EAR_DROPS">Eye / Ear Drops</option>
                <option value="INHALER_RESPULE">Inhaler / Respule</option>
                <option value="IV_INFUSION">IV Infusion</option>
              </select>
            </div>

            {/* Strength Specification */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Strength Specification
              </label>
              <input
                type="text"
                placeholder="500mg"
                value={form.strength}
                onChange={(e) => setForm({ ...form, strength: e.target.value })}
                className={inputBaseCls}
              />
            </div>

            {/* Manufacturer / Company */}
            <div ref={companyBoxRef} className="relative">
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-slate-800 dark:text-slate-200">
                  Manufacturer / Company
                </label>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  Select or type new
                </span>
              </div>
              <div className="relative mt-1">
                <input
                  type="text"
                  placeholder="e.g. Square Pharmaceuticals PLC, Beximco, Incepta"
                  value={form.manufacturer}
                  onFocus={() => {
                    setCompanyTyped(false);
                    setShowCompanyMenu(true);
                  }}
                  onChange={(e) => {
                    setForm({ ...form, manufacturer: e.target.value });
                    setCompanyTyped(true);
                    setShowCompanyMenu(true);
                  }}
                  className="w-full pl-3 pr-8 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-700 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  aria-label="Toggle registered companies"
                  onClick={() => {
                    setCompanyTyped(false);
                    setShowCompanyMenu((prev) => !prev);
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showCompanyMenu ? 'rotate-180' : ''}`}
                  />
                </button>

                {showCompanyMenu && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1">
                    {filteredCompanyOptions.map((sup) => {
                      const companyLabel = (sup.companyName || sup.name || '').trim();
                      const agentLabel = (sup.name || '').trim();
                      const showAgent =
                        Boolean(sup.companyName?.trim()) &&
                        Boolean(agentLabel) &&
                        companyLabel.toLowerCase() !== agentLabel.toLowerCase();
                      const isSelected =
                        form.manufacturer.trim().toLowerCase() === companyLabel.toLowerCase();

                      return (
                        <button
                          key={sup.id}
                          type="button"
                          onClick={() => {
                            setForm((prev) => ({ ...prev, manufacturer: companyLabel }));
                            setCompanyTyped(false);
                            setShowCompanyMenu(false);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{companyLabel}</div>
                            {showAgent && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                Agent: {agentLabel}
                              </div>
                            )}
                          </div>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}

                    {companyTyped && filteredCompanyOptions.length === 0 && form.manufacturer.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompanyTyped(false);
                          setShowCompanyMenu(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold cursor-pointer"
                      >
                        Use custom company: "{form.manufacturer.trim()}"
                      </button>
                    )}

                    {!companyTyped && filteredCompanyOptions.length === 0 && (
                      <div className="px-3 py-2 text-xs text-slate-400 italic">
                        No registered companies found. Type a new company name above.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Rack / Storage Location */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Rack / Storage Location
              </label>
              <input
                type="text"
                placeholder="Rack A-01"
                value={form.rackLocation}
                onChange={(e) => setForm({ ...form, rackLocation: e.target.value })}
                className={inputBaseCls}
              />
            </div>

            {/* Unit Type */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Unit Type (বক্স / পিস / স্ট্রিপ)
              </label>
              <select
                value={form.unitOfMeasure}
                onChange={(e) =>
                  setForm({ ...form, unitOfMeasure: e.target.value as Medicine['unitOfMeasure'] })
                }
                className={inputBaseCls}
              >
                {!UNIT_OPTIONS.includes(form.unitOfMeasure) && form.unitOfMeasure && (
                  <option value={form.unitOfMeasure}>{form.unitOfMeasure}</option>
                )}
                <option value="Strip">Strip (পাতা / স্ট্রিপ)</option>
                <option value="Box">Box (বক্স)</option>
                <option value="Piece">Piece (পিস)</option>
                <option value="Bottle">Bottle (বোতল)</option>
                <option value="Vial">Vial (ভায়াল)</option>
                <option value="Tube">Tube (টিউব)</option>
              </select>
            </div>

            {/* Pack Size & VAT % */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-slate-800 dark:text-slate-200">
                  Pack Size
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="10"
                  value={form.packSize}
                  onChange={(e) =>
                    setForm({ ...form, packSize: Math.max(1, parseInt(e.target.value, 10) || 1) })
                  }
                  className={inputBaseCls}
                />
              </div>
              <div>
                <label className="font-bold text-slate-800 dark:text-slate-200">
                  VAT / Tax (%)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="5"
                  value={form.taxRate}
                  onChange={(e) =>
                    setForm({ ...form, taxRate: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className={inputBaseCls}
                />
              </div>
            </div>

            {/* Reorder Alert Level */}
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200">
                Reorder Alert Level
              </label>
              <input
                type="number"
                min="1"
                placeholder="20"
                value={form.reorderLevel}
                onChange={(e) =>
                  setForm({ ...form, reorderLevel: parseInt(e.target.value, 10) || 1 })
                }
                className={inputBaseCls}
              />
            </div>

            {/* Default Master Pricing Section */}
            <div className="sm:col-span-2 bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-100 leading-snug">
                  Default Master Pricing (প্রাথমিক মাস্টার মূল্য নির্ধারণ — পরবর্তী সকল ব্যাচে
                  অটো-ফেচ হবে)
                </span>
                <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold whitespace-nowrap shrink-0">
                  Set Once • Auto-Populated in Batches
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-200">
                    Default Cost Price (৳)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.purchasePrice}
                    onChange={(e) =>
                      setForm({ ...form, purchasePrice: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full mt-1 px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-200">
                    Default MRP (৳)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: parseFloat(e.target.value) || 0 })}
                    className="w-full mt-1 px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 dark:text-emerald-300">
                    Default Selling Price (৳)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.sellingPrice}
                    onChange={(e) =>
                      setForm({ ...form, sellingPrice: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full mt-1 px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-emerald-200 border-2 border-emerald-500 dark:border-emerald-600 rounded-lg text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Product Barcode / GTIN / EAN-13 */}
            <div className="sm:col-span-2 bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-700/80 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 text-xs">
                  <Barcode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Product Barcode / GTIN / EAN-13 (বারকোড নম্বর)</span>
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowBarcodeCamera((prev) => !prev)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors flex items-center gap-1 cursor-pointer shadow-2xs border ${
                      showBarcodeCamera
                        ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                        : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{showBarcodeCamera ? 'Close Camera' : 'Scan via Camera'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateBarcode}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 hover:bg-emerald-100 dark:hover:bg-emerald-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto Generate Barcode</span>
                  </button>
                </div>
              </div>
              {showBarcodeCamera && (
                <CameraBarcodeScanner
                  isOpen={isOpen && showBarcodeCamera}
                  compact
                  onClose={() => setShowBarcodeCamera(false)}
                  onDetected={(code) => {
                    setForm((prev) => ({ ...prev, barcode: code }));
                    setShowBarcodeCamera(false);
                  }}
                />
              )}
              <input
                type="text"
                placeholder="Scan with barcode gun or type EAN-13 / GTIN code..."
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-700 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                <span>
                  💡 ইউএসবি বারকোড স্ক্যানার দিয়ে ড্রাগ বক্সের বারকোড সরাসরি স্ক্যান করতে পারেন
                  অথবা অটো-জেনারেট বাটনে ক্লিক করুন।
                </span>
                {form.barcode && (
                  <span className="font-mono text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700 shrink-0">
                    GTIN: {form.barcode}
                  </span>
                )}
              </div>
            </div>

            {/* Initial Opening Stock Batch Section (only shown when registering new product) */}
            {!isEditMode && (
              <div className="sm:col-span-2 bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 space-y-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={addOpeningBatch}
                      onChange={(e) => setAddOpeningBatch(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500 accent-emerald-600"
                    />
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      Include Initial Stock Batch Now (প্রাথমিক স্টক ব্যাচ যোগ করুন — ইনভেন্টরি ও POS-এ সাথে সাথে যুক্ত হবে)
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                    Recommended • Active FEFO Stock
                  </span>
                </label>

                {addOpeningBatch && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-slate-200 dark:border-slate-700">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Batch Number *
                      </label>
                      <input
                        type="text"
                        value={openingBatchNo}
                        onChange={(e) => setOpeningBatchNo(e.target.value)}
                        className={inputBaseCls}
                        placeholder="BAT-1001"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Opening Quantity ({form.unitOfMeasure}) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={openingQty}
                        onChange={(e) => setOpeningQty(Math.max(1, parseInt(e.target.value, 10) || 0))}
                        className={inputBaseCls}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Expiry Date *
                      </label>
                      <input
                        type="date"
                        value={openingExpiry}
                        onChange={(e) => setOpeningExpiry(e.target.value)}
                        className={inputBaseCls}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Requires Prescription */}
            <div className="sm:col-span-2 flex items-center gap-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.requiresPrescription}
                  onChange={(e) => setForm({ ...form, requiresPrescription: e.target.checked })}
                  className="rounded text-emerald-600 focus:ring-emerald-500 accent-emerald-600"
                />
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Requires Prescription (Schedule H / Rx)
                </span>
              </label>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-semibold cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-bold shadow-xs cursor-pointer transition"
            >
              {isSaving ? 'Saving...' : isEditMode ? 'Update Medicine' : 'Save Medicine'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
