// Help content — administrator (owner) screens: home, users, branches, items, settings, staff and schedules.

H('_intro', 'ADMIN', {
  title: ['Administrator — how your day works', 'مدير النظام — كيف يسير يومك'],
  what: ['You approve what is above your limits, follow the business, and keep users, branches, items, staff and settings up to date.', 'توافق على ما يتجاوز حدودك، وتتابع سير العمل، وتحدّث المستخدمين والفروع والأصناف والموظفين والإعدادات.'],
  steps: [
    ['Start on **Overview** (in **My Day**) to see what is waiting for your approval.', 'ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما ينتظر موافقتك.'],
    ['In **Purchase Orders**, open each order waiting for approval and press **Approve** or **Reject**.', 'في **أوامر الشراء** افتح كل أمر ينتظر الموافقة واضغط **موافقة** أو **رفض**.'],
    ['In **Payment Approvals**, for payments the CFO approved above your limit, press **Approve payment** or **Return to accounts**.', 'في **اعتماد المدفوعات**، للدفعات التي اعتمدها المدير المالي وتتجاوز حدّك، اضغط **اعتماد الدفع** أو **إعادة للحسابات**.'],
    ['Read **Messages** and check the **Calendar**.', 'اقرأ **الرسائل** وراجع **التقويم**.'],
    ['Follow the business on **Dashboard**, **Branch Scorecard**, **Losses** and **Branch Stock**.', 'تابع سير العمل في **لوحة المتابعة** و**تقييم الفروع** و**الفاقد** و**مخزون الفروع**.'],
    ['Keep **Staff** up to date: new people, people who leave, scheduling facts and schedules.', 'حدّث **الموظفون** أولًا بأول: الأشخاص الجدد، ومن يغادر، وبيانات الجدولة، والجداول.'],
    ['When something changes, use **Users**, **Branches**, **Items** and **Settings**.', 'عند أي تغيير استخدم **المستخدمون** و**الفروع** و**الأصناف** و**الإعدادات**.'],
  ],
  tips: [
    ['HR opens the Staff screens too, to keep the scheduling facts and make the schedules; adding, changing and importing people stays with you.', 'تفتح الموارد البشرية شاشات الموظفين أيضًا لحفظ معطيات الجدولة وإعداد الجداول؛ أما إضافة الموظفين وتعديلهم واستيرادهم فيبقى لك.'],
    ['Nothing with history is deleted: users and items are switched off, branches closed, staff marked as left and schedules put away.', 'لا يُحذف شيء له سجل: يُوقف المستخدم والصنف، ويُغلق الفرع، ويُسجَّل الموظف كمغادر، ويُؤرشف الجدول.'],
  ],
});

H('home', 'ADMIN', {
  title: ['Administration', 'الإدارة'],
  what: ['Your starting page: what is waiting for your approval, and a quick count of users, branches and items.', 'صفحتك الأولى: ما ينتظر موافقتك، مع عدد سريع للمستخدمين والفروع والأصناف.'],
  steps: [
    ['Press **Purchase orders waiting for your approval** to open the purchase orders and approve or reject them.', 'اضغط **أوامر شراء بانتظار موافقتك** لفتح أوامر الشراء والموافقة عليها أو رفضها.', '.tiles'],
    ['Press **Payments waiting for your approval** to see the payments the CFO approved that also need your approval.', 'اضغط **مدفوعات بانتظار اعتمادك** لرؤية الدفعات التي اعتمدها المدير المالي وتحتاج اعتمادك أيضًا.'],
    ['Press **Active users** or **Have not chosen a password yet** to open Users, **Branches** for the branch list, and **Active items** for the items.', 'اضغط **المستخدمون النشطون** أو **لم يختاروا كلمة مرور بعد** لفتح المستخدمين، و**الفروع** لقائمة الفروع، و**الأصناف النشطة** للأصناف.'],
    ['Check the **Order cut-off** line and press **Change** to open Settings.', 'راجع سطر **موعد إغلاق الطلبات** واضغط **تغيير** لفتح الإعدادات.'],
    ['Press **Open the dashboard** to go to the Dashboard.', 'اضغط **افتح لوحة المتابعة** للانتقال إلى لوحة المتابعة.'],
  ],
  tips: [
    ['A highlighted tile means something is waiting for you.', 'البطاقة المميَّزة تعني أن هناك ما ينتظرك.'],
    ['The page refreshes by itself when something new arrives.', 'تتحدّث الصفحة تلقائيًا عند وصول جديد.'],
  ],
});

H('users', 'ADMIN', {
  title: ['Users', 'المستخدمون'],
  what: ['Everyone who can sign in: add logins, switch them off, reset passwords.', 'كل من يستطيع الدخول: أضف الحسابات أو أوقفها أو أعد تعيين كلمات المرور.'],
  steps: [
    ['Type a name or username in the search box.', 'اكتب اسمًا أو اسم مستخدم في مربع البحث.', '#usearch'],
    ['Press **Add user**, fill in **Name**, **Username** and **Role** (and the branch or warehouse when needed), then press **Create user**.', 'اضغط **إضافة مستخدم**، واملأ **الاسم** و**اسم المستخدم** و**الدور** (والفرع أو المستودع عند الحاجة)، ثم اضغط **إنشاء المستخدم**.', '#uadd'],
    ['Give the person the username and temporary password shown; they choose their own at first sign-in.', 'سلّم الشخص اسم المستخدم وكلمة المرور المؤقتة؛ وسيختار كلمة مروره عند أول دخول.'],
    ['Press **Edit** to change the name, or set **Can sign in** to No to switch the login off.', 'اضغط **تعديل** لتغيير الاسم، أو اجعل **يستطيع الدخول** «لا» لإيقاف الحساب.'],
    ['For an active user, press **Reset password** to give a new temporary password; the person is signed out everywhere.', 'للمستخدم النشط اضغط **إعادة تعيين كلمة المرور** لإعطائه كلمة مرور مؤقتة جديدة؛ ويُسجَّل خروجه من كل الأجهزة.'],
    ['Press **View as** to see the ERP with that user’s applications and screens. A bar at the top shows whom you view; press **Stop viewing** in it to return to your own screens.', 'اضغط **العرض كما يراه** لترى النظام بتطبيقات وشاشات ذلك المستخدم. يظهر شريط في الأعلى باسم من تعرض النظام كما يراه؛ اضغط فيه **إيقاف العرض** للعودة إلى شاشاتك.'],
  ],
  tips: [
    ['While you view as another user nothing can be changed. Email, pay and personal files stay closed, and messages, notifications and the calendar stay your own. The change log records when you start and stop.', 'أثناء العرض كمستخدم آخر لا يمكن تغيير أي شيء. يبقى البريد والرواتب والملفات الشخصية مغلقة، وتبقى الرسائل والإشعارات والتقويم خاصة بك. ويُحفظ وقت البدء والتوقف في سجل التغييرات.'],
    ['Users are never deleted, only switched off. You cannot switch off your own login, and one administrator must stay active.', 'لا يُحذف المستخدمون أبدًا، بل يُوقَفون. لا يمكنك إيقاف حسابك، ويجب أن يبقى مدير نظام واحد نشطًا على الأقل.'],
    ['Administrators, the CFO, HR and accountants sign in with a password and a 6-digit code from an authenticator app. If one of them loses their phone, press **Reset authenticator** on their row: they scan a new QR code at their next sign-in. You cannot reset your own.', 'يدخل المسؤولون والمدير المالي والموارد البشرية والمحاسبون بكلمة مرور ورمز من 6 أرقام من تطبيق المصادقة. إذا فقد أحدهم هاتفه، اضغط **إعادة تعيين تطبيق المصادقة** في صفه: يمسح رمز QR جديدًا عند الدخول التالي. لا يمكنك إعادة تعيين حسابك.'],
    ['The temporary password shows only once; a reset also unlocks a locked username.', 'تظهر كلمة المرور المؤقتة مرة واحدة فقط، وإعادة التعيين تفك أيضًا قفل اسم المستخدم.'],
    ['The role and branch cannot be changed later. Drivers are added by the warehouse manager, technicians by the maintenance supervisor.', 'لا يمكن تغيير الدور أو الفرع لاحقًا. يضيف مدير المستودع السائقين، ويضيف مشرف الصيانة الفنيين.'],
  ],
});

