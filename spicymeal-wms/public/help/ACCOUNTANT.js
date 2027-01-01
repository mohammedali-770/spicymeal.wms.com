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
H("orders/:id", "ACCOUNTANT CFO", {
  title: ["Order details","تفاصيل الطلب"],
  what: ["A read-only view of one branch order: its steps, its quantities and any receiving differences.","عرض للقراءة فقط لطلب فرع واحد: مراحله وكمياته وأي فروقات في الاستلام."],
  steps: [
    ["The top card shows when it was **Requested**, **Accepted**, **Loaded**, **Delivered (driver)** and **Received**, and which driver took it.","تعرض البطاقة العلوية متى كان **المطلوب** و**مقبول** و**تم التحميل** و**تم التوصيل (السائق)** و**مُستلم**، وأي سائق نقله.",".summary"],
    ["The **Items** table compares **Requested**, **Accepted**, **Received** and **Difference** for each item.","جدول **الأصناف** يقارن **المطلوب** و**مقبول** و**مُستلم** و**الفرق** لكل صنف.","#lines"],
    ["A note at the top counts the receiving differences and shows the branch’s note; photos from the branch appear below.","ملاحظة في الأعلى تعدّ فروقات الاستلام وتعرض ملاحظة الفرع؛ وتظهر صور الفرع في الأسفل."],
    ["Press **Back** to return to the screen you came from.","اضغط **رجوع** للعودة إلى الشاشة التي جئت منها."]
  ],
  tips: [
    ["Nothing can be changed here; the warehouse or factory manager changes accepted quantities before dispatch.","لا يمكن تغيير شيء هنا؛ مدير المستودع أو المصنع هو من يعدّل الكميات المقبولة قبل الإرسال."],
    ["A receiving difference does not change accepted quantities or stock.","فرق الاستلام لا يغيّر الكميات المقبولة ولا المخزون."]
  ],
});
H("po", "ACCOUNTANT CFO", {
  title: ["Purchase Orders","أوامر الشراء"],
  what: ["A read-only list of the warehouse and factory orders to suppliers.","قائمة للاطلاع فقط على طلبات المستودع والمصنع من الموردين."],
  steps: [
    ["Switch between the tabs **Open**, **Delivered** and **Rejected / cancelled**.","تنقّل بين التبويبات **مفتوح** و**تم التوصيل** و**مرفوض / ملغى**.",".seg"],
    ["Each number shows whether the order is for the warehouse or the factory.","يظهر بجانب كل رقم إن كان الطلب للمستودع أو للمصنع."],
    ["Tap an order to see its lines, deliveries and supplier receipts.","اضغط على الطلب لرؤية بنوده وتوريداته واستلاماته."]
  ],
  tips: [
    ["The managers create the orders and the CFO approves the large ones (the administrator can too). Drafts are not shown.","المدراء ينشئون الطلبات والمدير المالي يوافق على الكبيرة منها (ويستطيع مدير النظام ذلك أيضًا). المسودات لا تظهر."]
  ],
});
H("po/:id", "ACCOUNTANT CFO", {
  title: ["Purchase order","أمر شراء"],
  what: ["One purchase order and its deliveries. When an order above the limit waits for approval, the CFO approves or rejects it here.","أمر شراء واحد وتوريداته. عندما ينتظر أمر يتجاوز الحد الموافقة، يوافق عليه المدير المالي أو يرفضه من هنا."],
  steps: [
    ["Check the lines: ordered, unit price, amount, delivered and still to come.","راجع البنود: المطلوب، وسعر الوحدة، والمبلغ، والمسلَّم، والمتبقي."],
    ["In **Supplier deliveries**, tap a receipt to open its supplier invoice.","في **التوريدات** اضغط على الاستلام لفتح فاتورة المورد الخاصة به."],
    ["Tap **Print / PDF** to print the order.","اضغط **طباعة / PDF** لطباعة الطلب.","[data-a=\"print\"]"],
    ["CFO: on an order marked **Waiting for approval**, check the supplier, the items and the total, then tap **Approve** and confirm, or **Reject** with a reason.","المدير المالي: على أمر عليه **بانتظار الموافقة**، راجع المورد والأصناف والإجمالي، ثم اضغط **موافقة** وأكّد، أو **رفض** مع ذكر السبب."]
  ],
  tips: [
    ["The supplier invoice shows where the order, the delivery and the invoice differ.","تُظهر فاتورة المورد مواضع الاختلاف بين الطلب والتوريد والفاتورة."]
  ],
});
H("losses", "ACCOUNTANT CFO ADMIN", {
  title: ["Losses","الفاقد"],
  what: ["Stock written off by the warehouse and the factory, valued at cost, with returns shown for comparison. Read-only.","المخزون المُتلف في المستودع والمصنع بسعر التكلفة، مع المرتجعات للمقارنة. للاطلاع فقط."],
  steps: [
    ["Choose **From** and **To**, then tap **Show**. This month is shown at first.","اختر **من** و**إلى** ثم اضغط **عرض**. يظهر الشهر الحالي في البداية.","#lf"],
    ["The tiles show the value and units written off, and the value returned to suppliers and from branches.","تعرض المربعات قيمة ووحدات المُتلف، وقيمة المرتجعات للموردين ومن الفروع."],
    ["**By reason** and **By item** show where the losses come from.","**حسب السبب** و**حسب الصنف** يوضحان مصدر الفاقد."],
    ["**Short deliveries by reason** shows what arrived short at the branches, its cost, and who pays: the warehouse or factory for loading and driver mistakes, the branch for the rest.","**النواقص في التوصيل حسب السبب** يعرض ما وصل ناقصًا إلى الفروع وتكلفته ومن يتحملها: المستودع أو المصنع لأخطاء التحميل والسائق، والفرع للباقي."],
    ["**Every entry** shows each line, whether it was the warehouse or the factory, and who recorded it.","**كل القيود** تعرض كل بند، وهل هو من المستودع أو المصنع، ومن سجّله."],
    ["Tap **Excel** to download the list, or **Print / PDF**.","اضغط **إكسل** لتنزيل القائمة، أو **طباعة / PDF**.","[data-xlsx]"]
  ],
  tips: [
    ["Lines without a cost price count as zero; the accountant can set them under **Item Costs**.","البنود التي ليس لها سعر تكلفة تُحسب صفرًا؛ ويمكن للمحاسب تحديدها في **تكاليف الأصناف**."],
    ["Only the warehouse and factory managers record write-offs and returns.","مدير المستودع ومدير المصنع فقط يسجّلان الشطب والمرتجعات."]
  ],
});
H("branch-stock", "FACTORY WAREHOUSE_MANAGER ACCOUNTANT CFO ADMIN", {
  title: ["Branch Stock","مخزون الفروع"],
  what: ["What branches waste, use and pass to each other, from what they record. The administrator and the CFO approve every move of stock between branches here.","ما تهدره الفروع وتستهلكه وتتبادله، بحسب ما تسجّله. ومن هنا يوافق مدير النظام والمدير المالي على كل نقل مخزون بين الفروع."],
  steps: [
    ["On **Branch waste**, choose **From** and **To** and tap **Show**; the total value appears beside it.","في **هدر الفروع** اختر **من** و**إلى** واضغط **عرض**؛ يظهر إجمالي القيمة بجانبها.","#wf"],
    ["Read the waste **By branch**, **By reason** and **By item**; **Every entry** shows each line with its photos.","اقرأ الهدر **حسب الفرع** و**حسب السبب** و**حسب الصنف**؛ و**كل القيود** تعرض كل بند مع صوره."],
    ["On **Branch usage**, choose the branch and tap **Show** to see what it used between its last two stock counts.","في **استهلاك الفروع** اختر الفرع واضغط **عرض** لترى ما استهلكه بين آخر جردين.","#uf"],
    ["Compare **Used** with **Expected from sales** (portions sold × the menu recipes). **Difference** in red means more was used than the sales explain; the note under the table says how many portions sold have no recipe yet.","قارن **المستخدم** مع **المتوقع من المبيعات** (الحصص المباعة × وصفات القائمة). **الفرق** بالأحمر يعني استهلاكًا أكثر مما تفسره المبيعات، والملاحظة أسفل الجدول تذكر عدد الحصص المباعة التي ليس لها وصفة بعد."],
    ["For an earlier period, choose a count in **Up to the count of**.","لفترة سابقة اختر جردًا من **حتى جرد يوم**."],
    ["On **Transfers**, requests **Waiting for approval** come first: **Approve** (choose the sending branch when the branch only asked for stock, and lower a quantity if needed) or **Refuse** with a reason.","في **التحويلات** تأتي الطلبات **بانتظار الموافقة** أولًا: **موافقة** (اختر الفرع المرسل عندما يطلب الفرع مخزونًا فقط، وخفّض الكمية عند الحاجة) أو **رفض** مع السبب."],
    ["Beside each branch you see the most it can have of the item, from its last count and what came in and went out since.","بجانب كل فرع ترى أقصى ما يمكن أن يكون لديه من الصنف، بحسب آخر جرد وما دخل وخرج منذ ذلك."],
    ["Below, every transfer shows what was sent, what arrived, what came back and what was lost. A loss is booked to the sending branch.","في الأسفل يعرض كل تحويل ما أُرسل وما وصل وما رجع وما فُقد. ويُقيَّد المفقود على الفرع المرسل."]
  ],
  tips: [
    ["**Returns** lists what branches sent back and what arrived. **Monthly counts** shows, for a month, which branches counted their stock and which did not; the warehouse manager and the administrator are told on the 1st.","**المرتجعات** تعرض ما أعادته الفروع وما وصل. **الجرد الشهري** يبيّن لشهر معيّن أي الفروع جردت مخزونها وأيها لم تجرد؛ ويُبلَّغ مدير المستودع والمسؤول في اليوم الأول."],
    ["Usage needs two saved counts and covers only items counted both times. A negative figure usually means a wrong count or receipt.","الاستهلاك يحتاج جردين محفوظين ويشمل فقط الأصناف المجرودة في المرتين. والرقم السالب يعني غالبًا خطأ في الجرد أو الاستلام."],
    ["Values are at cost.","القيم بسعر التكلفة."]
  ],
});
H("recipes", "ACCOUNTANT CFO ADMIN", {
  title: ["Recipes","الوصفات"],
  what: ["What one unit of each factory product should take, and what one portion of each menu item takes from stock. Only the factory manager changes the factory recipes; the administrator and the CFO type the menu recipes.","ما تحتاجه الوحدة الواحدة من كل منتج في المصنع، وما تحتاجه الحصة الواحدة من كل صنف في القائمة من المخزون. مدير المصنع وحده يغيّر وصفات المصنع؛ ومدير النظام والمدير المالي يكتبان وصفات القائمة."],
  steps: [
    ["Each product shows what one unit takes, or **No recipe yet**.","يظهر لكل منتج ما تحتاجه الوحدة الواحدة، أو **لا توجد وصفة بعد**."],
    ["A warning at the top counts the products without a recipe.","يظهر تنبيه في الأعلى بعدد المنتجات التي ليس لها وصفة."],
    ["Compare batches with these recipes in **Yield Check**.","قارن الدفعات بهذه الوصفات في **فحص الإنتاجية**."],
    ["**Menu items** lists every menu item and size from the till with its price and what one portion takes. Search by menu item or ingredient, or tick **Only menu items without a recipe**.","**أصناف القائمة** تعرض كل صنف وحجم من قائمة نقطة البيع مع سعره وما تحتاجه الحصة الواحدة. ابحث باسم الصنف أو المكوّن، أو فعّل **أصناف القائمة بدون وصفة فقط**.",".seg"],
    ["The administrator and the CFO tap **Set recipe** or **Edit** on a menu item. **Version** shows every earlier recipe and who saved it.","يضغط مدير النظام والمدير المالي **تحديد الوصفة** أو **تعديل** عند صنف القائمة. و**الإصدار** يعرض كل وصفة سابقة ومن حفظها."]
  ],
  tips: [
    ["Batches of products without a recipe cannot be checked.","لا يمكن فحص دفعات المنتجات التي ليس لها وصفة."],
    ["Menu recipe quantities are in the ingredient’s own stock unit: 0.15 of an item stocked by the kilogram means 150 grams.","كميات وصفات القائمة بوحدة تخزين المكوّن نفسه: 0.15 من صنف يُخزَّن بالكيلوجرام تعني 150 جرامًا."]
  ],
});
H("yield-check", "FACTORY ACCOUNTANT CFO ADMIN", {
  title: ["Yield Check","فحص الإنتاجية"],
  what: ["Each production batch compared with its recipes, to spot batches that used too much raw material.","مقارنة كل دفعة إنتاج بوصفاتها، لاكتشاف الدفعات التي استهلكت مواد خام أكثر من اللازم."],
  steps: [
    ["Choose **From** and **To** and tap **Show**. The last 30 days are shown at first.","اختر **من** و**إلى** واضغط **عرض**. تظهر آخر 30 يومًا في البداية.","#yf"],
    ["The badge beside it says how many batches used more than 5% over the recipe.","تبيّن الشارة بجانبها عدد الدفعات التي استهلكت أكثر من الوصفة بنسبة تزيد على 5%."],
    ["**Raw material: used against recipe** totals each raw item: used, expected, difference and %.","**المواد الخام: المستخدم مقابل الوصفة** يجمع لكل مادة: المستخدم، والمتوقع، والفرق، والنسبة."],
    ["**Batches** lists each batch with what it produced, what it used against the recipe, **Yield by weight** and the **Check** result.","**الدفعات** تعرض كل دفعة مع ما أنتجته، وما استهلكته مقابل الوصفة، و**المردود بالوزن**، ونتيجة **التدقيق**."],
    ["Tap **Print / PDF** to print.","اضغط **طباعة / PDF** للطباعة.","[data-print]"]
  ],
  tips: [
    ["Yield by weight = kg produced ÷ kg of raw material, when both were entered.","المردود بالوزن = الكيلوغرامات المنتجة ÷ كيلوغرامات المواد الخام، عند إدخال الوزنين."],
    ["Batches of products without a recipe show **No recipe** and cannot be checked.","دفعات المنتجات التي بلا وصفة يظهر عليها **بدون وصفة** ولا يمكن فحصها."]
  ],
});
H("report", "ACCOUNTANT CFO", {
  title: ["Accepted Quantities","الكميات المقبولة"],
  what: ["The quantities accepted and issued to one branch over a period, with their value at cost.","الكميات المقبولة والمصروفة لفرع واحد خلال فترة، مع قيمتها بسعر التكلفة."],
  steps: [
    ["Choose the **Branch**, the **Source** (**Warehouse + Factory**, or one of them only), the **From** and **To** dates, then tap **Search**.","اختر **الفرع** و**المصدر** (**المستودع + المصنع** أو أحدهما فقط) والتاريخين **من** و**إلى**، ثم اضغط **بحث**.","#rf"],
    ["The summary shows orders, items, total accepted and the value at cost.","يعرض الملخص الطلبات والأصناف وإجمالي المقبول والقيمة بسعر التكلفة."],
    ["**Accepted by item** shows each item’s quantity, **Avg unit cost** and value, with a subtotal per source.","**المقبول حسب الصنف** يعرض كمية كل صنف و**متوسط تكلفة الوحدة** والقيمة، مع مجموع فرعي لكل مصدر."],
    ["**Orders in this period** lists the orders; tap one to open it.","**الطلبات في هذه الفترة** تعرض الطلبات؛ اضغط على أحدها لفتحه."],
    ["Tap **Monthly statement** for the branch’s statement, **Excel** to download, or **Print / PDF**.","اضغط **الكشف الشهري** لكشف الفرع، أو **إكسل** للتنزيل، أو **طباعة / PDF**.","[data-xlsx]"]
  ],
  tips: [
    ["Items with no cost price for some dates count as zero and are marked; the accountant sets costs under **Item Costs**.","الأصناف التي ليس لها سعر تكلفة في بعض التواريخ تُحسب صفرًا وتُعلَّم؛ ويحدد المحاسب التكاليف في **تكاليف الأصناف**."],
    ["The monthly statement is for the month of the **From** date.","الكشف الشهري يخص شهر تاريخ **من**."]
  ],
});
H("_intro", "ACCOUNTANT", {
  title: ["Accountant — how your day works","المحاسب — كيف يسير يومك"],
  what: ["You check invoices, prepare payments for the CFO and keep the bank matched.","تدقق الفواتير، وتجهّز الدفعات للمدير المالي، وتُبقي البنك مطابقًا."],
  steps: [
    ["Start on **Overview** (in **My Day**) to see what is waiting for you.","ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما ينتظرك."],
    ["In **Supplier Invoices**, check each invoice and mark it as checked.","في **فواتير الموردين**، دقّق كل فاتورة وحدّدها كمُدققة."],
    ["In **Payment Requests**, send the checked invoices of one supplier to the CFO.","في **طلبات الدفع**، أرسل الفواتير المُدققة لمورد واحد إلى المدير المالي."],
    ["Check **Payables Calendar** and **Due Payments**, and record recurring payments as you pay them.","راجع **تقويم المستحقات** و**المدفوعات المستحقة**، وسجّل المدفوعات المتكررة عند دفعها."],
    ["Import the bank file in **Bank Statement** every few days and match each line: payment requests the CFO marked paid are tied to their line, and money from customers pays their invoices.","استورد ملف البنك في **كشف الحساب البنكي** كل بضعة أيام وطابق كل حركة: تُربط طلبات الدفع التي سجّلها المدير المالي مدفوعة بحركتها، ويسدد المبلغ الوارد من العملاء فواتيرهم."],
    ["Open **Supplier Accounts** to see what each supplier is owed, their open invoices and their statement.","افتح **حسابات الموردين** لترى المستحق لكل مورد وفواتيره المفتوحة وكشف حسابه."],
    ["Each week, check **Payment Reports** and compare supplier statements in **Statement Check**.","كل أسبوع، راجع **تقارير المدفوعات** وقارن كشوف الموردين في **مطابقة كشف الحساب**."],
    ["At month end, update **Item Costs**, run the **Books Check**, then close the month in **Month-End**.","في نهاية الشهر، حدّث **تكاليف الأصناف**، وشغّل **فحص الدفاتر**، ثم أقفل الشهر من **إقفال الشهر**."],
    ["The books keep themselves: the **Balance Sheet**, **Profit & Loss** and **Cash Flow** are ready at any time. You post petty cash, customer invoices, assets and manual journals.","الدفاتر تُحدَّث تلقائيًا: **قائمة المركز المالي** و**الأرباح والخسائر** و**التدفقات النقدية** جاهزة في أي وقت. وأنت ترحّل العهدة النقدية وفواتير العملاء والأصول والقيود اليدوية."]
  ],
  tips: [
    ["The CFO approves and pays. To adjust an amount, cancel a due payment or reverse a payment, you ask the CFO.","المدير المالي يوافق ويدفع. لتعديل مبلغ أو إلغاء دفعة مستحقة أو عكس دفعة، تطلب ذلك من المدير المالي."]
  ],
});
H("home", "ACCOUNTANT", {
  title: ["Accounts","الحسابات"],
  what: ["Your starting page: what is waiting for you, what is owed to suppliers and how the month is going.","صفحة البداية: ما ينتظرك، وما هو مستحق للموردين، وكيف يسير الشهر."],
  steps: [
    ["Press **New payment request** to start a payment to a supplier.","اضغط **طلب دفع جديد** لبدء دفعة لمورد."],
    ["Check your work tiles: **Supplier invoices to check (90 days)**, **Checked — ready for a payment request**, **Maintenance bills to check** and **Requests waiting for CFO**.","راجع بطاقات عملك: **فواتير موردين للتدقيق (90 يوم)** و**مُدققة — جاهزة لطلب دفع** و**فواتير صيانة للتدقيق** و**طلبات بانتظار المدير المالي**."],
    ["Watch the money tiles, such as **Overdue to suppliers (SAR)**; tap any tile to open its list.","تابع بطاقات المبالغ مثل **متأخرات للموردين (ريال)**؛ واضغط أي بطاقة لفتح قائمتها."],
    ["Some tiles appear only when something needs attention, such as **Bank lines still to match**.","تظهر بعض البطاقات فقط عند وجود ما يحتاج متابعة، مثل **حركات بنكية بانتظار المطابقة**."],
    ["In **Top branches this month**, tap a branch to open its statement, or press **All branches**.","في **أعلى الفروع هذا الشهر**، اضغط فرعًا لفتح كشفه، أو اضغط **كل الفروع**."]
  ],
  tips: [
    ["**Items without a cost price** and **Last closed month** remind you of month-end work.","**أصناف بدون سعر تكلفة** و**آخر شهر مُقفل** تذكّرك بأعمال نهاية الشهر."]
  ],
});
H("summary", "ACCOUNTANT CFO", {
  title: ["All Branches","كل الفروع"],
  what: ["The value of accepted quantities for each branch over a period, at cost.","قيمة الكميات المقبولة لكل فرع خلال فترة، بسعر التكلفة."],
  steps: [
    ["Choose **From** and **To**, or press **This month** or **Last month**, then press **Show**.","اختر **من** و**إلى**، أو اضغط **هذا الشهر** أو **الشهر الماضي**، ثم اضغط **عرض**.","#sf"],
    ["Tap a branch to open its statement for the month.","اضغط فرعًا لفتح كشفه للشهر."],
    ["If a warning says some lines have no cost price, press **Set item costs** to fix them.","إذا ظهر تنبيه بأن بعض البنود بلا سعر تكلفة، اضغط **تحديد تكاليف الأصناف** لإصلاحها."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("statement", "ACCOUNTANT CFO", {
  title: ["Branch Statement","كشف الفرع"],
  what: ["What one branch received in a month and its value at cost, with receiving differences and returns.","ما استلمه فرع واحد خلال شهر وقيمته بسعر التكلفة، مع فروقات الاستلام والمرتجعات."],
  steps: [
    ["Choose the **Branch** and the **Month**, then press **Show**.","اختر **الفرع** و**الشهر**، ثم اضغط **عرض**.","#stf"],
    ["Read the statement: what was received, the differences found at receiving and what was returned.","اقرأ الكشف: ما تم استلامه، والفروقات عند الاستلام، وما تم إرجاعه.","#res"],
    ["Check whether the month is closed; an open month says **Month open — figures may still change**.","تحقق إن كان الشهر مُقفلًا؛ الشهر المفتوح يظهر **الشهر مفتوح — قد تتغير الأرقام**."],
    ["Press **Excel** or **Print / PDF**; they appear once a branch is chosen.","اضغط **إكسل** أو **طباعة / PDF**؛ يظهران بعد اختيار الفرع."]
  ],
  tips: [],
});
H("stock-value", "ACCOUNTANT CFO", {
  title: ["Stock Value","قيمة المخزون"],
  what: ["The value of stock on hand on a chosen date, at cost.","قيمة المخزون الموجود في تاريخ تختاره، بسعر التكلفة."],
  steps: [
    ["Choose **On date** and the **Source**, and tick **Include zero stock** if you want empty items too.","اختر **في تاريخ** و**المصدر**، وفعّل **تضمين المخزون الصفري** إن أردت الأصناف الفارغة أيضًا.","#vf"],
    ["Read the value per item and the total.","اقرأ القيمة لكل صنف والإجمالي."],
    ["If a warning lists items with no cost price, set their cost in **Item Costs**.","إذا ظهر تنبيه بأصناف بلا سعر تكلفة، حدّد تكلفتها في **تكاليف الأصناف**."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("costs", "ACCOUNTANT", {
  title: ["Item Costs","تكاليف الأصناف"],
  what: ["Set the cost price of each item. Stock value, branch statements and yield all use it.","حدّد سعر التكلفة لكل صنف. تعتمد عليه قيمة المخزون وكشوف الفروع والإنتاجية."],
  steps: [
    ["Filter by **Source** or **Search**, or tick **Only items without a cost**.","صفِّ حسب **المصدر** أو **بحث**، أو اختر الأصناف التي بلا تكلفة فقط.","#cf"],
    ["Choose **New prices start on** and add a **Note (optional)**.","اختر **الأسعار الجديدة تبدأ من** وأضف **ملاحظة (اختياري)**.","#eff"],
    ["Type the **New cost**, or press **Fill blanks with last purchase price**.","اكتب **التكلفة الجديدة**، أو اضغط **املأ الفراغات بآخر سعر شراء**.","#fill"],
    ["Press **Save new costs** and confirm.","اضغط **حفظ التكاليف الجديدة** وأكّد.","#csave"],
    ["Press **History** on a row to see its past costs, or **Excel** for the list.","اضغط **السجل** في أي سطر لرؤية تكاليفه السابقة، أو **إكسل** للقائمة."]
  ],
  tips: [
    ["A ≠ mark means the last purchase price is more than 5% away from the cost.","علامة ≠ تعني أن آخر سعر شراء يختلف عن التكلفة بأكثر من 5%."],
    ["A new cost cannot start in a month that is already closed.","لا يمكن أن تبدأ تكلفة جديدة في شهر مُقفل."]
  ],
});
H("invoices", "ACCOUNTANT CFO", {
  title: ["Supplier Invoices","فواتير الموردين"],
  what: ["Every supplier delivery as an invoice, so the accountant can check it and pay it.","كل استلام من مورد كفاتورة، ليدققها المحاسب ويدفعها."],
  steps: [
    ["Choose **From**, **To**, **Supplier**, **Source** and **Status**, then press **Show**.","اختر **من** و**إلى** و**المورد** و**المصدر** و**الحالة**، ثم اضغط **عرض**.","#if"],
    ["Use **Status** to find what is left: **Needs checking**, **Checked**, **In payment request** or **Paid**.","استخدم **الحالة** لمعرفة المتبقي: **تحتاج تدقيق** أو **مُدققة** أو **في طلب دفع** أو **مدفوعة**."],
    ["Tap an invoice to open and check it; tap the request link to open its payment request.","اضغط الفاتورة لفتحها وتدقيقها؛ واضغط رابط الطلب لفتح طلب الدفع."],
    ["See **Totals by supplier and month** below the list.","اطّلع على **الإجماليات حسب المورد والشهر** أسفل القائمة."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["The list shows the last 60 days unless you change the dates. Only the accountant can check invoices.","تعرض القائمة آخر 60 يومًا ما لم تغيّر التواريخ. المحاسب وحده يدقق الفواتير."]
  ],
});
H("invoices/:id", "ACCOUNTANT", {
  title: ["Supplier invoice","فاتورة مورد"],
  what: ["Check one supplier invoice against the delivery and the purchase order before it is paid.","دقّق فاتورة مورد واحدة مقابل الاستلام وأمر الشراء قبل دفعها."],
  steps: [
    ["Type the **Invoice no.** and correct the unit prices if needed, then press **Save**.","اكتب **رقم الفاتورة** وصحّح أسعار الوحدات عند الحاجة، ثم اضغط **حفظ**.","#invno"],
    ["Look at **Compared with purchase order** to see whether it matches the order.","راجع **مقارنة مع أمر الشراء** لمعرفة هل تطابق الطلب."],
    ["Press **Save & mark as checked**; add a note, which is required when the invoice differs from the order.","اضغط **حفظ وتحديد كمُدققة**؛ أضف ملاحظة، وهي مطلوبة إذا اختلفت الفاتورة عن الطلب.","#icheck"],
    ["Once checked, press **Add to payment request**, or **Remove check** to correct it.","بعد التدقيق، اضغط **إضافة لطلب دفع**، أو **إزالة التدقيق** لتصحيحها.","#iuncheck"],
    ["Press **Back** to return to the list.","اضغط **رجوع** للعودة إلى القائمة."]
  ],
  tips: [
    ["An invoice in a payment request is locked until that request is cancelled or returned.","الفاتورة الموجودة في طلب دفع مقفلة حتى يُلغى الطلب أو يُعاد."],
    ["The same invoice number from the same supplier cannot be used on two deliveries.","لا يمكن استخدام رقم الفاتورة نفسه من المورد نفسه في استلامين."],
    ["You cannot save changes in a closed month.","لا يمكن حفظ التغييرات في شهر مُقفل."]
  ],
});
H("requests", "ACCOUNTANT", {
  title: ["Payment Requests","طلبات الدفع"],
  what: ["Combine checked supplier invoices into a payment request for the CFO, and follow each request until it is paid.","اجمع فواتير الموردين المُدققة في طلب دفع للمدير المالي، وتابع كل طلب حتى يُدفع."],
  steps: [
    ["Press **New payment request** to prepare a new one.","اضغط **طلب دفع جديد** لتجهيز طلب جديد."],
    ["Use the tabs **All**, **Waiting for CFO**, **Approved**, **Paid** and **Returned**.","استخدم التبويبات **الكل** و**بانتظار المدير المالي** و**موافق عليه** و**مدفوعة** و**مُعاد**."],
    ["Tap a request to open it.","اضغط الطلب لفتحه."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["The bell tells you when one of your requests is approved, returned or paid.","يخبرك الجرس عند الموافقة على أحد طلباتك أو إعادته أو دفعه."],
    ["Overdue due dates are shown in red. **Waiting for administrator** means a large payment needs the administrator after the CFO.","تواريخ الاستحقاق المتأخرة تظهر بالأحمر. **بانتظار مدير النظام** تعني أن الدفعة الكبيرة تحتاج اعتماده بعد المدير المالي."]
  ],
});
H("requests/new", "ACCOUNTANT", {
  title: ["New Payment Request","طلب دفع جديد"],
  what: ["Put checked invoices of one supplier into one payment request and send it to the CFO.","اجمع الفواتير المُدققة لمورد واحد في طلب دفع واحد وأرسله للمدير المالي."],
  steps: [
    ["Choose the **Supplier**.","اختر **المورد**.","#psup"],
    ["If the supplier has no IBAN saved, press **Add bank details** first.","إذا لم يكن للمورد آيبان محفوظ، اضغط **إضافة البيانات البنكية** أولًا."],
    ["Tick the invoices to pay, or press **Select all ready**; only checked invoices can be ticked.","حدّد الفواتير المراد دفعها، أو اضغط **تحديد كل الجاهز**؛ لا يمكن تحديد إلا الفواتير المُدققة.","#pall"],
    ["For a contractor, tick the maintenance bills to pay.","للمقاول، حدّد فواتير الصيانة المراد دفعها."],
    ["Invoices under **Owed from before the books started** can be ticked too; their amounts already include VAT.","يمكن أيضًا تحديد الفواتير تحت **مستحق من قبل بدء الدفاتر**؛ مبالغها شاملة الضريبة."],
    ["Tick **Add VAT** if needed and check the **Due date**.","فعّل **إضافة الضريبة** عند الحاجة وراجع **تاريخ الاستحقاق**.","#pdue"],
    ["Write a **Note to CFO** if you want, then press **Send to CFO** and confirm.","اكتب **ملاحظة للمدير المالي** إن أردت، ثم اضغط **إرسال للمدير المالي** وأكّد.","#psend"]
  ],
  tips: [
    ["The due date starts as today plus the supplier payment terms. For a supplier paid on a day of the next month, it comes from the first invoice you tick to fall due.","يبدأ تاريخ الاستحقاق باليوم مضافًا إليه مدة السداد للمورد. وللمورد الذي يُدفع له في يوم من الشهر التالي، يُؤخذ من أول فاتورة محددة تستحق."],
    ["The request keeps a copy of the supplier name and bank details as they were when sent.","يحتفظ الطلب بنسخة من اسم المورد وبياناته البنكية كما كانت عند الإرسال."]
  ],
});
H("requests/:id", "ACCOUNTANT", {
  title: ["Payment Request","طلب دفع"],
  what: ["One payment request: the invoices in it, where it stands and its history.","طلب دفع واحد: الفواتير التي فيه، وحالته، وسجله."],
  steps: [
    ["Check the status, the invoices and the supplier bank details.","راجع الحالة والفواتير والبيانات البنكية للمورد."],
    ["While it waits for the CFO, press **Cancel request** if it is wrong; its invoices become free again.","ما دام بانتظار المدير المالي، اضغط **إلغاء الطلب** إذا كان خاطئًا؛ وتعود فواتيره متاحة.","#cx"],
    ["If it was returned, read the reason; its invoices can go into a new request.","إذا أُعيد، اقرأ السبب؛ ويمكن وضع فواتيره في طلب جديد."],
    ["Read the history card to see who did what and when.","اقرأ بطاقة السجل لمعرفة من فعل ماذا ومتى."],
    ["Press **Excel** or **Print / PDF**, or **All requests** to go back.","اضغط **إكسل** أو **طباعة / PDF**، أو **كل الطلبات** للعودة."]
  ],
  tips: [
    ["A paid request cannot be cancelled or returned.","لا يمكن إلغاء الطلب المدفوع أو إعادته."]
  ],
});
H("yield", "ACCOUNTANT CFO", {
  title: ["Factory Yield","مردود المصنع"],
  what: ["How much the factory produced from the raw items it used, and at what cost.","كم أنتج المصنع من المواد الخام التي استخدمها، وبأي تكلفة."],
  steps: [
    ["Choose **From** and **To**, then press **Show**.","اختر **من** و**إلى**، ثم اضغط **عرض**.","#yf"],
    ["Read the tiles: batches, raw used, produced, produced per raw unit, raw cost and output at cost.","اقرأ البطاقات: الدفعات، والخام المستخدم، والمُنتَج، والإنتاج لكل وحدة خام، وتكلفة الخام، والمنتج بسعر التكلفة."],
    ["Look at the tables of what was used, what was produced and each batch.","راجع جداول ما استُخدم وما أُنتج وكل دفعة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["The dates start at the last 30 days.","تبدأ التواريخ بآخر 30 يومًا."]
  ],
});
H("payables", "ACCOUNTANT CFO", {
  title: ["Payables Calendar","تقويم المستحقات"],
  what: ["Everything we owe suppliers and recurring payees, sorted by when it is due.","كل ما ندين به للموردين وللمدفوعات المتكررة، مرتبًا حسب تاريخ الاستحقاق."],
  steps: [
    ["Read **Total owed (SAR)** and the tiles: **Overdue**, due in the next 7 days, **Due the week after**, **Later** and **No due date**.","اقرأ **إجمالي المستحق (ريال)** والبطاقات: **متأخر**، والمستحق خلال 7 أيام، و**مستحق في الأسبوع التالي**، و**لاحقًا**، و**بدون تاريخ استحقاق**."],
    ["Tap a tile to jump to its section.","اضغط بطاقة للانتقال إلى قسمها."],
    ["Tap a row to open the invoice, request or due payment.","اضغط سطرًا لفتح الفاتورة أو الطلب أو الدفعة المستحقة."],
    ["See the totals **By supplier**.","اطّلع على الإجماليات **حسب المورد**."],
    ["Fix any warning, for example press **Add the number of days** for a supplier with no payment terms.","عالج أي تنبيه، مثل الضغط على **أضف عدد الأيام** لمورد بلا شروط دفع."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["The due date is the delivery date plus the supplier payment terms. Invoices not yet requested include VAT as an estimate.","تاريخ الاستحقاق هو تاريخ الاستلام مضافًا إليه شروط دفع المورد. الفواتير غير المطلوبة بعد تشمل الضريبة كتقدير."],
    ["Recurring payments appear when overdue or due within 30 days.","تظهر المدفوعات المتكررة عندما تكون متأخرة أو مستحقة خلال 30 يومًا."]
  ],
});
H("budgets", "ACCOUNTANT", {
  title: ["Budgets","الميزانيات"],
  what: ["See each monthly budget and how much was spent against it. Budgets are set by the CFO.","اطّلع على كل ميزانية شهرية وما صُرف مقابلها. يحدد المدير المالي الميزانيات."],
  steps: [
    ["Choose the **Month**.","اختر **الشهر**.","#bf"],
    ["Read each area: **Warehouse purchases**, **Factory purchases** and **Maintenance**.","اقرأ كل بند: **مشتريات المستودع** و**مشتريات المصنع** و**الصيانة**."],
    ["Compare spent and on order with the budget; a note shows any area over budget.","قارن المصروف وما هو قيد الطلب بالميزانية؛ وتظهر ملاحظة لأي بند تجاوزها."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("branch-invoices", "ACCOUNTANT CFO ADMIN HR_MANAGER", {
  title: ["Branch Invoices","فواتير الفروع"],
  what: ["Supplier invoices photographed at the branches, the suppliers’ statements matched against them, and the problems accounts and HR settle together.","فواتير الموردين المصوَّرة في الفروع، وكشوف الموردين مطابَقة معها، والمشكلات التي تسوّيها المحاسبة والموارد البشرية معًا."],
  steps: [
    ["**Suppliers & rules** first: which supplier delivers to which branch, how many invoices a day and on which weekdays. Until a rule exists, no order is held up.","**الموردون والقواعد** أولًا: أي مورد يورّد لأي فرع، وكم فاتورة في اليوم وفي أي أيام الأسبوع. ما لم توجد قاعدة لا يتوقف أي طلب."],
    ["**Invoices** lists the photos by date, branch and supplier. **Check / edit** opens the photo to confirm or correct the number and total; **Excel** gives the list for the VAT schedule.","**الفواتير** تعرض الصور حسب التاريخ والفرع والمورد. **تدقيق / تعديل** يفتح الصورة لتأكيد الرقم والإجمالي أو تصحيحهما؛ و**إكسل** يعطي القائمة لجدول الضريبة."],
    ["**Statements**: choose the supplier and the period, upload the statement (Excel or CSV) or paste its lines, check the columns, then **Import and match**.","**الكشوف**: اختر المورد والفترة، ارفع الكشف (إكسل أو CSV) أو الصق بنوده، راجع الأعمدة، ثم **استيراد ومطابقة**.","#bisf"],
    ["Each line comes out **Agrees**, **Amount differs**, **No photo** or **Listed twice**; the photos the statement lacks are listed under it.","يخرج كل بند **مطابق** أو **المبلغ مختلف** أو **لا توجد صورة** أو **مكرر**؛ والصور التي يفتقدها الكشف تُدرج تحته."],
    ["**Problems**: branches that uploaded fewer or more invoices than expected (checked every morning for the day before) and statement lines to settle. **Settle** records what was done.","**المشكلات**: فروع رفعت فواتير أقل أو أكثر من المتوقع (يُفحص كل صباح عن اليوم السابق) وبنود كشف للتسوية. **تسوية** تسجّل ما تم."],
    ["**Month board** shows every branch’s expected and uploaded invoices for the month.","**لوحة الشهر** تعرض فواتير كل فرع المتوقعة والمرفوعة في الشهر."]
  ],
  tips: [
    ["Only the accountant or the CFO sets rules and imports statements; HR settles problems with them.","المحاسب أو المدير المالي وحده يضع القواعد ويستورد الكشوف؛ وتسوّي الموارد البشرية المشكلات معهم."],
    ["A statement line without an invoice number is matched by the same amount in the same branch on the same day.","بند الكشف بلا رقم فاتورة يُطابَق بالمبلغ نفسه في الفرع نفسه في اليوم نفسه."]
  ],
});
H("statement-check", "ACCOUNTANT CFO", {
  title: ["Supplier Statement Check","مطابقة كشف حساب المورد"],
  what: ["Compare a supplier statement with our own records to find differences.","قارن كشف حساب المورد بسجلاتنا لاكتشاف الفروقات."],
  steps: [
    ["Choose the **Supplier**, **From** and **To**.","اختر **المورد** و**من** و**إلى**.","#stf"],
    ["Paste the statement lines from Excel, one per row: invoice number, then amount.","الصق بنود الكشف من إكسل، بندًا في كل سطر: رقم الفاتورة ثم المبلغ."],
    ["Tick **The statement amounts include VAT** if they do, then press **Compare**.","فعّل **مبالغ الكشف تشمل الضريبة** إن كانت كذلك، ثم اضغط **قارن**."],
    ["Read each line result, such as **Agrees**, **Amount differs**, **Not in our records** or **Listed twice**.","اقرأ نتيجة كل بند، مثل **مطابق** أو **المبلغ مختلف** أو **غير موجود في سجلاتنا** أو **مكرر**.","#stout"],
    ["Check **In our records, not on the statement** and **Payments we made in these dates**.","راجع **في سجلاتنا وليس في الكشف** و**مدفوعاتنا خلال هذه الفترة**."],
    ["Press **Excel** or **Print / PDF** to keep the result.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بالنتيجة."]
  ],
  tips: [
    ["Nothing is saved; this is only a comparison. Tiny rounding differences count as agreeing.","لا يُحفظ شيء؛ هذه مقارنة فقط. فروقات التقريب الصغيرة جدًا تُعدّ مطابقة."]
  ],
});
H("periods", "ACCOUNTANT", {
  title: ["Month-End","إقفال الشهر"],
  what: ["Close a month when its work is finished, so its figures cannot change.","أقفل الشهر عند انتهاء أعماله حتى لا تتغير أرقامه."],
  steps: [
    ["Look at the last 12 months and their **Before closing** warnings, or **All clear**.","راجع آخر 12 شهرًا وتنبيهات **قبل الإقفال**، أو **لا يوجد ما يقلق**."],
    ["Clear the open items first: orders not accepted or received, and invoices not checked.","أنهِ البنود المفتوحة أولًا: الطلبات غير المقبولة أو غير المستلمة، والفواتير غير المُدققة."],
    ["Press **Close month** and confirm.","اضغط **إقفال الشهر** وأكّد."],
    ["To fix something in a closed month, press **Ask to reopen** and write the reason. The CFO approves or refuses.","لتصحيح شيء في شهر مُقفل، اضغط **طلب إعادة الفتح** واكتب السبب، ويوافق المدير المالي أو يرفض."]
  ],
  tips: [
    ["A closed month blocks orders, receipts, counts, production, prices and costs dated in it.","الشهر المُقفل يمنع الطلبات والاستلامات والجرد والإنتاج والأسعار والتكاليف المؤرخة فيه."],
    ["You cannot close a future month. The reopen reason is kept in the change log.","لا يمكن إقفال شهر مستقبلي. ويُحفظ سبب إعادة الفتح في سجل التغييرات."]
  ],
});
H("audit", "ACCOUNTANT CFO", {
  title: ["Change Log","سجل التغييرات"],
  what: ["A record of who changed what and when, for checking and audits.","سجل بمن غيّر ماذا ومتى، للمراجعة والتدقيق."],
  steps: [
    ["Choose **From** and **To**, and filter by **Action**, **User** or **Contains**, then press **Show**.","اختر **من** و**إلى**، وصفِّ حسب **الإجراء** أو **المستخدم** أو **يحتوي على**، ثم اضغط **عرض**.","#af"],
    ["Press **view** on a line to go to the order, request or receipt.","اضغط **عرض** في السطر للذهاب إلى الطلب أو طلب الدفع أو الاستلام."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["Entries cannot be edited or deleted. The list shows the latest 1000 and starts at the last 7 days.","لا يمكن تعديل السجلات أو حذفها. تعرض القائمة آخر 1000 سجل وتبدأ بآخر 7 أيام."],
    ["Changes to staff records are not shown here.","لا تظهر هنا تغييرات سجلات الموظفين."]
  ],
});
H("settings", "ACCOUNTANT", {
  title: ["Company & Suppliers","الشركة والموردون"],
  what: ["Keep the company details, our bank accounts and the supplier list up to date.","حدّث بيانات الشركة وحساباتنا البنكية وقائمة الموردين."],
  steps: [
    ["Fill in the company name and VAT rate.","املأ اسم الشركة ونسبة الضريبة.","#cof"],
    ["Press **+ Add bank account** for each company account, or **Remove** one no longer used.","اضغط **+ إضافة حساب بنكي** لكل حساب للشركة، أو **إزالة** لحساب لم يعد مستخدمًا.","#badd"],
    ["Press **Save company details**.","اضغط **حفظ بيانات الشركة**."],
    ["Press **Add supplier**, or **Edit** on a supplier, and fill in the contact, **Payment terms (days)**, tax and bank details.","اضغط **إضافة مورد**، أو **تعديل** على مورد، واملأ بيانات التواصل و**مدة السداد (أيام)** والضريبة والبنك.","#sadd"],
    ["If you pay a supplier on a fixed day of the next month, such as the 20th, leave the days empty and fill in **Or paid on this day of the next month (1 to 31)**.","إذا كنت تدفع للمورد في يوم ثابت من الشهر التالي، مثل يوم 20، فاترك الأيام فارغة واملأ **أو يُدفع في هذا اليوم من الشهر التالي (1 إلى 31)**."],
    ["Press **Upload Excel** to add or complete many suppliers at once.","اضغط **رفع Excel** لإضافة موردين كثيرين أو إكمال بياناتهم دفعة واحدة."]
  ],
  tips: [
    ["The CFO picks one of the company bank accounts as **Paid from** when paying.","يختار المدير المالي أحد حسابات الشركة البنكية كحساب الدفع عند الدفع."],
    ["The IBAN format is checked. A supplier bank details cannot change while one of their payment requests is waiting or approved.","يُتحقق من صيغة الآيبان. ولا يمكن تغيير البيانات البنكية للمورد ما دام له طلب دفع منتظر أو موافق عليه."]
  ],
});
H("scorecard", "ACCOUNTANT CFO ADMIN", {
  title: ["Branch Scorecard","تقييم الفروع"],
  what: ["A score for each branch based on waste, delivery differences, stock counts and stock use.","درجة لكل فرع حسب الهدر وفروقات الاستلام والجرد واستهلاك المخزون."],
  steps: [
    ["Choose **From** and **To**, then press **Show**.","اختر **من** و**إلى**، ثم اضغط **عرض**.","#scf"],
    ["Read the tiles: **Average score**, what branches received and **Branch waste**.","اقرأ البطاقات: **متوسط التقييم**، وما استلمته الفروع، و**هدر الفروع**."],
    ["Compare the branches in the table and look for low scores.","قارن الفروع في الجدول وابحث عن الدرجات المنخفضة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["Each branch starts at 100. It loses points for waste above 2%, deliveries with a difference and no stock count in 30 days. Rejected orders do not lower the score.","يبدأ كل فرع من 100. ويخسر نقاطًا للهدر فوق 2%، والاستلامات التي فيها فروقات، وعدم الجرد خلال 30 يومًا. والطلبات المرفوضة لا تخفض الدرجة."],
    ["A branch also loses up to 15 points when it used more than 10% above what its sales explain, between its stock counts at the start and at the end of the period. **Stock use vs expected** shows the percentage; it shows — until the branch has two counts, a linked till and a menu recipe for at least 90% of the portions sold.","ويخسر الفرع أيضًا حتى 15 نقطة إذا زاد استهلاكه أكثر من 10% عما تفسره مبيعاته بين جرد بداية الفترة وجرد نهايتها. ويعرض **الاستهلاك مقارنة بالمتوقع** النسبة، ويظهر — حتى يكون للفرع جردان وجهاز بيع مرتبط ووصفة لـ 90% على الأقل من الحصص المباعة."],
    ["A branch also loses 2 points for each customer complaint it was at fault for, 10 at most. Marketing decides the fault when it settles the complaint.","يخسر الفرع أيضًا نقطتين عن كل شكوى عميل كان الفرع سببًا فيها، وبحد أقصى 10 نقاط. يحدّد التسويق هل كان الفرع هو السبب عند تسوية الشكوى."],
    ["Once a checklist has been written, a branch also loses up to 15 points for the checklists it did not finish.","بعد كتابة أي قائمة تحقق، يخسر الفرع أيضًا حتى 15 نقطة عن القوائم التي لم يُنهها."]
  ],
});
H("checklists", "ACCOUNTANT CFO ADMIN", {
  title: ["Checklists","قوائم التحقق"],
  what: ["What each branch finished and missed from its daily checklists, and the problems the branches reported.","ما أنهاه كل فرع وما فاته من قوائم التحقق اليومية، والمشاكل التي أبلغت بها الفروع."],
  steps: [
    ["Choose **From**, **To** and a **Branch**, then press **Show**.","اختر **من** و**إلى** و**الفرع**، ثم اضغط **عرض**.","#ckf"],
    ["Read the tiles: **Checklists finished**, **Finished**, **Missed** and **Problems reported**.","اقرأ البطاقات: **القوائم المنتهية** و**منتهي** و**فائتة** و**المشاكل المبلّغ عنها**."],
    ["In **Problems reported** read what the branch wrote, open its photos, and see the maintenance request it opened.","في **المشاكل المبلّغ عنها** اقرأ ما كتبه الفرع، وافتح صوره، وشاهد طلب الصيانة الذي فتحه."],
    ["In **Day by day** press **Open** to read one filled checklist line by line.","في **يومًا بيوم** اضغط **فتح** لقراءة قائمة معبأة بندًا بندًا."],
    ["Press **The lists** at the top to see the lists themselves. The administrator writes and changes them there.","اضغط **القوائم** في الأعلى لرؤية القوائم نفسها. مدير النظام يكتبها ويعدّلها هناك."]
  ],
  tips: [
    ["A checklist counts as finished only when the branch presses **Finish checklist** before 4:00 in the morning.","تُحسب القائمة منتهية فقط عندما يضغط الفرع **إنهاء القائمة** قبل الساعة 4:00 صباحًا."],
    ["Missed checklists lower the branch’s score on the Branch Scorecard, by up to 15 points.","القوائم الفائتة تخفض درجة الفرع في تقييم الفروع، حتى 15 نقطة."]
  ],
});
H("recurring", "ACCOUNTANT CFO", {
  title: ["Recurring Payments","المدفوعات المتكررة"],
  what: ["Bills that come back regularly, such as rent or utilities, and their next due dates.","الفواتير التي تتكرر بانتظام، مثل الإيجار أو الخدمات، ومواعيد استحقاقها القادمة."],
  steps: [
    ["Read the tiles: **Active recurring payments**, the expected amount per month and year, and active cost centers.","اقرأ البطاقات: **المدفوعات المتكررة النشطة**، والمبلغ المتوقع شهريًا وسنويًا، ومراكز التكلفة النشطة."],
    ["Filter by **Status**, **Category** or **Search**.","صفِّ حسب **الحالة** أو **الفئة** أو **بحث**.","#rf"],
    ["Press **Add recurring payment** to add a new one.","اضغط **إضافة دفعة متكررة** لإضافة دفعة جديدة."],
    ["Tap a row to open the payment.","اضغط سطرًا لفتح الدفعة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["Cost centers are imported by the administrator.","يستورد مدير النظام مراكز التكلفة."],
    ["A new payment added by the accountant shows **Waiting for CFO approval** and is not counted until the CFO approves it. Choose **New, not approved yet** under **Status** to see these.","الدفعة الجديدة التي يضيفها المحاسب تظهر **بانتظار موافقة المدير المالي** ولا تُحتسب حتى يوافق عليها. اختر **جديدة، لم تُعتمد بعد** في **الحالة** لرؤيتها."]
  ],
});
H("recurring/new", "ACCOUNTANT", {
  title: ["Add recurring payment","إضافة دفعة متكررة"],
  what: ["Add a recurring payment. It goes to the CFO for approval: no due payment is created until the CFO approves it.","أضف دفعة متكررة. تُرسَل إلى المدير المالي للموافقة: ولا تُنشأ أي دفعة مستحقة حتى يوافق عليها."],
  steps: [
    ["Fill in the **Payment name**, **Category** and **Subcategory**.","املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.","#rpf"],
    ["Choose who is paid: a supplier, or type a name; add the **Account / contract number**.","اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**."],
    ["Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.","اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا."],
    ["Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.","اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**."],
    ["Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.","اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**."],
    ["Type **Why is this payment needed? (the CFO sees this)**.","اكتب **لماذا نحتاج هذه الدفعة؟ (يراه المدير المالي)**.","#rpf [name=\"reason\"]"],
    ["Press **Send to the CFO for approval**, or **Cancel**.","اضغط **إرسال إلى المدير المالي للموافقة**، أو **إلغاء**."]
  ],
  tips: [
    ["The CFO is told straight away. You see the answer in your notifications and on the payment's page.","يُبلَّغ المدير المالي فورًا. وترى الرد في إشعاراتك وفي صفحة الدفعة."],
    ["If the CFO rejects it, or you withdraw it, it stays on record as **Not approved**: change it if needed and send it again from its page.","إذا رفضها المدير المالي أو سحبتها، تبقى في السجل **غير معتمدة**: عدّلها إن لزم وأرسلها مرة أخرى من صفحتها."],
    ["If the first due date is in the past, you can tick the box to also create the past periods once it is approved.","إذا كان أول تاريخ استحقاق في الماضي، يمكنك تفعيل الخيار لإنشاء الفترات السابقة أيضًا بعد اعتمادها."]
  ],
});
H("recurring/:id/edit", "ACCOUNTANT", {
  title: ["Recurring payment","دفعة متكررة"],
  what: ["Change the details of a recurring payment. Your changes go to the CFO for approval — nothing changes until the CFO approves.","عدّل بيانات دفعة متكررة. تُرسَل تغييراتك إلى المدير المالي للموافقة — ولا يتغير شيء حتى يوافق."],
  steps: [
    ["Fill in the **Payment name**, **Category** and **Subcategory**.","املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.","#rpf"],
    ["Choose who is paid: a supplier, or type a name; add the **Account / contract number**.","اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**."],
    ["Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.","اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا."],
    ["Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.","اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**."],
    ["Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.","اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**."],
    ["Type the **Reason for the change (the CFO sees this)**.","اكتب **سبب التغيير (يراه المدير المالي)**.","#rpf [name=\"reason\"]"],
    ["Press **Send to the CFO for approval**, or **Cancel**.","اضغط **إرسال إلى المدير المالي للموافقة**، أو **إلغاء**."]
  ],
  tips: [
    ["The CFO is told straight away. You see the answer in your notifications and at the top of the payment's page.","يُبلَّغ المدير المالي فورًا. وترى الرد في إشعاراتك وأعلى صفحة الدفعة."],
    ["A new payment that is not approved yet is still yours: changes to it are saved straight away, with no reason. Then send it to the CFO again from its page.","الدفعة الجديدة التي لم تُعتمد بعد ما زالت لك: تُحفظ تغييراتها فورًا ودون سبب. ثم أرسلها إلى المدير المالي مرة أخرى من صفحتها."],
    ["One change to the details can wait at a time. To send a different one, **Withdraw** the first.","يمكن أن ينتظر تغيير واحد للبيانات في كل مرة. لإرسال تغيير مختلف، اسحب الأول أولًا."],
    ["Due payments are created ahead automatically. Once payments are recorded, the start date and frequency are locked.","تُنشأ الدفعات المستحقة مسبقًا تلقائيًا. وبعد تسجيل مدفوعات، يُقفل تاريخ البداية والتكرار."]
  ],
});
H("recurring/:id", "ACCOUNTANT", {
  title: ["Recurring payment","دفعة متكررة"],
  what: ["One recurring payment: its details, its due periods, its cost center split and its documents. Changes to the payment itself go to the CFO for approval.","دفعة متكررة واحدة: بياناتها وفترات استحقاقها وتوزيعها على مراكز التكلفة ووثائقها. وتُرسَل تغييرات الدفعة نفسها إلى المدير المالي للموافقة."],
  steps: [
    ["Press **Edit** to change the details; the change is sent to the CFO.","اضغط **تعديل** لتغيير البيانات؛ ويُرسَل التغيير إلى المدير المالي."],
    ["Press **Switch off** (or **Switch on again**) and give a reason; the CFO decides.","اضغط **إيقاف** (أو **إعادة التشغيل**) واذكر السبب؛ والقرار للمدير المالي.","#tog"],
    ["Press **Split across cost centers** or **Change the split**, set the shares to total 100%, press **Save the split** and give a reason; it goes to the CFO. **Remove the split** works the same way.","اضغط **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**، واجعل الحصص 100%، ثم **حفظ التوزيع** واذكر السبب؛ ويُرسَل إلى المدير المالي. و**إزالة التوزيع** بالطريقة نفسها.","#aledit"],
    ["A change waiting for the CFO shows at the top of the page with what it changes. Press **Withdraw** if you no longer need it.","يظهر التغيير المنتظر للمدير المالي أعلى الصفحة مع ما سيغيّره. اضغط **سحب** إذا لم تعد تحتاجه."],
    ["A new payment shows **Waiting for CFO approval** until the CFO decides. If it is **Not approved**, change it with **Edit**, then press **Send to the CFO for approval** and give a reason.","تظهر الدفعة الجديدة **بانتظار موافقة المدير المالي** حتى يقرر. وإذا كانت **غير معتمدة**، عدّلها عبر **تعديل** ثم اضغط **إرسال إلى المدير المالي للموافقة** واذكر السبب."],
    ["Press **Add a due payment by hand** for an extra period.","اضغط **إضافة دفعة مستحقة يدويًا** لفترة إضافية.","#addo"],
    ["Under **Documents**, press **Attach a file** for a contract.","في **الوثائق**، اضغط **إرفاق ملف** لإضافة العقد.","#fadd"],
    ["Tap a due period to open it, or press **All recurring payments** to go back.","اضغط فترة استحقاق لفتحها، أو **كل المدفوعات المتكررة** للعودة."]
  ],
  tips: [
    ["Nothing changes until the CFO approves. If the payment was changed in the meantime, the CFO rejects the request and you send a new one.","لا يتغير شيء حتى يوافق المدير المالي. وإذا تغيّرت الدفعة في هذه الأثناء، يرفض المدير المالي الطلب وترسل طلبًا جديدًا."],
    ["Adding a due payment by hand, invoices, payments and documents are not changes to the payment itself: you do them straight away.","إضافة دفعة مستحقة يدويًا والفواتير والمدفوعات والوثائق ليست تغييرًا للدفعة نفسها: تقوم بها مباشرة."],
    ["Files: PDF, JPEG or PNG up to 5 MB. A removed file stays on record.","الملفات: PDF أو JPEG أو PNG حتى 5 ميجابايت. والملف المُزال يبقى في السجل."]
  ],
});
H("due-payments", "ACCOUNTANT CFO ADMIN", {
  title: ["Due Payments","المدفوعات المستحقة"],
  what: ["Each period of every recurring payment, so nothing is paid late.","كل فترة من كل دفعة متكررة، حتى لا يتأخر أي دفع."],
  steps: [
    ["Read the tiles: **Overdue**, due in the next 7 and 30 days, and all open due payments.","اقرأ البطاقات: **متأخر**، والمستحق خلال 7 و30 يومًا، وكل الدفعات المستحقة المفتوحة."],
    ["Choose **Show**, **Due from** and **Due to** to filter the list.","اختر **عرض** و**الاستحقاق من** و**الاستحقاق إلى** لتصفية القائمة.","#df"],
    ["Tap a row to open the due payment.","اضغط سطرًا لفتح الدفعة المستحقة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["Amounts of variable bills are estimates until the invoice is recorded.","مبالغ الفواتير المتغيرة تقديرية حتى تُسجّل الفاتورة."],
    ["Only the accountant and the CFO record payments; the administrator can only view.","المحاسب والمدير المالي فقط يسجلان المدفوعات؛ ومدير النظام يطّلع فقط."]
  ],
});
H("due-payments/:id", "ACCOUNTANT", {
  title: ["Due payment","الدفعة المستحقة"],
  what: ["One period of a recurring payment: its invoice, payments, cost centers and documents.","فترة واحدة من دفعة متكررة: فاتورتها ومدفوعاتها ومراكز التكلفة ووثائقها."],
  steps: [
    ["For a variable bill, first press **Record the invoice** (or **Change the invoice**).","للفاتورة المتغيرة، اضغط أولًا **تسجيل الفاتورة** (أو **تغيير الفاتورة**).","#inv"],
    ["Press **Record a payment**; a smaller amount is saved as a part payment. A payment you type in shows **Waiting for the CFO**: it is in the books once the CFO confirms it, or a line of the uploaded bank statement is matched to it (a bank line typed in by hand does not count).","اضغط **تسجيل دفعة**؛ والمبلغ الأقل يُحفظ كدفعة جزئية. والدفعة التي تسجلها يدويًا تظهر **بانتظار المدير المالي**: تدخل الدفاتر بعد تأكيد المدير المالي لها أو مطابقتها بسطر من كشف البنك المرفوع (السطر البنكي المكتوب يدويًا لا يكفي).","#pay"],
    ["Before the invoice is recorded, **Change the expected amount or due date** changes what this period expects. Once the invoice is in, the button becomes **Change the due date**: the amount comes from the invoice, so change it with **Change the invoice** or **Remove the invoice**.","قبل تسجيل الفاتورة، يغيّر زر **تغيير المبلغ المتوقع أو تاريخ الاستحقاق** ما هو متوقع لهذه الفترة. وبعد تسجيل الفاتورة يصبح الزر **تغيير تاريخ الاستحقاق**: فالمبلغ يُؤخذ من الفاتورة، ويُغيَّر عبر **تغيير الفاتورة** أو **إزالة الفاتورة**.","#chg"],
    ["Use **Ask to adjust the amount**, **Ask to cancel** or **Ask to reverse**; the CFO decides, and you can **Withdraw** while it waits.","استخدم **طلب تعديل المبلغ** أو **طلب الإلغاء** أو **طلب العكس**؛ ويقرر المدير المالي، ويمكنك **سحب** الطلب ما دام منتظرًا."],
    ["Press **Allocate to cost centers** or **Change the split**, then **Save the split**.","اضغط **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**، ثم **حفظ التوزيع**.","#aledit"],
    ["Under **Documents**, press **Attach a file** for the invoice or payment proof.","في **الوثائق**، اضغط **إرفاق ملف** للفاتورة أو إثبات الدفع.","#fadd"]
  ],
  tips: [
    ["A payment cannot exceed what is still to pay; a split by amount must match exactly.","لا يمكن أن تتجاوز الدفعة المتبقي للدفع؛ والتوزيع بالمبلغ يجب أن يطابق تمامًا."],
    ["The split of this period is saved straight away. Ticking **Use this split for the coming periods of this payment too** sends that part to the CFO.","يُحفظ توزيع هذه الفترة فورًا. أما تفعيل **استخدام هذا التوزيع للفترات القادمة من هذه الدفعة أيضًا** فيُرسَل إلى المدير المالي."],
    ["A possible duplicate is stopped; only the CFO can save it anyway.","التكرار المحتمل يُوقف؛ والمدير المالي وحده يمكنه الحفظ على أي حال."]
  ],
});
H("change-requests", "ACCOUNTANT", {
  title: ["Change Requests","طلبات التغيير"],
  what: ["Your requests to the CFO: new recurring payments, changes to a recurring payment, and adjustments, cancellations and reversals of due payments.","طلباتك للمدير المالي: الدفعات المتكررة الجديدة، وتغييرات الدفعات المتكررة، وتعديل الدفعات المستحقة وإلغاؤها وعكسها."],
  steps: [
    ["Choose **Show** to see requests **Waiting for CFO**, **Approved**, **Rejected**, **Withdrawn** or **All**.","اختر **عرض** لرؤية الطلبات **بانتظار المدير المالي** أو **موافق عليه** أو **مرفوض** أو **مسحوب** أو **الكل**.","#qf"],
    ["Open the payment from a request to see it.","افتح الدفعة من الطلب لرؤيتها."],
    ["Press **Withdraw** on a request you no longer need while it is waiting.","اضغط **سحب** على طلب لم تعد تحتاجه ما دام منتظرًا."]
  ],
  tips: [
    ["You make new requests from the recurring payment or due payment screen. You are told when the CFO decides.","تنشئ الطلبات الجديدة من شاشة الدفعة المتكررة أو الدفعة المستحقة. وتُبلَّغ عندما يقرر المدير المالي."]
  ],
});
H("cost-centers", "ACCOUNTANT CFO", {
  title: ["Cost Centers","مراكز التكلفة"],
  what: ["See the cost centers that payments are charged to. The administrator imports and edits them.","اطّلع على مراكز التكلفة التي تُحمّل عليها المدفوعات. يستوردها مدير النظام ويعدّلها."],
  steps: [
    ["Filter by **Search** or **Status**.","صفِّ حسب **بحث** أو **الحالة**.","#cf"],
    ["Press **Import history** to see past imports.","اضغط **سجل الاستيراد** لرؤية عمليات الاستيراد السابقة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["If the list is empty, setup is pending until the administrator imports the file.","إذا كانت القائمة فارغة، فالإعداد معلّق حتى يستورد مدير النظام الملف."]
  ],
});
H("cost-centers/imports", "ACCOUNTANT CFO ADMIN", {
  title: ["Import history","سجل الاستيراد"],
  what: ["Past cost center imports and what each one changed.","عمليات استيراد مراكز التكلفة السابقة وما غيّرته كل منها."],
  steps: [
    ["Tap an import in the list to open it.","اضغط عملية استيراد في القائمة لفتحها."],
    ["Read the tiles and the rows to see what was added, updated or skipped.","اقرأ البطاقات والأسطر لمعرفة ما أُضيف أو حُدّث أو تم تجاوزه."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."],
    ["Press **Back to cost centers** to return.","اضغط **العودة إلى مراكز التكلفة** للرجوع."]
  ],
  tips: [],
});
H("cost-centers/imports/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Import history","سجل الاستيراد"],
  what: ["Past cost center imports and what each one changed.","عمليات استيراد مراكز التكلفة السابقة وما غيّرته كل منها."],
  steps: [
    ["Tap an import in the list to open it.","اضغط عملية استيراد في القائمة لفتحها."],
    ["Read the tiles and the rows to see what was added, updated or skipped.","اقرأ البطاقات والأسطر لمعرفة ما أُضيف أو حُدّث أو تم تجاوزه."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."],
    ["Press **Back to cost centers** to return.","اضغط **العودة إلى مراكز التكلفة** للرجوع."]
  ],
  tips: [],
});
H("expense-categories", "ACCOUNTANT CFO", {
  title: ["Expense Categories","فئات المصروفات"],
  what: ["See the categories used for recurring payments. Categories are managed by the administrator.","اطّلع على فئات المدفوعات المتكررة. يدير مدير النظام الفئات."],
  steps: [
    ["Look through the categories and their subcategories.","راجع الفئات والفئات الفرعية."],
    ["Use them when you add a recurring payment.","استخدمها عند إضافة دفعة متكررة."],
    ["Ask the administrator if a category is missing.","اطلب من مدير النظام إضافة أي فئة ناقصة."]
  ],
  tips: [],
});
H("bank", "ACCOUNTANT CFO", {
  title: ["Bank Statement","كشف الحساب البنكي"],
  what: ["The lines from our bank statements; match each one to a payment or set it aside.","حركات كشوف البنك؛ طابق كل حركة مع دفعة أو استبعدها."],
  steps: [
    ["Press **Import a statement** to load the bank file.","اضغط **استيراد كشف** لتحميل ملف البنك."],
    ["Or press **Type in one line** to add one line by hand.","أو اضغط **إدخال حركة يدويًا** لإضافة حركة واحدة.","#bladd"],
    ["Use the tiles and the filter (**Show**, **From**, **To**, **Search**) to find lines.","استخدم البطاقات والتصفية (**عرض** و**من** و**إلى** و**بحث**) للعثور على الحركات.","#bf"],
    ["Tap a line to open and match it.","اضغط حركة لفتحها ومطابقتها."],
    ["Use **Reconciliation**, **Import history** and **Bank accounts** for the month check, past imports and accounts.","استخدم **المطابقة** و**سجل الاستيراد** و**الحسابات البنكية** لفحص الشهر والاستيرادات السابقة والحسابات."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["If no bank account is set up yet, the CFO must first press **Add the bank account**.","إذا لم يُضف حساب بنكي بعد، يجب أن يضغط المدير المالي أولًا **إضافة الحساب البنكي**."],
    ["A typed line that looks like a duplicate is stopped; only the CFO can save it anyway.","الحركة المُدخلة يدويًا التي تبدو مكررة تُوقف؛ والمدير المالي وحده يمكنه حفظها على أي حال."]
  ],
});
H("bank/import", "ACCOUNTANT CFO", {
  title: ["Import a Bank Statement","استيراد كشف حساب بنكي"],
  what: ["Load a bank statement file so its lines can be matched to payments.","حمّل ملف كشف البنك لتتم مطابقة حركاته مع المدفوعات."],
  steps: [
    ["Choose the bank account and the file; press **Download a blank template** if needed.","اختر الحساب البنكي والملف؛ واضغط **تنزيل قالب فارغ** عند الحاجة.","#bkfile"],
    ["Choose the sheet, the headings row, how amounts and dates are shown, and match the columns.","اختر الورقة وسطر العناوين وطريقة عرض المبالغ والتواريخ، وطابق الأعمدة."],
    ["Press **Check the file** and read the tiles and the balance check.","اضغط **فحص الملف** واقرأ البطاقات وفحص الرصيد.","#bkcheck"],
    ["Skip rows you do not want, or tick **Import anyway** for a duplicate you are sure about, then press **Check again**.","تجاوز الأسطر غير المطلوبة، أو اختر **استيراد على أي حال** للمكرر المؤكد، ثم اضغط **فحص مرة أخرى**.","#bkagain"],
    ["Press **Import** and confirm.","اضغط **استيراد** وأكّد.","#bkgo"]
  ],
  tips: [
    ["Duplicates, lines already in the account or repeated in the file, are left out unless you choose otherwise.","المكررات، أي الحركات الموجودة في الحساب أو المكررة في الملف، تُستبعد ما لم تختر غير ذلك."],
    ["Only the CFO can import lines already in the account again, with a reason.","المدير المالي وحده يمكنه استيراد حركات موجودة في الحساب مرة أخرى، مع ذكر السبب."],
    ["Importing makes no payment and matches nothing.","الاستيراد لا يسجل أي دفعة ولا يطابق شيئًا."],
    ["The columns chosen for an account are kept. The next file from the same bank is set up the same way; check it and press **Check the file**.","تُحفظ الأعمدة المختارة لكل حساب. يُضبط الملف التالي من البنك نفسه بالطريقة نفسها؛ راجعه واضغط **فحص الملف**."]
  ],
});
H("bank/imports", "ACCOUNTANT CFO ADMIN", {
  title: ["Import history","سجل الاستيراد"],
  what: ["Past bank statement imports and the lines each one brought in.","عمليات استيراد كشوف البنك السابقة والحركات التي أضافتها كل منها."],
  steps: [
    ["Tap an import in the list to open it.","اضغط عملية استيراد في القائمة لفتحها."],
    ["Read the tiles and the lines that were imported.","اقرأ البطاقات والحركات المستوردة."],
    ["Press **Go and match** to match the new lines.","اضغط **اذهب للمطابقة** لمطابقة الحركات الجديدة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("bank/imports/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Import history","سجل الاستيراد"],
  what: ["Past bank statement imports and the lines each one brought in.","عمليات استيراد كشوف البنك السابقة والحركات التي أضافتها كل منها."],
  steps: [
    ["Tap an import in the list to open it.","اضغط عملية استيراد في القائمة لفتحها."],
    ["Read the tiles and the lines that were imported.","اقرأ البطاقات والحركات المستوردة."],
    ["Press **Go and match** to match the new lines.","اضغط **اذهب للمطابقة** لمطابقة الحركات الجديدة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("bank/reconciliation", "ACCOUNTANT ADMIN", {
  title: ["Bank Reconciliation","مطابقة البنك"],
  what: ["See how a month of the bank statement agrees with our records. Only the CFO closes or reopens a month.","اطّلع على مطابقة شهر من كشف البنك مع سجلاتنا. المدير المالي وحده يغلق الشهر أو يعيد فتحه."],
  steps: [
    ["Choose the bank account and the **Month**.","اختر الحساب البنكي و**الشهر**.","#rf"],
    ["Read **On the statement, still to match** and **Recorded as paid, not on a statement**.","اقرأ **في الكشف وبانتظار المطابقة** و**مسجل كمدفوع وغير موجود في كشف**."],
    ["See the months closed before.","اطّلع على الأشهر المُغلقة سابقًا."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("bank/accounts", "ACCOUNTANT ADMIN", {
  title: ["Bank Accounts","الحسابات البنكية"],
  what: ["See the company bank accounts used for statements. Only the CFO adds or changes them.","اطّلع على حسابات الشركة البنكية المستخدمة للكشوف. المدير المالي وحده يضيفها أو يعدّلها."],
  steps: [
    ["Look through the accounts and their status.","راجع الحسابات وحالتها."],
    ["Check the last 4 digits to know which account is which.","راجع آخر 4 أرقام لتمييز كل حساب."],
    ["Ask the CFO to add an account that is missing.","اطلب من المدير المالي إضافة أي حساب ناقص."]
  ],
  tips: [],
});
H("bank/lines/:id", "ACCOUNTANT", {
  title: ["Bank line","حركة بنكية"],
  what: ["Match one bank statement line to the payments it covers, or set it aside.","طابق حركة بنكية مع المدفوعات التي تغطيها، أو استبعدها."],
  steps: [
    ["Look at the suggested matches and press **Match** on the right one.","راجع المطابقات المقترحة واضغط **مطابقة** على الصحيحة.","#sug"],
    ["An approved payment request is marked paid by the CFO only: it shows here but cannot be matched until then. A request already marked paid can be matched to its line.","طلب الدفع المعتمد يسجّله المدير المالي وحده مدفوعًا: يظهر هنا لكن لا يمكن مطابقته قبل ذلك. ويمكن مطابقة الطلب المسجّل مدفوعًا مع حركته."],
    ["For money in from a customer, press **Match** on the invoice: the money received is recorded and pays that invoice first, then the oldest.","للمبلغ الوارد من عميل، اضغط **مطابقة** على الفاتورة: يُسجّل المبلغ المستلم ويسدد تلك الفاتورة أولًا ثم الأقدم."],
    ["For a due payment, enter the amount; the payment is recorded on the bank line date.","للدفعة المستحقة، أدخل المبلغ؛ وتُسجّل الدفعة بتاريخ الحركة البنكية."],
    ["For an estimate, press **Record the invoice** first.","للمبلغ التقديري، اضغط **تسجيل الفاتورة** أولًا."],
    ["If it is not suggested, search for it, then press **Back to suggestions**.","إذا لم تظهر في المقترحات، ابحث عنها، ثم اضغط **العودة إلى الاقتراحات**.","#sf"],
    ["Press **Set it aside** or **Set the rest aside** with what it was for; **Bring back for matching** undoes it.","اضغط **استبعاده** أو **استبعاد الباقي** مع ذكر الغرض؛ و**إعادة للمطابقة** تتراجع عنها.","#aside"],
    ["Press **Undo the match** with a reason; only the link is removed and the payment stays.","اضغط **إلغاء المطابقة** مع السبب؛ يُزال الربط فقط وتبقى الدفعة."]
  ],
  tips: [
    ["A payment request is matched only to a line of exactly its total, with nothing else matched on the line. A request waiting for the administrator cannot be matched.","يُطابق طلب الدفع فقط مع حركة تساوي إجماليه تمامًا ولا شيء آخر مطابق عليها. ولا يُطابق طلب بانتظار اعتماد مدير النظام."],
    ["Undoing a payment request match keeps the request paid. Undoing a customer match cancels the receipt made from the line.","إلغاء مطابقة طلب الدفع يُبقي الطلب مدفوعًا. وإلغاء مطابقة العميل يُلغي سند القبض المسجّل من الحركة."],
    ["Matches cannot exceed the line amount. In a closed month, the line cannot change.","لا يمكن أن تتجاوز المطابقات مبلغ الحركة. وفي الشهر المُغلق لا يمكن تغيير الحركة."],
    ["Only the CFO can void a line.","المدير المالي وحده يمكنه إلغاء حركة."]
  ],
});
H("pay-dashboard", "ACCOUNTANT CFO ADMIN", {
  title: ["Payments Dashboard","لوحة المدفوعات"],
  what: ["The overall picture of recurring payments: what is coming up, what is overdue and where the money goes.","الصورة العامة للمدفوعات المتكررة: القادم والمتأخر وأين تذهب الأموال."],
  steps: [
    ["Filter by **From**, **To**, **Category**, **Cost center** or who is paid.","صفِّ حسب **من** و**إلى** و**الفئة** و**مركز التكلفة** أو المدفوع له.","#pdf"],
    ["Read the tiles and tap one to open its list.","اقرأ البطاقات واضغط إحداها لفتح قائمتها."],
    ["Check **Coming up** and **Expected and actual**.","راجع **القادم** و**المتوقع والفعلي**."],
    ["Look at the tables by category, cost center, who is paid, fixed or variable, month and week.","راجع الجداول حسب الفئة ومركز التكلفة والمدفوع له والثابت أو المتغير والشهر والأسبوع."],
    ["Check the overdue list and what is due in the next 30 days.","راجع قائمة المتأخر والمستحق خلال 30 يومًا."],
    ["Press **Reports**, **Calendar** or **Alerts**, or **Excel** or **Print / PDF**.","اضغط **التقارير** أو **التقويم** أو **التنبيهات**، أو **إكسل** أو **طباعة / PDF**."]
  ],
  tips: [],
});
H("pay-reports", "ACCOUNTANT CFO ADMIN", {
  title: ["Payment Reports","تقارير المدفوعات"],
  what: ["Weekly and monthly reports of recurring payments, and a comparison between two periods.","تقارير أسبوعية وشهرية للمدفوعات المتكررة، ومقارنة بين فترتين."],
  steps: [
    ["Open **Weekly**, choose **Any day of the week**, or press **The week before** or **The week after**.","افتح **أسبوعي**، واختر **أي يوم من الأسبوع**، أو اضغط **الأسبوع السابق** أو **الأسبوع التالي**."],
    ["Open **Monthly** and choose the **Month**.","افتح **شهري** واختر **الشهر**."],
    ["Open **Compare periods**, choose the two periods or a preset, then **Group by** and the cost centers.","افتح **مقارنة الفترات**، واختر الفترتين أو خيارًا جاهزًا، ثم **تجميع حسب** ومراكز التكلفة.","#prc"],
    ["Press **Show** to see the report.","اضغط **عرض** لرؤية التقرير."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["The administrator sets the first day of the week in **Settings**.","يحدد مدير النظام أول يوم في الأسبوع من **الإعدادات**."]
  ],
});
H("pay-calendar", "ACCOUNTANT CFO ADMIN", {
  title: ["Payment Calendar","تقويم المدفوعات"],
  what: ["A month calendar of recurring payment due dates, with reminders.","تقويم شهري لمواعيد استحقاق المدفوعات المتكررة، مع التذكيرات."],
  steps: [
    ["Read the **Reminders** and press **Seen** on each, or **Mark all as seen**.","اقرأ **التذكيرات** واضغط **تمت المشاهدة** على كل منها، أو **تعليم الكل كمُشاهَد**.","#rem"],
    ["Move with **The month before**, **This month** and **The month after**.","تنقّل بين **الشهر السابق** و**هذا الشهر** و**الشهر التالي**."],
    ["Tap a payment in the calendar to open it.","اضغط دفعة في التقويم لفتحها."],
    ["Press **Calendar file** to add the next 6 months to your own calendar.","اضغط **ملف التقويم** لإضافة الأشهر الستة القادمة إلى تقويمك.","#ics"],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["Seen is saved for each person. Reminders show here and on the Overview screen only; nothing is sent by e-mail, SMS or WhatsApp.","المشاهدة تُحفظ لكل شخص. وتظهر التذكيرات هنا وفي شاشة نظرة عامة فقط؛ ولا يُرسل شيء بالبريد أو الرسائل أو واتساب."]
  ],
});
H("pay-alerts", "ACCOUNTANT CFO ADMIN", {
  title: ["Expense Alerts","تنبيهات المصروفات"],
  what: ["Recurring payments that need a check: late, missing invoices, or unusual amounts.","المدفوعات المتكررة التي تحتاج مراجعة: متأخرة، أو بلا فاتورة، أو بمبالغ غير معتادة."],
  steps: [
    ["Read the two tiles: **From the records** and **Worth a look**.","اقرأ البطاقتين: **من السجلات** و**يستحق المراجعة**."],
    ["Go through each alert, such as **Overdue and not paid**, **Invoice not recorded** or **Higher than usual**.","راجع كل تنبيه، مثل **متأخر وغير مدفوع** أو **الفاتورة غير مسجلة** أو **أعلى من المعتاد**."],
    ["Tap a row to open the due payment and fix it.","اضغط سطرًا لفتح الدفعة المستحقة ومعالجتها."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["From the records means something certain, like a late payment. Worth a look means unusual next to its own history, not wrong.","من السجلات تعني أمرًا مؤكدًا مثل دفعة متأخرة. ويستحق المراجعة تعني أمرًا غير معتاد مقارنة بتاريخه، وليس خطأ بالضرورة."]
  ],
});
H("suppliers-import", "ACCOUNTANT", {
  title: ["Upload Suppliers","رفع الموردين"],
  what: ["Add or complete many suppliers at once from an Excel or CSV file.","أضف موردين كثيرين أو أكمل بياناتهم دفعة واحدة من ملف إكسل أو CSV."],
  steps: [
    ["Press **Download Excel form**. It already has the suppliers in the system.","اضغط **تنزيل نموذج إكسل**. يحتوي على الموردين الموجودين في النظام.","#slform"],
    ["Fill in one supplier on each row; only the name is required.","اكتب موردًا في كل صف؛ الاسم فقط مطلوب."],
    ["Press **Upload Excel** and look at each row: new, will change, no change, or has a problem.","اضغط **رفع Excel** وراجع كل صف: جديد، أو سيتغير، أو بلا تغيير، أو فيه مشكلة."],
    ["If a supplier looks like one already here, choose which one it is, or add it as new.","إذا كان المورد يشبه موردًا موجودًا، فاختر أيهم هو، أو أضفه كمورد جديد."],
    ["Press **Load suppliers**. Nothing is saved before that.","اضغط **تحميل الموردين**. لا يُحفظ شيء قبل ذلك."]
  ],
  tips: [
    ["An empty cell never erases what is saved, and the same file can be uploaded again safely.","الخانة الفارغة لا تمسح المحفوظ، ويمكن رفع الملف نفسه مرة أخرى بأمان."],
    ["Keep the VAT, CR and mobile columns as text in Excel, or it shortens long numbers.","اجعل أعمدة الضريبة والسجل والجوال نصًا في إكسل، وإلا اختصر الأرقام الطويلة."]
  ],
});
H("opening-balances", "ACCOUNTANT", {
  title: ["Supplier Opening Balances","أرصدة الموردين الافتتاحية"],
  what: ["The invoices you still owed when the books started. Load them once, then pay them through Payment Requests.","الفواتير التي كانت مستحقة عليكم عند بدء الدفاتر. تُحمّل مرة واحدة ثم تُدفع من طلبات الدفع."],
  steps: [
    ["Upload the suppliers first, in **Company & Suppliers**.","ارفع الموردين أولًا من **الشركة والموردون**."],
    ["Check the date the balances are as at: the day before the books start.","تحقق من تاريخ الأرصدة: اليوم السابق لبدء الدفاتر.","#odate"],
    ["Press **Download Excel form** and write one unpaid invoice on each row, with what is still owed including VAT.","اضغط **تنزيل نموذج إكسل** واكتب فاتورة غير مدفوعة في كل صف، مع المتبقي المستحق شاملًا الضريبة.","#slform"],
    ["Press **Upload Excel**, check the rows, then press **Load invoices**.","اضغط **رفع Excel** وراجع الصفوف، ثم اضغط **تحميل الفواتير**."],
    ["Or press **Add one invoice** to type one by hand.","أو اضغط **إضافة فاتورة واحدة** لكتابة فاتورة يدويًا.","#oadd"],
    ["Open **Total per supplier** and compare it with your old records.","افتح **الإجمالي لكل مورد** وقارنه بسجلاتك القديمة."]
  ],
  tips: [
    ["Do not also put this amount in an opening journal; the system stops it, so nothing is counted twice.","لا تضع هذا المبلغ أيضًا في قيد افتتاحي؛ يمنعه النظام حتى لا يُحسب شيء مرتين."],
    ["Only deliveries from before the start go here. New deliveries are recorded when they are received.","هنا فقط ما قبل البداية. التوريدات الجديدة تُسجّل عند استلامها."],
    ["An invoice in a payment request cannot be changed or removed.","لا يمكن تغيير فاتورة موجودة في طلب دفع أو حذفها."]
  ],
});
H("supplier-accounts", "ACCOUNTANT CFO ADMIN", {
  title: ["Supplier Accounts","حسابات الموردين"],
  what: ["Every supplier with what we owe them, invoices still to check or to request, and what was paid this year.","كل مورد مع المستحق علينا له، والفواتير المتبقية للتدقيق أو للطلب، والمدفوع هذا العام."],
  steps: [
    ["Read the tiles for the totals across all suppliers.","اقرأ البطاقات لمعرفة الإجماليات لكل الموردين."],
    ["Search for a supplier, or choose **All suppliers** to see those with no activity too.","ابحث عن مورد، أو اختر **كل الموردين** لرؤية من ليس لهم حركة أيضًا.","#saf"],
    ["Tap a supplier to open their account.","اضغط مورّدًا لفتح حسابه."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["**Score** is how the supplier delivered over the last 180 days: on time, in full, at the agreed price, and without returns. Open the supplier and press **Supplier score** to see what is behind it.","**التقييم** يبيّن أداء المورد في التوريد خلال آخر 180 يومًا: في الموعد، وبكامل الكمية، وبالسعر المتفق عليه، ودون مرتجعات. افتح المورد واضغط **تقييم المورد** لمعرفة تفاصيله."],
    ["“We owe” comes from the books and includes VAT. Invoice amounts before a payment request are without VAT.","«المستحق علينا» من الدفاتر ويشمل الضريبة. مبالغ الفواتير قبل طلب الدفع بدون ضريبة."]
  ],
});
H("supplier-accounts/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Supplier account","حساب المورد"],
  what: ["One supplier: what we owe, invoices not paid yet, payment requests, recurring bills and a statement.","مورد واحد: المستحق علينا، والفواتير غير المدفوعة، وطلبات الدفع، والفواتير المتكررة، وكشف الحساب."],
  steps: [
    ["Read the tiles: what we owe now, invoices to check, checked invoices not yet in a request, and requests not paid yet.","اقرأ البطاقات: المستحق علينا الآن، والفواتير للتدقيق، والفواتير المُدققة غير الموجودة في طلب، والطلبات غير المدفوعة."],
    ["Choose **From** and **To** and press **Show** for the statement and the payments in those dates.","اختر **من** و**إلى** واضغط **عرض** لكشف الحساب والمدفوعات في تلك الفترة.","#sacf"],
    ["Tap an invoice, a payment request or a statement line to open it.","اضغط فاتورة أو طلب دفع أو سطرًا من الكشف لفتحه."],
    ["Press **Excel** or **Print / PDF** to send the supplier a copy of the statement.","اضغط **إكسل** أو **طباعة / PDF** لإرسال نسخة من الكشف للمورد."]
  ],
  tips: [
    ["A paid request shows the bank line it was matched to. “Not matched yet” means it is not on an imported bank statement yet.","يظهر للطلب المدفوع الحركة البنكية المطابقة له. و«لم تُطابق بعد» تعني أنه لم يظهر في كشف بنكي مستورد بعد."]
  ],
});
H("maintenance/:id", "ACCOUNTANT", {
  title: ["Maintenance job","أمر عمل الصيانة"],
  what: ["Check the cost and contractor bill of a job before it is paid.","دقّق تكلفة العمل وفاتورة المقاول قبل الدفع."],
  steps: [
    ["Read the **Contractor** and **Work done:** to see what the bill is for.","اقرأ **المقاول** و**العمل المنجز:** لتعرف سبب الفاتورة."],
    ["In **Cost**, fill in or correct the cost and **Contractor invoice no.**, then tap **Save cost**.","في **التكلفة** أدخل أو صحّح التكلفة و**رقم فاتورة المقاول**، ثم اضغط **حفظ التكلفة**.","#cf"],
    ["When the work is done and both are filled in, tap **Mark bill as checked**.","عندما يكون العمل منجزًا والحقلان معبأين، اضغط **تحديد الفاتورة كمُدققة**.","[data-a=\"check\"]"],
    ["Then tap **Add to payment request**, or **Remove check** to undo.","ثم اضغط **إضافة لطلب دفع**، أو **إزالة التدقيق** للتراجع.","[data-a=\"uncheck\"]"],
    ["When the bill is in a payment request, its number shows under **Payment request**.","عندما تدخل الفاتورة في طلب دفع يظهر رقمه تحت **طلب دفع**."],
    ["Tap **Back** to return to where you came from.","اضغط **رجوع** للعودة إلى حيث كنت."]
  ],
  tips: [
    ["Only contractor jobs have a bill to check.","فقط أعمال المقاولين لها فاتورة تحتاج تدقيق."],
    ["A checked bill is locked until you remove the check; a bill in a payment request cannot be changed.","الفاتورة المدققة مقفلة حتى تزيل التدقيق، والفاتورة الموجودة في طلب دفع لا يمكن تعديلها."],
    ["Costs cannot be changed for a month closed at **Month-End**.","لا يمكن تعديل التكلفة في شهر مُقفل في **إقفال الشهر**."]
  ],
});
H("assets/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["One vehicle or piece of equipment","مركبة أو معدة واحدة"],
  what: ["One asset as maintenance and the books both see it: what it was bought for, its depreciation and book value, and everything maintenance has spent on it.","أصل واحد كما تراه الصيانة والدفاتر معًا: سعر شرائه وإهلاكه وقيمته الدفترية، وكل ما صرفته الصيانة عليه."],
  steps: [
    ["**In the books (Fixed Assets)** shows its record: **Bought for**, **Depreciated so far**, **Book value** and **Each month**. Tap it to open the fixed asset.","يعرض **في الدفاتر (الأصول الثابتة)** سجله: **سعر الشراء** و**المُهلَك حتى الآن** و**القيمة الدفترية** و**كل شهر**. اضغطه لفتح الأصل الثابت."],
    ["Below it, **Cost of owning it so far** adds maintenance to the purchase price, and **Maintenance as a share of the cost** shows when repairs cost more than they are worth.","وتحته تجمع **تكلفة امتلاكه حتى الآن** الصيانة مع سعر الشراء، وتبيّن **الصيانة كنسبة من التكلفة** متى تصبح الإصلاحات أغلى من قيمتها."],
    ["**Maintenance spent by year** and **Jobs** show where the maintenance money went.","يبيّن **ما صُرف على الصيانة حسب السنة** و**الأعمال** أين ذهب مال الصيانة."]
  ],
  tips: [
    ["If it says **Not in Fixed Assets**, accounts can add it under **Fixed Assets** and choose this record as its **Maintenance record**.","إذا ظهر **غير مسجلة في الأصول الثابتة** يمكن للحسابات إضافته في **الأصول الثابتة** واختيار هذا السجل **سجلًا للصيانة**."],
    ["A warning appears when maintenance retired it but the books still depreciate it: record it as **Sold or written off** under Fixed Assets.","يظهر تنبيه عندما تستبعده الصيانة بينما ما زالت الدفاتر تحسب إهلاكه: سجّله **بيع أو شطب** في الأصول الثابتة."]
  ],
});
H("asset-register", "ACCOUNTANT CFO ADMIN", {
  title: ["Asset Register","سجل الأصول"],
  what: ["Every vehicle and piece of equipment with where it is, its state, what it was bought for, its depreciation and book value, and what maintenance has spent on it.","كل مركبة ومعدة مع مكانها وحالتها وسعر شرائها وإهلاكها وقيمتها الدفترية وما صرفته الصيانة عليها."],
  steps: [
    ["The tiles give the totals: **Book value**, **Bought for**, **Depreciated so far** and **Maintenance spent** (SAR).","تعرض المربعات الإجماليات: **القيمة الدفترية** و**سعر الشراء** و**المُهلَك حتى الآن** و**ما صُرف على الصيانة** (ريال).",".tiles"],
    ["**In use** lists what is not retired, **To look at** what needs checking, and **Retired** what maintenance no longer uses.","يعرض **مستخدم** ما لم يُستبعد، و**للمراجعة** ما يحتاج تدقيقًا، و**مستبعدة** ما لم تعد الصيانة تستخدمه.",".seg"],
    ["Under **To look at**, fix each flag: **Not in Fixed Assets** (add it under Fixed Assets if it should be depreciated), **Retired, still in the books** (record it as sold or written off), **Sold in the books, still in use** (ask maintenance).","في **للمراجعة** عالج كل تنبيه: **غير مسجلة في الأصول الثابتة** (أضفها في الأصول الثابتة إن كانت تُهلك)، و**مستبعدة لكنها ما زالت في الدفاتر** (سجّلها بيعًا أو شطبًا)، و**مباعة في الدفاتر لكنها ما زالت مستخدمة** (اسأل الصيانة)."],
    ["**Cost of owning it so far** is the purchase price plus maintenance. Tap a row to see the asset with its jobs and depreciation.","**تكلفة امتلاكه حتى الآن** هي سعر الشراء مع الصيانة. اضغط على أي سطر لرؤية الأصل بأعماله وإهلاكه."],
    ["**Excel** downloads the register and the fixed assets that have no maintenance record.","يُنزّل **إكسل** السجل والأصول الثابتة التي ليس لها سجل صيانة."]
  ],
  tips: [
    ["**In Fixed Assets with no maintenance record**: furniture and fit-out need none. For equipment and vehicles, choose their maintenance record under Fixed Assets so their repairs show here.","**في الأصول الثابتة بدون سجل صيانة**: الأثاث والتجهيزات لا تحتاج سجلًا. أما المعدات والمركبات فاختر سجل صيانتها في الأصول الثابتة لتظهر إصلاحاتها هنا."],
    ["Small equipment that is charged as an expense, not depreciated, will always show **Not in Fixed Assets**. That is fine.","المعدات الصغيرة التي تُحمَّل مصروفًا ولا تُهلك ستظهر دائمًا **غير مسجلة في الأصول الثابتة**، ولا بأس بذلك."]
  ],
});
H("maint-costs", "CFO ACCOUNTANT", {
  title: ["Maintenance Costs","تكاليف الصيانة"],
  what: ["What finished maintenance jobs cost in a period, excluding VAT.","تكلفة أوامر عمل الصيانة المنجزة خلال فترة، بدون الضريبة."],
  steps: [
    ["Pick **From** and **To** dates and tap **Show**; the screen opens on the current month.","اختر تاريخي **من** و**إلى** ثم اضغط **عرض**، وتفتح الشاشة على الشهر الحالي.","#mcf"],
    ["Read **Total**, **Contractors**, **Own technicians** and **Jobs finished**.","اقرأ **الإجمالي** و**المقاولون** و**الفنيون الداخليون** و**أوامر العمل المنجزة**.",".summary"],
    ["Compare spending **By type**, **By place**, **By contractor** and **By vehicle / equipment**.","قارن الإنفاق **حسب النوع** و**حسب المكان** و**حسب المقاول** و**حسب المركبة / المعدة**."],
    ["Tap a row under **Jobs** to see that job.","اضغط على أي سطر تحت **أوامر العمل** لعرض أمر العمل."],
    ["Tap **Excel** or **Print / PDF** to share the report.","اضغط **إكسل** أو **طباعة / PDF** لمشاركة التقرير.","[data-xlsx]"]
  ],
  tips: [
    ["A warning shows when finished jobs have no cost yet; the maintenance supervisor or the accountant enters it on the job.","يظهر تنبيه عندما تكون هناك أعمال منجزة بلا تكلفة، ويُدخلها مشرف الصيانة أو المحاسب داخل العمل."],
    ["A job counts in the period of the day it was marked done.","يُحسب العمل في الفترة التي حُدد فيها كمنجز."]
  ],
});
H("maint-bills", "ACCOUNTANT", {
  title: ["Maintenance Bills","فواتير الصيانة"],
  what: ["Contractor bills from maintenance jobs: check each one, then add it to a payment request.","فواتير المقاولين من أوامر عمل الصيانة: دقّق كل فاتورة ثم أضفها إلى طلب دفع."],
  steps: [
    ["Start with **Needs checking**, which holds bills marked **Needs invoice no.** or **To check**.","ابدأ بـ **تحتاج تدقيقًا**، وفيها الفواتير المعلّمة **تحتاج رقم فاتورة** أو **للتدقيق**.",".seg"],
    ["Tap a row to open the job, add a missing invoice number or correct the cost, and tap **Mark bill as checked**.","اضغط على السطر لفتح العمل، وأضف رقم الفاتورة الناقص أو صحّح التكلفة، ثم اضغط **تحديد الفاتورة كمُدققة**."],
    ["Then tap **Add to payment request**, or start a new payment request for the contractor and tick the checked bills.","ثم اضغط **إضافة لطلب دفع**، أو ابدأ طلب دفع جديدًا للمقاول وحدّد الفواتير المدققة."],
    ["Follow bills under **Checked**, **In payment request** and **Paid**; **All** shows every bill.","تابع الفواتير في **مُدققة** و**في طلب دفع** و**مدفوعة**، ويعرض **الكل** جميع الفواتير."],
    ["Tap **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة.","[data-xlsx]"]
  ],
  tips: [
    ["The bell tells you when a contractor bill is ready to check.","يخبرك الجرس عندما تصبح فاتورة مقاول جاهزة للتدقيق."],
    ["A bill appears once a cost is entered on a contractor job.","تظهر الفاتورة بمجرد إدخال تكلفة على عمل له مقاول."],
    ["It stays **Needs invoice no.** until it has an invoice number and the work is done.","تبقى **تحتاج رقم فاتورة** حتى يُدخل رقم الفاتورة ويُنجز العمل."],
    ["Only checked bills can go into a payment request.","لا يدخل طلب الدفع إلا الفواتير المدققة."]
  ],
});
H("books", "ACCOUNTANT CFO ADMIN", {
  title: ["Books Dashboard","لوحة الدفاتر"],
  what: ["The company in numbers, from the books: cash, what customers owe, what we owe suppliers, VAT, stock, assets and the result of each month.","الشركة بالأرقام من الدفاتر: النقد، وما يدين به العملاء، وما ندين به للموردين، والضريبة، والمخزون، والأصول، ونتيجة كل شهر."],
  steps: [
    ["Nothing has to be entered: every delivery, branch order, count, payment, bank line, petty cash record, customer invoice and asset is booked by itself.","لا يلزم إدخال شيء: كل توريد وطلب فرع وجرد ودفعة وحركة بنكية وعهدة نقدية وفاتورة عميل وأصل يُقيَّد تلقائيًا."],
    ["Press a tile to open the statement or list behind it.","اضغط أي مربع لفتح القائمة أو الكشف الذي خلفه."],
    ["In **The last 12 months**, point at a month in the chart (or tap it on a phone) to see its income, costs and result; click it (or tap again) to open that month's Profit & Loss.","في **آخر 12 شهرًا**، أشر إلى شهر في الرسم (أو اضغطه على الجوال) لترى إيراداته وتكاليفه ونتيجته؛ واضغطه (أو اضغط مرة ثانية) لفتح الأرباح والخسائر لذلك الشهر.","#bk-trend"],
    ["Tiles lit in red need attention: journals waiting, petty cash waiting, payments the books cannot tie to a bank, and the books check of last month.","المربعات المضاءة بالأحمر تحتاج انتباهًا: قيود بانتظار الاعتماد، وعهدة بانتظار الترحيل، ومدفوعات لم تُربط ببنك، وفحص دفاتر الشهر الماضي."],
    ["**Bring the books up to date** books the latest records at once (the system also does it every hour).","زر **تحديث الدفاتر الآن** يقيّد آخر السجلات فورًا (والنظام يفعل ذلك كل ساعة أيضًا).","#bk-refresh"]
  ],
  tips: [
    ["Restaurant sales are not in the books yet: they will come from the tills (LazyWait) once that link is set up.","مبيعات المطاعم ليست في الدفاتر بعد: ستأتي من أجهزة الكاشير (ليزي ويت) عند إعداد الربط."],
    ["Closed months never change. Anything changed later is booked as a correction in the first open month.","الأشهر المقفلة لا تتغير أبدًا. وأي تعديل لاحق يُقيَّد كتصحيح في أول شهر مفتوح."]
  ],
});
H("balance-sheet", "ACCOUNTANT CFO ADMIN", {
  title: ["Balance Sheet","قائمة المركز المالي"],
  what: ["What the company owns, what it owes and the owners’ equity on any date.","ما تملكه الشركة وما عليها وحقوق الملاك في أي تاريخ."],
  steps: [
    ["Choose the date in **On**; add a second date in **Compare with** to see two columns side by side.","اختر التاريخ في **في تاريخ**؛ وأضف تاريخًا ثانيًا في **مقارنة مع** لرؤية عمودين جنبًا إلى جنب."],
    ["Press an account to see every entry behind its balance.","اضغط أي حساب لرؤية كل القيود خلف رصيده."],
    ["The result of the year so far appears under equity until the year is closed.","نتيجة السنة حتى الآن تظهر ضمن حقوق الملكية إلى أن تُقفل السنة."],
    ["Use **Excel** or **Print / PDF** to send it.","استخدم **إكسل** أو **طباعة / PDF** لإرساله."]
  ],
  tips: [
    ["Amounts in brackets are negative (for example money paid from a bank the books do not know yet).","المبالغ بين قوسين سالبة (مثل مبالغ دُفعت من بنك لا تعرفه الدفاتر بعد)."]
  ],
});
H("profit-loss", "ACCOUNTANT CFO ADMIN", {
  title: ["Profit & Loss","الأرباح والخسائر"],
  what: ["Income, cost of sales and expenses for any period, for the whole company or one branch.","الإيرادات وتكلفة المبيعات والمصروفات لأي فترة، للشركة كلها أو لفرع واحد."],
  steps: [
    ["Choose **From** and **To**.","اختر **من** و**إلى**."],
    ["In **Show**, pick one column, a column per month or a column per branch. Month by month and branch by branch also draw a chart: point at a column for its numbers, click it to open that month or branch.","في **العرض**، اختر عمودًا واحدًا أو عمودًا لكل شهر أو عمودًا لكل فرع. وعرض شهر بشهر أو فرع بفرع يرسم أيضًا رسمًا بيانيًا: أشر إلى عمود لترى أرقامه، واضغطه لفتح ذلك الشهر أو الفرع."],
    ["In **Compare with**, pick the previous period or the same period last year to see the change.","في **مقارنة مع**، اختر الفترة السابقة أو نفس الفترة من العام الماضي لرؤية الفرق."],
    ["Press an account to see the entries behind it.","اضغط أي حساب لرؤية القيود خلفه."]
  ],
  tips: [
    ["Until the till sales are linked, the result shows costs and expenses only and will look like a loss.","إلى أن تُربط مبيعات الكاشير، تُظهر النتيجة التكاليف والمصروفات فقط وستبدو خسارة."]
  ],
});
H("cash-flow", "ACCOUNTANT CFO ADMIN", {
  title: ["Cash Flow","التدفقات النقدية"],
  what: ["Where the money in the banks and cash boxes came from and where it went, in a period.","من أين جاءت الأموال في البنوك والصناديق وإلى أين ذهبت خلال فترة."],
  steps: [
    ["Choose **From** and **To**.","اختر **من** و**إلى**."],
    ["Read it top to bottom: money from day-to-day work, from buying or selling equipment, and from the owners or loans.","اقرأه من الأعلى للأسفل: أموال العمل اليومي، وشراء أو بيع المعدات، والملاك أو القروض."],
    ["The last table shows each bank and cash account at the start and the end.","الجدول الأخير يُظهر كل حساب بنكي ونقدي في البداية والنهاية."]
  ],
  tips: [],
});
H("trial-balance", "ACCOUNTANT CFO ADMIN", {
  title: ["Trial Balance","ميزان المراجعة"],
  what: ["Every account with its opening balance, debits, credits and closing balance. Debits always equal credits.","كل الحسابات برصيدها الافتتاحي والمدين والدائن والرصيد الختامي. المدين يساوي الدائن دائمًا."],
  steps: [
    ["Choose **From** and **To**.","اختر **من** و**إلى**."],
    ["Press an account to open its account statement.","اضغط أي حساب لفتح كشف حسابه."],
    ["Use **Excel** to give it to the auditor.","استخدم **إكسل** لتسليمه للمراجع الخارجي."]
  ],
  tips: [],
});
H("gl-account", "ACCOUNTANT CFO ADMIN", {
  title: ["Account statement","كشف الحساب"],
  what: ["Every entry in one account, with the running balance.","كل القيود في حساب واحد مع الرصيد المتراكم."],
  steps: [
    ["Choose the period, and a branch if you want one branch only.","اختر الفترة، وفرعًا إن أردت فرعًا واحدًا فقط."],
    ["Press a line to open the entry and the record it came from.","اضغط أي سطر لفتح القيد والسجل الذي جاء منه."]
  ],
  tips: [],
});
H("gl-journal", "ACCOUNTANT CFO ADMIN", {
  title: ["General Journal","دفتر اليومية العام"],
  what: ["Every entry in the books, newest first: automatic ones, manual journals and opening balances.","كل القيود في الدفاتر، الأحدث أولًا: التلقائية والقيود اليدوية والأرصدة الافتتاحية."],
  steps: [
    ["Filter by period, kind or words.","صفِّ حسب الفترة أو النوع أو الكلمات."],
    ["Press an entry to see its lines.","اضغط أي قيد لرؤية سطوره."],
    ["**Export all lines** gives every line of the period in one Excel file, for the auditor or another system.","زر **تصدير كل السطور** يعطيك كل سطور الفترة في ملف إكسل واحد، للمراجع أو لنظام آخر."]
  ],
  tips: [],
});
H("gl-entry/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Entry","القيد"],
  what: ["The lines of one entry, with the branch, cost center and supplier or customer of each line.","سطور قيد واحد، مع الفرع ومركز التكلفة والمورد أو العميل لكل سطر."],
  steps: [
    ["Press **Open the record** to go to the delivery, payment or invoice it came from.","اضغط **فتح السجل** للذهاب إلى التوريد أو الدفعة أو الفاتورة التي جاء منها."]
  ],
  tips: [
    ["Automatic entries cannot be edited: change the record they came from and the books follow.","القيود التلقائية لا تُعدَّل: عدّل السجل الذي جاءت منه وستتبعه الدفاتر."]
  ],
});
H("branch-results", "ACCOUNTANT CFO ADMIN", {
  title: ["Branch Results","نتائج الفروع"],
  what: ["What each branch costs in a period: food sent, shelf stock change, waste, short deliveries, maintenance, depreciation and other costs.","تكلفة كل فرع خلال فترة: البضاعة المرسلة، وتغيّر مخزون الرف، والهدر، والنقص في التوريد، والصيانة، والإهلاك، والتكاليف الأخرى."],
  steps: [
    ["Choose **From** and **To**.","اختر **من** و**إلى**."],
    ["Press a branch to open its own Profit & Loss.","اضغط فرعًا لفتح قائمة الأرباح والخسائر الخاصة به."],
    ["The bars at the top rank the branches by total cost; point at one to see what its costs are made of.","الأشرطة في الأعلى ترتّب الفروع حسب إجمالي التكلفة؛ أشر إلى أحدها لترى مكوّنات تكاليفه.","#br-viz"]
  ],
  tips: [
    ["Short deliveries caused by loading or the driver are not a cost of the branch: they are in the line without a branch.","النواقص بسبب التحميل أو السائق ليست من تكلفة الفرع: تظهر في السطر الذي لا يخص فرعًا."],
    ["Food cost % appears once the branch sales come from the tills.","نسبة تكلفة الطعام تظهر عندما تأتي مبيعات الفرع من الكاشير."]
  ],
});
H("profit-plan", "ACCOUNTANT ADMIN", {
  title: ["Profit Plan","خطة الأرباح"],
  what: ["The budget of each income and expense account by month, next to what really happened.","ميزانية كل حساب إيرادات ومصروفات لكل شهر، بجانب ما حدث فعلًا."],
  steps: [
    ["Choose the year, and a branch or the whole company.","اختر السنة، وفرعًا أو الشركة كلها."],
    ["In each month you see the actual amount, the budget in grey and the difference (green is better than planned).","في كل شهر ترى المبلغ الفعلي، والميزانية بالرمادي، والفرق (الأخضر أفضل من المخطط)."]
  ],
  tips: [
    ["Only the CFO sets the profit plan. The spending limits by area are in **Budgets**.","المدير المالي وحده يحدد خطة الأرباح. أما حدود الصرف لكل قسم فهي في **الميزانيات**."]
  ],
});
H("parties", "ACCOUNTANT CFO ADMIN", {
  title: ["Supplier & Customer Balances","أرصدة الموردين والعملاء"],
  what: ["What the company owes each supplier and what each customer owes, from the books, on any date.","ما تدين به الشركة لكل مورد وما يدين به كل عميل، من الدفاتر، في أي تاريخ."],
  steps: [
    ["Choose the date in **On**.","اختر التاريخ في **في تاريخ**."],
    ["Press a name to see its account: deliveries, VAT, payments, invoices and money received.","اضغط أي اسم لرؤية حسابه: التوريدات والضريبة والمدفوعات والفواتير والمبالغ المستلمة."]
  ],
  tips: [
    ["Use it with **Statement Check** to agree a supplier’s statement.","استخدمه مع **مطابقة كشف الحساب** لمطابقة كشف المورد."]
  ],
});
H("party", "ACCOUNTANT CFO ADMIN", {
  title: ["Supplier or customer account","حساب المورد أو العميل"],
  what: ["Every entry with this supplier or customer, with the running balance.","كل القيود مع هذا المورد أو العميل، مع الرصيد المتراكم."],
  steps: [
    ["Choose the period and press **Show**.","اختر الفترة واضغط **عرض**."],
    ["A balance in brackets is owed by us; without brackets it is owed to us.","الرصيد بين قوسين مستحق علينا؛ وبدون أقواس مستحق لنا."]
  ],
  tips: [],
});
H("journals", "ACCOUNTANT", {
  title: ["Manual Journals","القيود اليدوية"],
  what: ["Entries the system cannot make by itself: accruals, prepayments, zakat, opening balances, corrections.","القيود التي لا يستطيع النظام إنشاءها بنفسه: المستحقات والمدفوعات مقدمًا والزكاة والأرصدة الافتتاحية والتصحيحات."],
  steps: [
    ["Press **New journal**, choose the date and say what it is for.","اضغط **قيد جديد**، واختر التاريخ واكتب الغرض منه."],
    ["Add the lines: account, debit or credit, and the branch or cost center if it belongs to one.","أضف السطور: الحساب، مدين أو دائن، والفرع أو مركز التكلفة إن كان يخصه."],
    ["When debits equal credits, send it. The CFO posts it or returns it to you.","عندما يتساوى المدين والدائن، أرسله. المدير المالي يرحّله أو يعيده إليك."],
    ["You can withdraw a journal while it is waiting.","يمكنك سحب القيد ما دام بانتظار الاعتماد."]
  ],
  tips: [
    ["Opening balances: choose **Opening balance** as the kind, so they are kept apart from day-to-day journals.","الأرصدة الافتتاحية: اختر **رصيد افتتاحي** كنوع للقيد، لتبقى منفصلة عن القيود اليومية."]
  ],
});
H("journals/new", "ACCOUNTANT CFO", {
  title: ["New journal","قيد جديد"],
  what: ["Write a journal: at least two lines, debits equal to credits.","اكتب قيدًا: سطران على الأقل، والمدين يساوي الدائن."],
  steps: [
    ["Choose the kind, the date and say what it is for.","اختر النوع والتاريخ واكتب الغرض منه."],
    ["For each line choose the account and type the debit or the credit.","لكل سطر اختر الحساب واكتب المدين أو الدائن."],
    ["The totals at the bottom must be equal before you can save.","يجب أن يتساوى المجموعان في الأسفل قبل الحفظ."]
  ],
  tips: [
    ["A date in a closed month is refused: closed months never change.","التاريخ في شهر مقفل مرفوض: الأشهر المقفلة لا تتغير."]
  ],
});
H("journals/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Journal","القيد اليدوي"],
  what: ["One manual journal, its lines and what happened to it.","قيد يدوي واحد وسطوره وما حدث له."],
  steps: [
    ["The buttons at the top show what you can do now: post, return, withdraw or reverse.","الأزرار في الأعلى تُظهر ما يمكنك فعله الآن: ترحيل أو إعادة أو سحب أو عكس."]
  ],
  tips: [],
});
H("petty", "ACCOUNTANT", {
  title: ["Petty Cash","العهدة النقدية"],
  what: ["The cash boxes at head office: top-ups, spending with receipts, counts and money taken back. Branches keep no petty cash.","صناديق النقد في المكتب الرئيسي: التعبئة، والصرف بالإيصالات، والجرد، وسحب المبالغ. لا تحتفظ الفروع بعهدة نقدية."],
  steps: [
    ["Press **New box** once for each office that keeps cash; set its usual amount and the reminder level.","اضغط **صندوق جديد** مرة لكل مكتب يحتفظ بنقد؛ وحدد مبلغه المعتاد وحد التذكير.","#pc-box"],
    ["Press **Record spending** with the receipt. Up to the second-person amount (shown at the top; SAR 500 unless the CFO changes it) it is posted at once; above it, it waits under **Waiting for a second person** for another accountant or the CFO to post it, never the one who recorded it.","اضغط **تسجيل صرف** مع الإيصال. حتى مبلغ الشخص الثاني (يظهر في الأعلى؛ 500 ريال ما لم يغيّره المدير المالي) يُرحَّل فورًا، وفوقه ينتظر تحت **بانتظار شخص ثانٍ** محاسبًا آخر أو المدير المالي لترحيله، ولا يستطيع من سجّله ترحيله.","#pc-spend"],
    ["Press **Top up** to put money back into a box from a bank or cash account.","اضغط **تعبئة** لإعادة المال إلى الصندوق من حساب بنكي أو نقدي.","#pc-top"],
    ["Press **Count the box** and enter the cash counted: any shortage or extra is booked by itself.","اضغط **جرد الصندوق** وأدخل النقد المعدود: أي عجز أو زيادة يُقيَّد تلقائيًا.","#pc-count"]
  ],
  tips: [
    ["Nothing is deleted. A mistake is cancelled with a reason.","لا يُحذف شيء. الخطأ يُلغى مع ذكر السبب."],
    ["You get a reminder when a box falls below its reminder level.","يصلك تذكير عندما ينخفض الصندوق تحت حد التذكير."]
  ],
});
H("receivables", "ACCOUNTANT", {
  title: ["Customers","العملاء"],
  what: ["Companies you invoice (catering, events, corporate meals), their invoices, the money they pay and who is late.","الشركات التي تصدر لها فواتير (التموين، المناسبات، وجبات الشركات)، وفواتيرها، وما تدفعه، ومن تأخر في السداد."],
  steps: [
    ["Press **New customer** and enter the name (also in Arabic), VAT number, national address and days to pay.","اضغط **عميل جديد** وأدخل الاسم (وبالعربية أيضًا) والرقم الضريبي والعنوان الوطني ومدة السداد.","#c-new"],
    ["Press **New invoice** to record an invoice.","اضغط **فاتورة جديدة** لتسجيل فاتورة."],
    ["When a customer pays, press **Money received**: it is set against the oldest open invoices by itself.","عندما يدفع العميل، اضغط **مبلغ مستلم**: يُخصم من أقدم الفواتير المفتوحة تلقائيًا.","#r-new"],
    ["Open **Aging** to see who is late and by how much.","افتح **أعمار الديون** لترى من تأخر وبكم."]
  ],
  tips: [
    ["You get a reminder when an invoice becomes overdue, and every week after.","يصلك تذكير عندما تتأخر فاتورة، ثم كل أسبوع بعد ذلك."],
    ["Once the invoices to companies are linked to ZATCA (**Branch POS**, **ZATCA**), each one is sent to ZATCA by itself. Give it to the customer after ZATCA has accepted it. Until then, make the official e-invoice in the e-invoicing system and keep its number on the invoice.","بعد ربط فواتير الشركات بهيئة الزكاة (**نقاط البيع في الفروع** ثم **هيئة الزكاة**) تُرسل كل فاتورة إلى الهيئة تلقائيًا. سلّمها للعميل بعد أن تقبلها الهيئة. وقبل الربط أصدر الفاتورة الرسمية من نظام الفوترة الإلكترونية واحفظ رقمها على الفاتورة."],
    ["**Tax details missing** beside a customer: ZATCA would refuse its invoice. Press the edit button and complete the details.","**بيانات ضريبية ناقصة** بجانب العميل: سترفض هيئة الزكاة فاتورته. اضغط زر التعديل وأكمل البيانات."]
  ],
});
H("direct-sales", "ACCOUNTANT CFO ADMIN", {
  title: ["Direct Sales","المبيعات المباشرة"],
  what: ["Goods the warehouse or factory sells straight to a customer, from the sale to its invoice.","بضاعة يبيعها المستودع أو المصنع إلى العميل مباشرة، من البيع حتى فاتورته."],
  steps: [
    ["**Not invoiced yet** shows sales that need the CFO to approve a price, or accounts to issue the invoice.","**لم تصدر فاتورتها** تعرض المبيعات التي تحتاج موافقة المدير المالي على السعر، أو إصدار الحسابات للفاتورة.",".seg"],
    ["Press a sale to open it.","اضغط على البيع لفتحه."]
  ],
  tips: [
    ["Only a warehouse or factory manager records a sale. Accounts add new customers in **Customers**.","مدير المستودع أو المصنع فقط يسجّل البيع. وتضيف الحسابات العملاء الجدد في **العملاء**."]
  ],
});
H("direct-sales/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["One sale","بيع واحد"],
  what: ["What is sold, the price against the list price and the cost, and what the customer already owes.","ما يُباع، والسعر مقارنة بسعر القائمة والتكلفة، وما على العميل حاليًا."],
  steps: [
    ["The CFO presses **Approve price** or **Reject price** when a price is not the list price.","يضغط المدير المالي **الموافقة على السعر** أو **رفض السعر** عندما يختلف السعر عن القائمة."],
    ["Accounts press **Issue invoice** (over the customer’s credit limit, only the CFO can). The stock, the cost and what the customer owes change at once.","تضغط الحسابات **إصدار الفاتورة** (وإن تجاوز حد ائتمان العميل فالمدير المالي وحده). يتغير المخزون والتكلفة والمستحق على العميل في الوقت نفسه."],
    ["Goods came back? Open the invoice and press **Return goods**.","عادت بضاعة؟ افتح الفاتورة واضغط **إرجاع بضاعة**."]
  ],
  tips: [
    ["When the invoices to companies are linked to ZATCA, the tax invoice goes there by itself. Otherwise make it in the e-invoicing system and keep its number on the invoice.","عند ربط فواتير الشركات بهيئة الزكاة تُرسل الفاتورة الضريبية إليها تلقائيًا. وإلا فأصدرها من نظام الفوترة الإلكترونية واحفظ رقمها على الفاتورة."],
    ["If the CFO cancels the invoice, the goods go back into stock by themselves.","إذا ألغى المدير المالي الفاتورة تعود البضاعة إلى المخزون تلقائيًا."]
  ],
});
H("selling-prices", "ACCOUNTANT ADMIN", {
  title: ["Selling Prices","أسعار البيع"],
  what: ["The price list the CFO sets for goods sold from the warehouse or factory, before VAT.","قائمة الأسعار التي يحددها المدير المالي للبضاعة المبيعة من المستودع أو المصنع، قبل الضريبة."],
  steps: [
    ["Filter by warehouse or factory, or search for an item.","صفِّ حسب المستودع أو المصنع، أو ابحث عن صنف.","#spf"],
    ["**History** shows every price an item had and who set it.","يعرض **السجل** كل أسعار الصنف ومن حددها."]
  ],
  tips: [],
});
H("customers/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Statement of account","كشف حساب العميل"],
  what: ["A customer’s invoices, credit notes and payments with the running balance — ready to print and send.","فواتير العميل وإشعارات الدائن والمدفوعات مع الرصيد المتراكم — جاهز للطباعة والإرسال."],
  steps: [
    ["Choose the period and press **Show**.","اختر الفترة واضغط **عرض**."],
    ["Press **Print / PDF** to send it to the customer.","اضغط **طباعة / PDF** لإرساله إلى العميل."]
  ],
  tips: [],
});
H("cust-invoices/new", "ACCOUNTANT", {
  title: ["New customer invoice","فاتورة عميل جديدة"],
  what: ["Record an invoice to a customer. Prices are before VAT; VAT is added on the sum of the lines.","سجّل فاتورة لعميل. الأسعار قبل الضريبة؛ وتُحسب الضريبة على مجموع البنود."],
  steps: [
    ["Choose the customer, the date and the branch if the work was done by a branch.","اختر العميل والتاريخ والفرع إن كان العمل من فرع."],
    ["Leave the due date empty to use the customer’s days to pay.","اترك تاريخ الاستحقاق فارغًا لاستخدام مدة السداد الخاصة بالعميل."],
    ["Add the lines and check the totals, then press **Save invoice**.","أضف السطور وراجع المجاميع، ثم اضغط **حفظ الفاتورة**."]
  ],
  tips: [
    ["If the invoice takes the customer over their credit limit, it is stopped and the CFO is told: only the CFO can issue it.","إذا تجاوزت الفاتورة بالعميل حد ائتمانه تُوقف ويُبلَّغ المدير المالي: وهو وحده من يصدرها."],
    ["If the ERP says ZATCA needs more details of the customer, press **Add the details**. The lines you typed stay.","إذا ظهر أن هيئة الزكاة تحتاج إلى بيانات أكثر للعميل، اضغط **أضف البيانات**. تبقى البنود التي كتبتها."],
    ["When the official e-invoice is made in the e-invoicing system, enter its number so both records can be matched.","عندما تصدر الفاتورة الرسمية من نظام الفوترة الإلكترونية، أدخل رقمها لتتم مطابقة السجلين."]
  ],
});
H("cust-invoices/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Customer invoice","فاتورة العميل"],
  what: ["One invoice or credit note, what was paid against it and what is still owed.","فاتورة أو إشعار دائن واحد، وما دُفع مقابله وما زال مستحقًا."],
  steps: [
    ["Accounts press **Credit note** to lower what is owed (returns, discounts).","يضغط المحاسب **إشعار دائن** لتخفيض المستحق (المرتجعات والخصومات)."],
    ["Press **Print / PDF** for a copy.","اضغط **طباعة / PDF** للحصول على نسخة."]
  ],
  tips: [
    ["Only the CFO cancels an invoice, and only when nothing has been paid or credited on it.","المدير المالي وحده يلغي الفاتورة، وفقط إن لم يُدفع أو يُخصم منها شيء."]
  ],
});
H("fixed-assets", "ACCOUNTANT", {
  title: ["Fixed Assets","الأصول الثابتة"],
  what: ["Equipment, vehicles and fit-out the company owns. Depreciation is booked at the end of every month by itself.","المعدات والمركبات والتجهيزات التي تملكها الشركة. ويُقيَّد الإهلاك في نهاية كل شهر تلقائيًا."],
  steps: [
    ["Press **New asset**: name, kind, where it is, the date it went into use, cost, VAT and useful life in months.","اضغط **أصل جديد**: الاسم والنوع والمكان وتاريخ بدء الاستخدام والتكلفة والضريبة والعمر الإنتاجي بالأشهر.","#fa-new"],
    ["Say how it was paid for: on credit from a supplier, paid from a bank, or already owned when the books started.","حدّد طريقة الدفع: آجل من مورد، أو مدفوع من بنك، أو مملوك قبل بدء الدفاتر."],
    ["When it is sold or thrown away, open it and press **Sold or written off**.","عند بيعه أو التخلص منه، افتحه واضغط **بيع أو شطب**."]
  ],
  tips: [
    ["Nothing is assumed: the useful life is always what you enter.","لا يُفترض شيء: العمر الإنتاجي هو دائمًا ما تدخله أنت."]
  ],
});
H("fixed-assets/:id", "ACCOUNTANT CFO ADMIN", {
  title: ["Fixed asset","الأصل الثابت"],
  what: ["One asset: what it cost, how much is depreciated, its book value and the full depreciation plan.","أصل واحد: تكلفته، وما أُهلك منه، وقيمته الدفترية، وخطة الإهلاك كاملة."],
  steps: [
    ["Grey months are still to come; **Booked** months are in the books.","الأشهر الرمادية لم تأتِ بعد؛ والأشهر المكتوب عليها **مُقيَّد** موجودة في الدفاتر."],
    ["Accounts can **Change** it or record it as **Sold or written off**; the gain or loss is booked by itself.","يمكن للمحاسب **تعديله** أو تسجيله **بيع أو شطب**؛ ويُقيَّد الربح أو الخسارة تلقائيًا."],
    ["For equipment and vehicles, the **Maintenance record** opens the asset with its repairs and status; see all of them in the **Asset Register**.","للمعدات والمركبات يفتح **سجل الصيانة** الأصل بإصلاحاته وحالته؛ وتراها كلها في **سجل الأصول**."]
  ],
  tips: [],
});
H("vat", "ACCOUNTANT ADMIN", {
  title: ["VAT Return","إقرار ضريبة القيمة المضافة"],
  what: ["The VAT return worked out from the books, box by box, with every document behind it.","إقرار ضريبة القيمة المضافة محسوبًا من الدفاتر، خانة بخانة، مع كل مستند خلفه."],
  steps: [
    ["Choose the period and check the figures and the documents.","اختر الفترة وراجع الأرقام والمستندات."],
    ["Press a document to open its entry in the books.","اضغط أي مستند لفتح قيده في الدفاتر."]
  ],
  tips: [
    ["The CFO records the return as filed and as paid.","المدير المالي يسجّل الإقرار كمُقدَّم وكمدفوع."]
  ],
});
H("bank-book", "ACCOUNTANT CFO", {
  title: ["Bank Lines to Book","حركات بنكية للقيد"],
  what: ["Bank lines that are not a supplier or recurring payment (bank charges, card settlements, transfers): choose where each one goes.","الحركات البنكية التي ليست دفعة مورد أو دفعة متكررة (رسوم بنكية، تسويات بطاقات، تحويلات): اختر أين تذهب كل منها."],
  steps: [
    ["For each line press **Book** and choose an account or a paid payment request, or **Leave out** of the books with a reason.","لكل حركة اضغط **قيد** واختر حسابًا أو طلب دفع مدفوعًا، أو **استبعاد** من الدفاتر مع ذكر السبب."],
    ["Press **New rule** to book every future line with the same words by itself.","اضغط **قاعدة جديدة** لقيد كل حركة مستقبلية بنفس الكلمات تلقائيًا."]
  ],
  tips: [],
});
H("books-check", "ACCOUNTANT CFO ADMIN", {
  title: ["Books Check","فحص الدفاتر"],
  what: ["A check list before closing a month: what is still missing or does not agree.","قائمة فحص قبل إقفال الشهر: ما زال ناقصًا أو غير مطابق."],
  steps: [
    ["Choose the month.","اختر الشهر."],
    ["Each red line says what is wrong and has a link to fix it.","كل سطر أحمر يقول ما الخطأ وفيه رابط لإصلاحه."],
    ["When everything is green, close the month in **Month-End**.","عندما يصبح كل شيء أخضر، أقفل الشهر من **إقفال الشهر**."]
  ],
  tips: [
    ["Accounts get a reminder between the 3rd and the 10th if last month is still open.","يصل المحاسب تذكير بين اليوم 3 واليوم 10 إن كان الشهر الماضي ما زال مفتوحًا."]
  ],
});
H("chart", "ACCOUNTANT CFO", {
  title: ["Chart of Accounts","دليل الحسابات"],
  what: ["The list of accounts of the books. The main accounts are made by the system; you can add your own.","قائمة حسابات الدفاتر. الحسابات الرئيسية ينشئها النظام؛ ويمكنك إضافة حساباتك."],
  steps: [
    ["Press **New account**, choose the kind and group, and give it a code and a name in English and Arabic.","اضغط **حساب جديد**، واختر النوع والمجموعة، وأعطه رمزًا واسمًا بالعربية والإنجليزية."],
    ["Switch off an account you no longer use; accounts with entries are never deleted.","أوقف الحساب الذي لم تعد تستخدمه؛ والحسابات التي لها قيود لا تُحذف أبدًا."]
  ],
  tips: [],
});
H("gl-mappings", "ACCOUNTANT CFO", {
  title: ["Books Settings","إعدادات الدفاتر"],
  what: ["Where things go in the books: the account of each expense category, the branch of each cost center, the bank each payment was paid from, and the first month of the financial year.","أين تذهب الأشياء في الدفاتر: حساب كل فئة مصروفات، وفرع كل مركز تكلفة، والبنك الذي دُفعت منه كل دفعة، وأول شهر في السنة المالية."],
  steps: [
    ["Change a choice and it is saved at once; the books are updated by themselves.","غيّر أي اختيار وسيُحفظ فورًا؛ وتُحدَّث الدفاتر تلقائيًا."],
    ["Tie every “paid from” text to its bank, so no payment is left in “Payments not yet tied to a bank account”.","اربط كل نص \"مدفوع من\" ببنكه، حتى لا تبقى أي دفعة في \"مدفوعات لم تُربط بحساب بنكي\"."]
  ],
  tips: [],
});
H("cash", "ACCOUNTANT CFO ADMIN", {
  title: ["Cash Collection","تحصيل النقدية"],
  what: ["The branches' till cash on its way to the bank: still at the branches, held by the cash collector, and deposited.","نقدية صناديق الفروع في طريقها إلى البنك: ما زالت في الفروع، أو لدى محصّل النقدية، أو أُودعت."],
  steps: [
    ["**Cash still at the branches** lists till closings whose cash has not been collected, oldest first.","تعرض **نقدية ما زالت في الفروع** إغلاقات أجهزة البيع التي لم تُحصَّل نقديتها، الأقدم أولًا."],
    ["**Cash received** shows each count against what the cashiers reported; a shortage is marked in red with the collector's note.","تعرض **النقدية المستلمة** كل عدّ مقابل ما أبلغ عنه الكاشيرية، ويظهر النقص بالأحمر مع ملاحظة المحصّل."],
    ["When a deposit shows on the bank statement, book it from **Bank Lines to Book** to the account **Cash deposited, not yet on the bank statement**.","عندما يظهر الإيداع في كشف البنك، قيّده من **حركات البنك للقيد** على حساب **نقدية مودعة لم تظهر في كشف البنك بعد**."]
  ],
  tips: [
    ["The books follow once the CFO switches on booking of till sales.","تُقيَّد في الدفاتر بعد أن يفعّل المدير المالي قيد مبيعات أجهزة البيع."]
  ],
});
H("lazywait", "ACCOUNTANT", {
  title: ["Till closings","إغلاقات أجهزة البيع"],
  what: ["Each shift closed at a branch till, and each cashier's record. Review every closing: fine, or send it to HR.","كل وردية أُغلقت على صندوق فرع، وسجل كل كاشير. راجع كل إغلاق: سليم، أو أرسله إلى الموارد البشرية."],
  steps: [
    ["In **Till closings**, set **Review** to **Not reviewed yet**.","في **إغلاقات أجهزة البيع**، اجعل **مراجعة** على **لم يُراجَع بعد**."],
    ["Press **Fine** for a closing that is in order, or **Send to HR** and say why for one that is not.","اضغط **سليم** للإغلاق السليم، أو **إرسال إلى الموارد البشرية** واذكر السبب لغير السليم."],
    ["The **Cashiers** tab shows how often each cashier was short or over; **Watch** marks the ones to look at.","يعرض تبويب **الكاشيرية** عدد مرات النقص أو الزيادة لكل كاشير، وتشير **متابعة** إلى من يحتاج انتباهًا."],
    ["**Card machines** compares the bank's settlement report and Hala's statement with the card sales the cashiers entered. Press **Bring in a file**, then look at the days with a difference. When a machine moves, change it under **Machines and branches**.","يقارن تبويب **أجهزة الشبكة** تقرير التسوية من البنك وكشف هلا مع مبيعات البطاقات التي أدخلها الكاشيرية. اضغط **استيراد ملف**، ثم راجع الأيام التي فيها فرق. وعند نقل جهاز، غيّره من **الأجهزة والفروع**."],
    ["**App payments**: bring in Moyasar's two files for each transfer (the list of payments and the invoice) under **Bring in Moyasar’s files**. It shows the fees, what each branch gets, and what to check.","**مدفوعات التطبيق**: استورد ملفي ميسر لكل حوالة (قائمة المدفوعات والفاتورة) من **استيراد ملفات ميسر**. يعرض الرسوم ونصيب كل فرع وما يحتاج مراجعة."]
  ],
  tips: [],
});
H("money-received", "ACCOUNTANT CFO ADMIN", {
  title: ["Money Received","الأموال المستلمة"],
  what: ["For one month and each way customers pay: what was sold, the fees, what should arrive and what reached the bank.","لشهر واحد ولكل طريقة دفع: ما بيع، والرسوم، وما يجب أن يصل، وما وصل إلى البنك."],
  steps: [
    ["Bring in the files first: the card machine reports and Moyasar's files in Till Sales, Locate's invoices, and the bank statement.","استورد الملفات أولًا: تقارير أجهزة الشبكة وملفات ميسر من مبيعات الصناديق، وفواتير لوكيت، وكشف البنك."],
    ["Choose the **Month** and press **Show**. **Still to arrive** is what has not been seen at the bank; the lines under each name say where it is.","اختر **الشهر** واضغط **عرض**. **لم يصل بعد** هو ما لم يظهر في البنك، والأسطر تحت كل اسم توضح أين هو."],
    ["ANB's own card machine lines (money in, its fee and the VAT on it) are placed by themselves. Under **Bank lines and whose money they are**, press **Say whose it is** for the rest. Give words that are always in that provider's lines, and the next ones are placed by themselves.","في **حركات البنك ولمن هي** اضغط **حدّد لمن هو** للباقي؛ أما حركات أجهزة الشبكة التي يكتبها البنك العربي الوطني (الوارد ورسومه وضريبتها) فتُحدد تلقائيًا. اكتب كلمات تظهر دائمًا في حركات ذلك المزوّد، وستُحدد الحركات التالية تلقائيًا."],
    ["The CFO or the administrator sets the bank's fee on ANB card machines with **Set the fee**.","يحدد المدير المالي أو مدير النظام رسوم البنك على أجهزة شبكة البنك العربي الوطني من **تحديد الرسوم**."]
  ],
  tips: [
    ["Hala keeps the money until someone transfers it: **Still in our Hala account on** shows what is waiting there.","تحتفظ هلا بالمبالغ إلى أن يحوّلها أحد: يعرض **ما زال في حسابنا لدى هلا بتاريخ** ما ينتظر هناك."],
    ["Nothing here goes into the books.","لا يُرحَّل شيء من هنا إلى الدفاتر."]
  ],
});
H("locate", "ACCOUNTANT CFO ADMIN", {
  title: ["Locate Invoices","فواتير لوكيت"],
  what: ["What the Locate app charges each branch every month, as a share of sales, and where it charged more than it should.","ما يحسبه تطبيق لوكيت على كل فرع كل شهر كنسبة من المبيعات، وأين حسب أكثر مما يجب."],
  steps: [
    ["Press **Add invoices** and choose the PDFs from Locate, all branches at once. Check the branch of each, then **Save invoices**.","اضغط **إضافة فواتير** واختر ملفات PDF من لوكيت لكل الفروع معًا. تأكد من فرع كل فاتورة ثم اضغط **حفظ الفواتير**."],
    ["Read the **Share of sales** column: everything Locate charged, against the orders before VAT.","اقرأ عمود **النسبة من المبيعات**: كل ما حسبه لوكيت مقارنة بالطلبات قبل الضريبة."],
    ["Open an invoice to see what is **Overcharged** and what **To ask Locate**. After asking, press **Follow up**.","افتح الفاتورة لترى ما هو **محسوب بالزيادة** و**أسئلة للوكيت**. بعد السؤال اضغط **متابعة**."],
    ["The CFO or the administrator saves the agreed percentages under **The deal with Locate**.","يحفظ المدير المالي أو مدير النظام النسب المتفق عليها تحت **الاتفاق مع لوكيت**."]
  ],
  tips: [
    ["Without a saved deal, a rate is compared with the invoice before and with the other branches.","بدون اتفاق محفوظ تُقارن النسبة بالفاتورة السابقة وبالفروع الأخرى."],
    ["Nothing here goes into the books.","لا يُرحَّل شيء من هنا إلى الدفاتر."]
  ],
});
H("company-sales", "ACCOUNTANT", {
  title: ["Company Sales","مبيعات الشركات"],
  what: ["Companies that order meals or goods from us. When one accepts a quote, you choose the customer and issue the invoice.","الشركات التي تطلب منا وجبات أو بضاعة. عندما تقبل الشركة عرض السعر تختار أنت العميل وتصدر الفاتورة."],
  steps: [
    ["Open **Waiting for accounts**: the companies whose order still needs its customer or its invoice.","افتح **بانتظار الحسابات**: الشركات التي ينقص طلبها اختيار العميل أو إصدار الفاتورة.",".seg"],
    ["Press **Choose the customer**, or **New customer** when the company is not in the list.","اضغط **اختر العميل**، أو **عميل جديد** إذا لم تكن الشركة في القائمة."],
    ["For cooked meals press **Issue invoice**. For goods the manager records the sale first, and you invoice it in **Direct Sales**.","للوجبات المطبوخة اضغط **إصدار الفاتورة**. أما البضاعة فيسجّل المدير بيعها أولًا ثم تصدر فاتورتها في **المبيعات المباشرة**."]
  ],
  tips: [
    ["The invoice of cooked meals moves no warehouse stock. When the invoices to companies are linked to ZATCA, the tax invoice goes there by itself; otherwise make it in the e-invoicing system.","فاتورة الوجبات المطبوخة لا تُحرّك مخزون المستودع. وعند ربط فواتير الشركات بهيئة الزكاة تُرسل الفاتورة الضريبية إليها تلقائيًا، وإلا فأصدرها من نظام الفوترة الإلكترونية."]
  ],
});
H("company-sales/:id", "MARKETING FACTORY WAREHOUSE_MANAGER CFO ADMIN ACCOUNTANT", {
  title: ["One company","شركة واحدة"],
  what: ["What the company needs, its quote, and everything said with it so far.","ما تحتاجه الشركة، وعرض السعر، وكل ما قيل معها حتى الآن."],
  steps: [
    ["The line at the top says when to follow up and what to do.","السطر في الأعلى يخبرك متى تتابع وماذا تفعل."],
    ["After each call or visit press **Add a note** and set the next day.","بعد كل مكالمة أو زيارة اضغط **إضافة ملاحظة** وحدّد اليوم القادم."],
    ["The box **The quote** says what comes next: the CFO's approval, giving it to the company, the answer, the customer, the invoice.","مربع **عرض السعر** يخبرك بالخطوة التالية: موافقة المدير المالي، ثم تقديمه للشركة، ثم ردها، ثم العميل، ثم الفاتورة."],
    ["When the company says yes press **The company accepted**. Pressed by mistake? **Take back the answer** puts the quote back with the company, until it is invoiced or recorded as a sale.","عندما توافق الشركة اضغط **قبلت الشركة**. ضغطتها بالخطأ؟ يعيد **التراجع عن رد الشركة** العرض إلى الشركة، ما لم تصدر فاتورته أو يُسجَّل بيعًا."]
  ],
  tips: [
    ["A company that said no is closed with **Close as lost** and a reason. It can be opened again.","الشركة التي رفضت تُغلق بـ **إغلاق كخاسرة** مع ذكر السبب، ويمكن فتحها من جديد."]
  ],
});
H("gr/fees", "GR_OFFICER ADMIN ACCOUNTANT CFO", {
  title: ["Government Fees","الرسوم الحكومية"],
  what: ["Government fees paid by GR. Accounts post each one to the books.","الرسوم الحكومية التي دفعتها العلاقات الحكومية، وتقوم الحسابات بترحيل كل منها إلى الدفاتر."],
  steps: [
    ["GR: press **Record a fee** with the type, amount, date and SADAD number.","العلاقات الحكومية: اضغط **تسجيل رسم** مع النوع والمبلغ والتاريخ ورقم سداد.","#gfadd"],
    ["Accounts: press **Post to the books** and choose the bank or cash account it was paid from.","الحسابات: اضغط **ترحيل إلى الدفاتر** واختر حساب البنك أو النقد الذي دُفع منه."],
    ["A fee typed by mistake is cancelled with a reason before it is posted; nothing is deleted.","الرسم المدخل خطأً يُلغى مع ذكر السبب قبل ترحيله، ولا يُحذف شيء."]
  ],
  tips: [],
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
H("hr/attendance", "HR_MANAGER ACCOUNTANT CFO ADMIN", {
  title: ["Attendance Months","أشهر الحضور"],
  what: ["Each person's month in one line, and closing the month before payroll.","شهر كل موظف في سطر واحد، وإقفال الشهر قبل الرواتب."],
  steps: [
    ["Decide the requests that are still waiting for the month.","اتخذ قرار الطلبات التي ما زالت بانتظار القرار لهذا الشهر."],
    ["Press **Close month**. Attendance, fixes and leave for that month then stay as they are.","اضغط **إقفال الشهر**. يبقى بعدها حضور ذلك الشهر وتصحيحاته وإجازاته كما هي."],
    ["A mistake? **Reopen month** works until the payroll is with the CFO.","هل يوجد خطأ؟ **إعادة فتح الشهر** متاحة قبل أن يصل المسير إلى المدير المالي."]
  ],
  tips: [],
});
H("hr/payroll", "ACCOUNTANT CFO", {
  title: ["Payroll","الرواتب"],
  what: ["One payroll a month: HR makes it and sends it, the CFO approves it. Accounts can look and send it back.","مسير واحد كل شهر: تعده الموارد البشرية وترسله، ويعتمده المدير المالي. وتستطيع الحسابات الاطلاع عليه وإعادته."],
  steps: [
    ["Open the payroll that is **With the CFO**. Read **To look at** first, above all a changed bank account.","افتح المسير الذي حالته **لدى المدير المالي**. اقرأ **للمراجعة** أولًا، وخاصة تغيّر الحساب البنكي."],
    ["**What changed since** last month lists who is new, who is gone, and whose pay moved, with the reason.","**ما الذي تغيّر منذ** الشهر الماضي يعرض من انضم ومن خرج ومن تغيّر راتبه مع السبب."],
    ["Something wrong? Press **Send back** and say what needs changing.","هل يوجد خطأ؟ اضغط **إعادة** واذكر ما يحتاج تعديلًا."],
    ["The CFO presses **Approve**. HR then downloads the bank file, and marks it paid when the bank has paid.","يضغط المدير المالي **اعتماد**. بعدها تنزّل الموارد البشرية ملف البنك وتسجّل الصرف بعد صرف البنك."]
  ],
  tips: [
    ["The system does not let a payroll be approved when something in it changed after it was worked out.","لا يسمح النظام باعتماد مسير تغيّر فيه شيء بعد حسابه."]
  ],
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
