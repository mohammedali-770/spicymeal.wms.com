// Help content: finance screens (accountant, CFO, and the administrator where they share a screen).

// ───────────────────────── Your day ─────────────────────────
H('_intro', 'ACCOUNTANT', {
  title: ['Accountant — how your day works', 'المحاسب — كيف يسير يومك'],
  what: ['You check invoices, prepare payments for the CFO and keep the bank matched.', 'تدقق الفواتير، وتجهّز الدفعات للمدير المالي، وتُبقي البنك مطابقًا.'],
  steps: [
    ['Start on **Overview** (in **My Day**) to see what is waiting for you.', 'ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما ينتظرك.'],
    ['In **Supplier Invoices**, check each invoice and mark it as checked.', 'في **فواتير الموردين**، دقّق كل فاتورة وحدّدها كمُدققة.'],
    ['In **Payment Requests**, send the checked invoices of one supplier to the CFO.', 'في **طلبات الدفع**، أرسل الفواتير المُدققة لمورد واحد إلى المدير المالي.'],
    ['Check **Payables Calendar** and **Due Payments**, and record recurring payments as you pay them.', 'راجع **تقويم المستحقات** و**المدفوعات المستحقة**، وسجّل المدفوعات المتكررة عند دفعها.'],
    ['Import the bank file in **Bank Statement** every few days and match each line: payment requests the CFO marked paid are tied to their line, and money from customers pays their invoices.', 'استورد ملف البنك في **كشف الحساب البنكي** كل بضعة أيام وطابق كل حركة: تُربط طلبات الدفع التي سجّلها المدير المالي مدفوعة بحركتها، ويسدد المبلغ الوارد من العملاء فواتيرهم.'],
    ['Open **Supplier Accounts** to see what each supplier is owed, their open invoices and their statement.', 'افتح **حسابات الموردين** لترى المستحق لكل مورد وفواتيره المفتوحة وكشف حسابه.'],
    ['Each week, check **Payment Reports** and compare supplier statements in **Statement Check**.', 'كل أسبوع، راجع **تقارير المدفوعات** وقارن كشوف الموردين في **مطابقة كشف الحساب**.'],
    ['At month end, update **Item Costs**, run the **Books Check**, then close the month in **Month-End**.', 'في نهاية الشهر، حدّث **تكاليف الأصناف**، وشغّل **فحص الدفاتر**، ثم أقفل الشهر من **إقفال الشهر**.'],
    ['The books keep themselves: the **Balance Sheet**, **Profit & Loss** and **Cash Flow** are ready at any time. You post petty cash, customer invoices, assets and manual journals.', 'الدفاتر تُحدَّث تلقائيًا: **قائمة المركز المالي** و**الأرباح والخسائر** و**التدفقات النقدية** جاهزة في أي وقت. وأنت ترحّل العهدة النقدية وفواتير العملاء والأصول والقيود اليدوية.'],
  ],
  tips: [
    ['The CFO approves and pays. To adjust an amount, cancel a due payment or reverse a payment, you ask the CFO.', 'المدير المالي يوافق ويدفع. لتعديل مبلغ أو إلغاء دفعة مستحقة أو عكس دفعة، تطلب ذلك من المدير المالي.'],
  ],
});

H('_intro', 'CFO', {
  title: ['CFO — how your day works', 'المدير المالي — كيف يسير يومك'],
  what: ['You approve and pay supplier payments, decide on change requests and watch the money across the company.', 'توافق على مدفوعات الموردين وتدفعها، وتبتّ في طلبات التغيير، وتتابع الأموال في الشركة كلها.'],
  steps: [
    ['Start on **Overview** (in **My Day**): check **Waiting for your approval** and **Approved — to pay**.', 'ابدأ من **نظرة عامة** (ضمن **يومي**): راجع **بانتظار موافقتك** و**موافق عليه — للدفع**.'],
    ['Press **Review payment requests**, open each request and **Approve** it or **Return to accounts**.', 'اضغط **مراجعة طلبات الدفع**، وافتح كل طلب ثم اختر **موافقة** أو **إعادة للحسابات**.'],
    ['After the bank transfer, open the request and press **Mark as paid** with the transfer reference.', 'بعد التحويل البنكي، افتح الطلب واضغط **تحديد كمدفوع** مع مرجع التحويل.'],
    ['Open **Change Requests** and approve or reject what the accountant asked for.', 'افتح **طلبات التغيير** ووافق أو ارفض ما طلبه المحاسب.'],
    ['Look at **Dashboard** and **Branch Scorecard** for the overall picture.', 'راجع **لوحة المتابعة** و**تقييم الفروع** لرؤية الصورة العامة.'],
    ['Set the monthly figures in **Budgets** and compare spending with them.', 'حدّد أرقام الشهر في **الميزانيات** وقارن الصرف بها.'],
    ['After each month, close the bank month in **Reconciliation**.', 'بعد كل شهر، أغلق شهر البنك من **المطابقة**.'],
    ['The books keep themselves: open the **Books Dashboard**, **Balance Sheet** or **Profit & Loss** at any time; post the journals accounts send you and record the VAT return.', 'الدفاتر تُحدَّث تلقائيًا: افتح **لوحة الدفاتر** أو **قائمة المركز المالي** أو **الأرباح والخسائر** في أي وقت؛ ورحّل القيود التي يرسلها المحاسب وسجّل إقرار الضريبة.'],
  ],
  tips: [
    ['Payments above the limit also need the administrator to approve them before you can mark them as paid.', 'الدفعات التي تتجاوز الحد تحتاج اعتماد مدير النظام قبل أن تحددها كمدفوعة.'],
  ],
});

// ───────────────────────── Home ─────────────────────────
H('home', 'ACCOUNTANT', {
  title: ['Accounts', 'الحسابات'],
  what: ['Your starting page: what is waiting for you, what is owed to suppliers and how the month is going.', 'صفحة البداية: ما ينتظرك، وما هو مستحق للموردين، وكيف يسير الشهر.'],
  steps: [
    ['Press **New payment request** to start a payment to a supplier.', 'اضغط **طلب دفع جديد** لبدء دفعة لمورد.'],
    ['Check your work tiles: **Supplier invoices to check (90 days)**, **Checked — ready for a payment request**, **Maintenance bills to check** and **Requests waiting for CFO**.', 'راجع بطاقات عملك: **فواتير موردين للتدقيق (90 يوم)** و**مُدققة — جاهزة لطلب دفع** و**فواتير صيانة للتدقيق** و**طلبات بانتظار المدير المالي**.'],
    ['Watch the money tiles, such as **Overdue to suppliers (SAR)**; tap any tile to open its list.', 'تابع بطاقات المبالغ مثل **متأخرات للموردين (ريال)**؛ واضغط أي بطاقة لفتح قائمتها.'],
    ['Some tiles appear only when something needs attention, such as **Bank lines still to match**.', 'تظهر بعض البطاقات فقط عند وجود ما يحتاج متابعة، مثل **حركات بنكية بانتظار المطابقة**.'],
    ['In **Top branches this month**, tap a branch to open its statement, or press **All branches**.', 'في **أعلى الفروع هذا الشهر**، اضغط فرعًا لفتح كشفه، أو اضغط **كل الفروع**.'],
  ],
  tips: [
    ['**Items without a cost price** and **Last closed month** remind you of month-end work.', '**أصناف بدون سعر تكلفة** و**آخر شهر مُقفل** تذكّرك بأعمال نهاية الشهر.'],
  ],
});

H('home', 'CFO', {
  title: ['CFO', 'المدير المالي'],
  what: ['Your starting page: payments waiting for you, money owed to suppliers and how the month is going.', 'صفحة البداية: الدفعات التي تنتظرك، والمستحق للموردين، وكيف يسير الشهر.'],
  steps: [
    ['Press **Review payment requests** to see the requests waiting for your approval.', 'اضغط **مراجعة طلبات الدفع** لرؤية الطلبات التي تنتظر موافقتك.'],
    ['Check **Waiting for your approval** and **Approved — to pay**.', 'راجع **بانتظار موافقتك** و**موافق عليه — للدفع**.'],
    ['Watch the money tiles, such as **Overdue to suppliers (SAR)**, **Open payment requests (SAR)** and **Paid this month (SAR)**.', 'تابع بطاقات المبالغ مثل **متأخرات للموردين (ريال)** و**طلبات الدفع المفتوحة (ريال)** و**المدفوع هذا الشهر (ريال)**.'],
    ['Some tiles appear only when needed, such as **Change requests waiting for the CFO**, **Payments waiting for the administrator** and **Budget areas over budget**.', 'تظهر بعض البطاقات عند الحاجة فقط، مثل **طلبات تغيير بانتظار المدير المالي** و**مدفوعات بانتظار مدير النظام** و**بنود تجاوزت الميزانية**.'],
    ['Tap any tile to open the list behind it.', 'اضغط أي بطاقة لفتح القائمة الخاصة بها.'],
    ['In **Top branches this month**, tap a branch to open its statement, or press **All branches**.', 'في **أعلى الفروع هذا الشهر**، اضغط فرعًا لفتح كشفه، أو اضغط **كل الفروع**.'],
  ],
});

