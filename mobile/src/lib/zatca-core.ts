// ZATCA e-invoicing (phase 2) on the till: each iPad is its own invoicing unit (EGS). For every sale it writes a
// simplified tax invoice (UBL 2.1 XML), chains it to the previous one (PIH and the counter ICV), signs it with the
// iPad's own key and puts the QR code on the receipt, all without a signal. The WMS reports the signed invoices to
// ZATCA within 24 hours. A voided sale gets a credit note that points at its invoice.
// Pure logic (no React Native), so it can be tested with node (npm test).
//
// The XML is written with no whitespace between elements and attributes in canonical order, so the text sent is
// already in canonical (C14N 1.1) form and the hash computed here is the one ZATCA computes. The signature block
// follows the layout of the open-source zatca-xml-js (MIT, github.com/wes4m/zatca-xml-js), whose output ZATCA's
// sandbox accepts; the signed-properties text below is copied from it character for character, because its hash
// depends on its exact whitespace. The full flow (link, ZATCA's checks, certificate, reporting an invoice and a
// credit note) was run against ZATCA's sandbox on 20 Dec 2026 with no errors and no warnings.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { PosOrder } from './pos-core';

// ── bytes and text ──
const enc = new TextEncoder();
export const utf8 = (s: string) => enc.encode(s);
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return out;
}
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    out.push((n >> 16) & 255);
    if (clean[i + 2] !== undefined) out.push((n >> 8) & 255);
    if (clean[i + 3] !== undefined) out.push(n & 255);
  }
  return Uint8Array.from(out);
}
export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

/** XML text and attribute escaping, as canonical XML writes it. */
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#xD;');
const money = (h: number) => (h / 100).toFixed(2);

/** The previous-invoice hash of a unit's first invoice (fixed by ZATCA: base64 of the hex SHA-256 of "0"). */
export const FIRST_PIH = 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

// ── the certificate ZATCA issues (X.509, DER): what the signature block and the QR need from it ──
interface Der { tag: number; start: number; head: number; len: number }
function readDer(b: Uint8Array, at: number): Der {
  const tag = b[at];
  let len = b[at + 1];
  let head = 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = (len << 8) | b[at + 2 + i]; head += n; }
  return { tag, start: at, head, len };
}
function children(b: Uint8Array, d: Der): Der[] {
  const out: Der[] = [];
  for (let p = d.start + d.head; p < d.start + d.head + d.len;) { const c = readDer(b, p); out.push(c); p = c.start + c.head + c.len; }
  return out;
}
const body = (b: Uint8Array, d: Der) => b.subarray(d.start + d.head, d.start + d.head + d.len);
const whole = (b: Uint8Array, d: Der) => b.subarray(d.start, d.start + d.head + d.len);
function oid(bytes: Uint8Array): string {
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let v = 0;
  for (const x of bytes.subarray(1)) { v = v * 128 + (x & 0x7f); if (!(x & 0x80)) { parts.push(v); v = 0; } }
  return parts.join('.');
}
const NAMES: Record<string, string> = { '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.7': 'L', '2.5.4.8': 'ST', '0.9.2342.19200300.100.1.25': 'DC', '2.5.4.5': 'SERIALNUMBER' };

