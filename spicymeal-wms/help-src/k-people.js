// Help content — HR, clock-in and self-service (public/hr.js; server src/hr.js, hrtime.js, hrpay.js).

H('_intro', 'HR_MANAGER', {
  title: ['HR manager — how your work goes', 'مدير الموارد البشرية — كيف يسير عملك'],
  what: ['You keep the employee files, decide requests, look after attendance and leave, and make the monthly payroll.', 'تحفظ ملفات الموظفين، وتقرر الطلبات، وتتابع الحضور والإجازات، وتعد مسير الرواتب الشهري.'],
  steps: [
    ['Each morning open **HR Overview**: who is in, who is late, and the requests waiting for you.', 'كل صباح افتح **نظرة عامة على الموارد البشرية**: من حضر ومن تأخر والطلبات التي تنتظرك.'],
    ['Decide the **Requests**, and approve new phones in **Clock-in Phones**. A new phone cannot clock in before that.', 'اتخذ قرار **الطلبات**، ووافق على الهواتف الجديدة في **جوالات تسجيل الحضور**. الهاتف الجديد لا يسجل الحضور قبل ذلك.'],
    ['When the month ends, open **Payroll** and follow the steps. One button closes the attendance and works out everyone\'s pay.', 'عند نهاية الشهر افتح **الرواتب** واتبع الخطوات. زر واحد يقفل الحضور ويحسب رواتب الجميع.'],
    ['You send the payroll to the CFO, who approves it. After that nothing in it can change.', 'ترسل المسير إلى المدير المالي فيعتمده. بعد ذلك لا يتغير فيه شيء.'],
  ],
  tips: [
    ['Every time someone opens a person\'s pay it is written down.', 'كل مرة يفتح فيها أحد راتب موظف تُسجَّل.'],
    ['A request of your own is decided by the CFO when there is no other HR manager.', 'طلبك أنت يقرره المدير المالي إذا لم يوجد مدير موارد بشرية آخر.'],
  ],
});

H('home', 'HR_MANAGER', {
  title: ['HR Overview', 'نظرة عامة على الموارد البشرية'],
  what: ['Today in numbers: who is in, late, absent or on leave, and what is waiting for you.', 'اليوم بالأرقام: من حضر أو تأخر أو غاب أو في إجازة، وما ينتظرك.'],
  steps: [
    ['Press a number to open the list behind it.', 'اضغط على أي رقم لفتح قائمته.'],
    ['Before the first use, check the leave figures, pin each workplace on the map and give each person a login from their file.', 'قبل أول استخدام راجع أرقام الإجازات، وحدّد كل مكان عمل على الخريطة، وأعطِ كل موظف حساب دخول من ملفه.'],
  ],
  tips: [],
});

H('hr/requests', '*', {
  title: ['Requests', 'الطلبات'],
  what: ['Leave, attendance fixes, overtime, advances and letters. The direct manager decides first, then HR. Big advances also need the CFO.', 'الإجازات وتصحيحات الحضور والعمل الإضافي والسلف والخطابات. يقرر المدير المباشر أولًا ثم الموارد البشرية، والسلف الكبيرة تحتاج المدير المالي أيضًا.'],
  steps: [
    ['**Waiting for me** shows only what you can decide now. Open a request to see the balance and who else is away.', '**بانتظاري** تعرض فقط ما يمكنك قراره الآن. افتح الطلب لترى الرصيد ومن الغائب أيضًا.'],
    ['Press **Approve** or **Refuse**. A refusal needs a reason; the person sees it.', 'اضغط **موافقة** أو **رفض**. الرفض يحتاج سببًا يراه الموظف.'],
    ['For overtime you can approve fewer minutes than asked, with the reason.', 'في العمل الإضافي يمكنك اعتماد دقائق أقل من المطلوب مع ذكر السبب.'],
  ],
  tips: [['Nobody can approve their own request.', 'لا أحد يعتمد طلبه بنفسه.'], ['When the manager has left or has no login, HR can decide straight away.', 'إذا غادر المدير أو ليس له حساب دخول، تقرر الموارد البشرية مباشرة.']],
});

