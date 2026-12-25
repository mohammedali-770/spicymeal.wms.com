// Help content — maintenance module (public/maintenance.js; server src/maintenance.js).

// ───────────── intros ─────────────
H('_intro', 'MAINT_SUPERVISOR', {
  title: ['Maintenance supervisor — how your day works', 'مشرف الصيانة — كيف يسير يومك'],
  what: ['You receive problem reports, assign them, check the work, and keep licenses and costs in order.',
    'تستقبل بلاغات الأعطال وتسندها، وتدقق العمل، وتتابع التراخيص والتكاليف.'],
  steps: [
    ['Each morning open **Overview** and check the tiles: new, urgent, overdue and done jobs.',
      'كل صباح افتح **نظرة عامة** وراجع المربعات: الأعمال الجديدة والعاجلة والمتأخرة والمنجزة.'],
    ['Open each new request and assign a technician or contractor and a due date, or **Reject** it with a reason.',
      'افتح كل طلب جديد وأسنده إلى فني أو مقاول مع تاريخ استحقاق، أو اضغط **رفض** مع ذكر السبب.'],
    ['Follow the work on **Jobs** and add notes where needed.',
      'تابع سير العمل في **أوامر العمل** وأضف ملاحظات عند الحاجة.'],
    ['When a job is done, check it, then **Check & close** or **Send back**.',
      'عندما يُنجز عمل دقّقه، ثم اضغط **التدقيق والإغلاق** أو **إرجاع**.'],
    ['Enter the cost (and the invoice number for contractors) so accounts can pay the bill.',
      'أدخل التكلفة (ورقم الفاتورة للمقاولين) حتى تتمكن الحسابات من دفع الفاتورة.'],
    ['Each week check **Licenses & Documents** and start renewal jobs for anything expiring.',
      'كل أسبوع راجع **التراخيص والوثائق** وابدأ أعمال التجديد لكل ما يقترب انتهاؤه.'],
    ['Keep **Schedules**, **Vehicles & Equipment** and **Technicians** up to date; review **Costs** each month.',
      'حافظ على تحديث **الجداول** و**المركبات والمعدات** و**الفنيون**، وراجع **التكاليف** كل شهر.'],
  ],
});

H('_intro', 'TECHNICIAN', {
  title: ['Technician — how your day works', 'الفني — كيف يسير يومك'],
  what: ['You see the jobs given to you, do the work, and report it as done.',
    'ترى الأعمال المسندة إليك، وتنفذها، ثم تسجلها كمنجزة.'],
  steps: [
    ['The first time you sign in, choose your own password.',
      'عند دخولك أول مرة، اختر كلمة المرور الخاصة بك.'],
    ['Open **My Jobs**: finish what is **In progress** first, then look at **To do**.',
      'افتح **أوامر عملي**: أنهِ ما هو **قيد التنفيذ** أولًا، ثم انظر إلى **للتنفيذ**.'],
    ['Open a job and read the problem, the place and the notes.',
      'افتح العمل واقرأ المشكلة والمكان والملاحظات.'],
    ['Tap **Start work** when you begin.',
      'اضغط **بدء العمل** عندما تبدأ.'],
    ['Add a note if you need parts or something is stopping you.',
      'أضف ملاحظة إذا احتجت قطع غيار أو كان هناك ما يعيقك.'],
    ['Add photos or a video of the finished repair under **Photos and video**, so the supervisor can check it.',
      'أضف صورًا أو فيديو للإصلاح بعد انتهائه في **الصور والفيديو** ليدققه المشرف.'],
    ['When you finish, tap **Mark as done** and write what you did.',
      'عند الانتهاء اضغط **تحديد كمنجز** واكتب ما قمت به.'],
    ['A job the supervisor sends back returns to **In progress**, with the reason in its notes.',
      'العمل الذي يرجعه المشرف يعود إلى **قيد التنفيذ**، ويكون السبب في ملاحظاته.'],
  ],
});

// ───────────── people who report problems ─────────────
H('maintenance', 'BRANCH WAREHOUSE_MANAGER DRIVER', {
  title: ['Maintenance', 'الصيانة'],
  what: ['Report anything that needs repair at your place or on your vehicle, and follow it until it is fixed.',
    'أبلغ عن أي شيء يحتاج إلى إصلاح في موقعك أو في مركبتك، وتابعه حتى يُصلح.'],
  steps: [
    ['Tap **Report a problem** to send a new request to the maintenance supervisor.',
      'اضغط **الإبلاغ عن مشكلة** لإرسال طلب جديد إلى مشرف الصيانة.', 'a[href="#/maintenance/new"]'],
    ['Tap **Open** for jobs not closed yet, or **All** to include closed, rejected and cancelled ones.',
      'اضغط **مفتوح** لرؤية الأعمال التي لم تُغلق بعد، أو **الكل** لرؤية المغلقة والمرفوضة والملغاة أيضًا.', '.seg'],
    ['Follow the **Status** of each job: New, Assigned, In progress, Done — to check, then Closed.',
      'تابع **الحالة** لكل عمل: جديد، ثم مُسند، ثم قيد التنفيذ، ثم منجز — للتدقيق، ثم مغلق.'],
    ['**Due** is the date the supervisor set (**Overdue** in red means it is late); **Who** is the technician or contractor.',
      '**الاستحقاق** هو التاريخ الذي حدده المشرف (و**متأخر** بالأحمر يعني أنه تأخر)، و**من** هو الفني أو المقاول.'],
    ['Tap a row to open the job, read its notes or add one.',
      'اضغط على أي سطر لفتح العمل وقراءة ملاحظاته أو إضافة ملاحظة.'],
    ['Tap **Equipment** to see your vehicles and equipment and whether each one works. Tap one to open its page.',
      'اضغط **معدات** لرؤية مركباتك ومعداتك وهل تعمل كل منها. اضغط أيًّا منها لفتح صفحتها.'],
    ['Tap **Scan label** and point the camera at the QR label on a machine to open it (or type its code).',
      'اضغط **مسح الملصق** ووجّه الكاميرا إلى ملصق QR على الجهاز لفتحه (أو اكتب رمزه).', '#ascan'],
  ],
  tips: [
    ['The bell tells you when your request is done or rejected.', 'يخبرك الجرس عند تنفيذ طلبك أو رفضه.'],
    ['You see the jobs for your branch, warehouse or factory, the ones you reported, and, for drivers, jobs on the vehicle assigned to you.',
      'تظهر لك أعمال فرعك أو مستودعك أو المصنع، والأعمال التي أبلغت عنها، وللسائق أعمال المركبة المسندة إليه.'],
  ],
});

