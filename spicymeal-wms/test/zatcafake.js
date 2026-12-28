'use strict';
// Made-up till invoices for the tests, with the parts the server reads: number, id, date, counter, previous hash, lines, total.
const crypto = require('node:crypto');
const FIRST_PIH = 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';
const sar = (h) => (h / 100).toFixed(2);
/** One signed document as an iPad sends it. lines: [[name, qty, unit price in halalas with VAT]] */
function tillInvoice(icv, { pih = FIRST_PIH, kind = 'invoice', number = `A${icv}`, at = '2026-12-24T10:00:00.000Z', lines = [['صنف تجريبي TEST', 1, 1150]], discountH = 0, creditFor, order_uuid = null, replaces } = {}) {
  const uuid = crypto.randomUUID(), local = new Date(Date.parse(at) + 3 * 3600e3).toISOString();
  const total = lines.reduce((s, [, q, p]) => s + q * p, 0) - discountH;
  const inner = `<cbc:ProfileID>reporting:1.0</cbc:ProfileID><cbc:ID>${number}</cbc:ID><cbc:UUID>${uuid}</cbc:UUID><cbc:IssueDate>${local.slice(0, 10)}</cbc:IssueDate><cbc:IssueTime>${local.slice(11, 19)}</cbc:IssueTime>`
    + (creditFor ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${creditFor}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>` : '')
    + `<cac:AdditionalDocumentReference><cbc:ID>ICV</cbc:ID><cbc:UUID>${icv}</cbc:UUID></cac:AdditionalDocumentReference><cac:AdditionalDocumentReference><cbc:ID>PIH</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${pih}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`
    + '<cac:PartyTaxScheme><cbc:CompanyID>399999999900003</cbc:CompanyID></cac:PartyTaxScheme><cac:PaymentMeans><cbc:PaymentMeansCode>10</cbc:PaymentMeansCode>'
    + (creditFor ? '<cbc:InstructionNote>TEST reason &amp; more</cbc:InstructionNote>' : '') + `</cac:PaymentMeans><cbc:PayableAmount currencyID="SAR">${sar(total)}</cbc:PayableAmount>`
    + lines.map(([n, q, p], i) => `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="PCE">${q}</cbc:InvoicedQuantity><cbc:RoundingAmount currencyID="SAR">${sar(q * p)}</cbc:RoundingAmount><cac:Item><cbc:Name>${n}</cbc:Name></cac:Item></cac:InvoiceLine>`).join('');
  const hash = crypto.createHash('sha256').update(`<Invoice>${inner}</Invoice>`).digest('base64');
  return { uuid, kind, number, icv, hash, order_uuid, ...(replaces ? { replaces } : {}), xml: `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice><ext:UBLExtensions>TEST signature</ext:UBLExtensions>${inner}</Invoice>` };
}
/** n invoices that follow each other. */
function chain(n, over = {}) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push(tillInvoice(i, { pih: out.length ? out.at(-1).hash : FIRST_PIH, ...over }));
  return out;
}
module.exports = { tillInvoice, chain, FIRST_PIH };