H('hr/board', '*', {
  title: ['Attendance today', 'الحضور اليوم'],
  what: ['Everyone on the schedule for one day, with when they came and left.', 'كل من في الجدول ليوم واحد، مع وقت حضوره وانصرافه.'],
  steps: [
    ['Choose the date and press **Show**. **Not in yet** means the shift has started and there is no punch.', 'اختر التاريخ واضغط **عرض**. **لم يحضر بعد** تعني أن الفترة بدأت ولا توجد بصمة.'],
    ['Open a person to see the whole month. Press **Fix a day** when a punch is missing or wrong.', 'افتح الموظف لترى الشهر كله. اضغط **تصحيح يوم** عند نقص بصمة أو خطئها.'],
  ],
  tips: [['Someone with two shifts in a day is shown once, for both shifts together.', 'من له فترتان في اليوم يظهر مرة واحدة للفترتين معًا.']],
});

H('hr/people/:id', 'HR_MANAGER', {
  title: ['Employee file', 'ملف الموظف'],
  what: ['The person\'s details, pay, login, documents and leaving.', 'بيانات الموظف وراتبه وحساب دخوله ومستنداته ومغادرته.'],
  steps: [
    ['**Edit the file** changes details, contract, direct manager, usual hours and IBAN.', '**تعديل الملف** يغيّر البيانات والعقد والمدير المباشر والدوام المعتاد والآيبان.'],
    ['**Change pay** adds a new pay from a date. If it starts in the middle of a month, each part of the month is paid at its own rate.', '**تغيير الراتب** يضيف راتبًا جديدًا من تاريخ. إذا بدأ في منتصف الشهر يُحسب كل جزء من الشهر براتبه.'],
    ['**Make an employee login** gives a username and a temporary password. A manager who already signs in uses **Link an existing login**.', '**إنشاء حساب دخول للموظف** يعطي اسم مستخدم وكلمة مرور مؤقتة. المدير الذي لديه حساب يُستخدم له **ربط حساب موجود**.'],
    ['When the person leaves, press **Final settlement**. The CFO approves it.', 'عند المغادرة اضغط **المخالصة النهائية**. يعتمدها المدير المالي.'],
  ],
  tips: [['Each person has one login.', 'لكل موظف حساب دخول واحد.']],
});

H('hr/reviews', '*', {
  title: ['Reviews & Warnings', 'التقييمات والإنذارات'],
  what: ['Performance reviews and written warnings. HR sees everyone; a manager sees only the people who report to them. Nobody else can open them.', 'تقييمات الأداء والإنذارات الكتابية. الموارد البشرية ترى الجميع، والمدير يرى من يتبعون له فقط. لا يفتحها أحد غيرهم.'],
  steps: [
    ['The list shows each person\'s last review, its score and the written warnings of the last 12 months. Press a line to open the person.', 'تعرض القائمة آخر تقييم لكل شخص ودرجته وإنذارات آخر 12 شهرًا. اضغط على السطر لفتح صفحة الشخص.'],
    ['The tiles count the people who were never reviewed and those with a written warning.', 'تعدّ البطاقات من لم يُقيَّموا قط ومن لديهم إنذار.'],
  ],
  tips: [['You do not see your own reviews here. Warning letters addressed to you are in **My Requests**.', 'لا ترى تقييماتك هنا. خطابات الإنذار الموجهة إليك تجدها في **طلباتي**.']],
});

H('hr/reviews/:id', '*', {
  title: ['Reviews and warnings of one person', 'تقييمات وإنذارات موظف'],
  what: ['One person\'s reviews and written warnings, and the buttons to add a new one.', 'تقييمات الموظف وإنذاراته الكتابية، وأزرار إضافة جديد.'],
  steps: [
    ['**New review**: choose the period (it must have ended), score the six lines from 1 to 5 and write the strengths, what to improve and the goals. The score is the average.', '**تقييم جديد**: اختر الفترة (يجب أن تكون قد انتهت)، وقيّم البنود الستة من 1 إلى 5 واكتب نقاط القوة وما يحتاج إلى تحسين والأهداف. الدرجة هي المتوسط.'],
    ['**Open** shows the review with the late, absent and leave days of the period taken from the clock.', '**فتح** يعرض التقييم مع أيام التأخر والغياب والإجازة في الفترة مأخوذة من سجل الحضور.'],
    ['**Issue a written warning**: choose first, second or final (the page suggests the next one), the reason, the date of the incident and the language, and write what happened. The person is told at once.', '**إصدار إنذار كتابي**: اختر أول أو ثانٍ أو نهائي (تقترح الصفحة التالي)، والسبب وتاريخ الواقعة واللغة، واكتب ما الذي حدث. يُبلَّغ الموظف فورًا.'],
    ['Press a written warning to open its letter. The status shows whether the person opened it and confirmed reading it.', 'اضغط على الإنذار لفتح خطابه. تبيّن الحالة هل فتحه الموظف وأكّد قراءته.'],
  ],
  tips: [
    ['The person never sees their reviews. They see only the warning letters addressed to them.', 'لا يرى الموظف تقييماته أبدًا. يرى فقط خطابات الإنذار الموجهة إليه.'],
    ['A review is changed only by the person who wrote it or by HR. A written warning is never deleted: only HR can withdraw it, with a reason, and it stays on file.', 'لا يغيّر التقييم إلا كاتبه أو الموارد البشرية. الإنذار لا يُحذف أبدًا: تسحبه الموارد البشرية فقط مع ذكر السبب ويبقى في الملف.'],
    ['Every opening of these records is written down. HR sees who opened them at the bottom of the page.', 'كل فتح لهذه السجلات يُسجَّل. ترى الموارد البشرية من فتحها في أسفل الصفحة.'],
  ],
});