H('maintenance/new', 'BRANCH WAREHOUSE_MANAGER DRIVER', {
  title: ['Report a problem', 'الإبلاغ عن مشكلة'],
  what: ['Send a repair request to the maintenance supervisor.',
    'أرسل طلب إصلاح إلى مشرف الصيانة.'],
  steps: [
    ['Under **What kind of problem?** tap the type, for example lights, plumbing or vehicles.',
      'من **ما نوع المشكلة؟** اختر النوع، مثل الإضاءة أو السباكة أو المركبات.', '.cat-grid'],
    ['Tap **Record a voice note** and say what is wrong, in any language, then tap **Stop** (up to 2 minutes). You can play it back, or delete it and record again.',
      'اضغط **سجّل رسالة صوتية** وقل ما المشكلة بأي لغة، ثم اضغط **إيقاف** (حتى دقيقتين). يمكنك سماعها، أو حذفها والتسجيل مرة أخرى.', '#mvoice'],
    ['Or write a **short description** instead. In **Details (optional)** say where exactly, since when, and what you already tried.',
      'أو اكتب **وصفًا مختصرًا** بدلًا منها. وفي **التفاصيل (اختياري)** اذكر المكان بالضبط ومنذ متى وما الذي جربته.', '[name="title"]'],
    ['Tap **Add photos** or **Add a video** to show the problem. Keep a video under half a minute. You can also add them later on the job.',
      'اضغط **إضافة صور** أو **إضافة فيديو** لإظهار المشكلة. اجعل الفيديو أقل من نصف دقيقة. ويمكنك إضافتها لاحقًا في صفحة العمل.', '#mmedia'],
    ['Choose the **Priority**; use **Urgent — stops work** only when work really cannot go on.',
      'اختر **الأولوية**، واستخدم **عاجل — يوقف العمل** فقط عندما يتوقف العمل فعلًا.', '[name="priority"]'],
    ['If it is about a vehicle or equipment, pick it in the list. Drivers must pick the **Vehicle** (their own is already selected).',
      'إذا كانت المشكلة في مركبة أو معدة فاخترها من القائمة. على السائق اختيار **مركبة** (ومركبته مختارة مسبقًا).', '[name="asset_id"]'],
    ['If it no longer works at all, tick **It has stopped working**: it is marked out of order until it is repaired.',
      'إذا لم تعد تعمل إطلاقًا فحدّد **توقفت عن العمل**: تُسجَّل معطلة حتى تُصلح.', '#downf'],
    ['Tap **Send request**. The job opens so you can follow it.',
      'اضغط **إرسال الطلب**، فيُفتح العمل لتتابعه.', '.actionbar button'],
  ],
  tips: [
    ['The place is filled in for you: your branch, your warehouse or factory, or where the chosen vehicle is kept.',
      'يُحدَّد المكان تلقائيًا: فرعك، أو مستودعك أو المصنع، أو مكان المركبة المختارة.'],
    ['While the request is still New, you can cancel it from the job screen.',
      'ما دام الطلب بحالة جديد يمكنك إلغاؤه من شاشة العمل.'],
  ],
});

H('maintenance/new', 'MAINT_SUPERVISOR', {
  title: ['New maintenance job', 'أمر عمل صيانة جديد'],
  what: ['Open a job yourself: a request for any place, or a mandatory job such as an inspection.',
    'افتح عملًا بنفسك: طلبًا لأي مكان، أو عملًا إلزاميًا مثل الفحص.'],
  steps: [
    ['Pick the type under **What kind of problem?**, then write a **Short description** and any details.',
      'اختر النوع من **ما نوع المشكلة؟** ثم اكتب **وصف مختصر** وأي تفاصيل.', '.cat-grid'],
    ['Set the **Priority** and, if the job is about one, the vehicle or equipment.',
      'حدّد **الأولوية**، والمركبة أو المعدة إن كان العمل يخصها.', '[name="priority"]'],
    ['Choose the **Type**: **Request** or **Mandatory (supervisor)**.',
      'اختر **النوع**: **الطلب** أو **إلزامي (المشرف)**.', '[name="kind"]'],
    ['Choose **Where** the work is; for a branch, also pick the **Branch**.',
      'اختر **المكان** الذي فيه العمل، وإن كان في فرع فاختر **الفرع** أيضًا.', '[name="location_type"]'],
    ['Optionally pick a **Technician** or type an **Outside contractor**, and set a **Due date**.',
      'اختر إن شئت **الفني** أو اكتب اسم **مقاول خارجي**، وحدّد **تاريخ الاستحقاق**.', '[name="tech_id"]'],
    ['Tap **Create job**. With a technician or contractor it starts as Assigned, otherwise as New.',
      'اضغط **إنشاء أمر عمل**. إذا أسندته إلى فني أو مقاول يبدأ بحالة مُسند، وإلا بحالة جديد.', '.actionbar button'],
  ],
  tips: [
    ['A contractor name that is not in the list yet is added as a new contractor; accounts keep its bank details under **Company & Suppliers**.',
      'اسم المقاول غير الموجود في القائمة يُضاف كمقاول جديد، وتحتفظ الحسابات ببياناته البنكية في **الشركة والموردون**.'],
  ],
});

// ───────────── one job: a different view for each role ─────────────
H('maintenance/:id', 'BRANCH WAREHOUSE_MANAGER DRIVER', {
  title: ['Maintenance job', 'أمر عمل الصيانة'],
  what: ['Follow one repair request: its status, who is working on it, and what was done.',
    'تابع طلب إصلاح واحد: حالته، ومن يعمل عليه، وما الذي تم.'],
  steps: [
    ['The bar at the top shows the next step, for example **Waiting for the maintenance supervisor.**',
      'يبيّن الشريط في الأعلى الخطوة التالية، مثل **بانتظار مشرف الصيانة.**'],
    ['See **Where**, **Reported by**, **Due**, **Technician** and **Contractor**; **Work done:** appears when the work is finished.',
      'اطّلع على **المكان** و**المُبلّغ** و**الاستحقاق** و**الفني** و**المقاول**، ويظهر **العمل المنجز:** عند انتهاء العمل.'],
    ['Type in **Add a note or update** and tap **Add note** to tell the supervisor or technician something.',
      'اكتب في **أضف ملاحظة أو تحديثًا** ثم اضغط **إضافة ملاحظة** لإبلاغ المشرف أو الفني بأي شيء.', '#nf'],
    ['If you reported the job and it is still New, you can tap **Cancel**, then **Cancel job**.',
      'إذا كنت أنت من أبلغ والعمل ما زال جديدًا، يمكنك الضغط على **إلغاء** ثم **إلغاء أمر العمل**.', '[data-a="cancel"]'],
    ['See every change, with its time and who made it, under **History**.',
      'تجد كل تغيير مع وقته ومن قام به في **السجل**.', '.hist'],
  ],
  tips: [
    ['If the supervisor rejects the job, the reason is shown at the top.',
      'إذا رفض المشرف العمل يظهر السبب في الأعلى.'],
    ['Notes cannot be added to rejected or cancelled jobs.',
      'لا يمكن إضافة ملاحظات إلى عمل مرفوض أو ملغى.'],
  ],
});

