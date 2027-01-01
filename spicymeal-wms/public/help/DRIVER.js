/* SpicyMeal ERP — how-to guides for the screens of this role (generated: do not edit by hand; English and Arabic).
   H(screen, roles, { title, what, steps: [[English, Arabic, element to point at]], tips: [[English, Arabic]] }) */
H("inbox", "*", {
  title: ["Messages & requests","الرسائل والطلبات"],
  what: ["Your conversations. A request stays open until it is marked done; a message just tells or asks.","محادثاتك. الطلب يبقى مفتوحًا حتى يُعلَّم كمنجَز، أما الرسالة فللإخبار أو السؤال فقط."],
  steps: [
    ["Press **New request** or **New message**. On a computer, the **+** beside the bell also starts a request.","اضغط **طلب جديد** أو **رسالة جديدة**. على الكمبيوتر، زر **+** بجانب الجرس يبدأ طلبًا أيضًا."],
    ["Pick a tab: **For me to do**, **Asked by me**, **All**, **Messages**, **Finished** or **Put away**.","اختر تبويبًا: **مطلوب مني**، **طلبتُها**، **الكل**، **الرسائل**، **منتهي**، **مؤرشف**.",".ib-bar .seg"],
    ["Type in **Search** and press Enter; **Show all** clears it.","اكتب في **بحث** واضغط Enter؛ و**عرض الكل** يلغي البحث.",".ib-search"],
    ["Badges show **Urgent**, **Due today** or **Late**, and who has a request: **With you** or **Anyone can take it**.","الشارات تبيّن **عاجل** أو **مستحق اليوم** أو **متأخر**، ومع من الطلب: **لديك** أو **يمكن لأي شخص استلامه**."],
    ["Tap a line to open it; a number on it means new replies.","اضغط على السطر لفتحه؛ والرقم عليه يعني وجود ردود جديدة."]
  ],
  tips: [
    ["Only the people in a conversation can read it — not even the administrator can.","لا يقرأ المحادثة إلا المشاركون فيها — ولا حتى مدير النظام."],
    ["The bell lists your notifications. The number on **Messages** counts unread conversations, or, in gold, requests waiting for you.","الجرس يعرض إشعاراتك. والرقم على **الرسائل** يعدّ المحادثات غير المقروءة، أو باللون الذهبي الطلبات التي تنتظرك."]
  ],
});
H("inbox/new", "*", {
  title: ["New message or request","رسالة أو طلب جديد"],
  what: ["Write to a person, to everyone with a job, or to a team.","اكتب إلى شخص، أو إلى كل من يعمل بوظيفة معيّنة، أو إلى فريق."],
  steps: [
    ["Choose **Request** (stays open until done) or **Message**.","اختر **الطلب** (يبقى مفتوحًا حتى يُنجَز) أو **رسالة**.",".choose"],
    ["In **To**, type a name, job or team and pick it, or tap a **Quick:** choice; × removes one.","في **إلى** اكتب اسمًا أو وظيفة أو فريقًا واختره، أو اضغط أحد اختيارات **سريع:**؛ و× يحذف الاختيار.","#pk"],
    ["Write the **Subject** and the **Message** — both are required.","اكتب **الموضوع** و**الرسالة** — كلاهما مطلوب."],
    ["For a request, set **Needed by** (or tap a quick date) and **How urgent**: **Normal** or **Urgent**.","في الطلب حدّد **مطلوب قبل** (أو اضغط تاريخًا سريعًا) و**مدى الاستعجال**: **عادية** أو **عاجل**.",".req-only"],
    ["From the Help panel, **About the page** links the screen you are asking about.","عند القدوم من لوحة المساعدة، يربط **بخصوص الصفحة** الشاشة التي تسأل عنها."],
    ["Press **Send** (or Ctrl+Enter); the people you chose are notified.","اضغط **إرسال** (أو Ctrl+Enter)؛ ويصل إشعار لمن اخترتهم.","#nf button.primary"]
  ],
  tips: [
    ["A request to one person is with them; sent to a job or team, anyone there can take it.","الطلب المرسل إلى شخص واحد يكون لديه؛ وإذا أُرسل إلى وظيفة أو فريق يمكن لأي شخص فيها أن يتولاه."],
    ["You cannot send only to yourself or to a team with nobody in it.","لا يمكنك الإرسال إلى نفسك فقط أو إلى فريق ليس فيه أحد."]
  ],
});
H("inbox/:id", "*", {
  title: ["Conversation","المحادثة"],
  what: ["One message or request, everything written in it, and who is in it.","رسالة أو طلب واحد، وكل ما كُتب فيه، ومن يشارك فيه."],
  steps: [
    ["Type a reply and press **Send** (or Ctrl+Enter); new replies appear by themselves.","اكتب ردك واضغط **إرسال** (أو Ctrl+Enter)؛ والردود الجديدة تظهر تلقائيًا.","#composer"],
    ["A request sent to a group: press **I’ll do it** so everyone knows it is with you.","طلب مرسل إلى مجموعة: اضغط **سأتولاه** ليعرف الجميع أنه لديك.",".rp-actions"],
    ["**Mark done** closes it (optional note); **Pass on** hands it to another person or team.","**تم الإنجاز** يغلقه (مع ملاحظة اختيارية)؛ و**تحويل** يسلّمه إلى شخص أو فريق آخر."],
    ["**Cancel request** is for the one who asked; **Open again** reopens a closed request.","**إلغاء الطلب** متاح لصاحب الطلب؛ و**إعادة فتح** يعيد فتح طلب مغلق."],
    ["In a message, **Add people** brings others in; they see everything written so far.","في الرسالة، **إضافة أشخاص** يُدخل آخرين؛ ويرون كل ما كُتب من قبل.","[data-act=\"add\"]"],
    ["**Put it away** hides it until someone writes again; **Bring back** returns it.","**أرشفة** تخفيها حتى يكتب أحد مجددًا؛ و**إعادة** يرجعها.","#ib-arch"],
    ["**Open the page this is about** opens the linked screen.","**فتح الصفحة المعنية** يفتح الشاشة المرتبطة."]
  ],
  tips: [
    ["Only the person who has a request, or who asked, can mark it done or pass it on.","لا يعلّم الطلب كمنجَز أو يحوّله إلا من لديه الطلب أو صاحبه."],
    ["A request with a due date sends a daily reminder from that date.","الطلب الذي له موعد يرسل تذكيرًا يوميًا ابتداءً من موعده."]
  ],
});
H("handbook", "*", {
  title: ["Staff Handbook","دليل الموظف"],
  what: ["The company’s own rules and ways of working, in English and Arabic. How to use this system is in Help.","أنظمة الشركة وطرق العمل فيها، بالعربية والإنجليزية. أما طريقة استخدام هذا النظام فتجدها في المساعدة."],
  steps: [
    ["Press a page to read it. Pages are listed by topic; **New** and **Updated** mark the ones from the last 14 days.","اضغط على صفحة لقراءتها. الصفحات مرتبة حسب الموضوع؛ و**جديدة** و**محدّثة** لصفحات آخر 14 يومًا."],
    ["Type a word in **Search the handbook** and press **Search**. It looks in both languages.","اكتب كلمة في **ابحث في الدليل** واضغط **بحث**. ويشمل البحث اللغتين.","#hbf"],
    ["**Ask the handbook** answers a question from the published pages. It shows once questions are switched on and a page is published.","**اسأل الدليل** يجيب عن سؤالك من الصفحات المنشورة. ويظهر عندما تُفعَّل أسئلة الدليل وتوجد صفحة منشورة."],
    ["Managers press **New page** to write one. **Being written** lists drafts, pages waiting to be published and pages sent back.","يضغط المديرون **صفحة جديدة** لكتابة صفحة. و**قيد الكتابة** تعرض المسودات والصفحات بانتظار النشر والصفحات التي أُرجعت."]
  ],
  tips: [
    ["Staff see only published pages. The administrator publishes.","لا يرى الموظفون إلا الصفحات المنشورة. والنشر لمدير النظام."],
    ["No page on your topic? Tell HR or the administrator, who can write it.","لا توجد صفحة عن موضوعك؟ أخبر الموارد البشرية أو مدير النظام لكتابتها."]
  ],
});
H("handbook/:id", "*", {
  title: ["Handbook page","صفحة في الدليل"],
  what: ["One page of the staff handbook, as it was last published.","صفحة واحدة من دليل الموظف كما نُشرت آخر مرة."],
  steps: [
    ["The button at the top shows the page in the other language.","الزر في الأعلى يعرض الصفحة باللغة الأخرى."],
    ["Managers press **Change this page** (or **Open the draft**) to write a new text. Staff keep seeing this one until the new one is published.","يضغط المديرون **عدّل هذه الصفحة** (أو **فتح المسودة**) لكتابة نص جديد. ويبقى هذا النص ظاهرًا للموظفين إلى أن يُنشر الجديد."],
    ["**Versions** (managers) keeps every published text: who wrote it, who published it and what changed. **Read the text** opens an earlier one.","**الإصدارات** (للمديرين) تحفظ كل نص نُشر: من كتبه ومن نشره وما الذي تغيّر. و**قراءة النص** تفتح إصدارًا سابقًا."],
    ["The administrator can press **Take out of the handbook**, and **Put back in the handbook** later.","يستطيع مدير النظام الضغط على **سحبها من الدليل**، ثم **إعادتها إلى الدليل** لاحقًا.","#hb-out"]
  ],
  tips: [
    ["A page that is taken out keeps its text and versions; only managers still see it.","الصفحة المسحوبة يبقى نصها وإصداراتها؛ ولا يراها بعد ذلك إلا المديرون."]
  ],
});
H("handbook/ask", "*", {
  title: ["Ask the handbook","اسأل الدليل"],
  what: ["Ask in your own words; the answer comes only from the published handbook pages.","اسأل بكلماتك؛ والإجابة من صفحات الدليل المنشورة فقط."],
  steps: [
    ["Type a question in English or Arabic and press **Ask**, or tap one of the suggestions.","اكتب سؤالك بالعربية أو الإنجليزية واضغط **اسأل**، أو اضغط أحد الاقتراحات."],
    ["Under the answer, **From:** names the pages it came from. Open the page before you act on the answer.","تحت الإجابة، **من:** تذكر الصفحات التي جاءت منها. افتح الصفحة قبل أن تعمل بالإجابة."],
    ["**New conversation** clears the screen and starts again.","**محادثة جديدة** تمسح الشاشة وتبدأ من جديد."]
  ],
  tips: [
    ["When the pages do not answer your question it says so. Ask your manager.","إذا لم تجب الصفحات عن سؤالك فسيخبرك بذلك. اسأل مديرك."],
    ["Each person can ask 30 questions a day.","لكل شخص 30 سؤالًا في اليوم."]
  ],
});
H("calendar", "*", {
  title: ["Calendar","التقويم"],
  what: ["Your entries, entries shared with you, company dates, and requests with a due date.","إدخالاتك، وما يُشارَك معك، ومواعيد الشركة، والطلبات التي لها موعد."],
  steps: [
    ["Move with the arrows and **Today**; switch between **Month**, **Week** and **List**.","تنقّل بالأسهم و**اليوم**؛ وبدّل بين **الشهر** و**الأسبوع** و**قائمة**.",".cal-bar"],
    ["Show **Everything I can see**, **Only mine**, or one person.","اعرض **كل ما يمكنني رؤيته** أو **الخاص بي فقط** أو شخصًا معيّنًا.","#cal-who"],
    ["Tap a day to list it at the side, or an entry to open it; **Request due** opens the request.","اضغط على يوم لعرضه على الجانب، أو على إدخال لفتحه؛ و**موعد طلب** يفتح الطلب.","#dp"],
    ["Press **New entry** (or + on a day) and fill **Title**, the times or **All day**, **Where (optional)**, **Repeats**, **Reminder**, **Colour** and **Notes (optional)**.","اضغط **إدخال جديد** (أو + على يوم) واملأ **العنوان**، والأوقات أو **طوال اليوم**، و**المكان (اختياري)**، و**التكرار**، و**تذكير**، و**اللون**، و**ملاحظات (اختياري)**.","#cal-new"],
    ["In **Who can see it** pick **Only me**, **Chosen people** (they are invited) or **Everyone**, then press **Save**.","في **من يمكنه رؤيته** اختر **أنا فقط** أو **أشخاص محددون** (تصلهم دعوة) أو **الجميع**، ثم اضغط **حفظ**."],
    ["In an entry: answer **Going**, **Maybe** or **Not going** if invited; **Change** or **Remove** your own; **Message** writes to its maker.","في الإدخال: أجب **سأحضر** أو **ربما** أو **لن أحضر** إن دُعيت؛ و**تغيير** أو **إزالة** لإدخالك؛ و**رسالة** تكتب لمن أنشأه."]
  ],
  tips: [
    ["Invited people are told when the time or place changes or the entry is removed.","يُبلَّغ المدعوون عند تغيير الوقت أو المكان أو حذف الإدخال."],
    ["The administrator and marketing can give an entry a **Sales day tag** (salary day, a holiday, a match, an offer). The day is then marked beside its sales, in sales alerts and in the Offer check.","يمكن للمدير والتسويق إعطاء الإدخال **علامة يوم المبيعات** (يوم الرواتب، عطلة، مباراة، عرض). فيُشار إلى اليوم بجانب مبيعاته وفي تنبيهات المبيعات وفي نتيجة العروض."]
  ],
});
H("notifications", "*", {
  title: ["My notifications","إشعاراتي"],
  what: ["How you hear about messages, requests and calendar reminders. Only you can change this.","كيف تصلك أخبار الرسائل والطلبات وتذكيرات التقويم. أنت فقط من يغيّر هذا."],
  steps: [
    ["The WhatsApp card says **Connected** or **Not connected yet**.","بطاقة واتساب تقول **متصل** أو **غير متصل بعد**.","#waf"],
    ["Type **My mobile number**, switch on **Send me notifications on WhatsApp**, tick **What to send**, and press **Save**.","اكتب **رقم جوالي**، وفعّل **أرسل لي الإشعارات على واتساب**، واختر **ما يُرسَل**، ثم اضغط **حفظ**."],
    ["In **E-mail**, type **My e-mail address** and press **Save**: payment reminders that stay unanswered are e-mailed there (accountants and the CFO after a day, the administrator and the General Manager after two).","في **البريد الإلكتروني** اكتب **بريدي الإلكتروني** واضغط **حفظ**: تُرسل إليه تذكيرات الدفع التي لم يُستجب لها (المحاسبون والمدير المالي بعد يوم، ومدير النظام والمدير العام بعد يومين).","#emf"],
    ["**In the app** lists every notification, newest first; tap one to open it.","**داخل النظام** يعرض كل الإشعارات، الأحدث أولًا؛ اضغط أي إشعار لفتحه.",".nt-list"],
    ["**Mark all as read** clears the count on the bell. The gear button under the bell opens this screen.","**تحديد الكل كمقروء** يمسح العدد على الجرس. وزر الترس في لوحة الجرس يفتح هذه الشاشة.","#allread"]
  ],
  tips: [
    ["The bell also tells you when something waits for your approval, and when a decision is made on something you sent: payment requests, purchase orders, maintenance jobs, transfers and branch orders. Payment and purchase notifications show only the reference number, never an amount.","يخبرك الجرس أيضًا عندما ينتظر شيء موافقتك، وعندما يُتخذ قرار في شيء أرسلته: طلبات الدفع وأوامر الشراء وأعمال الصيانة والتحويلات وطلبات الفروع. وإشعارات الدفع والشراء تذكر الرقم المرجعي فقط، ولا تذكر أي مبلغ."],
    ["Until the company’s WhatsApp Business number is connected, nothing is sent there — everything still shows under the bell. You can save your number now.","إلى أن يُربط رقم واتساب الأعمال للشركة لا يُرسل إليه شيء — ويظهر كل شيء تحت الجرس. يمكنك حفظ رقمك الآن."],
    ["Others cannot see your number; the administrator sees only its first and last digits.","لا يرى الآخرون رقمك؛ ولا يرى مدير النظام إلا أوله وآخره."],
    ["Reply to a WhatsApp message to answer the conversation it came from.","ردّ على رسالة واتساب لتجيب في المحادثة التي جاءت منها."]
  ],
});
H("account", "*", {
  title: ["Change password","تغيير كلمة المرور"],
  what: ["Change your own password, and put SpicyMeal on your phone’s home screen.","غيّر كلمة مرورك، وضع سبايسي ميل على الشاشة الرئيسية لجوالك."],
  steps: [
    ["Open this screen with **Password** in the menu of the round button with your initials, at the top corner.","افتح هذه الشاشة من **كلمة المرور** في قائمة الزر الدائري الذي يحمل الأحرف الأولى من اسمك، في أعلى الشاشة.","#me-btn"],
    ["Type your **Current password**.","اكتب **كلمة المرور الحالية**.","#pf"],
    ["Type the new one in **New password (min 8 characters)** and press **Update password**.","اكتب الجديدة في **كلمة المرور الجديدة (الحد الأدنى 8 أحرف)** واضغط **تحديث كلمة المرور**."],
    ["Under **Phone app**, press **Install the app** if it shows. On iPhone, tap Share in Safari, then “Add to Home Screen”.","تحت **تطبيق الجوال** اضغط **تثبيت التطبيق** إن ظهر. على الآيفون اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية».","#install-card"]
  ],
  tips: [
    ["The new password must differ from the current one, must not be easy to guess, and must not be your username.","يجب أن تختلف كلمة المرور الجديدة عن الحالية، وألا تكون سهلة التخمين، وألا تكون اسم المستخدم."],
    ["After a change you are signed out on your other devices.","بعد التغيير يُسجَّل خروجك من أجهزتك الأخرى."]
  ],
});
H("_intro", "DRIVER", {
  title: ["Driver — how your day works","السائق — كيف يسير يومك"],
  what: ["You load orders at the warehouse and the factory and deliver them to the branches, in order.","تحمّل الطلبات من المستودع والمصنع وتوصلها إلى الفروع بالترتيب."],
  steps: [
    ["Open **Today** at the start of your shift to see what to load and where to go.","افتح **اليوم** في بداية نوبتك لترى ما تحمّله وإلى أين تذهب."],
    ["At each pickup, load the goods and press **✓ Loaded**.","عند كل نقطة تحميل، حمّل البضاعة واضغط **✓ تم التحميل**."],
    ["Drive to the stops in their numbered order; at each branch press **Delivered to …**.","اذهب إلى المحطات بترتيب أرقامها؛ وعند كل فرع اضغط **تم التوصيل إلى …**."],
    ["Check **My Tasks** for other jobs and press **✓ Mark done** when each is finished.","راجع **مهامي** للأعمال الأخرى واضغط **✓ تم الإنجاز** عند إنهاء كل منها."],
    ["Report a problem in **Maintenance** with **Report a problem**.","أبلغ عن أي مشكلة في **الصيانة** عبر **الإبلاغ عن مشكلة**."],
    ["Watch the bell and **Messages** for requests.","تابع الجرس و**الرسائل** لمعرفة الطلبات."]
  ],
  tips: [
    ["Press the ? button on any screen to see how it works.","اضغط زر ? في أي شاشة لمعرفة طريقة استخدامها."]
  ],
});
H("home", "DRIVER", {
  title: ["Today's route","مسار اليوم"],
  what: ["What to load at the warehouse or factory today, and the branches to deliver to, in order.","ما تحمّله اليوم من المستودع أو المصنع، والفروع التي توصل إليها بالترتيب."],
  steps: [
    ["If a bar at the top says you have open tasks, press **View tasks**.","إذا ظهر شريط في الأعلى بأن لديك مهام مفتوحة، اضغط **عرض المهام**."],
    ["**Pick up** cards list the sections in your car, the branches and the total of each item to load.","بطاقات **التحميل** تعرض الأقسام التي في سيارتك، والفروع، وإجمالي كل صنف للتحميل."],
    ["When everything is loaded, press **✓ Loaded**, then **Yes, loaded**; those orders are now on the way.","عندما يكتمل التحميل اضغط **✓ تم التحميل** ثم **نعم، تم التحميل**؛ فتصبح هذه الطلبات في الطريق.","[data-load]"],
    ["Under **Deliveries**, go to the stops in their numbered order. One stop per branch holds every section you carry there, from the warehouse and the factory.","تحت **التوصيلات** اذهب إلى المحطات بترتيب أرقامها. لكل فرع محطة واحدة فيها كل الأقسام التي تحملها إليه، من المستودع والمصنع."],
    ["At each branch, press **Delivered to …**, then **Yes, delivered**.","عند كل فرع اضغط **تم التوصيل إلى …** ثم **نعم، تم التوصيل**.","[data-deliver]"],
    ["Finished stops move to **Delivered today**. Press **Refresh** to see new work.","تنتقل النقاط المنتهية إلى **وُصّل اليوم**. اضغط **تحديث** لرؤية عمل جديد.","#refresh"]
  ],
  tips: [
    ["A stop marked **To load** cannot be delivered before it is loaded at the pickup.","المحطة المعلَّمة **للتحميل** لا يمكن توصيلها قبل تحميلها من نقطة الاستلام."],
    ["This cannot be undone here. The branch then counts the goods and reports any differences.","لا يمكن التراجع عن ذلك هنا. بعدها يعدّ الفرع البضاعة ويبلّغ عن أي فروقات."]
  ],
});
H("tasks", "DRIVER", {
  title: ["My Tasks","مهامي"],
  what: ["Jobs the warehouse manager gives you besides deliveries, for example picking something up.","أعمال يكلّفك بها مدير المستودع إلى جانب التوصيل، مثل إحضار شيء ما."],
  steps: [
    ["Read each open task: its details, who gave it and when, and its due date (**Overdue** when late).","اقرأ كل مهمة مفتوحة: تفاصيلها، ومن كلّفك بها ومتى، وموعدها (**متأخر** عند التأخر)."],
    ["When it is done, press **✓ Mark done**, add a **Note (optional)**, and press **Mark done**.","عند إنجازها اضغط **✓ تم الإنجاز**، وأضف **ملاحظة (اختياري)**، ثم اضغط **تم الإنجاز**.","[data-done]"],
    ["**Recently finished** shows your last done or cancelled tasks.","**المنتهية مؤخرًا** تعرض آخر مهامك المنجزة أو الملغاة."]
  ],
  tips: [
    ["Only the warehouse manager can give or cancel tasks; they see when you finished each one and your note.","مدير المستودع فقط يستطيع إسناد المهام أو إلغاءها؛ ويرى متى أنهيت كل مهمة وملاحظتك."]
  ],
});
H("maintenance", "BRANCH WAREHOUSE_MANAGER DRIVER", {
  title: ["Maintenance","الصيانة"],
  what: ["Report anything that needs repair at your place or on your vehicle, and follow it until it is fixed.","أبلغ عن أي شيء يحتاج إلى إصلاح في موقعك أو في مركبتك، وتابعه حتى يُصلح."],
  steps: [
    ["Tap **Report a problem** to send a new request to the maintenance supervisor.","اضغط **الإبلاغ عن مشكلة** لإرسال طلب جديد إلى مشرف الصيانة.","a[href=\"#/maintenance/new\"]"],
    ["Tap **Open** for jobs not closed yet, or **All** to include closed, rejected and cancelled ones.","اضغط **مفتوح** لرؤية الأعمال التي لم تُغلق بعد، أو **الكل** لرؤية المغلقة والمرفوضة والملغاة أيضًا.",".seg"],
    ["Follow the **Status** of each job: New, Assigned, In progress, Done — to check, then Closed.","تابع **الحالة** لكل عمل: جديد، ثم مُسند، ثم قيد التنفيذ، ثم منجز — للتدقيق، ثم مغلق."],
    ["**Due** is the date the supervisor set (**Overdue** in red means it is late); **Who** is the technician or contractor.","**الاستحقاق** هو التاريخ الذي حدده المشرف (و**متأخر** بالأحمر يعني أنه تأخر)، و**من** هو الفني أو المقاول."],
    ["Tap a row to open the job, read its notes or add one.","اضغط على أي سطر لفتح العمل وقراءة ملاحظاته أو إضافة ملاحظة."],
    ["Tap **Equipment** to see your vehicles and equipment and whether each one works. Tap one to open its page.","اضغط **معدات** لرؤية مركباتك ومعداتك وهل تعمل كل منها. اضغط أيًّا منها لفتح صفحتها."],
    ["Tap **Scan label** and point the camera at the QR label on a machine to open it (or type its code).","اضغط **مسح الملصق** ووجّه الكاميرا إلى ملصق QR على الجهاز لفتحه (أو اكتب رمزه).","#ascan"]
  ],
  tips: [
    ["The bell tells you when your request is done or rejected.","يخبرك الجرس عند تنفيذ طلبك أو رفضه."],
    ["You see the jobs for your branch, warehouse or factory, the ones you reported, and, for drivers, jobs on the vehicle assigned to you.","تظهر لك أعمال فرعك أو مستودعك أو المصنع، والأعمال التي أبلغت عنها، وللسائق أعمال المركبة المسندة إليه."]
  ],
});
H("maintenance/new", "BRANCH WAREHOUSE_MANAGER DRIVER", {
  title: ["Report a problem","الإبلاغ عن مشكلة"],
  what: ["Send a repair request to the maintenance supervisor.","أرسل طلب إصلاح إلى مشرف الصيانة."],
  steps: [
    ["Under **What kind of problem?** tap the type, for example lights, plumbing or vehicles.","من **ما نوع المشكلة؟** اختر النوع، مثل الإضاءة أو السباكة أو المركبات.",".cat-grid"],
    ["Tap **Record a voice note** and say what is wrong, in any language, then tap **Stop** (up to 2 minutes). You can play it back, or delete it and record again.","اضغط **سجّل رسالة صوتية** وقل ما المشكلة بأي لغة، ثم اضغط **إيقاف** (حتى دقيقتين). يمكنك سماعها، أو حذفها والتسجيل مرة أخرى.","#mvoice"],
    ["Or write a **short description** instead. In **Details (optional)** say where exactly, since when, and what you already tried.","أو اكتب **وصفًا مختصرًا** بدلًا منها. وفي **التفاصيل (اختياري)** اذكر المكان بالضبط ومنذ متى وما الذي جربته.","[name=\"title\"]"],
    ["Tap **Add photos** or **Add a video** to show the problem. Keep a video under half a minute. You can also add them later on the job.","اضغط **إضافة صور** أو **إضافة فيديو** لإظهار المشكلة. اجعل الفيديو أقل من نصف دقيقة. ويمكنك إضافتها لاحقًا في صفحة العمل.","#mmedia"],
    ["Choose the **Priority**; use **Urgent — stops work** only when work really cannot go on.","اختر **الأولوية**، واستخدم **عاجل — يوقف العمل** فقط عندما يتوقف العمل فعلًا.","[name=\"priority\"]"],
    ["If it is about a vehicle or equipment, pick it in the list. Drivers must pick the **Vehicle** (their own is already selected).","إذا كانت المشكلة في مركبة أو معدة فاخترها من القائمة. على السائق اختيار **مركبة** (ومركبته مختارة مسبقًا).","[name=\"asset_id\"]"],
    ["If it no longer works at all, tick **It has stopped working**: it is marked out of order until it is repaired.","إذا لم تعد تعمل إطلاقًا فحدّد **توقفت عن العمل**: تُسجَّل معطلة حتى تُصلح.","#downf"],
    ["Tap **Send request**. The job opens so you can follow it.","اضغط **إرسال الطلب**، فيُفتح العمل لتتابعه.",".actionbar button"]
  ],
  tips: [
    ["The place is filled in for you: your branch, your warehouse or factory, or where the chosen vehicle is kept.","يُحدَّد المكان تلقائيًا: فرعك، أو مستودعك أو المصنع، أو مكان المركبة المختارة."],
    ["While the request is still New, you can cancel it from the job screen.","ما دام الطلب بحالة جديد يمكنك إلغاؤه من شاشة العمل."]
  ],
});
H("maintenance/:id", "BRANCH WAREHOUSE_MANAGER DRIVER", {
  title: ["Maintenance job","أمر عمل الصيانة"],
  what: ["Follow one repair request: its status, who is working on it, and what was done.","تابع طلب إصلاح واحد: حالته، ومن يعمل عليه، وما الذي تم."],
  steps: [
    ["The bar at the top shows the next step, for example **Waiting for the maintenance supervisor.**","يبيّن الشريط في الأعلى الخطوة التالية، مثل **بانتظار مشرف الصيانة.**"],
    ["See **Where**, **Reported by**, **Due**, **Technician** and **Contractor**; **Work done:** appears when the work is finished.","اطّلع على **المكان** و**المُبلّغ** و**الاستحقاق** و**الفني** و**المقاول**، ويظهر **العمل المنجز:** عند انتهاء العمل."],
    ["Type in **Add a note or update** and tap **Add note** to tell the supervisor or technician something.","اكتب في **أضف ملاحظة أو تحديثًا** ثم اضغط **إضافة ملاحظة** لإبلاغ المشرف أو الفني بأي شيء.","#nf"],
    ["If you reported the job and it is still New, you can tap **Cancel**, then **Cancel job**.","إذا كنت أنت من أبلغ والعمل ما زال جديدًا، يمكنك الضغط على **إلغاء** ثم **إلغاء أمر العمل**.","[data-a=\"cancel\"]"],
    ["See every change, with its time and who made it, under **History**.","تجد كل تغيير مع وقته ومن قام به في **السجل**.",".hist"]
  ],
  tips: [
    ["If the supervisor rejects the job, the reason is shown at the top.","إذا رفض المشرف العمل يظهر السبب في الأعلى."],
    ["Notes cannot be added to rejected or cancelled jobs.","لا يمكن إضافة ملاحظات إلى عمل مرفوض أو ملغى."]
  ],
});
H("assets/:id", "BRANCH WAREHOUSE_MANAGER DRIVER EMPLOYEE HR_MANAGER CASH_COLLECTOR MARKETING GR_OFFICER", {
  title: ["Report a problem with equipment","الإبلاغ عن مشكلة في معدة"],
  what: ["Scanning the QR label on a vehicle or piece of equipment opens this page. It shows what it is, where it belongs, whether it works and whether a problem is already reported, and lets you ask maintenance to fix it.","مسح ملصق QR على مركبة أو معدة يفتح هذه الصفحة. تعرض ما هي، وأين مكانها، وهل تعمل، وهل سبق الإبلاغ عن مشكلة فيها، وتتيح لك طلب إصلاحها من الصيانة."],
  steps: [
    ["Check the status next to the name: **Working**, **Out of order**, **Under repair** or **Retired**.","راجع الحالة بجانب الاسم: **تعمل** أو **معطلة** أو **قيد الإصلاح** أو **مستبعدة**."],
    ["Look at **Already reported** first. If your problem is there, maintenance already knows.","انظر أولًا في **تم الإبلاغ عنها**. إذا كانت مشكلتك موجودة فالصيانة تعرف بها."],
    ["Under **Report a problem**, tap **Record a voice note** and say what is wrong, in any language, then tap **Stop**. Or type it instead.","في **الإبلاغ عن مشكلة** اضغط **سجّل رسالة صوتية** وقل ما المشكلة بأي لغة، ثم اضغط **إيقاف**. أو اكتبها بدلًا من ذلك.","#svoice"],
    ["Tick **It has stopped working** if it no longer works, and tap **Send report**.","حدّد **توقفت عن العمل** إذا لم تعد تعمل، ثم اضغط **إرسال البلاغ**.","#srf"]
  ],
  tips: [
    ["Your report goes to the maintenance supervisor, at the place the equipment belongs to. You get a notification when it is done or rejected; scan the label again to see its progress.","يصل بلاغك إلى مشرف الصيانة، باسم الموقع الذي تتبع له المعدة. يصلك إشعار عند إنجازه أو رفضه، وامسح الملصق مرة أخرى لترى تقدّمه."],
    ["Costs and purchase details are not shown here.","لا تظهر هنا التكاليف وبيانات الشراء."]
  ],
});
H("hr/requests", "*", {
  title: ["Requests","الطلبات"],
  what: ["Leave, attendance fixes, overtime, advances and letters. The direct manager decides first, then HR. Big advances also need the CFO.","الإجازات وتصحيحات الحضور والعمل الإضافي والسلف والخطابات. يقرر المدير المباشر أولًا ثم الموارد البشرية، والسلف الكبيرة تحتاج المدير المالي أيضًا."],
  steps: [
    ["**Waiting for me** shows only what you can decide now. Open a request to see the balance and who else is away.","**بانتظاري** تعرض فقط ما يمكنك قراره الآن. افتح الطلب لترى الرصيد ومن الغائب أيضًا."],
    ["Press **Approve** or **Refuse**. A refusal needs a reason; the person sees it.","اضغط **موافقة** أو **رفض**. الرفض يحتاج سببًا يراه الموظف."],
    ["For overtime you can approve fewer minutes than asked, with the reason.","في العمل الإضافي يمكنك اعتماد دقائق أقل من المطلوب مع ذكر السبب."]
  ],
  tips: [
    ["Nobody can approve their own request.","لا أحد يعتمد طلبه بنفسه."],
    ["When an advance is paid out, HR says whether by bank transfer or cash, and from which bank account or petty cash box; the books and the box follow.","عند صرف السلفة تحدد الموارد البشرية هل كان بالتحويل أم نقدًا، ومن أي حساب بنكي أو صندوق عهدة؛ وتتبعها الدفاتر والصندوق."],
    ["When the manager has left or has no login, HR can decide straight away.","إذا غادر المدير أو ليس له حساب دخول، تقرر الموارد البشرية مباشرة."]
  ],
});
H("hr/board", "*", {
  title: ["Attendance today","الحضور اليوم"],
  what: ["Everyone on the schedule for one day, with when they came and left.","كل من في الجدول ليوم واحد، مع وقت حضوره وانصرافه."],
  steps: [
    ["Choose the date and press **Show**. **Not in yet** means the shift has started and there is no punch.","اختر التاريخ واضغط **عرض**. **لم يحضر بعد** تعني أن الفترة بدأت ولا توجد بصمة."],
    ["Open a person to see the whole month. Press **Fix a day** when a punch is missing or wrong.","افتح الموظف لترى الشهر كله. اضغط **تصحيح يوم** عند نقص بصمة أو خطئها."]
  ],
  tips: [
    ["Someone with two shifts in a day is shown once, for both shifts together.","من له فترتان في اليوم يظهر مرة واحدة للفترتين معًا."]
  ],
});
H("hr/reviews", "*", {
  title: ["Reviews & Warnings","التقييمات والإنذارات"],
  what: ["Performance reviews and written warnings. HR sees everyone; a manager sees only the people who report to them. Nobody else can open them.","تقييمات الأداء والإنذارات الكتابية. الموارد البشرية ترى الجميع، والمدير يرى من يتبعون له فقط. لا يفتحها أحد غيرهم."],
  steps: [
    ["The list shows each person's last review, its score and the written warnings of the last 12 months. Press a line to open the person.","تعرض القائمة آخر تقييم لكل شخص ودرجته وإنذارات آخر 12 شهرًا. اضغط على السطر لفتح صفحة الشخص."],
    ["The tiles count the people who were never reviewed and those with a written warning.","تعدّ البطاقات من لم يُقيَّموا قط ومن لديهم إنذار."]
  ],
  tips: [
    ["You do not see your own reviews here. Warning letters addressed to you are in **My Requests**.","لا ترى تقييماتك هنا. خطابات الإنذار الموجهة إليك تجدها في **طلباتي**."]
  ],
});
H("hr/reviews/:id", "*", {
  title: ["Reviews and warnings of one person","تقييمات وإنذارات موظف"],
  what: ["One person's reviews and written warnings, and the buttons to add a new one.","تقييمات الموظف وإنذاراته الكتابية، وأزرار إضافة جديد."],
  steps: [
    ["**New review**: choose the period (it must have ended), score the six lines from 1 to 5 and write the strengths, what to improve and the goals. The score is the average.","**تقييم جديد**: اختر الفترة (يجب أن تكون قد انتهت)، وقيّم البنود الستة من 1 إلى 5 واكتب نقاط القوة وما يحتاج إلى تحسين والأهداف. الدرجة هي المتوسط."],
    ["**Open** shows the review with the late, absent and leave days of the period taken from the clock.","**فتح** يعرض التقييم مع أيام التأخر والغياب والإجازة في الفترة مأخوذة من سجل الحضور."],
    ["**Issue a written warning**: choose first, second or final (the page suggests the next one), the reason, the date of the incident and the language, and write what happened. The person is told at once.","**إصدار إنذار كتابي**: اختر أول أو ثانٍ أو نهائي (تقترح الصفحة التالي)، والسبب وتاريخ الواقعة واللغة، واكتب ما الذي حدث. يُبلَّغ الموظف فورًا."],
    ["Press a written warning to open its letter. The status shows whether the person opened it and confirmed reading it.","اضغط على الإنذار لفتح خطابه. تبيّن الحالة هل فتحه الموظف وأكّد قراءته."]
  ],
  tips: [
    ["The person never sees their reviews. They see only the warning letters addressed to them.","لا يرى الموظف تقييماته أبدًا. يرى فقط خطابات الإنذار الموجهة إليه."],
    ["A review is changed only by the person who wrote it or by HR. A written warning is never deleted: only HR can withdraw it, with a reason, and it stays on file.","لا يغيّر التقييم إلا كاتبه أو الموارد البشرية. الإنذار لا يُحذف أبدًا: تسحبه الموارد البشرية فقط مع ذكر السبب ويبقى في الملف."],
    ["Every opening of these records is written down. HR sees who opened them at the bottom of the page.","كل فتح لهذه السجلات يُسجَّل. ترى الموارد البشرية من فتحها في أسفل الصفحة."]
  ],
});
H("me/warnings/:id", "*", {
  title: ["Written warning","الإنذار الكتابي"],
  what: ["A written warning addressed to you, as it was issued.","إنذار كتابي موجّه إليك كما صدر."],
  steps: [
    ["Read the letter and press **I have read this letter**. This records that you received it, not that you agree with it.","اقرأ الخطاب واضغط **قرأت هذا الخطاب**. هذا يسجّل أنك استلمته، لا أنك موافق عليه."],
    ["**Print / PDF** prints the letter or saves it as a PDF.","**طباعة / PDF** يطبع الخطاب أو يحفظه بصيغة PDF."]
  ],
  tips: [
    ["Your written warnings are listed in **My Requests**.","تجد إنذاراتك الكتابية في **طلباتي**."]
  ],
});
H("hr/warnings/:id", "*", {
  title: ["Written warning","الإنذار الكتابي"],
  what: ["The warning letter, as it was issued.","خطاب الإنذار كما صدر."],
  steps: [
    ["If the letter is addressed to you, read it and press **I have read this letter**. This records that you received it, not that you agree with it.","إذا كان الخطاب موجهًا إليك فاقرأه واضغط **قرأت هذا الخطاب**. هذا يسجّل أنك استلمته، لا أنك موافق عليه."],
    ["**Print / PDF** prints the letter or saves it as a PDF.","**طباعة / PDF** يطبع الخطاب أو يحفظه بصيغة PDF."],
    ["HR can press **Withdraw** and write the reason. The letter stays on file marked as withdrawn and no longer counts toward the next warning.","يمكن للموارد البشرية الضغط على **سحب** وكتابة السبب. يبقى الخطاب في الملف بعلامة «مسحوب» ولا يُحسب في الإنذار التالي."]
  ],
  tips: [],
});
H("me/clock", "*", {
  title: ["Clock In & Out","الحضور والانصراف"],
  what: ["Record when you start and finish. Your location and a selfie are taken when you press the button, not at any other time.","سجّل بداية عملك ونهايته. يُؤخذ موقعك وصورتك عند ضغط الزر فقط، وليس في أي وقت آخر."],
  steps: [
    ["Be at your workplace, press **Clock in** and take the selfie. Allow location and camera when the phone asks.","كن في مكان عملك، واضغط **تسجيل الحضور** والتقط الصورة. اسمح بالموقع والكاميرا عندما يسألك الهاتف."],
    ["Press **Clock out** when you leave.","اضغط **تسجيل الانصراف** عند المغادرة."],
    ["No internet? The punch is kept on the phone and sent by itself later.","لا يوجد إنترنت؟ تُحفظ البصمة على الهاتف وتُرسل تلقائيًا لاحقًا."]
  ],
  tips: [
    ["Below the button you see your shifts for the next two weeks.","تحت الزر ترى فتراتك للأسبوعين القادمين."],
    ["Forgot to press? Ask for a fix in **My Attendance**.","نسيت الضغط؟ اطلب تصحيحًا من **حضوري**."]
  ],
});
H("me/attendance", "*", {
  title: ["My Attendance","حضوري"],
  what: ["Each day of the month: on time, late, absent or a missing punch.","كل يوم في الشهر: في الوقت أو متأخر أو غائب أو بصمة ناقصة."],
  steps: [
    ["Choose the month and press **Show**.","اختر الشهر واضغط **عرض**."],
    ["Press **Ask for a fix** when a day is wrong. Give the right time and the reason.","اضغط **طلب تصحيح** عندما يكون يوم ما خاطئًا. اكتب الوقت الصحيح والسبب."]
  ],
  tips: [
    ["The first punches always stay on record.","البصمات الأصلية تبقى دائمًا في السجل."]
  ],
});
H("me/leave", "*", {
  title: ["My Leave","إجازاتي"],
  what: ["What leave you have, and your requests.","رصيد إجازاتك وطلباتك."],
  steps: [
    ["Press **Ask for leave**, choose the type, the first day and the last day.","اضغط **طلب إجازة**، واختر النوع وأول يوم وآخر يوم."],
    ["For sick leave, add the medical report.","للإجازة المرضية أرفق التقرير الطبي."],
    ["Your manager decides first, then HR. The bell tells you the answer.","يقرر مديرك أولًا ثم الموارد البشرية، ويخبرك الجرس بالقرار."]
  ],
  tips: [
    ["Approved leave shows in the schedule: you get no shifts on those days.","تظهر الإجازة المعتمدة في الجدول: لا تُعطى فترات في تلك الأيام."]
  ],
});
H("me/swaps", "*", {
  title: ["Shift Swaps","تبديل الورديات"],
  what: ["Swap a coming shift with a colleague who has the same job on your schedule. Managers approve swaps here too.","بدّل وردية قادمة مع زميل له الوظيفة نفسها في جدولك. ويوافق المديرون على التبديلات من هنا أيضًا."],
  steps: [
    ["Press **Ask for a swap**, choose your day, then the colleague. The list shows what each colleague has on that day.","اضغط **طلب تبديل**، واختر يومك ثم الزميل. تعرض القائمة ما لدى كل زميل في ذلك اليوم."],
    ["If you want, choose **a day you give in return**: you both exchange that day too.","إن شئت اختر **يومًا تعطيه في المقابل**: تتبادلان ذلك اليوم أيضًا."],
    ["Your colleague presses **Agree** or **Refuse** on this page. The bell tells you the answer.","يضغط زميلك **موافق** أو **رفض** في هذه الصفحة، ويخبرك الجرس بالرد."],
    ["Then a manager approves: the direct manager of one of you, HR or the administrator. Only then the schedule changes, and both of you are told.","ثم يوافق المدير: المدير المباشر لأحدكما أو الموارد البشرية أو مدير النظام. عندها فقط يتغير الجدول ويُبلَّغ كلاكما."],
    ["**Cancel request** takes it back, as long as it is not decided.","**إلغاء الطلب** يسحبه ما دام لم يُبتّ فيه."]
  ],
  tips: [
    ["A swap is for tomorrow up to 30 days ahead. You can swap a shift for a shift, or a shift for a day off.","التبديل يكون من الغد حتى 30 يومًا قادمة. يمكنك تبديل وردية بوردية، أو وردية بيوم إجازة."],
    ["A swap that would put someone to work during approved leave is refused. If the schedule changes before the approval, send a new request.","يُرفض التبديل الذي يجعل شخصًا يعمل أثناء إجازة معتمدة. وإذا تغيّر الجدول قبل الموافقة فأرسل طلبًا جديدًا."],
    ["Every approved swap is written in the schedule's change log.","كل تبديل معتمد يُكتب في سجل تغييرات الجدول."]
  ],
});
H("hr/swaps", "*", {
  title: ["Shift Swaps","تبديل الورديات"],
  what: ["The shift swaps waiting for your approval. Two colleagues agreed to exchange a coming day; the schedule changes only when you approve.","تبديلات الورديات التي تنتظر موافقتك. اتفق زميلان على تبادل يوم قادم، ولا يتغير الجدول إلا بموافقتك."],
  steps: [
    ["Each line shows the day, the two people, what each has now and what each gets.","يعرض كل سطر اليوم والشخصين، وما لدى كل منهما الآن وما سيحصل عليه."],
    ["Press **Approve**: the schedule changes at once and both people are told.","اضغط **موافقة**: يتغير الجدول فورًا ويُبلَّغ الطرفان."],
    ["Press **Refuse** and write the reason: the schedule stays as it is.","اضغط **رفض** واكتب السبب: يبقى الجدول كما هو."]
  ],
  tips: [
    ["If the schedule changed since the request, the approval is refused: refuse the request and ask them to send a new one.","إذا تغيّر الجدول منذ الطلب تُرفض الموافقة: ارفض الطلب واطلب منهما إرسال طلب جديد."],
    ["Every approved swap is written in the schedule's change log.","كل تبديل معتمد يُكتب في سجل تغييرات الجدول."]
  ],
});
H("me/payslips", "*", {
  title: ["My Payslips","قسائم راتبي"],
  what: ["A payslip for each month, after the CFO approves the payroll.","قسيمة راتب لكل شهر بعد اعتماد المدير المالي للمسير."],
  steps: [
    ["Open a month to see your pay, each deduction with its reason, and what was paid.","افتح الشهر لترى راتبك وكل خصم مع سببه والمبلغ المصروف."],
    ["Something wrong? Ask HR. A correction is made in the next month.","هل يوجد خطأ؟ راجع الموارد البشرية. يكون التصحيح في الشهر التالي."]
  ],
  tips: [
    ["Only you, HR, accounts and the CFO can see it.","لا يراها إلا أنت والموارد البشرية والحسابات والمدير المالي."]
  ],
});
H("me/requests", "*", {
  title: ["My Requests","طلباتي"],
  what: ["Advances, letters and your documents.","السلف والخطابات ومستنداتك."],
  steps: [
    ["**Ask for an advance**: write the amount and over how many months it is repaid from your salary.","**طلب سلفة**: اكتب المبلغ وعدد الأشهر التي يُسدد خلالها من راتبك."],
    ["**Ask for a letter**: a salary certificate, an employment letter or an experience letter. HR issues it.","**طلب خطاب**: شهادة راتب أو خطاب تعريف بالعمل أو شهادة خبرة. تصدره الموارد البشرية."],
    ["**Upload a renewed document** when you get a new Iqama, passport or health card.","**رفع مستند مجدَّد** عندما تستلم إقامة أو جوازًا أو شهادة صحية جديدة."]
  ],
  tips: [],
});
H("sign", "*", {
  title: ["Signatures","التوقيعات"],
  what: ["Upload a document (a PDF or a picture), put your signature on it, and ask other people to sign it. Every signature is kept with who signed, when, and where on the page.","ارفع مستندًا (PDF أو صورة) وضع توقيعك عليه، واطلب من آخرين توقيعه. يُحفظ كل توقيع مع اسم الموقّع ووقته وموضعه في الصفحة."],
  steps: [
    ["Press **Upload a document**, choose the file and give it a title. You can name the people who should sign it now or later.","اضغط **رفع مستند** واختر الملف واكتب عنوانًا. يمكنك تسمية من يوقّعونه الآن أو لاحقًا."],
    ["Draw your signature once under **My signature**. After that one press places it on any document.","ارسم توقيعك مرة واحدة في **توقيعي**. بعدها تضعه على أي مستند بضغطة واحدة."],
    ["**Waiting for my signature** lists the documents others sent you. Open one to sign it.","**بانتظار توقيعي** تعرض المستندات التي أرسلها لك الآخرون. افتح أحدها لتوقيعه."]
  ],
  tips: [
    ["Only the person who uploaded a document and the people asked to sign it can open it; nobody else, the administrator included. The administrator can still cancel a document by its link, with a reason, when asked.","لا يفتح المستند إلا من رفعه ومن طُلب منهم توقيعه؛ ولا أحد غيرهم، ولا مدير النظام. ويستطيع مدير النظام إلغاء مستند من رابطه مع ذكر السبب عند الطلب."],
    ["A file is at most 3 MB. A photo of a paper works as well as a PDF.","حجم الملف 3 ميغابايت كحد أقصى. صورة الورقة تعمل مثل ملف PDF."],
    ["The administrator keeps the **Company stamps**: a PNG picture with a see-through background, and the list of people who may place it. Each placing is recorded like a signature.","يحتفظ المدير بـ**أختام الشركة**: صورة PNG بخلفية شفافة وقائمة من يحق لهم وضعها. ويُسجَّل كل وضع للختم كما يُسجَّل التوقيع."]
  ],
});
H("sign/:id", "*", {
  title: ["Signing a document","توقيع مستند"],
  what: ["The pages of the document with the signatures already on them. You place yours, move it where it belongs and save.","صفحات المستند مع التوقيعات الموجودة عليها. تضع توقيعك وتحرّكه إلى مكانه ثم تحفظ."],
  steps: [
    ["Press **Add my signature**. It appears in the middle of the page: drag it where it belongs, and pull the red corner to make it bigger or smaller.","اضغط **إضافة توقيعي**. يظهر في وسط الصفحة: اسحبه إلى مكانه، واسحب الزاوية الحمراء لتكبيره أو تصغيره."],
    ["**Add the company stamp** places the company stamp, if the administrator allowed you to use it. It is moved and sized the same way.","**إضافة ختم الشركة** يضع ختم الشركة إن سمح لك المدير باستخدامه، ويُحرَّك ويُكبَّر بالطريقة نفسها."],
    ["**Add the date** and **Add my name** put a stamp beside it. Each can be moved the same way.","**إضافة التاريخ** و**إضافة اسمي** يضعان ختمًا بجانبه، ويمكن تحريك كل منهما بالطريقة نفسها."],
    ["Press **Save**. From then on the signature is part of the record and cannot be moved or removed.","اضغط **حفظ**. بعدها يصبح التوقيع جزءًا من السجل ولا يمكن تحريكه أو إزالته."],
    ["The person who uploaded the document presses **Mark as finished** when everyone has signed. **Download the signed PDF** gives the copy with every signature on it.","من رفع المستند يضغط **إنهاء المستند** عندما يوقّع الجميع. **تنزيل PDF الموقّع** يعطي النسخة بكل التوقيعات."]
  ],
  tips: [
    ["The original file is never changed. The signed copy is drawn from the file and the signatures each time, and the fingerprint beside each signature proves it was not touched.","الملف الأصلي لا يتغيّر أبدًا. تُرسم النسخة الموقّعة من الملف والتوقيعات في كل مرة، والبصمة الرقمية بجانب كل توقيع تثبت أنه لم يُمس."],
    ["If you should not sign, press **Decline to sign** and say why; the person who asked is told.","إذا كان لا ينبغي لك التوقيع اضغط **رفض التوقيع** واذكر السبب، فيُبلَّغ من طلب منك."]
  ],
});
H("panel", "*", {
  title: ["Home: your applications","الرئيسية: تطبيقاتك"],
  what: ["Your starting screen: a search box, your favourite and recent screens, and one card for each application you can open.","شاشة البداية: مربع بحث، وشاشاتك المفضلة والأخيرة، وبطاقة لكل تطبيق يمكنك فتحه."],
  steps: [
    ["At the top you see your name and today’s date (Gregorian and Hijri).","في الأعلى ترى اسمك وتاريخ اليوم (ميلادي وهجري).",".lx-hero"],
    ["Type in **Search applications and screens** to find an application or any screen of yours by name. Press Enter to open the first result. On a keyboard, **/** puts you in the box.","اكتب في **ابحث في التطبيقات والشاشات** لتجد تطبيقًا أو أي شاشة من شاشاتك بالاسم. اضغط Enter لفتح أول نتيجة. وعلى لوحة المفاتيح، **/** ينقلك إلى المربع.","#lx-q"],
    ["Administrator and CFO: **Fix First** lists what needs action, the most urgent first. **Act now** is already late or broken, **Waiting for you** waits for a decision or happened yesterday, and **Coming up** falls due soon. Tap a line to open the screen where the work is done; the line goes away when it is done there, and yesterday’s missed checklists stay until the next day. A till closing that nobody reviewed is listed for 14 days. **Show all** opens the lines after the first five.","لمدير النظام والمدير المالي: **ابدأ بهذا** تعرض ما يحتاج إجراءً، والأكثر إلحاحًا أولًا. **عاجل الآن** أمر متأخر أو متعطل، و**بانتظارك** أمر ينتظر قرارًا أو حدث أمس، و**القادم** أمر يستحق قريبًا. اضغط أي سطر لفتح الشاشة التي يُنجز فيها العمل، ويختفي السطر عند إنجازه هناك، وتبقى قوائم التحقق الفائتة أمس حتى اليوم التالي. ويبقى إغلاق جهاز البيع الذي لم يراجعه أحد 14 يومًا. و**عرض الكل** يفتح ما بعد الأسطر الخمسة الأولى.","#lx-ff"],
    ["Under **Applications**, each card is one part of the system (for example **Inventory** or **Payments**). Tap a card to open it. You only see the applications your account is allowed to use.","تحت **التطبيقات**، كل بطاقة هي جزء من النظام (مثل **المخزون** أو **المدفوعات**). اضغط البطاقة لفتحها. وترى فقط التطبيقات المسموح بها لحسابك.",".lx-grid"],
    ["Inside an application, the row under the top bar lists its screens as tabs. Screens that do not fit are under **More**. A long application (Finance, Payments) has pages: the buttons at the start of the row change page.","داخل التطبيق، يعرض الصف تحت الشريط العلوي شاشاته كتبويبات. والشاشات التي لا يتسع لها الصف تجدها تحت **أكثر**. والتطبيق الطويل (المالية، المدفوعات) له صفحات: الأزرار في أول الصف تنتقل بين الصفحات.","#nav"],
    ["The name of the open application in the top bar is a menu: use it to change to another application, or choose **All applications** to come back here. The logo also brings you back here.","اسم التطبيق المفتوح في الشريط العلوي قائمة: استخدمها للانتقال إلى تطبيق آخر، أو اختر **كل التطبيقات** للعودة إلى هنا. والشعار يعيدك إلى هنا أيضًا.","#app-btn"],
    ["**Search** in the top bar (or Ctrl K on a keyboard) finds any screen from anywhere. Before you type, it lists your favourites and the screens you opened recently.","**بحث** في الشريط العلوي (أو Ctrl K في لوحة المفاتيح) يجد أي شاشة من أي مكان. وقبل أن تكتب، يعرض مفضلتك والشاشات التي فتحتها مؤخرًا.","#quick1"],
    ["To keep a screen under **Favourites** here, open it and tap the **star** next to its name in the top bar. Tap the star again to remove it.","لتبقى شاشة تحت **المفضلة** هنا، افتحها واضغط **النجمة** بجانب اسمها في الشريط العلوي. اضغط النجمة مرة أخرى لإزالتها."],
    ["The round button with your initials opens your account: password, notifications, the manual, language and **Sign out**.","الزر الدائري الذي يحمل الأحرف الأولى من اسمك يفتح حسابك: كلمة المرور، والإشعارات، والدليل، واللغة، و**تسجيل الخروج**.","#me-btn"]
  ],
  tips: [
    ["The numbers of your day (what is waiting, today’s totals) are on **Overview**, in **My Day**. Here you find the way in to each application.","أرقام يومك (ما ينتظر، ومجاميع اليوم) موجودة في **نظرة عامة** ضمن **يومي**. ومن هنا تدخل إلى كل تطبيق."],
    ["On a phone, the logo at the top brings you back here, and the name of the application next to it is the menu of applications.","على الجوال، الشعار في الأعلى يعيدك إلى هنا، واسم التطبيق بجانبه هو قائمة التطبيقات."],
    ["Screens slide in a little: forward when you open something, back when you return. If your device is set to reduce motion, the changes between screens stay still.","تنزلق الشاشات قليلًا: للأمام عندما تفتح شيئًا، وللخلف عندما تعود. إذا كان جهازك مضبوطًا على تقليل الحركة، يبقى الانتقال بين الشاشات بلا حركة."],
    ["In every table: tap a column heading to sort by it (again for the other way, a third time for the first order); on a keyboard, hold Shift and click a second heading to sort by both. Long tables have a **Find in this table** box and are shown in pages.","في كل جدول: اضغط عنوان أي عمود للترتيب حسبه (مرة ثانية للعكس، ومرة ثالثة للترتيب الأصلي)، ومع لوحة المفاتيح اضغط Shift وعنوانًا ثانيًا للترتيب حسب الاثنين. والجداول الطويلة فيها مربع **ابحث في هذا الجدول** وتُعرض على صفحات."],
    ["Over a table: **Columns** hides or shows columns, **Select** ticks rows to copy or export only those, and **Export** saves the table as an Excel file. On a phone a wide table is shown as cards, with **Sort by** in place of the headings.","فوق الجدول: **الأعمدة** لإخفاء الأعمدة أو إظهارها، و**تحديد** لاختيار صفوف ونسخها أو تصديرها وحدها، و**تصدير** لحفظ الجدول كملف إكسل. وعلى الجوال يُعرض الجدول العريض كبطاقات، مع **ترتيب حسب** بدل العناوين."],
    ["**Add up** over a table: tap numbers (or a column heading for the whole column) and a bar at the bottom shows how many, the total and the average. On a computer, Ctrl+click a number does the same.","زر **اجمع** فوق الجدول: اضغط على الأرقام (أو عنوان العمود لجمعه كله) فيظهر شريط في الأسفل بعددها ومجموعها ومتوسطها. وعلى الكمبيوتر، Ctrl مع النقر على رقم يفعل الشيء نفسه."],
    ["On a computer with a wide screen, a row you open in a list — an order, a request, an invoice, a message… — opens **beside the list**, which stays as it was. **‹ ›** go to the row above or below, **⤢** opens it on its own, and **×** (or Esc) closes it. On a phone it opens on its own, as before.","على شاشة كمبيوتر عريضة، الصف الذي تفتحه من قائمة — طلب أو طلب دفع أو فاتورة أو رسالة… — يُفتح **بجانب القائمة** التي تبقى كما هي. **‹ ›** للانتقال إلى الصف السابق أو التالي، و**⤢** لفتحه وحده، و**×** (أو Esc) لإغلاقه. على الجوال يُفتح وحده كما كان."],
    ["The keyboard shortcuts are in your account menu (the round button) under **Keyboard shortcuts**.","اختصارات لوحة المفاتيح موجودة في قائمة حسابك (الزر الدائري) تحت **اختصارات لوحة المفاتيح**."]
  ],
});
H("help", "*", {
  title: ["User manual","دليل الاستخدام"],
  what: ["The full guide for your role: every screen you can open, with its steps. It is the same text you see when you press **Help** on a screen.","الدليل الكامل لدورك: كل شاشة يمكنك فتحها مع خطواتها. هو نفس النص الذي تراه عند الضغط على **المساعدة** في أي شاشة."],
  steps: [
    ["Read the first box at the top: it shows the usual order of your work.","اقرأ المربع الأول في الأعلى: يوضّح الترتيب المعتاد لعملك.",".help-intro"],
    ["Type a word in the search box — for example \"receive\" or \"password\" — to find the screens that talk about it.","اكتب كلمة في مربع البحث — مثل «استلام» أو «كلمة المرور» — لتظهر الشاشات التي تتحدث عنها.","#hm-q"],
    ["Tap a screen's name to open its steps, and **Open this screen** to go there.","اضغط على اسم الشاشة لعرض خطواتها، ثم **فتح هذه الشاشة** للانتقال إليها.","#hm-list"],
    ["Tap **Print** to print the whole manual for training or for the wall.","اضغط **طباعة** لطباعة الدليل كاملًا للتدريب أو للتعليق على الحائط.","#hm-print"]
  ],
  tips: [
    ["On any screen, the **?** button at the top (or the ? key on a keyboard) opens the guide for that screen.","في أي شاشة، زر **؟** في الأعلى (أو مفتاح ? في لوحة المفاتيح) يفتح دليل تلك الشاشة."],
    ["Still stuck? **Ask someone about this screen** in the guide sends a request with a link to the screen.","ما زلت بحاجة لمساعدة؟ زر **اسأل أحد الزملاء عن هذه الشاشة** يرسل طلبًا مع رابط الشاشة."]
  ],
});