H('me/warnings/:id', '*', {
  title: ['Written warning', 'الإنذار الكتابي'],
  what: ['A written warning addressed to you, as it was issued.', 'إنذار كتابي موجّه إليك كما صدر.'],
  steps: [
    ['Read the letter and press **I have read this letter**. This records that you received it, not that you agree with it.', 'اقرأ الخطاب واضغط **قرأت هذا الخطاب**. هذا يسجّل أنك استلمته، لا أنك موافق عليه.'],
    ['**Print / PDF** prints the letter or saves it as a PDF.', '**طباعة / PDF** يطبع الخطاب أو يحفظه بصيغة PDF.'],
  ],
  tips: [['Your written warnings are listed in **My Requests**.', 'تجد إنذاراتك الكتابية في **طلباتي**.']],
});

H('hr/warnings/:id', '*', {
  title: ['Written warning', 'الإنذار الكتابي'],
  what: ['The warning letter, as it was issued.', 'خطاب الإنذار كما صدر.'],
  steps: [
    ['If the letter is addressed to you, read it and press **I have read this letter**. This records that you received it, not that you agree with it.', 'إذا كان الخطاب موجهًا إليك فاقرأه واضغط **قرأت هذا الخطاب**. هذا يسجّل أنك استلمته، لا أنك موافق عليه.'],
    ['**Print / PDF** prints the letter or saves it as a PDF.', '**طباعة / PDF** يطبع الخطاب أو يحفظه بصيغة PDF.'],
    ['HR can press **Withdraw** and write the reason. The letter stays on file marked as withdrawn and no longer counts toward the next warning.', 'يمكن للموارد البشرية الضغط على **سحب** وكتابة السبب. يبقى الخطاب في الملف بعلامة «مسحوب» ولا يُحسب في الإنذار التالي.'],
  ],
});

H('hr/attendance', 'HR_MANAGER ACCOUNTANT CFO ADMIN', {
  title: ['Attendance Months', 'أشهر الحضور'],
  what: ['Each person\'s month in one line, and closing the month before payroll.', 'شهر كل موظف في سطر واحد، وإقفال الشهر قبل الرواتب.'],
  steps: [
    ['Decide the requests that are still waiting for the month.', 'اتخذ قرار الطلبات التي ما زالت بانتظار القرار لهذا الشهر.'],
    ['Press **Close month**. Attendance, fixes and leave for that month then stay as they are.', 'اضغط **إقفال الشهر**. يبقى بعدها حضور ذلك الشهر وتصحيحاته وإجازاته كما هي.'],
    ['A mistake? **Reopen month** works until the payroll is with the CFO.', 'هل يوجد خطأ؟ **إعادة فتح الشهر** متاحة قبل أن يصل المسير إلى المدير المالي.'],
  ],
  tips: [],
});

