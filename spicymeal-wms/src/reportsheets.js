'use strict';
// The reports the ERP can send by email (Scheduled Reports, reportmail.js), written as Excel sheets on the server.
// Each one reads the same function as its page, as the person who receives it, so it can never hold more than that person
// sees on the page. No report holds a customer's number: numbers stay on their own pages, where showing one is logged. `path` is the address the page reads: whoever may open that address may receive the report.
// Headings come in the language of the schedule; names typed by people (items, branches, suppliers) stay as they are.

const S = require('./services');
const { bad } = S;

const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const sar = (h) => (h === null || h === undefined ? '' : Math.round(h) / 100 + 0);   // + 0: never "-0"
const pct = (v) => (v === null || v === undefined ? '' : Math.round(v * 1000) / 10);

// ───────────────────────── the days a report covers ─────────────────────────
// Counted from the day it is sent. The seven days of 'last_week' run from Sunday to Saturday, as Sales Intelligence counts them.
// Payments have their own first day of the week (Settings): their report turns pay_week and pay_week_before into its own seven days.
const PERIODS = {
  yesterday: ['Yesterday', 'أمس'],
  last_7: ['The last 7 days', 'آخر 7 أيام'],
  last_week: ['The week before (Sunday to Saturday)', 'الأسبوع السابق (الأحد إلى السبت)'],
  pay_week: ['The week it is sent in', 'أسبوع الإرسال'],
  pay_week_before: ['The week before', 'الأسبوع السابق'],
  last_30: ['The last 30 days', 'آخر 30 يومًا'],
  month_so_far: ['The month so far', 'الشهر حتى الآن'],
  last_month: ['The month before', 'الشهر السابق'],
};
function range(period, day) {
  const y = addDays(day, -1), sunday = addDays(day, -new Date(`${day}T00:00:00Z`).getUTCDay());
  const lastMonthEnd = addDays(`${day.slice(0, 7)}-01`, -1);
  switch (period) {
    case 'yesterday': return { from: y, to: y };
    case 'last_7': return { from: addDays(day, -7), to: y };
    case 'last_week': return { from: addDays(sunday, -7), to: addDays(sunday, -1) };
    case 'pay_week': return { from: day, to: day };
    case 'pay_week_before': return { from: addDays(day, -7), to: addDays(day, -7) };
    case 'last_30': return { from: addDays(day, -30), to: y };
    case 'month_so_far': return { from: `${y.slice(0, 7)}-01`, to: y };   // on the 1st: the whole month that has just ended
    case 'last_month': return { from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd };
    default: throw bad('Choose the days the report covers');
  }
}

// ───────────────────────── words ─────────────────────────
const KIND = { WRITE_OFF: ['Written off', 'مشطوب'], SUPPLIER_RETURN: ['Returned to supplier', 'مُرجع للمورد'], BRANCH_RETURN: ['Returned from branch', 'مرتجع من الفرع'],
  DIRECT_SALE: ['Sold to a customer', 'بيع لعميل'], DIRECT_SALE_RETURN: ['Returned by a customer', 'أعاده العميل'], DIRECT_SALE_CANCEL: ['Customer sale cancelled', 'إلغاء بيع لعميل'] };
const REASON = { SPILLED: ['Spilled or dropped', 'انسكب أو سقط'], OVERCOOKED: ['Overcooked or badly prepared', 'تحضير خاطئ أو طهي زائد'], RETURNED: ['Returned by a customer', 'أعاده العميل'],
   EXPIRED: ['Expired', 'منتهي الصلاحية'], DAMAGED: ['Damaged', 'تالف'], LOST: ['Lost or missing', 'مفقود أو ناقص'], QUALITY: ['Quality problem', 'مشكلة جودة'],
  OTHER: ['Other', 'أخرى'], WRONG_ITEM: ['Wrong item', 'صنف خاطئ'] };