H('maintenance/:id', 'MAINT_SUPERVISOR', {
  title: ['Maintenance job', 'أمر عمل الصيانة'],
  what: ['Plan, follow and close one job, and record its cost.',
    'خطّط لعمل واحد وتابعه وأغلقه، وسجّل تكلفته.'],
  steps: [
    ['A request sent as a **Voice note** shows a player at the top: play it to hear the problem. Its title is then simply **Voice note**.',
      'الطلب المرسل **رسالة صوتية** يظهر فيه مشغّل في الأعلى: شغّله لتسمع المشكلة، ويكون عنوانه **رسالة صوتية** فقط.'],
    ['In **Assign & plan** set the **Technician** or contractor, **Due date**, **Priority** and **Category**, then tap **Save**.',
      'في **الإسناد والتخطيط** حدّد **الفني** أو المقاول و**تاريخ الاستحقاق** و**الأولوية** و**الفئة**، ثم اضغط **حفظ**.', '#ef'],
    ['Use **Start work** and **Mark as done** to record the work yourself.',
      'استخدم **بدء العمل** و**تحديد كمنجز** لتسجيل العمل بنفسك.', '[data-a="finish"]'],
    ['When the job is Done, check it and tap **Check & close** (a renewal job asks for the new expiry date), or **Send back**.',
      'عندما يصبح العمل منجزًا دقّقه واضغط **التدقيق والإغلاق** (ويطلب عمل التجديد تاريخ الانتهاء الجديد)، أو **إرجاع**.', '[data-a="close"]'],
    ['**Reject** a New or Assigned job with a reason, or **Cancel** a job no longer needed.',
      'اضغط **رفض** لعمل جديد أو مُسند مع ذكر السبب، أو **إلغاء** لعمل لم يعد مطلوبًا.', '[data-a="reject"]'],
    ['In **Cost** enter the cost excl. VAT and any **Contractor invoice no.**, then tap **Save cost**.',
      'في **التكلفة** أدخل التكلفة بدون الضريبة و**رقم فاتورة المقاول** إن وُجد، ثم اضغط **حفظ التكلفة**.', '#cf'],
    ['Add updates with **Add note**; changes are listed under **History**.',
      'أضف التحديثات عبر **إضافة ملاحظة**، وتظهر التغييرات في **السجل**.', '#nf'],
  ],
  tips: [
    ['Once accounts check the bill, the cost is locked and the job cannot be sent back or cancelled.',
      'بعد أن تدقق الحسابات الفاتورة تُقفل التكلفة، ولا يمكن إرجاع العمل أو إلغاؤه.'],
  ],
});

H('maintenance/:id', 'TECHNICIAN', {
  title: ['Maintenance job', 'أمر عمل الصيانة'],
  what: ['One job given to you: where it is, what is wrong, and the buttons to start and finish it.',
    'عمل واحد مسند إليك: مكانه، وما هو العطل، وأزرار بدئه وإنهائه.'],
  steps: [
    ['Read the problem, **Where**, **Due** and **Details** before you go.',
      'اقرأ المشكلة و**المكان** و**الاستحقاق** و**التفاصيل** قبل أن تذهب.'],
    ['If it was reported as a **Voice note**, play it to hear the problem.',
      'إذا أُرسل البلاغ **رسالة صوتية** فشغّلها لتسمع المشكلة.'],
    ['Tap **Start work** when you begin; the job moves to In progress.',
      'اضغط **بدء العمل** عندما تبدأ، فينتقل العمل إلى قيد التنفيذ.', '[data-a="start"]'],
    ['Use **Add a note or update** and **Add note** for news, for example parts you are waiting for.',
      'استخدم **أضف ملاحظة أو تحديثًا** ثم **إضافة ملاحظة** لأي مستجدات، مثل قطع غيار تنتظرها.', '#nf'],
    ['When finished, tap **Mark as done**, write **What was done?** and confirm with **Mark as done**.',
      'عند الانتهاء اضغط **تحديد كمنجز**، واكتب **ما الذي تم؟** ثم أكّد بالضغط على **تحديد كمنجز**.', '[data-a="finish"]'],
    ['The supervisor then checks the work. If it is sent back, it returns to In progress and the reason is in **Notes**.',
      'بعدها يدقق المشرف العمل. وإذا أرجعه يعود إلى قيد التنفيذ ويكون السبب في **ملاحظات**.'],
  ],
  tips: [
    ['You only see jobs assigned to you. To open a new job, ask the maintenance supervisor.',
      'ترى فقط الأعمال المسندة إليك. لفتح عمل جديد اطلب ذلك من مشرف الصيانة.'],
  ],
});

H('maintenance/:id', 'ACCOUNTANT', {
  title: ['Maintenance job', 'أمر عمل الصيانة'],
  what: ['Check the cost and contractor bill of a job before it is paid.',
    'دقّق تكلفة العمل وفاتورة المقاول قبل الدفع.'],
  steps: [
    ['Read the **Contractor** and **Work done:** to see what the bill is for.',
      'اقرأ **المقاول** و**العمل المنجز:** لتعرف سبب الفاتورة.'],
    ['In **Cost**, fill in or correct the cost and **Contractor invoice no.**, then tap **Save cost**.',
      'في **التكلفة** أدخل أو صحّح التكلفة و**رقم فاتورة المقاول**، ثم اضغط **حفظ التكلفة**.', '#cf'],
    ['When the work is done and both are filled in, tap **Mark bill as checked**.',
      'عندما يكون العمل منجزًا والحقلان معبأين، اضغط **تحديد الفاتورة كمُدققة**.', '[data-a="check"]'],
    ['Then tap **Add to payment request**, or **Remove check** to undo.',
      'ثم اضغط **إضافة لطلب دفع**، أو **إزالة التدقيق** للتراجع.', '[data-a="uncheck"]'],
    ['When the bill is in a payment request, its number shows under **Payment request**.',
      'عندما تدخل الفاتورة في طلب دفع يظهر رقمه تحت **طلب دفع**.'],
    ['Tap **Back** to return to where you came from.',
      'اضغط **رجوع** للعودة إلى حيث كنت.'],
  ],
  tips: [
    ['Only contractor jobs have a bill to check.',
      'فقط أعمال المقاولين لها فاتورة تحتاج تدقيق.'],
    ['A checked bill is locked until you remove the check; a bill in a payment request cannot be changed.',
      'الفاتورة المدققة مقفلة حتى تزيل التدقيق، والفاتورة الموجودة في طلب دفع لا يمكن تعديلها.'],
    ['Costs cannot be changed for a month closed at **Month-End**.',
      'لا يمكن تعديل التكلفة في شهر مُقفل في **إقفال الشهر**.'],
  ],
});

H('maintenance/:id', 'CFO', {
  title: ['Maintenance job', 'أمر عمل الصيانة'],
  what: ['See the details, cost and bill status of a maintenance job. This screen is view-only for you.',
    'اطّلع على تفاصيل أمر عمل الصيانة وتكلفته وحالة فاتورته. هذه الشاشة للعرض فقط بالنسبة لك.'],
  steps: [
    ['Read the status, **Where**, **Technician**, **Contractor** and **Work done:**.',
      'اقرأ الحالة و**المكان** و**الفني** و**المقاول** و**العمل المنجز:**.'],
    ['When a cost has been entered, the **Cost** box shows the amount excl. VAT, the contractor invoice number and the bill status.',
      'عند إدخال التكلفة، يعرض مربع **التكلفة** المبلغ بدون الضريبة ورقم فاتورة المقاول وحالة الفاتورة.', '#cf'],
    ['**Checked by accounts** shows who checked the bill and when; **Payment request** links to the request that pays it.',
      'يبيّن **دققتها الحسابات** من دقق الفاتورة ومتى، ويفتح **طلب دفع** الطلب الذي يدفعها.'],
    ['Read **Notes** and **History** to follow every step of the job.',
      'اقرأ **ملاحظات** و**السجل** لتتابع كل خطوة في العمل.', '.hist'],
    ['Tap **Back** to return to the screen you came from.',
      'اضغط **رجوع** للعودة إلى الشاشة التي جئت منها.'],
  ],
  tips: [
    ['Costs are entered by the maintenance supervisor or the accountant, and bills are checked by the accountant.',
      'يُدخل التكلفة مشرف الصيانة أو المحاسب، ويدقق المحاسب الفواتير.'],
  ],
});

