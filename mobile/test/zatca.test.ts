// ZATCA e-invoicing on the till (src/lib/zatca-core.ts): the invoice XML, its hash, the signature, the QR code and
// the certificate details, checked with node's own crypto. The certificate below is a throwaway self-signed TEST one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify, X509Certificate } from 'node:crypto';
import { amounts, certInfo, FIRST_PIH, fromBase64, hashOfSigned, qrTlv, riyadhParts, signInvoice, type InvoiceInput, type Seller } from '../src/lib/zatca-core.ts';

const CERT = 'MIICDDCCAbGgAwIBAgIHPAAAAEGhsjAKBggqhkjOPQQDAjBjMRUwEwYKCZImiZPyLGQBGRYFbG9jYWwxEzARBgoJkiaJk/IsZAEZFgNnb3YxFzAVBgoJkiaJk/IsZAEZFgdleHRnYXp0MRwwGgYDVQQDDBNUU1pFSU5WT0lDRS1TdWJDQS0xMB4XDTI2MTIyMDEyMTU1MFoXDTM2MTIxNzEyMTU1MFowYzEVMBMGCgmSJomT8ixkARkWBWxvY2FsMRMwEQYKCZImiZPyLGQBGRYDZ292MRcwFQYKCZImiZPyLGQBGRYHZXh0Z2F6dDEcMBoGA1UEAwwTVFNaRUlOVk9JQ0UtU3ViQ0EtMTBWMBAGByqGSM49AgEGBSuBBAAKA0IABGCkwRfZISsBuE6EDKWSoMXpdLGtDR5k4Xyjr1srONK8qSOb1WmdHghNTofvLKZJEWrP0u/9ztwE0psCTv8Bt6ujUzBRMB0GA1UdDgQWBBT6xql6l9VW8FuRgjj6dUxZIaJ0xDAfBgNVHSMEGDAWgBT6xql6l9VW8FuRgjj6dUxZIaJ0xDAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0kAMEYCIQD6CkIV/mVoTxUlOqxqDHPPU+Fhl0WUt+7wnwvDRqQSOwIhAKA/3OLQ7CbHNfee9qbp5nHnHAn90fLcsrbaH4jqy1UC';
const KEY = '7183e7d17d10b12916794d92494949a272f66082e4b90f6284589a7cce3e8517';
const seller: Seller = { vatNumber: '399999999900003', crn: '1010010000', name: 'TEST شركة الذوق الأول', street: 'TEST Street', building: '1234', district: 'TEST District', city: 'Riyadh', postalCode: '12345' };
const sale: InvoiceInput = {
  kind: 'invoice', number: 'A12', uuid: '3cf5ee18-ee25-44ea-a444-2c37ba7f28be', icv: 1, pih: FIRST_PIH, issuedAt: '2026-12-20T11:37:05.000Z',
  lines: [{ name: 'TEST Shawarma <Large> & co', qty: 2, unitPriceH: 1500 }, { name: 'TEST Cola', qty: 3, unitPriceH: 300 }], paymentCode: '10',
};
const pem = (b64: string) => `-----BEGIN CERTIFICATE-----\n${b64.match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----`;

test('the first previous-invoice hash is the one ZATCA fixes', () => {
  assert.equal(Buffer.from(FIRST_PIH, 'base64').toString(), createHash('sha256').update('0').digest('hex'));
});

test('VAT inside the prices: lines and totals add up to the halala', () => {
  const a = amounts(sale.lines);
  assert.equal(a.total, 3900);
  assert.equal(a.taxable + a.vat + a.rounding, a.total);
  assert.deepEqual(a.rows.map((r) => [r.unitNet, r.net, r.vat]), [[1304, 2608, 392], [261, 783, 117]]);
});

test('Riyadh date and time on the invoice', () => {
  assert.deepEqual(riyadhParts('2026-12-20T22:05:09.000Z'), { date: '2026-12-21', time: '01:05:09' });
});

test('the certificate details match what node reads from it', () => {
  const c = certInfo(CERT);
  const x = new X509Certificate(pem(CERT));
  assert.equal(c.serial, BigInt('0x' + x.serialNumber).toString(10));
  assert.equal(c.issuer, x.issuer.split('\n').reverse().join(', '));
  assert.equal(c.issuer, 'CN=TSZEINVOICE-SubCA-1, DC=extgazt, DC=gov, DC=local');
  assert.deepEqual(Buffer.from(c.publicKey), x.publicKey.export({ type: 'spki', format: 'der' }));
  assert.equal(c.endsAt, new Date(x.validTo).toISOString());
  assert.equal(c.hash, Buffer.from(createHash('sha256').update(CERT).digest('hex')).toString('base64'));
});