H('applications', 'ADMIN', {
  title: ['Applications', 'التطبيقات'],
  what: ['Which applications the others see. Hide one that is still being built, and show it when it is ready.', 'التطبيقات التي يراها الآخرون. أخفِ تطبيقًا ما زال قيد البناء، وأظهره عندما يجهز.'],
  steps: [
    ['Find the application. **Who uses it** lists the roles that have it in their menu.', 'ابحث عن التطبيق. يعرض **من يستخدمه** الأدوار التي يظهر في قائمتها.'],
    ['Switch **Show it** off to hide it from everyone but administrators. It is saved at once.', 'أوقف **إظهاره** لإخفائه عن الجميع عدا مديري النظام. يُحفظ فورًا.'],
    ['Switch it on again when it is ready.', 'شغّله من جديد عندما يجهز.'],
  ],
  tips: [
    ['You still see a hidden application, marked **Hidden** on the first screen.', 'تبقى أنت ترى التطبيق المخفي، وعليه علامة **مخفي** في الشاشة الأولى.'],
    ['Hiding changes what people see, not what their role is allowed to do. Nothing is deleted.', 'الإخفاء يغيّر ما يراه الناس لا ما تسمح به أدوارهم. ولا يُحذف شيء.'],
    ['Hiding **Branch POS** also takes the POS till off the branch’s first screen in the phone app.', 'إخفاء **نقاط البيع في الفروع** يزيل أيضًا جهاز البيع من الشاشة الأولى للفرع في تطبيق الجوال.'],
  ],
});

H('branches', 'ADMIN', {
  title: ['Branches', 'الفروع'],
  what: ['The list of branches. Each branch has its own login for ordering and receiving.', 'قائمة الفروع. لكل فرع حساب دخول خاص به للطلب والاستلام.'],
  steps: [
    ['Press **Add branch**, type the **Branch name** and press **Create branch**.', 'اضغط **إضافة فرع**، واكتب **اسم الفرع**، ثم اضغط **إنشاء الفرع**.', '#badd'],
    ['The branch gets a code and a login. Give the username and temporary password shown to the branch.', 'يحصل الفرع على رمز وحساب دخول. سلّم الفرع اسم المستخدم وكلمة المرور المؤقتة الظاهرين.'],
    ['Read each row: **Code**, **Login**, **Default driver**, number of **Orders** and **Status**.', 'راجع كل صف: **الرمز** و**الدخول** و**السائق الافتراضي** وعدد **الطلبات** و**الحالة**.'],
    ['Press **Edit** to rename a branch, or set **Open** to No to close it.', 'اضغط **تعديل** لتغيير اسم الفرع، أو اجعل **مفتوح** «لا» لإغلاقه.'],
  ],
  tips: [
    ['Closing a branch switches off its logins; its orders and history are kept. A branch with orders still in progress cannot be closed.', 'إغلاق الفرع يوقف حسابات دخوله، وتبقى طلباته وسجله محفوظة. لا يمكن إغلاق فرع لديه طلبات قيد التنفيذ.'],
    ['Reopening a branch does not switch its login back on: do that in **Users**.', 'إعادة فتح الفرع لا تعيد تشغيل حساب دخوله: افعل ذلك من **المستخدمون**.'],
    ['The default driver and delivery order are set by the warehouse manager under **Drivers & Picking**.', 'يحدد مدير المستودع السائق الافتراضي وترتيب التوصيل من **السائقون والتجهيز**.'],
  ],
});

H('items', 'ADMIN', {
  title: ['Items', 'الأصناف'],
  what: ['What the warehouse and the factory stock and supply. Add items, change them, or switch them off.', 'ما يخزّنه ويورّده المستودع والمصنع. أضف الأصناف أو عدّلها أو أوقفها.'],
  steps: [
    ['Choose **Warehouse** or **Factory** at the top of the list.', 'اختر **المستودع** أو **المصنع** أعلى القائمة.', '.card-h .seg'],
    ['Type a code or name in the search box.', 'اكتب رمزًا أو اسمًا في مربع البحث.', '#isearch'],
    ['Press **Add item**, fill in **Code**, **English name**, **Arabic name**, **Category** (or **…or a new category**), **Unit**, the barcode and **Branches can order it**, then press **Add item**.', 'اضغط **إضافة صنف**، واملأ **الرمز** و**الاسم بالإنجليزية** و**الاسم بالعربية** و**الفئة** (أو **…أو فئة جديدة**) و**الوحدة** والباركود و**يمكن للفروع طلبه**، ثم اضغط **إضافة صنف**.', '#iadd'],
    ['The new item goes to the list you have open (warehouse or factory).', 'يُضاف الصنف الجديد إلى القائمة المفتوحة أمامك (المستودع أو المصنع).'],
    ['To give an item a picture, press **Choose picture** while adding or editing it, then save. Branches and pickers see it beside the name and tap it to see it large.', 'لإضافة صورة للصنف، اضغط **اختر صورة** أثناء إضافته أو تعديله ثم احفظ. تظهر للفروع وللتجهيز بجانب الاسم، وبالضغط عليها تظهر كبيرة.'],
    ['Press **Edit** to change an item; set **In use** to No to switch it off.', 'اضغط **تعديل** لتغيير صنف؛ واجعل **مستخدم** «لا» لإيقافه.'],
  ],
  tips: [
    ['Codes cannot be changed and items are never deleted: switch an item off so its history stays.', 'لا يمكن تغيير الرمز ولا تُحذف الأصناف أبدًا: أوقف الصنف ليبقى سجله.'],
    ['Two items cannot have the same barcode.', 'لا يمكن أن يحمل صنفان الباركود نفسه.'],
    ['Cost prices are set by accounts under **Item Costs**.', 'تحدد الحسابات أسعار التكلفة من **تكاليف الأصناف**.'],
  ],
});