// ───────────────────────── Branch figures and stock ─────────────────────────
H('summary', 'ACCOUNTANT CFO', {
  title: ['All Branches', 'كل الفروع'],
  what: ['The value of accepted quantities for each branch over a period, at cost.', 'قيمة الكميات المقبولة لكل فرع خلال فترة، بسعر التكلفة.'],
  steps: [
    ['Choose **From** and **To**, or press **This month** or **Last month**, then press **Show**.', 'اختر **من** و**إلى**، أو اضغط **هذا الشهر** أو **الشهر الماضي**، ثم اضغط **عرض**.', '#sf'],
    ['Tap a branch to open its statement for the month.', 'اضغط فرعًا لفتح كشفه للشهر.'],
    ['If a warning says some lines have no cost price, press **Set item costs** to fix them.', 'إذا ظهر تنبيه بأن بعض البنود بلا سعر تكلفة، اضغط **تحديد تكاليف الأصناف** لإصلاحها.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

H('statement', 'ACCOUNTANT CFO', {
  title: ['Branch Statement', 'كشف الفرع'],
  what: ['What one branch received in a month and its value at cost, with receiving differences and returns.', 'ما استلمه فرع واحد خلال شهر وقيمته بسعر التكلفة، مع فروقات الاستلام والمرتجعات.'],
  steps: [
    ['Choose the **Branch** and the **Month**, then press **Show**.', 'اختر **الفرع** و**الشهر**، ثم اضغط **عرض**.', '#stf'],
    ['Read the statement: what was received, the differences found at receiving and what was returned.', 'اقرأ الكشف: ما تم استلامه، والفروقات عند الاستلام، وما تم إرجاعه.', '#res'],
    ['Check whether the month is closed; an open month says **Month open — figures may still change**.', 'تحقق إن كان الشهر مُقفلًا؛ الشهر المفتوح يظهر **الشهر مفتوح — قد تتغير الأرقام**.'],
    ['Press **Excel** or **Print / PDF**; they appear once a branch is chosen.', 'اضغط **إكسل** أو **طباعة / PDF**؛ يظهران بعد اختيار الفرع.'],
  ],
});

H('stock-value', 'ACCOUNTANT CFO', {
  title: ['Stock Value', 'قيمة المخزون'],
  what: ['The value of stock on hand on a chosen date, at cost.', 'قيمة المخزون الموجود في تاريخ تختاره، بسعر التكلفة.'],
  steps: [
    ['Choose **On date** and the **Source**, and tick **Include zero stock** if you want empty items too.', 'اختر **في تاريخ** و**المصدر**، وفعّل **تضمين المخزون الصفري** إن أردت الأصناف الفارغة أيضًا.', '#vf'],
    ['Read the value per item and the total.', 'اقرأ القيمة لكل صنف والإجمالي.'],
    ['If a warning lists items with no cost price, set their cost in **Item Costs**.', 'إذا ظهر تنبيه بأصناف بلا سعر تكلفة، حدّد تكلفتها في **تكاليف الأصناف**.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

H('costs', 'ACCOUNTANT', {
  title: ['Item Costs', 'تكاليف الأصناف'],
  what: ['Set the cost price of each item. Stock value, branch statements and yield all use it.', 'حدّد سعر التكلفة لكل صنف. تعتمد عليه قيمة المخزون وكشوف الفروع والإنتاجية.'],
  steps: [
    ['Filter by **Source** or **Search**, or tick **Only items without a cost**.', 'صفِّ حسب **المصدر** أو **بحث**، أو اختر الأصناف التي بلا تكلفة فقط.', '#cf'],
    ['Choose **New prices start on** and add a **Note (optional)**.', 'اختر **الأسعار الجديدة تبدأ من** وأضف **ملاحظة (اختياري)**.', '#eff'],
    ['Type the **New cost**, or press **Fill blanks with last purchase price**.', 'اكتب **التكلفة الجديدة**، أو اضغط **املأ الفراغات بآخر سعر شراء**.', '#fill'],
    ['Press **Save new costs** and confirm.', 'اضغط **حفظ التكاليف الجديدة** وأكّد.', '#csave'],
    ['Press **History** on a row to see its past costs, or **Excel** for the list.', 'اضغط **السجل** في أي سطر لرؤية تكاليفه السابقة، أو **إكسل** للقائمة.'],
  ],
  tips: [
    ['A ≠ mark means the last purchase price is more than 5% away from the cost.', 'علامة ≠ تعني أن آخر سعر شراء يختلف عن التكلفة بأكثر من 5%.'],
    ['A new cost cannot start in a month that is already closed.', 'لا يمكن أن تبدأ تكلفة جديدة في شهر مُقفل.'],
  ],
});

H('costs', 'CFO', {
  title: ['Item Costs', 'تكاليف الأصناف'],
  what: ['See the cost price of each item. Only the accountant can change costs.', 'اطّلع على سعر التكلفة لكل صنف. المحاسب وحده يغيّر التكاليف.'],
  steps: [
    ['Filter by **Source** or **Search**, or tick **Only items without a cost**.', 'صفِّ حسب **المصدر** أو **بحث**، أو اختر الأصناف التي بلا تكلفة فقط.', '#cf'],
    ['Compare the cost with the last purchase price; a ≠ mark means they differ by more than 5%.', 'قارن التكلفة بآخر سعر شراء؛ علامة ≠ تعني فرقًا يزيد عن 5%.'],
    ['Press **History** on a row to see its past costs.', 'اضغط **السجل** في أي سطر لرؤية تكاليفه السابقة.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
});

// ───────────────────────── Supplier invoices ─────────────────────────
H('invoices', 'ACCOUNTANT CFO', {
  title: ['Supplier Invoices', 'فواتير الموردين'],
  what: ['Every supplier delivery as an invoice, so the accountant can check it and pay it.', 'كل استلام من مورد كفاتورة، ليدققها المحاسب ويدفعها.'],
  steps: [
    ['Choose **From**, **To**, **Supplier**, **Source** and **Status**, then press **Show**.', 'اختر **من** و**إلى** و**المورد** و**المصدر** و**الحالة**، ثم اضغط **عرض**.', '#if'],
    ['Use **Status** to find what is left: **Needs checking**, **Checked**, **In payment request** or **Paid**.', 'استخدم **الحالة** لمعرفة المتبقي: **تحتاج تدقيق** أو **مُدققة** أو **في طلب دفع** أو **مدفوعة**.'],
    ['Tap an invoice to open and check it; tap the request link to open its payment request.', 'اضغط الفاتورة لفتحها وتدقيقها؛ واضغط رابط الطلب لفتح طلب الدفع.'],
    ['See **Totals by supplier and month** below the list.', 'اطّلع على **الإجماليات حسب المورد والشهر** أسفل القائمة.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['The list shows the last 60 days unless you change the dates. Only the accountant can check invoices.', 'تعرض القائمة آخر 60 يومًا ما لم تغيّر التواريخ. المحاسب وحده يدقق الفواتير.'],
  ],
});

H('invoices/:id', 'ACCOUNTANT', {
  title: ['Supplier invoice', 'فاتورة مورد'],
  what: ['Check one supplier invoice against the delivery and the purchase order before it is paid.', 'دقّق فاتورة مورد واحدة مقابل الاستلام وأمر الشراء قبل دفعها.'],
  steps: [
    ['Type the **Invoice no.** and correct the unit prices if needed, then press **Save**.', 'اكتب **رقم الفاتورة** وصحّح أسعار الوحدات عند الحاجة، ثم اضغط **حفظ**.', '#invno'],
    ['Look at **Compared with purchase order** to see whether it matches the order.', 'راجع **مقارنة مع أمر الشراء** لمعرفة هل تطابق الطلب.'],
    ['Press **Save & mark as checked**; add a note, which is required when the invoice differs from the order.', 'اضغط **حفظ وتحديد كمُدققة**؛ أضف ملاحظة، وهي مطلوبة إذا اختلفت الفاتورة عن الطلب.', '#icheck'],
    ['Once checked, press **Add to payment request**, or **Remove check** to correct it.', 'بعد التدقيق، اضغط **إضافة لطلب دفع**، أو **إزالة التدقيق** لتصحيحها.', '#iuncheck'],
    ['Press **Back** to return to the list.', 'اضغط **رجوع** للعودة إلى القائمة.'],
  ],
  tips: [
    ['An invoice in a payment request is locked until that request is cancelled or returned.', 'الفاتورة الموجودة في طلب دفع مقفلة حتى يُلغى الطلب أو يُعاد.'],
    ['The same invoice number from the same supplier cannot be used on two deliveries.', 'لا يمكن استخدام رقم الفاتورة نفسه من المورد نفسه في استلامين.'],
    ['You cannot save changes in a closed month.', 'لا يمكن حفظ التغييرات في شهر مُقفل.'],
  ],
});

H('invoices/:id', 'CFO', {
  title: ['Supplier invoice', 'فاتورة مورد'],
  what: ['See one supplier invoice, its prices and how it compares with the purchase order. Only the accountant can change or check it.', 'اطّلع على فاتورة مورد وأسعارها ومقارنتها بأمر الشراء. المحاسب وحده يعدّلها أو يدققها.'],
  steps: [
    ['Read the invoice number, the lines and the prices.', 'اقرأ رقم الفاتورة والبنود والأسعار.'],
    ['Look at **Compared with purchase order** to see any differences.', 'راجع **مقارنة مع أمر الشراء** لمعرفة أي فروقات.'],
    ['See whether the invoice is checked or already in a payment request.', 'تحقق هل الفاتورة مُدققة أو موجودة في طلب دفع.'],
    ['Press **Back** to return to the list.', 'اضغط **رجوع** للعودة إلى القائمة.'],
  ],
});

// ───────────────────────── Payment requests ─────────────────────────
H('requests', 'ACCOUNTANT', {
  title: ['Payment Requests', 'طلبات الدفع'],
  what: ['Combine checked supplier invoices into a payment request for the CFO, and follow each request until it is paid.', 'اجمع فواتير الموردين المُدققة في طلب دفع للمدير المالي، وتابع كل طلب حتى يُدفع.'],
  steps: [
    ['Press **New payment request** to prepare a new one.', 'اضغط **طلب دفع جديد** لتجهيز طلب جديد.'],
    ['Use the tabs **All**, **Waiting for CFO**, **Approved**, **Paid** and **Returned**.', 'استخدم التبويبات **الكل** و**بانتظار المدير المالي** و**موافق عليه** و**مدفوعة** و**مُعاد**.'],
    ['Tap a request to open it.', 'اضغط الطلب لفتحه.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['The bell tells you when one of your requests is approved, returned or paid.', 'يخبرك الجرس عند الموافقة على أحد طلباتك أو إعادته أو دفعه.'],
    ['Overdue due dates are shown in red. **Waiting for administrator** means a large payment needs the administrator after the CFO.', 'تواريخ الاستحقاق المتأخرة تظهر بالأحمر. **بانتظار مدير النظام** تعني أن الدفعة الكبيرة تحتاج اعتماده بعد المدير المالي.'],
  ],
});

H('requests', 'CFO', {
  title: ['Payment Requests', 'طلبات الدفع'],
  what: ['Supplier payments sent by accounts for your approval.', 'مدفوعات الموردين المرسلة من الحسابات لموافقتك.'],
  steps: [
    ['The list opens on **Waiting for CFO**; use the other tabs to see **Approved**, **Paid**, **Returned** or **All**.', 'تفتح القائمة على **بانتظار المدير المالي**؛ استخدم التبويبات الأخرى لرؤية **موافق عليه** و**مدفوعة** و**مُعاد** و**الكل**.'],
    ['Tap a request to open it, approve it or return it.', 'اضغط الطلب لفتحه والموافقة عليه أو إعادته.'],
    ['Check the **Approved** tab for payments still to make.', 'راجع تبويب **موافق عليه** لمعرفة الدفعات التي لم تُنفّذ بعد.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['The bell tells you when accounts send you a request, or withdraw one.', 'يخبرك الجرس عندما ترسل لك الحسابات طلبًا أو تسحبه.'],
    ['**Waiting for administrator** means the payment is above the limit and needs the administrator before you can pay it.', '**بانتظار مدير النظام** تعني أن الدفعة تتجاوز الحد وتحتاج اعتماده قبل أن تدفعها.'],
  ],
});

H('requests', 'ADMIN', {
  title: ['Payment Approvals', 'اعتماد المدفوعات'],
  what: ['Payments above the limit need your approval after the CFO.', 'الدفعات التي تتجاوز الحد تحتاج اعتمادك بعد المدير المالي.'],
  steps: [
    ['The list opens on **Approved**; look for the **Waiting for administrator** badge.', 'تفتح القائمة على **موافق عليه**؛ ابحث عن شارة **بانتظار مدير النظام**.'],
    ['Use the other tabs to see **All**, **Waiting for CFO**, **Paid** or **Returned**.', 'استخدم التبويبات الأخرى لرؤية **الكل** و**بانتظار المدير المالي** و**مدفوعة** و**مُعاد**.'],
    ['Tap a request to open it and approve the payment or return it.', 'اضغط الطلب لفتحه واعتماد الدفع أو إعادته.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['The bell tells you when a payment waits for your second approval.', 'يخبرك الجرس عندما تنتظر دفعة موافقتك الثانية.'],
    ['You set the limit in **Settings** (**Your approval needed above (SAR)**).', 'تحدّد الحد من **الإعدادات** (**يلزم اعتمادك لما يتجاوز (ريال)**).'],
  ],
});

H('requests/new', 'ACCOUNTANT', {
  title: ['New Payment Request', 'طلب دفع جديد'],
  what: ['Put checked invoices of one supplier into one payment request and send it to the CFO.', 'اجمع الفواتير المُدققة لمورد واحد في طلب دفع واحد وأرسله للمدير المالي.'],
  steps: [
    ['Choose the **Supplier**.', 'اختر **المورد**.', '#psup'],
    ['If the supplier has no IBAN saved, press **Add bank details** first.', 'إذا لم يكن للمورد آيبان محفوظ، اضغط **إضافة البيانات البنكية** أولًا.'],
    ['Tick the invoices to pay, or press **Select all ready**; only checked invoices can be ticked.', 'حدّد الفواتير المراد دفعها، أو اضغط **تحديد كل الجاهز**؛ لا يمكن تحديد إلا الفواتير المُدققة.', '#pall'],
    ['For a contractor, tick the maintenance bills to pay.', 'للمقاول، حدّد فواتير الصيانة المراد دفعها.'],
    ['Invoices under **Owed from before the books started** can be ticked too; their amounts already include VAT.', 'يمكن أيضًا تحديد الفواتير تحت **مستحق من قبل بدء الدفاتر**؛ مبالغها شاملة الضريبة.'],
    ['Tick **Add VAT** if needed and check the **Due date**.', 'فعّل **إضافة الضريبة** عند الحاجة وراجع **تاريخ الاستحقاق**.', '#pdue'],
    ['Write a **Note to CFO** if you want, then press **Send to CFO** and confirm.', 'اكتب **ملاحظة للمدير المالي** إن أردت، ثم اضغط **إرسال للمدير المالي** وأكّد.', '#psend'],
  ],
  tips: [
    ['The due date starts as today plus the supplier payment terms. For a supplier paid on a day of the next month, it comes from the first invoice you tick to fall due.', 'يبدأ تاريخ الاستحقاق باليوم مضافًا إليه مدة السداد للمورد. وللمورد الذي يُدفع له في يوم من الشهر التالي، يُؤخذ من أول فاتورة محددة تستحق.'],
    ['The request keeps a copy of the supplier name and bank details as they were when sent.', 'يحتفظ الطلب بنسخة من اسم المورد وبياناته البنكية كما كانت عند الإرسال.'],
  ],
});

H('requests/new', 'CFO', {
  title: ['New Payment Request', 'طلب دفع جديد'],
  what: ['Only the accountant prepares payment requests. Your part is to approve and pay them.', 'المحاسب وحده يجهّز طلبات الدفع. دورك هو الموافقة عليها ودفعها.'],
  steps: [
    ['Open **Payment Requests** to see the requests sent to you.', 'افتح **طلبات الدفع** لرؤية الطلبات المرسلة إليك.'],
    ['Open a request to **Approve** it or **Return to accounts**.', 'افتح الطلب لاختيار **موافقة** أو **إعادة للحسابات**.'],
    ['After paying, open the request and press **Mark as paid**.', 'بعد الدفع، افتح الطلب واضغط **تحديد كمدفوع**.'],
  ],
});

H('requests/:id', 'ACCOUNTANT', {
  title: ['Payment Request', 'طلب دفع'],
  what: ['One payment request: the invoices in it, where it stands and its history.', 'طلب دفع واحد: الفواتير التي فيه، وحالته، وسجله.'],
  steps: [
    ['Check the status, the invoices and the supplier bank details.', 'راجع الحالة والفواتير والبيانات البنكية للمورد.'],
    ['While it waits for the CFO, press **Cancel request** if it is wrong; its invoices become free again.', 'ما دام بانتظار المدير المالي، اضغط **إلغاء الطلب** إذا كان خاطئًا؛ وتعود فواتيره متاحة.', '#cx'],
    ['If it was returned, read the reason; its invoices can go into a new request.', 'إذا أُعيد، اقرأ السبب؛ ويمكن وضع فواتيره في طلب جديد.'],
    ['Read the history card to see who did what and when.', 'اقرأ بطاقة السجل لمعرفة من فعل ماذا ومتى.'],
    ['Press **Excel** or **Print / PDF**, or **All requests** to go back.', 'اضغط **إكسل** أو **طباعة / PDF**، أو **كل الطلبات** للعودة.'],
  ],
  tips: [
    ['A paid request cannot be cancelled or returned.', 'لا يمكن إلغاء الطلب المدفوع أو إعادته.'],
  ],
});

H('requests/:id', 'CFO', {
  title: ['Payment Request', 'طلب دفع'],
  what: ['Approve one payment request, return it, or record that it was paid.', 'وافق على طلب دفع أو أعده أو سجّل أنه دُفع.'],
  steps: [
    ['Check the invoices, the total and the supplier bank details.', 'راجع الفواتير والإجمالي والبيانات البنكية للمورد.'],
    ['Press **Approve** and confirm, or **Return to accounts** with a reason.', 'اضغط **موافقة** وأكّد، أو **إعادة للحسابات** مع ذكر السبب.', '#ap'],
    ['After the bank transfer, press **Mark as paid**.', 'بعد التحويل البنكي، اضغط **تحديد كمدفوع**.', '#pd'],
    ['Fill in **Paid from (our bank account)**, **Payment date** and **Bank transfer reference**; all are required.', 'املأ **الدفع من (حسابنا البنكي)** و**تاريخ الدفع** و**مرجع التحويل البنكي**؛ وكلها مطلوبة.'],
    ['Press **Excel** or **Print / PDF**, or **All requests** to go back.', 'اضغط **إكسل** أو **طباعة / PDF**، أو **كل الطلبات** للعودة.'],
  ],
  tips: [
    ['If the payment is above the limit, the administrator must approve it before you can mark it as paid.', 'إذا تجاوزت الدفعة الحد، يجب أن يعتمدها مدير النظام قبل أن تحددها كمدفوعة.'],
    ['The limit counts everything requested for the same supplier in the last 7 days, so splitting a payment does not avoid it.', 'يُحسب الحد على كل ما طُلب للمورد نفسه خلال آخر 7 أيام، فتقسيم الدفعة لا يتجاوزه.'],
    ['A paid request cannot be cancelled or returned.', 'لا يمكن إلغاء الطلب المدفوع أو إعادته.'],
  ],
});

H('requests/:id', 'ADMIN', {
  title: ['Payment Request', 'طلب دفع'],
  what: ['Give the second approval for a large supplier payment after the CFO has approved it.', 'أعطِ الاعتماد الثاني لدفعة مورد كبيرة بعد موافقة المدير المالي.'],
  steps: [
    ['Check the invoices, the total and the supplier bank details.', 'راجع الفواتير والإجمالي والبيانات البنكية للمورد.'],
    ['When it shows **Waiting for administrator**, press **Approve payment**.', 'عندما يظهر **بانتظار مدير النظام**، اضغط **اعتماد الدفع**.', '#oa'],
    ['Or press **Return to accounts** and write the reason.', 'أو اضغط **إعادة للحسابات** واكتب السبب.', '#rj'],
    ['Press **Excel** or **Print / PDF**, or **All requests** to go back.', 'اضغط **إكسل** أو **طباعة / PDF**، أو **كل الطلبات** للعودة.'],
  ],
  tips: [
    ['After your approval, the CFO makes the transfer and marks it as paid.', 'بعد اعتمادك، يقوم المدير المالي بالتحويل ويحدده كمدفوع.'],
  ],
});

// ───────────────────────── Yield, payables, budgets ─────────────────────────
H('yield', 'ACCOUNTANT CFO', {
  title: ['Factory Yield', 'مردود المصنع'],
  what: ['How much the factory produced from the raw items it used, and at what cost.', 'كم أنتج المصنع من المواد الخام التي استخدمها، وبأي تكلفة.'],
  steps: [
    ['Choose **From** and **To**, then press **Show**.', 'اختر **من** و**إلى**، ثم اضغط **عرض**.', '#yf'],
    ['Read the tiles: batches, raw used, produced, produced per raw unit, raw cost and output at cost.', 'اقرأ البطاقات: الدفعات، والخام المستخدم، والمُنتَج، والإنتاج لكل وحدة خام، وتكلفة الخام، والمنتج بسعر التكلفة.'],
    ['Look at the tables of what was used, what was produced and each batch.', 'راجع جداول ما استُخدم وما أُنتج وكل دفعة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['The dates start at the last 30 days.', 'تبدأ التواريخ بآخر 30 يومًا.'],
  ],
});

H('payables', 'ACCOUNTANT CFO', {
  title: ['Payables Calendar', 'تقويم المستحقات'],
  what: ['Everything we owe suppliers and recurring payees, sorted by when it is due.', 'كل ما ندين به للموردين وللمدفوعات المتكررة، مرتبًا حسب تاريخ الاستحقاق.'],
  steps: [
    ['Read **Total owed (SAR)** and the tiles: **Overdue**, due in the next 7 days, **Due the week after**, **Later** and **No due date**.', 'اقرأ **إجمالي المستحق (ريال)** والبطاقات: **متأخر**، والمستحق خلال 7 أيام، و**مستحق في الأسبوع التالي**، و**لاحقًا**، و**بدون تاريخ استحقاق**.'],
    ['Tap a tile to jump to its section.', 'اضغط بطاقة للانتقال إلى قسمها.'],
    ['Tap a row to open the invoice, request or due payment.', 'اضغط سطرًا لفتح الفاتورة أو الطلب أو الدفعة المستحقة.'],
    ['See the totals **By supplier**.', 'اطّلع على الإجماليات **حسب المورد**.'],
    ['Fix any warning, for example press **Add the number of days** for a supplier with no payment terms.', 'عالج أي تنبيه، مثل الضغط على **أضف عدد الأيام** لمورد بلا شروط دفع.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['The due date is the delivery date plus the supplier payment terms. Invoices not yet requested include VAT as an estimate.', 'تاريخ الاستحقاق هو تاريخ الاستلام مضافًا إليه شروط دفع المورد. الفواتير غير المطلوبة بعد تشمل الضريبة كتقدير.'],
    ['Recurring payments appear when overdue or due within 30 days.', 'تظهر المدفوعات المتكررة عندما تكون متأخرة أو مستحقة خلال 30 يومًا.'],
  ],
});

H('budgets', 'CFO', {
  title: ['Budgets', 'الميزانيات'],
  what: ['Set a monthly budget for each spending area and compare it with what was spent.', 'حدّد ميزانية شهرية لكل بند صرف وقارنها بما صُرف.'],
  steps: [
    ['Choose the **Month**.', 'اختر **الشهر**.', '#bf'],
    ['Type the budget for **Warehouse purchases**, **Factory purchases** and **Maintenance**; leave it empty for no budget.', 'اكتب الميزانية لـ **مشتريات المستودع** و**مشتريات المصنع** و**الصيانة**؛ واتركها فارغة إن لم تكن هناك ميزانية.'],
    ['Press **Save budgets**.', 'اضغط **حفظ الميزانيات**.', '#bsave'],
    ['Compare spent and on order with each budget; a note shows any area over budget.', 'قارن المصروف وما هو قيد الطلب بكل ميزانية؛ وتظهر ملاحظة لأي بند تجاوزها.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['A budget stays the same in the following months until you change it.', 'تبقى الميزانية كما هي في الأشهر التالية حتى تغيّرها.'],
    ['Spent means priced deliveries received and maintenance jobs finished, before VAT. On order is what approved purchase orders still have to deliver.', 'المصروف هو الاستلامات المسعّرة وأوامر عمل الصيانة المنتهية قبل الضريبة. وقيد الطلب هو ما لم يُسلَّم بعد من أوامر الشراء الموافق عليها.'],
  ],
});

H('budgets', 'ACCOUNTANT', {
  title: ['Budgets', 'الميزانيات'],
  what: ['See each monthly budget and how much was spent against it. Budgets are set by the CFO.', 'اطّلع على كل ميزانية شهرية وما صُرف مقابلها. يحدد المدير المالي الميزانيات.'],
  steps: [
    ['Choose the **Month**.', 'اختر **الشهر**.', '#bf'],
    ['Read each area: **Warehouse purchases**, **Factory purchases** and **Maintenance**.', 'اقرأ كل بند: **مشتريات المستودع** و**مشتريات المصنع** و**الصيانة**.'],
    ['Compare spent and on order with the budget; a note shows any area over budget.', 'قارن المصروف وما هو قيد الطلب بالميزانية؛ وتظهر ملاحظة لأي بند تجاوزها.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

// ───────────────────────── Checks and controls ─────────────────────────
H('branch-invoices', 'ACCOUNTANT CFO ADMIN HR_MANAGER', {
  title: ['Branch Invoices', 'فواتير الفروع'],
  what: ['Supplier invoices photographed at the branches, the suppliers’ statements matched against them, and the problems accounts and HR settle together.', 'فواتير الموردين المصوَّرة في الفروع، وكشوف الموردين مطابَقة معها، والمشكلات التي تسوّيها المحاسبة والموارد البشرية معًا.'],
  steps: [
    ['**Suppliers & rules** first: which supplier delivers to which branch, how many invoices a day and on which weekdays. Until a rule exists, no order is held up.', '**الموردون والقواعد** أولًا: أي مورد يورّد لأي فرع، وكم فاتورة في اليوم وفي أي أيام الأسبوع. ما لم توجد قاعدة لا يتوقف أي طلب.'],
    ['**Invoices** lists the photos by date, branch and supplier. **Check / edit** opens the photo to confirm or correct the number and total; **Excel** gives the list for the VAT schedule.', '**الفواتير** تعرض الصور حسب التاريخ والفرع والمورد. **تدقيق / تعديل** يفتح الصورة لتأكيد الرقم والإجمالي أو تصحيحهما؛ و**إكسل** يعطي القائمة لجدول الضريبة.'],
    ['**Statements**: choose the supplier and the period, upload the statement (Excel or CSV) or paste its lines, check the columns, then **Import and match**.', '**الكشوف**: اختر المورد والفترة، ارفع الكشف (إكسل أو CSV) أو الصق بنوده، راجع الأعمدة، ثم **استيراد ومطابقة**.', '#bisf'],
    ['Each line comes out **Agrees**, **Amount differs**, **No photo** or **Listed twice**; the photos the statement lacks are listed under it.', 'يخرج كل بند **مطابق** أو **المبلغ مختلف** أو **لا توجد صورة** أو **مكرر**؛ والصور التي يفتقدها الكشف تُدرج تحته.'],
    ['**Problems**: branches that uploaded fewer or more invoices than expected (checked every morning for the day before) and statement lines to settle. **Settle** records what was done.', '**المشكلات**: فروع رفعت فواتير أقل أو أكثر من المتوقع (يُفحص كل صباح عن اليوم السابق) وبنود كشف للتسوية. **تسوية** تسجّل ما تم.'],
    ['**Month board** shows every branch’s expected and uploaded invoices for the month.', '**لوحة الشهر** تعرض فواتير كل فرع المتوقعة والمرفوعة في الشهر.'],
  ],
  tips: [
    ['Only the accountant or the CFO sets rules and imports statements; HR settles problems with them.', 'المحاسب أو المدير المالي وحده يضع القواعد ويستورد الكشوف؛ وتسوّي الموارد البشرية المشكلات معهم.'],
    ['A statement line without an invoice number is matched by the same amount in the same branch on the same day.', 'بند الكشف بلا رقم فاتورة يُطابَق بالمبلغ نفسه في الفرع نفسه في اليوم نفسه.'],
  ],
});
H('statement-check', 'ACCOUNTANT CFO', {
  title: ['Supplier Statement Check', 'مطابقة كشف حساب المورد'],
  what: ['Compare a supplier statement with our own records to find differences.', 'قارن كشف حساب المورد بسجلاتنا لاكتشاف الفروقات.'],
  steps: [
    ['Choose the **Supplier**, **From** and **To**.', 'اختر **المورد** و**من** و**إلى**.', '#stf'],
    ['Paste the statement lines from Excel, one per row: invoice number, then amount.', 'الصق بنود الكشف من إكسل، بندًا في كل سطر: رقم الفاتورة ثم المبلغ.'],
    ['Tick **The statement amounts include VAT** if they do, then press **Compare**.', 'فعّل **مبالغ الكشف تشمل الضريبة** إن كانت كذلك، ثم اضغط **قارن**.'],
    ['Read each line result, such as **Agrees**, **Amount differs**, **Not in our records** or **Listed twice**.', 'اقرأ نتيجة كل بند، مثل **مطابق** أو **المبلغ مختلف** أو **غير موجود في سجلاتنا** أو **مكرر**.', '#stout'],
    ['Check **In our records, not on the statement** and **Payments we made in these dates**.', 'راجع **في سجلاتنا وليس في الكشف** و**مدفوعاتنا خلال هذه الفترة**.'],
    ['Press **Excel** or **Print / PDF** to keep the result.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بالنتيجة.'],
  ],
  tips: [
    ['Nothing is saved; this is only a comparison. Tiny rounding differences count as agreeing.', 'لا يُحفظ شيء؛ هذه مقارنة فقط. فروقات التقريب الصغيرة جدًا تُعدّ مطابقة.'],
  ],
});

H('periods', 'ACCOUNTANT', {
  title: ['Month-End', 'إقفال الشهر'],
  what: ['Close a month when its work is finished, so its figures cannot change.', 'أقفل الشهر عند انتهاء أعماله حتى لا تتغير أرقامه.'],
  steps: [
    ['Look at the last 12 months and their **Before closing** warnings, or **All clear**.', 'راجع آخر 12 شهرًا وتنبيهات **قبل الإقفال**، أو **لا يوجد ما يقلق**.'],
    ['Clear the open items first: orders not accepted or received, and invoices not checked.', 'أنهِ البنود المفتوحة أولًا: الطلبات غير المقبولة أو غير المستلمة، والفواتير غير المُدققة.'],
    ['Press **Close month** and confirm.', 'اضغط **إقفال الشهر** وأكّد.'],
    ['To fix something in a closed month, press **Ask to reopen** and write the reason. The CFO approves or refuses.', 'لتصحيح شيء في شهر مُقفل، اضغط **طلب إعادة الفتح** واكتب السبب، ويوافق المدير المالي أو يرفض.'],
  ],
  tips: [
    ['A closed month blocks orders, receipts, counts, production, prices and costs dated in it.', 'الشهر المُقفل يمنع الطلبات والاستلامات والجرد والإنتاج والأسعار والتكاليف المؤرخة فيه.'],
    ['You cannot close a future month. The reopen reason is kept in the change log.', 'لا يمكن إقفال شهر مستقبلي. ويُحفظ سبب إعادة الفتح في سجل التغييرات.'],
  ],
});

H('periods', 'CFO', {
  title: ['Month-End', 'إقفال الشهر'],
  what: ['See which months are closed and what is still open. The accountant closes a month; reopening one needs your approval.', 'اطّلع على الأشهر المُقفلة وما زال مفتوحًا. المحاسب يقفل الشهر، وإعادة فتحه تحتاج موافقتك.'],
  steps: [
    ['Look at the last 12 months and whether each is closed.', 'راجع آخر 12 شهرًا وهل كل منها مُقفل.'],
    ['Read the **Before closing** warnings, or **All clear**.', 'اقرأ تنبيهات **قبل الإقفال**، أو **لا يوجد ما يقلق**.'],
    ['Ask the accountant to clear open items before the month is closed.', 'اطلب من المحاسب إنهاء البنود المفتوحة قبل إقفال الشهر.'],
    ['When the accountant asks to reopen a month, read the reason and press **Reopen the month** or **Refuse** (with a reason).', 'عندما يطلب المحاسب إعادة فتح شهر، اقرأ السبب واضغط **إعادة فتح الشهر** أو **رفض** (مع ذكر السبب).'],
  ],
  tips: [
    ['A closed month blocks orders, receipts, counts, production, prices and costs dated in it.', 'الشهر المُقفل يمنع الطلبات والاستلامات والجرد والإنتاج والأسعار والتكاليف المؤرخة فيه.'],
  ],
});

H('audit', 'ACCOUNTANT CFO', {
  title: ['Change Log', 'سجل التغييرات'],
  what: ['A record of who changed what and when, for checking and audits.', 'سجل بمن غيّر ماذا ومتى، للمراجعة والتدقيق.'],
  steps: [
    ['Choose **From** and **To**, and filter by **Action**, **User** or **Contains**, then press **Show**.', 'اختر **من** و**إلى**، وصفِّ حسب **الإجراء** أو **المستخدم** أو **يحتوي على**، ثم اضغط **عرض**.', '#af'],
    ['Press **view** on a line to go to the order, request or receipt.', 'اضغط **عرض** في السطر للذهاب إلى الطلب أو طلب الدفع أو الاستلام.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['Entries cannot be edited or deleted. The list shows the latest 1000 and starts at the last 7 days.', 'لا يمكن تعديل السجلات أو حذفها. تعرض القائمة آخر 1000 سجل وتبدأ بآخر 7 أيام.'],
    ['Changes to staff records are not shown here.', 'لا تظهر هنا تغييرات سجلات الموظفين.'],
  ],
});

H('settings', 'ACCOUNTANT', {
  title: ['Company & Suppliers', 'الشركة والموردون'],
  what: ['Keep the company details, our bank accounts and the supplier list up to date.', 'حدّث بيانات الشركة وحساباتنا البنكية وقائمة الموردين.'],
  steps: [
    ['Fill in the company name and VAT rate.', 'املأ اسم الشركة ونسبة الضريبة.', '#cof'],
    ['Press **+ Add bank account** for each company account, or **Remove** one no longer used.', 'اضغط **+ إضافة حساب بنكي** لكل حساب للشركة، أو **إزالة** لحساب لم يعد مستخدمًا.', '#badd'],
    ['Press **Save company details**.', 'اضغط **حفظ بيانات الشركة**.'],
    ['Press **Add supplier**, or **Edit** on a supplier, and fill in the contact, **Payment terms (days)**, tax and bank details.', 'اضغط **إضافة مورد**، أو **تعديل** على مورد، واملأ بيانات التواصل و**مدة السداد (أيام)** والضريبة والبنك.', '#sadd'],
    ['If you pay a supplier on a fixed day of the next month, such as the 20th, leave the days empty and fill in **Or paid on this day of the next month (1 to 31)**.', 'إذا كنت تدفع للمورد في يوم ثابت من الشهر التالي، مثل يوم 20، فاترك الأيام فارغة واملأ **أو يُدفع في هذا اليوم من الشهر التالي (1 إلى 31)**.'],
    ['Press **Upload Excel** to add or complete many suppliers at once.', 'اضغط **رفع Excel** لإضافة موردين كثيرين أو إكمال بياناتهم دفعة واحدة.'],
  ],
  tips: [
    ['The CFO picks one of the company bank accounts as **Paid from** when paying.', 'يختار المدير المالي أحد حسابات الشركة البنكية كحساب الدفع عند الدفع.'],
    ['The IBAN format is checked. A supplier bank details cannot change while one of their payment requests is waiting or approved.', 'يُتحقق من صيغة الآيبان. ولا يمكن تغيير البيانات البنكية للمورد ما دام له طلب دفع منتظر أو موافق عليه.'],
  ],
});

H('settings', 'CFO', {
  title: ['Company & Suppliers', 'الشركة والموردون'],
  what: ['See the company details, our bank accounts and the suppliers. Only the accountant can change them.', 'اطّلع على بيانات الشركة وحساباتنا البنكية والموردين. المحاسب وحده يغيّرها.'],
  steps: [
    ['Read the company name, VAT rate and company bank accounts.', 'اقرأ اسم الشركة ونسبة الضريبة والحسابات البنكية للشركة.'],
    ['Look through the suppliers and their payment terms and bank details.', 'راجع الموردين ومدة السداد والبيانات البنكية لكل منهم.'],
    ['Ask the accountant to correct anything wrong before you pay.', 'اطلب من المحاسب تصحيح أي خطأ قبل الدفع.'],
  ],
});

// ───────────────────────── Dashboard and scorecard ─────────────────────────
H('dashboard', 'CFO ADMIN', {
  title: ['Dashboard', 'لوحة المتابعة'],
  what: ['The overall picture of the business this month, compared with last month.', 'الصورة العامة للعمل هذا الشهر مقارنة بالشهر الماضي.'],
  steps: [
    ['Read the tiles; each shows the change from last month. Tap a tile to open its list.', 'اقرأ البطاقات؛ كل بطاقة تعرض التغير عن الشهر الماضي. اضغط البطاقة لفتح قائمتها.'],
    ['Check **Waiting for someone** and tap a row to open it.', 'راجع **بانتظار إجراء** واضغط سطرًا لفتحه.'],
    ['Look at the chart of what was issued to branches in the last 14 days (point at a day for its value and number of orders), and the top branches.', 'راجع الرسم البياني لما صُرف للفروع خلال آخر 14 يومًا (أشر إلى يوم لترى قيمته وعدد الطلبات)، وأعلى الفروع.'],
    ['Check **Budgets this month** for areas near or over budget.', 'راجع **ميزانيات هذا الشهر** للبنود القريبة من الميزانية أو المتجاوزة لها.'],
    ['Press **Branch scorecard** for branch scores, or **Print / PDF**.', 'اضغط **تقييم الفروع** لدرجات الفروع، أو **طباعة / PDF**.'],
  ],
  tips: [
    ['Only the administrator and the CFO can see this page.', 'هذه الصفحة للمدير المالي ومدير النظام فقط.'],
  ],
});

H('scorecard', 'ACCOUNTANT CFO ADMIN', {
  title: ['Branch Scorecard', 'تقييم الفروع'],
  what: ['A score for each branch based on waste, delivery differences, stock counts and stock use.', 'درجة لكل فرع حسب الهدر وفروقات الاستلام والجرد واستهلاك المخزون.'],
  steps: [
    ['Choose **From** and **To**, then press **Show**.', 'اختر **من** و**إلى**، ثم اضغط **عرض**.', '#scf'],
    ['Read the tiles: **Average score**, what branches received and **Branch waste**.', 'اقرأ البطاقات: **متوسط التقييم**، وما استلمته الفروع، و**هدر الفروع**.'],
    ['Compare the branches in the table and look for low scores.', 'قارن الفروع في الجدول وابحث عن الدرجات المنخفضة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['Each branch starts at 100. It loses points for waste above 2%, deliveries with a difference and no stock count in 30 days. Rejected orders do not lower the score.', 'يبدأ كل فرع من 100. ويخسر نقاطًا للهدر فوق 2%، والاستلامات التي فيها فروقات، وعدم الجرد خلال 30 يومًا. والطلبات المرفوضة لا تخفض الدرجة.'],
    ['A branch also loses up to 15 points when it used more than 10% above what its sales explain, between its stock counts at the start and at the end of the period. **Stock use vs expected** shows the percentage; it shows — until the branch has two counts, a linked till and a menu recipe for at least 90% of the portions sold.', 'ويخسر الفرع أيضًا حتى 15 نقطة إذا زاد استهلاكه أكثر من 10% عما تفسره مبيعاته بين جرد بداية الفترة وجرد نهايتها. ويعرض **الاستهلاك مقارنة بالمتوقع** النسبة، ويظهر — حتى يكون للفرع جردان وجهاز بيع مرتبط ووصفة لـ 90% على الأقل من الحصص المباعة.'],
    ['A branch also loses 2 points for each customer complaint it was at fault for, 10 at most. Marketing decides the fault when it settles the complaint.', 'يخسر الفرع أيضًا نقطتين عن كل شكوى عميل كان الفرع سببًا فيها، وبحد أقصى 10 نقاط. يحدّد التسويق هل كان الفرع هو السبب عند تسوية الشكوى.'],
    ['Once a checklist has been written, a branch also loses up to 15 points for the checklists it did not finish.', 'بعد كتابة أي قائمة تحقق، يخسر الفرع أيضًا حتى 15 نقطة عن القوائم التي لم يُنهها.'],
  ],
});

// ───────────────────────── Branch checklists (office) ─────────────────────────
H('checklists', 'ACCOUNTANT CFO ADMIN', {
  title: ['Checklists', 'قوائم التحقق'],
  what: ['What each branch finished and missed from its daily checklists, and the problems the branches reported.', 'ما أنهاه كل فرع وما فاته من قوائم التحقق اليومية، والمشاكل التي أبلغت بها الفروع.'],
  steps: [
    ['Choose **From**, **To** and a **Branch**, then press **Show**.', 'اختر **من** و**إلى** و**الفرع**، ثم اضغط **عرض**.', '#ckf'],
    ['Read the tiles: **Checklists finished**, **Finished**, **Missed** and **Problems reported**.', 'اقرأ البطاقات: **القوائم المنتهية** و**منتهي** و**فائتة** و**المشاكل المبلّغ عنها**.'],
    ['In **Problems reported** read what the branch wrote, open its photos, and see the maintenance request it opened.', 'في **المشاكل المبلّغ عنها** اقرأ ما كتبه الفرع، وافتح صوره، وشاهد طلب الصيانة الذي فتحه.'],
    ['In **Day by day** press **Open** to read one filled checklist line by line.', 'في **يومًا بيوم** اضغط **فتح** لقراءة قائمة معبأة بندًا بندًا.'],
    ['Press **The lists** at the top to see the lists themselves. The administrator writes and changes them there.', 'اضغط **القوائم** في الأعلى لرؤية القوائم نفسها. مدير النظام يكتبها ويعدّلها هناك.'],
    ['Administrator: under **Ready-made lists for municipality inspections** press **Review** to start from a list that is already written.', 'لمدير النظام: تحت **قوائم جاهزة لجولات البلدية التفتيشية** اضغط **مراجعة** لتبدأ من قائمة مكتوبة مسبقًا.'],
  ],
  tips: [
    ['A checklist counts as finished only when the branch presses **Finish checklist** before 4:00 in the morning.', 'تُحسب القائمة منتهية فقط عندما يضغط الفرع **إنهاء القائمة** قبل الساعة 4:00 صباحًا.'],
    ['Missed checklists lower the branch’s score on the Branch Scorecard, by up to 15 points.', 'القوائم الفائتة تخفض درجة الفرع في تقييم الفروع، حتى 15 نقطة.'],
  ],
});
H('checklists/list/:id', 'ADMIN', {
  title: ['Write a checklist', 'كتابة قائمة تحقق'],
  what: ['The name of a checklist, its days and branches, and the lines the branch answers.', 'اسم القائمة وأيامها وفروعها والبنود التي يجيب عنها الفرع.'],
  steps: [
    ['Type the **Name** in English and, if you wish, in Arabic, and choose the **Kind**.', 'اكتب **الاسم** بالإنجليزية، وبالعربية إن أردت، واختر **النوع**.'],
    ['Tick the days of the week the checklist is due.', 'ضع علامة على أيام الأسبوع التي تُستحق فيها القائمة.'],
    ['Leave **All branches** ticked, or untick it and choose the branches.', 'اترك **كل الفروع** محددًا، أو ألغِ التحديد واختر الفروع.'],
    ['Press **+ Add line** for each thing to check. Choose a tick or a measured number; for a number give the lowest or highest value allowed.', 'اضغط **+ إضافة بند** لكل شيء يُتحقق منه. اختر علامة أو رقمًا مقاسًا؛ وللرقم حدّد أدنى أو أعلى قيمة مسموحة.'],
    ['Tick **Photo needed** on a line the branch must photograph.', 'ضع علامة **الصورة مطلوبة** على البند الذي يجب أن يصوّره الفرع.'],
    ['Press **Save checklist**.', 'اضغط **حفظ القائمة**.'],
    ['Under **Explanation** press **Add** or **Edit** to show the branch how a line is done: your own photo, a video of at most 20 MB, and steps in English and Arabic. Press **Done**, then save the checklist.', 'تحت **الشرح** اضغط **إضافة** أو **تعديل** لتوضح للفرع كيف يُنفذ البند: صورة من عندك، أو فيديو لا يزيد عن 20 ميجابايت، والخطوات بالإنجليزية والعربية. اضغط **تم** ثم احفظ القائمة.'],
  ],
  tips: [
    ['A new checklist is due from the day it is written. Earlier days are not counted as missed.', 'القائمة الجديدة تُستحق من يوم كتابتها. الأيام السابقة لا تُحسب فائتة.'],
    ['A line you remove stays on the days that were already filled.', 'البند الذي تزيله يبقى في الأيام التي عُبئت من قبل.'],
    ['Switch a checklist off instead of deleting it. A switched-off checklist is not counted.', 'أوقف القائمة بدل حذفها. القائمة الموقوفة لا تُحسب.'],
  ],
});

// ───────────────────────── Recurring payments ─────────────────────────
H('recurring', 'ACCOUNTANT CFO', {
  title: ['Recurring Payments', 'المدفوعات المتكررة'],
  what: ['Bills that come back regularly, such as rent or utilities, and their next due dates.', 'الفواتير التي تتكرر بانتظام، مثل الإيجار أو الخدمات، ومواعيد استحقاقها القادمة.'],
  steps: [
    ['Read the tiles: **Active recurring payments**, the expected amount per month and year, and active cost centers.', 'اقرأ البطاقات: **المدفوعات المتكررة النشطة**، والمبلغ المتوقع شهريًا وسنويًا، ومراكز التكلفة النشطة.'],
    ['Filter by **Status**, **Category** or **Search**.', 'صفِّ حسب **الحالة** أو **الفئة** أو **بحث**.', '#rf'],
    ['Press **Add recurring payment** to add a new one.', 'اضغط **إضافة دفعة متكررة** لإضافة دفعة جديدة.'],
    ['Tap a row to open the payment.', 'اضغط سطرًا لفتح الدفعة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['Cost centers are imported by the administrator.', 'يستورد مدير النظام مراكز التكلفة.'],
    ['A new payment added by the accountant shows **Waiting for CFO approval** and is not counted until the CFO approves it. Choose **New, not approved yet** under **Status** to see these.', 'الدفعة الجديدة التي يضيفها المحاسب تظهر **بانتظار موافقة المدير المالي** ولا تُحتسب حتى يوافق عليها. اختر **جديدة، لم تُعتمد بعد** في **الحالة** لرؤيتها.'],
  ],
});

H('recurring', 'ADMIN', {
  title: ['Recurring Payments', 'المدفوعات المتكررة'],
  what: ['See the bills that come back regularly. The accountant and the CFO add and change them.', 'اطّلع على الفواتير المتكررة. المحاسب والمدير المالي يضيفانها ويعدّلانها.'],
  steps: [
    ['Read the tiles: **Active recurring payments**, the expected amount per month and year, and active cost centers.', 'اقرأ البطاقات: **المدفوعات المتكررة النشطة**، والمبلغ المتوقع شهريًا وسنويًا، ومراكز التكلفة النشطة.'],
    ['Filter by **Status**, **Category** or **Search**.', 'صفِّ حسب **الحالة** أو **الفئة** أو **بحث**.', '#rf'],
    ['Tap a row to open the payment.', 'اضغط سطرًا لفتح الدفعة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

H('recurring/new', 'ACCOUNTANT', {
  title: ['Add recurring payment', 'إضافة دفعة متكررة'],
  what: ['Add a recurring payment. It goes to the CFO for approval: no due payment is created until the CFO approves it.', 'أضف دفعة متكررة. تُرسَل إلى المدير المالي للموافقة: ولا تُنشأ أي دفعة مستحقة حتى يوافق عليها.'],
  steps: [
    ['Fill in the **Payment name**, **Category** and **Subcategory**.', 'املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.', '#rpf'],
    ['Choose who is paid: a supplier, or type a name; add the **Account / contract number**.', 'اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**.'],
    ['Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.', 'اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا.'],
    ['Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.', 'اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**.'],
    ['Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.', 'اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**.'],
    ['Type **Why is this payment needed? (the CFO sees this)**.', 'اكتب **لماذا نحتاج هذه الدفعة؟ (يراه المدير المالي)**.', '#rpf [name="reason"]'],
    ['Press **Send to the CFO for approval**, or **Cancel**.', 'اضغط **إرسال إلى المدير المالي للموافقة**، أو **إلغاء**.'],
  ],
  tips: [
    ['The CFO is told straight away. You see the answer in your notifications and on the payment\'s page.', 'يُبلَّغ المدير المالي فورًا. وترى الرد في إشعاراتك وفي صفحة الدفعة.'],
    ['If the CFO rejects it, or you withdraw it, it stays on record as **Not approved**: change it if needed and send it again from its page.', 'إذا رفضها المدير المالي أو سحبتها، تبقى في السجل **غير معتمدة**: عدّلها إن لزم وأرسلها مرة أخرى من صفحتها.'],
    ['If the first due date is in the past, you can tick the box to also create the past periods once it is approved.', 'إذا كان أول تاريخ استحقاق في الماضي، يمكنك تفعيل الخيار لإنشاء الفترات السابقة أيضًا بعد اعتمادها.'],
  ],
});

H('recurring/new', 'CFO', {
  title: ['Recurring payment', 'دفعة متكررة'],
  what: ['Add a recurring payment. Yours is live straight away.', 'أضف دفعة متكررة. ما تضيفه يعمل فورًا.'],
  steps: [
    ['Fill in the **Payment name**, **Category** and **Subcategory**.', 'املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.', '#rpf'],
    ['Choose who is paid: a supplier, or type a name; add the **Account / contract number**.', 'اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**.'],
    ['Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.', 'اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا.'],
    ['Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.', 'اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**.'],
    ['Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.', 'اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**.'],
    ['Press **Add recurring payment**, or **Cancel**.', 'اضغط **إضافة دفعة متكررة**، أو **إلغاء**.'],
  ],
  tips: [
    ['If the first due date is in the past, you can tick the box to also create the past periods.', 'إذا كان أول تاريخ استحقاق في الماضي، يمكنك تفعيل الخيار لإنشاء الفترات السابقة أيضًا.'],
    ['Due payments are created ahead automatically. Once payments are recorded, the start date and frequency are locked.', 'تُنشأ الدفعات المستحقة مسبقًا تلقائيًا. وبعد تسجيل مدفوعات، يُقفل تاريخ البداية والتكرار.'],
  ],
});

H('recurring/:id/edit', 'ACCOUNTANT', {
  title: ['Recurring payment', 'دفعة متكررة'],
  what: ['Change the details of a recurring payment. Your changes go to the CFO for approval — nothing changes until the CFO approves.', 'عدّل بيانات دفعة متكررة. تُرسَل تغييراتك إلى المدير المالي للموافقة — ولا يتغير شيء حتى يوافق.'],
  steps: [
    ['Fill in the **Payment name**, **Category** and **Subcategory**.', 'املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.', '#rpf'],
    ['Choose who is paid: a supplier, or type a name; add the **Account / contract number**.', 'اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**.'],
    ['Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.', 'اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا.'],
    ['Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.', 'اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**.'],
    ['Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.', 'اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**.'],
    ['Type the **Reason for the change (the CFO sees this)**.', 'اكتب **سبب التغيير (يراه المدير المالي)**.', '#rpf [name="reason"]'],
    ['Press **Send to the CFO for approval**, or **Cancel**.', 'اضغط **إرسال إلى المدير المالي للموافقة**، أو **إلغاء**.'],
  ],
  tips: [
    ['The CFO is told straight away. You see the answer in your notifications and at the top of the payment\'s page.', 'يُبلَّغ المدير المالي فورًا. وترى الرد في إشعاراتك وأعلى صفحة الدفعة.'],
    ['A new payment that is not approved yet is still yours: changes to it are saved straight away, with no reason. Then send it to the CFO again from its page.', 'الدفعة الجديدة التي لم تُعتمد بعد ما زالت لك: تُحفظ تغييراتها فورًا ودون سبب. ثم أرسلها إلى المدير المالي مرة أخرى من صفحتها.'],
    ['One change to the details can wait at a time. To send a different one, **Withdraw** the first.', 'يمكن أن ينتظر تغيير واحد للبيانات في كل مرة. لإرسال تغيير مختلف، اسحب الأول أولًا.'],
    ['Due payments are created ahead automatically. Once payments are recorded, the start date and frequency are locked.', 'تُنشأ الدفعات المستحقة مسبقًا تلقائيًا. وبعد تسجيل مدفوعات، يُقفل تاريخ البداية والتكرار.'],
  ],
});

H('recurring/:id/edit', 'CFO', {
  title: ['Recurring payment', 'دفعة متكررة'],
  what: ['Change the details of a recurring payment. Your own changes are made straight away.', 'عدّل بيانات دفعة متكررة. تغييراتك أنت تُطبَّق فورًا.'],
  steps: [
    ['Fill in the **Payment name**, **Category** and **Subcategory**.', 'املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.', '#rpf'],
    ['Choose who is paid: a supplier, or type a name; add the **Account / contract number**.', 'اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**.'],
    ['Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.', 'اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا.'],
    ['Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.', 'اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**.'],
    ['Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.', 'اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**.'],
    ['Press **Save changes**, or **Cancel**.', 'اضغط **حفظ التغييرات**، أو **إلغاء**.'],
  ],
  tips: [
    ['Changes the accountant asks for wait for you on **Change Requests** and at the top of the payment\'s page.', 'التغييرات التي يطلبها المحاسب تنتظرك في **طلبات التغيير** وأعلى صفحة الدفعة.'],
    ['Due payments are created ahead automatically. Once payments are recorded, the start date and frequency are locked.', 'تُنشأ الدفعات المستحقة مسبقًا تلقائيًا. وبعد تسجيل مدفوعات، يُقفل تاريخ البداية والتكرار.'],
  ],
});

H('recurring/:id', 'ACCOUNTANT', {
  title: ['Recurring payment', 'دفعة متكررة'],
  what: ['One recurring payment: its details, its due periods, its cost center split and its documents. Changes to the payment itself go to the CFO for approval.', 'دفعة متكررة واحدة: بياناتها وفترات استحقاقها وتوزيعها على مراكز التكلفة ووثائقها. وتُرسَل تغييرات الدفعة نفسها إلى المدير المالي للموافقة.'],
  steps: [
    ['Press **Edit** to change the details; the change is sent to the CFO.', 'اضغط **تعديل** لتغيير البيانات؛ ويُرسَل التغيير إلى المدير المالي.'],
    ['Press **Switch off** (or **Switch on again**) and give a reason; the CFO decides.', 'اضغط **إيقاف** (أو **إعادة التشغيل**) واذكر السبب؛ والقرار للمدير المالي.', '#tog'],
    ['Press **Split across cost centers** or **Change the split**, set the shares to total 100%, press **Save the split** and give a reason; it goes to the CFO. **Remove the split** works the same way.', 'اضغط **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**، واجعل الحصص 100%، ثم **حفظ التوزيع** واذكر السبب؛ ويُرسَل إلى المدير المالي. و**إزالة التوزيع** بالطريقة نفسها.', '#aledit'],
    ['A change waiting for the CFO shows at the top of the page with what it changes. Press **Withdraw** if you no longer need it.', 'يظهر التغيير المنتظر للمدير المالي أعلى الصفحة مع ما سيغيّره. اضغط **سحب** إذا لم تعد تحتاجه.'],
    ['A new payment shows **Waiting for CFO approval** until the CFO decides. If it is **Not approved**, change it with **Edit**, then press **Send to the CFO for approval** and give a reason.', 'تظهر الدفعة الجديدة **بانتظار موافقة المدير المالي** حتى يقرر. وإذا كانت **غير معتمدة**، عدّلها عبر **تعديل** ثم اضغط **إرسال إلى المدير المالي للموافقة** واذكر السبب.'],
    ['Press **Add a due payment by hand** for an extra period.', 'اضغط **إضافة دفعة مستحقة يدويًا** لفترة إضافية.', '#addo'],
    ['Under **Documents**, press **Attach a file** for a contract.', 'في **الوثائق**، اضغط **إرفاق ملف** لإضافة العقد.', '#fadd'],
    ['Tap a due period to open it, or press **All recurring payments** to go back.', 'اضغط فترة استحقاق لفتحها، أو **كل المدفوعات المتكررة** للعودة.'],
  ],
  tips: [
    ['Nothing changes until the CFO approves. If the payment was changed in the meantime, the CFO rejects the request and you send a new one.', 'لا يتغير شيء حتى يوافق المدير المالي. وإذا تغيّرت الدفعة في هذه الأثناء، يرفض المدير المالي الطلب وترسل طلبًا جديدًا.'],
    ['Adding a due payment by hand, invoices, payments and documents are not changes to the payment itself: you do them straight away.', 'إضافة دفعة مستحقة يدويًا والفواتير والمدفوعات والوثائق ليست تغييرًا للدفعة نفسها: تقوم بها مباشرة.'],
    ['Files: PDF, JPEG or PNG up to 5 MB. A removed file stays on record.', 'الملفات: PDF أو JPEG أو PNG حتى 5 ميجابايت. والملف المُزال يبقى في السجل.'],
  ],
});

H('recurring/:id', 'CFO', {
  title: ['Recurring payment', 'دفعة متكررة'],
  what: ['One recurring payment: its details, its due periods, its cost center split and its documents — and the changes the accountant asked for.', 'دفعة متكررة واحدة: بياناتها وفترات استحقاقها وتوزيعها على مراكز التكلفة ووثائقها — والتغييرات التي طلبها المحاسب.'],
  steps: [
    ['A change the accountant asked for shows at the top with what it changes: press **Approve**, or **Reject** with a reason.', 'يظهر التغيير الذي طلبه المحاسب في الأعلى مع ما سيغيّره: اضغط **موافقة**، أو **رفض** مع السبب.'],
    ['A new payment the accountant added shows **Waiting for CFO approval**: check its details and press **Approve** (its due periods are then created), or **Reject** with a reason. One marked **Not approved** can still be approved with **Approve and switch on**.', 'الدفعة الجديدة التي أضافها المحاسب تظهر **بانتظار موافقة المدير المالي**: راجع بياناتها واضغط **موافقة** (فتُنشأ فترات استحقاقها)، أو **رفض** مع السبب. والدفعة **غير المعتمدة** يمكن اعتمادها لاحقًا عبر **اعتماد وتشغيل**.'],
    ['Press **Edit** to change the details yourself; it is saved straight away.', 'اضغط **تعديل** لتغيير البيانات بنفسك؛ ويُحفظ فورًا.'],
    ['Press **Switch off** and give a reason to stop it, or **Switch on again**.', 'اضغط **إيقاف** واذكر السبب لإيقافها، أو **إعادة التشغيل**.', '#tog'],
    ['Press **Split across cost centers** or **Change the split**, set the shares to total 100%, then **Save the split**; or **Remove the split**.', 'اضغط **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**، واجعل الحصص 100%، ثم **حفظ التوزيع**؛ أو **إزالة التوزيع**.', '#aledit'],
    ['Press **Add a due payment by hand** for an extra period.', 'اضغط **إضافة دفعة مستحقة يدويًا** لفترة إضافية.', '#addo'],
    ['Under **Documents**, press **Attach a file** for a contract.', 'في **الوثائق**، اضغط **إرفاق ملف** لإضافة العقد.', '#fadd'],
    ['Tap a due period to open it, or press **All recurring payments** to go back.', 'اضغط فترة استحقاق لفتحها، أو **كل المدفوعات المتكررة** للعودة.'],
  ],
  tips: [
    ['Approving checks everything again. If the payment changed since the request was sent, approving is refused — reject it, and the accountant sends a new one.', 'الموافقة تتحقق من كل شيء من جديد. وإذا تغيّرت الدفعة بعد إرسال الطلب، تُرفض الموافقة — ارفض الطلب ويرسل المحاسب طلبًا جديدًا.'],
    ['Switching off keeps the history and removes only future periods not yet touched.', 'الإيقاف يحفظ السجل ويحذف الفترات المستقبلية التي لم تُستخدم فقط.'],
    ['Files: PDF, JPEG or PNG up to 5 MB. A removed file stays on record.', 'الملفات: PDF أو JPEG أو PNG حتى 5 ميجابايت. والملف المُزال يبقى في السجل.'],
  ],
});

H('recurring/:id', 'ADMIN', {
  title: ['Recurring payment', 'دفعة متكررة'],
  what: ['See one recurring payment, its due periods, its cost centers and its documents.', 'اطّلع على دفعة متكررة وفترات استحقاقها ومراكز التكلفة ووثائقها.'],
  steps: [
    ['Read the details and the cost center split.', 'اقرأ البيانات والتوزيع على مراكز التكلفة.'],
    ['Tap a due period to open it.', 'اضغط فترة استحقاق لفتحها.'],
    ['Open the documents to see the contract.', 'افتح الوثائق لرؤية العقد.'],
    ['Press **All recurring payments** to go back.', 'اضغط **كل المدفوعات المتكررة** للعودة.'],
  ],
  tips: [
    ['Only the accountant and the CFO can change recurring payments.', 'المحاسب والمدير المالي فقط يعدّلان المدفوعات المتكررة.'],
  ],
});

H('due-payments', 'ACCOUNTANT CFO ADMIN', {
  title: ['Due Payments', 'المدفوعات المستحقة'],
  what: ['Each period of every recurring payment, so nothing is paid late.', 'كل فترة من كل دفعة متكررة، حتى لا يتأخر أي دفع.'],
  steps: [
    ['Read the tiles: **Overdue**, due in the next 7 and 30 days, and all open due payments.', 'اقرأ البطاقات: **متأخر**، والمستحق خلال 7 و30 يومًا، وكل الدفعات المستحقة المفتوحة.'],
    ['Choose **Show**, **Due from** and **Due to** to filter the list.', 'اختر **عرض** و**الاستحقاق من** و**الاستحقاق إلى** لتصفية القائمة.', '#df'],
    ['Tap a row to open the due payment.', 'اضغط سطرًا لفتح الدفعة المستحقة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['Amounts of variable bills are estimates until the invoice is recorded.', 'مبالغ الفواتير المتغيرة تقديرية حتى تُسجّل الفاتورة.'],
    ['Only the accountant and the CFO record payments; the administrator can only view.', 'المحاسب والمدير المالي فقط يسجلان المدفوعات؛ ومدير النظام يطّلع فقط.'],
  ],
});

H('due-payments/:id', 'ACCOUNTANT', {
  title: ['Due payment', 'الدفعة المستحقة'],
  what: ['One period of a recurring payment: its invoice, payments, cost centers and documents.', 'فترة واحدة من دفعة متكررة: فاتورتها ومدفوعاتها ومراكز التكلفة ووثائقها.'],
  steps: [
    ['For a variable bill, first press **Record the invoice** (or **Change the invoice**).', 'للفاتورة المتغيرة، اضغط أولًا **تسجيل الفاتورة** (أو **تغيير الفاتورة**).', '#inv'],
    ['Press **Record a payment**; a smaller amount is saved as a part payment. A payment you type in shows **Waiting for the CFO**: it is in the books once the CFO confirms it, or a line of the uploaded bank statement is matched to it (a bank line typed in by hand does not count).', 'اضغط **تسجيل دفعة**؛ والمبلغ الأقل يُحفظ كدفعة جزئية. والدفعة التي تسجلها يدويًا تظهر **بانتظار المدير المالي**: تدخل الدفاتر بعد تأكيد المدير المالي لها أو مطابقتها بسطر من كشف البنك المرفوع (السطر البنكي المكتوب يدويًا لا يكفي).', '#pay'],
    ['Before the invoice is recorded, **Change the expected amount or due date** changes what this period expects. Once the invoice is in, the button becomes **Change the due date**: the amount comes from the invoice, so change it with **Change the invoice** or **Remove the invoice**.', 'قبل تسجيل الفاتورة، يغيّر زر **تغيير المبلغ المتوقع أو تاريخ الاستحقاق** ما هو متوقع لهذه الفترة. وبعد تسجيل الفاتورة يصبح الزر **تغيير تاريخ الاستحقاق**: فالمبلغ يُؤخذ من الفاتورة، ويُغيَّر عبر **تغيير الفاتورة** أو **إزالة الفاتورة**.', '#chg'],
    ['Use **Ask to adjust the amount**, **Ask to cancel** or **Ask to reverse**; the CFO decides, and you can **Withdraw** while it waits.', 'استخدم **طلب تعديل المبلغ** أو **طلب الإلغاء** أو **طلب العكس**؛ ويقرر المدير المالي، ويمكنك **سحب** الطلب ما دام منتظرًا.'],
    ['Press **Allocate to cost centers** or **Change the split**, then **Save the split**.', 'اضغط **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**، ثم **حفظ التوزيع**.', '#aledit'],
    ['Under **Documents**, press **Attach a file** for the invoice or payment proof.', 'في **الوثائق**، اضغط **إرفاق ملف** للفاتورة أو إثبات الدفع.', '#fadd'],
  ],
  tips: [
    ['A payment cannot exceed what is still to pay; a split by amount must match exactly.', 'لا يمكن أن تتجاوز الدفعة المتبقي للدفع؛ والتوزيع بالمبلغ يجب أن يطابق تمامًا.'],
    ['The split of this period is saved straight away. Ticking **Use this split for the coming periods of this payment too** sends that part to the CFO.', 'يُحفظ توزيع هذه الفترة فورًا. أما تفعيل **استخدام هذا التوزيع للفترات القادمة من هذه الدفعة أيضًا** فيُرسَل إلى المدير المالي.'],
    ['A possible duplicate is stopped; only the CFO can save it anyway.', 'التكرار المحتمل يُوقف؛ والمدير المالي وحده يمكنه الحفظ على أي حال.'],
  ],
});

H('due-payments/:id', 'CFO', {
  title: ['Due payment', 'الدفعة المستحقة'],
  what: ['One period of a recurring payment: record, correct or reverse its money, and decide on requests.', 'فترة واحدة من دفعة متكررة: سجّل أموالها أو صحّحها أو اعكسها، وقرّر في الطلبات.'],
  steps: [
    ['Press **Record the invoice** (needed first for a variable bill), then **Record a payment**.', 'اضغط **تسجيل الفاتورة** (مطلوبة أولًا للفاتورة المتغيرة)، ثم **تسجيل دفعة**.', '#pay'],
    ['On a payment the accountant typed in, marked **Waiting for the CFO**, press **Confirm**: it enters the books with the date it was paid. A payment you record, or one matched to a line of the uploaded bank statement, is in the books at once.', 'على الدفعة التي سجلها المحاسب وعليها **بانتظار المدير المالي**، اضغط **تأكيد**: تدخل الدفاتر بتاريخ دفعها. أما الدفعة التي تسجلها أنت، أو المطابقة بسطر من كشف البنك المرفوع، فتدخل الدفاتر فورًا.'],
    ['To correct it: before the invoice, **Change the expected amount or due date**; after the invoice, **Change the due date** for the date, and **Adjust the amount** for what is owed.', 'للتصحيح: قبل الفاتورة، **تغيير المبلغ المتوقع أو تاريخ الاستحقاق**؛ وبعد الفاتورة، **تغيير تاريخ الاستحقاق** للتاريخ، و**تعديل المبلغ** لما هو مستحق.', '#chg'],
    ['Press **Cancel this due payment** when nothing is paid, or **Restore** to bring it back.', 'اضغط **إلغاء هذه الدفعة المستحقة** إذا لم يُدفع شيء، أو **استعادة** لإرجاعها.', '#cx'],
    ['Press **Reverse** on a wrong payment; the amount becomes owed again.', 'اضغط **عكس** على الدفعة الخاطئة؛ ويعود المبلغ مستحقًا.'],
    ['On an accountant request, press **Approve**, or **Reject** with a reason.', 'على طلب المحاسب، اضغط **موافقة**، أو **رفض** مع السبب.'],
    ['Set the cost center split with **Allocate to cost centers** or **Change the split**.', 'حدّد التوزيع على مراكز التكلفة من **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**.', '#aledit'],
    ['Under **Documents**, press **Attach a file**.', 'في **الوثائق**، اضغط **إرفاق ملف**.', '#fadd'],
  ],
  tips: [
    ['Payments are never deleted: a reversed payment stays on record.', 'لا تُحذف المدفوعات أبدًا: الدفعة المعكوسة تبقى في السجل.'],
    ['Only you can **Save anyway** a possible duplicate, with an explanation.', 'أنت وحدك يمكنك **حفظ على أي حال** للتكرار المحتمل، مع ذكر التوضيح.'],
  ],
});

H('due-payments/:id', 'ADMIN', {
  title: ['Due payment', 'الدفعة المستحقة'],
  what: ['See one period of a recurring payment, its invoice, its payments and its documents.', 'اطّلع على فترة من دفعة متكررة وفاتورتها ومدفوعاتها ووثائقها.'],
  steps: [
    ['Read the amount, the due date and what is still to pay.', 'اقرأ المبلغ وتاريخ الاستحقاق والمتبقي للدفع.'],
    ['Check the invoice and the payments recorded.', 'راجع الفاتورة والمدفوعات المسجلة.'],
    ['See the cost center split and the documents.', 'اطّلع على التوزيع على مراكز التكلفة والوثائق.'],
  ],
  tips: [
    ['Only the accountant and the CFO can record or change payments.', 'المحاسب والمدير المالي فقط يسجلان المدفوعات أو يعدّلانها.'],
  ],
});

H('change-requests', 'CFO', {
  title: ['Change Requests', 'طلبات التغيير'],
  what: ['Requests from the accountant: to add a new recurring payment, to change one (its details, switching it off or on, its cost-center split), or to adjust, cancel or reverse a due payment.', 'طلبات المحاسب: لإضافة دفعة متكررة جديدة، أو لتغيير دفعة (بياناتها أو إيقافها أو تشغيلها أو توزيعها على مراكز التكلفة)، أو لتعديل دفعة مستحقة أو إلغائها أو عكسها.'],
  steps: [
    ['Choose **Show** to see requests **Waiting for CFO**, **Approved**, **Rejected**, **Withdrawn** or **All**.', 'اختر **عرض** لرؤية الطلبات **بانتظار المدير المالي** أو **موافق عليه** أو **مرفوض** أو **مسحوب** أو **الكل**.', '#qf'],
    ['Read the request: a change to the details shows each field as it is now → as asked; a new payment shows its type, how often, the amount and the first due date.', 'اقرأ الطلب: تغيير البيانات يعرض كل حقل كما هو الآن ← كما طُلب؛ والدفعة الجديدة تعرض نوعها وتكرارها ومبلغها وأول تاريخ استحقاق.'],
    ['Open the payment from the request if you need to see more.', 'افتح الدفعة من الطلب إذا احتجت إلى رؤية المزيد.'],
    ['Press **Approve**; the change is made straight away.', 'اضغط **موافقة**؛ ويتم التغيير فورًا.'],
    ['Or press **Reject** and write the reason.', 'أو اضغط **رفض** واكتب السبب.'],
  ],
  tips: [
    ['You are told about each new request in your notifications (and on WhatsApp if you switched it on).', 'تُبلَّغ بكل طلب جديد في إشعاراتك (وعلى واتساب إذا فعّلته).'],
    ['Approving checks everything again. A request that no longer fits — the payment changed, or a cost center was switched off — can only be rejected.', 'الموافقة تتحقق من كل شيء من جديد. والطلب الذي لم يعد مناسبًا — تغيّرت الدفعة أو أُوقف مركز تكلفة — لا يمكن إلا رفضه.'],
  ],
});

H('change-requests', 'ACCOUNTANT', {
  title: ['Change Requests', 'طلبات التغيير'],
  what: ['Your requests to the CFO: new recurring payments, changes to a recurring payment, and adjustments, cancellations and reversals of due payments.', 'طلباتك للمدير المالي: الدفعات المتكررة الجديدة، وتغييرات الدفعات المتكررة، وتعديل الدفعات المستحقة وإلغاؤها وعكسها.'],
  steps: [
    ['Choose **Show** to see requests **Waiting for CFO**, **Approved**, **Rejected**, **Withdrawn** or **All**.', 'اختر **عرض** لرؤية الطلبات **بانتظار المدير المالي** أو **موافق عليه** أو **مرفوض** أو **مسحوب** أو **الكل**.', '#qf'],
    ['Open the payment from a request to see it.', 'افتح الدفعة من الطلب لرؤيتها.'],
    ['Press **Withdraw** on a request you no longer need while it is waiting.', 'اضغط **سحب** على طلب لم تعد تحتاجه ما دام منتظرًا.'],
  ],
  tips: [
    ['You make new requests from the recurring payment or due payment screen. You are told when the CFO decides.', 'تنشئ الطلبات الجديدة من شاشة الدفعة المتكررة أو الدفعة المستحقة. وتُبلَّغ عندما يقرر المدير المالي.'],
  ],
});

H('change-requests', 'ADMIN', {
  title: ['Change Requests', 'طلبات التغيير'],
  what: ['See the requests the accountant sent to the CFO. Only the CFO decides on them.', 'اطّلع على طلبات المحاسب للمدير المالي. والمدير المالي وحده يقرر فيها.'],
  steps: [
    ['Choose **Show** to see requests **Waiting for CFO**, **Approved**, **Rejected**, **Withdrawn** or **All**.', 'اختر **عرض** لرؤية الطلبات **بانتظار المدير المالي** أو **موافق عليه** أو **مرفوض** أو **مسحوب** أو **الكل**.', '#qf'],
    ['Read each request and its reason.', 'اقرأ كل طلب وسببه.'],
    ['Open the payment from a request to see it.', 'افتح الدفعة من الطلب لرؤيتها.'],
  ],
});

// ───────────────────────── Cost centers and categories ─────────────────────────
H('cost-centers', 'ADMIN', {
  title: ['Cost Centers', 'مراكز التكلفة'],
  what: ['The list of cost centers that payments are charged to.', 'قائمة مراكز التكلفة التي تُحمّل عليها المدفوعات.'],
  steps: [
    ['Press **Import from Excel** to add or update cost centers from a file.', 'اضغط **استيراد من Excel** لإضافة مراكز التكلفة أو تحديثها من ملف.'],
    ['Filter by **Search** or **Status**.', 'صفِّ حسب **بحث** أو **الحالة**.', '#cf'],
    ['Press **Edit** to change the name, department, branch, status or description.', 'اضغط **تعديل** لتغيير الاسم أو القسم أو الفرع أو الحالة أو الوصف.'],
    ['Press **Import history** to see past imports.', 'اضغط **سجل الاستيراد** لرؤية عمليات الاستيراد السابقة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['The code of a cost center cannot be changed.', 'لا يمكن تغيير رمز مركز التكلفة.'],
  ],
});

H('cost-centers', 'ACCOUNTANT CFO', {
  title: ['Cost Centers', 'مراكز التكلفة'],
  what: ['See the cost centers that payments are charged to. The administrator imports and edits them.', 'اطّلع على مراكز التكلفة التي تُحمّل عليها المدفوعات. يستوردها مدير النظام ويعدّلها.'],
  steps: [
    ['Filter by **Search** or **Status**.', 'صفِّ حسب **بحث** أو **الحالة**.', '#cf'],
    ['Press **Import history** to see past imports.', 'اضغط **سجل الاستيراد** لرؤية عمليات الاستيراد السابقة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['If the list is empty, setup is pending until the administrator imports the file.', 'إذا كانت القائمة فارغة، فالإعداد معلّق حتى يستورد مدير النظام الملف.'],
  ],
});

H('cost-centers/import', 'ADMIN', {
  title: ['Import Cost Centers', 'استيراد مراكز التكلفة'],
  what: ['Add or update cost centers from an Excel or CSV file.', 'أضف مراكز التكلفة أو حدّثها من ملف Excel أو CSV.'],
  steps: [
    ['Press **Download the template** if you need a blank file.', 'اضغط **تنزيل النموذج** إذا احتجت ملفًا فارغًا.', '#tpl'],
    ['Choose the file, then the sheet and the row with the headings.', 'اختر الملف، ثم الورقة والسطر الذي فيه العناوين.', '#ccfile'],
    ['Match the columns; the code and the name are required.', 'طابق الأعمدة؛ الرمز والاسم مطلوبان.'],
    ['Press **Check the file** and read the tiles: new, updated, no change, skipped and with a problem.', 'اضغط **فحص الملف** واقرأ البطاقات: جديد، وسيُحدّث، وبلا تغيير، ومتجاوز، وفيه مشكلة.', '#cccheck'],
    ['Fix rows in place or tick **Skip**, then press **Check again**.', 'صحّح الأسطر مكانها أو اختر **تجاوز**، ثم اضغط **فحص مرة أخرى**.', '#ccagain'],
    ['Press **Import** and confirm.', 'اضغط **استيراد** وأكّد.', '#ccgo'],
  ],
  tips: [
    ['Nothing is deleted. Existing codes are updated, codes not in the file are left alone, and rows with a problem are never imported.', 'لا يُحذف شيء. تُحدّث الرموز الموجودة، وتبقى الرموز غير الموجودة في الملف كما هي، ولا تُستورد الأسطر التي فيها مشكلة.'],
  ],
});

H('cost-centers/imports', 'ACCOUNTANT CFO ADMIN', {
  title: ['Import history', 'سجل الاستيراد'],
  what: ['Past cost center imports and what each one changed.', 'عمليات استيراد مراكز التكلفة السابقة وما غيّرته كل منها.'],
  steps: [
    ['Tap an import in the list to open it.', 'اضغط عملية استيراد في القائمة لفتحها.'],
    ['Read the tiles and the rows to see what was added, updated or skipped.', 'اقرأ البطاقات والأسطر لمعرفة ما أُضيف أو حُدّث أو تم تجاوزه.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
    ['Press **Back to cost centers** to return.', 'اضغط **العودة إلى مراكز التكلفة** للرجوع.'],
  ],
});

H('cost-centers/imports/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Import history', 'سجل الاستيراد'],
  what: ['Past cost center imports and what each one changed.', 'عمليات استيراد مراكز التكلفة السابقة وما غيّرته كل منها.'],
  steps: [
    ['Tap an import in the list to open it.', 'اضغط عملية استيراد في القائمة لفتحها.'],
    ['Read the tiles and the rows to see what was added, updated or skipped.', 'اقرأ البطاقات والأسطر لمعرفة ما أُضيف أو حُدّث أو تم تجاوزه.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
    ['Press **Back to cost centers** to return.', 'اضغط **العودة إلى مراكز التكلفة** للرجوع.'],
  ],
});

H('expense-categories', 'ADMIN', {
  title: ['Expense Categories', 'فئات المصروفات'],
  what: ['The categories and subcategories used to group recurring payments.', 'الفئات والفئات الفرعية المستخدمة لتجميع المدفوعات المتكررة.'],
  steps: [
    ['Press **Add category** to add a new category.', 'اضغط **إضافة فئة** لإضافة فئة جديدة.', '#cadd'],
    ['Press **Add subcategory** under a category.', 'اضغط **إضافة فئة فرعية** تحت الفئة.'],
    ['Press **Edit** to change the English name, Arabic name or status.', 'اضغط **تعديل** لتغيير الاسم الإنجليزي أو العربي أو الحالة.'],
  ],
  tips: [
    ['A category in use is switched off, not deleted.', 'الفئة المستخدمة تُوقف ولا تُحذف.'],
  ],
});

H('expense-categories', 'ACCOUNTANT CFO', {
  title: ['Expense Categories', 'فئات المصروفات'],
  what: ['See the categories used for recurring payments. Categories are managed by the administrator.', 'اطّلع على فئات المدفوعات المتكررة. يدير مدير النظام الفئات.'],
  steps: [
    ['Look through the categories and their subcategories.', 'راجع الفئات والفئات الفرعية.'],
    ['Use them when you add a recurring payment.', 'استخدمها عند إضافة دفعة متكررة.'],
    ['Ask the administrator if a category is missing.', 'اطلب من مدير النظام إضافة أي فئة ناقصة.'],
  ],
});

// ───────────────────────── Bank ─────────────────────────
H('bank', 'ACCOUNTANT CFO', {
  title: ['Bank Statement', 'كشف الحساب البنكي'],
  what: ['The lines from our bank statements; match each one to a payment or set it aside.', 'حركات كشوف البنك؛ طابق كل حركة مع دفعة أو استبعدها.'],
  steps: [
    ['Press **Import a statement** to load the bank file.', 'اضغط **استيراد كشف** لتحميل ملف البنك.'],
    ['Or press **Type in one line** to add one line by hand.', 'أو اضغط **إدخال حركة يدويًا** لإضافة حركة واحدة.', '#bladd'],
    ['Use the tiles and the filter (**Show**, **From**, **To**, **Search**) to find lines.', 'استخدم البطاقات والتصفية (**عرض** و**من** و**إلى** و**بحث**) للعثور على الحركات.', '#bf'],
    ['Tap a line to open and match it.', 'اضغط حركة لفتحها ومطابقتها.'],
    ['Use **Reconciliation**, **Import history** and **Bank accounts** for the month check, past imports and accounts.', 'استخدم **المطابقة** و**سجل الاستيراد** و**الحسابات البنكية** لفحص الشهر والاستيرادات السابقة والحسابات.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['If no bank account is set up yet, the CFO must first press **Add the bank account**.', 'إذا لم يُضف حساب بنكي بعد، يجب أن يضغط المدير المالي أولًا **إضافة الحساب البنكي**.'],
    ['A typed line that looks like a duplicate is stopped; only the CFO can save it anyway.', 'الحركة المُدخلة يدويًا التي تبدو مكررة تُوقف؛ والمدير المالي وحده يمكنه حفظها على أي حال.'],
  ],
});

H('bank', 'ADMIN', {
  title: ['Bank Statement', 'كشف الحساب البنكي'],
  what: ['See the bank statement lines and how they are matched. The accountant and the CFO do the matching.', 'اطّلع على حركات كشف البنك ومطابقتها. يقوم المحاسب والمدير المالي بالمطابقة.'],
  steps: [
    ['Use the tiles and the filter (**Show**, **From**, **To**, **Search**) to find lines.', 'استخدم البطاقات والتصفية (**عرض** و**من** و**إلى** و**بحث**) للعثور على الحركات.', '#bf'],
    ['Tap a line to see what it is matched to.', 'اضغط حركة لمعرفة ما طُوبقت معه.'],
    ['Use **Reconciliation**, **Import history** and **Bank accounts** for more detail.', 'استخدم **المطابقة** و**سجل الاستيراد** و**الحسابات البنكية** لمزيد من التفاصيل.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
});

H('bank/import', 'ACCOUNTANT CFO', {
  title: ['Import a Bank Statement', 'استيراد كشف حساب بنكي'],
  what: ['Load a bank statement file so its lines can be matched to payments.', 'حمّل ملف كشف البنك لتتم مطابقة حركاته مع المدفوعات.'],
  steps: [
    ['Choose the bank account and the file; press **Download a blank template** if needed.', 'اختر الحساب البنكي والملف؛ واضغط **تنزيل قالب فارغ** عند الحاجة.', '#bkfile'],
    ['Choose the sheet, the headings row, how amounts and dates are shown, and match the columns.', 'اختر الورقة وسطر العناوين وطريقة عرض المبالغ والتواريخ، وطابق الأعمدة.'],
    ['Press **Check the file** and read the tiles and the balance check.', 'اضغط **فحص الملف** واقرأ البطاقات وفحص الرصيد.', '#bkcheck'],
    ['Skip rows you do not want, or tick **Import anyway** for a duplicate you are sure about, then press **Check again**.', 'تجاوز الأسطر غير المطلوبة، أو اختر **استيراد على أي حال** للمكرر المؤكد، ثم اضغط **فحص مرة أخرى**.', '#bkagain'],
    ['Press **Import** and confirm.', 'اضغط **استيراد** وأكّد.', '#bkgo'],
  ],
  tips: [
    ['Duplicates, lines already in the account or repeated in the file, are left out unless you choose otherwise.', 'المكررات، أي الحركات الموجودة في الحساب أو المكررة في الملف، تُستبعد ما لم تختر غير ذلك.'],
    ['Only the CFO can import lines already in the account again, with a reason.', 'المدير المالي وحده يمكنه استيراد حركات موجودة في الحساب مرة أخرى، مع ذكر السبب.'],
    ['Importing makes no payment and matches nothing.', 'الاستيراد لا يسجل أي دفعة ولا يطابق شيئًا.'],
    ['The columns chosen for an account are kept. The next file from the same bank is set up the same way; check it and press **Check the file**.', 'تُحفظ الأعمدة المختارة لكل حساب. يُضبط الملف التالي من البنك نفسه بالطريقة نفسها؛ راجعه واضغط **فحص الملف**.'],
  ],
});

H('bank/imports', 'ACCOUNTANT CFO ADMIN', {
  title: ['Import history', 'سجل الاستيراد'],
  what: ['Past bank statement imports and the lines each one brought in.', 'عمليات استيراد كشوف البنك السابقة والحركات التي أضافتها كل منها.'],
  steps: [
    ['Tap an import in the list to open it.', 'اضغط عملية استيراد في القائمة لفتحها.'],
    ['Read the tiles and the lines that were imported.', 'اقرأ البطاقات والحركات المستوردة.'],
    ['Press **Go and match** to match the new lines.', 'اضغط **اذهب للمطابقة** لمطابقة الحركات الجديدة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

H('bank/imports/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Import history', 'سجل الاستيراد'],
  what: ['Past bank statement imports and the lines each one brought in.', 'عمليات استيراد كشوف البنك السابقة والحركات التي أضافتها كل منها.'],
  steps: [
    ['Tap an import in the list to open it.', 'اضغط عملية استيراد في القائمة لفتحها.'],
    ['Read the tiles and the lines that were imported.', 'اقرأ البطاقات والحركات المستوردة.'],
    ['Press **Go and match** to match the new lines.', 'اضغط **اذهب للمطابقة** لمطابقة الحركات الجديدة.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

H('bank/reconciliation', 'CFO', {
  title: ['Bank Reconciliation', 'مطابقة البنك'],
  what: ['Check that a month of the bank statement agrees with our records, then close it.', 'تأكد أن شهر كشف البنك يطابق سجلاتنا، ثم أغلقه.'],
  steps: [
    ['Choose the bank account and the **Month**.', 'اختر الحساب البنكي و**الشهر**.', '#rf'],
    ['Read the tiles and the lists: **On the statement, still to match** and **Recorded as paid, not on a statement**.', 'اقرأ البطاقات والقوائم: **في الكشف وبانتظار المطابقة** و**مسجل كمدفوع وغير موجود في كشف**.'],
    ['When every line is matched or set aside, press **Close the month**.', 'عندما تُطابق كل الحركات أو تُستبعد، اضغط **إقفال الشهر**.', '#close'],
    ['To change a closed month, press **Reopen the month** and write the reason.', 'لتغيير شهر مُغلق، اضغط **إعادة فتح الشهر** واكتب السبب.', '#reopen'],
    ['See the months closed before, and press **Excel** or **Print / PDF**.', 'اطّلع على الأشهر المُغلقة سابقًا، واضغط **إكسل** أو **طباعة / PDF**.'],
  ],
  tips: [
    ['A month can be closed only after it has ended. In a closed month, nothing on its lines can change.', 'لا يُغلق الشهر إلا بعد انتهائه. وفي الشهر المُغلق لا يمكن تغيير أي شيء في حركاته.'],
  ],
});

H('bank/reconciliation', 'ACCOUNTANT ADMIN', {
  title: ['Bank Reconciliation', 'مطابقة البنك'],
  what: ['See how a month of the bank statement agrees with our records. Only the CFO closes or reopens a month.', 'اطّلع على مطابقة شهر من كشف البنك مع سجلاتنا. المدير المالي وحده يغلق الشهر أو يعيد فتحه.'],
  steps: [
    ['Choose the bank account and the **Month**.', 'اختر الحساب البنكي و**الشهر**.', '#rf'],
    ['Read **On the statement, still to match** and **Recorded as paid, not on a statement**.', 'اقرأ **في الكشف وبانتظار المطابقة** و**مسجل كمدفوع وغير موجود في كشف**.'],
    ['See the months closed before.', 'اطّلع على الأشهر المُغلقة سابقًا.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
});

H('bank/accounts', 'CFO', {
  title: ['Bank Accounts', 'الحسابات البنكية'],
  what: ['The company bank accounts that statements are imported into.', 'حسابات الشركة البنكية التي تُستورد إليها الكشوف.'],
  steps: [
    ['Press **Add a bank account**.', 'اضغط **إضافة حساب بنكي**.', '#baadd'],
    ['Type the name, the bank and the **Last 4 digits of the account**.', 'اكتب الاسم والبنك و**آخر 4 أرقام من الحساب**.'],
    ['Press **Edit** to change an account or its status.', 'اضغط **تعديل** لتغيير حساب أو حالته.'],
  ],
  tips: [
    ['Only the name and the last 4 digits are kept. An account with lines is switched off, not deleted.', 'يُحفظ الاسم وآخر 4 أرقام فقط. والحساب الذي فيه حركات يُوقف ولا يُحذف.'],
  ],
});

H('bank/accounts', 'ACCOUNTANT ADMIN', {
  title: ['Bank Accounts', 'الحسابات البنكية'],
  what: ['See the company bank accounts used for statements. Only the CFO adds or changes them.', 'اطّلع على حسابات الشركة البنكية المستخدمة للكشوف. المدير المالي وحده يضيفها أو يعدّلها.'],
  steps: [
    ['Look through the accounts and their status.', 'راجع الحسابات وحالتها.'],
    ['Check the last 4 digits to know which account is which.', 'راجع آخر 4 أرقام لتمييز كل حساب.'],
    ['Ask the CFO to add an account that is missing.', 'اطلب من المدير المالي إضافة أي حساب ناقص.'],
  ],
});

H('bank/lines/:id', 'CFO', {
  title: ['Bank line', 'حركة بنكية'],
  what: ['Match one bank statement line to the payments it covers, set it aside, or void it.', 'طابق حركة بنكية مع المدفوعات التي تغطيها، أو استبعدها، أو أبطلها.'],
  steps: [
    ['Look at the suggested matches and press **Match** on the right one.', 'راجع المطابقات المقترحة واضغط **مطابقة** على الصحيحة.', '#sug'],
    ['For a payment request (approved), press **Match**: it is marked paid with the bank line date and reference, and its invoices show as paid.', 'لطلب دفع (معتمد)، اضغط **مطابقة**: يُسجّل مدفوعًا بتاريخ الحركة البنكية ومرجعها، وتظهر فواتيره مدفوعة.'],
    ['For money in from a customer, press **Match** on the invoice: the money received is recorded and pays that invoice first, then the oldest.', 'للمبلغ الوارد من عميل، اضغط **مطابقة** على الفاتورة: يُسجّل المبلغ المستلم ويسدد تلك الفاتورة أولًا ثم الأقدم.'],
    ['For a due payment, enter the amount; the payment is recorded on the bank line date.', 'للدفعة المستحقة، أدخل المبلغ؛ وتُسجّل الدفعة بتاريخ الحركة البنكية.'],
    ['If it is not suggested, search for it, then press **Back to suggestions**.', 'إذا لم تظهر في المقترحات، ابحث عنها، ثم اضغط **العودة إلى الاقتراحات**.', '#sf'],
    ['Press **Set it aside** or **Set the rest aside** with what it was for; **Bring back for matching** undoes it.', 'اضغط **استبعاده** أو **استبعاد الباقي** مع ذكر الغرض؛ و**إعادة للمطابقة** تتراجع عنها.', '#aside'],
    ['Press **Undo the match** with a reason; only the link is removed and the payment stays.', 'اضغط **إلغاء المطابقة** مع السبب؛ يُزال الربط فقط وتبقى الدفعة.'],
    ['Press **Void this line** if it should not be here; only possible with no matches.', 'اضغط **إبطال هذه الحركة** إذا لم يكن مكانها هنا؛ ويمكن ذلك فقط دون مطابقات.', '#void'],
  ],
  tips: [
    ['A payment request is matched only to a line of exactly its total, with nothing else matched on the line. A request waiting for the administrator cannot be matched.', 'يُطابق طلب الدفع فقط مع حركة تساوي إجماليه تمامًا ولا شيء آخر مطابق عليها. ولا يُطابق طلب بانتظار اعتماد مدير النظام.'],
    ['Undoing a payment request match keeps the request paid. Undoing a customer match cancels the receipt made from the line.', 'إلغاء مطابقة طلب الدفع يُبقي الطلب مدفوعًا. وإلغاء مطابقة العميل يُلغي سند القبض المسجّل من الحركة.'],
    ['Matches cannot exceed the line amount. In a closed month, the line cannot change.', 'لا يمكن أن تتجاوز المطابقات مبلغ الحركة. وفي الشهر المُغلق لا يمكن تغيير الحركة.'],
  ],
});

H('bank/lines/:id', 'ACCOUNTANT', {
  title: ['Bank line', 'حركة بنكية'],
  what: ['Match one bank statement line to the payments it covers, or set it aside.', 'طابق حركة بنكية مع المدفوعات التي تغطيها، أو استبعدها.'],
  steps: [
    ['Look at the suggested matches and press **Match** on the right one.', 'راجع المطابقات المقترحة واضغط **مطابقة** على الصحيحة.', '#sug'],
    ['An approved payment request is marked paid by the CFO only: it shows here but cannot be matched until then. A request already marked paid can be matched to its line.', 'طلب الدفع المعتمد يسجّله المدير المالي وحده مدفوعًا: يظهر هنا لكن لا يمكن مطابقته قبل ذلك. ويمكن مطابقة الطلب المسجّل مدفوعًا مع حركته.'],
    ['For money in from a customer, press **Match** on the invoice: the money received is recorded and pays that invoice first, then the oldest.', 'للمبلغ الوارد من عميل، اضغط **مطابقة** على الفاتورة: يُسجّل المبلغ المستلم ويسدد تلك الفاتورة أولًا ثم الأقدم.'],
    ['For a due payment, enter the amount; the payment is recorded on the bank line date.', 'للدفعة المستحقة، أدخل المبلغ؛ وتُسجّل الدفعة بتاريخ الحركة البنكية.'],
    ['For an estimate, press **Record the invoice** first.', 'للمبلغ التقديري، اضغط **تسجيل الفاتورة** أولًا.'],
    ['If it is not suggested, search for it, then press **Back to suggestions**.', 'إذا لم تظهر في المقترحات، ابحث عنها، ثم اضغط **العودة إلى الاقتراحات**.', '#sf'],
    ['Press **Set it aside** or **Set the rest aside** with what it was for; **Bring back for matching** undoes it.', 'اضغط **استبعاده** أو **استبعاد الباقي** مع ذكر الغرض؛ و**إعادة للمطابقة** تتراجع عنها.', '#aside'],
    ['Press **Undo the match** with a reason; only the link is removed and the payment stays.', 'اضغط **إلغاء المطابقة** مع السبب؛ يُزال الربط فقط وتبقى الدفعة.'],
  ],
  tips: [
    ['A payment request is matched only to a line of exactly its total, with nothing else matched on the line. A request waiting for the administrator cannot be matched.', 'يُطابق طلب الدفع فقط مع حركة تساوي إجماليه تمامًا ولا شيء آخر مطابق عليها. ولا يُطابق طلب بانتظار اعتماد مدير النظام.'],
    ['Undoing a payment request match keeps the request paid. Undoing a customer match cancels the receipt made from the line.', 'إلغاء مطابقة طلب الدفع يُبقي الطلب مدفوعًا. وإلغاء مطابقة العميل يُلغي سند القبض المسجّل من الحركة.'],
    ['Matches cannot exceed the line amount. In a closed month, the line cannot change.', 'لا يمكن أن تتجاوز المطابقات مبلغ الحركة. وفي الشهر المُغلق لا يمكن تغيير الحركة.'],
    ['Only the CFO can void a line.', 'المدير المالي وحده يمكنه إلغاء حركة.'],
  ],
});

H('bank/lines/:id', 'ADMIN', {
  title: ['Bank line', 'حركة بنكية'],
  what: ['See one bank statement line and what it is matched to.', 'اطّلع على حركة بنكية وما طُوبقت معه.'],
  steps: [
    ['Read the date, the amount, the reference and the description.', 'اقرأ التاريخ والمبلغ والمرجع والوصف.'],
    ['See the payments it is matched to, or why it was set aside.', 'اطّلع على المدفوعات المطابقة لها، أو سبب استبعادها.'],
    ['Ask the accountant or the CFO if something needs to change.', 'اطلب من المحاسب أو المدير المالي إذا احتاج شيء للتغيير.'],
  ],
});

// ───────────────────────── Payment reports ─────────────────────────
H('pay-dashboard', 'ACCOUNTANT CFO ADMIN', {
  title: ['Payments Dashboard', 'لوحة المدفوعات'],
  what: ['The overall picture of recurring payments: what is coming up, what is overdue and where the money goes.', 'الصورة العامة للمدفوعات المتكررة: القادم والمتأخر وأين تذهب الأموال.'],
  steps: [
    ['Filter by **From**, **To**, **Category**, **Cost center** or who is paid.', 'صفِّ حسب **من** و**إلى** و**الفئة** و**مركز التكلفة** أو المدفوع له.', '#pdf'],
    ['Read the tiles and tap one to open its list.', 'اقرأ البطاقات واضغط إحداها لفتح قائمتها.'],
    ['Check **Coming up** and **Expected and actual**.', 'راجع **القادم** و**المتوقع والفعلي**.'],
    ['Look at the tables by category, cost center, who is paid, fixed or variable, month and week.', 'راجع الجداول حسب الفئة ومركز التكلفة والمدفوع له والثابت أو المتغير والشهر والأسبوع.'],
    ['Check the overdue list and what is due in the next 30 days.', 'راجع قائمة المتأخر والمستحق خلال 30 يومًا.'],
    ['Press **Reports**, **Calendar** or **Alerts**, or **Excel** or **Print / PDF**.', 'اضغط **التقارير** أو **التقويم** أو **التنبيهات**، أو **إكسل** أو **طباعة / PDF**.'],
  ],
});

H('pay-reports', 'ACCOUNTANT CFO ADMIN', {
  title: ['Payment Reports', 'تقارير المدفوعات'],
  what: ['Weekly and monthly reports of recurring payments, and a comparison between two periods.', 'تقارير أسبوعية وشهرية للمدفوعات المتكررة، ومقارنة بين فترتين.'],
  steps: [
    ['Open **Weekly**, choose **Any day of the week**, or press **The week before** or **The week after**.', 'افتح **أسبوعي**، واختر **أي يوم من الأسبوع**، أو اضغط **الأسبوع السابق** أو **الأسبوع التالي**.'],
    ['Open **Monthly** and choose the **Month**.', 'افتح **شهري** واختر **الشهر**.'],
    ['Open **Compare periods**, choose the two periods or a preset, then **Group by** and the cost centers.', 'افتح **مقارنة الفترات**، واختر الفترتين أو خيارًا جاهزًا، ثم **تجميع حسب** ومراكز التكلفة.', '#prc'],
    ['Press **Show** to see the report.', 'اضغط **عرض** لرؤية التقرير.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['The administrator sets the first day of the week in **Settings**.', 'يحدد مدير النظام أول يوم في الأسبوع من **الإعدادات**.'],
  ],
});

H('pay-calendar', 'ACCOUNTANT CFO ADMIN', {
  title: ['Payment Calendar', 'تقويم المدفوعات'],
  what: ['A month calendar of recurring payment due dates, with reminders.', 'تقويم شهري لمواعيد استحقاق المدفوعات المتكررة، مع التذكيرات.'],
  steps: [
    ['Read the **Reminders** and press **Seen** on each, or **Mark all as seen**.', 'اقرأ **التذكيرات** واضغط **تمت المشاهدة** على كل منها، أو **تعليم الكل كمُشاهَد**.', '#rem'],
    ['Move with **The month before**, **This month** and **The month after**.', 'تنقّل بين **الشهر السابق** و**هذا الشهر** و**الشهر التالي**.'],
    ['Tap a payment in the calendar to open it.', 'اضغط دفعة في التقويم لفتحها.'],
    ['Press **Calendar file** to add the next 6 months to your own calendar.', 'اضغط **ملف التقويم** لإضافة الأشهر الستة القادمة إلى تقويمك.', '#ics'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['Seen is saved for each person. Reminders show here and on the Overview screen only; nothing is sent by e-mail, SMS or WhatsApp.', 'المشاهدة تُحفظ لكل شخص. وتظهر التذكيرات هنا وفي شاشة نظرة عامة فقط؛ ولا يُرسل شيء بالبريد أو الرسائل أو واتساب.'],
  ],
});

H('pay-alerts', 'ACCOUNTANT CFO ADMIN', {
  title: ['Expense Alerts', 'تنبيهات المصروفات'],
  what: ['Recurring payments that need a check: late, missing invoices, or unusual amounts.', 'المدفوعات المتكررة التي تحتاج مراجعة: متأخرة، أو بلا فاتورة، أو بمبالغ غير معتادة.'],
  steps: [
    ['Read the two tiles: **From the records** and **Worth a look**.', 'اقرأ البطاقتين: **من السجلات** و**يستحق المراجعة**.'],
    ['Go through each alert, such as **Overdue and not paid**, **Invoice not recorded** or **Higher than usual**.', 'راجع كل تنبيه، مثل **متأخر وغير مدفوع** أو **الفاتورة غير مسجلة** أو **أعلى من المعتاد**.'],
    ['Tap a row to open the due payment and fix it.', 'اضغط سطرًا لفتح الدفعة المستحقة ومعالجتها.'],
    ['Press **Excel** or **Print / PDF** to keep a copy.', 'اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة.'],
  ],
  tips: [
    ['From the records means something certain, like a late payment. Worth a look means unusual next to its own history, not wrong.', 'من السجلات تعني أمرًا مؤكدًا مثل دفعة متأخرة. ويستحق المراجعة تعني أمرًا غير معتاد مقارنة بتاريخه، وليس خطأ بالضرورة.'],
  ],
});

// ───────────────────────── Uploading suppliers and opening balances ─────────────────────────
H('suppliers-import', 'ACCOUNTANT', {
  title: ['Upload Suppliers', 'رفع الموردين'],
  what: ['Add or complete many suppliers at once from an Excel or CSV file.', 'أضف موردين كثيرين أو أكمل بياناتهم دفعة واحدة من ملف إكسل أو CSV.'],
  steps: [
    ['Press **Download Excel form**. It already has the suppliers in the system.', 'اضغط **تنزيل نموذج إكسل**. يحتوي على الموردين الموجودين في النظام.', '#slform'],
    ['Fill in one supplier on each row; only the name is required.', 'اكتب موردًا في كل صف؛ الاسم فقط مطلوب.'],
    ['Press **Upload Excel** and look at each row: new, will change, no change, or has a problem.', 'اضغط **رفع Excel** وراجع كل صف: جديد، أو سيتغير، أو بلا تغيير، أو فيه مشكلة.'],
    ['If a supplier looks like one already here, choose which one it is, or add it as new.', 'إذا كان المورد يشبه موردًا موجودًا، فاختر أيهم هو، أو أضفه كمورد جديد.'],
    ['Press **Load suppliers**. Nothing is saved before that.', 'اضغط **تحميل الموردين**. لا يُحفظ شيء قبل ذلك.'],
  ],
  tips: [
    ['An empty cell never erases what is saved, and the same file can be uploaded again safely.', 'الخانة الفارغة لا تمسح المحفوظ، ويمكن رفع الملف نفسه مرة أخرى بأمان.'],
    ['Keep the VAT, CR and mobile columns as text in Excel, or it shortens long numbers.', 'اجعل أعمدة الضريبة والسجل والجوال نصًا في إكسل، وإلا اختصر الأرقام الطويلة.'],
  ],
});

H('suppliers-import', 'CFO', {
  title: ['Upload Suppliers', 'رفع الموردين'],
  what: ['Only the accountant uploads suppliers. You can see the result in **Company & Suppliers**.', 'المحاسب وحده يرفع الموردين. يمكنك رؤية النتيجة في **الشركة والموردون**.'],
  steps: [
    ['Open **Company & Suppliers** to see every supplier and their bank details.', 'افتح **الشركة والموردون** لرؤية كل الموردين وبياناتهم البنكية.'],
  ],
});

H('opening-balances', 'ACCOUNTANT', {
  title: ['Supplier Opening Balances', 'أرصدة الموردين الافتتاحية'],
  what: ['The invoices you still owed when the books started. Load them once, then pay them through Payment Requests.', 'الفواتير التي كانت مستحقة عليكم عند بدء الدفاتر. تُحمّل مرة واحدة ثم تُدفع من طلبات الدفع.'],
  steps: [
    ['Upload the suppliers first, in **Company & Suppliers**.', 'ارفع الموردين أولًا من **الشركة والموردون**.'],
    ['Check the date the balances are as at: the day before the books start.', 'تحقق من تاريخ الأرصدة: اليوم السابق لبدء الدفاتر.', '#odate'],
    ['Press **Download Excel form** and write one unpaid invoice on each row, with what is still owed including VAT.', 'اضغط **تنزيل نموذج إكسل** واكتب فاتورة غير مدفوعة في كل صف، مع المتبقي المستحق شاملًا الضريبة.', '#slform'],
    ['Press **Upload Excel**, check the rows, then press **Load invoices**.', 'اضغط **رفع Excel** وراجع الصفوف، ثم اضغط **تحميل الفواتير**.'],
    ['Or press **Add one invoice** to type one by hand.', 'أو اضغط **إضافة فاتورة واحدة** لكتابة فاتورة يدويًا.', '#oadd'],
    ['Open **Total per supplier** and compare it with your old records.', 'افتح **الإجمالي لكل مورد** وقارنه بسجلاتك القديمة.'],
  ],
  tips: [
    ['Do not also put this amount in an opening journal; the system stops it, so nothing is counted twice.', 'لا تضع هذا المبلغ أيضًا في قيد افتتاحي؛ يمنعه النظام حتى لا يُحسب شيء مرتين.'],
    ['Only deliveries from before the start go here. New deliveries are recorded when they are received.', 'هنا فقط ما قبل البداية. التوريدات الجديدة تُسجّل عند استلامها.'],
    ['An invoice in a payment request cannot be changed or removed.', 'لا يمكن تغيير فاتورة موجودة في طلب دفع أو حذفها.'],
  ],
});

H('opening-balances', 'CFO', {
  title: ['Supplier Opening Balances', 'أرصدة الموردين الافتتاحية'],
  what: ['The invoices you still owed when the books started, and how much of them is paid. Accounts keep this list.', 'الفواتير التي كانت مستحقة عليكم عند بدء الدفاتر، وما دُفع منها. تحتفظ الحسابات بهذه القائمة.'],
  steps: [
    ['Read the tiles: owed at the start, paid since, and still to pay.', 'اقرأ البطاقات: المستحق عند البداية، والمدفوع منذ ذلك، والمتبقي.'],
    ['Open **Total per supplier** for the balance of each supplier.', 'افتح **الإجمالي لكل مورد** لرؤية رصيد كل مورد.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['These invoices are paid only through a payment request that you approve.', 'لا تُدفع هذه الفواتير إلا من طلب دفع توافق عليه.'],
  ],
});

// ───────────────────────── Supplier accounts ─────────────────────────
H('supplier-accounts', 'ACCOUNTANT CFO ADMIN', {
  title: ['Supplier Accounts', 'حسابات الموردين'],
  what: ['Every supplier with what we owe them, invoices still to check or to request, and what was paid this year.', 'كل مورد مع المستحق علينا له، والفواتير المتبقية للتدقيق أو للطلب، والمدفوع هذا العام.'],
  steps: [
    ['Read the tiles for the totals across all suppliers.', 'اقرأ البطاقات لمعرفة الإجماليات لكل الموردين.'],
    ['Search for a supplier, or choose **All suppliers** to see those with no activity too.', 'ابحث عن مورد، أو اختر **كل الموردين** لرؤية من ليس لهم حركة أيضًا.', '#saf'],
    ['Tap a supplier to open their account.', 'اضغط مورّدًا لفتح حسابه.'],
    ['Press **Excel** to download the list.', 'اضغط **إكسل** لتنزيل القائمة.'],
  ],
  tips: [
    ['**Score** is how the supplier delivered over the last 180 days: on time, in full, at the agreed price, and without returns. Open the supplier and press **Supplier score** to see what is behind it.', '**التقييم** يبيّن أداء المورد في التوريد خلال آخر 180 يومًا: في الموعد، وبكامل الكمية، وبالسعر المتفق عليه، ودون مرتجعات. افتح المورد واضغط **تقييم المورد** لمعرفة تفاصيله.'],
    ['“We owe” comes from the books and includes VAT. Invoice amounts before a payment request are without VAT.', '«المستحق علينا» من الدفاتر ويشمل الضريبة. مبالغ الفواتير قبل طلب الدفع بدون ضريبة.'],
  ],
});

H('supplier-accounts/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['Supplier account', 'حساب المورد'],
  what: ['One supplier: what we owe, invoices not paid yet, payment requests, recurring bills and a statement.', 'مورد واحد: المستحق علينا، والفواتير غير المدفوعة، وطلبات الدفع، والفواتير المتكررة، وكشف الحساب.'],
  steps: [
    ['Read the tiles: what we owe now, invoices to check, checked invoices not yet in a request, and requests not paid yet.', 'اقرأ البطاقات: المستحق علينا الآن، والفواتير للتدقيق، والفواتير المُدققة غير الموجودة في طلب، والطلبات غير المدفوعة.'],
    ['Choose **From** and **To** and press **Show** for the statement and the payments in those dates.', 'اختر **من** و**إلى** واضغط **عرض** لكشف الحساب والمدفوعات في تلك الفترة.', '#sacf'],
    ['Tap an invoice, a payment request or a statement line to open it.', 'اضغط فاتورة أو طلب دفع أو سطرًا من الكشف لفتحه.'],
    ['Press **Excel** or **Print / PDF** to send the supplier a copy of the statement.', 'اضغط **إكسل** أو **طباعة / PDF** لإرسال نسخة من الكشف للمورد.'],
  ],
  tips: [
    ['A paid request shows the bank line it was matched to. “Not matched yet” means it is not on an imported bank statement yet.', 'يظهر للطلب المدفوع الحركة البنكية المطابقة له. و«لم تُطابق بعد» تعني أنه لم يظهر في كشف بنكي مستورد بعد.'],
  ],
});

H('delivery-drivers', 'CFO', {
  title: ['Delivery Drivers (LazyWait)', 'سائقو التوصيل (LazyWait)'],
  what: ['Orders of the restaurants’ own delivery drivers, by branch and by the name typed on the till, and what the drivers earn for them.', 'طلبات سائقي التوصيل التابعين للمطاعم، حسب الفرع وحسب الاسم المكتوب على جهاز البيع، وما يكسبونه عنها.'],
  steps: [
    ['**Daily overview** and **Hourly tracking** show one day; **Driver performance** and **Branches and months** show the days you choose.', '**الملخص اليومي** و**المتابعة بالساعة** تعرضان يومًا واحدًا؛ و**أداء السائقين** و**الفروع والأشهر** تعرضان الأيام التي تختارها.'],
    ['**Driver pay**: choose the month and press **Show**.', '**أجر السائقين**: اختر الشهر واضغط **عرض**.'],
    ['Under **Names not set up**, say who each name is: **New driver** with the rate for each delivery, **Already on the list** for a second name of the same person, or **Not paid here**.', 'تحت **أسماء غير معرّفة** حدّد صاحب كل اسم: **سائق جديد** مع أجر التوصيلة، أو **موجود في القائمة** لاسم ثانٍ للشخص نفسه، أو **لا يُدفع له هنا**.'],
    ['Choose the employee if the driver has a salary with us: their driver pay is then added to the salary.', 'اختر الموظف إذا كان للسائق راتب لدينا: يُضاف أجر توصيله عندئذ إلى راتبه.'],
    ['**Change** changes the rate; **Add or take off** adds or takes an amount for this month, with a reason.', '**تغيير** يعدّل الأجر؛ و**إضافة أو خصم** يضيف مبلغًا لهذا الشهر أو يخصمه مع السبب.'],
    ['When the month is over, press **Approve**. Employees’ pay goes into the next payroll HR prepares; everyone else’s becomes one due payment.', 'بعد انتهاء الشهر اضغط **موافقة**. يدخل أجر الموظفين في مسير الرواتب القادم الذي تعدّه الموارد البشرية، ويصبح أجر الباقين دفعة مستحقة واحدة.'],
  ],
  tips: [
    ['Approving does not pay anybody: the payroll and the due payment are still approved and paid the usual way.', 'الموافقة لا تدفع لأحد: يُعتمد مسير الرواتب والدفعة المستحقة ويُدفعان بالطريقة المعتادة.'],
    ['**Open again** works until money is paid or the payroll has left HR.', 'يعمل **إعادة فتح** ما لم يُدفع شيء ولم يخرج مسير الرواتب من الموارد البشرية.'],
  ],
});

H('delivery-drivers', 'ADMIN', {
  title: ['Delivery Drivers (LazyWait)', 'سائقو التوصيل (LazyWait)'],
  what: ['Orders of the restaurants’ own delivery drivers, by branch and by the name typed on the till, and what the drivers earn for them.', 'طلبات سائقي التوصيل التابعين للمطاعم، حسب الفرع وحسب الاسم المكتوب على جهاز البيع، وما يكسبونه عنها.'],
  steps: [
    ['**Daily overview** and **Hourly tracking** show one day; **Driver performance** and **Branches and months** show the days you choose.', '**الملخص اليومي** و**المتابعة بالساعة** تعرضان يومًا واحدًا؛ و**أداء السائقين** و**الفروع والأشهر** تعرضان الأيام التي تختارها.'],
    ['**Driver pay** shows what each driver earns in a month and whether the CFO has approved it.', '**أجر السائقين** يعرض ما يكسبه كل سائق في الشهر، وهل وافق عليه المدير المالي.'],
    ['**Data quality** and **Collection** show gaps in the figures; **Bring in a file** adds old days.', '**جودة البيانات** و**التجميع** يعرضان النواقص في الأرقام؛ و**استيراد ملف** يضيف أيامًا قديمة.'],
  ],
  tips: [
    ['Only the CFO sets rates and approves driver pay.', 'المدير المالي وحده يحدد الأجور ويعتمد أجر السائقين.'],
  ],
});
