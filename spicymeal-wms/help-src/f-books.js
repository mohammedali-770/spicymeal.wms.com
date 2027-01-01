// Help content: the books (general ledger, statements) and bookkeeping (journals, petty cash, customers,
// fixed assets, VAT). Accounts and the CFO keep the books; the administrator reads them; branches use petty cash.

// ───────────────────────── The books ─────────────────────────
H('books', 'ACCOUNTANT CFO ADMIN', {
  title: ['Books Dashboard', 'لوحة الدفاتر'],
  what: ['The company in numbers, from the books: cash, what customers owe, what we owe suppliers, VAT, stock, assets and the result of each month.', 'الشركة بالأرقام من الدفاتر: النقد، وما يدين به العملاء، وما ندين به للموردين، والضريبة، والمخزون، والأصول، ونتيجة كل شهر.'],
  steps: [
    ['Nothing has to be entered: every delivery, branch order, count, payment, bank line, petty cash record, customer invoice and asset is booked by itself.', 'لا يلزم إدخال شيء: كل توريد وطلب فرع وجرد ودفعة وحركة بنكية وعهدة نقدية وفاتورة عميل وأصل يُقيَّد تلقائيًا.'],
    ['Press a tile to open the statement or list behind it.', 'اضغط أي مربع لفتح القائمة أو الكشف الذي خلفه.'],
    ['In **The last 12 months**, point at a month in the chart (or tap it on a phone) to see its income, costs and result; click it (or tap again) to open that month\'s Profit & Loss.', 'في **آخر 12 شهرًا**، أشر إلى شهر في الرسم (أو اضغطه على الجوال) لترى إيراداته وتكاليفه ونتيجته؛ واضغطه (أو اضغط مرة ثانية) لفتح الأرباح والخسائر لذلك الشهر.', '#bk-trend'],
    ['Tiles lit in red need attention: journals waiting, petty cash waiting, payments the books cannot tie to a bank, and the books check of last month.', 'المربعات المضاءة بالأحمر تحتاج انتباهًا: قيود بانتظار الاعتماد، وعهدة بانتظار الترحيل، ومدفوعات لم تُربط ببنك، وفحص دفاتر الشهر الماضي.'],
    ['**Bring the books up to date** books the latest records at once (the system also does it every hour).', 'زر **تحديث الدفاتر الآن** يقيّد آخر السجلات فورًا (والنظام يفعل ذلك كل ساعة أيضًا).', '#bk-refresh'],
  ],
  tips: [
    ['Restaurant sales are not in the books yet: they will come from the tills (LazyWait) once that link is set up.', 'مبيعات المطاعم ليست في الدفاتر بعد: ستأتي من أجهزة الكاشير (ليزي ويت) عند إعداد الربط.'],
    ['Closed months never change. Anything changed later is booked as a correction in the first open month.', 'الأشهر المقفلة لا تتغير أبدًا. وأي تعديل لاحق يُقيَّد كتصحيح في أول شهر مفتوح.'],
  ],
});

H('balance-sheet', 'ACCOUNTANT CFO ADMIN', {
  title: ['Balance Sheet', 'قائمة المركز المالي'],
  what: ['What the company owns, what it owes and the owners’ equity on any date.', 'ما تملكه الشركة وما عليها وحقوق الملاك في أي تاريخ.'],
  steps: [
    ['Choose the date in **On**; add a second date in **Compare with** to see two columns side by side.', 'اختر التاريخ في **في تاريخ**؛ وأضف تاريخًا ثانيًا في **مقارنة مع** لرؤية عمودين جنبًا إلى جنب.'],
    ['Press an account to see every entry behind its balance.', 'اضغط أي حساب لرؤية كل القيود خلف رصيده.'],
    ['The result of the year so far appears under equity until the year is closed.', 'نتيجة السنة حتى الآن تظهر ضمن حقوق الملكية إلى أن تُقفل السنة.'],
    ['Use **Excel** or **Print / PDF** to send it.', 'استخدم **إكسل** أو **طباعة / PDF** لإرساله.'],
  ],
  tips: [
    ['Amounts in brackets are negative (for example money paid from a bank the books do not know yet).', 'المبالغ بين قوسين سالبة (مثل مبالغ دُفعت من بنك لا تعرفه الدفاتر بعد).'],
  ],
});

H('profit-loss', 'ACCOUNTANT CFO ADMIN', {
  title: ['Profit & Loss', 'الأرباح والخسائر'],
  what: ['Income, cost of sales and expenses for any period, for the whole company or one branch.', 'الإيرادات وتكلفة المبيعات والمصروفات لأي فترة، للشركة كلها أو لفرع واحد.'],
  steps: [
    ['Choose **From** and **To**.', 'اختر **من** و**إلى**.'],
    ['In **Show**, pick one column, a column per month or a column per branch. Month by month and branch by branch also draw a chart: point at a column for its numbers, click it to open that month or branch.', 'في **العرض**، اختر عمودًا واحدًا أو عمودًا لكل شهر أو عمودًا لكل فرع. وعرض شهر بشهر أو فرع بفرع يرسم أيضًا رسمًا بيانيًا: أشر إلى عمود لترى أرقامه، واضغطه لفتح ذلك الشهر أو الفرع.'],
    ['In **Compare with**, pick the previous period or the same period last year to see the change.', 'في **مقارنة مع**، اختر الفترة السابقة أو نفس الفترة من العام الماضي لرؤية الفرق.'],
    ['Press an account to see the entries behind it.', 'اضغط أي حساب لرؤية القيود خلفه.'],
  ],
  tips: [
    ['Until the till sales are linked, the result shows costs and expenses only and will look like a loss.', 'إلى أن تُربط مبيعات الكاشير، تُظهر النتيجة التكاليف والمصروفات فقط وستبدو خسارة.'],
  ],
});