H('settings', 'ADMIN', {
  title: ['Settings', 'الإعدادات'],
  what: ['Rules for every branch: the order cut-off, your approval limits and recurring payments.', 'قواعد لكل الفروع: موعد إغلاق الطلبات، وحدود موافقتك، والمدفوعات المتكررة.'],
  steps: [
    ['In **Order cut-off**, set the time and **On which day** (no time means no cut-off), then **Save settings**.', 'في **موعد إغلاق الطلبات** حدّد الوقت و**في أي يوم** (بلا وقت يعني بلا إغلاق)، ثم **حفظ الإعدادات**.', '#sf'],
    ['In **Purchase orders**, set your approval amount, delivery days and days of stock, then **Save purchasing settings**.', 'في **أوامر الشراء** حدّد مبلغ موافقتك وأيام التوريد وأيام المخزون، ثم **حفظ إعدادات الشراء**.', '#pf2'],
    ['In **Payments to suppliers**, set the amount above which you also approve (empty switches it off), then **Save payment settings**.', 'في **المدفوعات للموردين** حدّد المبلغ الذي تعتمد فوقه أيضًا (الفارغ يوقف ذلك)، ثم **حفظ إعدادات المدفوعات**.', '#pf3'],
    ['In **Recurring payments**, under **When a payment stays unpaid**, set the hours before the e-mail and before the escalation, choose the shared mailbox that sends, and type the system address for the links, then **Save**.', 'في **المدفوعات المتكررة** تحت **عندما تبقى دفعة دون سداد** حدّد الساعات قبل البريد الإلكتروني وقبل التصعيد، واختر صندوق البريد المشترك الذي يرسل، واكتب عنوان النظام للروابط، ثم **حفظ**.', '[name=email_hours]'],
    ['In **Recurring payments**, set the days ahead, the week start and the reminders, then **Save**.', 'في **المدفوعات المتكررة** حدّد الأيام مسبقًا وبداية الأسبوع والتذكيرات، ثم **حفظ**.', '#pf4'],
    ['Use the **Cost Centers** and **Expense Categories** links to open those lists.', 'استخدم رابطي **مراكز التكلفة** و**فئات المصروفات** لفتح هاتين القائمتين.'],
  ],
  tips: [
    ['Each box saves on its own; what you typed in the others is kept.', 'كل مربع يُحفظ وحده، ويبقى ما كتبته في المربعات الأخرى.'],
    ['After the cut-off, branches cannot send or change that day\'s order; the warehouse can still adjust accepted quantities.', 'بعد موعد الإغلاق لا تستطيع الفروع إرسال طلب ذلك اليوم أو تعديله، ويبقى بإمكان المستودع تعديل الكميات المقبولة.'],
    ['A due payment that stays unpaid, or a payment request the CFO has not answered, is shown in the system at once, e-mailed after 24 hours and sent up to you and the General Manager after 48 hours. People enter their e-mail address under My notifications.', 'الدفعة المستحقة التي تبقى دون سداد، أو طلب الدفع الذي لم يرد عليه المدير المالي، يظهر في النظام فورًا، ويُرسل بالبريد بعد 24 ساعة، ويُرفع إليك وإلى المدير العام بعد 48 ساعة. يُدخل كل شخص بريده الإلكتروني في «إشعاراتي».'],
    ['The CFO approves every supplier payment first; you approve only those above your amount.', 'يعتمد المدير المالي كل دفعة للموردين أولًا، وأنت تعتمد فقط ما يتجاوز مبلغك.'],
  ],
});

H('staff', 'ADMIN HR_MANAGER', {
  title: ['Staff', 'الموظفون'],
  what: ['Everyone who works for the company: number, name, job, department and workplace. The administrator adds and changes people; HR reads the list and keeps the scheduling facts.', 'كل من يعمل في الشركة: الرقم والاسم والوظيفة والقسم ومكان العمل. يضيف مدير النظام الموظفين ويعدّلهم؛ وتقرأ الموارد البشرية القائمة وتحفظ معطيات الجدولة.'],
  steps: [
    ['Use the tabs at the top to reach **Facts check**, **Workplaces**, **Rules**, **Schedules**, **Import** and **Import history**.', 'استخدم الأزرار العلوية للوصول إلى **فحص البيانات** و**أماكن العمل** و**القواعد** و**الجداول** و**استيراد** و**سجل الاستيراد**.'],
    ['Filter by **Search**, **Job**, **Department**, **Workplace** and **Status** (people working now by default), then press **Show**.', 'صفِّ القائمة حسب **بحث** و**الوظيفة** و**القسم** و**مكان العمل** و**الحالة** (من هم على رأس العمل افتراضيًا)، ثم اضغط **عرض**.'],
    ['Press a person\'s row to open their page.', 'اضغط على صف الشخص لفتح صفحته.'],
    ['Press **Add a person** to type in someone new.', 'اضغط **إضافة موظف** لإدخال شخص جديد يدويًا.', 'a[href="#/staff/new"]'],
    ['Press **Excel** or **Print / PDF** to take the list out.', 'اضغط **إكسل** أو **طباعة / PDF** لإخراج القائمة.', '[data-xlsx]'],
    ['When the list is empty, press **Import from a file** to bring in your own staff file.', 'إذا كانت القائمة فارغة، اضغط **استيراد من ملف** لإدخال ملف موظفيك.'],
  ],
  tips: [
    ['Nobody is ever deleted: people who leave are marked as left and keep all their records.', 'لا يُحذف أحد أبدًا: من يغادر يُسجَّل كمغادر وتبقى كل سجلاته.'],
    ['People are never invented, and the staff list holds no pay details.', 'لا تُختلق أسماء أبدًا، ولا تحتوي قائمة الموظفين على أي بيانات رواتب.'],
  ],
});

