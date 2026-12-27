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

function normalizeCompact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Checks whether every character of `needle` appears in order inside `haystack`.
 * Returns a positive tightness score (>0) when matched, 0 otherwise.
 */
function subsequenceScore(needle: string, haystack: string): number {
  if (!needle || !haystack || needle.length > haystack.length) return 0;
  // Require matching first letter for very short 2-char inputs to avoid excessive noise
  if (needle.length === 2 && haystack[0] !== needle[0]) return 0;

  let ni = 0;
  let firstMatch = -1;
  let lastMatch = -1;

  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) {
      if (firstMatch === -1) firstMatch = hi;
      lastMatch = hi;
      ni++;
    }
  }

  if (ni !== needle.length) return 0;
  const span = lastMatch - firstMatch + 1;
  const spreadPenalty = Math.min(120, Math.max(0, span - needle.length) * 6);
  const startBonus = firstMatch === 0 ? 40 : 0;
  return Math.max(120, 280 + startBonus - spreadPenalty);
}

/**
 * Bounded Damerau-Levenshtein distance for single-token semi/typo matching.
 */
function editDistanceWithin(a: string, b: string, maxDist: number): number {
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > maxDist) return maxDist + 1;
  if (al === 0) return bl;
  if (bl === 0) return al;

  let prev = new Array<number>(bl + 1);
  let curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, prev[j - 1]); // adjacent transposition
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[bl];
}

function tokenTypoScore(token: string, words: string[]): number {
  if (token.length < 3) return 0;
  const maxDist = token.length >= 6 ? 2 : 1;
  let best = 0;

  for (const word of words) {
    if (!word || word.length < 2) continue;
    // Compare against prefix of same length for partial typing + typo (e.g. "paracetmol" vs "paracetamol")
    const candidates = word.length > token.length + maxDist
      ? [word.slice(0, token.length), word.slice(0, token.length + 1), word]
      : [word];

    for (const cand of candidates) {
      const d = editDistanceWithin(token, cand, maxDist);
      if (d <= maxDist) {
        const s = cand === word ? 310 - d * 45 : 270 - d * 45;
        if (s > best) best = s;
      }
    }
  }
  return best;
}

export function pickBackendSearchTerm(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) return '';
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return trimmed;
  // PostgreSQL `contains` searches single fields; query the longest token so multi-field queries ("napa beximco") still fetch candidates
  return tokens.reduce((best, cur) => (cur.length > best.length ? cur : best), tokens[0]);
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

  const name = (med.name || '').toLowerCase();
  const brand = (med.brandName || '').toLowerCase();
  const generic = (med.genericName || '').toLowerCase();
  const strength = (med.strength || '').toLowerCase();
  const mfr = (med.manufacturer || '').toLowerCase();
  const category = (med.category || '').toLowerCase();
  const form = (med.dosageForm || '').toLowerCase();
  const barcode = (med.barcode || '').toLowerCase();
  const sku = (med.sku || '').toLowerCase();
  const rack = (med.rackLocation || '').toLowerCase();
  const batchNumbers = medBatches.map((b) => (b.batchNumber || '').toLowerCase()).filter(Boolean);

  if ((barcode && barcode === q) || (sku && sku === q)) {
    return { score: 1200, matchReason: 'Exact Barcode' };
  }
  if (name === q || brand === q) {
    return { score: 1100, matchReason: 'Exact Name' };
  }
  if (batchNumbers.some((bn) => bn === q)) {
    return { score: 1050, matchReason: 'Exact Batch' };
  }

  if (barcode && barcode.startsWith(q)) return { score: 960, matchReason: 'Barcode' };
  if (sku && sku.startsWith(q)) return { score: 940, matchReason: 'SKU' };
  if (name.startsWith(q)) return { score: 920, matchReason: 'Name' };
  if (brand && brand.startsWith(q)) return { score: 900, matchReason: 'Brand' };
  if (generic && generic.startsWith(q)) return { score: 860, matchReason: 'Generic' };

  const nameGenericWords = `${name} ${brand} ${generic}`
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (nameGenericWords.some((w) => w.startsWith(q))) {
    return { score: 810, matchReason: 'Keyword' };
  }

  if (name.includes(q)) return { score: 740, matchReason: 'Name' };
  if (brand && brand.includes(q)) return { score: 710, matchReason: 'Brand' };
  if (generic && generic.includes(q)) return { score: 680, matchReason: 'Generic' };
  if (strength && strength.includes(q)) return { score: 640, matchReason: 'Strength' };
  if (barcode && barcode.includes(q)) return { score: 630, matchReason: 'Barcode' };
  if (sku && sku.includes(q)) return { score: 620, matchReason: 'SKU' };
  if (mfr && mfr.includes(q)) return { score: 600, matchReason: 'Company' };
  if (batchNumbers.some((bn) => bn.includes(q))) return { score: 590, matchReason: 'Batch' };
  if (rack && rack.includes(q)) return { score: 540, matchReason: 'Rack' };
  if (category.includes(q) || form.includes(q)) return { score: 510, matchReason: 'Category' };

  const compactQ = normalizeCompact(q);
  const fullCombined = [name, brand, generic, strength, mfr, category, form, barcode, sku, rack, ...batchNumbers]
    .filter(Boolean)
    .join(' ');
  const compactCombined = normalizeCompact(fullCombined);

  if (compactQ.length >= 2 && compactCombined.includes(compactQ)) {
    return { score: 480, matchReason: 'Match' };
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const allWords = fullCombined.split(/[^a-z0-9]+/).filter(Boolean);

  if (tokens.length > 1) {
    let tokenScoreSum = 0;
    let allTokensMatched = true;
    for (const tok of tokens) {
      if (fullCombined.includes(tok)) {
        tokenScoreSum += 160;
      } else {
        const typo = tokenTypoScore(tok, allWords);
        const subseq = tok.length >= 2 ? subsequenceScore(tok, normalizeCompact(`${name} ${generic}`)) : 0;
        const bestTok = Math.max(typo, subseq);
        if (bestTok > 0) {
          tokenScoreSum += Math.round(bestTok * 0.5);
        } else {
          allTokensMatched = false;
          break;
        }
      }
    }
    if (allTokensMatched) {
      return { score: Math.min(470, 260 + tokenScoreSum), matchReason: 'Multi-Match' };
    }
  }

  // Semi / fuzzy fallback for single-token queries >= 2 characters
  if (compactQ.length >= 2) {
    const compactPrimary = [normalizeCompact(name), normalizeCompact(brand), normalizeCompact(generic)].filter(Boolean);
    let bestFuzzy = 0;
    for (const field of compactPrimary) {
      const sub = subsequenceScore(compactQ, field);
      if (sub > bestFuzzy) bestFuzzy = sub;
    }
    const typo = tokenTypoScore(compactQ, nameGenericWords);
    if (typo > bestFuzzy) bestFuzzy = typo;

    if (bestFuzzy > 0) {
      return { score: bestFuzzy, matchReason: 'Similar' };
    }
  }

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
    if (branchId && branchId !== 'all' && b.branchId && b.branchId !== branchId) {
      // keep cross-branch fallback only if branch-specific doesn't exist
    }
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