H('cash-flow', 'ACCOUNTANT CFO ADMIN', {
  title: ['Cash Flow', 'التدفقات النقدية'],
  what: ['Where the money in the banks and cash boxes came from and where it went, in a period.', 'من أين جاءت الأموال في البنوك والصناديق وإلى أين ذهبت خلال فترة.'],
  steps: [
    ['Choose **From** and **To**.', 'اختر **من** و**إلى**.'],
    ['Read it top to bottom: money from day-to-day work, from buying or selling equipment, and from the owners or loans.', 'اقرأه من الأعلى للأسفل: أموال العمل اليومي، وشراء أو بيع المعدات، والملاك أو القروض.'],
    ['The last table shows each bank and cash account at the start and the end.', 'الجدول الأخير يُظهر كل حساب بنكي ونقدي في البداية والنهاية.'],
  ],
  tips: [],
});

H('trial-balance', 'ACCOUNTANT CFO ADMIN', {
  title: ['Trial Balance', 'ميزان المراجعة'],
  what: ['Every account with its opening balance, debits, credits and closing balance. Debits always equal credits.', 'كل الحسابات برصيدها الافتتاحي والمدين والدائن والرصيد الختامي. المدين يساوي الدائن دائمًا.'],
  steps: [
    ['Choose **From** and **To**.', 'اختر **من** و**إلى**.'],
    ['Press an account to open its account statement.', 'اضغط أي حساب لفتح كشف حسابه.'],
    ['Use **Excel** to give it to the auditor.', 'استخدم **إكسل** لتسليمه للمراجع الخارجي.'],
  ],
  tips: [],
});

H('gl-account', 'ACCOUNTANT CFO ADMIN', {
  title: ['Account statement', 'كشف الحساب'],
  what: ['Every entry in one account, with the running balance.', 'كل القيود في حساب واحد مع الرصيد المتراكم.'],
  steps: [
    ['Choose the period, and a branch if you want one branch only.', 'اختر الفترة، وفرعًا إن أردت فرعًا واحدًا فقط.'],
    ['Press a line to open the entry and the record it came from.', 'اضغط أي سطر لفتح القيد والسجل الذي جاء منه.'],
  ],
  tips: [],
});

H('gl-journal', 'ACCOUNTANT CFO ADMIN', {
  title: ['General Journal', 'دفتر اليومية العام'],
  what: ['Every entry in the books, newest first: automatic ones, manual journals and opening balances.', 'كل القيود في الدفاتر، الأحدث أولًا: التلقائية والقيود اليدوية والأرصدة الافتتاحية.'],
  steps: [
    ['Filter by period, kind or words.', 'صفِّ حسب الفترة أو النوع أو الكلمات.'],
    ['Press an entry to see its lines.', 'اضغط أي قيد لرؤية سطوره.'],
    ['**Export all lines** gives every line of the period in one Excel file, for the auditor or another system.', 'زر **تصدير كل السطور** يعطيك كل سطور الفترة في ملف إكسل واحد، للمراجع أو لنظام آخر.'],
  ],
  tips: [],
});

H('gl-entry/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Entry', 'القيد'],
  what: ['The lines of one entry, with the branch, cost center and supplier or customer of each line.', 'سطور قيد واحد، مع الفرع ومركز التكلفة والمورد أو العميل لكل سطر.'],
  steps: [
    ['Press **Open the record** to go to the delivery, payment or invoice it came from.', 'اضغط **فتح السجل** للذهاب إلى التوريد أو الدفعة أو الفاتورة التي جاء منها.'],
  ],
  tips: [
    ['Automatic entries cannot be edited: change the record they came from and the books follow.', 'القيود التلقائية لا تُعدَّل: عدّل السجل الذي جاءت منه وستتبعه الدفاتر.'],
  ],
});

H('branch-results', 'ACCOUNTANT CFO ADMIN', {
  title: ['Branch Results', 'نتائج الفروع'],
  what: ['What each branch costs in a period: food sent, shelf stock change, waste, short deliveries, maintenance, depreciation and other costs.', 'تكلفة كل فرع خلال فترة: البضاعة المرسلة، وتغيّر مخزون الرف، والهدر، والنقص في التوريد، والصيانة، والإهلاك، والتكاليف الأخرى.'],
  steps: [
    ['Choose **From** and **To**.', 'اختر **من** و**إلى**.'],
    ['Press a branch to open its own Profit & Loss.', 'اضغط فرعًا لفتح قائمة الأرباح والخسائر الخاصة به.'],
    ['The bars at the top rank the branches by total cost; point at one to see what its costs are made of.', 'الأشرطة في الأعلى ترتّب الفروع حسب إجمالي التكلفة؛ أشر إلى أحدها لترى مكوّنات تكاليفه.', '#br-viz'],
  ],
  tips: [
    ['Short deliveries caused by loading or the driver are not a cost of the branch: they are in the line without a branch.', 'النواقص بسبب التحميل أو السائق ليست من تكلفة الفرع: تظهر في السطر الذي لا يخص فرعًا.'],
    ['Food cost % appears once the branch sales come from the tills.', 'نسبة تكلفة الطعام تظهر عندما تأتي مبيعات الفرع من الكاشير.'],
  ],
});

