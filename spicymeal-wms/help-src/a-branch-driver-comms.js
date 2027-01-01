// Help content: messages, calendar, notifications, teams, WhatsApp, account (everyone / administrator),
// and the branch and driver screens. Loaded by help.js through H(pattern, roles, entry).

// ───────────────────────── everyone: messages, requests, calendar, notifications, password ─────────────────────────

H('inbox', '*', {
  title: ['Messages & requests', 'الرسائل والطلبات'],
  what: [
    'Your conversations. A request stays open until it is marked done; a message just tells or asks.',
    'محادثاتك. الطلب يبقى مفتوحًا حتى يُعلَّم كمنجَز، أما الرسالة فللإخبار أو السؤال فقط.',
  ],
  steps: [
    ['Press **New request** or **New message**. On a computer, the **+** beside the bell also starts a request.', 'اضغط **طلب جديد** أو **رسالة جديدة**. على الكمبيوتر، زر **+** بجانب الجرس يبدأ طلبًا أيضًا.'],
    ['Pick a tab: **For me to do**, **Asked by me**, **All**, **Messages**, **Finished** or **Put away**.', 'اختر تبويبًا: **مطلوب مني**، **طلبتُها**، **الكل**، **الرسائل**، **منتهي**، **مؤرشف**.', '.ib-bar .seg'],
    ['Type in **Search** and press Enter; **Show all** clears it.', 'اكتب في **بحث** واضغط Enter؛ و**عرض الكل** يلغي البحث.', '.ib-search'],
    ['Badges show **Urgent**, **Due today** or **Late**, and who has a request: **With you** or **Anyone can take it**.', 'الشارات تبيّن **عاجل** أو **مستحق اليوم** أو **متأخر**، ومع من الطلب: **لديك** أو **يمكن لأي شخص استلامه**.'],
    ['Tap a line to open it; a number on it means new replies.', 'اضغط على السطر لفتحه؛ والرقم عليه يعني وجود ردود جديدة.'],
  ],
  tips: [
    ['Only the people in a conversation can read it — not even the administrator can.', 'لا يقرأ المحادثة إلا المشاركون فيها — ولا حتى مدير النظام.'],
    ['The bell lists your notifications. The number on **Messages** counts unread conversations, or, in gold, requests waiting for you.', 'الجرس يعرض إشعاراتك. والرقم على **الرسائل** يعدّ المحادثات غير المقروءة، أو باللون الذهبي الطلبات التي تنتظرك.'],
  ],
});

H('inbox/new', '*', {
  title: ['New message or request', 'رسالة أو طلب جديد'],
  what: [
    'Write to a person, to everyone with a job, or to a team.',
    'اكتب إلى شخص، أو إلى كل من يعمل بوظيفة معيّنة، أو إلى فريق.',
  ],
  steps: [
    ['Choose **Request** (stays open until done) or **Message**.', 'اختر **الطلب** (يبقى مفتوحًا حتى يُنجَز) أو **رسالة**.', '.choose'],
    ['In **To**, type a name, job or team and pick it, or tap a **Quick:** choice; × removes one.', 'في **إلى** اكتب اسمًا أو وظيفة أو فريقًا واختره، أو اضغط أحد اختيارات **سريع:**؛ و× يحذف الاختيار.', '#pk'],
    ['Write the **Subject** and the **Message** — both are required.', 'اكتب **الموضوع** و**الرسالة** — كلاهما مطلوب.'],
    ['For a request, set **Needed by** (or tap a quick date) and **How urgent**: **Normal** or **Urgent**.', 'في الطلب حدّد **مطلوب قبل** (أو اضغط تاريخًا سريعًا) و**مدى الاستعجال**: **عادية** أو **عاجل**.', '.req-only'],
    ['From the Help panel, **About the page** links the screen you are asking about.', 'عند القدوم من لوحة المساعدة، يربط **بخصوص الصفحة** الشاشة التي تسأل عنها.'],
    ['Press **Send** (or Ctrl+Enter); the people you chose are notified.', 'اضغط **إرسال** (أو Ctrl+Enter)؛ ويصل إشعار لمن اخترتهم.', '#nf button.primary'],
  ],
  tips: [
    ['A request to one person is with them; sent to a job or team, anyone there can take it.', 'الطلب المرسل إلى شخص واحد يكون لديه؛ وإذا أُرسل إلى وظيفة أو فريق يمكن لأي شخص فيها أن يتولاه.'],
    ['You cannot send only to yourself or to a team with nobody in it.', 'لا يمكنك الإرسال إلى نفسك فقط أو إلى فريق ليس فيه أحد.'],
  ],
});

H('inbox/:id', '*', {
  title: ['Conversation', 'المحادثة'],
  what: [
    'One message or request, everything written in it, and who is in it.',
    'رسالة أو طلب واحد، وكل ما كُتب فيه، ومن يشارك فيه.',
  ],
  steps: [
    ['Type a reply and press **Send** (or Ctrl+Enter); new replies appear by themselves.', 'اكتب ردك واضغط **إرسال** (أو Ctrl+Enter)؛ والردود الجديدة تظهر تلقائيًا.', '#composer'],
    ['A request sent to a group: press **I’ll do it** so everyone knows it is with you.', 'طلب مرسل إلى مجموعة: اضغط **سأتولاه** ليعرف الجميع أنه لديك.', '.rp-actions'],
    ['**Mark done** closes it (optional note); **Pass on** hands it to another person or team.', '**تم الإنجاز** يغلقه (مع ملاحظة اختيارية)؛ و**تحويل** يسلّمه إلى شخص أو فريق آخر.'],
    ['**Cancel request** is for the one who asked; **Open again** reopens a closed request.', '**إلغاء الطلب** متاح لصاحب الطلب؛ و**إعادة فتح** يعيد فتح طلب مغلق.'],
    ['In a message, **Add people** brings others in; they see everything written so far.', 'في الرسالة، **إضافة أشخاص** يُدخل آخرين؛ ويرون كل ما كُتب من قبل.', '[data-act="add"]'],
    ['**Put it away** hides it until someone writes again; **Bring back** returns it.', '**أرشفة** تخفيها حتى يكتب أحد مجددًا؛ و**إعادة** يرجعها.', '#ib-arch'],
    ['**Open the page this is about** opens the linked screen.', '**فتح الصفحة المعنية** يفتح الشاشة المرتبطة.'],
  ],
  tips: [
    ['Only the person who has a request, or who asked, can mark it done or pass it on.', 'لا يعلّم الطلب كمنجَز أو يحوّله إلا من لديه الطلب أو صاحبه.'],
    ['A request with a due date sends a daily reminder from that date.', 'الطلب الذي له موعد يرسل تذكيرًا يوميًا ابتداءً من موعده.'],
  ],
});

H('handbook', '*', {
  title: ['Staff Handbook', 'دليل الموظف'],
  what: [
    'The company’s own rules and ways of working, in English and Arabic. How to use this system is in Help.',
    'أنظمة الشركة وطرق العمل فيها، بالعربية والإنجليزية. أما طريقة استخدام هذا النظام فتجدها في المساعدة.',
  ],
  steps: [
    ['Press a page to read it. Pages are listed by topic; **New** and **Updated** mark the ones from the last 14 days.', 'اضغط على صفحة لقراءتها. الصفحات مرتبة حسب الموضوع؛ و**جديدة** و**محدّثة** لصفحات آخر 14 يومًا.'],
    ['Type a word in **Search the handbook** and press **Search**. It looks in both languages.', 'اكتب كلمة في **ابحث في الدليل** واضغط **بحث**. ويشمل البحث اللغتين.', '#hbf'],
    ['**Ask the handbook** answers a question from the published pages. It shows once questions are switched on and a page is published.', '**اسأل الدليل** يجيب عن سؤالك من الصفحات المنشورة. ويظهر عندما تُفعَّل أسئلة الدليل وتوجد صفحة منشورة.'],
    ['Managers press **New page** to write one. **Being written** lists drafts, pages waiting to be published and pages sent back.', 'يضغط المديرون **صفحة جديدة** لكتابة صفحة. و**قيد الكتابة** تعرض المسودات والصفحات بانتظار النشر والصفحات التي أُرجعت.'],
  ],
  tips: [
    ['Staff see only published pages. The administrator publishes.', 'لا يرى الموظفون إلا الصفحات المنشورة. والنشر لمدير النظام.'],
    ['No page on your topic? Tell HR or the administrator, who can write it.', 'لا توجد صفحة عن موضوعك؟ أخبر الموارد البشرية أو مدير النظام لكتابتها.'],
  ],
});

