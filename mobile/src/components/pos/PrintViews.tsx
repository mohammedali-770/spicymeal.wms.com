// What a receipt and a kitchen ticket look like on paper. Epson TM printers do not print Arabic as text, so the slip
// is drawn here, black on white, at the paper's width (576 dots on 80 mm paper), and sent to the printer as a picture.
// Both languages are on every slip. The kitchen ticket is big and has no prices; its barcode is printed by the printer.
import { PixelRatio, StyleSheet, Text, View } from 'react-native';
import { TYPE_AR, TYPE_EN, type Slip } from '@/lib/print-core';

export const PAPER_DOTS = 576;
// the view is laid out so that its picture is exactly the paper's width in pixels
const W = PAPER_DOTS / PixelRatio.get();
const u = (dots: number) => (dots * W) / PAPER_DOTS;

function Row({ left, right, size = 24, bold }: { left: string; right?: string | null; size?: number; bold?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={[s.text, { fontSize: u(size), fontWeight: bold ? '700' : '400', flex: 1 }]}>{left}</Text>
      {right ? <Text style={[s.text, { fontSize: u(size), fontWeight: bold ? '700' : '400' }]}>{right}</Text> : null}
    </View>
  );
}
const Rule = ({ heavy }: { heavy?: boolean }) => <View style={{ height: heavy ? u(4) : u(2), backgroundColor: '#000', marginVertical: u(8) }} />;
const Center = ({ children, size = 24, bold }: { children: string; size?: number; bold?: boolean }) =>
  <Text style={[s.text, { fontSize: u(size), fontWeight: bold ? '700' : '400', textAlign: 'center' }]}>{children}</Text>;
const Banner = ({ children }: { children: string }) => (
  <View style={{ backgroundColor: '#000', paddingVertical: u(6), marginVertical: u(6) }}>
    <Text style={[s.text, { color: '#fff', fontSize: u(26), fontWeight: '700', textAlign: 'center' }]}>{children}</Text>
  </View>
);

export function SlipView({ slip }: { slip: Slip }) {
  const k = slip.kind === 'kitchen';
  const big = k ? 34 : 24;
  return (
    <View collapsable={false} style={s.paper}>
      {slip.training || slip.ctx.training ? <Banner>TRAINING · تدريب — NOT A SALE</Banner> : null}
      {slip.voided ? <Banner>VOIDED · ملغى</Banner> : null}
      {slip.refund ? <Banner>REFUND · استرجاع</Banner> : null}
      {slip.reprint ? <Banner>COPY · نسخة</Banner> : null}
      {k ? <Center size={30} bold>KITCHEN · المطبخ</Center> : <Center size={34} bold>Spicy Meal · سبايسي ميل</Center>}
      <Center size={22}>{slip.ctx.branchName}</Center>
      {slip.tax ? (
        <>
          <Center size={20}>{slip.tax.sellerName}</Center>
          <Center size={20}>{slip.tax.sellerAddress}</Center>
          <Center size={20}>{`VAT No. · الرقم الضريبي ${slip.tax.vatNumber}`}</Center>
          <Center size={26} bold>{slip.tax.doc === 'credit' ? 'Credit note · إشعار دائن' : 'Simplified tax invoice · فاتورة ضريبية مبسطة'}</Center>
          {slip.tax.test ? <Center size={20}>ZATCA test environment · بيئة اختبار هيئة الزكاة</Center> : null}
          <Center size={20}>{slip.tax.doc !== 'credit' ? `Invoice · فاتورة ${slip.tax.number}`
            : slip.tax.creditFor ? `${slip.tax.number} · for invoice · للفاتورة ${slip.tax.creditFor}` : `${slip.tax.number} · cancels · يلغي ${slip.tax.number.replace(/-V$/, '')}`}</Center>
        </>
      ) : null}
      <Rule heavy />
      <Row left={`#${slip.receiptNo}`} right={`${TYPE_EN[slip.orderType]} · ${TYPE_AR[slip.orderType]}`} size={k ? 44 : 30} bold />
      <Row left={slip.when} right={`${slip.ctx.tillName}${slip.ctx.cashierName ? ` · ${slip.ctx.cashierName}` : ''}`} size={20} />
      {slip.customer ? <Row left={slip.customer} size={22} /> : null}
      <Rule />
      {slip.lines.map((l, i) => (
        <View key={i} style={{ marginBottom: u(6) }}>
          <Row left={`${l.qty} × ${l.nameEn}${l.size ? ` (${l.size})` : ''}`} right={l.amount} size={big} bold={k} />
          {l.nameAr ? <Text style={[s.text, { fontSize: u(big), fontWeight: k ? '700' : '400', textAlign: 'right', writingDirection: 'rtl' }]}>{l.nameAr}</Text> : null}
          {(l.addons ?? []).map((a, j) => <Row key={j} left={`   + ${a.en}${a.ar && a.ar !== a.en ? ` · ${a.ar}` : ''}`} size={k ? 30 : 22} bold={k} />)}
        </View>
      ))}
      {slip.refund ? <><Rule /><Row left={`Refund of · استرجاع من #${slip.refund.of}`} size={22} /><Row left={`Reason · السبب: ${slip.refund.reason}`} size={22} /></> : null}
      {slip.note ? <><Rule /><Row left={`Note · ملاحظة: ${slip.note}`} size={k ? 30 : 22} bold={k} /></> : null}
      {slip.total ? (
        <>
          <Rule heavy />
          {slip.discount ? <Row left="Subtotal · المجموع" right={slip.subtotal} size={22} /> : null}
          {slip.discount ? <Row left={`${slip.discount.en}${slip.discount.ar ? ` · ${slip.discount.ar}` : ''} · خصم`} right={slip.discount.amount} size={22} /> : null}
          <Row left={slip.refund ? 'Given back · المبلغ المسترد' : 'Total · الإجمالي'} right={slip.total} size={30} bold />
          <Row left="VAT 15% included · شامل ضريبة القيمة المضافة" right={slip.vat} size={22} />
          {slip.payments.map((p, i) => <Row key={i} left={p.label} right={p.amount} size={22} />)}
          {slip.change ? <Row left="Change · الباقي" right={slip.change} size={22} /> : null}
          <Rule />
          {/* a till that is not linked to ZATCA (or a training till) prints a receipt that is not a tax invoice; a tax
              invoice's QR code is printed by the printer under this picture */}
          {slip.tax ? null : <Center size={20}>Test receipt — not a tax invoice</Center>}
          {slip.tax ? null : <Center size={20}>إيصال تجريبي — ليس فاتورة ضريبية</Center>}
          <Center size={22}>Thank you · شكرًا لكم</Center>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  paper: { width: W, backgroundColor: '#fff', paddingHorizontal: u(8), paddingVertical: u(12) },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: u(12), direction: 'ltr' },
  text: { color: '#000' },
});