H('profit-plan', 'ACCOUNTANT ADMIN', {
  title: ['Profit Plan', 'خطة الأرباح'],
  what: ['The budget of each income and expense account by month, next to what really happened.', 'ميزانية كل حساب إيرادات ومصروفات لكل شهر، بجانب ما حدث فعلًا.'],
  steps: [
    ['Choose the year, and a branch or the whole company.', 'اختر السنة، وفرعًا أو الشركة كلها.'],
    ['In each month you see the actual amount, the budget in grey and the difference (green is better than planned).', 'في كل شهر ترى المبلغ الفعلي، والميزانية بالرمادي، والفرق (الأخضر أفضل من المخطط).'],
  ],
  tips: [
    ['Only the CFO sets the profit plan. The spending limits by area are in **Budgets**.', 'المدير المالي وحده يحدد خطة الأرباح. أما حدود الصرف لكل قسم فهي في **الميزانيات**.'],
  ],
});

H('profit-plan', 'CFO', {
  title: ['Profit Plan', 'خطة الأرباح'],
  what: ['Set the budget of each income and expense account by month and follow it against what really happened.', 'حدّد ميزانية كل حساب إيرادات ومصروفات لكل شهر وتابعها مقابل ما حدث فعلًا.'],
  steps: [
    ['Choose the year, and a branch or the whole company.', 'اختر السنة، وفرعًا أو الشركة كلها.'],
    ['Press **Set the budget**, type the amount of each month (before VAT) and press **Save the budget**.', 'اضغط **تحديد الميزانية**، واكتب مبلغ كل شهر (قبل الضريبة) ثم اضغط **حفظ الميزانية**.'],
    ['Leave a month empty for no budget.', 'اترك الشهر فارغًا إن لم تكن له ميزانية.'],
    ['Then follow each month: actual, budget in grey and the difference (green is better than planned).', 'ثم تابع كل شهر: الفعلي، والميزانية بالرمادي، والفرق (الأخضر أفضل من المخطط).'],
  ],
  tips: [
    ['The spending limits by area stay in **Budgets**; the profit plan is by account of the books.', 'حدود الصرف لكل قسم تبقى في **الميزانيات**؛ أما خطة الأرباح فهي حسب حسابات الدفاتر.'],
  ],
});

H('parties', 'ACCOUNTANT CFO ADMIN', {
  title: ['Supplier & Customer Balances', 'أرصدة الموردين والعملاء'],
  what: ['What the company owes each supplier and what each customer owes, from the books, on any date.', 'ما تدين به الشركة لكل مورد وما يدين به كل عميل، من الدفاتر، في أي تاريخ.'],
  steps: [
    ['Choose the date in **On**.', 'اختر التاريخ في **في تاريخ**.'],
    ['Press a name to see its account: deliveries, VAT, payments, invoices and money received.', 'اضغط أي اسم لرؤية حسابه: التوريدات والضريبة والمدفوعات والفواتير والمبالغ المستلمة.'],
  ],
  tips: [
    ['Use it with **Statement Check** to agree a supplier’s statement.', 'استخدمه مع **مطابقة كشف الحساب** لمطابقة كشف المورد.'],
  ],
});

H('party', 'ACCOUNTANT CFO ADMIN', {
  title: ['Supplier or customer account', 'حساب المورد أو العميل'],
  what: ['Every entry with this supplier or customer, with the running balance.', 'كل القيود مع هذا المورد أو العميل، مع الرصيد المتراكم.'],
  steps: [
    ['Choose the period and press **Show**.', 'اختر الفترة واضغط **عرض**.'],
    ['A balance in brackets is owed by us; without brackets it is owed to us.', 'الرصيد بين قوسين مستحق علينا؛ وبدون أقواس مستحق لنا.'],
  ],
  tips: [],
});

// ───────────────────────── Bookkeeping ─────────────────────────
H('journals', 'ACCOUNTANT', {
  title: ['Manual Journals', 'القيود اليدوية'],
  what: ['Entries the system cannot make by itself: accruals, prepayments, zakat, opening balances, corrections.', 'القيود التي لا يستطيع النظام إنشاءها بنفسه: المستحقات والمدفوعات مقدمًا والزكاة والأرصدة الافتتاحية والتصحيحات.'],
  steps: [
    ['Press **New journal**, choose the date and say what it is for.', 'اضغط **قيد جديد**، واختر التاريخ واكتب الغرض منه.'],
    ['Add the lines: account, debit or credit, and the branch or cost center if it belongs to one.', 'أضف السطور: الحساب، مدين أو دائن، والفرع أو مركز التكلفة إن كان يخصه.'],
    ['When debits equal credits, send it. The CFO posts it or returns it to you.', 'عندما يتساوى المدين والدائن، أرسله. المدير المالي يرحّله أو يعيده إليك.'],
    ['You can withdraw a journal while it is waiting.', 'يمكنك سحب القيد ما دام بانتظار الاعتماد.'],
  ],
  tips: [
    ['Opening balances: choose **Opening balance** as the kind, so they are kept apart from day-to-day journals.', 'الأرصدة الافتتاحية: اختر **رصيد افتتاحي** كنوع للقيد، لتبقى منفصلة عن القيود اليومية.'],
  ],
});