H('handbook/:id', '*', {
  title: ['Handbook page', 'صفحة في الدليل'],
  what: [
    'One page of the staff handbook, as it was last published.',
    'صفحة واحدة من دليل الموظف كما نُشرت آخر مرة.',
  ],
  steps: [
    ['The button at the top shows the page in the other language.', 'الزر في الأعلى يعرض الصفحة باللغة الأخرى.'],
    ['Managers press **Change this page** (or **Open the draft**) to write a new text. Staff keep seeing this one until the new one is published.', 'يضغط المديرون **عدّل هذه الصفحة** (أو **فتح المسودة**) لكتابة نص جديد. ويبقى هذا النص ظاهرًا للموظفين إلى أن يُنشر الجديد.'],
    ['**Versions** (managers) keeps every published text: who wrote it, who published it and what changed. **Read the text** opens an earlier one.', '**الإصدارات** (للمديرين) تحفظ كل نص نُشر: من كتبه ومن نشره وما الذي تغيّر. و**قراءة النص** تفتح إصدارًا سابقًا.'],
    ['The administrator can press **Take out of the handbook**, and **Put back in the handbook** later.', 'يستطيع مدير النظام الضغط على **سحبها من الدليل**، ثم **إعادتها إلى الدليل** لاحقًا.', '#hb-out'],
  ],
  tips: [
    ['A page that is taken out keeps its text and versions; only managers still see it.', 'الصفحة المسحوبة يبقى نصها وإصداراتها؛ ولا يراها بعد ذلك إلا المديرون.'],
  ],
});

for (const p of ['handbook/new', 'handbook/edit/:id']) H(p, 'ADMIN CFO HR_MANAGER WAREHOUSE_MANAGER MAINT_SUPERVISOR MARKETING GR_OFFICER', {
  title: ['Writing a handbook page', 'كتابة صفحة في الدليل'],
  what: [
    'The topic, the title and the text of a page in English and Arabic, before staff see it.',
    'موضوع الصفحة وعنوانها ونصها بالإنجليزية والعربية قبل أن يراها الموظفون.',
  ],
  steps: [
    ['Choose the **Topic**, then write the title and the text in both languages.', 'اختر **الموضوع**، ثم اكتب العنوان والنص باللغتين.', '#hb-f'],
    ['Start a line with # for a heading, - for a point, or 1. for a numbered step, each followed by a space.', 'ابدأ السطر بـ # للعنوان الفرعي، أو - للنقطة، أو 1. للخطوة المرقمة، وبعد كل منها مسافة.'],
    ['**Preview** shows both languages as staff will read them.', '**معاينة** تعرض اللغتين كما سيقرؤهما الموظفون.', '#hb-look'],
    ['**Save as a draft** keeps it for later. **Send to be published** sends it to the administrator.', '**حفظ كمسودة** يحفظها لوقت لاحق. و**إرسال للنشر** يرسلها إلى مدير النظام.'],
    ['The administrator presses **Publish**, or **Send back** with what should change.', 'يضغط مدير النظام **نشر**، أو **إرجاع** مع بيان ما يجب تغييره.'],
  ],
  tips: [
    ['Do not write passwords, salaries or anyone’s private details: every employee reads the handbook.', 'لا تكتب كلمات مرور أو رواتب أو بيانات خاصة بأي شخص: كل موظف يقرأ الدليل.'],
    ['Saving a waiting page as a draft takes it back from the administrator.', 'حفظ صفحة تنتظر النشر كمسودة يسحبها من مدير النظام.'],
  ],
});

H('handbook/ask', '*', {
  title: ['Ask the handbook', 'اسأل الدليل'],
  what: [
    'Ask in your own words; the answer comes only from the published handbook pages.',
    'اسأل بكلماتك؛ والإجابة من صفحات الدليل المنشورة فقط.',
  ],
  steps: [
    ['Type a question in English or Arabic and press **Ask**, or tap one of the suggestions.', 'اكتب سؤالك بالعربية أو الإنجليزية واضغط **اسأل**، أو اضغط أحد الاقتراحات.', '#ask-f'],
    ['Under the answer, **From:** names the pages it came from. Open the page before you act on the answer.', 'تحت الإجابة، **من:** تذكر الصفحات التي جاءت منها. افتح الصفحة قبل أن تعمل بالإجابة.'],
    ['**New conversation** clears the screen and starts again.', '**محادثة جديدة** تمسح الشاشة وتبدأ من جديد.', '#ask-new'],
  ],
  tips: [
    ['When the pages do not answer your question it says so. Ask your manager.', 'إذا لم تجب الصفحات عن سؤالك فسيخبرك بذلك. اسأل مديرك.'],
    ['Each person can ask 30 questions a day.', 'لكل شخص 30 سؤالًا في اليوم.'],
  ],
});

H('calendar', '*', {
  title: ['Calendar', 'التقويم'],
  what: [
    'Your entries, entries shared with you, company dates, and requests with a due date.',
    'إدخالاتك، وما يُشارَك معك، ومواعيد الشركة، والطلبات التي لها موعد.',
  ],
  steps: [
    ['Move with the arrows and **Today**; switch between **Month**, **Week** and **List**.', 'تنقّل بالأسهم و**اليوم**؛ وبدّل بين **الشهر** و**الأسبوع** و**قائمة**.', '.cal-bar'],
    ['Show **Everything I can see**, **Only mine**, or one person.', 'اعرض **كل ما يمكنني رؤيته** أو **الخاص بي فقط** أو شخصًا معيّنًا.', '#cal-who'],
    ['Tap a day to list it at the side, or an entry to open it; **Request due** opens the request.', 'اضغط على يوم لعرضه على الجانب، أو على إدخال لفتحه؛ و**موعد طلب** يفتح الطلب.', '#dp'],
    ['Press **New entry** (or + on a day) and fill **Title**, the times or **All day**, **Where (optional)**, **Repeats**, **Reminder**, **Colour** and **Notes (optional)**.', 'اضغط **إدخال جديد** (أو + على يوم) واملأ **العنوان**، والأوقات أو **طوال اليوم**، و**المكان (اختياري)**، و**التكرار**، و**تذكير**، و**اللون**، و**ملاحظات (اختياري)**.', '#cal-new'],
    ['In **Who can see it** pick **Only me**, **Chosen people** (they are invited) or **Everyone**, then press **Save**.', 'في **من يمكنه رؤيته** اختر **أنا فقط** أو **أشخاص محددون** (تصلهم دعوة) أو **الجميع**، ثم اضغط **حفظ**.'],
    ['In an entry: answer **Going**, **Maybe** or **Not going** if invited; **Change** or **Remove** your own; **Message** writes to its maker.', 'في الإدخال: أجب **سأحضر** أو **ربما** أو **لن أحضر** إن دُعيت؛ و**تغيير** أو **إزالة** لإدخالك؛ و**رسالة** تكتب لمن أنشأه.'],
  ],
  tips: [
    ['Invited people are told when the time or place changes or the entry is removed.', 'يُبلَّغ المدعوون عند تغيير الوقت أو المكان أو حذف الإدخال.'],
    ['The administrator and marketing can give an entry a **Sales day tag** (salary day, a holiday, a match, an offer). The day is then marked beside its sales, in sales alerts and in the Offer check.', 'يمكن للمدير والتسويق إعطاء الإدخال **علامة يوم المبيعات** (يوم الرواتب، عطلة، مباراة، عرض). فيُشار إلى اليوم بجانب مبيعاته وفي تنبيهات المبيعات وفي نتيجة العروض.'],
  ],
});