H('staff/new', 'ADMIN', {
  title: ['Add a person', 'إضافة موظف'],
  what: ['Type in one new person by hand. Enter only what you know; anything left empty stays empty.', 'أدخل شخصًا جديدًا يدويًا. أدخل ما تعرفه فقط؛ وما يُترك فارغًا يبقى فارغًا.'],
  steps: [
    ['Enter the **Staff number** and **Name**; both are required.', 'أدخل **رقم الموظف** و**الاسم**؛ وكلاهما مطلوب.', '#stf'],
    ['Add **Name in English (optional)**, **Job** and **Department** if you know them; the boxes suggest values already used.', 'أضف **الاسم بالإنجليزية (اختياري)** و**الوظيفة** و**القسم** إن كنت تعرفها؛ وتقترح المربعات قيمًا مستخدمة من قبل.'],
    ['In **Works at**, choose the branch, or choose **Not a branch** and type the **Other workplace (head office, call center…)**.', 'في **يعمل في** اختر الفرع، أو اختر **ليس فرعًا** واكتب **مكان عمل آخر (الإدارة، مركز الاتصال…)**.', '#stbr'],
    ['Add a **Note (optional)** and press **Save**; the person\'s page opens.', 'أضف **ملاحظة (اختياري)** واضغط **حفظ**؛ فتُفتح صفحة الشخص.'],
    ['Press **Cancel** to go back without saving.', 'اضغط **إلغاء** للرجوع دون حفظ.'],
  ],
  tips: [
    ['A staff number can be used only once and may have letters, numbers and - . / (at most 20 characters).', 'لا يُستخدم رقم الموظف إلا مرة واحدة، ويمكن أن يحتوي حروفًا وأرقامًا و- . / (20 خانة على الأكثر).'],
    ['To add many people at once, use **Import** instead.', 'لإضافة أشخاص كثيرين دفعة واحدة، استخدم **استيراد**.'],
  ],
});

H('staff/:id/edit', 'ADMIN', {
  title: ['Edit person', 'تعديل بيانات الموظف'],
  what: ['Change one person\'s number, name, job, department, workplace or note.', 'غيّر رقم الشخص أو اسمه أو عمله أو قسمه أو مكان عمله أو الملاحظة.'],
  steps: [
    ['Change what you need in **Staff number**, **Name**, **Name in English (optional)**, **Job** or **Department**.', 'غيّر ما تحتاجه في **رقم الموظف** أو **الاسم** أو **الاسم بالإنجليزية (اختياري)** أو **الوظيفة** أو **القسم**.', '#stf'],
    ['In **Works at**, choose the branch, or choose **Not a branch** and type the **Other workplace (head office, call center…)**.', 'في **يعمل في** اختر الفرع، أو اختر **ليس فرعًا** واكتب **مكان عمل آخر (الإدارة، مركز الاتصال…)**.', '#stbr'],
    ['Press **Save**; the person\'s page opens and the change is listed in its **History**.', 'اضغط **حفظ**؛ فتُفتح صفحة الشخص ويظهر التغيير في **السجل**.'],
    ['Press **Cancel** to go back without saving.', 'اضغط **إلغاء** للرجوع دون حفظ.'],
  ],
  tips: [
    ['To record that someone left, use **Mark as left** on their page; people are never deleted.', 'لتسجيل مغادرة شخص استخدم **تسجيل المغادرة** في صفحته؛ فلا يُحذف أحد أبدًا.'],
    ['Emptying a box clears that detail; nothing is filled in for you.', 'إفراغ أي مربع يمسح تلك المعلومة، ولا يُملأ شيء نيابةً عنك.'],
  ],
});

H('staff/:id', 'ADMIN HR_MANAGER', {
  title: ['Staff member', 'بيانات الموظف'],
  what: ['Everything recorded about one person: details, scheduling facts, the schedules they are on, and the history of changes.', 'كل ما سُجّل عن شخص واحد: بياناته، وبيانات الجدولة، والجداول التي يظهر فيها، وسجل التغييرات.'],
  steps: [
    ['Press **Edit** to change the person\'s details.', 'اضغط **تعديل** لتغيير بيانات الشخص.'],
    ['When someone leaves, press **Mark as left**, enter the **Last day** and an optional reason, and confirm.', 'عند مغادرة شخص اضغط **تسجيل المغادرة**، وأدخل **آخر يوم عمل** وسببًا إن أردت، ثم أكّد.', '#left'],
    ['If they come back, press **Working again** and write the **Reason**.', 'إذا عاد، اضغط **عاد إلى العمل** واكتب **السبب**.', '#back'],
    ['In **Scheduling facts**, press **Edit facts** to record jobs, shifts, day off and branches.', 'في **بيانات الجدولة** اضغط **تعديل البيانات** لتسجيل الأعمال والورديات ويوم الإجازة والفروع.'],
    ['Under **Schedules**, press a schedule to see this person\'s days in it.', 'في **الجداول** اضغط على جدول لرؤية أيام هذا الشخص فيه.'],
    ['**History** shows every change: when, by whom and what changed.', 'يعرض **السجل** كل تغيير: متى، ومن قام به، وما الذي تغيّر.'],
    ['Press **Staff list** to go back.', 'اضغط **قائمة الموظفين** للرجوع.'],
  ],
  tips: [
    ['A person marked as left is never deleted: they keep all their records and only stop appearing among the people working now.', 'لا يُحذف من سُجّل كمغادر أبدًا: تبقى كل سجلاته، ويتوقف فقط عن الظهور ضمن من هم على رأس العمل.'],
    ['The last day cannot be in the future.', 'لا يمكن أن يكون آخر يوم عمل في المستقبل.'],
  ],
});

H('staff/import', 'ADMIN', {
  title: ['Import staff from a file', 'استيراد الموظفين من ملف'],
  what: ['Bring in your own staff file (.json). It adds new people and updates changed details; it never removes anyone.', 'أدخل ملف موظفيك (‎.json). يضيف الأشخاص الجدد ويحدّث البيانات المتغيرة، ولا يحذف أحدًا أبدًا.'],
  steps: [
    ['Choose the file in **Staff file (.json)**. Nothing is saved yet.', 'اختر الملف في **ملف الموظفين (‎.json)**. لا يُحفظ شيء بعد.', '#stfile'],
    ['Check **New people**, **Will change**, **No change** and **Not imported**, and the lists below.', 'راجع **أشخاص جدد** و**سيتغيّر** و**بلا تغيير** و**لم يُستورد**، والقوائم تحتها.', '#stprev'],
    ['If **Where do these workplaces belong?** appears, choose the branch for each name, or **Not a branch (keep the name)**. The choice is remembered.', 'إذا ظهر **إلى أين تنتمي أماكن العمل هذه؟** فاختر الفرع لكل اسم، أو **ليس فرعًا (احتفظ بالاسم)**. ويُحفظ الاختيار.'],
    ['Press **Import** and confirm; the staff list opens.', 'اضغط **استيراد** وأكّد؛ فتُفتح قائمة الموظفين.', '#stgo'],
    ['For days off, shifts and other scheduling facts, press **Import staffing facts**.', 'لأيام الإجازة والورديات وبقية بيانات الجدولة، اضغط **استيراد بيانات التوظيف**.', 'a[href="#/staff/facts-import"]'],
  ],
  tips: [
    ['Each row needs a number and a name; **Not imported** says why a row was left out.', 'يحتاج كل صف رقمًا واسمًا؛ وتوضح قائمة **لم يُستورد** سبب استبعاد أي صف.'],
    ['People not in the file stay as they are, and people marked as left stay left.', 'من ليس في الملف يبقى كما هو، ومن سُجّل كمغادر يبقى كذلك.'],
    ['An empty value in the file never wipes what is already recorded.', 'القيمة الفارغة في الملف لا تمسح أبدًا ما سُجّل من قبل.'],
  ],
});