H('journals', 'CFO', {
  title: ['Manual Journals', 'القيود اليدوية'],
  what: ['Journals written by accounts wait for you to post them. Your own journals post at once.', 'القيود التي يكتبها المحاسب تنتظر ترحيلك. وقيودك أنت تُرحَّل فورًا.'],
  steps: [
    ['Open a journal that is **Waiting for the CFO**.', 'افتح قيدًا **بانتظار المدير المالي**.'],
    ['Check the lines and press **Post** or **Return** with a note.', 'راجع السطور واضغط **ترحيل** أو **إعادة** مع ملاحظة.'],
    ['To undo a posted journal, open it and press **Reverse**: a reversing journal is posted on the date you choose.', 'للتراجع عن قيد مرحّل، افتحه واضغط **عكس**: يُرحَّل قيد عكسي في التاريخ الذي تختاره.'],
  ],
  tips: [],
});

H('journals', 'ADMIN', {
  title: ['Manual Journals', 'القيود اليدوية'],
  what: ['The journals written by accounts and posted by the CFO. You can read them.', 'القيود التي يكتبها المحاسب ويرحّلها المدير المالي. يمكنك الاطلاع عليها.'],
  steps: [['Press a journal to see its lines and who wrote and posted it.', 'اضغط أي قيد لرؤية سطوره ومن كتبه ومن رحّله.']],
  tips: [],
});

H('journals/new', 'ACCOUNTANT CFO', {
  title: ['New journal', 'قيد جديد'],
  what: ['Write a journal: at least two lines, debits equal to credits.', 'اكتب قيدًا: سطران على الأقل، والمدين يساوي الدائن.'],
  steps: [
    ['Choose the kind, the date and say what it is for.', 'اختر النوع والتاريخ واكتب الغرض منه.'],
    ['For each line choose the account and type the debit or the credit.', 'لكل سطر اختر الحساب واكتب المدين أو الدائن.'],
    ['The totals at the bottom must be equal before you can save.', 'يجب أن يتساوى المجموعان في الأسفل قبل الحفظ.'],
  ],
  tips: [
    ['A date in a closed month is refused: closed months never change.', 'التاريخ في شهر مقفل مرفوض: الأشهر المقفلة لا تتغير.'],
  ],
});

H('journals/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Journal', 'القيد اليدوي'],
  what: ['One manual journal, its lines and what happened to it.', 'قيد يدوي واحد وسطوره وما حدث له.'],
  steps: [
    ['The buttons at the top show what you can do now: post, return, withdraw or reverse.', 'الأزرار في الأعلى تُظهر ما يمكنك فعله الآن: ترحيل أو إعادة أو سحب أو عكس.'],
  ],
  tips: [],
});

H('petty', 'ACCOUNTANT', {
  title: ['Petty Cash', 'العهدة النقدية'],
  what: ['The cash boxes at head office: top-ups, spending with receipts, counts and money taken back. Branches keep no petty cash.', 'صناديق النقد في المكتب الرئيسي: التعبئة، والصرف بالإيصالات، والجرد، وسحب المبالغ. لا تحتفظ الفروع بعهدة نقدية.'],
  steps: [
    ['Press **New box** once for each office that keeps cash; set its usual amount and the reminder level.', 'اضغط **صندوق جديد** مرة لكل مكتب يحتفظ بنقد؛ وحدد مبلغه المعتاد وحد التذكير.', '#pc-box'],
    ['Press **Record spending** with the receipt. Up to the second-person amount (shown at the top; SAR 500 unless the CFO changes it) it is posted at once; above it, it waits under **Waiting for a second person** for another accountant or the CFO to post it, never the one who recorded it.', 'اضغط **تسجيل صرف** مع الإيصال. حتى مبلغ الشخص الثاني (يظهر في الأعلى؛ 500 ريال ما لم يغيّره المدير المالي) يُرحَّل فورًا، وفوقه ينتظر تحت **بانتظار شخص ثانٍ** محاسبًا آخر أو المدير المالي لترحيله، ولا يستطيع من سجّله ترحيله.', '#pc-spend'],
    ['Press **Top up** to put money back into a box from a bank or cash account.', 'اضغط **تعبئة** لإعادة المال إلى الصندوق من حساب بنكي أو نقدي.', '#pc-top'],
    ['Press **Count the box** and enter the cash counted: any shortage or extra is booked by itself.', 'اضغط **جرد الصندوق** وأدخل النقد المعدود: أي عجز أو زيادة يُقيَّد تلقائيًا.', '#pc-count'],
  ],
  tips: [
    ['Nothing is deleted. A mistake is cancelled with a reason.', 'لا يُحذف شيء. الخطأ يُلغى مع ذكر السبب.'],
    ['You get a reminder when a box falls below its reminder level.', 'يصلك تذكير عندما ينخفض الصندوق تحت حد التذكير.'],
  ],
});