H('notifications', '*', {
  title: ['My notifications', 'إشعاراتي'],
  what: [
    'How you hear about messages, requests and calendar reminders. Only you can change this.',
    'كيف تصلك أخبار الرسائل والطلبات وتذكيرات التقويم. أنت فقط من يغيّر هذا.',
  ],
  steps: [
    ['The WhatsApp card says **Connected** or **Not connected yet**.', 'بطاقة واتساب تقول **متصل** أو **غير متصل بعد**.', '#waf'],
    ['Type **My mobile number**, switch on **Send me notifications on WhatsApp**, tick **What to send**, and press **Save**.', 'اكتب **رقم جوالي**، وفعّل **أرسل لي الإشعارات على واتساب**، واختر **ما يُرسَل**، ثم اضغط **حفظ**.'],
    ['In **E-mail**, type **My e-mail address** and press **Save**: payment reminders that stay unanswered are e-mailed there (accountants and the CFO after a day, the administrator and the General Manager after two).', 'في **البريد الإلكتروني** اكتب **بريدي الإلكتروني** واضغط **حفظ**: تُرسل إليه تذكيرات الدفع التي لم يُستجب لها (المحاسبون والمدير المالي بعد يوم، ومدير النظام والمدير العام بعد يومين).', '#emf'],
    ['**In the app** lists every notification, newest first; tap one to open it.', '**داخل النظام** يعرض كل الإشعارات، الأحدث أولًا؛ اضغط أي إشعار لفتحه.', '.nt-list'],
    ['**Mark all as read** clears the count on the bell. The gear button under the bell opens this screen.', '**تحديد الكل كمقروء** يمسح العدد على الجرس. وزر الترس في لوحة الجرس يفتح هذه الشاشة.', '#allread'],
  ],
  tips: [
    ['The bell also tells you when something waits for your approval, and when a decision is made on something you sent: payment requests, purchase orders, maintenance jobs, transfers and branch orders. Payment and purchase notifications show only the reference number, never an amount.', 'يخبرك الجرس أيضًا عندما ينتظر شيء موافقتك، وعندما يُتخذ قرار في شيء أرسلته: طلبات الدفع وأوامر الشراء وأعمال الصيانة والتحويلات وطلبات الفروع. وإشعارات الدفع والشراء تذكر الرقم المرجعي فقط، ولا تذكر أي مبلغ.'],
    ['Until the company’s WhatsApp Business number is connected, nothing is sent there — everything still shows under the bell. You can save your number now.', 'إلى أن يُربط رقم واتساب الأعمال للشركة لا يُرسل إليه شيء — ويظهر كل شيء تحت الجرس. يمكنك حفظ رقمك الآن.'],
    ['Others cannot see your number; the administrator sees only its first and last digits.', 'لا يرى الآخرون رقمك؛ ولا يرى مدير النظام إلا أوله وآخره.'],
    ['Reply to a WhatsApp message to answer the conversation it came from.', 'ردّ على رسالة واتساب لتجيب في المحادثة التي جاءت منها.'],
  ],
});

H('account', '*', {
  title: ['Change password', 'تغيير كلمة المرور'],
  what: [
    'Change your own password, and put SpicyMeal on your phone’s home screen.',
    'غيّر كلمة مرورك، وضع سبايسي ميل على الشاشة الرئيسية لجوالك.',
  ],
  steps: [
    ['Open this screen with **Password** in the menu of the round button with your initials, at the top corner.', 'افتح هذه الشاشة من **كلمة المرور** في قائمة الزر الدائري الذي يحمل الأحرف الأولى من اسمك، في أعلى الشاشة.', '#me-btn'],
    ['Type your **Current password**.', 'اكتب **كلمة المرور الحالية**.', '#pf'],
    ['Type the new one in **New password (min 8 characters)** and press **Update password**.', 'اكتب الجديدة في **كلمة المرور الجديدة (الحد الأدنى 8 أحرف)** واضغط **تحديث كلمة المرور**.'],
    ['Under **Phone app**, press **Install the app** if it shows. On iPhone, tap Share in Safari, then “Add to Home Screen”.', 'تحت **تطبيق الجوال** اضغط **تثبيت التطبيق** إن ظهر. على الآيفون اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية».', '#install-card'],
  ],
  tips: [
    ['The new password must differ from the current one, must not be easy to guess, and must not be your username.', 'يجب أن تختلف كلمة المرور الجديدة عن الحالية، وألا تكون سهلة التخمين، وألا تكون اسم المستخدم.'],
    ['After a change you are signed out on your other devices.', 'بعد التغيير يُسجَّل خروجك من أجهزتك الأخرى.'],
  ],
});

// ───────────────────────── administrator: teams and WhatsApp ─────────────────────────

H('teams', 'ADMIN', {
  title: ['Teams', 'الفرق'],
  what: [
    'Groups people can send requests to, for example Procurement. Anyone in the team can take a request, and everyone in it sees it.',
    'مجموعات يمكن إرسال الطلبات إليها، مثل المشتريات. يستطيع أي عضو في الفريق أن يتولى الطلب، ويراه جميع الأعضاء.',
  ],
  steps: [
    ['Press **New team**.', 'اضغط **فريق جديد**.', '#tnew'],
    ['Type the **Team name** and, if you like, **What they do (optional)**.', 'اكتب **اسم الفريق** وإن شئت **ما الذي يقومون به (اختياري)**.'],
    ['Under **People in the team**, tick each person; use **Find a person** to search.', 'تحت **أعضاء الفريق** اختر كل شخص؛ واستخدم **ابحث عن شخص** للبحث.'],
    ['Press **Save**. The team can now be chosen when sending a message or request.', 'اضغط **حفظ**. يمكن الآن اختيار الفريق عند إرسال رسالة أو طلب.'],
    ['To edit a team, press **Change** on its card. Untick **In use** to stop people sending to it.', 'لتعديل فريق اضغط **تغيير** على بطاقته. وأزل علامة **مستخدم** لإيقاف الإرسال إليه.', '.team-grid'],
  ],
  tips: [
    ['Two teams cannot have the same name, and a team with nobody in it cannot receive requests.', 'لا يمكن أن يحمل فريقان الاسم نفسه، ولا يستقبل الفريق الفارغ أي طلبات.'],
    ['Changing a team does not change who is in conversations already sent.', 'تعديل الفريق لا يغيّر المشاركين في المحادثات المرسلة من قبل.'],
  ],
});

H('whatsapp', 'ADMIN', {
  title: ['WhatsApp', 'واتساب'],
  what: [
    'Sends notifications on WhatsApp and brings replies back into the conversation. It only works after the owner connects a WhatsApp Business number.',
    'يرسل الإشعارات على واتساب ويعيد الردود إلى المحادثة. لا يعمل إلا بعد أن يربط المالك رقم واتساب للأعمال.',
  ],
  steps: [
    ['Until then the note at the top says **WhatsApp is not working yet. Below is what is missing.** and nothing is sent.', 'قبل ذلك تقول الملاحظة في الأعلى **واتساب لا يعمل بعد. ما ينقص موضح أدناه.** ولا يُرسل شيء.'],
    ['**1. Keys on the server** ticks each key that is set; the person who looks after the server adds them, never here.', '**1. المفاتيح على الخادم** تضع علامة صح على كل مفتاح موجود؛ ويضيفها المسؤول عن الخادم، وليس هنا أبدًا.', '.checklist'],
    ['In **2. Settings** set **Switched on**, **Message template name**, **Template language** and **Morning summary at**, then press **Save**.', 'في **2. الإعدادات** حدّد **تم التشغيل** و**اسم قالب الرسالة** و**لغة القالب** و**الملخص الصباحي الساعة**، ثم اضغط **حفظ**.', '#waset'],
    ['Follow **How to connect it (done once)** to set it up with Meta.', 'اتبع **طريقة الربط (مرة واحدة فقط)** لإعداده مع Meta.', 'ol.steps'],
    ['When ready, press **Send me a test message** (add your number under **My notifications** first).', 'عندما يصبح جاهزًا اضغط **أرسل لي رسالة تجريبية** (أضف رقمك أولًا في **إشعاراتي**).', '#watest'],
    ['Check the counts, **People who switched it on** and **Last messages**.', 'راجع الأعداد و**من فعّلوه** و**آخر الرسائل**.', '.tiles'],
  ],
  tips: [
    ['Only people who switched it on under **My notifications** get messages; Meta charges per conversation.', 'لا تصل الرسائل إلا لمن فعّله في **إشعاراتي**؛ وتحاسب Meta على كل محادثة.'],
  ],
});

