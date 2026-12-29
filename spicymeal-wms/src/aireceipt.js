'use strict';
// Reading receipts and supplier invoices with Claude. Accounts take a photo or a PDF and Claude fills the form:
// - petty cash spending: amount with VAT, VAT, date, receipt number, the shop's VAT number, what was bought and the
//   expense category;
// - a supplier invoice against a goods receipt: the invoice number and each line's unit price before VAT, matched to
//   the items that were received, with any difference pointed out.
// Nothing is saved here: the form is filled for the accountant to check and save as usual.
const S = require('./services');
const AI = require('./ai');
const { AppError, bad } = S;

const ACC = 'ACCOUNTANT';
const accOnly = (u) => { if (u.role !== ACC) throw new AppError(403, 'Only accounts can read receipts with AI'); };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null);
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
const txt = (v, n) => String(v || '').trim().slice(0, n);

const NOTE = 'Use only what is printed on the document. Leave a field empty (empty text or 0) when it is not printed or cannot be read. '
  + 'Amounts are plain numbers in the document currency, without thousands separators. Dates are YYYY-MM-DD. '
  + 'Saudi documents may be in Arabic, English or both; Arabic-Indic digits are normal digits.';

// ───────────────────────── petty cash ─────────────────────────
const PETTY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['is_receipt', 'shop_name', 'shop_vat_number', 'receipt_number', 'date', 'currency', 'total_with_vat', 'vat', 'what_was_bought', 'category_id', 'doubts'],
  properties: {
    is_receipt: { type: 'boolean', description: 'false if this is not a receipt or invoice' },
    shop_name: { type: 'string' },
    shop_vat_number: { type: 'string', description: '15-digit VAT number of the seller, if printed' },
    receipt_number: { type: 'string' },
    date: { type: 'string' },
    currency: { type: 'string', description: 'ISO code, SAR if Saudi riyals' },
    total_with_vat: { type: 'number', description: 'the total paid, VAT included' },
    vat: { type: 'number', description: 'the VAT amount in the total, 0 if none is shown' },
    what_was_bought: { type: 'string', description: 'short English description, at most 12 words' },
    category_id: { type: 'integer', description: 'id of the best expense category from the list, 0 if none fits' },
    doubts: { type: 'array', items: { type: 'string' }, description: 'short English notes on anything unclear, at most 3' },
  },
};

async function readPetty(db, user, { data }, env) {
  accOnly(user);
  return readReceipt(db, user, data, env, 'receipts');
}
// The same reading for a head-office employee's own purchase (src/expenseclaims.js): the receipt fills the purchase form.
async function readClaim(db, user, { data }, env) {
  if (!require('./expenseclaims').HQ_ROLES.includes(user.role)) throw new AppError(403, 'Only head-office staff record purchases paid from their own pocket');
  return readReceipt(db, user, data, env, 'claims');
}
async function readReceipt(db, user, data, env, feature) {
  const doc = AI.readDocument(data);
  const cats = db.prepare('SELECT id, name_en FROM expense_categories WHERE active=1 ORDER BY sort_order, id').all();
  const r = await AI.ask(db, {
    feature, user, effort: 'low', maxTokens: 4000, schema: PETTY_SCHEMA,
    system: `You read shop receipts for the accounts team of a Saudi restaurant company. ${NOTE}`,
    prompt: [doc, { type: 'text', text: `Read this receipt for a petty cash spending record.\nExpense categories (id: name):\n${cats.map((c) => `${c.id}: ${c.name_en}`).join('\n') || '(none)'}` }],
  }, env);
  const d = r.data;
  if (!d.is_receipt) throw bad('This does not look like a receipt');
  const total = num(d.total_with_vat), vat = num(d.vat);
  const doubts = (d.doubts || []).map((x) => txt(x, 200)).filter(Boolean).slice(0, 3);
  const cur = txt(d.currency, 3).toUpperCase();
  if (cur && cur !== 'SAR') doubts.unshift(`The receipt is in ${cur}, not SAR`);
  if (total != null && vat != null && vat > total) doubts.push('The VAT read is more than the total');
  return {
    fields: {
      amount: total ? total.toFixed(2) : '', vat: vat ? vat.toFixed(2) : '', date: day(d.date) || '',
      receipt_no: txt(d.receipt_number, 60), supplier_vat_no: /^\d{15}$/.test(txt(d.shop_vat_number, 20)) ? txt(d.shop_vat_number, 20) : '',
      description: [txt(d.shop_name, 60), txt(d.what_was_bought, 120)].filter(Boolean).join(': ').slice(0, 200),
      category_id: cats.some((c) => c.id === d.category_id) ? String(d.category_id) : '',
    },
    doubts,
  };
}