H('petty', 'CFO ADMIN', {
  title: ['Petty Cash', 'العهدة النقدية'],
  what: ['The cash boxes at head office, what is in them and what was spent.', 'صناديق النقد في المكتب الرئيسي، وما فيها وما صُرف منها.'],
  steps: [
    ['Press a box to see only its records.', 'اضغط صندوقًا لرؤية سجلاته فقط.'],
    ['Use **Waiting for a second person** to see spending above the second-person amount that another accountant or the CFO must post; the person who recorded it cannot.', 'استخدم **بانتظار شخص ثانٍ** لرؤية الصرف الذي يتجاوز مبلغ الشخص الثاني ويجب أن يرحّله محاسب آخر أو المدير المالي؛ ولا يستطيع من سجّله ترحيله.'],
    ['CFO: open a waiting record and press **Post** (or **Return** with a reason). **Change the amount** sets the amount above which a second person must post (SAR 500 to start).', 'المدير المالي: افتح السجل المنتظر واضغط **ترحيل** (أو **إعادة** مع ذكر السبب). و**تغيير المبلغ** يحدد المبلغ الذي يلزم فوقه شخص ثانٍ للترحيل (500 ريال في البداية).'],
  ],
  tips: [
    ['The CFO can cancel a posted record with a reason; the books are corrected by themselves.', 'يمكن للمدير المالي إلغاء سجل مرحّل مع ذكر السبب؛ وتُصحَّح الدفاتر تلقائيًا.'],
  ],
});

H('receivables', 'ACCOUNTANT', {
  title: ['Customers', 'العملاء'],
  what: ['Companies you invoice (catering, events, corporate meals), their invoices, the money they pay and who is late.', 'الشركات التي تصدر لها فواتير (التموين، المناسبات، وجبات الشركات)، وفواتيرها، وما تدفعه، ومن تأخر في السداد.'],
  steps: [
    ['Press **New customer** and enter the name (also in Arabic), VAT number, national address and days to pay.', 'اضغط **عميل جديد** وأدخل الاسم (وبالعربية أيضًا) والرقم الضريبي والعنوان الوطني ومدة السداد.', '#c-new'],
    ['Press **New invoice** to record an invoice.', 'اضغط **فاتورة جديدة** لتسجيل فاتورة.'],
    ['When a customer pays, press **Money received**: it is set against the oldest open invoices by itself.', 'عندما يدفع العميل، اضغط **مبلغ مستلم**: يُخصم من أقدم الفواتير المفتوحة تلقائيًا.', '#r-new'],
    ['Open **Aging** to see who is late and by how much.', 'افتح **أعمار الديون** لترى من تأخر وبكم.'],
  ],
  tips: [
    ['You get a reminder when an invoice becomes overdue, and every week after.', 'يصلك تذكير عندما تتأخر فاتورة، ثم كل أسبوع بعد ذلك.'],
    ['Once the invoices to companies are linked to ZATCA (**Branch POS**, **ZATCA**), each one is sent to ZATCA by itself. Give it to the customer after ZATCA has accepted it. Until then, make the official e-invoice in the e-invoicing system and keep its number on the invoice.', 'بعد ربط فواتير الشركات بهيئة الزكاة (**نقاط البيع في الفروع** ثم **هيئة الزكاة**) تُرسل كل فاتورة إلى الهيئة تلقائيًا. سلّمها للعميل بعد أن تقبلها الهيئة. وقبل الربط أصدر الفاتورة الرسمية من نظام الفوترة الإلكترونية واحفظ رقمها على الفاتورة.'],
    ['**Tax details missing** beside a customer: ZATCA would refuse its invoice. Press the edit button and complete the details.', '**بيانات ضريبية ناقصة** بجانب العميل: سترفض هيئة الزكاة فاتورته. اضغط زر التعديل وأكمل البيانات.'],
  ],
});

H('receivables', 'CFO ADMIN', {
  title: ['Customers', 'العملاء'],
  what: ['Companies the company invoices, what they owe and who is late.', 'الشركات التي تصدر لها الشركة فواتير، وما عليها، ومن تأخر في السداد.'],
  steps: [
    ['Open **Aging** to see who is late and by how much.', 'افتح **أعمار الديون** لترى من تأخر وبكم.'],
    ['Press a customer to see its statement of account.', 'اضغط عميلًا لرؤية كشف حسابه.'],
  ],
  tips: [
    ['The CFO can cancel an invoice or a receipt entered by mistake, with a reason.', 'يمكن للمدير المالي إلغاء فاتورة أو سند قبض أُدخل بالخطأ، مع ذكر السبب.'],
    ['An invoice that takes a customer over their credit limit is issued only by the CFO: accounts are stopped and the CFO is told. A customer with no limit is not checked.', 'الفاتورة التي تتجاوز بالعميل حد ائتمانه لا يصدرها إلا المدير المالي: تُوقف الحسابات ويُبلَّغ المدير المالي. والعميل بلا حد لا يُفحص.'],
  ],
});

H('direct-sales', 'ACCOUNTANT CFO ADMIN', {
  title: ['Direct Sales', 'المبيعات المباشرة'],
  what: ['Goods the warehouse or factory sells straight to a customer, from the sale to its invoice.', 'بضاعة يبيعها المستودع أو المصنع إلى العميل مباشرة، من البيع حتى فاتورته.'],
  steps: [
    ['**Not invoiced yet** shows sales that need the CFO to approve a price, or accounts to issue the invoice.', '**لم تصدر فاتورتها** تعرض المبيعات التي تحتاج موافقة المدير المالي على السعر، أو إصدار الحسابات للفاتورة.', '.seg'],
    ['Press a sale to open it.', 'اضغط على البيع لفتحه.'],
  ],
  tips: [
    ['Only a warehouse or factory manager records a sale. Accounts add new customers in **Customers**.', 'مدير المستودع أو المصنع فقط يسجّل البيع. وتضيف الحسابات العملاء الجدد في **العملاء**.'],
  ],
});