// ───────────────────────── branch ─────────────────────────

H('_intro', 'BRANCH', {
  title: ['Branch user — how your day works', 'مستخدم الفرع — كيف يسير يومك'],
  what: [
    'You order from the warehouse and the factory, receive deliveries, and keep track of your branch’s stock.',
    'تطلب من المستودع والمصنع، وتستلم التوريدات، وتتابع مخزون فرعك.',
  ],
  steps: [
    ['Start on **Overview** (in **My Day**): today’s orders and any delivery on the way.', 'ابدأ من **نظرة عامة** (ضمن **يومي**): طلبات اليوم وأي توصيلة في الطريق.'],
    ['In **Daily Order**, prepare the warehouse and factory orders and **Submit order** before ordering closes.', 'في **الطلب اليومي** جهّز طلبي المستودع والمصنع واضغط **إرسال الطلب** قبل إغلاق الطلب.'],
    ['When the driver arrives, open **Receiving**, count the goods and **Confirm receiving**.', 'عند وصول السائق افتح **الاستلام**، واعدد البضاعة، واضغط **تأكيد الاستلام**.'],
    ['Check **My Orders** for accepted quantities and any differences.', 'راجع **طلباتي** لمعرفة الكميات المقبولة وأي فروقات.'],
    ['Record waste and transfers in **Stock & Waste** during the day, and do the stock count there at closing.', 'سجّل الهدر والتحويلات في **المخزون والهدر** خلال اليوم، وقم بالجرد هناك عند الإغلاق.'],
    ['Report broken equipment in **Maintenance**.', 'أبلغ عن الأعطال في **الصيانة**.'],
    ['Watch the bell and **Messages** for requests, and **Calendar** for dates.', 'تابع الجرس و**الرسائل** للطلبات، و**التقويم** للمواعيد.'],
  ],
  tips: [
    ['Press the ? button on any screen to see how it works.', 'اضغط زر ? في أي شاشة لمعرفة طريقة استخدامها.'],
  ],
});

H('home', 'BRANCH', {
  title: ['Overview', 'نظرة عامة'],
  what: [
    'Today’s warehouse and factory orders, deliveries to receive, and your last accepted order.',
    'طلبا المستودع والمصنع لليوم، والتوريدات التي تنتظر الاستلام، وآخر طلب مقبول.',
  ],
  steps: [
    ['If a bar at the top says deliveries are on the way, press **Receive …** to count and confirm what arrived.', 'إذا ظهر شريط في الأعلى بأن هناك توصيلات في الطريق، اضغط **استلام …** لعدّ ما وصل وتأكيده.'],
    ['The two cards show today’s warehouse and factory parts. **Order for today** opens one list with both; **Continue & submit** opens a draft not sent yet.', 'البطاقتان تعرضان جزأي المستودع والمصنع لطلب اليوم. **طلب اليوم** يفتح قائمة واحدة فيها الاثنان؛ و**متابعة وإرسال** يفتح مسودة لم تُرسل بعد.', '.grid2'],
    ['Once sent, the card shows the quantities. Press **View details**, or **Edit order** while it waits for approval.', 'بعد الإرسال تعرض البطاقة الكميات. اضغط **عرض التفاصيل**، أو **تعديل الطلب** ما دام بانتظار الموافقة.'],
    ['A rejected order shows its reason on the card.', 'الطلب المرفوض يظهر سببه على البطاقة.'],
    ['**Last accepted order** shows requested, accepted and received quantities; open it for the whole order.', '**آخر طلب مقبول** يعرض الكميات المطلوبة والمقبولة والمستلمة؛ افتحه لرؤية الطلب كاملًا.'],
  ],
  tips: [
    ['A draft reaches nobody until you submit it.', 'المسودة لا تصل إلى أحد حتى ترسلها.'],
    ['This screen refreshes itself when something changes.', 'تتحدّث هذه الشاشة تلقائيًا عند حدوث أي تغيير.'],
  ],
});

H('order', 'BRANCH', {
  title: ['Daily Order', 'الطلب اليومي'],
  what: [
    'Your orders that can still be changed, and where to start a new one.',
    'طلباتك التي لا يزال بإمكانك تعديلها، ومكان بدء طلب جديد.',
  ],
  steps: [
    ['Press **+ Start new order**: one list holds the factory and the warehouse items together.', 'اضغط **+ بدء طلب جديد**: قائمة واحدة فيها أصناف المصنع والمستودع معًا.', '#start'],
    ['Each open day shows its warehouse and factory parts, each **Not sent yet** or **Sent — waiting for approval**.', 'يعرض كل يوم مفتوح جزأي المستودع والمصنع، كلٌّ منهما **لم يُرسل بعد** أو **أُرسل — بانتظار الموافقة**.'],
    ['Press **Continue** on a draft, or **Edit order** on a sent order.', 'اضغط **متابعة** على المسودة، أو **تعديل الطلب** على الطلب المرسل.'],
    ['When you send, the factory part goes to the factory manager and the warehouse part to the warehouse manager. Each part is locked once its manager accepts it.', 'عند الإرسال يذهب جزء المصنع إلى مدير المصنع وجزء المستودع إلى مدير المستودع. ويُقفل كل جزء بعد أن يقبله مديره.'],
  ],
  tips: [
    ['**Urgent order** is for something that ran out and cannot wait for the next order: one a day, with the reason. It goes straight to the manager, even after the ordering time.', '**طلب عاجل** لشيء نفد ولا يمكن انتظار الطلب التالي: واحد في اليوم مع السبب، ويصل مباشرة إلى المدير حتى بعد وقت الطلب.'],
    ['Each source can have one part waiting for approval at a time.', 'لكل مصدر جزء واحد فقط بانتظار الموافقة في نفس الوقت.'],
    ['The warehouse sends frozen, dry, drinks, packaging and cleaning items; the factory sends chicken, meat, sauces and vegetables.', 'المستودع يرسل المجمدات والجافة والمشروبات والتغليف والتنظيف؛ والمصنع يرسل الدجاج واللحوم والصوصات والخضار.'],
  ],
});

H('order/new', 'BRANCH', {
  title: ['New order', 'طلب جديد'],
  what: [
    'One order for the day, warehouse and factory items in one list: choose the day, enter quantities, then save or send.',
    'طلب واحد لليوم، أصناف المستودع والمصنع في قائمة واحدة: اختر اليوم، وأدخل الكميات، ثم احفظ أو أرسل.',
  ],
  steps: [
    ['Choose the **Order date**: today or up to 7 days ahead, on a day without an order. The closing time for ordering shows below it, if there is one.', 'اختر **تاريخ الطلب**: اليوم أو حتى 7 أيام مقدمًا، في يوم ليس له طلب. ويظهر تحته موعد إغلاق الطلب إن وُجد.', '#odate'],
    ['**Quick fill** copies **Same as last order** or **Usual for this weekday**; check the numbers after.', '**تعبئة سريعة** تنسخ **مثل آخر طلب** أو **المعتاد لهذا اليوم من الأسبوع**؛ ثم راجع الأرقام.', '[data-fill]'],
    ['Find items with **Search item or code…**; tick **Only items I entered** to see only your lines.', 'ابحث عن الأصناف في **ابحث بالصنف أو الرمز…**؛ واختر **الأصناف التي أدخلتها فقط** لرؤية بنودك وحدها.', '#search'],
    ['Type each quantity or use − and +; whole numbers only.', 'اكتب كل كمية أو استخدم − و+؛ أرقام صحيحة فقط.', '.order-list'],
    ['**Warehouse items** and **Factory items** jump to each part of the list.', '**أصناف المستودع** و**أصناف المصنع** تنقلك إلى كل جزء من القائمة.', '[data-jump]'],
    ['**Save draft** keeps it without sending; **Send order** sends each part to its manager after you confirm the list.', '**حفظ كمسودة** يحتفظ به دون إرسال؛ و**إرسال الطلب** يرسل كل جزء إلى مديره بعد تأكيد القائمة.', '#submit'],
  ],
  tips: [
    ['Send before ordering for that day closes.', 'أرسل الطلب قبل إغلاق الطلب لذلك اليوم.'],
    ['A part already accepted is shown without boxes and cannot change; the other part can.', 'الجزء المقبول يظهر دون خانات ولا يمكن تغييره؛ أما الجزء الآخر فيمكن.'],
  ],
});

