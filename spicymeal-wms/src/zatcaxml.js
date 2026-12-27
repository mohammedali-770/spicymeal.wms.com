'use strict';
// ZATCA e-invoicing (phase 2): the full tax invoice the ERP itself writes and signs, for a company (business to business).
// The tills write their own simplified invoices on the iPad (mobile/src/lib/zatca-core.ts); this file follows the same
// layout, because ZATCA hashes the text exactly as it stands: no spaces between elements, attributes in canonical order.
//   • newKey, makeCsr: the ERP's own invoicing unit (its key stays on the server) and the request ZATCA certifies.
//   • amounts, writeInvoice: one tax invoice, credit note or debit note (UBL 2.1), hashed, signed, with its QR code.
// No database and no network here: src/einvoice.js keeps the documents and talks to ZATCA.
const crypto = require('node:crypto');

const sha = (t) => crypto.createHash('sha256').update(t);
const hexB64 = (t) => Buffer.from(sha(t).digest('hex')).toString('base64'); // ZATCA's form for some digests: base64 of the hex text
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#xD;');
const money = (h) => (h / 100).toFixed(2);
const ARABIC = /[\u0621-\u064A]/;
/** The previous-invoice hash of a unit's first invoice (fixed by ZATCA). */
const FIRST_PIH = hexB64('0');
const VAT_BP = 1500; // the only rate ZATCA is sent from here (15%)

// ───────────────────────── DER, for the certificate request and the certificate ─────────────────────────
const der = (tag, ...parts) => {
  const c = Buffer.concat(parts.map((p) => Buffer.from(p))), n = c.length;
  return Buffer.concat([Buffer.from([tag, ...(n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255])]), c]);
};
const seq = (...x) => der(0x30, ...x), set = (...x) => der(0x31, ...x), utf8 = (s) => der(0x0c, Buffer.from(String(s)));
function oid(o) {
  const n = o.split('.').map(Number), out = [n[0] * 40 + n[1]];
  for (const v of n.slice(2)) { const b = [v & 0x7f]; for (let x = Math.floor(v / 128); x > 0; x = Math.floor(x / 128)) b.unshift((x & 0x7f) | 0x80); out.push(...b); }
  return der(0x06, out);
}
const rdn = (o, v) => set(seq(oid(o), v));
/** Splits a DER value into the values inside it. */
function inside(b) {
  const out = [];
  const head = (at) => { let len = b[at + 1], h = 2; if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = (len << 8) | b[at + 2 + i]; h += n; } return { h, len }; };
  const top = head(0);
  for (let p = top.h; p < top.h + top.len;) { const { h, len } = head(p); out.push({ tag: b[p], body: b.subarray(p + h, p + h + len), all: b.subarray(p, p + h + len) }); p += h + len; }
  return out;
}

const newKey = () => crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const TEMPLATE = { sandbox: 'TSTZATCA-Code-Signing', simulation: 'PREZATCA-Code-Signing', production: 'ZATCA-Code-Signing' };
/** The certificate request of the ERP's own unit. title '1000': full tax invoices only. */
function makeCsr(keyPem, f) {
  const spki = crypto.createPublicKey(keyPem).export({ type: 'spki', format: 'der' });
  const subject = seq(rdn('2.5.4.6', der(0x13, Buffer.from('SA'))), rdn('2.5.4.11', utf8(f.unit)), rdn('2.5.4.10', utf8(f.taxpayer)), rdn('2.5.4.3', utf8(f.commonName)));
  const names = seq(rdn('2.5.4.4', utf8(f.serial)), rdn('0.9.2342.19200300.100.1.1', utf8(f.vatNumber)), rdn('2.5.4.12', utf8('1000')), rdn('2.5.4.26', utf8(f.address)), rdn('2.5.4.15', utf8(f.industry)));
  const ext = seq(seq(oid('1.3.6.1.4.1.311.20.2'), der(0x04, utf8(TEMPLATE[f.env]))), seq(oid('2.5.29.17'), der(0x04, seq(der(0xa4, names)))));
  const info = seq(der(0x02, [0]), subject, spki, der(0xa0, seq(oid('1.2.840.113549.1.9.14'), set(ext))));
  const csr = seq(info, seq(oid('1.2.840.10045.4.3.2')), der(0x03, [0], crypto.sign('sha256', info, keyPem)));
  return `-----BEGIN CERTIFICATE REQUEST-----\n${csr.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE REQUEST-----\n`;
}
const OIDS = Object.entries({ '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.7': 'L', '2.5.4.8': 'ST', '0.9.2342.19200300.100.1.25': 'DC', '2.5.4.5': 'SERIALNUMBER' }).map(([o, n]) => [oid(o), n]);
/** What the signature and the QR need from the certificate ZATCA issued (its base64 body). */
function certInfo(cert) {
  const text = cert.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''), b = Buffer.from(text, 'base64');
  const [tbs, , sig] = inside(b);
  let f = inside(tbs.all);
  if (f[0].tag === 0xa0) f = f.slice(1); // version
  const [serial, , issuer, , , spki] = f;
  const names = inside(issuer.all).map((r) => { const [type, value] = inside(inside(r.all)[0].all); return `${OIDS.find(([o]) => o.equals(type.all))?.[1] || 'OID'}=${value.body.toString('utf8')}`; });
  return { text, hash: hexB64(text), issuer: names.reverse().join(', '), serial: BigInt(`0x${serial.body.toString('hex')}`).toString(10), publicKey: spki.all, signature: sig.body.subarray(1) };
}