H('staff/imports', 'ADMIN', {
  title: ['Import history', 'سجل الاستيراد'],
  what: ['Every staff file that was imported: when, by whom, and what it did.', 'كل ملفات الموظفين التي استُوردت: متى، ومن استوردها، وما الذي فعلته.'],
  steps: [
    ['Read each line: **When**, **By**, **File** and **Rows**.', 'راجع كل سطر: **متى** و**بواسطة** و**الملف** و**الصفوف**.'],
    ['Compare **New**, **Changed**, **No change** and **Not imported** to see what each import did.', 'قارن **جديد** و**تغيّر** و**بلا تغيير** و**لم يُستورد** لترى ما فعله كل استيراد.'],
    ['To bring in a new file, open the **Import** tab.', 'لإدخال ملف جديد افتح **استيراد**.'],
  ],
  tips: [
    ['Staffing facts imports are listed here too.', 'تظهر هنا أيضًا عمليات استيراد بيانات التوظيف.'],
    ['This page only shows; nothing here can be changed or undone.', 'هذه الصفحة للعرض فقط؛ لا يمكن تغيير شيء فيها أو التراجع عنه.'],
  ],
});

H('staff/check', 'ADMIN HR_MANAGER', {
  title: ['Facts check', 'فحص البيانات'],
  what: ['What is recorded so far about people and workplaces, and what does not fit together. It only points; it changes nothing.', 'ما سُجّل حتى الآن عن الأشخاص وأماكن العمل، وما لا يتوافق. الصفحة تشير فقط ولا تغيّر شيئًا.'],
  steps: [
    ['Read the tiles: **Working now**, **Have facts recorded**, **Facts confirmed**, **On the schedule** and **No facts yet**.', 'راجع البطاقات: **على رأس العمل** و**لهم بيانات مسجَّلة** و**بيانات مؤكَّدة** و**ضمن الجدول** و**بلا بيانات بعد**.', '.tiles'],
    ['Press **Questions waiting for the owner** to open the Rules page.', 'اضغط **أسئلة بانتظار المالك** لفتح صفحة القواعد.'],
    ['In **People to look at**, read **Why it is listed**, then press the row to open the person.', 'في **أشخاص للمراجعة** اقرأ **سبب الإدراج**، ثم اضغط الصف لفتح صفحة الشخص.'],
    ['In **Workplaces to look at**, press a workplace to fill in what is not recorded yet.', 'في **أماكن عمل للمراجعة** اضغط على مكان العمل لإكمال ما لم يُسجَّل بعد.'],
    ['Press **Excel** or **Print / PDF** to take the list out.', 'اضغط **إكسل** أو **طباعة / PDF** لإخراج القائمة.', '[data-xlsx]'],
  ],
  tips: [
    ['Only people working now whose scheduling is **On the schedule** are checked.', 'يُفحص فقط من هم على رأس العمل وجدولتهم **ضمن الجدول**.'],
    ['It points at missing or clashing facts, open branches with missing facts, and branches given the same support priority.', 'تشير إلى البيانات الناقصة أو المتعارضة، والفروع المفتوحة الناقصة بياناتها، والفروع التي لها أولوية الدعم نفسها.'],
  ],
});

H('staff/places', 'ADMIN HR_MANAGER', {
  title: ['Workplaces', 'أماكن العمل'],
  what: ['What the schedule needs to know about each branch and other workplace.', 'ما يحتاج الجدول معرفته عن كل فرع ومكان عمل آخر.'],
  steps: [
    ['Read each row: **People** working there now, **Shifts**, **Own shift times** and **Support priority**.', 'راجع كل صف: عدد **الأشخاص** العاملين فيه الآن، و**الورديات**، و**أوقات ورديات خاصة**، و**أولوية الدعم**.'],
    ['See whether **Opening hours**, **People needed** and **Busy days** are **Recorded** or **Not recorded**.', 'تحقّق هل **ساعات العمل** و**العدد المطلوب** و**أيام الازدحام** في حالة **تم التسجيل** أو **غير مسجَّل**.'],
    ['Press a row to open the workplace and fill in its facts.', 'اضغط على صف لفتح مكان العمل وإدخال بياناته.'],
    ['Press **Excel** or **Print / PDF** to take the list out.', 'اضغط **إكسل** أو **طباعة / PDF** لإخراج القائمة.', '[data-xlsx]'],
  ],
  tips: [
    ['A place that is not a branch shows **(not a branch)** after its name.', 'المكان الذي ليس فرعًا يظهر بجانب اسمه **(ليس فرعًا)**.'],
  ],
});

H('staff/place', 'ADMIN HR_MANAGER', {
  title: ['Workplace', 'مكان العمل'],
  what: ['Record the facts a schedule needs about one branch or workplace.', 'سجّل البيانات التي يحتاجها الجدول عن فرع أو مكان عمل واحد.'],
  steps: [
    ['Choose **Shifts** (**Day and evening** or **Evening only**) and the **Support services priority (1 = gets support first)**.', 'اختر **الورديات** (**نهاري ومسائي** أو **مسائي فقط**) و**أولوية خدمات الدعم (1 = يحصل على الدعم أولًا)**.', '#spf'],
    ['Enter shift times only if this place has its own; empty times use the Rules page.', 'أدخل أوقات الورديات فقط إذا كانت لهذا المكان أوقات خاصة؛ فالأوقات الفارغة تأخذ أوقات صفحة القواعد.'],
    ['In **Opening hours**, enter **Opens** and **Closes** for each day, tick **Closed all day** where needed, and set the **Busy rank (1 = busiest)**.', 'في **ساعات العمل** أدخل **يفتح** و**يغلق** لكل يوم، وضع علامة على **مغلق طوال اليوم** عند الحاجة، وحدّد **ترتيب الازدحام (1 = الأكثر ازدحامًا)**.'],
    ['In **People needed on each shift**, enter how many of each job are needed on the day and evening shift.', 'في **العدد المطلوب في كل وردية** أدخل عدد المطلوبين من كل عمل في الوردية النهارية والمسائية.'],
    ['Add a **Note** and press **Save** to return to Workplaces; **Cancel** goes back without saving.', 'أضف **ملاحظة** واضغط **حفظ** للرجوع إلى أماكن العمل؛ و**إلغاء** يرجع دون حفظ.'],
  ],
  tips: [
    ['Empty means not recorded; 0 means nobody is needed.', 'الفارغ يعني غير مسجَّل، و0 يعني لا حاجة لأحد.'],
    ['A closing time after midnight is fine (for example 01:00). Each open day needs both times.', 'وقت الإغلاق بعد منتصف الليل مقبول (مثلًا 01:00). وكل يوم عمل يحتاج الوقتين معًا.'],
  ],
});