// ───────────── home screens ─────────────
H('home', 'MAINT_SUPERVISOR', {
  title: ['Overview', 'نظرة عامة'],
  what: ['Your maintenance overview for today: what is new, late, urgent or waiting for you to close.',
    'نظرة عامة على الصيانة اليوم: ما هو جديد أو متأخر أو عاجل أو ينتظر إغلاقك.'],
  steps: [
    ['Tap a tile, such as **New requests to assign**, **Overdue** or **Done — check & close**, to open that list.',
      'اضغط على أي مربع، مثل **طلبات جديدة للإسناد** أو **متأخر** أو **منجز — للتدقيق والإغلاق**، لفتح تلك القائمة.', '.tiles'],
    ['Work through **Needs attention**; tap a row to open a job, or **All jobs** for the full list.',
      'راجع **يحتاج انتباهًا** واضغط على أي سطر لفتح العمل، أو **كل أوامر العمل** للقائمة الكاملة.'],
    ['**Documents to renew** lists expired and expiring licenses; **Register** opens Licenses & Documents.',
      'تعرض **وثائق للتجديد** التراخيص المنتهية والتي تقترب من الانتهاء، ويفتح **السجل** شاشة التراخيص والوثائق.'],
    ['**Mandatory work — next 30 days** lists scheduled work; tap a row to open its job, or **Schedules**.',
      'تعرض **الأعمال الإلزامية — الـ30 يومًا القادمة** الأعمال المجدولة، اضغط على السطر لفتح أمر العمل، أو **الجداول**.'],
    ['**Not working** lists vehicles and equipment out of order or under repair; **Warranties ending** lists warranties ending within 30 days. Tap a row to open the asset.',
      'تعرض **لا تعمل** المركبات والمعدات المعطلة أو قيد الإصلاح، وتعرض **ضمانات تنتهي قريبًا** الضمانات التي تنتهي خلال 30 يومًا. اضغط على السطر لفتح الأصل.'],
    ['Use the buttons under **Open jobs by type** to see open jobs of one type.',
      'استخدم الأزرار تحت **أوامر العمل المفتوحة حسب النوع** لعرض الأعمال المفتوحة من نوع واحد.'],
    ['Tap **New job** to open a job yourself.',
      'اضغط **أمر عمل جديد** لفتح عمل بنفسك.', 'a[href="#/maintenance/new"]'],
  ],
  tips: [
    ['Jobs from schedules are created automatically, so check this page every morning.',
      'تُنشأ أعمال الجداول تلقائيًا، لذا راجع هذه الصفحة كل صباح.'],
  ],
});

H('home', 'TECHNICIAN', {
  title: ['My Jobs', 'أعمالي'],
  what: ['All the jobs given to you, grouped by where they stand.',
    'كل الأعمال المسندة إليك، مرتبة حسب حالتها.'],
  steps: [
    ['**In progress** lists jobs you have started; finish these first.',
      'يعرض **قيد التنفيذ** الأعمال التي بدأتها، فأنهِها أولًا.'],
    ['**To do** lists jobs assigned to you that are not started yet.',
      'يعرض **للتنفيذ** الأعمال المسندة إليك التي لم تبدأ بعد.'],
    ['**Done — waiting for the supervisor** lists jobs you finished that the supervisor still has to check.',
      'يعرض **منجز — بانتظار المشرف** الأعمال التي أنهيتها وما زال على المشرف تدقيقها.'],
    ['Each card shows the place, the vehicle or equipment, the priority and the due date; late jobs say overdue in red.',
      'تعرض كل بطاقة المكان والمركبة أو المعدة والأولوية وتاريخ الاستحقاق، والأعمال المتأخرة مكتوب عليها متأخر بالأحمر.'],
    ['Tap a card to open the job and start or finish it.',
      'اضغط على البطاقة لفتح العمل وبدئه أو إنهائه.'],
  ],
  tips: [
    ['The bell tells you when a job is assigned to you or sent back to you.', 'يخبرك الجرس عندما يُسند إليك عمل أو يُعاد إليك.'],
    ['The most urgent jobs are at the top of each group.',
      'الأعمال الأكثر استعجالًا تظهر في أعلى كل مجموعة.'],
    ['Once the supervisor closes a job, it leaves this page.',
      'عندما يغلق المشرف العمل يختفي من هذه الصفحة.'],
  ],
});

// ───────────── supervisor screens ─────────────
H('jobs', 'MAINT_SUPERVISOR', {
  title: ['Maintenance Jobs', 'أوامر عمل الصيانة'],
  what: ['The full list of maintenance jobs, with filters, to plan and follow the work.',
    'القائمة الكاملة لأوامر عمل الصيانة مع عوامل التصفية، لتخطيط العمل ومتابعته.'],
  steps: [
    ['Use the tabs: **Open**, **New**, **Assigned**, **In progress**, **To close**, **Closed** or **All**.',
      'استخدم التبويبات: **مفتوح** و**جديد** و**مُسند** و**قيد التنفيذ** و**للإغلاق** و**مغلق** و**الكل**.', '.seg'],
    ['Narrow the list by **Type**, **Place**, **Technician** or **Kind** (requests or mandatory), type in **Search**, or tick **Overdue only**, then tap **Show**.',
      'ضيّق القائمة حسب **النوع** أو **المكان** أو **الفني** أو نوع العمل (طلبات أو إلزامي)، أو اكتب في **بحث**، أو اختر **المتأخرة فقط**، ثم اضغط **عرض**.', '#jf'],
    ['Tap a row to open the job to assign it, close it or enter its cost.',
      'اضغط على أي سطر لفتح العمل وإسناده أو إغلاقه أو إدخال تكلفته.'],
    ['Tap **New job** to open a job yourself.',
      'اضغط **أمر عمل جديد** لفتح عمل بنفسك.', 'a[href="#/maintenance/new"]'],
    ['Tap **Excel** to download the list you see.',
      'اضغط **إكسل** لتنزيل القائمة المعروضة.', '[data-xlsx]'],
  ],
  tips: [
    ['The bell tells you about new requests, and about work that is finished and waits for your check.', 'يخبرك الجرس بالطلبات الجديدة، وبالأعمال المنتهية التي تنتظر فحصك.'],
    ['Jobs are sorted with work in progress first, then by priority and due date.',
      'تُرتب الأعمال بحيث يظهر ما هو قيد التنفيذ أولًا، ثم حسب الأولوية وتاريخ الاستحقاق.'],
    ['When you come from Vehicles & Equipment, only that item\'s jobs show; tap **Show all** to see every job.',
      'عند القدوم من المركبات والمعدات تظهر أعمال تلك المركبة أو المعدة فقط، اضغط **عرض الكل** لرؤية كل الأعمال.'],
  ],
});