// ───────────────────────── the invoice ─────────────────────────
/** The invoice's totals, as ZATCA checks them: VAT is the taxable amount x 15%, rounded. What is asked for (payable_h) can
 *  differ by a few halalas (a price that has VAT inside, the last part of a credit): that goes on as rounding. */
function amounts(d) {
  const net = d.lines.reduce((s, l) => s + l.net_h, 0), allowance = d.allowance_h || 0, charge = d.charge_h || 0;
  const taxable = net - allowance + charge, vat = Math.round((taxable * VAT_BP) / 10000), inclusive = taxable + vat, payable = d.payable_h ?? inclusive;
  return { net, allowance, charge, taxable, vat, inclusive, payable, rounding: payable - inclusive };
}
/** An item's name as ZATCA wants it: in Arabic (another language may follow), at least three letters. */
function itemName(name, nameAr) {
  const n = String(name || '').trim(), out = ARABIC.test(n) ? n : ARABIC.test(nameAr || '') ? `${nameAr} ${n}` : `صنف ${n}`.trim();
  return (out.length < 3 ? `صنف ${out}` : out).slice(0, 1000);
}
const riyadh = (iso) => { const t = new Date(Date.parse(iso) + 3 * 3600e3).toISOString(); return { date: t.slice(0, 10), time: t.slice(11, 19) }; };

const NS = 'xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"';
const el = (tag, v) => (v === undefined || v === null || v === '' ? '' : `<cbc:${tag}>${esc(v)}</cbc:${tag}>`);
const amt = (tag, h) => `<cbc:${tag} currencyID="SAR">${money(h)}</cbc:${tag}>`;
const category = (tag) => { const t = tag === 'TaxCategory'; return `<cac:${tag}><cbc:ID${t ? ' schemeAgencyID="6" schemeID="UN/ECE 5305"' : ''}>S</cbc:ID><cbc:Percent>15.00</cbc:Percent><cac:TaxScheme><cbc:ID${t ? ' schemeAgencyID="6" schemeID="UN/ECE 5153"' : ''}>VAT</cbc:ID></cac:TaxScheme></cac:${tag}>`; };
const party = (p) => '<cac:Party>'
  + (p.idNo ? `<cac:PartyIdentification><cbc:ID schemeID="${p.idType}">${esc(p.idNo)}</cbc:ID></cac:PartyIdentification>` : '')
  + `<cac:PostalAddress>${el('StreetName', p.street)}${el('BuildingNumber', p.building)}${el('CitySubdivisionName', p.district)}${el('CityName', p.city)}${el('PostalZone', p.postalCode)}<cac:Country><cbc:IdentificationCode>SA</cbc:IdentificationCode></cac:Country></cac:PostalAddress>`
  + `<cac:PartyTaxScheme>${el('CompanyID', p.vatNumber)}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme><cac:PartyLegalEntity>${el('RegistrationName', p.name)}</cac:PartyLegalEntity></cac:Party>`;