const SHORT = { LOADING: ['Loading mistake', 'خطأ في التحميل'], DRIVER: ['Driver', 'السائق'], DAMAGED: ['Damaged', 'تالف'], COUNTING: ['Counting mistake', 'خطأ في العدّ'] };
const CHECK = { TODO: ['Not started', 'لم يبدأ'], OPEN: ['Started', 'بدأ'], DONE: ['Finished', 'منتهي'], DUE: ['Due today', 'مستحق اليوم'], MISSED: ['Missed', 'فائتة'] };
const PAY_STATE = { UPCOMING: ['Upcoming', 'قادمة'], DUE: ['Due', 'مستحقة'], PARTIALLY_PAID: ['Partly paid', 'مدفوعة جزئيًا'], INVOICE_RECEIVED: ['Invoice received', 'وصلت الفاتورة'],
  PAID: ['Paid', 'مدفوعة'], OVERDUE: ['Overdue', 'متأخرة'], CANCELLED: ['Cancelled', 'ملغاة'] };
const PAY_METHOD = { BANK_TRANSFER: ['Bank transfer', 'تحويل بنكي'], SADAD: ['SADAD', 'سداد'], DIRECT_DEBIT: ['Direct debit', 'خصم مباشر'], CHEQUE: ['Cheque', 'شيك'], CARD: ['Card', 'بطاقة'],
  CASH: ['Cash', 'نقدًا'], OTHER: ['Other', 'أخرى'] };
const PL_LABEL = { SALES: ['Sales', 'المبيعات'], COGS: ['Cost of sales', 'تكلفة المبيعات'], OPEX: ['Operating expenses', 'المصروفات التشغيلية'], DEPRECIATION: ['Depreciation', 'الإهلاك'],
  OTHER_INCOME: ['Other income', 'إيرادات أخرى'], FINANCE: ['Finance costs', 'تكاليف التمويل'], ZAKAT: ['Zakat', 'الزكاة'] };
const PL_ORDER = [['SALES'], ['COGS'], ['=', 'gross_profit', ['Gross profit', 'مجمل الربح']], ['OPEX'], ['DEPRECIATION'], ['=', 'operating_profit', ['Operating profit', 'الربح التشغيلي']],
  ['OTHER_INCOME'], ['FINANCE'], ['=', 'before_zakat', ['Profit before zakat', 'الربح قبل الزكاة']], ['ZAKAT'], ['=', 'net_profit', ['Net profit', 'صافي الربح']]];
const BR_COLS = [['food_h', ['Food sent', 'البضاعة المرسلة']], ['stock_change_h', ['Shelf stock change', 'تغيّر مخزون الرف']], ['waste_h', ['Waste', 'الهدر']], ['short_h', ['Short on delivery', 'نقص في التوريد']],
  ['maintenance_h', ['Maintenance', 'الصيانة']], ['depreciation_h', ['Depreciation', 'الإهلاك']], ['other_h', ['Other costs', 'تكاليف أخرى']]];
const HEAD_OFFICE = ['Head office and not by branch', 'المكتب الرئيسي وغير موزّع على الفروع'];

// ───────────────────────── the reports ─────────────────────────
const ALL_DAYS = ['yesterday', 'last_7', 'last_week', 'last_30', 'month_so_far', 'last_month'];
const LONG = ['last_7', 'last_week', 'last_30', 'month_so_far', 'last_month'];

