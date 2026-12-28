// Guides: till sales and closings from LazyWait, and cash collection.
H("_intro", "CASH_COLLECTOR", {
  title: ["Cash collector — how your work goes", "محصّل النقدية — كيف يسير عملك"],
  what: ["You take each branch's till cash, count it against what the cashiers reported, and put it in the bank every few days.", "تستلم نقدية صناديق كل فرع، وتعدّها مقابل ما أبلغ عنه الكاشيرية، ثم تودعها في البنك كل بضعة أيام."],
  steps: [
    ["The first time you sign in, choose your own password.", "عند دخولك أول مرة، اختر كلمة المرور الخاصة بك."],
    ["Open **Cash Collection**. Under **Cash still at the branches** each branch shows its till closings and the cash the cashiers reported.", "افتح **تحصيل النقدية**. تحت **نقدية ما زالت في الفروع** يعرض كل فرع إغلاقات صناديقه والنقدية التي أبلغ عنها الكاشيرية."],
    ["Count the cash, tick the closings it covers, enter what you counted and press **Record cash received**.", "عدّ النقدية، وحدّد الإغلاقات التي تغطيها، وأدخل ما عددته، ثم اضغط **تسجيل النقدية المستلمة**."],
    ["When you deposit, tick the cash under **Cash you hold**, enter the bank account, the slip number and the amount, and press **Record bank deposit**.", "عند الإيداع، حدّد النقدية تحت **النقدية التي لديك**، وأدخل الحساب البنكي ورقم الإيصال والمبلغ، ثم اضغط **تسجيل إيداع بنكي**."]
  ],
  tips: [],
});
H("home", "CASH_COLLECTOR", {
  title: ["Cash Collection", "تحصيل النقدية"],
  what: ["Each branch's till cash: what the cashiers reported, what you counted, and the bank deposits.", "نقدية صناديق كل فرع: ما أبلغ عنه الكاشيرية، وما عددته أنت، والإيداعات البنكية."],
  steps: [
    ["Under the branch, untick any closing whose cash you did not get.", "تحت الفرع، ألغِ تحديد أي إغلاق لم تستلم نقديته."],
    ["Enter **Cash you counted (SAR)** and the **Day received**. If your count differs from what the cashiers reported, write a **Note** saying what happened.", "أدخل **النقدية التي عددتها (ريال)** و**يوم الاستلام**. إذا اختلف عدّك عمّا أبلغ عنه الكاشيرية، اكتب **ملاحظة** توضح ما حدث."],
    ["Press **Record cash received**. The cash moves to **Cash you hold**.", "اضغط **تسجيل النقدية المستلمة**، فتنتقل النقدية إلى **النقدية التي لديك**."],
    ["For a deposit, tick the cash going to the bank, then enter the **Bank account**, **Deposit day**, **Deposit slip number** and **Amount on the slip (SAR)** and press **Record bank deposit**. The amount must equal the cash ticked.", "للإيداع، حدّد النقدية الذاهبة إلى البنك، ثم أدخل **الحساب البنكي** و**يوم الإيداع** و**رقم إيصال الإيداع** و**المبلغ في الإيصال (ريال)** واضغط **تسجيل إيداع بنكي**. يجب أن يساوي المبلغ النقدية المحددة."]
  ],
  tips: [
    ["Recorded something by mistake? **Take back** a deposit first, then the cash received.", "سجّلت شيئًا بالخطأ؟ استخدم **استرجاع** للإيداع أولًا، ثم للنقدية المستلمة."],
    ["You only see cash collection. Accounts and the CFO see what you record.", "ترى تحصيل النقدية فقط. ويرى المحاسبون والمدير المالي ما تسجله."]
  ],
});
H("cash", "ACCOUNTANT CFO ADMIN", {
  title: ["Cash Collection", "تحصيل النقدية"],
  what: ["The branches' till cash on its way to the bank: still at the branches, held by the cash collector, and deposited.", "نقدية صناديق الفروع في طريقها إلى البنك: ما زالت في الفروع، أو لدى محصّل النقدية، أو أُودعت."],
  steps: [
    ["**Cash still at the branches** lists till closings whose cash has not been collected, oldest first.", "تعرض **نقدية ما زالت في الفروع** إغلاقات أجهزة البيع التي لم تُحصَّل نقديتها، الأقدم أولًا."],
    ["**Cash received** shows each count against what the cashiers reported; a shortage is marked in red with the collector's note.", "تعرض **النقدية المستلمة** كل عدّ مقابل ما أبلغ عنه الكاشيرية، ويظهر النقص بالأحمر مع ملاحظة المحصّل."],
    ["When a deposit shows on the bank statement, book it from **Bank Lines to Book** to the account **Cash deposited, not yet on the bank statement**.", "عندما يظهر الإيداع في كشف البنك، قيّده من **حركات البنك للقيد** على حساب **نقدية مودعة لم تظهر في كشف البنك بعد**."]
  ],
  tips: [
    ["The books follow once the CFO switches on booking of till sales.", "تُقيَّد في الدفاتر بعد أن يفعّل المدير المالي قيد مبيعات أجهزة البيع."]
  ],
});
H("lazywait", "ACCOUNTANT", {
  title: ["Till closings", "إغلاقات أجهزة البيع"],
  what: ["Each shift closed at a branch till, and each cashier's record. Review every closing: fine, or send it to HR.", "كل وردية أُغلقت على صندوق فرع، وسجل كل كاشير. راجع كل إغلاق: سليم، أو أرسله إلى الموارد البشرية."],
  steps: [
    ["In **Till closings**, set **Review** to **Not reviewed yet**.", "في **إغلاقات أجهزة البيع**، اجعل **مراجعة** على **لم يُراجَع بعد**."],
    ["Press **Fine** for a closing that is in order, or **Send to HR** and say why for one that is not.", "اضغط **سليم** للإغلاق السليم، أو **إرسال إلى الموارد البشرية** واذكر السبب لغير السليم."],
    ["The **Cashiers** tab shows how often each cashier was short or over; **Watch** marks the ones to look at.", "يعرض تبويب **الكاشيرية** عدد مرات النقص أو الزيادة لكل كاشير، وتشير **متابعة** إلى من يحتاج انتباهًا."],
    ["**Card machines** compares the bank's settlement report and Hala's statement with the card sales the cashiers entered. Press **Bring in a file**, then look at the days with a difference. When a machine moves, change it under **Machines and branches**.", "يقارن تبويب **أجهزة الشبكة** تقرير التسوية من البنك وكشف هلا مع مبيعات البطاقات التي أدخلها الكاشيرية. اضغط **استيراد ملف**، ثم راجع الأيام التي فيها فرق. وعند نقل جهاز، غيّره من **الأجهزة والفروع**."],
    ["**App payments**: bring in Moyasar's two files for each transfer (the list of payments and the invoice) under **Bring in Moyasar’s files**. It shows the fees, what each branch gets, and what to check.", "**مدفوعات التطبيق**: استورد ملفي ميسر لكل حوالة (قائمة المدفوعات والفاتورة) من **استيراد ملفات ميسر**. يعرض الرسوم ونصيب كل فرع وما يحتاج مراجعة."]
  ],
  tips: [],
});
H("lazywait", "CFO ADMIN", {
  title: ["Till Sales (LazyWait)", "مبيعات نقاط البيع (LazyWait)"],
  what: ["The branches' sales from LazyWait: by branch, how they were paid, where the orders came from, delivery, and each till closing.", "مبيعات الفروع من LazyWait: حسب الفرع، وطريقة الدفع، ومصدر الطلبات، والتوصيل، وكل إغلاق صندوق."],
  steps: [
    ["**Branch report**: choose **From**, **To** and a branch, then **Show**. Tiles show gross sales, cash, Geidea, Locate and delivery.", "**تقرير الفروع**: اختر **من** و**إلى** والفرع، ثم **عرض**. تعرض البطاقات إجمالي المبيعات والنقد وجيديا ولوكيت والتوصيل."],
    ["**Till closings** and **Cashiers** show each cashier's counts and shortages; accounts review them.", "تعرض **إغلاقات أجهزة البيع** و**الكاشيرية** عدّ كل كاشير والنقص لديه، ويراجعها المحاسبون."],
    ["**Setup**: match LazyWait branches to ours, choose where each payment type is booked, and group LazyWait's names for the report.", "**الإعداد**: طابق فروع LazyWait مع فروعنا، واختر حساب كل طريقة دفع، وجمّع أسماء LazyWait للتقرير."],
    ["**Card machines** compares the bank's settlement report and Hala's statement with the card sales the cashiers entered. Press **Bring in a file**, then look at the days with a difference. When a machine moves, change it under **Machines and branches**.", "يقارن تبويب **أجهزة الشبكة** تقرير التسوية من البنك وكشف هلا مع مبيعات البطاقات التي أدخلها الكاشيرية. اضغط **استيراد ملف**، ثم راجع الأيام التي فيها فرق. وعند نقل جهاز، غيّره من **الأجهزة والفروع**."],
    ["**App payments**: bring in Moyasar's two files for each transfer (the list of payments and the invoice) under **Bring in Moyasar’s files**. It shows the fees, what each branch gets, and what to check. **Against the app’s orders** finds orders marked as paid that Moyasar has not paid out, and payments without an order.", "**مدفوعات التطبيق**: استورد ملفي ميسر لكل حوالة (قائمة المدفوعات والفاتورة) من **استيراد ملفات ميسر**. يعرض الرسوم ونصيب كل فرع وما يحتاج مراجعة. ويكشف **مقابل طلبات التطبيق** الطلبات المسجلة مدفوعة ولم يحوّلها ميسر، والمدفوعات التي لا طلب لها."]
  ],
  tips: [
    ["Each morning a file with the day before is made from LazyWait; bring it in under **Bring in a file**.", "كل صباح يُجهَّز ملف بمبيعات اليوم السابق من LazyWait، فاستورده من **استيراد ملف**."]
  ],
});
H("money-received", "ACCOUNTANT CFO ADMIN", {
  title: ["Money Received", "الأموال المستلمة"],
  what: ["For one month and each way customers pay: what was sold, the fees, what should arrive and what reached the bank.", "لشهر واحد ولكل طريقة دفع: ما بيع، والرسوم، وما يجب أن يصل، وما وصل إلى البنك."],
  steps: [
    ["Bring in the files first: the card machine reports and Moyasar's files in Till Sales, Locate's invoices, and the bank statement.", "استورد الملفات أولًا: تقارير أجهزة الشبكة وملفات ميسر من مبيعات الصناديق، وفواتير لوكيت، وكشف البنك."],
    ["Choose the **Month** and press **Show**. **Still to arrive** is what has not been seen at the bank; the lines under each name say where it is.", "اختر **الشهر** واضغط **عرض**. **لم يصل بعد** هو ما لم يظهر في البنك، والأسطر تحت كل اسم توضح أين هو."],
    ["ANB's own card machine lines (money in, its fee and the VAT on it) are placed by themselves. Under **Bank lines and whose money they are**, press **Say whose it is** for the rest. Give words that are always in that provider's lines, and the next ones are placed by themselves.", "في **حركات البنك ولمن هي** اضغط **حدّد لمن هو** للباقي؛ أما حركات أجهزة الشبكة التي يكتبها البنك العربي الوطني (الوارد ورسومه وضريبتها) فتُحدد تلقائيًا. اكتب كلمات تظهر دائمًا في حركات ذلك المزوّد، وستُحدد الحركات التالية تلقائيًا."],
    ["The CFO or the administrator sets the bank's fee on ANB card machines with **Set the fee**.", "يحدد المدير المالي أو مدير النظام رسوم البنك على أجهزة شبكة البنك العربي الوطني من **تحديد الرسوم**."]
  ],
  tips: [
    ["Hala keeps the money until someone transfers it: **Still in our Hala account on** shows what is waiting there.", "تحتفظ هلا بالمبالغ إلى أن يحوّلها أحد: يعرض **ما زال في حسابنا لدى هلا بتاريخ** ما ينتظر هناك."],
    ["Nothing here goes into the books.", "لا يُرحَّل شيء من هنا إلى الدفاتر."]
  ],
});
H("locate", "ACCOUNTANT CFO ADMIN", {
  title: ["Locate Invoices", "فواتير لوكيت"],
  what: ["What the Locate app charges each branch every month, as a share of sales, and where it charged more than it should.", "ما يحسبه تطبيق لوكيت على كل فرع كل شهر كنسبة من المبيعات، وأين حسب أكثر مما يجب."],
  steps: [
    ["Press **Add invoices** and choose the PDFs from Locate, all branches at once. Check the branch of each, then **Save invoices**.", "اضغط **إضافة فواتير** واختر ملفات PDF من لوكيت لكل الفروع معًا. تأكد من فرع كل فاتورة ثم اضغط **حفظ الفواتير**."],
    ["Read the **Share of sales** column: everything Locate charged, against the orders before VAT.", "اقرأ عمود **النسبة من المبيعات**: كل ما حسبه لوكيت مقارنة بالطلبات قبل الضريبة."],
    ["Open an invoice to see what is **Overcharged** and what **To ask Locate**. After asking, press **Follow up**.", "افتح الفاتورة لترى ما هو **محسوب بالزيادة** و**أسئلة للوكيت**. بعد السؤال اضغط **متابعة**."],
    ["The CFO or the administrator saves the agreed percentages under **The deal with Locate**.", "يحفظ المدير المالي أو مدير النظام النسب المتفق عليها تحت **الاتفاق مع لوكيت**."]
  ],
  tips: [
    ["Without a saved deal, a rate is compared with the invoice before and with the other branches.", "بدون اتفاق محفوظ تُقارن النسبة بالفاتورة السابقة وبالفروع الأخرى."],
    ["Nothing here goes into the books.", "لا يُرحَّل شيء من هنا إلى الدفاتر."]
  ],
});
H("till-watch", "CFO ADMIN", {
  title: ["Tills & Licences", "أجهزة البيع والتراخيص"],
  what: ["A daily look at the tills, the e-invoices they send to ZATCA, and the licences. It lists what needs attention and tells you once about each new thing.", "نظرة يومية على أجهزة البيع والفواتير الإلكترونية التي ترسلها إلى هيئة الزكاة والتراخيص. تعرض ما يحتاج انتباهًا وتُشعرك مرة واحدة بكل أمر جديد."],
  steps: [
    ["**To look at** lists what is wrong now: a till that sold lately and has stopped reaching the ERP, a branch where every till has, e-invoices ZATCA did not accept or that waited more than 24 hours, sales with no e-invoice, a certificate or licence about to end. A line goes away by itself when it is fixed.", "يعرض تبويب **للمراجعة** ما به خلل الآن: جهاز بيع كان يبيع ثم توقف عن الاتصال بالنظام، فرع توقفت كل أجهزته، فواتير إلكترونية لم تقبلها هيئة الزكاة أو تنتظر منذ أكثر من 24 ساعة، مبيعات بلا فاتورة إلكترونية، شهادة أو ترخيص يوشك أن ينتهي. يختفي السطر تلقائيًا بعد معالجته."],
    ["**Tills** shows every till by branch with the last time it reached the ERP, its last sale and whether it is linked to ZATCA.", "يعرض تبويب **أجهزة البيع** كل جهاز حسب الفرع مع آخر اتصال له بالنظام وآخر عملية بيع وهل هو مربوط بهيئة الزكاة."],
    ["**E-invoices** shows, branch by branch, how many invoices the tills sent to ZATCA in the last seven days, and lists the ones that need somebody with ZATCA’s answer.", "يعرض تبويب **الفواتير الإلكترونية** لكل فرع عدد الفواتير التي أرسلتها أجهزة البيع إلى هيئة الزكاة في آخر سبعة أيام، ويسرد الفواتير التي تحتاج متابعة مع ردّ هيئة الزكاة."],
    ["**Licences**: the administrator presses **Add a licence** and types the name of the licence or subscription and the day it expires. The ERP warns 30 days before and again 7 days before.", "**التراخيص**: يضغط مدير النظام **إضافة ترخيص** ويكتب اسم الترخيص أو الاشتراك وتاريخ انتهائه. وينبّه النظام قبل 30 يومًا ثم قبل 7 أيام.", "#tw-add"]
  ],
  tips: [
    ["An e-invoice that was not sent: open **Branch POS**, then the **ZATCA** tab, and press **Send again** on it.", "فاتورة إلكترونية لم تُرسل: افتح **نقاط البيع في الفروع** ثم تبويب **هيئة الزكاة** واضغط **إرسال مرة أخرى** عليها."],
    ["An e-invoice ZATCA refused cannot be repaired. Correct what ZATCA says there, for example the company’s tax details, then press **Issue again**: the till makes a new invoice for the same sale.", "الفاتورة الإلكترونية التي رفضتها هيئة الزكاة لا يمكن إصلاحها. صحّح هناك ما ذكرته الهيئة، مثل البيانات الضريبية للشركة، ثم اضغط **إصدار من جديد**: يُصدر جهاز البيع فاتورة جديدة لعملية البيع نفسها."],
    ["A sale to a company that ZATCA did not accept: open **Branch POS**, then the **ZATCA** tab, find it under **Tax invoices to companies from the tills** and press **Correct the details**, or **Send again** for a credit note. It goes to ZATCA again, and the cashier can then print it at the till.", "بيع لشركة لم تقبل هيئة الزكاة فاتورته: افتح **نقاط البيع في الفروع** ثم تبويب **هيئة الزكاة** وابحث عنه في **الفواتير الضريبية للشركات من أجهزة البيع** واضغط **تصحيح البيانات**، أو **إرسال مرة أخرى** للإشعار الدائن. تُرسل من جديد ثم يمكن طباعتها من جهاز البيع."],
    ["When a till’s ZATCA certificate is about to end, link the till again on the iPad with a new code from the Fatoora portal.", "عندما توشك شهادة هيئة الزكاة لجهاز البيع أن تنتهي، اربط الجهاز من جديد على الآيباد برمز جديد من بوابة فاتورة."],
    ["Tills are added, linked to an iPad and switched off in **Branch POS**. A training till is never listed as something to look at.", "تُضاف أجهزة البيع وتُربط بجهاز iPad وتُوقف من **نقاط البيع في الفروع**. وجهاز التدريب لا يُدرج أبدًا ضمن ما يحتاج مراجعة."]
  ],
});
H("report-mail", "CFO ADMIN", {
  title: ["Scheduled Reports", "التقارير المجدولة"],
  what: ["The ERP emails a report by itself, as an Excel file, every day, week or month to the people you choose. Each person gets their own email.", "يرسل النظام التقرير تلقائيًا بالبريد كملف Excel كل يوم أو أسبوع أو شهر إلى من تختارهم. ويصل إلى كل شخص بريد خاص به."],
  steps: [
    ["Once only: the administrator opens the **Email addresses** tab and chooses the shared mailbox the reports are sent from.", "مرة واحدة فقط: يفتح مدير النظام تبويب **عناوين البريد** ويختار صندوق البريد المشترك الذي تُرسل منه التقارير.", "#rm-box"],
    ["In the same tab, check that each person has an email address. The ERP uses the person’s own mailbox in **Email**; the administrator can type another address.", "في التبويب نفسه تأكد أن لكل شخص عنوان بريد. يستخدم النظام صندوق الشخص الخاص في **البريد الإلكتروني**، ويمكن لمدير النظام كتابة عنوان آخر."],
    ["In **Email schedules** press **Add a schedule**. Choose the report, the days in it, how often and at what hour it is sent, its language, and who gets it.", "في تبويب **مواعيد الإرسال** اضغط **إضافة موعد إرسال**. اختر التقرير وأيامه وكم مرة وفي أي ساعة يُرسل ولغته ومن يصل إليه.", "#rm-add"],
    ["Press **Send it to me now** on a schedule to see the email yourself before the others get it.", "اضغط **أرسله إليّ الآن** على أي موعد لترى الرسالة بنفسك قبل أن تصل إلى الآخرين."],
    ["**Sent** shows the scheduled emails, whether each went out, and if not, why.", "يعرض تبويب **تم الإرسال** الرسائل المجدولة وهل أُرسلت كل منها، وإن لم تُرسل فلماذا."]
  ],
  tips: [
    ["Only people who may open a report in the ERP can get it by email. The ERP checks this again just before every email.", "لا يصل التقرير بالبريد إلا إلى من يُسمح له بفتحه في النظام. ويتأكد النظام من ذلك من جديد قبل كل إرسال."],
    ["**Pause** stops a schedule until you start it again. What was due in between is not sent later.", "زر **إيقاف مؤقت** يوقف الموعد حتى تستأنفه. وما يفوت خلال الإيقاف لا يُرسل لاحقًا."],
    ["On the website, the reports that can be emailed have a **Schedule by email** button on their own page.", "في الموقع، التقارير التي يمكن إرسالها بالبريد فيها زر **جدولة بالبريد** في صفحتها."]
  ],
});