H('direct-sales/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['One sale', 'بيع واحد'],
  what: ['What is sold, the price against the list price and the cost, and what the customer already owes.', 'ما يُباع، والسعر مقارنة بسعر القائمة والتكلفة، وما على العميل حاليًا.'],
  steps: [
    ['The CFO presses **Approve price** or **Reject price** when a price is not the list price.', 'يضغط المدير المالي **الموافقة على السعر** أو **رفض السعر** عندما يختلف السعر عن القائمة.'],
    ['Accounts press **Issue invoice** (over the customer’s credit limit, only the CFO can). The stock, the cost and what the customer owes change at once.', 'تضغط الحسابات **إصدار الفاتورة** (وإن تجاوز حد ائتمان العميل فالمدير المالي وحده). يتغير المخزون والتكلفة والمستحق على العميل في الوقت نفسه.'],
    ['Goods came back? Open the invoice and press **Return goods**.', 'عادت بضاعة؟ افتح الفاتورة واضغط **إرجاع بضاعة**.'],
  ],
  tips: [
    ['When the invoices to companies are linked to ZATCA, the tax invoice goes there by itself. Otherwise make it in the e-invoicing system and keep its number on the invoice.', 'عند ربط فواتير الشركات بهيئة الزكاة تُرسل الفاتورة الضريبية إليها تلقائيًا. وإلا فأصدرها من نظام الفوترة الإلكترونية واحفظ رقمها على الفاتورة.'],
    ['If the CFO cancels the invoice, the goods go back into stock by themselves.', 'إذا ألغى المدير المالي الفاتورة تعود البضاعة إلى المخزون تلقائيًا.'],
  ],
});

H('selling-prices', 'CFO', {
  title: ['Selling Prices', 'أسعار البيع'],
  what: ['The price list for goods sold from the warehouse or factory, before VAT.', 'قائمة أسعار البضاعة المبيعة من المستودع أو المصنع، قبل الضريبة.'],
  steps: [
    ['Choose the day the new prices start: today or later.', 'اختر يوم بدء الأسعار الجديدة: اليوم أو بعده.', '#speff'],
    ['Type the **New price** next to each item. **Margin** compares the price with the cost price.', 'اكتب **السعر الجديد** بجانب كل صنف. يقارن **هامش الربح** السعر بسعر التكلفة.'],
    ['Press **Save new prices**.', 'اضغط **حفظ الأسعار الجديدة**.', '#spsave'],
  ],
  tips: [
    ['Any other price, higher or lower, comes to you for approval.', 'أي سعر آخر، أعلى أو أقل، يصل إليك للموافقة.'],
    ['Sales already recorded keep the price they were recorded with.', 'تحتفظ المبيعات المسجلة بالسعر الذي سُجّلت به.'],
  ],
});

H('selling-prices', 'ACCOUNTANT ADMIN', {
  title: ['Selling Prices', 'أسعار البيع'],
  what: ['The price list the CFO sets for goods sold from the warehouse or factory, before VAT.', 'قائمة الأسعار التي يحددها المدير المالي للبضاعة المبيعة من المستودع أو المصنع، قبل الضريبة.'],
  steps: [
    ['Filter by warehouse or factory, or search for an item.', 'صفِّ حسب المستودع أو المصنع، أو ابحث عن صنف.', '#spf'],
    ['**History** shows every price an item had and who set it.', 'يعرض **السجل** كل أسعار الصنف ومن حددها.'],
  ],
  tips: [],
});

H('customers/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Statement of account', 'كشف حساب العميل'],
  what: ['A customer’s invoices, credit notes and payments with the running balance — ready to print and send.', 'فواتير العميل وإشعارات الدائن والمدفوعات مع الرصيد المتراكم — جاهز للطباعة والإرسال.'],
  steps: [
    ['Choose the period and press **Show**.', 'اختر الفترة واضغط **عرض**.'],
    ['Press **Print / PDF** to send it to the customer.', 'اضغط **طباعة / PDF** لإرساله إلى العميل.'],
  ],
  tips: [],
});

H('cust-invoices/new', 'ACCOUNTANT', {
  title: ['New customer invoice', 'فاتورة عميل جديدة'],
  what: ['Record an invoice to a customer. Prices are before VAT; VAT is added on the sum of the lines.', 'سجّل فاتورة لعميل. الأسعار قبل الضريبة؛ وتُحسب الضريبة على مجموع البنود.'],
  steps: [
    ['Choose the customer, the date and the branch if the work was done by a branch.', 'اختر العميل والتاريخ والفرع إن كان العمل من فرع.'],
    ['Leave the due date empty to use the customer’s days to pay.', 'اترك تاريخ الاستحقاق فارغًا لاستخدام مدة السداد الخاصة بالعميل.'],
    ['Add the lines and check the totals, then press **Save invoice**.', 'أضف السطور وراجع المجاميع، ثم اضغط **حفظ الفاتورة**.'],
  ],
  tips: [
    ['If the invoice takes the customer over their credit limit, it is stopped and the CFO is told: only the CFO can issue it.', 'إذا تجاوزت الفاتورة بالعميل حد ائتمانه تُوقف ويُبلَّغ المدير المالي: وهو وحده من يصدرها.'],
    ['If the ERP says ZATCA needs more details of the customer, press **Add the details**. The lines you typed stay.', 'إذا ظهر أن هيئة الزكاة تحتاج إلى بيانات أكثر للعميل، اضغط **أضف البيانات**. تبقى البنود التي كتبتها.'],
    ['When the official e-invoice is made in the e-invoicing system, enter its number so both records can be matched.', 'عندما تصدر الفاتورة الرسمية من نظام الفوترة الإلكترونية، أدخل رقمها لتتم مطابقة السجلين.'],
  ],
});