const REPORTS = [
  { id: 'sales-branches', name: ['Sales by branch', 'المبيعات حسب الفرع'], path: '/api/si/branches', sales: true, periods: ALL_DAYS, usual: 'yesterday',
    href: ({ from, to }) => `#/sales-intel?tab=branches&preset=p_custom&from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const SI = require('./simetrics'), r = SI.branchesSection(db, { from, to });
      const name = siNames(db, w), rows = r.ranking.map((x) => [name(x.lw_branch), x.paid_n, sar(x.net_h), sar(x.prev_net_h), sar(x.aov_h), sar(x.disc_incl_h), x.cancel_n, sar(x.cancel_h), sar(-x.refunds_h)]);
      const t = (k) => r.ranking.reduce((a, x) => a + (x[k] || 0), 0);
      return { days: r.period, sheets: [{ name: w('Sales', 'المبيعات'), header: [w('Branch', 'الفرع'), w('Orders', 'الطلبات'), w('Net sales SAR', 'صافي المبيعات (ريال)'), w('The days before SAR', 'الأيام السابقة (ريال)'), w('Average order SAR', 'متوسط الطلب (ريال)'),
        w('Discounts SAR', 'الخصومات (ريال)'), w('Voided orders', 'الطلبات الملغاة'), w('Voided SAR', 'الملغى (ريال)'), w('Refunded SAR', 'المسترد (ريال)')], rows,
      footer: [[w('Total', 'الإجمالي'), t('paid_n'), sar(t('net_h')), sar(t('prev_net_h')), t('paid_n') ? sar(t('gross_h') / t('paid_n')) : '', sar(t('disc_incl_h')), t('cancel_n'), sar(t('cancel_h')), sar(-t('refunds_h'))]] }] };
    } },
  { id: 'sales-losses', name: ['Voids, refunds and free orders', 'الإلغاءات والمرتجعات والطلبات المجانية'], path: '/api/si/losses', sales: true, periods: ALL_DAYS, usual: 'last_week',
    href: ({ from, to }) => `#/sales-intel?tab=losses&preset=p_custom&from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const r = require('./simetrics').losses(db, { from, to }), name = siNames(db, w);
      const head = [w('Voided orders', 'الطلبات الملغاة'), w('Voided SAR', 'الملغى (ريال)'), w('Refunds', 'المرتجعات'), w('Refunded SAR', 'المسترد (ريال)'), w('Free orders', 'الطلبات المجانية'), w('Free orders SAR', 'المجاني (ريال)')];
      const cells = (x) => [x.cancel_n, sar(x.cancel_h), x.refund_n, sar(x.refund_h), x.free_n, sar(x.free_h)];
      return { days: r.period, sheets: [
        { name: w('By branch', 'حسب الفرع'), header: [w('Branch', 'الفرع'), w('Paid orders', 'الطلبات المدفوعة'), ...head, w('% of all orders', 'النسبة من كل الطلبات')], rows: r.by_branch.map((x) => [name(x.lw_branch), x.paid_n, ...cells(x), pct(x.loss_rate)]) },
        { name: w('By user', 'حسب المستخدم'), header: [w('User on the order', 'المستخدم على الطلب'), w('Branch', 'الفرع'), w('Orders', 'الطلبات'), ...head, w('Share of the branch’s orders %', 'نسبته من طلبات الفرع'), w('Share of the branch’s losses %', 'نسبته من فاقد الفرع')],
          rows: r.by_user.map((x) => [x.cashier, name(x.lw_branch), x.orders, ...cells(x), pct(x.order_share), pct(x.loss_share)]) }] };
    } },
  { id: 'scorecard', name: ['Branch Scorecard', 'تقييم الفروع'], path: '/api/scorecard', periods: LONG, usual: 'last_30', href: ({ from, to }) => `#/scorecard?from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const s = require('./dashboard').branchScorecard(db, user, { from, to }), ck = !!s.checklist_points, cmp = s.branches.some((r) => r.complaints), rat = s.branches.some((r) => r.rated);
      return { sheets: [{ name: w('Scorecard', 'التقييم'), header: [w('Rank', 'الترتيب'), w('Branch', 'الفرع'), w('Score', 'التقييم'), w('Received SAR', 'المستلم (ريال)'), w('Waste SAR', 'الهدر (ريال)'), w('Waste %', 'نسبة الهدر'), w('Deliveries', 'التوصيلات'),
        w('Deliveries with a difference', 'توصيلات فيها فرق'), w('Stock counts', 'مرات الجرد'), ...(ck ? [w('Checklists due', 'القوائم المستحقة'), w('Checklists finished', 'القوائم المنتهية')] : []), w('Stock use vs expected %', 'الاستهلاك مقارنة بالمتوقع %'), w('Rejected orders', 'طلبات مرفوضة'), w('Maintenance requests', 'طلبات صيانة'),
        ...(cmp ? [w('Complaints', 'الشكاوى'), w('Complaints at fault', 'شكاوى بسبب الفرع')] : []), ...(rat ? [w('Customer rating', 'تقييم العملاء'), w('Ratings received', 'التقييمات المستلمة')] : [])],
      rows: s.branches.map((r, i) => [r.score == null ? '' : i + 1, r.branch_name, r.score ?? '', sar(r.value_h), sar(r.waste_h), r.waste_pct ?? '', r.deliveries, r.deliveries_with_diff, r.counts, ...(ck ? [r.checklists_due, r.checklists_done] : []), r.use_pct ?? '', r.rejected, r.maintenance,
        ...(cmp ? [r.complaints, r.complaints_fault] : []), ...(rat ? [r.rating ?? '', r.rated] : [])]) }] };
    } },
  { id: 'checklists', name: ['Branch checklists', 'قوائم تحقق الفروع'], path: '/api/checklists/results', periods: LONG.concat('yesterday'), usual: 'last_week', href: ({ from, to }) => `#/checklists?from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const r = require('./checklists').results(db, user, { from, to }), nm = (x) => w(x.name, x.name_ar || x.name);
      return { sheets: [
        { name: w('By branch', 'حسب الفرع'), header: [w('Branch', 'الفرع'), w('Checklists due', 'القوائم المستحقة'), w('Finished', 'المنتهية'), w('Missed', 'الفائتة'), w('Finished %', 'نسبة الإنهاء'), w('Problems reported', 'المشاكل المبلّغ عنها')],
          rows: r.branches.map((b) => [b.branch_name, b.expected, b.done, b.missed, b.done_pct ?? '', b.problems]) },
        { name: w('Problems', 'المشاكل'), header: [w('Date', 'التاريخ'), w('Branch', 'الفرع'), w('Checklist', 'قائمة التحقق'), w('What was checked', 'ما تم التحقق منه'), w('Value', 'القيمة'), w('Note', 'ملاحظة'), w('Maintenance request', 'طلب الصيانة'), w('By', 'بواسطة')],
          rows: r.problems.map((p) => [p.run_date, p.branch_name, nm(p), w(p.text_en, p.text_ar || p.text_en), p.value ?? '', p.note || '', p.maint_number || '', p.answered_by_name || '']) },
        { name: w('Day by day', 'يومًا بيوم'), header: [w('Date', 'التاريخ'), w('Branch', 'الفرع'), w('Checklist', 'قائمة التحقق'), w('State', 'الحالة'), w('Problems', 'المشاكل'), w('Finished by', 'أنهاها')],
          rows: r.runs.map((x) => [x.date, x.branch_name, nm(x), CHECK[x.status] ? w(...CHECK[x.status]) : x.status, x.problems, x.done_by_name || '']) }] };
    } },
  { id: 'branch-waste', name: ['Branch waste', 'هدر الفروع'], path: '/api/reports/branch-waste', periods: ALL_DAYS, usual: 'last_week', href: ({ from, to }) => `#/branch-stock?tab=waste&from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const r = require('./branchstock').wasteReport(db, user, { from, to });
      const by = (title, first, rows, label = (g) => g.label) => ({ name: title, header: [first, w('Quantity', 'الكمية'), w('Value SAR', 'القيمة (ريال)')], rows: rows.map((g) => [label(g), g.quantity, sar(g.value_h)]) });
      return { sheets: [{ ...by(w('By branch', 'حسب الفرع'), w('Branch', 'الفرع'), r.by_branch), footer: [[w('Total', 'الإجمالي'), r.quantity, sar(r.total_h)]] },
        by(w('By item', 'حسب الصنف'), w('Item', 'الصنف'), r.by_item), by(w('By reason', 'حسب السبب'), w('Reason', 'السبب'), r.by_reason, (g) => (REASON[g.key] ? w(...REASON[g.key]) : g.key)),
        { name: w('Every entry', 'كل التسجيلات'), header: [w('Date', 'التاريخ'), w('Branch', 'الفرع'), w('Code', 'الرمز'), w('Item', 'الصنف'), w('Quantity', 'الكمية'), w('Value SAR', 'القيمة (ريال)'), w('Reason', 'السبب'), w('Note', 'ملاحظة'), w('By', 'بواسطة')],
          rows: r.rows.map((x) => [x.waste_date, x.branch_name, x.item_code, x.item_name, x.quantity, x.unit_cost_h == null ? '' : sar(x.unit_cost_h * x.quantity), REASON[x.reason] ? w(...REASON[x.reason]) : x.reason, x.note || '', x.created_by_name || '']) }] };
    } },
  { id: 'write-offs', name: ['Losses (write-offs and returns)', 'الفاقد (الشطب والمرتجعات)'], path: '/api/reports/losses', periods: ALL_DAYS, usual: 'last_week', href: ({ from, to }) => `#/losses?from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const r = require('./purchasing').lossesReport(db, user, { from, to });
      return { sheets: [{ name: w('Write-offs and returns', 'الشطب والمرتجعات'), header: [w('Date', 'التاريخ'), w('What', 'ماذا'), w('Source', 'المصدر'), w('Code', 'الرمز'), w('Item', 'الصنف'), w('Quantity', 'الكمية'), w('Value SAR', 'القيمة (ريال)'), w('Reason', 'السبب'), w('Note', 'ملاحظة'),
        w('Supplier', 'المورد'), w('Branch', 'الفرع'), w('By', 'بواسطة')],
      rows: r.rows.map((x) => [x.adj_date, KIND[x.kind] ? w(...KIND[x.kind]) : x.kind, x.source_name, x.item_code, x.item_name, x.quantity, x.unit_cost_h == null ? '' : sar(x.unit_cost_h * x.quantity), REASON[x.reason] ? w(...REASON[x.reason]) : x.reason || '', x.note || '', x.supplier_name || '', x.branch_name || '', x.created_by_name || '']) },
      { name: w('Short deliveries', 'النواقص في التوصيل'), header: [w('Date', 'التاريخ'), w('Order', 'الطلب'), w('Source', 'المصدر'), w('Branch', 'الفرع'), w('Code', 'الرمز'), w('Item', 'الصنف'), w('Sent', 'المُرسل'), w('Received', 'المُستلم'), w('Missing', 'الناقص'), w('Value SAR', 'القيمة (ريال)'), w('Reason', 'السبب'), w('Who pays', 'من يتحمل'), w('Note', 'ملاحظة')],
        rows: r.short.rows.map((x) => [x.order_date, x.order_id, x.source_name, x.branch_name, x.item_code, x.item_name, x.sent, x.received, x.quantity, x.value_h == null ? '' : sar(x.value_h), w(...(SHORT[x.reason] || ['No reason yet', 'بلا سبب بعد'])),
          x.paid_by === 'DEPARTMENT' ? w('Warehouse or factory pays', 'يتحملها المستودع أو المصنع') : w('Branch pays', 'يتحملها الفرع'), x.note || '']) }] };
    } },
  { id: 'profit-loss', name: ['Profit & Loss', 'الأرباح والخسائر'], path: '/api/gl/profit-loss', periods: ['month_so_far', 'last_month', 'last_week', 'last_30'], usual: 'last_month', href: ({ from, to }) => `#/profit-loss?from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const r = require('./glreports').profitLoss(db, user, { from, to });
      const rows = PL_ORDER.flatMap((p) => {
        if (p[0] === '=') return [['', '', w(...p[2]), sar(r.lines[p[1]][0])]];
        const s = r.sections.find((x) => x.key === p[0]), label = w(...PL_LABEL[p[0]]);
        return [...s.rows.map((x) => [label, x.code, w(x.name_en, x.name_ar || x.name_en), sar(x.values[0])]), [label, '', w(`Total ${PL_LABEL[p[0]][0].toLowerCase()}`, `إجمالي ${PL_LABEL[p[0]][1]}`), sar(s.totals[0])]];
      });
      return { sheets: [{ name: w('Profit and loss', 'الأرباح والخسائر'), header: [w('Section', 'القسم'), w('Code', 'الرمز'), w('Account', 'الحساب'), w('SAR', 'ريال')], rows }] };
    } },
  { id: 'branch-results', name: ['Branch Results', 'نتائج الفروع'], path: '/api/gl/branches', periods: ['month_so_far', 'last_month', 'last_week', 'last_30'], usual: 'last_month', href: ({ from, to }) => `#/branch-results?from=${from}&to=${to}`,
    build(db, user, { from, to }, w) {
      const r = require('./glreports').branchResults(db, user, { from, to }), t = (k) => r.rows.reduce((a, x) => a + (x[k] || 0), 0);
      return { sheets: [{ name: w('Branch results', 'نتائج الفروع'), header: [w('Branch', 'الفرع'), w('Sales SAR', 'المبيعات (ريال)'), ...BR_COLS.map(([, l]) => w(...l)), w('Total costs', 'إجمالي التكاليف'), w('Result', 'النتيجة'), w('Food cost %', 'نسبة تكلفة الطعام')],
        rows: r.rows.map((x) => [x.branch_name || w(...HEAD_OFFICE), sar(x.sales_h), ...BR_COLS.map(([k]) => sar(x[k])), sar(x.total_cost_h), sar(x.result_h), x.food_cost_pct ?? '']),
        footer: r.rows.length ? [[w('Total', 'الإجمالي'), sar(t('sales_h')), ...BR_COLS.map(([k]) => sar(t(k))), sar(t('total_cost_h')), sar(t('result_h')), '']] : [] }] };
    } },
  { id: 'payments-week', name: ['Payments of the week', 'مدفوعات الأسبوع'], path: '/api/pay/weekly', periods: ['pay_week', 'pay_week_before'], usual: 'pay_week', href: ({ from }) => `#/pay-reports?tab=weekly&date=${from}`,
    build(db, user, { from }, w) {
      const r = require('./payreports').weekly(db, user, { date: from });
      const head = [w('Reference', 'المرجع'), w('Due', 'الاستحقاق'), w('Payment', 'الدفعة'), w('Paid to', 'المدفوع له'), w('Status', 'الحالة'), w('Amount SAR', 'المبلغ (ريال)')];
      const occ = (rows, k) => rows.map((o) => [o.code, o.due_date, o.name, o.payee || '', PAY_STATE[o.status] ? w(...PAY_STATE[o.status]) : o.status, sar(o[k])]);
      const fig = [[['Expenses falling due', 'المصروفات المستحقة'], 'expense_h'], [['Payments made', 'المدفوعات المسجلة'], 'paid_h'], [['Still to pay', 'المتبقي للدفع'], 'outstanding_h'], [['Overdue', 'المتأخر'], 'overdue_h']];
      return { days: r.week, sheets: [
        { name: w('The week', 'الأسبوع'), header: [w('Figure', 'البند'), w('This week SAR', 'هذا الأسبوع (ريال)'), w('Week before SAR', 'الأسبوع السابق (ريال)')], rows: fig.map(([l, k]) => [w(...l), sar(r.totals[k]), sar(r.previous[k])]) },
        { name: w('Still to pay', 'المتبقي للدفع'), header: head, rows: occ(r.outstanding, 'still_h') }, { name: w('Overdue', 'المتأخر'), header: head, rows: occ(r.overdue, 'still_h') },
        { name: w('Paid', 'المدفوع'), header: [w('Paid on', 'تاريخ الدفع'), w('Reference', 'المرجع'), w('Payment', 'الدفعة'), w('Paid to', 'المدفوع له'), w('Method', 'الطريقة'), w('Bank reference', 'مرجع البنك'), w('Amount SAR', 'المبلغ (ريال)')],
          rows: r.settled.map((x) => [x.paid_date, x.code, x.name, x.payee || '', PAY_METHOD[x.method] ? w(...PAY_METHOD[x.method]) : x.method || '', x.reference || '', sar(x.amount_h)]) }] };
    } },
  // everyone may open the attendance page (a manager sees their own team there); by email it goes only to those who see all of it
  { id: 'attendance', name: ['Attendance', 'الحضور'], path: '/api/hr/reports/attendance', roles: ['HR_MANAGER', 'ADMIN', 'CFO', 'ACCOUNTANT'], periods: ['month_so_far', 'last_month'], usual: 'last_month', href: ({ from }) => `#/hr/attendance?month=${from.slice(0, 7)}`,
    build(db, user, { from, to }, w) {
      const r = require('./hrpay').attendanceReport(db, user, { month: from.slice(0, 7) }, to);
      return { sheets: [{ name: w('Attendance', 'الحضور'), header: [w('Number', 'الرقم'), w('Name', 'الاسم'), w('Workplace', 'مكان العمل'), w('Hours', 'الساعات'), w('Days late', 'أيام التأخير'), w('Minutes late', 'دقائق التأخير'), w('Absent', 'الغياب'), w('Missing punch', 'تسجيل ناقص'), w('Leave days', 'أيام الإجازة'), w('Overtime (min)', 'العمل الإضافي (دقيقة)')],
        rows: r.rows.map((x) => [x.staff_no, x.name, x.place || '', x.worked_h, x.late_days, x.late_min, x.absent_days, x.missing_punch, x.leave_days, x.overtime_min]) }] };
    } },
];
const BY_ID = new Map(REPORTS.map((r) => [r.id, r]));