test('a signed invoice: its hash, signature and QR check out', () => {
  const s = signInvoice(seller, { certB64: CERT, privateKeyHex: KEY }, sale, new Date('2026-12-20T11:37:06Z'));
  assert.equal(hashOfSigned(s.xml), s.hash, 'the hash ZATCA computes from the XML sent');
  assert.match(s.xml, /<cbc:InvoiceTypeCode name="0200000">388<\/cbc:InvoiceTypeCode>/);
  assert.match(s.xml, /TEST Shawarma &lt;Large&gt; &amp; co/);
  assert.match(s.xml, /<cbc:IssueDate>2026-12-20<\/cbc:IssueDate><cbc:IssueTime>14:37:05<\/cbc:IssueTime>/);
  assert.match(s.xml, /<cbc:TaxInclusiveAmount currencyID="SAR">39.00<\/cbc:TaxInclusiveAmount>/);
  const body = s.xml.replace(/^<\?xml[^>]*\?>\n/, '');
  assert.ok(!/>\s+</.test(body.split('<ext:UBLExtensions>')[0] + body.split('</ext:UBLExtensions>')[1]), 'no whitespace between elements outside the signature block');
  const sig = s.xml.match(/<ds:SignatureValue>([^<]+)</)![1];
  const pub = createPublicKey(pem(CERT));
  assert.ok(verify('sha256', Buffer.from(s.hash, 'base64'), pub, Buffer.from(sig, 'base64')), 'signature over the invoice hash');
  // QR: nine tags in order
  const q = fromBase64(s.qr);
  const tags: Buffer[] = [];
  for (let i = 0; i < q.length;) { assert.equal(q[i], tags.length + 1); tags.push(Buffer.from(q.subarray(i + 2, i + 2 + q[i + 1]))); i += 2 + q[i + 1]; }
  assert.equal(tags.length, 9);
  assert.equal(tags[0].toString(), seller.name);
  assert.equal(tags[1].toString(), seller.vatNumber);
  assert.equal(tags[2].toString(), '2026-12-20T14:37:05');
  assert.equal(tags[3].toString(), '39.00');
  assert.equal(tags[4].toString(), '5.09');
  assert.equal(tags[5].toString(), s.hash);
  assert.equal(tags[6].toString(), sig);
  assert.ok(s.xml.includes(`<cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${s.qr}</cbc:EmbeddedDocumentBinaryObject>`));
});

test('a credit note for a voided sale points at its invoice and says why', () => {
  const s = signInvoice(seller, { certB64: CERT, privateKeyHex: KEY }, { ...sale, kind: 'credit', number: 'A12-V', icv: 2, pih: 'x', creditFor: 'A12', reason: 'Customer left' });
  assert.match(s.xml, /name="0200000">381</);
  assert.match(s.xml, /<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>A12<\/cbc:ID>/);
  assert.match(s.xml, /<cbc:InstructionNote>Customer left<\/cbc:InstructionNote>/);
  assert.equal(hashOfSigned(s.xml), s.hash);
});

test('a long seller name is cut on a whole character in the QR', () => {
  const q = fromBase64(qrTlv(['ش'.repeat(200)]));
  assert.equal(q[1], 254);
  assert.equal(Buffer.from(q.subarray(2)).toString(), 'ش'.repeat(127));
});

test('the certificate request is valid PKCS#10 with the fields ZATCA reads', async () => {
  const { makeCsr } = await import('../src/lib/zatca-core.ts');
  const { execFileSync } = await import('node:child_process');
  const csr = makeCsr(KEY, { env: 'sandbox', commonName: 'TEST-EGS-A', branchName: 'TEST Malqa', taxpayerName: 'TEST First Taste', vatNumber: '399999999900003',
    serial: '1-SpicyMeal|2-POS1|3-3cf5ee18-ee25-44ea-a444-2c37ba7f28be', address: 'TEST Riyadh', industry: 'Restaurant' });
  const out = execFileSync('openssl', ['req', '-verify', '-noout', '-text'], { input: csr }).toString();
  assert.match(out, /Subject: C\s?=\s?SA, OU\s?=\s?TEST Malqa, O\s?=\s?TEST First Taste, CN\s?=\s?TEST-EGS-A/);
  assert.match(out, /TSTZATCA-Code-Signing/);
  assert.match(out, /399999999900003/);
  assert.match(out, /1-SpicyMeal\|2-POS1\|3-3cf5ee18/);
});