H('cust-invoices/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Customer invoice', 'فاتورة العميل'],
  what: ['One invoice or credit note, what was paid against it and what is still owed.', 'فاتورة أو إشعار دائن واحد، وما دُفع مقابله وما زال مستحقًا.'],
  steps: [
    ['Accounts press **Credit note** to lower what is owed (returns, discounts).', 'يضغط المحاسب **إشعار دائن** لتخفيض المستحق (المرتجعات والخصومات).'],
    ['Press **Print / PDF** for a copy.', 'اضغط **طباعة / PDF** للحصول على نسخة.'],
  ],
  tips: [
    ['Only the CFO cancels an invoice, and only when nothing has been paid or credited on it.', 'المدير المالي وحده يلغي الفاتورة، وفقط إن لم يُدفع أو يُخصم منها شيء.'],
  ],
});

H('fixed-assets', 'ACCOUNTANT', {
  title: ['Fixed Assets', 'الأصول الثابتة'],
  what: ['Equipment, vehicles and fit-out the company owns. Depreciation is booked at the end of every month by itself.', 'المعدات والمركبات والتجهيزات التي تملكها الشركة. ويُقيَّد الإهلاك في نهاية كل شهر تلقائيًا.'],
  steps: [
    ['Press **New asset**: name, kind, where it is, the date it went into use, cost, VAT and useful life in months.', 'اضغط **أصل جديد**: الاسم والنوع والمكان وتاريخ بدء الاستخدام والتكلفة والضريبة والعمر الإنتاجي بالأشهر.', '#fa-new'],
    ['Say how it was paid for: on credit from a supplier, paid from a bank, or already owned when the books started.', 'حدّد طريقة الدفع: آجل من مورد، أو مدفوع من بنك، أو مملوك قبل بدء الدفاتر.'],
    ['When it is sold or thrown away, open it and press **Sold or written off**.', 'عند بيعه أو التخلص منه، افتحه واضغط **بيع أو شطب**.'],
  ],
  tips: [
    ['Nothing is assumed: the useful life is always what you enter.', 'لا يُفترض شيء: العمر الإنتاجي هو دائمًا ما تدخله أنت.'],
  ],
});

H('fixed-assets', 'CFO ADMIN', {
  title: ['Fixed Assets', 'الأصول الثابتة'],
  what: ['Equipment, vehicles and fit-out the company owns, their book value and monthly depreciation.', 'المعدات والمركبات والتجهيزات التي تملكها الشركة، وقيمتها الدفترية وإهلاكها الشهري.'],
  steps: [
    ['Press an asset to see its depreciation month by month.', 'اضغط أصلًا لرؤية إهلاكه شهرًا بشهر.'],
  ],
  tips: [],
});

H('fixed-assets/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Fixed asset', 'الأصل الثابت'],
  what: ['One asset: what it cost, how much is depreciated, its book value and the full depreciation plan.', 'أصل واحد: تكلفته، وما أُهلك منه، وقيمته الدفترية، وخطة الإهلاك كاملة.'],
  steps: [
    ['Grey months are still to come; **Booked** months are in the books.', 'الأشهر الرمادية لم تأتِ بعد؛ والأشهر المكتوب عليها **مُقيَّد** موجودة في الدفاتر.'],
    ['Accounts can **Change** it or record it as **Sold or written off**; the gain or loss is booked by itself.', 'يمكن للمحاسب **تعديله** أو تسجيله **بيع أو شطب**؛ ويُقيَّد الربح أو الخسارة تلقائيًا.'],
    ['For equipment and vehicles, the **Maintenance record** opens the asset with its repairs and status; see all of them in the **Asset Register**.', 'للمعدات والمركبات يفتح **سجل الصيانة** الأصل بإصلاحاته وحالته؛ وتراها كلها في **سجل الأصول**.'],
  ],
  tips: [],
});

H('vat', 'CFO', {
  title: ['VAT Return', 'إقرار ضريبة القيمة المضافة'],
  what: ['The VAT return worked out from the books, box by box, with every document behind it.', 'إقرار ضريبة القيمة المضافة محسوبًا من الدفاتر، خانة بخانة، مع كل مستند خلفه.'],
  steps: [
    ['It opens on the period to file next. Check the figures and the documents.', 'يفتح على الفترة التالية للتقديم. راجع الأرقام والمستندات.'],
    ['File the return on the ZATCA portal as usual, then press **Record as filed** with the reference.', 'قدّم الإقرار في بوابة هيئة الزكاة كالمعتاد، ثم اضغط **تسجيل كمُقدَّم** مع المرجع.', '#vat-file'],
    ['When the VAT is paid, press **Paid** on that return and choose the bank.', 'عند دفع الضريبة، اضغط **مدفوع** على ذلك الإقرار واختر البنك.'],
    ['Use **Monthly or quarterly** to match how the company files.', 'استخدم **شهري أو ربع سنوي** ليطابق طريقة تقديم الشركة.', '#vat-kind'],
  ],
  tips: [
    ['You and accounts get a reminder 10 days before a return is due.', 'يصلك أنت والمحاسب تذكير قبل 10 أيام من موعد الإقرار.'],
  ],
});

