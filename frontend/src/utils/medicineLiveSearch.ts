import { Batch, Medicine, MedicineCategory, DosageForm } from '../types/pharmacy';
import { PharmacyService } from '../services/pharmacyService';

export interface LiveMedicineSearchResult {
  medicine: Medicine;
  fefoBatch: Batch | null;
  totalStock: number;
  unexpiredStock: number;
  allStockExpired: boolean;
  sellingPrice: number;
  isLowStock: boolean;
  isColdChain: boolean;
  score: number;
  matchReason: string;
}

export function pickBackendSearchTerm(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) return '';
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  // For multi-word prefix queries like "napa 500", fetch candidates matching the leading term so frontend prefix scoring on "name strength" sees them
  return tokens[0] || trimmed;
}

export function mergeApiMedicinesWithCache(
  apiProducts: any[],
  cachedMedicines: Medicine[],
  cachedBatches: Batch[]
): { medicines: Medicine[]; batches: Batch[] } {
  const batchByKey = new Map<string, Batch>();
  const batchList: Batch[] = [];

  const pushBatch = (b: Batch) => {
    const key = b.id || `${b.medicineId}__${String(b.batchNumber || '').toLowerCase()}`;
    if (!batchByKey.has(key)) {
      batchByKey.set(key, b);
      batchList.push(b);
    }
  };

  // Seed with API-embedded batches first so fresh server stock wins
  if (Array.isArray(apiProducts)) {
    for (const p of apiProducts) {
      if (!p || p.isActive === false || !Array.isArray(p.batches)) continue;
      for (const b of p.batches) {
        const medId = b.productId || b.medicineId || p.id;
        const batchMeta = PharmacyService.getBatchMetaOverride(b.id, medId, b.batchNumber);
        pushBatch({
          id: b.id,
          medicineId: medId,
          medicineName: p.name || b.medicineName || 'Unknown',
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
          initialQuantity: Number(b.initialQuantity || b.currentStock || 0),
          currentStock: Number(b.currentStock || 0),
          status: String(b.status || 'active').toLowerCase() as Batch['status'],
          supplierId: b.supplierId,
          supplierName: b.supplier?.name || b.supplier?.companyName || batchMeta?.supplierName || '',
          rackLocation: b.rackLocation,
        });
      }
    }
  }

  for (const cb of cachedBatches || []) {
    pushBatch(cb);
  }

  const medById = new Map<string, Medicine>();
  const medNameSeen = new Set<string>();

  if (Array.isArray(apiProducts)) {
    for (const p of apiProducts) {
      if (!p || p.isActive === false) continue;
      const priceOverride = PharmacyService.getMasterPriceOverride(p.id);
      const medOverride = PharmacyService.getMedicineOverride(p.id);
      const linkedBatch = batchList.find((b) => b.medicineId === p.id);

      const pCost =
        Number(p.purchasePrice || 0) ||
        Number(priceOverride?.purchasePrice || 0) ||
        Number(linkedBatch?.purchasePrice || 0);
      const pMrp =
        Number(p.mrp || 0) ||
        Number(priceOverride?.mrp || 0) ||
        Number(linkedBatch?.mrp || 0);
      const pSell =
        Number(p.sellingPrice || 0) ||
        Number(priceOverride?.sellingPrice || 0) ||
        Number(linkedBatch?.sellingPrice || 0) ||
        pMrp;

      const mapped: Medicine = {
        id: p.id,
        name: p.name,
        brandName: medOverride?.brandName || p.brandName || p.name,
        genericName:
          medOverride?.genericName ||
          (typeof p.generic === 'object' ? p.generic?.name : p.genericName) ||
          '',
        strength: p.strength || '',
        dosageForm: (p.dosageForm || 'Tablet') as DosageForm,
        category: (medOverride?.category ||
          (typeof p.category === 'object' ? p.category?.name : p.category) ||
          'General') as MedicineCategory,
        manufacturer:
          medOverride?.manufacturer ||
          (typeof p.manufacturer === 'object' ? p.manufacturer?.name : p.manufacturer) ||
          'General',
        rackLocation: p.defaultRackLocation || p.rackLocation || 'Unassigned',
        reorderLevel: Number(p.reorderLevel ?? 10),
        unitOfMeasure: (p.unitOfMeasure || 'Piece') as Medicine['unitOfMeasure'],
        packSize: Number(medOverride?.packSize ?? p.packSize ?? 10) || 10,
        requiresPrescription: Boolean(p.requiresPrescription),
        isNarcoticOrSedative: Boolean(p.isNarcoticOrSedative),
        taxRate: Number(medOverride?.taxRate ?? p.vatRate ?? p.taxRate ?? 5),
        barcode: medOverride?.barcode !== undefined ? medOverride.barcode : p.barcode,
        sku: p.sku || '',
        description: medOverride?.description !== undefined ? medOverride.description : p.description || '',
        purchasePrice: pCost,
        mrp: pMrp,
        sellingPrice: pSell,
        createdAt: p.createdAt || new Date().toISOString(),
      };

      medById.set(mapped.id, mapped);
      medNameSeen.add(String(mapped.name || '').trim().toLowerCase());
    }
  }

  for (const cm of cachedMedicines || []) {
    if (!cm) continue;
    if (medById.has(cm.id)) continue;
    if (cm.id.startsWith('med-') && medNameSeen.has(String(cm.name || '').trim().toLowerCase())) {
      continue;
    }
    medById.set(cm.id, cm);
  }

  return {
    medicines: Array.from(medById.values()),
    batches: batchList,
  };
}