H('order/:id', 'BRANCH', {
  title: ['Edit order', 'تعديل الطلب'],
  what: [
    'Change a draft or a sent order until the warehouse or factory accepts it.',
    'عدّل مسودة أو طلبًا مرسلًا حتى يقبله المستودع أو المصنع.',
  ],
  steps: [
    ['The **Order date** and **Status** are at the top; the date cannot be changed here.', '**تاريخ الطلب** و**الحالة** في الأعلى؛ ولا يمكن تغيير التاريخ هنا.'],
    ['On a draft, **Quick fill** can copy **Same as last order** or **Usual for this weekday**.', 'في المسودة، يمكن لـ **تعبئة سريعة** نسخ **مثل آخر طلب** أو **المعتاد لهذا اليوم من الأسبوع**.', '[data-fill]'],
    ['Find lines with **Search item or code…** or **Only items I entered**; change quantities by typing or with − and +.', 'ابحث عن البنود في **ابحث بالصنف أو الرمز…** أو **الأصناف التي أدخلتها فقط**؛ وغيّر الكميات بالكتابة أو بـ − و+.', '#search'],
    ['A draft: **Save draft** keeps it, **Submit order** sends it.', 'المسودة: **حفظ كمسودة** يحتفظ بها، و**إرسال الطلب** يرسلها.', '#submit'],
    ['A sent order: **Save changes** replaces the quantities the warehouse or factory sees.', 'الطلب المرسل: **حفظ التغييرات** يستبدل الكميات التي يراها المستودع أو المصنع.'],
  ],
  tips: [
    ['Once accepted, the order cannot be changed; its details open instead.', 'بعد القبول لا يمكن تعديل الطلب؛ وتُفتح تفاصيله بدلًا من ذلك.'],
    ['After ordering for that day closes, changes are refused — call the warehouse.', 'بعد إغلاق الطلب لذلك اليوم تُرفض التغييرات — اتصل بالمستودع.'],
  ],
});

H('orders', 'BRANCH', {
  title: ['My Orders', 'طلباتي'],
  what: [
    'All your branch’s orders, with requested, accepted and received quantities.',
    'كل طلبات فرعك، مع الكميات المطلوبة والمقبولة والمستلمة.',
  ],
  steps: [
    ['Each line shows the **Date**, where it comes **From** (warehouse or factory) and its **Status**.', 'يعرض كل سطر **التاريخ** والمصدر في **من** (المستودع أو المصنع) و**الحالة**.', 'table.t'],
    ['Compare **Requested**, **Accepted** and **Received**. Accepted shows only after the order is accepted.', 'قارن **المطلوب** و**مقبول** و**مُستلم**. تظهر الكمية المقبولة فقط بعد قبول الطلب.'],
    ['A status like **Received · 2 differences** means what arrived was not what was sent.', 'حالة مثل **مُستلم · 2 فروقات** تعني أن ما وصل يختلف عمّا أُرسل.'],
    ['When an order is **Dispatched**, press **Receive** on its line to confirm the delivery.', 'عندما يكون الطلب **مُرسل للتوصيل** اضغط **استلام** على سطره لتأكيد التوريد.'],
    ['Tap any line to open the order details.', 'اضغط أي سطر لفتح تفاصيل الطلب.'],
  ],
  tips: [
    ['The bell tells you when your order is accepted, when its quantities are changed afterwards, and when the car leaves. If you have not confirmed receiving by the evening, it reminds you.', 'يخبرك الجرس عند قبول طلبك، وعند تغيير كمياته لاحقًا، وعند خروج السيارة. وإذا لم تؤكد الاستلام حتى المساء يذكّرك.'],
    ['The bell tells you when your order is accepted or rejected.', 'يخبرك الجرس عند قبول طلبك أو رفضه.'],
    ['This screen refreshes itself when something changes.', 'تتحدّث هذه الشاشة تلقائيًا عند حدوث أي تغيير.'],
  ],
});

H('orders/:id', 'BRANCH', {
  title: ['Order details', 'تفاصيل الطلب'],
  what: [
    'One order from start to finish: when it was requested, accepted, loaded, delivered and received, and the quantities at each step.',
    'طلب واحد من البداية إلى النهاية: متى طُلب وقُبل وحُمّل ووُصّل واستُلم، والكميات في كل مرحلة.',
  ],
  steps: [
    ['The top card shows the time of each step — **Requested**, **Accepted**, **Loaded**, **Delivered (driver)**, **Received** — and the driver and stop number.', 'تعرض البطاقة العلوية وقت كل مرحلة — **المطلوب**، **مقبول**، **تم التحميل**، **تم التوصيل (السائق)**، **مُستلم** — والسائق ورقم المحطة.', '.summary'],
    ['The **Items** table shows **Requested**; **Accepted** appears once accepted, and **Received** and **Difference** after you confirm receiving.', 'جدول **الأصناف** يعرض **المطلوب**؛ ويظهر **مقبول** بعد القبول، و**مُستلم** و**الفرق** بعد تأكيد الاستلام.', '#lines'],
    ['A draft has **Continue editing**; an order waiting for approval has **Edit order**.', 'المسودة فيها **متابعة التعديل**؛ والطلب بانتظار الموافقة فيه **تعديل الطلب**.'],
    ['When the order is on its way, press **Confirm receiving**.', 'عندما يكون الطلب في الطريق اضغط **تأكيد الاستلام**.', 'a[href^="#/receive/"]'],
    ['If the order was rejected, the reason shows at the top. Press **Back** to return to My Orders.', 'إذا رُفض الطلب يظهر السبب في الأعلى. اضغط **رجوع** للعودة إلى طلباتي.'],
  ],
  tips: [
    ['Receiving differences are reported to the warehouse; your receiving note and photos are shown here too.', 'تُبلَّغ فروقات الاستلام إلى المستودع؛ وتظهر هنا أيضًا ملاحظة الاستلام وصورك.'],
  ],
});

H('orders/:id', 'WAREHOUSE_MANAGER', {
  title: ['Order details', 'تفاصيل الطلب'],
  what: [
    'Accept or reject a branch order, change it before dispatch, and see what the branch received.',
    'اقبل طلب الفرع أو ارفضه، وعدّله قبل الإرسال، واطّلع على ما استلمه الفرع.',
  ],
  steps: [
    ['For a **Submitted** order, check **Available** and **Stock after**, and type the quantity to send in **Accepted**.', 'في الطلب **مُرسل** راجع **المتوفر** و**المخزون بعد**، واكتب الكمية التي ستُرسل في **مقبول**.'],
    ['**Set all to requested** copies the requested quantities; **Remove** sends none of that item.', '**اجعل الكل مثل المطلوب** ينسخ الكميات المطلوبة؛ و**إزالة** لا يرسل شيئًا من ذلك الصنف.', '#all-req'],
    ['**Accept & finalize** takes the accepted quantities from your stock and makes the order ready for picking.', '**قبول واعتماد** يخصم الكميات المقبولة من مخزونك ويجعل الطلب جاهزًا للتجهيز.', '#accept'],
    ['**Reject order** needs a reason; no stock moves and the branch sees the reason.', '**رفض الطلب** يحتاج سببًا؛ لا يتحرك المخزون ويرى الفرع السبب.', '#reject'],
    ['Until the driver loads it, change the quantities and press **Save changes**; only the difference goes to stock.', 'إلى أن يحمّله السائق عدّل الكميات واضغط **حفظ التغييرات**؛ ولا يُسجَّل في المخزون إلا الفرق.', '#save'],
    ['After dispatch it is read-only, showing **Received**, **Difference** and the branch’s note and photos.', 'بعد الإرسال يصبح للقراءة فقط، ويعرض **مُستلم** و**الفرق** وملاحظة الفرع وصوره.'],
  ],
  tips: [
    ['Lines that take stock below zero are flagged but allowed.', 'البنود التي تُنزل المخزون تحت الصفر تُميَّز لكنها مسموحة.'],
    ['If the branch changed the order meanwhile, accepting is refused — reload the page.', 'إذا عدّل الفرع الطلب في الأثناء يُرفض القبول — أعد تحميل الصفحة.'],
    ['A receiving difference does not change accepted quantities or stock.', 'فرق الاستلام لا يغيّر الكميات المقبولة ولا المخزون.'],
  ],
});