H('staff/rules', 'ADMIN HR_MANAGER', {
  title: ['Scheduling rules', 'قواعد الجدولة'],
  what: ['The rules every schedule must follow, and the questions still waiting for your decision.', 'القواعد التي يجب أن يتبعها كل جدول، والأسئلة التي ما زالت تنتظر قرارك.'],
  steps: [
    ['Press **Add a question** to note something that needs a decision.', 'اضغط **إضافة سؤال** لتسجيل أمر يحتاج قرارًا.', '#qadd'],
    ['Under **Waiting for the owner**, press **Record the decision** and write what was decided.', 'في **بانتظار المالك** اضغط **تسجيل القرار** واكتب ما تقرر.'],
    ['Open **Decided** to see past decisions; press **Reopen** to put a question back on the list.', 'افتح **تم البتّ فيها** لرؤية القرارات السابقة، واضغط **إعادة فتح** لإرجاع سؤال إلى القائمة.'],
    ['Fill in the rules, such as **Days off per week**, **Most days in a row** and **Two shifts in one day**.', 'املأ القواعد، مثل **أيام الإجازة في الأسبوع** و**أقصى عدد أيام متتالية** و**ورديتان في يوم واحد**.', '#srf'],
    ['Tick **No days off on**, enter the **Usual shift times**, and fill in the text boxes, such as **Ramadan and holidays**.', 'حدّد **لا إجازات في**، وأدخل **أوقات الورديات المعتادة**، واملأ مربعات النص، مثل **رمضان والعطلات**.'],
    ['Press **Save the rules**.', 'اضغط **حفظ القواعد**.'],
  ],
  tips: [
    ['Recording a decision does not change any fact or rule; change those on their own pages.', 'تسجيل القرار لا يغيّر أي بيانات أو قواعد؛ غيّرها من صفحاتها.'],
    ['Anything left empty stays **Not recorded**.', 'ما يُترك فارغًا يبقى **غير مسجَّل**.'],
  ],
});

H('staff/facts-import', 'ADMIN', {
  title: ['Import staffing facts', 'استيراد بيانات التوظيف'],
  what: ['Bring in the staffing facts sheet: people\'s scheduling facts, workplace facts, rules and open questions.', 'أدخل ورقة بيانات التوظيف: بيانات جدولة الأشخاص، وبيانات أماكن العمل، والقواعد، والأسئلة المفتوحة.'],
  steps: [
    ['Choose **The whole folder**, or pick files under **Or choose files (.json)**. Nothing is saved yet.', 'اختر **المجلد كاملًا**، أو اختر ملفات من **أو اختر ملفات (‎.json)**. لا يُحفظ شيء بعد.', '#sfdir'],
    ['Check the counts and lists: what changes, **New people**, notes, and what is **Not imported** and why.', 'راجع الأعداد والقوائم: ما سيتغيّر، و**أشخاص جدد**، والملاحظات، وما **لم يُستورد** وسببه.', '#sfprev'],
    ['If **Where do these workplaces belong?** appears, choose the branch for each name, or **Not a branch (keep the name)**.', 'إذا ظهر **إلى أين تنتمي أماكن العمل هذه؟** فاختر الفرع لكل اسم، أو **ليس فرعًا (احتفظ بالاسم)**.'],
    ['Press **Import** and confirm; the Facts check opens.', 'اضغط **استيراد** وأكّد؛ فتُفتح صفحة فحص البيانات.', '#sfgo'],
  ],
  tips: [
    ['Only what the files contain is applied; everything else stays as it is.', 'يُطبَّق ما في الملفات فقط، وكل ما عداه يبقى كما هو.'],
    ['A staff number that is not in the staff list is not imported.', 'رقم الموظف غير الموجود في قائمة الموظفين لا يُستورد.'],
    ['Someone marked as left in the sheet with a leaving date that is not in the future is marked as left, never deleted.', 'من سُجّل في الورقة كمغادر بتاريخ مغادرة غير مستقبلي يُسجَّل كمغادر ولا يُحذف.'],
    ['Questions in the files go to **Waiting for the owner** on the Rules page.', 'الأسئلة الموجودة في الملفات تُضاف إلى **بانتظار المالك** في صفحة القواعد.'],
  ],
});

H('staff/:id/facts', 'ADMIN HR_MANAGER', {
  title: ['Scheduling facts', 'بيانات الجدولة'],
  what: ['Record what a schedule needs to know about one person. Fill in only what you know; the system never guesses.', 'سجّل ما يحتاج الجدول معرفته عن شخص واحد. املأ ما تعرفه فقط؛ فالنظام لا يخمّن أبدًا.'],
  steps: [
    ['Choose **Scheduling** (**On the schedule**, **Not on branch schedules** or **On leave**) and add a **Status note (optional)**.', 'اختر **الجدولة** (**ضمن الجدول** أو **خارج جداول الفروع** أو **في إجازة**) وأضف **ملاحظة الحالة (اختياري)**.', '#sff'],
    ['Enter **Daily hours**, **Day off** and **Covers others\' days off?**.', 'أدخل **ساعات العمل اليومية** و**يوم الإجازة** و**هل يغطي أيام إجازة غيره؟**.'],
    ['Tick **Jobs they can do**, **Shifts allowed** and **Days they cannot work**.', 'حدّد **الأعمال التي يستطيع أداءها** و**الورديات المسموحة** و**أيام لا يستطيع العمل فيها**.'],
    ['Choose up to five preferred branches in order, and tick the **Branches they can cover**.', 'اختر حتى خمسة فروع مفضلة بالترتيب، وحدّد **الفروع التي يمكنه تغطيتها**.'],
    ['Write a **Scheduling note**, tick **These facts are confirmed** once checked, and press **Save**.', 'اكتب **ملاحظة الجدولة**، وضع علامة على **هذه البيانات مؤكَّدة** بعد التحقق، ثم اضغط **حفظ**.'],
    ['Press **Cancel** to go back to the person without saving.', 'اضغط **إلغاء** للرجوع إلى صفحة الشخص دون حفظ.'],
  ],
  tips: [
    ['Anything left empty stays **Not recorded**.', 'ما يُترك فارغًا يبقى **غير مسجَّل**.'],
    ['Every change is kept in the person\'s **History**.', 'كل تغيير يُحفظ في **السجل** الخاص بالشخص.'],
  ],
});