H('schedules', 'MAINT_SUPERVISOR', {
  title: ['Mandatory Schedules', 'الجداول الإلزامية'],
  what: ['Repeating work such as vehicle services or pest control. A job is created automatically before each due date.',
    'أعمال متكررة مثل صيانة المركبات ومكافحة الحشرات. يُنشأ العمل تلقائيًا قبل كل موعد استحقاق.'],
  steps: [
    ['Tap **Add schedule** and fill in **Work to do**, **Type**, **Priority** and **Where**.',
      'اضغط **إضافة جدول** واملأ **أعمال للتنفيذ** و**النوع** و**الأولوية** و**المكان**.', '#sadd'],
    ['Set **Repeat every** and **Unit**, the **Next due date**, and **Create the job … days before**.',
      'حدّد **التكرار كل** و**الوحدة** و**تاريخ الاستحقاق القادم** و**أنشئ أمر العمل قبل … يوم**.'],
    ['Optionally choose a **Technician** or **Contractor**, add a **Checklist / details**, and tap **Save**.',
      'اختر إن شئت **الفني** أو **المقاول**، وأضف **قائمة التحقق / التفاصيل**، ثم اضغط **حفظ**.'],
    ['**Next due** turns red when the date has passed; **Open job** opens the current job.',
      'يظهر **الاستحقاق القادم** بالأحمر إذا فات موعده، ويفتح **فتح أمر العمل** العمل الحالي.'],
    ['Tap **Edit** to change a schedule, or set **Status** to **Paused** to stop it.',
      'اضغط **تعديل** لتغيير الجدول، أو اجعل **الحالة** **متوقف** لإيقافه.', '[data-edit]'],
  ],
  tips: [
    ['Each schedule has one open job at a time; the next is created after it is closed.',
      'لكل جدول عمل مفتوح واحد في كل مرة، ويُنشأ التالي بعد إغلاقه.'],
    ['When a job is created, the next due date moves forward by itself.',
      'عند إنشاء العمل يتقدم تاريخ الاستحقاق القادم تلقائيًا.'],
  ],
});

H('documents', 'MAINT_SUPERVISOR', {
  title: ['Licenses & Documents', 'التراخيص والوثائق'],
  what: ['Government licenses, certificates and vehicle papers, with expiry reminders.',
    'التراخيص الحكومية والشهادات وأوراق المركبات، مع تنبيهات الانتهاء.'],
  steps: [
    ['Use the tabs **All**, **Expired**, **Expiring soon** and **Valid**; each shows a count.',
      'استخدم التبويبات **الكل** و**منتهية** و**تنتهي قريبًا** و**سارية**، ويظهر بجانب كل منها العدد.', '.seg'],
    ['Tap **Add document** and fill in the **Type**, **Name**, where it belongs, **Reference / license no.**, **Expires on** and **Warn … days before**.',
      'اضغط **إضافة وثيقة** واملأ **النوع** و**الاسم** ومكانها و**المرجع / رقم الترخيص** و**تاريخ الانتهاء** و**التنبيه قبل … يوم**.', '#dadd'],
    ['Tap **Start renewal job** and pick who will do it; the job number then shows under **Renewal**.',
      'اضغط **بدء أمر عمل التجديد** واختر من سينفذه، فيظهر رقم العمل تحت **التجديد**.', '[data-job]'],
    ['When a document is renewed, tap **Renewed**, enter the **New expiry date**, then **Save renewal**.',
      'عند تجديد الوثيقة اضغط **تم التجديد** وأدخل **تاريخ الانتهاء الجديد** ثم **حفظ التجديد**.', '[data-renew]'],
    ['Tap **Edit** to correct a document or make it **Inactive (no longer needed)**.',
      'اضغط **تعديل** لتصحيح الوثيقة أو جعلها **غير نشط (لم يعد مطلوبًا)**.', '[data-edit]'],
    ['Tap **Excel** to download the list.',
      'اضغط **إكسل** لتنزيل القائمة.', '[data-xlsx]'],
  ],
  tips: [
    ['The new expiry date must be after the current one.',
      'يجب أن يكون تاريخ الانتهاء الجديد بعد التاريخ الحالي.'],
    ['Closing a renewal job also asks for the new expiry date.',
      'إغلاق عمل التجديد يطلب أيضًا تاريخ الانتهاء الجديد.'],
  ],
});

H('assets', 'MAINT_SUPERVISOR', {
  title: ['Vehicles & Equipment', 'المركبات والمعدات'],
  what: ['The register of everything maintenance looks after: where each vehicle or piece of equipment is, whether it works, its warranty and what it has cost.',
    'سجل كل ما تعتني به الصيانة: مكان كل مركبة أو معدة، وهل تعمل، وضمانها، وما كلّفته.'],
  steps: [
    ['Tap **Add**. Choose **Vehicle or equipment** and the **Type** (fryer, oven, freezer, van…), then fill in the **Name**, **Brand**, **Model** and **Plate / serial no.**',
      'اضغط **إضافة**. اختر **مركبة أو معدة** و**النوع** (قلاية، فرن، فريزر، فان…)، ثم املأ **الاسم** و**العلامة التجارية** و**الطراز** و**رقم اللوحة / التسلسلي**.', '#aadd'],
    ['Leave the **Asset code** empty: the system gives the next one (EQ-0001 for equipment, VH-0001 for vehicles).',
      'اترك **رمز الأصل** فارغًا: يعطي النظام الرمز التالي (EQ-0001 للمعدات و VH-0001 للمركبات).'],
    ['Set **Kept at** (and the branch if it is at a branch), the **Driver (vehicles)** for a van, and **Bought on**, **Bought from** and **Warranty until** if you know them. Then **Save**: its own page opens.',
      'حدّد **موجود في** (والفرع إن كانت في فرع)، و**السائق (للمركبات)** للفان، و**تاريخ الشراء** و**اشتُريت من** و**الضمان حتى** إن كنت تعرفها. ثم **حفظ**: تُفتح صفحتها.'],
    ['Use **Find** and the **Type**, **Where** and **Status** lists to narrow the list. **Status** starts on **Not retired**.',
      'استخدم **بحث** وقوائم **النوع** و**أين** و**الحالة** لتضييق القائمة. تبدأ **الحالة** على **غير المستبعدة**.', '#af'],
    ['The tiles count what is **Working**, **Out of order** and **Under repair**, and warranties ending in 30 days. Tap one to list them.',
      'تعدّ المربعات ما **تعمل** و**معطلة** و**قيد الإصلاح**، والضمانات التي تنتهي خلال 30 يومًا. اضغط أيًّا منها لعرضها.', '.tiles'],
    ['Tick some rows and tap **Print labels**, or tap it with nothing ticked to print a label for every row shown.',
      'حدّد بعض الأسطر واضغط **طباعة الملصقات**، أو اضغطه دون تحديد لطباعة ملصق لكل سطر ظاهر.', '#alabels'],
    ['Tap **Scan label** to scan a QR label with the camera (or type the asset code) and open that asset.',
      'اضغط **مسح الملصق** لمسح ملصق QR بالكاميرا (أو كتابة رمز الأصل) وفتح ذلك الأصل.', '#ascan'],
    ['Tap a row to open the asset. **Excel** downloads the list as shown.',
      'اضغط على أي سطر لفتح الأصل. ويُنزّل **إكسل** القائمة كما تظهر.'],
  ],
  tips: [
    ['Add the equipment once with its brand, serial and warranty: a repair company will ask for them.',
      'أضف المعدة مرة واحدة بعلامتها ورقمها التسلسلي وضمانها، فشركة الإصلاح ستسألك عنها.'],
    ['Retired items are not offered when someone reports a problem, and their history stays.',
      'العناصر المستبعدة لا تظهر عند الإبلاغ عن مشكلة، ويبقى سجلها محفوظًا.'],
    ['**Cost SAR** is everything maintenance has spent on it: contractor bills, own costs and parts from stock.',
      '**التكلفة (ريال)** هي كل ما صرفته الصيانة عليها: فواتير المقاولين والتكاليف الداخلية والقطع من المخزون.'],
  ],
});