H('orders/:id', 'ACCOUNTANT CFO', {
  title: ['Order details', 'تفاصيل الطلب'],
  what: [
    'A read-only view of one branch order: its steps, its quantities and any receiving differences.',
    'عرض للقراءة فقط لطلب فرع واحد: مراحله وكمياته وأي فروقات في الاستلام.',
  ],
  steps: [
    ['The top card shows when it was **Requested**, **Accepted**, **Loaded**, **Delivered (driver)** and **Received**, and which driver took it.', 'تعرض البطاقة العلوية متى كان **المطلوب** و**مقبول** و**تم التحميل** و**تم التوصيل (السائق)** و**مُستلم**، وأي سائق نقله.', '.summary'],
    ['The **Items** table compares **Requested**, **Accepted**, **Received** and **Difference** for each item.', 'جدول **الأصناف** يقارن **المطلوب** و**مقبول** و**مُستلم** و**الفرق** لكل صنف.', '#lines'],
    ['A note at the top counts the receiving differences and shows the branch’s note; photos from the branch appear below.', 'ملاحظة في الأعلى تعدّ فروقات الاستلام وتعرض ملاحظة الفرع؛ وتظهر صور الفرع في الأسفل.'],
    ['Press **Back** to return to the screen you came from.', 'اضغط **رجوع** للعودة إلى الشاشة التي جئت منها.'],
  ],
  tips: [
    ['Nothing can be changed here; the warehouse or factory manager changes accepted quantities before dispatch.', 'لا يمكن تغيير شيء هنا؛ مدير المستودع أو المصنع هو من يعدّل الكميات المقبولة قبل الإرسال.'],
    ['A receiving difference does not change accepted quantities or stock.', 'فرق الاستلام لا يغيّر الكميات المقبولة ولا المخزون.'],
  ],
});

H('menu-screens', 'BRANCH', {
  title: ['Menu Screens', 'شاشات القائمة'],
  what: ['The TV screens in your branch: what each one plays now, and whether it is on. You only look here; marketing chooses what they play.', 'شاشات التلفاز في فرعك: ما تعرضه كل شاشة الآن، وهل تعمل. هنا للاطلاع فقط، والتسويق هو من يختار ما تعرضه.'],
  steps: [
    ['When a screen goes offline you get a notification. Look at the TV first: is it switched on?', 'عندما تنقطع شاشة يصلك إشعار. انظر إلى التلفاز أولًا: هل هو مشغّل؟'],
    ['If the TV is on but does not play the menu, open the **First Taste Co** app on it. It goes on by itself.', 'إذا كان التلفاز يعمل ولا يعرض القائمة، افتح عليه تطبيق **First Taste Co**. يبدأ العرض من نفسه.'],
    ['Check that the TV is connected to the branch internet, in the settings of the TV.', 'تأكد من اتصال التلفاز بإنترنت الفرع من إعدادات التلفاز.'],
    ['If the TV shows a code of 8 digits, it is no longer linked. Send the code to marketing in **Messages & requests**: they link it. A code works for 15 minutes, then a new one shows.', 'إذا أظهر التلفاز رمزًا من 8 أرقام فهو لم يعد مربوطًا. أرسل الرمز إلى التسويق في **الرسائل والطلبات** ليربطوه. الرمز صالح لمدة 15 دقيقة ثم يظهر رمز جديد.'],
    ['If it still shows **Offline** after 15 minutes, tell marketing which screen it is.', 'إذا بقيت الشاشة **غير متصلة** بعد 15 دقيقة، أخبر التسويق برقم الشاشة.'],
  ],
  tips: [
    ['Without internet the TV goes on playing the last menu it has. It only gets changes when the internet is back.', 'بدون إنترنت يستمر التلفاز في عرض آخر قائمة لديه، ولا تصله التغييرات إلا بعد عودة الإنترنت.'],
    ['In **closed hours** the screen is black on purpose.', 'في **ساعات الإغلاق** تكون الشاشة سوداء عن قصد.'],
    ['A wrong price or picture on a screen: tell marketing, it cannot be changed from the branch.', 'إذا ظهر سعر خاطئ أو صورة خاطئة على الشاشة فأخبر التسويق، فلا يمكن تغييرها من الفرع.'],
  ],
});

H('receiving', 'BRANCH', {
  title: ['Receiving', 'الاستلام'],
  what: [
    'Deliveries on their way to your branch, and the ones you received recently.',
    'التوريدات التي في طريقها إلى فرعك، وما استلمته مؤخرًا.',
  ],
  steps: [
    ['Under **On the way**, find the delivery by date and source; the driver and the number of units are shown.', 'تحت **في الطريق** ابحث عن التوصيلة حسب التاريخ والمصدر؛ ويظهر السائق وعدد الوحدات.'],
    ['Press **Receive** to count it and confirm what arrived.', 'اضغط **استلام** لعدّها وتأكيد ما وصل.'],
    ['Under **Recently received**, tap a line to open the order and see any differences.', 'تحت **المستلم مؤخرًا** اضغط على سطر لفتح الطلب ورؤية أي فروقات.'],
  ],
  tips: [
    ['If only one delivery is on the way, this screen opens it straight away.', 'إذا كانت هناك توصيلة واحدة فقط في الطريق، تفتحها هذه الشاشة مباشرة.'],
    ['A delivery shows here once the driver has loaded it.', 'تظهر التوصيلة هنا بمجرد أن يحمّلها السائق.'],
  ],
});

H('receive/:id', 'BRANCH', {
  title: ['Receive delivery', 'استلام التوريد'],
  what: [
    'Count a delivery and confirm what you physically received. Differences are reported to the warehouse.',
    'اعدد التوصيلة وأكّد ما استلمته فعليًا. تُبلَّغ الفروقات إلى المستودع.',
  ],
  steps: [
    ['**Received** is already filled with what was **Sent**. Count each item and change only what is different.', 'خانة **مُستلم** معبأة مسبقًا بما **تم الإرسال**. اعدد كل صنف وغيّر فقط ما يختلف.'],
    ['The **Diff** column and the bar at the bottom show the differences, or **Everything matches**.', 'عمود **الفرق** والشريط في الأسفل يعرضان الفروقات، أو **كل شيء مطابق**.', '#sum'],
    ['Write a **Note (optional)**, for example what was damaged.', 'اكتب **ملاحظة (اختياري)**، مثلًا ما الذي وصل تالفًا.', '#notes'],
    ['Press **Add photo** to attach up to 3 photos of damaged or missing goods.', 'اضغط **إضافة صورة** لإرفاق حتى 3 صور للبضاعة التالفة أو الناقصة.', '.photos'],
    ['Press **Confirm receiving**, check the list of differences, and press **Confirm**.', 'اضغط **تأكيد الاستلام**، وراجع قائمة الفروقات، ثم اضغط **تأكيد**.', '#confirm'],
  ],
  tips: [
    ['Confirming cannot be undone — count before you confirm.', 'لا يمكن التراجع عن التأكيد — اعدد قبل أن تؤكد.'],
    ['Every item needs a whole number; enter 0 for an item that did not arrive.', 'كل صنف يحتاج رقمًا صحيحًا؛ أدخل 0 للصنف الذي لم يصل.'],
  ],
});