// ── the till's invoices ──
test('each sale is chained: counter +1, the next invoice points at the previous hash', async () => {
  const { signNext, invoiceLines, paymentCodeOf } = await import('../src/lib/zatca-core.ts');
  const order = {
    uuid: '11111111-1111-4111-8111-111111111111', seq: 12, cashier_id: 1, shift_uuid: null, order_type: 'PICKUP' as const, status: 'PAID' as const,
    created_at: '2026-12-20T11:37:00.000Z', customer_name: null, customer_phone: null, note: null,
    lines: [{ menu_item_id: 'M1', price_id: 'P1', name_en: 'TEST Shawarma', name_ar: null, size: 'Large', qty: 2, unit_price_h: 1500, addons: [], total_h: 3000 }],
    subtotal_h: 3000, discount_h: 0, total_h: 3000, vat_h: 391, payments: [{ method: 'CARD' as const, brand: 'Mada', amount_h: 3000, reference: null }],
  };
  assert.deepEqual(invoiceLines(order), [{ name: 'صنف TEST Shawarma (Large)', qty: 2, unitPriceH: 1500 }]);
  assert.equal(paymentCodeOf(order), '48');
  const unit = { certB64: CERT, privateKeyHex: KEY };
  const st0 = { terminalId: 1, env: 'sandbox', status: 'READY' as const, cert: CERT, icv: 0, pih: FIRST_PIH };
  const a = signNext(seller, unit, st0, { kind: 'invoice', number: 'A12', uuid: '22222222-2222-4222-8222-222222222222', issuedAt: order.created_at,
    lines: invoiceLines(order), paymentCode: '48', orderUuid: order.uuid });
  assert.equal(a.invoice.icv, 1);
  assert.equal(a.next.icv, 1);
  assert.equal(a.next.pih, a.invoice.hash);
  assert.equal(a.invoice.order_uuid, order.uuid);
  assert.equal(a.mark.total_h, 3000);
  assert.equal(hashOfSigned(a.invoice.xml), a.invoice.hash);
  const b = signNext(seller, unit, a.next, { kind: 'credit', number: 'A12-V', uuid: '33333333-3333-4333-8333-333333333333', issuedAt: order.created_at,
    lines: invoiceLines(order), paymentCode: '48', creditFor: 'A12', reason: 'TEST wrong order' });
  assert.equal(b.invoice.icv, 2);
  assert.ok(b.invoice.xml.includes(`<cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${a.invoice.hash}</cbc:EmbeddedDocumentBinaryObject>`));
  assert.ok(b.invoice.xml.includes('>381</cbc:InvoiceTypeCode>'));
  assert.ok(b.invoice.xml.includes('<cbc:ID>A12</cbc:ID></cac:InvoiceDocumentReference>'));
  assert.throws(() => signNext(seller, unit, st0, { kind: 'invoice', number: 'X', uuid: 'x', issuedAt: order.created_at, lines: [], paymentCode: '10' }));
});

test('onboarding: an invoice, a credit note and a debit note, each signed and verifiable', async () => {
  const { onboardingDocs } = await import('../src/lib/zatca-core.ts');
  let n = 0;
  const docs = onboardingDocs(seller, { certB64: CERT, privateKeyHex: KEY }, new Date('2026-12-20T10:00:00Z'), () => `4444444${++n}-4444-4444-8444-444444444444`);
  assert.deepEqual(docs.map((d) => [d.kind, d.icv]), [['invoice', 1], ['credit', 2], ['debit', 3]]);
  assert.deepEqual(docs.map((d) => d.xml.match(/>(\d{3})<\/cbc:InvoiceTypeCode>/)![1]), ['388', '381', '383']);
  const pub = createPublicKey(new X509Certificate(pem(CERT)).publicKey.export({ type: 'spki', format: 'pem' }));
  for (const d of docs) {
    assert.equal(hashOfSigned(d.xml), d.hash);
    const sig = d.xml.match(/<ds:SignatureValue>([^<]+)</)![1];
    assert.ok(verify('sha256', Buffer.from(d.hash, 'base64'), pub, Buffer.from(sig, 'base64')));
  }
});