H('assets/:id', 'MAINT_SUPERVISOR', {
  title: ['One vehicle or piece of equipment', 'مركبة أو معدة واحدة'],
  what: ['Everything about one asset: its details, status, warranty, jobs, schedules, documents, what it has cost and where it has been.',
    'كل شيء عن أصل واحد: بياناته وحالته وضمانه وأعماله وجداوله ووثائقه وما كلّفه وأين كان.'],
  steps: [
    ['Tap **Move** when it goes to another branch, the warehouse, the factory or head office. Choose **Move to**, add a note if you like, and it is kept in the **History**.',
      'اضغط **نقل** عندما تنتقل إلى فرع آخر أو المستودع أو المصنع أو المكتب الرئيسي. اختر **نقل إلى** وأضف ملاحظة إن شئت، ويُحفظ ذلك في **السجل**.', '#amove'],
    ['Tap **Change status** to set **Working**, **Out of order**, **Under repair** or **Retired**. Retiring needs a reason (sold, scrapped, stolen…).',
      'اضغط **تغيير الحالة** لتحديد **تعمل** أو **معطلة** أو **قيد الإصلاح** أو **مستبعدة**. يحتاج الاستبعاد إلى سبب (بيعت، أُتلفت، سُرقت…).', '#astatus'],
    ['Tap **Edit** to change its details, driver or warranty.',
      'اضغط **تعديل** لتغيير بياناته أو سائقه أو ضمانه.', '#aedit'],
    ['Tap **Report a problem** to open a job with this asset already chosen, or **Print label** for its QR label.',
      'اضغط **الإبلاغ عن مشكلة** لفتح عمل وهذا الأصل مختار مسبقًا، أو **طباعة الملصق** لملصق QR الخاص به.'],
    ['The tiles and **Maintenance spent by year** show what it has cost. **Jobs** lists every job on it; tap one to open it.',
      'تعرض المربعات و**ما صُرف على الصيانة حسب السنة** ما كلّفه. وتعرض **الأعمال** كل عمل عليه؛ اضغط أيًّا منها لفتحه.'],
  ],
  tips: [
    ['Jobs change the status by themselves: a problem reported as **It has stopped working** makes it **Out of order**, starting the work makes it **Under repair**, and closing the last open job makes it **Working** again.',
      'الأعمال تغيّر الحالة تلقائيًا: البلاغ المرسل مع **توقفت عن العمل** يجعلها **معطلة**، وبدء العمل يجعلها **قيد الإصلاح**، وإغلاق آخر عمل مفتوح يعيدها **تعمل**.'],
    ['If a report is rejected or cancelled before any work began, it goes back to **Working**.',
      'إذا رُفض البلاغ أو أُلغي قبل بدء أي عمل، تعود إلى **تعمل**.'],
    ['The **History** can never be changed or deleted.', 'لا يمكن تعديل **السجل** أو حذفه أبدًا.'],
  ],
});

H('assets/:id', 'TECHNICIAN', {
  title: ['One vehicle or piece of equipment', 'مركبة أو معدة واحدة'],
  what: ['One vehicle or piece of equipment: whether it works, its warranty, its jobs and where it has been. A QR label on it opens this page.',
    'مركبة أو معدة واحدة: هل تعمل، وضمانها، وأعمالها، وأين كانت. ملصق QR عليها يفتح هذه الصفحة.'],
  steps: [
    ['Check the status next to the name: **Working**, **Out of order**, **Under repair** or **Retired**.',
      'راجع الحالة بجانب الاسم: **تعمل** أو **معطلة** أو **قيد الإصلاح** أو **مستبعدة**.'],
    ['**Jobs** lists the repairs on it; tap one to open it.',
      'تعرض **الأعمال** الإصلاحات عليها؛ اضغط أيًّا منها لفتحه.'],
  ],
  tips: [
    ['Costs are not shown here.', 'لا تظهر التكاليف هنا.'],
  ],
});

H('assets/:id', 'BRANCH WAREHOUSE_MANAGER DRIVER EMPLOYEE HR_MANAGER CASH_COLLECTOR MARKETING GR_OFFICER', {
  title: ['Report a problem with equipment', 'الإبلاغ عن مشكلة في معدة'],
  what: ['Scanning the QR label on a vehicle or piece of equipment opens this page. It shows what it is, where it belongs, whether it works and whether a problem is already reported, and lets you ask maintenance to fix it.',
    'مسح ملصق QR على مركبة أو معدة يفتح هذه الصفحة. تعرض ما هي، وأين مكانها، وهل تعمل، وهل سبق الإبلاغ عن مشكلة فيها، وتتيح لك طلب إصلاحها من الصيانة.'],
  steps: [
    ['Check the status next to the name: **Working**, **Out of order**, **Under repair** or **Retired**.',
      'راجع الحالة بجانب الاسم: **تعمل** أو **معطلة** أو **قيد الإصلاح** أو **مستبعدة**.'],
    ['Look at **Already reported** first. If your problem is there, maintenance already knows.',
      'انظر أولًا في **تم الإبلاغ عنها**. إذا كانت مشكلتك موجودة فالصيانة تعرف بها.'],
    ['Under **Report a problem**, tap **Record a voice note** and say what is wrong, in any language, then tap **Stop**. Or type it instead.',
      'في **الإبلاغ عن مشكلة** اضغط **سجّل رسالة صوتية** وقل ما المشكلة بأي لغة، ثم اضغط **إيقاف**. أو اكتبها بدلًا من ذلك.', '#svoice'],
    ['Tick **It has stopped working** if it no longer works, and tap **Send report**.',
      'حدّد **توقفت عن العمل** إذا لم تعد تعمل، ثم اضغط **إرسال البلاغ**.', '#srf'],
  ],
  tips: [
    ['Your report goes to the maintenance supervisor, at the place the equipment belongs to. You get a notification when it is done or rejected; scan the label again to see its progress.',
      'يصل بلاغك إلى مشرف الصيانة، باسم الموقع الذي تتبع له المعدة. يصلك إشعار عند إنجازه أو رفضه، وامسح الملصق مرة أخرى لترى تقدّمه.'],
    ['Costs and purchase details are not shown here.', 'لا تظهر هنا التكاليف وبيانات الشراء.'],
  ],
});

H('assets/:id', 'ACCOUNTANT CFO ADMIN', {
  title: ['One vehicle or piece of equipment', 'مركبة أو معدة واحدة'],
  what: ['One asset as maintenance and the books both see it: what it was bought for, its depreciation and book value, and everything maintenance has spent on it.',
    'أصل واحد كما تراه الصيانة والدفاتر معًا: سعر شرائه وإهلاكه وقيمته الدفترية، وكل ما صرفته الصيانة عليه.'],
  steps: [
    ['**In the books (Fixed Assets)** shows its record: **Bought for**, **Depreciated so far**, **Book value** and **Each month**. Tap it to open the fixed asset.',
      'يعرض **في الدفاتر (الأصول الثابتة)** سجله: **سعر الشراء** و**المُهلَك حتى الآن** و**القيمة الدفترية** و**كل شهر**. اضغطه لفتح الأصل الثابت.'],
    ['Below it, **Cost of owning it so far** adds maintenance to the purchase price, and **Maintenance as a share of the cost** shows when repairs cost more than they are worth.',
      'وتحته تجمع **تكلفة امتلاكه حتى الآن** الصيانة مع سعر الشراء، وتبيّن **الصيانة كنسبة من التكلفة** متى تصبح الإصلاحات أغلى من قيمتها.'],
    ['**Maintenance spent by year** and **Jobs** show where the maintenance money went.',
      'يبيّن **ما صُرف على الصيانة حسب السنة** و**الأعمال** أين ذهب مال الصيانة.'],
  ],
  tips: [
    ['If it says **Not in Fixed Assets**, accounts can add it under **Fixed Assets** and choose this record as its **Maintenance record**.',
      'إذا ظهر **غير مسجلة في الأصول الثابتة** يمكن للحسابات إضافته في **الأصول الثابتة** واختيار هذا السجل **سجلًا للصيانة**.'],
    ['A warning appears when maintenance retired it but the books still depreciate it: record it as **Sold or written off** under Fixed Assets.',
      'يظهر تنبيه عندما تستبعده الصيانة بينما ما زالت الدفاتر تحسب إهلاكه: سجّله **بيع أو شطب** في الأصول الثابتة.'],
  ],
});