H('hr/payroll', 'HR_MANAGER', {
  title: ['Payroll', 'الرواتب'],
  what: ['One payroll a month, made by one person. The page always shows the next step.', 'مسير واحد كل شهر يعده شخص واحد. تعرض الصفحة دائمًا الخطوة التالية.'],
  steps: [
    ['Decide the requests still waiting, and put right what the page lists: no pay, no IBAN, a mistyped IBAN, never clocked in.', 'اتخذ قرار الطلبات المنتظرة، وصحّح ما تعرضه الصفحة: بلا راتب، بلا آيبان، آيبان خاطئ، بلا حضور.'],
    ['Press **Close attendance and make the payroll**. Everyone with pay in their file is included.', 'اضغط **إقفال الحضور وإعداد المسير**. يُضاف كل من له راتب في ملفه.'],
    ['Add bonuses and deductions one by one, or paste them all with **Add many from Excel**: staff number, amount, reason.', 'أضف المكافآت والخصومات واحدة واحدة، أو الصقها كلها من **إضافة عدة بنود من Excel**: الرقم الوظيفي، المبلغ، السبب.'],
    ['Read **To look at** and **What changed since** last month, then press **Send to the CFO**. You can take it back until it is approved.', 'اقرأ **للمراجعة** و**ما الذي تغيّر منذ** الشهر الماضي، ثم اضغط **إرسال إلى المدير المالي**. يمكنك استعادته قبل الاعتماد.'],
    ['You get a message when the CFO approves. Press **Download the bank file**, upload it to the bank and Mudad, and press **Mark paid** when the bank has paid.', 'تصلك رسالة عند اعتماد المدير المالي. اضغط **تنزيل ملف البنك**، وارفعه إلى البنك ومُدد، ثم اضغط **تسجيل الصرف** بعد صرف البنك.'],
  ],
  tips: [['If something changes after the payroll is made, the page says so. Press **Work out again**.', 'إذا تغيّر شيء بعد إعداد المسير تنبهك الصفحة. اضغط **إعادة الحساب**.'],
    ['After approval nothing changes; a correction goes into the next month as an addition or a deduction.', 'بعد الاعتماد لا يتغير شيء؛ التصحيح يكون في الشهر التالي كإضافة أو خصم.']],
});

H('hr/payroll', 'ACCOUNTANT CFO', {
  title: ['Payroll', 'الرواتب'],
  what: ['One payroll a month: HR makes it and sends it, the CFO approves it. Accounts can look and send it back.', 'مسير واحد كل شهر: تعده الموارد البشرية وترسله، ويعتمده المدير المالي. وتستطيع الحسابات الاطلاع عليه وإعادته.'],
  steps: [
    ['Open the payroll that is **With the CFO**. Read **To look at** first, above all a changed bank account.', 'افتح المسير الذي حالته **لدى المدير المالي**. اقرأ **للمراجعة** أولًا، وخاصة تغيّر الحساب البنكي.'],
    ['**What changed since** last month lists who is new, who is gone, and whose pay moved, with the reason.', '**ما الذي تغيّر منذ** الشهر الماضي يعرض من انضم ومن خرج ومن تغيّر راتبه مع السبب.'],
    ['Something wrong? Press **Send back** and say what needs changing.', 'هل يوجد خطأ؟ اضغط **إعادة** واذكر ما يحتاج تعديلًا.'],
    ['The CFO presses **Approve**. HR then downloads the bank file, and marks it paid when the bank has paid.', 'يضغط المدير المالي **اعتماد**. بعدها تنزّل الموارد البشرية ملف البنك وتسجّل الصرف بعد صرف البنك.'],
  ],
  tips: [['The system does not let a payroll be approved when something in it changed after it was worked out.', 'لا يسمح النظام باعتماد مسير تغيّر فيه شيء بعد حسابه.']],
});

H('_intro', 'EMPLOYEE', {
  title: ['Your login — how it works', 'حسابك — كيف يعمل'],
  what: ['Clock in and out on your own phone, and see your attendance, leave, payslips and requests.', 'سجّل الحضور والانصراف من هاتفك، واطلع على حضورك وإجازاتك وقسائم راتبك وطلباتك.'],
  steps: [
    ['The first time, sign in on the phone you will always use. HR approves that phone once.', 'أول مرة، سجّل الدخول من الهاتف الذي ستستخدمه دائمًا. توافق الموارد البشرية على الهاتف مرة واحدة.'],
    ['At your workplace press **Clock in**, and **Clock out** when you leave.', 'في مكان عملك اضغط **تسجيل الحضور**، ثم **تسجيل الانصراف** عند المغادرة.'],
    ['Look at **My Attendance** now and then, and ask for a fix within a few days if something is wrong.', 'راجع **حضوري** من وقت لآخر، واطلب التصحيح خلال أيام قليلة إن وجدت خطأ.'],
  ],
  tips: [['Never give your password to anyone, not even your manager.', 'لا تعطِ كلمة مرورك لأي أحد، ولا حتى لمديرك.']],
});

