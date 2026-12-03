import { PharmaCartItem } from '../types/pharmapulse';

export interface DuplicateGenericAlert {
  generic: string;
  displayGeneric: string;
  itemIds: number[];
  itemNames: string[];
}

export interface DrugInteractionAlert {
  id: string;
  severity: 'high' | 'moderate';
  title: string;
  detail: string;
  involvedNames: string[];
}

export interface CartClinicalAlerts {
  duplicateGenerics: DuplicateGenericAlert[];
  interactions: DrugInteractionAlert[];
}

const GENERIC_PLACEHOLDERS = new Set([
  'formulation molecule',
  'medicine',
  'generic',
  'unknown',
  'n/a',
]);

/**
 * Normalizes a medicine's generic/molecule description to a comparable key
 * by stripping dosage strength tokens (e.g. "500mg", "20 mg", "10 ml").
 */
export function extractGenericKey(sub?: string, explicitGeneric?: string): string {
  const raw = (explicitGeneric || sub || '').split('•')[0].trim();
  if (!raw) return '';

  const cleaned = raw
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|ug|g|gm|ml|l|iu|%|w\/v|w\/w)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (cleaned.length < 3 || GENERIC_PLACEHOLDERS.has(cleaned)) {
    return '';
  }
  return cleaned;
}

const INTERACTION_RULES: {
  id: string;
  severity: 'high' | 'moderate';
  title: string;
  detail: string;
  groupA: string[];
  groupB: string[];
}[] = [
  {
    id: 'nsaid-antiplatelet',
    severity: 'high',
    title: 'NSAID + Antiplatelet / Anticoagulant',
    detail: 'Increased GI bleeding risk — verify gastroprotection & prescriber intent.',
    groupA: ['aceclofenac', 'naproxen', 'ketorolac', 'diclofenac', 'ibuprofen', 'etoricoxib'],
    groupB: ['aspirin', 'clopidogrel', 'warfarin', 'rivaroxaban'],
  },
  {
    id: 'macrolide-qt',
    severity: 'high',
    title: 'Macrolide + QT-Prolonging GI Agent',
    detail: 'QT-interval prolongation risk — monitor or confirm alternative.',
    groupA: ['azithromycin', 'clarithromycin', 'erythromycin'],
    groupB: ['domperidone', 'ondansetron'],
  },
  {
    id: 'fluoroquinolone-cation',
    severity: 'moderate',
    title: 'Fluoroquinolone + Multivalent Cation / Antacid',
    detail: 'Chelation reduces antibiotic absorption — advise 2-hour spacing.',
    groupA: ['ciprofloxacin', 'levofloxacin', 'moxifloxacin'],
    groupB: ['calcium', 'ferrous', 'iron', 'zinc', 'magnesium', 'antacid', 'sucralfate'],
  },
  {
    id: 'pde5-nitrate',
    severity: 'high',
    title: 'PDE5 Inhibitor + Nitrate',
    detail: 'Contraindicated: severe hypotension risk with nitrates.',
    groupA: ['sildenafil', 'tadalafil'],
    groupB: ['nitroglycerin', 'isosorbide', 'glyceryl trinitrate'],
  },
];

const PPI_MOLECULES = ['esomeprazole', 'omeprazole', 'pantoprazole', 'rabeprazole', 'lansoprazole'];

export function detectCartClinicalAlerts(cart: PharmaCartItem[]): CartClinicalAlerts {
  const groups = new Map<string, { displayGeneric: string; items: PharmaCartItem[] }>();
  const normalizedEntries: { item: PharmaCartItem; key: string }[] = [];

  for (const item of cart) {
    const key = extractGenericKey(item.sub, item.genericMolecule);
    if (!key) continue;
    normalizedEntries.push({ item, key });

    const displayGeneric = (item.genericMolecule || item.sub || key).split('•')[0].trim();
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(key, { displayGeneric, items: [item] });
    }
  }

  const duplicateGenerics: DuplicateGenericAlert[] = [];
  for (const [generic, group] of groups.entries()) {
    if (group.items.length >= 2) {
      duplicateGenerics.push({
        generic,
        displayGeneric: group.displayGeneric,
        itemIds: group.items.map((i) => i.id),
        itemNames: group.items.map((i) => i.name),
      });
    }
  }

  const interactions: DrugInteractionAlert[] = [];
  for (const rule of INTERACTION_RULES) {
    const matchesA = normalizedEntries.filter((e) =>
      rule.groupA.some((term) => e.key.includes(term))
    );
    const matchesB = normalizedEntries.filter((e) =>
      rule.groupB.some((term) => e.key.includes(term))
    );
    if (matchesA.length > 0 && matchesB.length > 0) {
      const names = Array.from(
        new Set([...matchesA.map((m) => m.item.name), ...matchesB.map((m) => m.item.name)])
      );
      if (names.length >= 2) {
        interactions.push({
          id: rule.id,
          severity: rule.severity,
          title: rule.title,
          detail: rule.detail,
          involvedNames: names,
        });
      }
    }
  }

  // Check multiple distinct PPIs in same order
  const activePpiTypes = new Map<string, string[]>();
  for (const entry of normalizedEntries) {
    const matchedPpi = PPI_MOLECULES.find((ppi) => entry.key.includes(ppi));
    if (matchedPpi) {
      const list = activePpiTypes.get(matchedPpi) || [];
      list.push(entry.item.name);
      activePpiTypes.set(matchedPpi, list);
    }
  }
  if (activePpiTypes.size >= 2) {
    interactions.push({
      id: 'multi-ppi',
      severity: 'moderate',
      title: 'Multiple Proton-Pump Inhibitors',
      detail: 'Multiple proton-pump inhibitors in same order — confirm therapy duplication.',
      involvedNames: Array.from(new Set(Array.from(activePpiTypes.values()).flat())),
    });
  }

  return { duplicateGenerics, interactions };
}