H('vat', 'ACCOUNTANT ADMIN', {
  title: ['VAT Return', 'إقرار ضريبة القيمة المضافة'],
  what: ['The VAT return worked out from the books, box by box, with every document behind it.', 'إقرار ضريبة القيمة المضافة محسوبًا من الدفاتر، خانة بخانة، مع كل مستند خلفه.'],
  steps: [
    ['Choose the period and check the figures and the documents.', 'اختر الفترة وراجع الأرقام والمستندات.'],
    ['Press a document to open its entry in the books.', 'اضغط أي مستند لفتح قيده في الدفاتر.'],
  ],
  tips: [
    ['The CFO records the return as filed and as paid.', 'المدير المالي يسجّل الإقرار كمُقدَّم وكمدفوع.'],
  ],
});

H('bank-book', 'ACCOUNTANT CFO', {
  title: ['Bank Lines to Book', 'حركات بنكية للقيد'],
  what: ['Bank lines that are not a supplier or recurring payment (bank charges, card settlements, transfers): choose where each one goes.', 'الحركات البنكية التي ليست دفعة مورد أو دفعة متكررة (رسوم بنكية، تسويات بطاقات، تحويلات): اختر أين تذهب كل منها.'],
  steps: [
    ['For each line press **Book** and choose an account or a paid payment request, or **Leave out** of the books with a reason.', 'لكل حركة اضغط **قيد** واختر حسابًا أو طلب دفع مدفوعًا، أو **استبعاد** من الدفاتر مع ذكر السبب.'],
    ['Press **New rule** to book every future line with the same words by itself.', 'اضغط **قاعدة جديدة** لقيد كل حركة مستقبلية بنفس الكلمات تلقائيًا.'],
  ],
  tips: [],
});

H('books-check', 'ACCOUNTANT CFO ADMIN', {
  title: ['Books Check', 'فحص الدفاتر'],
  what: ['A check list before closing a month: what is still missing or does not agree.', 'قائمة فحص قبل إقفال الشهر: ما زال ناقصًا أو غير مطابق.'],
  steps: [
    ['Choose the month.', 'اختر الشهر.'],
    ['Each red line says what is wrong and has a link to fix it.', 'كل سطر أحمر يقول ما الخطأ وفيه رابط لإصلاحه.'],
    ['When everything is green, close the month in **Month-End**.', 'عندما يصبح كل شيء أخضر، أقفل الشهر من **إقفال الشهر**.'],
  ],
  tips: [
    ['Accounts get a reminder between the 3rd and the 10th if last month is still open.', 'يصل المحاسب تذكير بين اليوم 3 واليوم 10 إن كان الشهر الماضي ما زال مفتوحًا.'],
  ],
});

H('chart', 'ACCOUNTANT CFO', {
  title: ['Chart of Accounts', 'دليل الحسابات'],
  what: ['The list of accounts of the books. The main accounts are made by the system; you can add your own.', 'قائمة حسابات الدفاتر. الحسابات الرئيسية ينشئها النظام؛ ويمكنك إضافة حساباتك.'],
  steps: [
    ['Press **New account**, choose the kind and group, and give it a code and a name in English and Arabic.', 'اضغط **حساب جديد**، واختر النوع والمجموعة، وأعطه رمزًا واسمًا بالعربية والإنجليزية.'],
    ['Switch off an account you no longer use; accounts with entries are never deleted.', 'أوقف الحساب الذي لم تعد تستخدمه؛ والحسابات التي لها قيود لا تُحذف أبدًا.'],
  ],
  tips: [],
});

H('chart', 'ADMIN', {
  title: ['Chart of Accounts', 'دليل الحسابات'],
  what: ['The list of accounts of the books.', 'قائمة حسابات الدفاتر.'],
  steps: [['Press an account to see its statement.', 'اضغط أي حساب لرؤية كشفه.']],
  tips: [],
});

H('gl-mappings', 'ACCOUNTANT CFO', {
  title: ['Books Settings', 'إعدادات الدفاتر'],
  what: ['Where things go in the books: the account of each expense category, the branch of each cost center, the bank each payment was paid from, and the first month of the financial year.', 'أين تذهب الأشياء في الدفاتر: حساب كل فئة مصروفات، وفرع كل مركز تكلفة، والبنك الذي دُفعت منه كل دفعة، وأول شهر في السنة المالية.'],
  steps: [
    ['Change a choice and it is saved at once; the books are updated by themselves.', 'غيّر أي اختيار وسيُحفظ فورًا؛ وتُحدَّث الدفاتر تلقائيًا.'],
    ['Tie every “paid from” text to its bank, so no payment is left in “Payments not yet tied to a bank account”.', 'اربط كل نص "مدفوع من" ببنكه، حتى لا تبقى أي دفعة في "مدفوعات لم تُربط بحساب بنكي".'],
  ],
  tips: [],
});