// a branch of the sales store goes by its LazyWait id; the page shows the name
function siNames(db, w) {
  const m = new Map(require('./simetrics').branches(db).map((b) => [b.lw_id, b]));
  return (lw) => { const b = m.get(lw); return b ? w(b.name_en || b.name_ar || lw, b.name_ar || b.name_en || lw) : lw || ''; };
}

// Sales come from LazyWait during the night. A sales report waits for the last day it covers, and never shows half a day.
const lastSalesDay = (db, nowMs) => { const r = require('./simetrics').dataRange(db, nowMs); return r.data_from ? r.last_complete_biz_date : ''; };
function ready(db, reportId, period, day, nowMs = Date.now()) {
  return !BY_ID.get(reportId)?.sales || lastSalesDay(db, nowMs) >= range(period, day).to;
}

/** The report for one person: { title, from, to, href, sheets }. */
function build(db, user, reportId, period, lang, day, nowMs = Date.now()) {
  const rep = BY_ID.get(reportId);
  if (!rep) throw bad('Choose a report');
  const w = (en, ar) => (lang === 'ar' ? ar : en), days = range(period, day);
  if (rep.sales) {
    const last = lastSalesDay(db, nowMs);
    if (last < days.from) throw new S.AppError(409, 'The sales of these days have not reached the ERP yet');
    if (last < days.to) days.to = last;
  }
  const out = rep.build(db, user, days, w), { from, to } = out.days || days;   // the first day on record may be later than the one asked for
  return { title: w(...rep.name), from, to, href: rep.href({ from, to }), sheets: out.sheets.map((s) => ({ ...s, title: `${s.name} · ${from} – ${to}` })) };
}

module.exports = { REPORTS, BY_ID, PERIODS, range, ready, build };