H('asset-labels', 'MAINT_SUPERVISOR', {
  title: ['Asset labels', 'ملصقات الأصول'],
  what: ['A sheet of QR labels to stick on vehicles and equipment. Scanning one with any phone camera opens that asset\'s page.',
    'ورقة ملصقات QR لتلصقها على المركبات والمعدات. مسح أي ملصق بكاميرا أي جوال يفتح صفحة ذلك الأصل.'],
  steps: [
    ['Tap **Print**, cut the labels out and stick each one where it can be seen and stays dry.',
      'اضغط **طباعة**، وقصّ الملصقات، والصق كلًّا منها في مكان ظاهر لا يبتل.', '[data-print]'],
    ['Each label shows the asset code, name and place, so it can be read without a phone too.',
      'يعرض كل ملصق رمز الأصل واسمه ومكانه، فيمكن قراءته دون جوال أيضًا.'],
  ],
  tips: [
    ['Print the labels from the live system address, not a test one: the label opens the address it was printed from.',
      'اطبع الملصقات من عنوان النظام الفعلي لا من نسخة تجريبية، لأن الملصق يفتح العنوان الذي طُبع منه.'],
    ['A label stays right after a move: the page always shows where the asset is now.',
      'يبقى الملصق صحيحًا بعد النقل، فالصفحة تعرض دائمًا مكان الأصل الحالي.'],
  ],
});

H('asset-register', 'ACCOUNTANT CFO ADMIN', {
  title: ['Asset Register', 'سجل الأصول'],
  what: ['Every vehicle and piece of equipment with where it is, its state, what it was bought for, its depreciation and book value, and what maintenance has spent on it.',
    'كل مركبة ومعدة مع مكانها وحالتها وسعر شرائها وإهلاكها وقيمتها الدفترية وما صرفته الصيانة عليها.'],
  steps: [
    ['The tiles give the totals: **Book value**, **Bought for**, **Depreciated so far** and **Maintenance spent** (SAR).',
      'تعرض المربعات الإجماليات: **القيمة الدفترية** و**سعر الشراء** و**المُهلَك حتى الآن** و**ما صُرف على الصيانة** (ريال).', '.tiles'],
    ['**In use** lists what is not retired, **To look at** what needs checking, and **Retired** what maintenance no longer uses.',
      'يعرض **مستخدم** ما لم يُستبعد، و**للمراجعة** ما يحتاج تدقيقًا، و**مستبعدة** ما لم تعد الصيانة تستخدمه.', '.seg'],
    ['Under **To look at**, fix each flag: **Not in Fixed Assets** (add it under Fixed Assets if it should be depreciated), **Retired, still in the books** (record it as sold or written off), **Sold in the books, still in use** (ask maintenance).',
      'في **للمراجعة** عالج كل تنبيه: **غير مسجلة في الأصول الثابتة** (أضفها في الأصول الثابتة إن كانت تُهلك)، و**مستبعدة لكنها ما زالت في الدفاتر** (سجّلها بيعًا أو شطبًا)، و**مباعة في الدفاتر لكنها ما زالت مستخدمة** (اسأل الصيانة).'],
    ['**Cost of owning it so far** is the purchase price plus maintenance. Tap a row to see the asset with its jobs and depreciation.',
      '**تكلفة امتلاكه حتى الآن** هي سعر الشراء مع الصيانة. اضغط على أي سطر لرؤية الأصل بأعماله وإهلاكه.'],
    ['**Excel** downloads the register and the fixed assets that have no maintenance record.',
      'يُنزّل **إكسل** السجل والأصول الثابتة التي ليس لها سجل صيانة.'],
  ],
  tips: [
    ['**In Fixed Assets with no maintenance record**: furniture and fit-out need none. For equipment and vehicles, choose their maintenance record under Fixed Assets so their repairs show here.',
      '**في الأصول الثابتة بدون سجل صيانة**: الأثاث والتجهيزات لا تحتاج سجلًا. أما المعدات والمركبات فاختر سجل صيانتها في الأصول الثابتة لتظهر إصلاحاتها هنا.'],
    ['Small equipment that is charged as an expense, not depreciated, will always show **Not in Fixed Assets**. That is fine.',
      'المعدات الصغيرة التي تُحمَّل مصروفًا ولا تُهلك ستظهر دائمًا **غير مسجلة في الأصول الثابتة**، ولا بأس بذلك.'],
  ],
});

H('technicians', 'MAINT_SUPERVISOR', {
  title: ['Technicians', 'الفنيون'],
  what: ['Your own maintenance staff. Each technician has a login to see and finish their jobs.',
    'فريق الصيانة الداخلي. لكل فني حساب دخول ليرى أعماله وينهيها.'],
  steps: [
    ['Tap **Add technician**, enter the **Name**, **Login username** and **First password (min 8)**, then tap **Create login**.',
      'اضغط **إضافة فني** وأدخل **الاسم** و**اسم المستخدم للدخول** و**كلمة المرور الأولى (8 أحرف على الأقل)**، ثم اضغط **إنشاء دخول**.', '#tadd'],
    ['Give the technician the username and password; they choose their own password the first time they sign in.',
      'أعطِ الفني اسم المستخدم وكلمة المرور، وسيختار كلمة مروره الخاصة عند أول دخول.'],
    ['Check **Open jobs**, **Overdue** and **Done (30 days)** for each technician; tap the open jobs number to see those jobs.',
      'راجع **أوامر العمل المفتوحة** و**متأخر** و**منجز (30 يومًا)** لكل فني، واضغط رقم الأعمال المفتوحة لرؤيتها.'],
    ['Tap **Deactivate** when someone leaves: they are signed out at once and cannot sign in. **Activate** brings them back.',
      'اضغط **إيقاف** عند مغادرة أحدهم: يُسجَّل خروجه فورًا ولا يستطيع الدخول. ويعيده **تفعيل**.', '[data-act]'],
  ],
  tips: [
    ['Outside contractors are not added here: type a new contractor on a job. Accounts keep their bank details under **Company & Suppliers**.',
      'لا يُضاف المقاولون الخارجيون هنا، بل يُكتب المقاول الجديد داخل العمل. وتحتفظ الحسابات ببياناتهم البنكية في **الشركة والموردون**.'],
    ['Inactive technicians cannot be picked on jobs.',
      'لا يمكن اختيار فني غير نشط في الأعمال.'],
  ],
});