export interface WhatsAppReceiptParams {
  phone?: string;
  orgName?: string;
  branchName?: string;
  orderNumber: string;
  dateTimeText: string;
  customerName: string;
  cart: PharmaCartItem[];
  subtotal: number;
  discount: number;
  tax: number;
  grandTotal: number;
  paymentMethodLabel: string;
  paidAmount: number;
  dueAmount: number;
  trxRef?: string;
}

export function buildWhatsAppReceiptUrl(params: WhatsAppReceiptParams): string {
  const {
    phone = '',
    orgName = 'Madina Eye Hospital & Central Pharmacy',
    branchName = 'Central Dispensary',
    orderNumber,
    dateTimeText,
    customerName,
    cart,
    subtotal,
    discount,
    tax,
    grandTotal,
    paymentMethodLabel,
    paidAmount,
    dueAmount,
    trxRef,
  } = params;

  const lines: string[] = [
    `*${orgName}*`,
    branchName ? `Branch: ${branchName}` : '',
    `--------------------------------`,
    `Invoice: *${orderNumber}*`,
    `Date: ${dateTimeText}`,
    `Patient/Customer: ${customerName || 'Walk-In Customer'}`,
    `--------------------------------`,
    `*Items Purchased:*`,
    ...cart.map((item, idx) => {
      const net = item.price * item.qty * (1 - (item.disc || 0) / 100);
      const unitTag = item.saleUnit && item.saleUnit !== 'Piece' ? ` (${item.saleUnit})` : '';
      return `${idx + 1}. ${item.name}${unitTag} — ${item.qty} x Tk ${item.price.toFixed(2)} = Tk ${net.toFixed(2)}`;
    }),
    `--------------------------------`,
    `Subtotal: Tk ${subtotal.toFixed(2)}`,
    discount > 0 ? `Discount: -Tk ${discount.toFixed(2)}` : '',
    tax > 0 ? `Govt. VAT/Tax: +Tk ${tax.toFixed(2)}` : '',
    `*NET PAYABLE: Tk ${grandTotal.toFixed(2)}*`,
    `Payment Mode: ${paymentMethodLabel}${trxRef ? ` (Ref: ${trxRef})` : ''}`,
    `Paid Amount: Tk ${Math.max(0, paidAmount).toFixed(2)}`,
    dueAmount > 0.01 ? `*Balance Due: Tk ${dueAmount.toFixed(2)}*` : '',
    `--------------------------------`,
    `Verified under DGDA Authenticity & FEFO Protocol. Thank you!`,
  ].filter(Boolean);

  const encodedText = encodeURIComponent(lines.join('\n'));
  let digits = phone.replace(/[^0-9]/g, '');
  if (digits.length === 11 && digits.startsWith('01')) {
    digits = `88${digits}`;
  }
  return digits.length >= 10
    ? `https://wa.me/${digits}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
}

function escapeStickerHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildCode128LikeBars(code: string): { rects: { x: number; w: number }[]; totalWidth: number } {
  const safe = code || '00000000';
  const rects: { x: number; w: number }[] = [];
  let x = 2;

  // Start guard
  rects.push({ x, w: 2 }, { x: x + 3, w: 1 });
  x += 6;

  for (let i = 0; i < safe.length; i++) {
    const c = safe.charCodeAt(i);
    const w1 = ((c >> 0) & 1) + 1;
    const s1 = ((c >> 1) & 1) + 1;
    const w2 = ((c >> 2) & 1) + 1;
    const s2 = ((c >> 3) & 1) + 1;
    const w3 = ((c >> 4) & 1) + 1;
    const s3 = ((c >> 5) & 1) + 1;

    rects.push({ x, w: w1 });
    x += w1 + s1;
    rects.push({ x, w: w2 });
    x += w2 + s2;
    rects.push({ x, w: w3 });
    x += w3 + s3;
  }

  // Stop guard
  rects.push({ x, w: 2 }, { x: x + 3, w: 2 });
  return { rects, totalWidth: x + 7 };
}

export interface BarcodeStickerParams {
  name: string;
  genericName?: string;
  strength?: string;
  barcode: string;
  batchNumber: string;
  expiryDate: string;
  mrp: number;
  copies?: number;
}

export function printBarcodeStickersWindow(params: BarcodeStickerParams): void {
  const copies = params.copies ?? 12;
  const popup = window.open('', '_blank', 'width=860,height=740');
  if (!popup) return;

  const { rects, totalWidth } = buildCode128LikeBars(params.barcode);
  const svgHtml = `<svg viewBox="0 0 ${totalWidth} 26" width="100%" height="26" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${totalWidth}" height="26" fill="#ffffff"/>${rects
    .map((r) => `<rect x="${r.x}" y="1" width="${r.w}" height="24" fill="#0f172a"/>`)
    .join('')}</svg>`;

  const safeName = escapeStickerHtml(params.name);
  const safeSub = escapeStickerHtml(
    [params.genericName, params.strength].filter(Boolean).join(' • ')
  );
  const safeBarcode = escapeStickerHtml(params.barcode);
  const safeBatch = escapeStickerHtml(params.batchNumber || 'MASTER');
  const safeExp = escapeStickerHtml(params.expiryDate || 'N/A');
  const mrpText = `MRP Tk ${(Number(params.mrp) || 0).toFixed(2)}`;

  const cardTemplate = `
    <div class="sticker">
      <div class="med-title">${safeName}</div>
      ${safeSub ? `<div class="med-sub">${safeSub}</div>` : ''}
      <div class="svg-wrap">${svgHtml}</div>
      <div class="code-text">${safeBarcode}</div>
      <div class="meta-row">
        <span>B:${safeBatch}</span>
        <span>E:${safeExp}</span>
        <strong>${mrpText}</strong>
      </div>
    </div>
  `;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Barcode Labels — ${safeName}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
    }
    .toolbar {
      max-width: 780px;
      margin: 0 auto 14px auto;
      padding: 10px 14px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .toolbar-left { font-size: 13px; font-weight: 700; }
    .toolbar-actions { display: flex; align-items: center; gap: 8px; }
    select, button {
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      border-radius: 8px;
      padding: 6px 12px;
      cursor: pointer;
    }
    select { border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; }
    .btn-print { border: none; background: #059669; color: #ffffff; }
    .btn-close { border: 1px solid #cbd5e1; background: #ffffff; color: #334155; }
    .grid {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      padding: 14px;
      border-radius: 10px;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    .sticker {
      width: 100%;
      min-height: 25mm;
      border: 1px dashed #94a3b8;
      border-radius: 4px;
      padding: 4px 6px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
      break-inside: avoid;
    }
    .med-title {
      font-size: 9.5px;
      font-weight: 800;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .med-sub {
      font-size: 7.5px;
      color: #475569;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-bottom: 2px;
    }
    .svg-wrap { padding: 1px 0; }
    .code-text {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 8px;
      font-weight: 700;
      text-align: center;
      letter-spacing: 0.6px;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      gap: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 7.5px;
      color: #1e293b;
      border-top: 1px solid #e2e8f0;
      padding-top: 2px;
      margin-top: 1px;
    }
    @media print {
      body { background: #ffffff; padding: 4mm; }
      .toolbar { display: none !important; }
      .grid { padding: 0; max-width: none; gap: 4mm; }
      .sticker { border: 1px dotted #cbd5e1; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-left">Shelf / Strip Barcode Stickers — ${safeName}</div>
    <div class="toolbar-actions">
      <label style="font-size:12px;font-weight:600;">
        Copies:
        <select id="copyCount" onchange="renderCopies(Number(this.value))">
          <option value="6" ${copies === 6 ? 'selected' : ''}>6 Labels</option>
          <option value="12" ${copies === 12 ? 'selected' : ''}>12 Labels</option>
          <option value="24" ${copies === 24 ? 'selected' : ''}>24 Labels</option>
        </select>
      </label>
      <button type="button" class="btn-print" onclick="window.print()">Print Labels</button>
      <button type="button" class="btn-close" onclick="window.close()">Close</button>
    </div>
  </div>
  <div id="stickerGrid" class="grid"></div>
  <script>
    var tpl = ${JSON.stringify(cardTemplate)};
    function renderCopies(n) {
      var html = '';
      for (var i = 0; i < n; i++) html += tpl;
      document.getElementById('stickerGrid').innerHTML = html;
    }
    renderCopies(${copies});
  </script>
</body>
</html>`;

  popup.document.open();
  popup.document.write(html);
  popup.document.close();
}