export function scoreMedicineMatch(
  rawQuery: string,
  med: Medicine,
  medBatches: Batch[]
): { score: number; matchReason: string } {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { score: 0, matchReason: '' };

  const name = (med.name || '').trim().toLowerCase();
  const brand = (med.brandName || '').trim().toLowerCase();
  const generic = (med.genericName || '').trim().toLowerCase();
  const strength = (med.strength || '').trim().toLowerCase();
  const nameWithStrength = strength ? `${name} ${strength}` : name;
  const barcode = (med.barcode || '').trim().toLowerCase();
  const sku = (med.sku || '').trim().toLowerCase();
  const batchNumbers = medBatches.map((b) => (b.batchNumber || '').trim().toLowerCase()).filter(Boolean);

  if ((barcode && barcode === q) || (sku && sku === q)) {
    return { score: 1200, matchReason: 'Exact Barcode' };
  }
  if (name === q || brand === q || nameWithStrength === q) {
    return { score: 1100, matchReason: 'Exact Name' };
  }
  if (batchNumbers.some((bn) => bn === q)) {
    return { score: 1050, matchReason: 'Exact Batch' };
  }

  // Strict first-part (prefix) matching only — no middle or trailing substring matches
  if (barcode && barcode.startsWith(q)) return { score: 960, matchReason: 'Barcode' };
  if (sku && sku.startsWith(q)) return { score: 940, matchReason: 'SKU' };
  if (name.startsWith(q)) return { score: 920, matchReason: 'Name' };
  if (nameWithStrength.startsWith(q)) return { score: 910, matchReason: 'Name' };
  if (brand && brand.startsWith(q)) return { score: 900, matchReason: 'Brand' };
  if (generic && generic.startsWith(q)) return { score: 860, matchReason: 'Generic' };
  if (batchNumbers.some((bn) => bn.startsWith(q))) return { score: 820, matchReason: 'Batch' };

  return { score: 0, matchReason: '' };
}

export function searchMedicinesLive(
  rawQuery: string,
  medicines: Medicine[],
  batches: Batch[],
  branchId?: string
): LiveMedicineSearchResult[] {
  const q = rawQuery.trim();
  if (!q) return [];

  const todayStr = new Date().toISOString().split('T')[0];

  const batchesByMed = new Map<string, Batch[]>();
  for (const b of batches) {
    if (!b?.medicineId) continue;
    const arr = batchesByMed.get(b.medicineId) || [];
    arr.push(b);
    batchesByMed.set(b.medicineId, arr);
  }

  const results: LiveMedicineSearchResult[] = [];

  for (const med of medicines) {
    const allMedBatches = batchesByMed.get(med.id) || [];
    const branchFiltered =
      branchId && branchId !== 'all'
        ? allMedBatches.filter((b) => b.branchId === branchId)
        : allMedBatches;
    const activeMedBatches = branchFiltered.length > 0 ? branchFiltered : allMedBatches;

    const { score, matchReason } = scoreMedicineMatch(q, med, activeMedBatches);
    if (score <= 0) continue;

    const withStock = activeMedBatches.filter(
      (b) => Number(b.currentStock) > 0 && String(b.status).toLowerCase() !== 'quarantined'
    );
    const totalStock = withStock.reduce((sum, b) => sum + Number(b.currentStock || 0), 0);

    const unexpired = withStock
      .filter((b) => b.expiryDate > todayStr && String(b.status).toLowerCase() !== 'expired')
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    const unexpiredStock = unexpired.reduce((sum, b) => sum + Number(b.currentStock || 0), 0);
    const fefoBatch = unexpired[0] || null;
    const allStockExpired = totalStock > 0 && unexpired.length === 0;

    const sellingPrice =
      Number(fefoBatch?.sellingPrice || 0) ||
      Number(med.sellingPrice || 0) ||
      Number(med.mrp || 0) ||
      0;

    const isLowStock = unexpiredStock <= (Number(med.reorderLevel) || 0);
    const isColdChain =
      (med.rackLocation || '').toLowerCase().includes('fridge') ||
      (med.rackLocation || '').toLowerCase().includes('cold') ||
      med.category === 'Ophthalmic & ENT';

    results.push({
      medicine: med,
      fefoBatch,
      totalStock: unexpiredStock,
      unexpiredStock,
      allStockExpired,
      sellingPrice,
      isLowStock,
      isColdChain,
      score,
      matchReason,
    });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aHas = a.totalStock > 0 ? 1 : 0;
    const bHas = b.totalStock > 0 ? 1 : 0;
    if (bHas !== aHas) return bHas - aHas;
    return (a.medicine.name || '').localeCompare(b.medicine.name || '');
  });

  return results;
}