const CLOCK = {
  title: ['Clock In & Out', 'الحضور والانصراف'],
  what: ['Record when you start and finish. Your location and a selfie are taken when you press the button, not at any other time.', 'سجّل بداية عملك ونهايته. يُؤخذ موقعك وصورتك عند ضغط الزر فقط، وليس في أي وقت آخر.'],
  steps: [
    ['Be at your workplace, press **Clock in** and take the selfie. Allow location and camera when the phone asks.', 'كن في مكان عملك، واضغط **تسجيل الحضور** والتقط الصورة. اسمح بالموقع والكاميرا عندما يسألك الهاتف.'],
    ['Press **Clock out** when you leave.', 'اضغط **تسجيل الانصراف** عند المغادرة.'],
    ['No internet? The punch is kept on the phone and sent by itself later.', 'لا يوجد إنترنت؟ تُحفظ البصمة على الهاتف وتُرسل تلقائيًا لاحقًا.'],
  ],
  tips: [['Below the button you see your shifts for the next two weeks.', 'تحت الزر ترى فتراتك للأسبوعين القادمين.'], ['Forgot to press? Ask for a fix in **My Attendance**.', 'نسيت الضغط؟ اطلب تصحيحًا من **حضوري**.']],
};
H('home', 'EMPLOYEE', CLOCK);
H('me/clock', '*', CLOCK);

H('me/attendance', '*', {
  title: ['My Attendance', 'حضوري'],
  what: ['Each day of the month: on time, late, absent or a missing punch.', 'كل يوم في الشهر: في الوقت أو متأخر أو غائب أو بصمة ناقصة.'],
  steps: [
    ['Choose the month and press **Show**.', 'اختر الشهر واضغط **عرض**.'],
    ['Press **Ask for a fix** when a day is wrong. Give the right time and the reason.', 'اضغط **طلب تصحيح** عندما يكون يوم ما خاطئًا. اكتب الوقت الصحيح والسبب.'],
  ],
  tips: [['The first punches always stay on record.', 'البصمات الأصلية تبقى دائمًا في السجل.']],
});

H('me/leave', '*', {
  title: ['My Leave', 'إجازاتي'],
  what: ['What leave you have, and your requests.', 'رصيد إجازاتك وطلباتك.'],
  steps: [
    ['Press **Ask for leave**, choose the type, the first day and the last day.', 'اضغط **طلب إجازة**، واختر النوع وأول يوم وآخر يوم.'],
    ['For sick leave, add the medical report.', 'للإجازة المرضية أرفق التقرير الطبي.'],
    ['Your manager decides first, then HR. The bell tells you the answer.', 'يقرر مديرك أولًا ثم الموارد البشرية، ويخبرك الجرس بالقرار.'],
  ],
  tips: [['Approved leave shows in the schedule: you get no shifts on those days.', 'تظهر الإجازة المعتمدة في الجدول: لا تُعطى فترات في تلك الأيام.']],
});

H('me/payslips', '*', {
  title: ['My Payslips', 'قسائم راتبي'],
  what: ['A payslip for each month, after the CFO approves the payroll.', 'قسيمة راتب لكل شهر بعد اعتماد المدير المالي للمسير.'],
  steps: [['Open a month to see your pay, each deduction with its reason, and what was paid.', 'افتح الشهر لترى راتبك وكل خصم مع سببه والمبلغ المصروف.'], ['Something wrong? Ask HR. A correction is made in the next month.', 'هل يوجد خطأ؟ راجع الموارد البشرية. يكون التصحيح في الشهر التالي.']],
  tips: [['Only you, HR, accounts and the CFO can see it.', 'لا يراها إلا أنت والموارد البشرية والحسابات والمدير المالي.']],
});

H('me/requests', '*', {
  title: ['My Requests', 'طلباتي'],
  what: ['Advances, letters and your documents.', 'السلف والخطابات ومستنداتك.'],
  steps: [
    ['**Ask for an advance**: write the amount and over how many months it is repaid from your salary.', '**طلب سلفة**: اكتب المبلغ وعدد الأشهر التي يُسدد خلالها من راتبك.'],
    ['**Ask for a letter**: a salary certificate, an employment letter or an experience letter. HR issues it.', '**طلب خطاب**: شهادة راتب أو خطاب تعريف بالعمل أو شهادة خبرة. تصدره الموارد البشرية.'],
    ['**Upload a renewed document** when you get a new Iqama, passport or health card.', '**رفع مستند مجدَّد** عندما تستلم إقامة أو جوازًا أو شهادة صحية جديدة.'],
  ],
  tips: [],
});