// ───────────────────────── Branch checklists ─────────────────────────
H('checklists', 'BRANCH', {
  title: ['Checklists', 'قوائم التحقق'],
  what: ['The checklists your branch fills today, such as opening, closing and cleaning.', 'قوائم التحقق التي يعبئها فرعك اليوم، مثل الفتح والإغلاق والنظافة.'],
  steps: [
    ['Under **Today** press **Fill** beside a checklist, or **Continue** if it was started.', 'تحت **اليوم** اضغط **تعبئة** بجانب القائمة، أو **متابعة** إن كانت قد بدأت.'],
    ['Answer every line, then press **Finish checklist**.', 'أجب عن كل بند، ثم اضغط **إنهاء القائمة**.'],
    ['**Last 14 days** shows how many checklists were due each day and how many were finished.', '**آخر 14 يومًا** يعرض عدد القوائم المستحقة كل يوم وعدد ما انتهى منها.'],
  ],
  tips: [
    ['A checklist counts for the day only once it is finished. The day ends at 4:00 in the morning.', 'تُحسب القائمة لليوم فقط بعد إنهائها. ينتهي اليوم الساعة 4:00 صباحًا.'],
    ['Missed checklists lower your branch’s score.', 'القوائم الفائتة تخفض درجة فرعك.'],
  ],
});
H('checklists/fill/:id', 'BRANCH', {
  title: ['Fill a checklist', 'تعبئة قائمة تحقق'],
  what: ['One checklist, answered line by line.', 'قائمة واحدة، يُجاب عنها بندًا بندًا.'],
  steps: [
    ['On each line press **OK**, **Problem** or **Not applicable**.', 'في كل بند اضغط **سليم** أو **مشكلة** أو **لا ينطبق**.'],
    ['On a line that asks for a number, type what you measured and press **Save**. A value outside the allowed range is saved as a problem.', 'في البند الذي يطلب رقمًا، اكتب ما قسته واضغط **حفظ**. القيمة خارج الحد المسموح تُحفظ كمشكلة.'],
    ['For a problem, write what is wrong. Choose **Open a maintenance request** if something needs repair.', 'عند وجود مشكلة، اكتب ما الخطأ. اختر **فتح طلب صيانة** إذا كان هناك ما يحتاج إصلاحًا.'],
    ['Press **Add photo** on a line marked **Photo needed**. Up to 3 photos on a line.', 'اضغط **إضافة صورة** في البند الموسوم **الصورة مطلوبة**. حتى 3 صور للبند.'],
    ['Press **Finish checklist** when every line is answered.', 'اضغط **إنهاء القائمة** عندما يُجاب عن كل البنود.'],
  ],
  tips: [
    ['A finished checklist cannot be changed.', 'القائمة المنتهية لا يمكن تعديلها.'],
  ],
});

H('supplier-invoices', 'BRANCH', {
  title: ['Invoice Photos', 'صور الفواتير'],
  what: ['Photograph every invoice a supplier hands to the branch (bread, buns, drinks). The daily order cannot be sent until the day’s invoices are in.', 'صوّر كل فاتورة يسلّمها مورد للفرع (الخبز، خبز البرجر، المشروبات). لا يُرسل الطلب اليومي حتى تُرفع فواتير اليوم.'],
  steps: [
    ['Each card is a supplier expected today, with how many invoices it should bring.', 'كل بطاقة مورد متوقع اليوم، وكم فاتورة يُفترض أن يحضر.', '.grid2'],
    ['Press **Add invoice photo**, take the photo, type the **Total** as printed (VAT included) and the **Invoice number** if you can read it, then **Save invoice**.', 'اضغط **إضافة صورة فاتورة**، التقط الصورة، اكتب **الإجمالي** كما هو مطبوع (شامل الضريبة) و**رقم الفاتورة** إن قرأته، ثم **حفظ الفاتورة**.'],
    ['If nothing came from a supplier, press **No delivery today** so your order is not held up.', 'إن لم يصل شيء من مورد، اضغط **لا توريد اليوم** حتى لا يتوقف طلبك.'],
    ['**Invoice from another supplier** adds one that was not expected.', '**فاتورة من مورد آخر** تضيف فاتورة لم تكن متوقعة.'],
    ['**Day** at the top opens an earlier day (up to a week back) to add a photo you missed.', '**اليوم** في الأعلى يفتح يومًا سابقًا (حتى أسبوع) لإضافة صورة فاتتك.', '#biday'],
    ['In **Last 30 days**, **Cancel** removes a wrong photo within a week, with a reason.', 'في **آخر 30 يومًا**، **إلغاء** يحذف صورة خاطئة خلال أسبوع، مع ذكر السبب.'],
  ],
  tips: [
    ['One photo per invoice: the whole page, flat and readable.', 'صورة واحدة لكل فاتورة: الصفحة كاملة، مستوية ومقروءة.'],
    ['When AI is switched on, the number and the total are filled in from the photo; check them against the paper before you save.', 'عند تشغيل الذكاء الاصطناعي يُعبَّأ الرقم والإجمالي من الصورة؛ راجعهما مع الورقة قبل الحفظ.'],
    ['Every morning the office is told if a branch uploaded fewer or more invoices than expected the day before.', 'كل صباح يُبلَّغ المكتب إن رفع فرع فواتير أقل أو أكثر من المتوقع في اليوم السابق.'],
  ],
});
H('stock', 'BRANCH', {
  title: ['Stock & Waste', 'المخزون والهدر'],
  what: [
    'Count your branch’s stock, record waste, move stock between branches, and see what was used.',
    'اجرد مخزون فرعك، وسجّل الهدر، وانقل المخزون بين الفروع، واعرف ما استُهلك.',
  ],
  steps: [
    ['Choose a tab: **Stock count**, **Waste**, **Transfers**, **Returns** or **Usage**.', 'اختر تبويبًا: **جرد المخزون**، **الهدر**، **التحويلات**، **المرتجعات**، **الاستهلاك**.', '.seg'],
    ['**Stock count**: at closing time, enter only the items you counted and press **Save today’s count**.', '**جرد المخزون**: عند الإغلاق أدخل الأصناف التي جردتها فقط واضغط **حفظ جرد اليوم**.', '#csave'],
    ['**Waste**: fill in the item, **Quantity**, **Reason**, **Date** and an optional **Note** or photo; press **Save waste**.', '**الهدر**: أدخل الصنف و**الكمية** و**السبب** و**التاريخ** و**ملاحظة** أو صورة اختيارية؛ ثم اضغط **حفظ الهدر**.', '#wf'],
    ['**Transfers**: for stock **Coming to you**, press **Received** and type what arrived (it is filled with what was sent), or **Refuse** with a reason.', '**التحويلات**: للمخزون **قادم إليك** اضغط **مُستلم** واكتب ما وصل (معبأ بما أُرسل)، أو **رفض** مع السبب.'],
    ['If your transfer **arrived short**, press **Came back or lost** and say how much came back; the rest counts as lost and management is told.', 'إذا **وصل تحويلك ناقصًا** اضغط **رجع أو فُقد** ووضّح كم رجع؛ الباقي يُحسب مفقودًا وتُبلَّغ الإدارة.'],
    ['To move stock, choose **To branch** (or **For my branch** to ask for stock from any branch), add lines and press **Send for approval**. Management approves every move.', 'لنقل مخزون اختر **إلى الفرع** (أو **لفرعي** لطلب مخزون من أي فرع)، وأضف البنود واضغط **إرسال للموافقة**. الإدارة توافق على كل نقل.'],
    ['Once approved, the sending branch presses **Sent** when it leaves; **Can’t send** hands it back to management to choose another branch.', 'بعد الموافقة يضغط الفرع المرسل **أُرسل** عند خروجه؛ و**لا أستطيع الإرسال** يعيده إلى الإدارة لاختيار فرع آخر.'],
    ['**Returns**: to send goods back to the warehouse or the factory, choose the **Reason**, add a photo, add the lines and press **Send return**. Give the goods to the driver; the manager confirms what arrives.', '**المرتجعات**: لإعادة بضاعة إلى المستودع أو المصنع اختر **السبب** وأضف صورة والبنود واضغط **إرسال المرتجع**. سلّم البضاعة للسائق ويؤكد المدير ما يصل.'],
    ['**Usage** shows what the branch used between its last two counts. **Expected from sales** is what the portions sold should have taken by the recipes, and **Difference** is how much more (+) or less was used.', '**الاستهلاك** يعرض ما استهلكه الفرع بين آخر جردين. و**المتوقع من المبيعات** هو ما كان يجب أن تستهلكه الحصص المباعة بحسب الوصفات، و**الفرق** هو الزيادة (+) أو النقص في الاستهلاك.'],
  ],
  tips: [
    ['The bell reminds you every morning about a transfer you have not confirmed, a missing quantity you have not explained, or an approved request you have not sent. After two days management is told too.', 'يذكّرك الجرس كل صباح بتحويل لم تؤكده، أو نقص لم توضحه، أو طلب معتمد لم ترسله. وبعد يومين تُبلَّغ الإدارة أيضًا.'],
    ['A warning appears when you send more than your branch can have by its last count and deliveries; you can still send it.', 'يظهر تنبيه عند إرسال أكثر مما يمكن أن يكون لدى فرعك بحسب آخر جرد وتوريدات؛ ويمكنك الإرسال رغم ذلك.'],
    ['The bell tells you when another branch sends you a transfer, and when yours is received, refused or cancelled.', 'يخبرك الجرس عندما يرسل إليك فرع آخر تحويلًا، وعندما يُستلم تحويلك أو يُرفض أو يُلغى.'],
    ['Saving a count again on the same day replaces it. Usage needs at least two counts.', 'حفظ الجرد مرة أخرى في اليوم نفسه يستبدله. والاستهلاك يحتاج جردين على الأقل.'],
    ['A difference often means waste, a transfer or a delivery that was not recorded, or a wrong count. Record waste every day so the figure stays right.', 'الفرق يعني غالبًا هدرًا أو تحويلًا أو استلامًا لم يُسجَّل، أو جردًا غير صحيح. سجّل الهدر كل يوم ليبقى الرقم صحيحًا.'],
    ['Waste can be dated up to 7 days back; the reason **Other** needs a note. Refusing a transfer needs a reason.', 'يمكن تسجيل الهدر بتاريخ حتى 7 أيام سابقة؛ والسبب **أخرى** يحتاج ملاحظة. ورفض التحويل يحتاج سببًا.'],
  ],
});