export interface CertInfo { hash: string; issuer: string; serial: string; publicKey: Uint8Array; certSignature: Uint8Array; endsAt: string }
/** certB64 is the certificate's base64 body (no BEGIN/END lines), as ZATCA returns it once decoded. */
export function certInfo(certB64: string): CertInfo {
  const clean = certB64.replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const der = fromBase64(clean);
  const cert = readDer(der, 0);
  const [tbs, , sigValue] = children(der, cert);
  let f = children(der, tbs);
  if (f[0].tag === 0xa0) f = f.slice(1); // version
  const [serial, , issuer, validity, , spki] = f;
  const rdns = children(der, issuer).map((set) => {
    const [type, value] = children(der, children(der, set)[0]);
    const name = NAMES[oid(body(der, type))] ?? oid(body(der, type));
    return `${name}=${new TextDecoder().decode(body(der, value))}`;
  });
  const end = children(der, validity)[1]; // 261220121550Z, or 20501220121550Z from 2050 on
  const at = new TextDecoder().decode(body(der, end));
  const ends = (end.tag === 0x17 ? `20${at}` : at).match(/\d\d/g) ?? [];
  let n = 0n;
  for (const x of body(der, serial)) n = (n << 8n) | BigInt(x);
  return {
    // ZATCA's certificate digest: base64 of the hex SHA-256 of the base64 text
    hash: toBase64(utf8(toHex(sha256(utf8(clean))))),
    issuer: rdns.reverse().join(', '),
    serial: n.toString(10),
    publicKey: whole(der, spki),
    certSignature: body(der, sigValue).subarray(1), // a BIT STRING starts with its count of unused bits
    endsAt: `${ends[0]}${ends[1]}-${ends[2]}-${ends[3]}T${ends[4]}:${ends[5]}:${ends[6]}.000Z`,
  };
}

// ── the invoice ──
export interface Seller {
  vatNumber: string; crn: string; name: string;
  street: string; building: string; district: string; city: string; postalCode: string; plot?: string;
}
export interface InvoiceLine { name: string; qty: number; unitPriceH: number } // unit price includes VAT, in halalas
export interface InvoiceInput {
  kind: 'invoice' | 'credit' | 'debit'; // a debit note is only used in ZATCA's onboarding checks
  number: string; // the receipt number (A12); a credit note has its own (A12-V)
  uuid: string;
  icv: number; // this unit's invoice counter: 1, 2, 3… never reused
  pih: string; // the previous invoice's hash (FIRST_PIH for the first)
  issuedAt: string; // ISO time of the sale
  lines: InvoiceLine[];
  paymentCode: '10' | '48'; // 10 cash, 48 bank card
  creditFor?: string; // a credit or debit note: the invoice it changes
  reason?: string; // a credit or debit note: why (KSA-10)
  discountH?: number; // a discount on the whole order, VAT included, in halalas (stage 5)
}
export interface Unit { certB64: string; privateKeyHex: string }

/** Riyadh date and time (Saudi Arabia is UTC+3 all year). */
export function riyadhParts(iso: string) {
  const d = new Date(Date.parse(iso) + 3 * 3600e3).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 19) };
}

/** VAT is inside the menu prices. Worked out per unit, so price × quantity is exactly the line net and the line
 *  and invoice totals add up to the halala: unit VAT = round(price × 15/115), net = price − VAT. */
export function amounts(lines: InvoiceLine[], discountH = 0) {
  const rows = lines.map((l) => {
    const unitVat = Math.round((l.unitPriceH * 15) / 115);
    const unitNet = l.unitPriceH - unitVat;
    return { ...l, unitNet, net: unitNet * l.qty, vat: unitVat * l.qty, gross: l.unitPriceH * l.qty };
  });
  const net = rows.reduce((s, r) => s + r.net, 0);
  const gross = rows.reduce((s, r) => s + r.gross, 0);
  const discount = Math.max(0, Math.min(Math.round(discountH), gross));
  // ZATCA checks the invoice VAT as taxable amount x 15%, rounded. The customer paid `total` (prices less any discount):
  // taxable = total / 1.15 rounded, VAT = taxable x 15% rounded; a halala left over between taxable + VAT and what was paid
  // is the payable rounding. The lines' net (per-unit VAT rounding) can differ from the taxable amount by a few halalas
  // either way: a gap below goes on the invoice as the discount (allowance), a gap above as a charge.
  const total = gross - discount;
  const taxable = Math.round((total * 100) / 115);
  const vat = Math.round((taxable * 15) / 100);
  const diff = net - taxable;
  return { rows, net, vat, total, inclusive: taxable + vat, rounding: total - (taxable + vat), allowance: Math.max(0, diff), charge: Math.max(0, -diff), taxable };
}