H('staff/schedules', 'ADMIN HR_MANAGER', {
  title: ['Schedules', 'الجداول'],
  what: ['Who works where on which day. A schedule is loaded from your own plan file exactly as it is, or made as a draft by the schedule builder. Every change after that is kept.', 'من يعمل أين وفي أي يوم. يُحمَّل الجدول من ملف خطتك كما هو تمامًا، أو يُعدّه منشئ الجداول كمسودة. ويُحفظ كل تغيير بعد ذلك.'],
  steps: [
    ['Press **Load a schedule file** to bring in a new plan.', 'اضغط **تحميل ملف جدول** لإدخال خطة جديدة.', 'a[href="#/staff/schedules/import"]'],
    ['Press **Build the next schedule** to have a draft made for the next period.', 'اضغط **إنشاء الجدول التالي** ليُعَدّ لك مسودة للفترة التالية.', 'a[href="#/staff/schedules/build"]'],
    ['Read each line: who it is for (branches or call center), **Days**, **Version**, **People**, **Shifts**, **Status** and **Last change**.', 'راجع كل سطر: لمن الجدول (الفروع أو مركز الاتصال)، و**أيام** و**الإصدار** و**الأشخاص** و**الورديات** و**الحالة** و**آخر تغيير**.'],
    ['Press a schedule\'s name to open it.', 'اضغط على اسم الجدول لفتحه.'],
  ],
  tips: [
    ['A schedule that is **In use** can be changed; one that is **Put away** is kept as it was and cannot be changed.', 'الجدول الذي حالته **مستخدم** يمكن تغييره؛ أما **مؤرشف** فيبقى كما كان ولا يمكن تغييره.'],
    ['A **Draft** is not in use until you open it and press **Start using it**.', 'الجدول الذي حالته **مسودة** لا يُستخدم حتى تفتحه وتضغط **ابدأ استخدامه**.'],
    ['Schedules are never deleted, only put away. The system never changes a schedule in use by itself.', 'لا تُحذف الجداول أبدًا، بل تُؤرشف. والنظام لا يغيّر الجدول المستخدم من تلقاء نفسه.'],
  ],
});

H('staff/schedules/import', 'ADMIN HR_MANAGER', {
  title: ['Load a schedule file', 'تحميل ملف جدول'],
  what: ['Bring in a schedule exactly as it is in your file. Nothing is worked out, filled in or corrected.', 'أدخل الجدول كما هو في ملفك تمامًا. لا يُحسب شيء ولا يُكمَل ولا يُصحَّح.'],
  steps: [
    ['Choose the file in **Schedule file (.json)** (cashier and support services plan, or call center plan) and check the tiles. Nothing is saved yet.', 'اختر الملف في **ملف الجدول (.json)** (خطة الكاشير وخدمات الدعم، أو خطة مركز الاتصال) وراجع البطاقات. لا يُحفظ شيء بعد.', '#scf'],
    ['If **This must be put right before the file can be loaded** appears, correct your file and choose it again.', 'إذا ظهر **يجب تصحيح هذا قبل تحميل الملف** فصحّح ملفك واختره مرة أخرى.'],
    ['If **Where do these workplaces belong?** appears, choose the branch for each name, or **Not a branch (keep the name)**.', 'إذا ظهر **إلى أين تنتمي أماكن العمل هذه؟** فاختر الفرع لكل اسم، أو **ليس فرعًا (احتفظ بالاسم)**.'],
    ['For a call center plan, match each first name to a person; **Use the suggestion ★** picks the suggested one. Check every line.', 'في خطة مركز الاتصال اربط كل اسم أول بشخص؛ و**استخدم الاقتراح ★** يختار الشخص المقترح. راجع كل سطر.'],
    ['Check the **Name of the schedule**, press **Load** and confirm; the schedule opens.', 'راجع **اسم الجدول**، واضغط **تحميل** وأكّد؛ فيُفتح الجدول.', '#scgo'],
  ],
  tips: [
    ['Everyone in the file must already be in the staff list.', 'يجب أن يكون كل من في الملف موجودًا في قائمة الموظفين.'],
    ['Only one schedule of each kind can be in use for the same days: put the old one away first.', 'لا يُستخدم إلا جدول واحد من كل نوع للأيام نفسها: أرشف القديم أولًا.'],
  ],
});

H('staff/schedules/build', 'ADMIN HR_MANAGER', {
  title: ['Build the next schedule', 'إنشاء الجدول التالي'],
  what: ['Make a draft for the next period from the last schedule, the staffing facts and the rules. Nothing is guessed: what is not recorded is listed.', 'أعِدّ مسودة للفترة التالية من الجدول السابق وبيانات التوظيف والقواعد. لا شيء يُخمَّن: ما ليس مسجَّلًا يُذكر في قائمة.'],
  steps: [
    ['Choose **Cashiers and support services** or **Call center** at the top.', 'اختر **الكاشير وخدمات الدعم** أو **مركز الاتصال** في الأعلى.'],
    ['In **Start from** pick the schedule to carry on from (usually the one in use), or **Nothing earlier: only the facts and the rules**.', 'في **البدء من** اختر الجدول الذي يُكمَل منه (عادةً الجدول المستخدم)، أو **لا شيء سابق: البيانات والقواعد فقط**.', '#sbbase'],
    ['Check the **First day** and the **Weeks**, and write a **Name of the draft** if you want one.', 'راجع **اليوم الأول** و**أسابيع**، واكتب **اسم المسودة** إن أردت.', '#sbstart'],
    ['Call center: write the **Agents on the day shift each day** and tick the agents. Branches: tick the standby days.', 'مركز الاتصال: اكتب **موظفو الوردية النهارية كل يوم** وحدّد الموظفين. الفروع: حدّد أيام الاحتياط.'],
    ['Read **The rules it follows**. If one is wrong, press **Change the rules** first.', 'راجع **القواعد التي يتبعها**. إذا كانت إحداها خاطئة فاضغط **تغيير القواعد** أولًا.'],
    ['Press **Check the draft**. Nothing is saved yet.', 'اضغط **مراجعة المسودة**. لا يُحفظ شيء بعد.', '#sbcheck'],
    ['Read the tiles and the lists below them. If **This must be put right before the draft can be made** appears, put it right and check again.', 'راجع البطاقات والقوائم تحتها. إذا ظهر **يجب تصحيح هذا قبل إعداد المسودة** فصحّحه ثم راجع مرة أخرى.'],
    ['Press **Save as a draft** and confirm. The draft opens.', 'اضغط **حفظ كمسودة** وأكّد. فتُفتح المسودة.'],
  ],
  tips: [
    ['The builder only uses what is recorded. To get a better draft, complete the facts it lists, then check again.', 'منشئ الجداول يستخدم المسجَّل فقط. لمسودة أفضل أكمل البيانات التي يذكرها، ثم راجع مرة أخرى.'],
    ['It does not read written rules or notes. Check those by hand.', 'لا يقرأ القواعد المكتوبة نصًّا ولا الملاحظات. راجعها يدويًا.'],
    ['If you change anything on the page, press **Check the draft** again before saving.', 'إذا غيّرت أي شيء في الصفحة فاضغط **مراجعة المسودة** مرة أخرى قبل الحفظ.'],
  ],
});