const adjust = (charge, h, rounding) => (h ? `<cac:AllowanceCharge><cbc:ChargeIndicator>${charge}</cbc:ChargeIndicator>${charge ? '<cbc:AllowanceChargeReasonCode>ZZZ</cbc:AllowanceChargeReasonCode><cbc:AllowanceChargeReason>تقريب rounding</cbc:AllowanceChargeReason>' : `<cbc:AllowanceChargeReason>${rounding ? 'تقريب rounding' : 'خصم discount'}</cbc:AllowanceChargeReason>`}${amt('Amount', h)}${category('TaxCategory')}</cac:AllowanceCharge>` : '');

// The signed-properties text: ZATCA hashes the block exactly as it stands (these spaces), with the ds namespace repeated.
const PROPS = (t, c) => `<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties">
                                    <xades:SignedSignatureProperties>
                                        <xades:SigningTime>${t}</xades:SigningTime>
                                        <xades:SigningCertificate>
                                            <xades:Cert>
                                                <xades:CertDigest>
                                                    <ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
                                                    <ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${c.hash}</ds:DigestValue>
                                                </xades:CertDigest>
                                                <xades:IssuerSerial>
                                                    <ds:X509IssuerName xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${c.issuer}</ds:X509IssuerName>
                                                    <ds:X509SerialNumber xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${c.serial}</ds:X509SerialNumber>
                                                </xades:IssuerSerial>
                                            </xades:Cert>
                                        </xades:SigningCertificate>
                                    </xades:SignedSignatureProperties>
                                </xades:SignedProperties>`;