const NS = 'xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"';
const amt = (tag: string, h: number) => `<cbc:${tag} currencyID="SAR">${money(h)}</cbc:${tag}>`;
const vatCategory = (tag: 'TaxCategory' | 'ClassifiedTaxCategory') =>
  `<cac:${tag}>${tag === 'TaxCategory' ? '<cbc:ID schemeAgencyID="6" schemeID="UN/ECE 5305">S</cbc:ID>' : '<cbc:ID>S</cbc:ID>'}<cbc:Percent>15.00</cbc:Percent>` +
  `<cac:TaxScheme>${tag === 'TaxCategory' ? '<cbc:ID schemeAgencyID="6" schemeID="UN/ECE 5153">VAT</cbc:ID>' : '<cbc:ID>VAT</cbc:ID>'}</cac:TaxScheme></cac:${tag}>`;

/** The invoice in parts: what comes before the QR reference, the QR reference, and what comes after. */
function parts(seller: Seller, inv: InvoiceInput) {
  const { date, time } = riyadhParts(inv.issuedAt);
  const a = amounts(inv.lines, inv.discountH ?? 0);
  const head =
    `<cbc:ProfileID>reporting:1.0</cbc:ProfileID><cbc:ID>${esc(inv.number)}</cbc:ID><cbc:UUID>${esc(inv.uuid)}</cbc:UUID>` +
    `<cbc:IssueDate>${date}</cbc:IssueDate><cbc:IssueTime>${time}</cbc:IssueTime>` +
    `<cbc:InvoiceTypeCode name="0200000">${inv.kind === 'credit' ? '381' : inv.kind === 'debit' ? '383' : '388'}</cbc:InvoiceTypeCode>` +
    `<cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode><cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>` +
    (inv.kind !== 'invoice' ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${esc(inv.creditFor ?? '')}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>` : '') +
    `<cac:AdditionalDocumentReference><cbc:ID>ICV</cbc:ID><cbc:UUID>${inv.icv}</cbc:UUID></cac:AdditionalDocumentReference>` +
    `<cac:AdditionalDocumentReference><cbc:ID>PIH</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${inv.pih}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`;
  const signatureRef = '<cac:Signature><cbc:ID>urn:oasis:names:specification:ubl:signature:Invoice</cbc:ID><cbc:SignatureMethod>urn:oasis:names:specification:ubl:dsig:enveloped:xades</cbc:SignatureMethod></cac:Signature>';
  const tail =
    `<cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="${/^7\d{9}$/.test(seller.crn) ? '700' : 'CRN'}">${esc(seller.crn)}</cbc:ID></cac:PartyIdentification>` +
    `<cac:PostalAddress><cbc:StreetName>${esc(seller.street)}</cbc:StreetName><cbc:BuildingNumber>${esc(seller.building)}</cbc:BuildingNumber>` +
    (seller.plot ? `<cbc:PlotIdentification>${esc(seller.plot)}</cbc:PlotIdentification>` : '') +
    `<cbc:CitySubdivisionName>${esc(seller.district)}</cbc:CitySubdivisionName><cbc:CityName>${esc(seller.city)}</cbc:CityName><cbc:PostalZone>${esc(seller.postalCode)}</cbc:PostalZone>` +
    `<cac:Country><cbc:IdentificationCode>SA</cbc:IdentificationCode></cac:Country></cac:PostalAddress>` +
    `<cac:PartyTaxScheme><cbc:CompanyID>${esc(seller.vatNumber)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` +
    `<cac:PartyLegalEntity><cbc:RegistrationName>${esc(seller.name)}</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>` +
    `<cac:AccountingCustomerParty></cac:AccountingCustomerParty>` +
    `<cac:PaymentMeans><cbc:PaymentMeansCode>${inv.paymentCode}</cbc:PaymentMeansCode>` +
    (inv.kind !== 'invoice' ? `<cbc:InstructionNote>${esc(inv.reason || 'إلغاء البيع Sale voided')}</cbc:InstructionNote>` : '') + `</cac:PaymentMeans>` +
    (a.allowance ? `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReason>خصم discount</cbc:AllowanceChargeReason>` +
      `${amt('Amount', a.allowance)}${vatCategory('TaxCategory')}</cac:AllowanceCharge>` : '') +
    (a.charge ? `<cac:AllowanceCharge><cbc:ChargeIndicator>true</cbc:ChargeIndicator><cbc:AllowanceChargeReasonCode>ZZZ</cbc:AllowanceChargeReasonCode><cbc:AllowanceChargeReason>تقريب rounding</cbc:AllowanceChargeReason>` +
      `${amt('Amount', a.charge)}${vatCategory('TaxCategory')}</cac:AllowanceCharge>` : '') +
    `<cac:TaxTotal>${amt('TaxAmount', a.vat)}</cac:TaxTotal>` +
    `<cac:TaxTotal>${amt('TaxAmount', a.vat)}<cac:TaxSubtotal>${amt('TaxableAmount', a.taxable)}${amt('TaxAmount', a.vat)}${vatCategory('TaxCategory')}</cac:TaxSubtotal></cac:TaxTotal>` +
    `<cac:LegalMonetaryTotal>${amt('LineExtensionAmount', a.net)}${amt('TaxExclusiveAmount', a.taxable)}${amt('TaxInclusiveAmount', a.inclusive)}` +
    `${amt('AllowanceTotalAmount', a.allowance)}${a.charge ? amt('ChargeTotalAmount', a.charge) : ''}${amt('PrepaidAmount', 0)}${a.rounding ? amt('PayableRoundingAmount', a.rounding) : ''}${amt('PayableAmount', a.total)}</cac:LegalMonetaryTotal>` +
    a.rows.map((r, i) =>
      `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="PCE">${r.qty}</cbc:InvoicedQuantity>${amt('LineExtensionAmount', r.net)}` +
      `<cac:TaxTotal>${amt('TaxAmount', r.vat)}${amt('RoundingAmount', r.gross)}</cac:TaxTotal>` +
      `<cac:Item><cbc:Name>${esc(r.name)}</cbc:Name>${vatCategory('ClassifiedTaxCategory')}</cac:Item>` +
      `<cac:Price>${amt('PriceAmount', r.unitNet)}</cac:Price></cac:InvoiceLine>`).join('');
  return { head, signatureRef, tail, date, time, amounts: a };
}

// the signed-properties text (see the note at the top): this exact text is hashed
const SIGNED_PROPS_FOR_HASH = (t: string, certHash: string, issuer: string, serial: string) => `<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties">
                                    <xades:SignedSignatureProperties>
                                        <xades:SigningTime>${t}</xades:SigningTime>
                                        <xades:SigningCertificate>
                                            <xades:Cert>
                                                <xades:CertDigest>
                                                    <ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
                                                    <ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${certHash}</ds:DigestValue>
                                                </xades:CertDigest>
                                                <xades:IssuerSerial>
                                                    <ds:X509IssuerName xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${issuer}</ds:X509IssuerName>
                                                    <ds:X509SerialNumber xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${serial}</ds:X509SerialNumber>
                                                </xades:IssuerSerial>
                                            </xades:Cert>
                                        </xades:SigningCertificate>
                                    </xades:SignedSignatureProperties>
                                </xades:SignedProperties>`;
// In the invoice the same text, with the same whitespace (ZATCA hashes the block as it stands in the invoice), only
// without the repeated ds namespace (the signature declares it) and with the empty DigestMethod written out in full.
// Checked against ZATCA's sandbox on 20 Dec 2026: any other whitespace is refused with "signed-properties-hashing".
const SIGNED_PROPS_IN_INVOICE = (t: string, certHash: string, issuer: string, serial: string) =>
  SIGNED_PROPS_FOR_HASH(t, certHash, issuer, serial)
    .replace(/ xmlns:ds="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#"/g, '')
    .replace(/<ds:DigestMethod ([^>]*)\/>/, '<ds:DigestMethod $1></ds:DigestMethod>');

function signatureExtension(invoiceHash: string, propsHash: string, signature: string, certB64: string, props: string) {
  return '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI><ext:ExtensionContent>' +
    '<sig:UBLDocumentSignatures xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2" xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2">' +
    '<sac:SignatureInformation><cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID><sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>' +
    '<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="signature"><ds:SignedInfo><ds:CanonicalizationMethod Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:CanonicalizationMethod>' +
    '<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod><ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>' +
    '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>not(//ancestor-or-self::ext:UBLExtensions)</ds:XPath></ds:Transform>' +
    '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>not(//ancestor-or-self::cac:Signature)</ds:XPath></ds:Transform>' +
    '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID=\'QR\'])</ds:XPath></ds:Transform>' +
    '<ds:Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>' +
    `<ds:DigestValue>${invoiceHash}</ds:DigestValue></ds:Reference><ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties">` +
    `<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod><ds:DigestValue>${propsHash}</ds:DigestValue></ds:Reference></ds:SignedInfo>` +
    `<ds:SignatureValue>${signature}</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>${certB64}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>` +
    `<ds:Object><xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">${props}</xades:QualifyingProperties></ds:Object></ds:Signature>` +
    '</sac:SignatureInformation></sig:UBLDocumentSignatures></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>';
}

/** The QR code's contents (TLV: tag, length, value), base64. Tags 1-9 as ZATCA lists them for simplified invoices. */
export function qrTlv(values: (string | Uint8Array)[]): string {
  const out: number[] = [];
  values.forEach((v, i) => {
    let b = typeof v === 'string' ? utf8(v) : v;
    if (b.length > 255 && typeof v === 'string') { // cut a long name on a character, never in the middle of one
      let s = v;
      while (utf8(s).length > 255) s = s.slice(0, -1);
      b = utf8(s);
    }
    out.push(i + 1, b.length, ...b);
  });
  return toBase64(Uint8Array.from(out));
}

export interface SignedInvoice { xml: string; hash: string; qr: string; total_h: number; vat_h: number }

/** Writes, hashes and signs one invoice. now is when it is signed (the sale's own time is inv.issuedAt). */
export function signInvoice(seller: Seller, unit: Unit, inv: InvoiceInput, now: Date = new Date()): SignedInvoice {
  const p = parts(seller, inv);
  // the hash leaves out the signature block, the signature reference and the QR (ZATCA's three transforms)
  const forHash = `<Invoice ${NS}>${p.head}${p.tail}</Invoice>`;
  const hashBytes = sha256(utf8(forHash));
  const hash = toBase64(hashBytes);
  const c = certInfo(unit.certB64);
  // ZATCA signs the invoice hash itself (ECDSA with SHA-256 over the 32 hash bytes)
  const signature = toBase64(secp256k1.sign(hashBytes, fromHex(unit.privateKeyHex), { prehash: true, format: 'der' }));
  const t = now.toISOString().slice(0, 19) + 'Z';
  const propsHash = toBase64(utf8(toHex(sha256(utf8(SIGNED_PROPS_FOR_HASH(t, c.hash, c.issuer, c.serial))))));
  // tag 3 is the invoice's own issue date and time (Riyadh), with no Z: ZATCA warns when it differs from KSA-25
  const qr = qrTlv([seller.name, seller.vatNumber, `${p.date}T${p.time}`, money(p.amounts.total), money(p.amounts.vat), hash,
    utf8(signature), c.publicKey, c.certSignature]);
  const qrRef = `<cac:AdditionalDocumentReference><cbc:ID>QR</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${qr}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`;
  const ext = signatureExtension(hash, propsHash, signature, unit.certB64.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''), SIGNED_PROPS_IN_INVOICE(t, c.hash, c.issuer, c.serial));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice ${NS}>${ext}${p.head}${qrRef}${p.signatureRef}${p.tail}</Invoice>`;
  return { xml, hash, qr, total_h: p.amounts.total, vat_h: p.amounts.vat };
}

/** The hash ZATCA would compute for a signed invoice: drops the three parts the transforms leave out. Used by the
 *  tests and by the WMS to check an invoice before reporting it. */
export function hashOfSigned(xml: string): string {
  const s = xml.replace(/^<\?xml[^>]*\?>\s*/, '')
    .replace(/<ext:UBLExtensions>[\s\S]*<\/ext:UBLExtensions>/, '')
    .replace(/<cac:AdditionalDocumentReference><cbc:ID>QR<\/cbc:ID>[\s\S]*?<\/cac:AdditionalDocumentReference>/, '')
    .replace(/<cac:Signature>[\s\S]*?<\/cac:Signature>/, '');
  return toBase64(sha256(utf8(s)));
}

/** A new key for an iPad (secp256k1, as ZATCA requires). random gives 32 random bytes. */
export function newPrivateKey(random: (n: number) => Uint8Array): string {
  for (;;) {
    const k = random(32);
    if (secp256k1.utils.isValidSecretKey(k)) return toHex(k);
  }
}
export const publicKeyOf = (privateKeyHex: string) => secp256k1.getPublicKey(fromHex(privateKeyHex), false);

// ── the certificate request (CSR) an iPad sends to ZATCA, through the WMS, to become an invoicing unit ──
// PKCS#10 written by hand (DER), with the fields ZATCA's onboarding asks for.
const derLen = (n: number) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]);
const der = (tag: number, content: Uint8Array | number[]) => Uint8Array.from([tag, ...derLen(content.length), ...content]);
const cat = (...xs: Uint8Array[]) => Uint8Array.from(xs.flatMap((x) => Array.from(x)));
const seq = (...xs: Uint8Array[]) => der(0x30, cat(...xs));
const set = (...xs: Uint8Array[]) => der(0x31, cat(...xs));
function oidBytes(o: string) {
  const n = o.split('.').map(Number);
  const out = [n[0] * 40 + n[1]];
  for (const v of n.slice(2)) {
    const b = [v & 0x7f];
    for (let x = Math.floor(v / 128); x > 0; x = Math.floor(x / 128)) b.unshift((x & 0x7f) | 0x80);
    out.push(...b);
  }
  return der(0x06, out);
}
const utf8Str = (s: string) => der(0x0c, utf8(s));
const printable = (s: string) => der(0x13, utf8(s));
const rdn = (o: string, value: Uint8Array) => set(seq(oidBytes(o), value));

export interface CsrInput {
  env: 'sandbox' | 'simulation' | 'production';
  commonName: string; // the unit's name, e.g. "EGS-Till-A-Malqa"
  branchName: string; // OU
  taxpayerName: string; // O
  vatNumber: string;
  serial: string; // 1-<solution>|2-<model or version>|3-<unique id of this iPad>
  address: string; // the branch's location
  industry: string;
}
const TEMPLATE = { sandbox: 'TSTZATCA-Code-Signing', simulation: 'PREZATCA-Code-Signing', production: 'ZATCA-Code-Signing' };

/** A PEM certificate request for this iPad's key. ZATCA's onboarding takes it base64-encoded. */
export function makeCsr(privateKeyHex: string, f: CsrInput): string {
  const pub = publicKeyOf(privateKeyHex);
  const spki = seq(seq(oidBytes('1.2.840.10045.2.1'), oidBytes('1.3.132.0.10')), der(0x03, [0, ...pub]));
  const subject = seq(rdn('2.5.4.6', printable('SA')), rdn('2.5.4.11', utf8Str(f.branchName)), rdn('2.5.4.10', utf8Str(f.taxpayerName)), rdn('2.5.4.3', utf8Str(f.commonName)));
  const dirName = seq(
    rdn('2.5.4.4', utf8Str(f.serial)), // SN
    rdn('0.9.2342.19200300.100.1.1', utf8Str(f.vatNumber)), // UID
    rdn('2.5.4.12', utf8Str('0100')), // title: simplified invoices only
    rdn('2.5.4.26', utf8Str(f.address)), // registeredAddress
    rdn('2.5.4.15', utf8Str(f.industry)), // businessCategory
  );
  const extensions = seq(
    seq(oidBytes('1.3.6.1.4.1.311.20.2'), der(0x04, utf8Str(TEMPLATE[f.env]))),
    seq(oidBytes('2.5.29.17'), der(0x04, seq(der(0xa4, dirName)))),
  );
  const attributes = der(0xa0, seq(oidBytes('1.2.840.113549.1.9.14'), set(extensions)));
  const info = seq(der(0x02, [0]), subject, spki, attributes);
  const sig = secp256k1.sign(info, fromHex(privateKeyHex), { prehash: true, format: 'der' });
  const csr = seq(info, seq(oidBytes('1.2.840.10045.4.3.2')), der(0x03, [0, ...sig]));
  return `-----BEGIN CERTIFICATE REQUEST-----\n${toBase64(csr).match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE REQUEST-----\n`;
}

// ── the till's invoices: one per sale, a credit note per void, chained on this iPad ──
/** What the iPad keeps about its link to ZATCA (the private key is in the keychain, not here). */
export interface ZatcaTill {
  terminalId: number; env: string;
  status: 'COMPLIANCE' | 'READY'; // COMPLIANCE: linked, ZATCA's checks not passed yet; READY: signs every sale
  cert: string; // the certificate it signs with (base64 body)
  icv: number; // the counter of the last invoice signed (0 before the first)
  pih: string; // the hash of the last invoice signed (FIRST_PIH before the first)
  // the last document signed, kept with the chain in the same write until it is safely in the outbox, so a till
  // closed between the two never loses a document the chain already points at
  pending?: PosInvoice | null;
}
/** A signed invoice or credit note, as POST /api/pos/sync takes it. */
export interface PosInvoice { uuid: string; kind: 'invoice' | 'credit' | 'debit'; number: string; icv: number; hash: string; xml: string; order_uuid: string | null;
  env?: string; // the ZATCA environment it was signed for
  replaces?: string } // the id of the invoice ZATCA refused, when this one is issued in its place
/** Printed on the receipt: the QR and the VAT as the invoice states it. */
export interface InvoiceMark { number: string; qr: string; vat_h: number; total_h: number }

/** An item's name as ZATCA wants it on an invoice: in Arabic, at least three letters, not only a number. The English
 *  name is added after it; an item with no Arabic name gets the Arabic word for "item" in front. */
export function zatcaName(ar: string | null | undefined, en: string | null | undefined): string {
  const a = (ar ?? '').trim();
  const e = (en ?? '').trim();
  const name = /[\u0621-\u064A]/.test(a) ? (e && e !== a ? `${a} ${e}` : a) : `صنف ${e || a}`.trim();
  return name.length < 3 ? `صنف ${name}` : name;
}
/** Where a till's chain of invoices goes on when it is linked (again): its counter never starts over. The highest of what
 *  this iPad kept from its earlier link and the last invoice the server has; a till with none starts at zero. */
export function chainStart(...known: ({ icv: number; pih: string } | null | undefined)[]): { icv: number; pih: string } {
  return known.reduce<{ icv: number; pih: string }>((best, k) => (k && k.icv > best.icv ? { icv: k.icv, pih: k.pih } : best), { icv: 0, pih: FIRST_PIH });
}
/** Minutes this iPad's clock is off from the server's (0 when within two): the time on an invoice must be right. */
export function clockOffMin(serverTime: string | undefined, nowMs: number): number {
  const off = serverTime ? (nowMs - Date.parse(serverTime)) / 60_000 : 0;
  return Math.abs(off) > 2 ? Math.round(off) : 0;
}

/** The order's lines as invoice lines: the add-ons are part of the item (named after it), so the unit price is the item's
 *  price plus its add-ons, as the order line's total is. */
export const invoiceLines = (o: PosOrder): InvoiceLine[] =>
  o.lines.map((l) => {
    const adds = l.addons ?? [];
    const extra = adds.length ? ` + ${adds.map((a) => zatcaName(a.name_ar, a.name)).join('، ')}` : '';
    return { name: `${zatcaName(l.name_ar, l.name_en)}${l.size ? ` (${l.size})` : ''}${extra}`.slice(0, 1000), qty: l.qty, unitPriceH: l.unit_price_h + adds.reduce((s, a) => s + a.price_h, 0) };
  });
/** 48 when any of it was paid by card, else 10 (cash). */
export const paymentCodeOf = (o: PosOrder): '10' | '48' => (o.payments.some((p) => p.method === 'CARD') ? '48' : '10');

/** Signs the next document of this till and moves its chain on. The caller saves next before anything else. */
export function signNext(seller: Seller, unit: Unit, state: ZatcaTill, d: {
  kind: PosInvoice['kind']; number: string; uuid: string; issuedAt: string; lines: InvoiceLine[]; paymentCode: '10' | '48';
  creditFor?: string; reason?: string; orderUuid?: string | null; now?: Date; discountH?: number; replaces?: string;
}): { invoice: PosInvoice; mark: InvoiceMark; next: ZatcaTill } {
  if (!d.lines.length) throw new Error('An invoice needs at least one line');
  const icv = state.icv + 1;
  const s = signInvoice(seller, unit, { kind: d.kind, number: d.number, uuid: d.uuid, icv, pih: state.pih, issuedAt: d.issuedAt,
    lines: d.lines, paymentCode: d.paymentCode, creditFor: d.creditFor, reason: d.reason, discountH: d.discountH }, d.now);
  return {
    invoice: { uuid: d.uuid, kind: d.kind, number: d.number, icv, hash: s.hash, xml: s.xml, order_uuid: d.orderUuid ?? null, ...(state.env ? { env: state.env } : {}), ...(d.replaces ? { replaces: d.replaces } : {}) },
    mark: { number: d.number, qr: s.qr, vat_h: s.vat_h, total_h: s.total_h },
    next: { ...state, icv, pih: s.hash },
  };
}

/** The test documents ZATCA checks before it issues the till's own certificate: a simplified invoice, a credit
 *  note and a debit note, signed with the compliance certificate. They are not sales and are not kept. */
export function onboardingDocs(seller: Seller, unit: Unit, now: Date, id: () => string): PosInvoice[] {
  const lines = [{ name: 'صنف تجريبي Test item', qty: 1, unitPriceH: 1150 }];
  let st: ZatcaTill = { terminalId: 0, env: '', status: 'COMPLIANCE', cert: unit.certB64, icv: 0, pih: FIRST_PIH };
  const out: PosInvoice[] = [];
  for (const kind of ['invoice', 'credit', 'debit'] as const) {
    const r = signNext(seller, unit, st, { kind, number: `TEST-${kind.toUpperCase()}-1`, uuid: id(), issuedAt: now.toISOString(), lines, paymentCode: '10',
      creditFor: kind === 'invoice' ? undefined : 'TEST-INVOICE-1', reason: kind === 'invoice' ? undefined : 'Onboarding check', now });
    out.push(r.invoice);
    st = r.next;
  }
  return out;
}