// ───────────── costs and bills ─────────────
H('maint-costs', 'MAINT_SUPERVISOR', {
  title: ['Maintenance Costs', 'تكاليف الصيانة'],
  what: ['What finished maintenance jobs cost in a period, excluding VAT.',
    'تكلفة أوامر عمل الصيانة المنجزة خلال فترة، بدون الضريبة.'],
  steps: [
    ['Pick **From** and **To** dates and tap **Show**; the screen opens on the current month.',
      'اختر تاريخي **من** و**إلى** ثم اضغط **عرض**، وتفتح الشاشة على الشهر الحالي.', '#mcf'],
    ['If a warning says finished jobs have no cost entered, open those jobs and enter the cost.',
      'إذا ظهر تنبيه بأن أعمالًا منجزة بلا تكلفة، فافتح تلك الأعمال وأدخل تكلفتها.'],
    ['Read **Total**, **Contractors**, **Own technicians** and **Jobs finished**.',
      'اقرأ **الإجمالي** و**المقاولون** و**الفنيون الداخليون** و**أوامر العمل المنجزة**.', '.summary'],
    ['Compare spending **By type**, **By place**, **By contractor** and **By vehicle / equipment**.',
      'قارن الإنفاق **حسب النوع** و**حسب المكان** و**حسب المقاول** و**حسب المركبة / المعدة**.'],
    ['Tap a row under **Jobs** to open that job.',
      'اضغط على أي سطر تحت **أوامر العمل** لفتح أمر العمل.'],
    ['Tap **Excel** or **Print / PDF** to share the report.',
      'اضغط **إكسل** أو **طباعة / PDF** لمشاركة التقرير.', '[data-xlsx]'],
  ],
  tips: [
    ['A job counts in the period of the day it was marked done, even before you close it.',
      'يُحسب العمل في الفترة التي حُدد فيها كمنجز، حتى قبل أن تغلقه.'],
  ],
});

H('maint-costs', 'CFO ACCOUNTANT', {
  title: ['Maintenance Costs', 'تكاليف الصيانة'],
  what: ['What finished maintenance jobs cost in a period, excluding VAT.',
    'تكلفة أوامر عمل الصيانة المنجزة خلال فترة، بدون الضريبة.'],
  steps: [
    ['Pick **From** and **To** dates and tap **Show**; the screen opens on the current month.',
      'اختر تاريخي **من** و**إلى** ثم اضغط **عرض**، وتفتح الشاشة على الشهر الحالي.', '#mcf'],
    ['Read **Total**, **Contractors**, **Own technicians** and **Jobs finished**.',
      'اقرأ **الإجمالي** و**المقاولون** و**الفنيون الداخليون** و**أوامر العمل المنجزة**.', '.summary'],
    ['Compare spending **By type**, **By place**, **By contractor** and **By vehicle / equipment**.',
      'قارن الإنفاق **حسب النوع** و**حسب المكان** و**حسب المقاول** و**حسب المركبة / المعدة**.'],
    ['Tap a row under **Jobs** to see that job.',
      'اضغط على أي سطر تحت **أوامر العمل** لعرض أمر العمل.'],
    ['Tap **Excel** or **Print / PDF** to share the report.',
      'اضغط **إكسل** أو **طباعة / PDF** لمشاركة التقرير.', '[data-xlsx]'],
  ],
  tips: [
    ['A warning shows when finished jobs have no cost yet; the maintenance supervisor or the accountant enters it on the job.',
      'يظهر تنبيه عندما تكون هناك أعمال منجزة بلا تكلفة، ويُدخلها مشرف الصيانة أو المحاسب داخل العمل.'],
    ['A job counts in the period of the day it was marked done.',
      'يُحسب العمل في الفترة التي حُدد فيها كمنجز.'],
  ],
});

H('maint-bills', 'ACCOUNTANT', {
  title: ['Maintenance Bills', 'فواتير الصيانة'],
  what: ['Contractor bills from maintenance jobs: check each one, then add it to a payment request.',
    'فواتير المقاولين من أوامر عمل الصيانة: دقّق كل فاتورة ثم أضفها إلى طلب دفع.'],
  steps: [
    ['Start with **Needs checking**, which holds bills marked **Needs invoice no.** or **To check**.',
      'ابدأ بـ **تحتاج تدقيقًا**، وفيها الفواتير المعلّمة **تحتاج رقم فاتورة** أو **للتدقيق**.', '.seg'],
    ['Tap a row to open the job, add a missing invoice number or correct the cost, and tap **Mark bill as checked**.',
      'اضغط على السطر لفتح العمل، وأضف رقم الفاتورة الناقص أو صحّح التكلفة، ثم اضغط **تحديد الفاتورة كمُدققة**.'],
    ['Then tap **Add to payment request**, or start a new payment request for the contractor and tick the checked bills.',
      'ثم اضغط **إضافة لطلب دفع**، أو ابدأ طلب دفع جديدًا للمقاول وحدّد الفواتير المدققة.'],
    ['Follow bills under **Checked**, **In payment request** and **Paid**; **All** shows every bill.',
      'تابع الفواتير في **مُدققة** و**في طلب دفع** و**مدفوعة**، ويعرض **الكل** جميع الفواتير.'],
    ['Tap **Excel** to download the list.',
      'اضغط **إكسل** لتنزيل القائمة.', '[data-xlsx]'],
  ],
  tips: [
    ['The bell tells you when a contractor bill is ready to check.', 'يخبرك الجرس عندما تصبح فاتورة مقاول جاهزة للتدقيق.'],
    ['A bill appears once a cost is entered on a contractor job.',
      'تظهر الفاتورة بمجرد إدخال تكلفة على عمل له مقاول.'],
    ['It stays **Needs invoice no.** until it has an invoice number and the work is done.',
      'تبقى **تحتاج رقم فاتورة** حتى يُدخل رقم الفاتورة ويُنجز العمل.'],
    ['Only checked bills can go into a payment request.',
      'لا يدخل طلب الدفع إلا الفواتير المدققة.'],
  ],
});

H('maint-bills', 'CFO', {
  title: ['Maintenance Bills', 'فواتير الصيانة'],
  what: ['See contractor bills from maintenance jobs and where each one stands. The accountant checks them and puts them in payment requests.',
    'اطّلع على فواتير المقاولين من أوامر عمل الصيانة وحالة كل منها. يدققها المحاسب ويضيفها إلى طلبات الدفع.'],
  steps: [
    ['Use the tabs **Needs checking**, **Checked**, **In payment request**, **Paid** and **All**.',
      'استخدم التبويبات **تحتاج تدقيقًا** و**مُدققة** و**في طلب دفع** و**مدفوعة** و**الكل**.', '.seg'],
    ['Each row shows the job, contractor, work, place, **Invoice no.**, status and amount excl. VAT.',
      'يعرض كل سطر العمل والمقاول ونوع العمل والمكان و**رقم الفاتورة** والحالة والمبلغ بدون الضريبة.'],
    ['Tap the payment request number under a status to open that request.',
      'اضغط رقم طلب الدفع تحت الحالة لفتح ذلك الطلب.'],
    ['Tap a row to see the job; it is view-only for you.',
      'اضغط على السطر لعرض العمل، وهو للعرض فقط بالنسبة لك.'],
    ['Tap **Excel** to download the list.',
      'اضغط **إكسل** لتنزيل القائمة.', '[data-xlsx]'],
  ],
});