// ───────────────────────── driver ─────────────────────────

H('_intro', 'DRIVER', {
  title: ['Driver — how your day works', 'السائق — كيف يسير يومك'],
  what: [
    'You load orders at the warehouse and the factory and deliver them to the branches, in order.',
    'تحمّل الطلبات من المستودع والمصنع وتوصلها إلى الفروع بالترتيب.',
  ],
  steps: [
    ['Open **Today** at the start of your shift to see what to load and where to go.', 'افتح **اليوم** في بداية نوبتك لترى ما تحمّله وإلى أين تذهب.'],
    ['At each pickup, load the goods and press **✓ Loaded**.', 'عند كل نقطة تحميل، حمّل البضاعة واضغط **✓ تم التحميل**.'],
    ['Drive to the stops in their numbered order; at each branch press **Delivered to …**.', 'اذهب إلى المحطات بترتيب أرقامها؛ وعند كل فرع اضغط **تم التوصيل إلى …**.'],
    ['Check **My Tasks** for other jobs and press **✓ Mark done** when each is finished.', 'راجع **مهامي** للأعمال الأخرى واضغط **✓ تم الإنجاز** عند إنهاء كل منها.'],
    ['Report a problem in **Maintenance** with **Report a problem**.', 'أبلغ عن أي مشكلة في **الصيانة** عبر **الإبلاغ عن مشكلة**.'],
    ['Watch the bell and **Messages** for requests.', 'تابع الجرس و**الرسائل** لمعرفة الطلبات.'],
  ],
  tips: [
    ['Press the ? button on any screen to see how it works.', 'اضغط زر ? في أي شاشة لمعرفة طريقة استخدامها.'],
  ],
});

H('home', 'DRIVER', {
  title: ["Today's route", 'مسار اليوم'],
  what: [
    'What to load at the warehouse or factory today, and the branches to deliver to, in order.',
    'ما تحمّله اليوم من المستودع أو المصنع، والفروع التي توصل إليها بالترتيب.',
  ],
  steps: [
    ['If a bar at the top says you have open tasks, press **View tasks**.', 'إذا ظهر شريط في الأعلى بأن لديك مهام مفتوحة، اضغط **عرض المهام**.'],
    ['**Pick up** cards list the sections in your car, the branches and the total of each item to load.', 'بطاقات **التحميل** تعرض الأقسام التي في سيارتك، والفروع، وإجمالي كل صنف للتحميل.'],
    ['When everything is loaded, press **✓ Loaded**, then **Yes, loaded**; those orders are now on the way.', 'عندما يكتمل التحميل اضغط **✓ تم التحميل** ثم **نعم، تم التحميل**؛ فتصبح هذه الطلبات في الطريق.', '[data-load]'],
    ['Under **Deliveries**, go to the stops in their numbered order. One stop per branch holds every section you carry there, from the warehouse and the factory.', 'تحت **التوصيلات** اذهب إلى المحطات بترتيب أرقامها. لكل فرع محطة واحدة فيها كل الأقسام التي تحملها إليه، من المستودع والمصنع.'],
    ['At each branch, press **Delivered to …**, then **Yes, delivered**.', 'عند كل فرع اضغط **تم التوصيل إلى …** ثم **نعم، تم التوصيل**.', '[data-deliver]'],
    ['Finished stops move to **Delivered today**. Press **Refresh** to see new work.', 'تنتقل النقاط المنتهية إلى **وُصّل اليوم**. اضغط **تحديث** لرؤية عمل جديد.', '#refresh'],
  ],
  tips: [
    ['A stop marked **To load** cannot be delivered before it is loaded at the pickup.', 'المحطة المعلَّمة **للتحميل** لا يمكن توصيلها قبل تحميلها من نقطة الاستلام.'],
    ['This cannot be undone here. The branch then counts the goods and reports any differences.', 'لا يمكن التراجع عن ذلك هنا. بعدها يعدّ الفرع البضاعة ويبلّغ عن أي فروقات.'],
  ],
});

H('tasks', 'DRIVER', {
  title: ['My Tasks', 'مهامي'],
  what: [
    'Jobs the warehouse manager gives you besides deliveries, for example picking something up.',
    'أعمال يكلّفك بها مدير المستودع إلى جانب التوصيل، مثل إحضار شيء ما.',
  ],
  steps: [
    ['Read each open task: its details, who gave it and when, and its due date (**Overdue** when late).', 'اقرأ كل مهمة مفتوحة: تفاصيلها، ومن كلّفك بها ومتى، وموعدها (**متأخر** عند التأخر).'],
    ['When it is done, press **✓ Mark done**, add a **Note (optional)**, and press **Mark done**.', 'عند إنجازها اضغط **✓ تم الإنجاز**، وأضف **ملاحظة (اختياري)**، ثم اضغط **تم الإنجاز**.', '[data-done]'],
    ['**Recently finished** shows your last done or cancelled tasks.', '**المنتهية مؤخرًا** تعرض آخر مهامك المنجزة أو الملغاة.'],
  ],
  tips: [
    ['Only the warehouse manager can give or cancel tasks; they see when you finished each one and your note.', 'مدير المستودع فقط يستطيع إسناد المهام أو إلغاءها؛ ويرى متى أنهيت كل مهمة وملاحظتك.'],
  ],
});

// ───────────────────────── Complaints (the branch's own) ─────────────────────────
H('complaints', 'BRANCH', {
  title: ['Complaints', 'الشكاوى'],
  what: ['What customers complained about in your branch, who is settling each complaint and by when, and what the customer was given.', 'ما اشتكى منه العملاء في فرعك، ومن يسوّي كل شكوى ومتى، وما قُدِّم للعميل.'],
  steps: [
    ['Read the tiles: **Complaints to settle** and **Past the deadline**.', 'اقرأ البطاقات: **شكاوى بانتظار التسوية** و**تجاوزت الموعد النهائي**.'],
    ['Read each complaint. **Follow-up** shows its deadline, the person responsible, the order and what the customer was given.', 'اقرأ كل شكوى. تعرض **المتابعة** الموعد النهائي والمسؤول والطلب وما قُدِّم للعميل.'],
    ['Press **Write our answer** and write what happened from the branch’s side. The person responsible is told.', 'اضغط **اكتب جوابنا** واكتب ما حدث من جهة الفرع. يُبلَّغ المسؤول بذلك.'],
  ],
  tips: [
    ['You can change your answer until the complaint is settled. A settled complaint stays in the list for 90 days.', 'يمكنك تعديل جوابك إلى أن تُسوّى الشكوى. تبقى الشكوى بعد تسويتها في القائمة 90 يومًا.'],
    ['Each complaint the branch was at fault for takes 2 points off the branch score, 10 at most.', 'كل شكوى كان الفرع سببًا فيها تخصم نقطتين من تقييم الفرع، وبحد أقصى 10 نقاط.'],
  ],
});