H('staff/schedules/:id', 'ADMIN HR_MANAGER', {
  title: ['Schedule', 'الجدول'],
  what: ['View one schedule, change one day at a time and spot gaps. Every change is logged.', 'اعرض جدولًا واحدًا، وغيّر يومًا في كل مرة، واكتشف النواقص. كل تغيير يُسجَّل.'],
  steps: [
    ['Pick a view (**By person**, **By branch**, **One person**, **To look at**, **Change log**), the job and the **Week**.', 'اختر عرضًا (**حسب الشخص**، **حسب الفرع**، **شخص واحد**، **للمراجعة**، **سجل التغييرات**)، والعمل و**الأسبوع**.'],
    ['While it is in use or a draft, press a day, a name or **Change** to edit that day.', 'ما دام الجدول مستخدمًا أو مسودة، اضغط على يوم أو اسم أو **تغيير** لتعديل ذلك اليوم.'],
    ['Choose the shift or **Day off**, **Branch**, **From**, **To**, **Note**, any second shift and why, then **Save**.', 'اختر الوردية أو **يوم الإجازة**، و**الفرع** و**من** و**إلى** و**ملاحظة** وأي وردية ثانية والسبب، ثم **حفظ**.'],
    ['**Add a person** adds someone with every day off.', 'زر **إضافة موظف** يضيف شخصًا تبدأ كل أيامه إجازة.', '#scadd'],
    ['**To look at** shows missing cashiers, nights without support and shifts after someone left; **Branches that need support** sets their order.', 'يعرض **للمراجعة** نقص الكاشير، والليالي بلا مساندة، والورديات بعد مغادرة أحدهم؛ وزر **الفروع التي تحتاج مساندة** يحدد ترتيبها.'],
    ['In **Change log**, **Put back** restores a day as a new change.', 'في **سجل التغييرات** يعيد زر **إرجاع** اليوم كما كان، كتغيير جديد.'],
    ['For a draft from the builder, **How it was built** shows what it found. When the draft is right, press **Start using it** and confirm.', 'في المسودة التي أعدّها منشئ الجداول يعرض **كيف أُعدّ** ما وجده. عندما تصبح المسودة صحيحة اضغط **ابدأ استخدامه** وأكّد.', '#scstart'],
    ['Use **Print**, **Name** to rename, **Put it away** when finished, or **Bring back into use**.', 'استخدم **طباعة**، و**الاسم** لتغيير الاسم، و**أرشفة** عند الانتهاء، أو **إعادة للاستخدام**.', '#scarch'],
  ],
  tips: [
    ['Each change raises the version; warnings after saving are only pointers.', 'كل تغيير يرفع رقم الإصدار، والتنبيهات بعد الحفظ مجرد إشارات.'],
    ['**Take off this schedule** works only for someone with no shifts or history in it.', 'زر **إزالة من هذا الجدول** يعمل فقط لمن ليس له ورديات أو سجل فيه.'],
    ['A put-away schedule cannot be changed; nothing is deleted.', 'الجدول المؤرشف لا يمكن تغييره، ولا يُحذف شيء.'],
    ['Only one schedule for the same days can be in use. Put the old one away before you start using a draft for the same days.', 'لا يُستخدم إلا جدول واحد للأيام نفسها. أرشف القديم قبل أن تبدأ استخدام مسودة للأيام نفسها.'],
  ],
});

H('staff/schedules/:id/print', 'ADMIN HR_MANAGER', {
  title: ['Print the schedule', 'طباعة الجدول'],
  what: ['Prepare paper copies of a schedule, in English or Arabic.', 'جهّز نسخًا ورقية من الجدول بالعربية أو الإنجليزية.'],
  steps: [
    ['Choose the **Layout**: **One page for each person**, **One page for each branch** (branch schedules only) or **Everyone, week by week**.', 'اختر **الشكل**: **صفحة لكل شخص** أو **صفحة لكل فرع** (لجداول الفروع فقط) أو **الجميع، أسبوعًا بأسبوع**.', '#pl'],
    ['Choose **Who** (when there is more than one job) and the **Language of the sheet**.', 'اختر **من** (عند وجود أكثر من عمل) و**لغة الورقة**.', '#pg'],
    ['Tick or untick **Show the times** and **Show the notes**.', 'ضع علامة على **إظهار الأوقات** و**إظهار الملاحظات** أو أزلها.', '#pt'],
    ['While the schedule is in use, tick people under **Do not show the days off of these people** to leave their days off blank.', 'ما دام الجدول مستخدمًا، حدّد الأشخاص في **عدم إظهار أيام إجازة هؤلاء الأشخاص** لتبقى أيام إجازتهم فارغة.'],
    ['Press **Print**, and choose landscape in the printer window if needed.', 'اضغط **طباعة**، واختر الوضع الأفقي في نافذة الطابعة عند الحاجة.', '#scprint'],
    ['Press **Back** to return to the schedule.', 'اضغط **رجوع** للعودة إلى الجدول.'],
  ],
  tips: [
    ['Hiding days off changes only the sheet, is kept for next time, and leaves out notes that mention those people.', 'إخفاء أيام الإجازة يغيّر الورقة فقط، ويُحفظ للمرة القادمة، ولا تظهر في الأوراق الملاحظات التي تذكر هؤلاء الأشخاص.'],
    ['Names and notes are printed as they are recorded.', 'تُطبع الأسماء والملاحظات كما هي مسجلة.'],
  ],
});