// ───────────────────────── supplier invoice against a goods receipt ─────────────────────────
const INVOICE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['is_invoice', 'supplier_name', 'invoice_number', 'date', 'currency', 'lines', 'total_before_vat', 'vat', 'total_with_vat', 'doubts'],
  properties: {
    is_invoice: { type: 'boolean' },
    supplier_name: { type: 'string' },
    invoice_number: { type: 'string' },
    date: { type: 'string' },
    currency: { type: 'string' },
    lines: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['item_id', 'description', 'quantity', 'unit_price_before_vat'],
        properties: {
          item_id: { type: 'integer', description: 'id of the matching received item from the list, 0 if no item matches' },
          description: { type: 'string' },
          quantity: { type: 'number' },
          unit_price_before_vat: { type: 'number' },
        },
      },
    },
    total_before_vat: { type: 'number' },
    vat: { type: 'number' },
    total_with_vat: { type: 'number' },
    doubts: { type: 'array', items: { type: 'string' }, description: 'short English notes on anything unclear, at most 3' },
  },
};

async function readInvoice(db, user, receiptId, { data }, env) {
  accOnly(user);
  const F = require('./finance');
  const r = F.getSupplierInvoice(db, user, receiptId);
  if (r.matched_at || r.request_status) throw S.conflict('This invoice is already checked');
  const doc = AI.readDocument(data);
  const res = await AI.ask(db, {
    feature: 'receipts', user, effort: 'medium', maxTokens: 8000, schema: INVOICE_SCHEMA,
    system: `You read supplier invoices for the accounts team of a Saudi restaurant company and match their lines to the goods that were received. ${NOTE} Unit prices are before VAT; if the invoice shows only prices with VAT, take the VAT out. A received item may appear under a different wording or in Arabic; match it only when you are confident.`,
    prompt: [doc, { type: 'text', text: `Supplier on our records: ${r.supplier_name}\nItems received on this delivery (id | code | name | unit | quantity received):\n${r.lines.map((l) => `${l.item_id} | ${l.item_code} | ${l.item_name}${l.item_name_ar ? ` / ${l.item_name_ar}` : ''} | ${l.unit || ''} | ${l.quantity}`).join('\n')}` }],
  }, env);
  const d = res.data;
  if (!d.is_invoice) throw bad('This does not look like an invoice');
  const doubts = (d.doubts || []).map((x) => txt(x, 200)).filter(Boolean).slice(0, 3);
  const cur = txt(d.currency, 3).toUpperCase();
  if (cur && cur !== 'SAR') doubts.unshift(`The invoice is in ${cur}, not SAR`);
  const byItem = new Map(r.lines.map((l) => [l.item_id, l]));
  const prices = [], extra = [], seen = new Set();
  for (const l of d.lines || []) {
    const rec = byItem.get(l.item_id), price = num(l.unit_price_before_vat), qty = num(l.quantity);
    if (!rec || seen.has(l.item_id)) { extra.push({ description: txt(l.description, 120), quantity: qty, unit_price: price }); continue; }
    seen.add(l.item_id);
    prices.push({ item_id: rec.item_id, unit_price: price == null ? '' : price.toFixed(2), invoice_quantity: qty, quantity_differs: qty != null && Math.abs(qty - rec.quantity) > 0.001 });
  }
  const missing = r.lines.filter((l) => !seen.has(l.item_id)).map((l) => ({ item_id: l.item_id, item_code: l.item_code, item_name: l.item_name }));
  return {
    invoice_no: txt(d.invoice_number, 60), date: day(d.date), supplier_name: txt(d.supplier_name, 120),
    prices, extra, missing, total_before_vat: num(d.total_before_vat), vat: num(d.vat), total_with_vat: num(d.total_with_vat), doubts,
  };
}

module.exports = { readPetty, readClaim, readInvoice };