test('the signed properties in the invoice keep the exact whitespace that is hashed (ZATCA re-hashes them as they stand)', () => {
  const s = signInvoice(seller, { certB64: CERT, privateKeyHex: KEY }, sale, new Date('2026-12-20T12:00:00Z'));
  const block = s.xml.match(/<xades:SignedProperties[\s\S]*?<\/xades:SignedProperties>/)![0];
  const forHash = block.replace(/<ds:(DigestValue|X509IssuerName|X509SerialNumber)>/g, '<ds:$1 xmlns:ds="http://www.w3.org/2000/09/xmldsig#">')
    .replace(/<ds:DigestMethod ([^>]*)><\/ds:DigestMethod>/, '<ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" $1/>');
  const digest = s.xml.match(/URI="#xadesSignedProperties"><ds:DigestMethod[^>]*><\/ds:DigestMethod><ds:DigestValue>([^<]+)</)![1];
  assert.equal(Buffer.from(createHash('sha256').update(forHash).digest('hex')).toString('base64'), digest);
  assert.match(block, /\n {36}<xades:SignedSignatureProperties>/);
});

test('item names on an invoice are in Arabic, at least three letters, never only a number', async () => {
  const { zatcaName, invoiceLines } = await import('../src/lib/zatca-core.ts');
  assert.equal(zatcaName('شاورما', 'TEST Shawarma'), 'شاورما TEST Shawarma');
  assert.equal(zatcaName('شاورما', null), 'شاورما');
  assert.equal(zatcaName(null, 'TEST Cola'), 'صنف TEST Cola');
  assert.equal(zatcaName('7up', '7up'), 'صنف 7up');
  assert.equal(zatcaName('', '330'), 'صنف 330');
  assert.equal(zatcaName('رز', null), 'صنف رز');
  const line = { menu_item_id: 'M1', price_id: 'P1', name_en: 'TEST Burger', name_ar: 'برجر', size: null, qty: 1, unit_price_h: 1500, total_h: 1700, addons: [{ id: 1, name: 'TEST Cheese', name_ar: 'جبنة', price_h: 200 }] };
  assert.deepEqual(invoiceLines({ lines: [line] } as never), [{ name: 'برجر TEST Burger + جبنة TEST Cheese', qty: 1, unitPriceH: 1700 }]);
});

test('a till linked again goes on from its last invoice, and a fresh one starts at zero', async () => {
  const { chainStart, clockOffMin } = await import('../src/lib/zatca-core.ts');
  assert.deepEqual(chainStart(null, undefined), { icv: 0, pih: FIRST_PIH });
  assert.deepEqual(chainStart({ icv: 7, pih: 'IPAD' }, { icv: 5, pih: 'SERVER' }), { icv: 7, pih: 'IPAD' });
  assert.deepEqual(chainStart(null, { icv: 5, pih: 'SERVER' }), { icv: 5, pih: 'SERVER' });
  const at = Date.parse('2026-12-27T10:00:00.000Z');
  assert.deepEqual([clockOffMin('2026-12-27T10:01:30.000Z', at), clockOffMin('2026-12-27T10:12:00.000Z', at), clockOffMin(undefined, at)], [0, -12, 0]);
});

test('the seller of a company with a unified number (700…) is named with it, and an invoice issued again names the refused one to the server only', async () => {
  const { signNext } = await import('../src/lib/zatca-core.ts');
  const unit = { certB64: CERT, privateKeyHex: KEY };
  const st = { terminalId: 1, env: 'sandbox', status: 'READY' as const, cert: CERT, icv: 4, pih: 'PREVIOUS' };
  const r = signNext({ ...seller, crn: '7001234567' }, unit, st, { kind: 'invoice', number: 'A12-C', uuid: '22222222-2222-4222-8222-222222222222', issuedAt: sale.issuedAt, lines: sale.lines, paymentCode: '10', replaces: 'OLD-ID' });
  assert.match(r.invoice.xml, /<cbc:ID schemeID="700">7001234567</);
  assert.equal(r.invoice.replaces, 'OLD-ID');
  assert.ok(!r.invoice.xml.includes('OLD-ID'));
  assert.equal(r.next.icv, 5);
});