const transform = (algo, xpath) => `<ds:Transform Algorithm="${algo}">${xpath ? `<ds:XPath>not(//ancestor-or-self::${xpath})</ds:XPath>` : ''}</ds:Transform>`;
const XPATH = 'http://www.w3.org/TR/1999/REC-xpath-19991116', C14N = 'http://www.w3.org/2006/12/xml-c14n11', SHA256 = '<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>';
function signatureBlock(hash, signature, c, t) {
  const text = PROPS(t, c);
  const inInvoice = text.replace(/ xmlns:ds="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#"/g, '').replace(/<ds:DigestMethod ([^>]*)\/>/, '<ds:DigestMethod $1></ds:DigestMethod>');
  return '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI><ext:ExtensionContent>'
    + '<sig:UBLDocumentSignatures xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2" xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2">'
    + '<sac:SignatureInformation><cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID><sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>'
    + `<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="signature"><ds:SignedInfo><ds:CanonicalizationMethod Algorithm="${C14N}"></ds:CanonicalizationMethod>`
    + '<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod><ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>'
    + transform(XPATH, 'ext:UBLExtensions') + transform(XPATH, 'cac:Signature') + transform(XPATH, "cac:AdditionalDocumentReference[cbc:ID='QR']") + transform(C14N)
    + `</ds:Transforms>${SHA256}<ds:DigestValue>${hash}</ds:DigestValue></ds:Reference><ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties">`
    + `${SHA256}<ds:DigestValue>${hexB64(text)}</ds:DigestValue></ds:Reference></ds:SignedInfo><ds:SignatureValue>${signature}</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>${c.text}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>`
    + `<ds:Object><xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">${inInvoice}</xades:QualifyingProperties></ds:Object></ds:Signature>`
    + '</sac:SignatureInformation></sig:UBLDocumentSignatures></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>';
}
/** The QR code's contents (tag, length, value), base64. */
function qrTlv(values) {
  return Buffer.concat(values.map((v, i) => {
    let b = Buffer.isBuffer(v) ? v : Buffer.from(v);
    while (b.length > 255) { v = v.slice(0, -1); b = Buffer.from(v); } // a long name is cut on a character
    return Buffer.concat([Buffer.from([i + 1, b.length]), b]);
  })).toString('base64');
}

const CODE = { INVOICE: '388', CREDIT: '381', DEBIT: '383' };
/** Writes, hashes and signs one full tax invoice (or its credit or debit note).
 *  d: { kind, number, uuid, icv, pih, issuedAt, supplyDate, seller, buyer, lines: [{ name, qty, price_h, net_h, vat_h }],
 *       allowance_h, charge_h, payable_h, paymentCode, creditFor, reason }
 *  seller, buyer: { name, vatNumber, idType, idNo, street, building, district, city, postalCode } */
function writeInvoice(d, { key, cert }, signedAt = new Date()) {
  const a = amounts(d), at = riyadh(d.issuedAt), note = d.kind !== 'INVOICE';
  const head = `<cbc:ProfileID>reporting:1.0</cbc:ProfileID>${el('ID', d.number)}${el('UUID', d.uuid)}${el('IssueDate', at.date)}${el('IssueTime', at.time)}<cbc:InvoiceTypeCode name="0100000">${CODE[d.kind]}</cbc:InvoiceTypeCode>`
    + '<cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode><cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>'
    + (note ? `<cac:BillingReference><cac:InvoiceDocumentReference>${el('ID', d.creditFor)}</cac:InvoiceDocumentReference></cac:BillingReference>` : '')
    + `<cac:AdditionalDocumentReference><cbc:ID>ICV</cbc:ID><cbc:UUID>${d.icv}</cbc:UUID></cac:AdditionalDocumentReference>`
    + `<cac:AdditionalDocumentReference><cbc:ID>PIH</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${d.pih}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`;
  const tail = `<cac:AccountingSupplierParty>${party(d.seller)}</cac:AccountingSupplierParty><cac:AccountingCustomerParty>${party(d.buyer)}</cac:AccountingCustomerParty>`
    + `<cac:Delivery>${el('ActualDeliveryDate', d.supplyDate)}</cac:Delivery>`
    + `<cac:PaymentMeans>${el('PaymentMeansCode', d.paymentCode || '30')}${note ? el('InstructionNote', d.reason || 'تصحيح correction') : ''}</cac:PaymentMeans>`
    + adjust(false, a.allowance, d.rounding_only) + adjust(true, a.charge)
    + `<cac:TaxTotal>${amt('TaxAmount', a.vat)}</cac:TaxTotal><cac:TaxTotal>${amt('TaxAmount', a.vat)}<cac:TaxSubtotal>${amt('TaxableAmount', a.taxable)}${amt('TaxAmount', a.vat)}${category('TaxCategory')}</cac:TaxSubtotal></cac:TaxTotal>`
    + `<cac:LegalMonetaryTotal>${amt('LineExtensionAmount', a.net)}${amt('TaxExclusiveAmount', a.taxable)}${amt('TaxInclusiveAmount', a.inclusive)}${amt('AllowanceTotalAmount', a.allowance)}${a.charge ? amt('ChargeTotalAmount', a.charge) : ''}${amt('PrepaidAmount', 0)}${a.rounding ? amt('PayableRoundingAmount', a.rounding) : ''}${amt('PayableAmount', a.payable)}</cac:LegalMonetaryTotal>`
    + d.lines.map((l, i) => `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="PCE">${l.qty}</cbc:InvoicedQuantity>${amt('LineExtensionAmount', l.net_h)}<cac:TaxTotal>${amt('TaxAmount', l.vat_h)}${amt('RoundingAmount', l.net_h + l.vat_h)}</cac:TaxTotal>`
      + `<cac:Item>${el('Name', l.name)}${category('ClassifiedTaxCategory')}</cac:Item><cac:Price>${amt('PriceAmount', l.price_h)}</cac:Price></cac:InvoiceLine>`).join('');
  const digest = sha(`<Invoice ${NS}>${head}${tail}</Invoice>`).digest(), hash = digest.toString('base64');
  const c = certInfo(cert), signature = crypto.sign('sha256', digest, key).toString('base64');
  const qr = qrTlv([d.seller.name, d.seller.vatNumber, `${at.date}T${at.time}`, money(a.payable), money(a.vat), hash, signature, c.publicKey, c.signature]);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice ${NS}>${signatureBlock(hash, signature, c, `${signedAt.toISOString().slice(0, 19)}Z`)}${head}`
    + `<cac:AdditionalDocumentReference><cbc:ID>QR</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${qr}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>`
    + `<cac:Signature><cbc:ID>urn:oasis:names:specification:ubl:signature:Invoice</cbc:ID><cbc:SignatureMethod>urn:oasis:names:specification:ubl:dsig:enveloped:xades</cbc:SignatureMethod></cac:Signature>${tail}</Invoice>`;
  return { xml, hash, qr, ...a };
}
/** The QR code inside a stamped invoice ZATCA sent back. */
const qrOf = (xml) => /<cbc:ID>QR<\/cbc:ID>\s*<cac:Attachment>\s*<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)</.exec(xml)?.[1].trim() || null;

module.exports = { ARABIC, FIRST_PIH, VAT_BP, newKey, makeCsr, certInfo, amounts, itemName, writeInvoice, qrOf, riyadh, esc, money };
