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
H("_intro", "BRANCH", {
  title: ["Branch user — how your day works","مستخدم الفرع — كيف يسير يومك"],
  what: ["You order from the warehouse and the factory, receive deliveries, and keep track of your branch’s stock.","تطلب من المستودع والمصنع، وتستلم التوريدات، وتتابع مخزون فرعك."],
  steps: [
    ["Start on **Overview** (in **My Day**): today’s orders and any delivery on the way.","ابدأ من **نظرة عامة** (ضمن **يومي**): طلبات اليوم وأي توصيلة في الطريق."],
    ["In **Daily Order**, prepare the warehouse and factory orders and **Submit order** before ordering closes.","في **الطلب اليومي** جهّز طلبي المستودع والمصنع واضغط **إرسال الطلب** قبل إغلاق الطلب."],
    ["When the driver arrives, open **Receiving**, count the goods and **Confirm receiving**.","عند وصول السائق افتح **الاستلام**، واعدد البضاعة، واضغط **تأكيد الاستلام**."],
    ["Check **My Orders** for accepted quantities and any differences.","راجع **طلباتي** لمعرفة الكميات المقبولة وأي فروقات."],
    ["Record waste and transfers in **Stock & Waste** during the day, and do the stock count there at closing.","سجّل الهدر والتحويلات في **المخزون والهدر** خلال اليوم، وقم بالجرد هناك عند الإغلاق."],
    ["Report broken equipment in **Maintenance**.","أبلغ عن الأعطال في **الصيانة**."],
    ["Watch the bell and **Messages** for requests, and **Calendar** for dates.","تابع الجرس و**الرسائل** للطلبات، و**التقويم** للمواعيد."]
  ],
  tips: [
    ["Press the ? button on any screen to see how it works.","اضغط زر ? في أي شاشة لمعرفة طريقة استخدامها."]
  ],
});
H("home", "BRANCH", {
  title: ["Overview","نظرة عامة"],
  what: ["Today’s warehouse and factory orders, deliveries to receive, and your last accepted order.","طلبا المستودع والمصنع لليوم، والتوريدات التي تنتظر الاستلام، وآخر طلب مقبول."],
  steps: [
    ["If a bar at the top says deliveries are on the way, press **Receive …** to count and confirm what arrived.","إذا ظهر شريط في الأعلى بأن هناك توصيلات في الطريق، اضغط **استلام …** لعدّ ما وصل وتأكيده."],
    ["The two cards show today’s warehouse and factory parts. **Order for today** opens one list with both; **Continue & submit** opens a draft not sent yet.","البطاقتان تعرضان جزأي المستودع والمصنع لطلب اليوم. **طلب اليوم** يفتح قائمة واحدة فيها الاثنان؛ و**متابعة وإرسال** يفتح مسودة لم تُرسل بعد.",".grid2"],
    ["Once sent, the card shows the quantities. Press **View details**, or **Edit order** while it waits for approval.","بعد الإرسال تعرض البطاقة الكميات. اضغط **عرض التفاصيل**، أو **تعديل الطلب** ما دام بانتظار الموافقة."],
    ["A rejected order shows its reason on the card.","الطلب المرفوض يظهر سببه على البطاقة."],
    ["**Last accepted order** shows requested, accepted and received quantities; open it for the whole order.","**آخر طلب مقبول** يعرض الكميات المطلوبة والمقبولة والمستلمة؛ افتحه لرؤية الطلب كاملًا."]
  ],
  tips: [
    ["A draft reaches nobody until you submit it.","المسودة لا تصل إلى أحد حتى ترسلها."],
    ["This screen refreshes itself when something changes.","تتحدّث هذه الشاشة تلقائيًا عند حدوث أي تغيير."]
  ],
});
H("order", "BRANCH", {
  title: ["Daily Order","الطلب اليومي"],
  what: ["Your orders that can still be changed, and where to start a new one.","طلباتك التي لا يزال بإمكانك تعديلها، ومكان بدء طلب جديد."],
  steps: [
    ["Press **+ Start new order**: one list holds the factory and the warehouse items together.","اضغط **+ بدء طلب جديد**: قائمة واحدة فيها أصناف المصنع والمستودع معًا.","#start"],
    ["Each open day shows its warehouse and factory parts, each **Not sent yet** or **Sent — waiting for approval**.","يعرض كل يوم مفتوح جزأي المستودع والمصنع، كلٌّ منهما **لم يُرسل بعد** أو **أُرسل — بانتظار الموافقة**."],
    ["Press **Continue** on a draft, or **Edit order** on a sent order.","اضغط **متابعة** على المسودة، أو **تعديل الطلب** على الطلب المرسل."],
    ["When you send, the factory part goes to the factory manager and the warehouse part to the warehouse manager. Each part is locked once its manager accepts it.","عند الإرسال يذهب جزء المصنع إلى مدير المصنع وجزء المستودع إلى مدير المستودع. ويُقفل كل جزء بعد أن يقبله مديره."]
  ],
  tips: [
    ["**Urgent order** is for something that ran out and cannot wait for the next order: one a day, with the reason. It goes straight to the manager, even after the ordering time.","**طلب عاجل** لشيء نفد ولا يمكن انتظار الطلب التالي: واحد في اليوم مع السبب، ويصل مباشرة إلى المدير حتى بعد وقت الطلب."],
    ["Each source can have one part waiting for approval at a time.","لكل مصدر جزء واحد فقط بانتظار الموافقة في نفس الوقت."],
    ["The warehouse sends frozen, dry, drinks, packaging and cleaning items; the factory sends chicken, meat, sauces and vegetables.","المستودع يرسل المجمدات والجافة والمشروبات والتغليف والتنظيف؛ والمصنع يرسل الدجاج واللحوم والصوصات والخضار."]
  ],
});
H("order/new", "BRANCH", {
  title: ["New order","طلب جديد"],
  what: ["One order for the day, warehouse and factory items in one list: choose the day, enter quantities, then save or send.","طلب واحد لليوم، أصناف المستودع والمصنع في قائمة واحدة: اختر اليوم، وأدخل الكميات، ثم احفظ أو أرسل."],
  steps: [
    ["Choose the **Order date**: today or up to 7 days ahead, on a day without an order. The closing time for ordering shows below it, if there is one.","اختر **تاريخ الطلب**: اليوم أو حتى 7 أيام مقدمًا، في يوم ليس له طلب. ويظهر تحته موعد إغلاق الطلب إن وُجد.","#odate"],
    ["**Quick fill** copies **Same as last order** or **Usual for this weekday**; check the numbers after.","**تعبئة سريعة** تنسخ **مثل آخر طلب** أو **المعتاد لهذا اليوم من الأسبوع**؛ ثم راجع الأرقام.","[data-fill]"],
    ["Find items with **Search item or code…**; tick **Only items I entered** to see only your lines.","ابحث عن الأصناف في **ابحث بالصنف أو الرمز…**؛ واختر **الأصناف التي أدخلتها فقط** لرؤية بنودك وحدها.","#search"],
    ["Type each quantity or use − and +; whole numbers only.","اكتب كل كمية أو استخدم − و+؛ أرقام صحيحة فقط.",".order-list"],
    ["**Warehouse items** and **Factory items** jump to each part of the list.","**أصناف المستودع** و**أصناف المصنع** تنقلك إلى كل جزء من القائمة.","[data-jump]"],
    ["**Save draft** keeps it without sending; **Send order** sends each part to its manager after you confirm the list.","**حفظ كمسودة** يحتفظ به دون إرسال؛ و**إرسال الطلب** يرسل كل جزء إلى مديره بعد تأكيد القائمة.","#submit"]
  ],
  tips: [
    ["Send before ordering for that day closes.","أرسل الطلب قبل إغلاق الطلب لذلك اليوم."],
    ["A part already accepted is shown without boxes and cannot change; the other part can.","الجزء المقبول يظهر دون خانات ولا يمكن تغييره؛ أما الجزء الآخر فيمكن."]
  ],
});
H("order/:id", "BRANCH", {
  title: ["Edit order","تعديل الطلب"],
  what: ["Change a draft or a sent order until the warehouse or factory accepts it.","عدّل مسودة أو طلبًا مرسلًا حتى يقبله المستودع أو المصنع."],
  steps: [
    ["The **Order date** and **Status** are at the top; the date cannot be changed here.","**تاريخ الطلب** و**الحالة** في الأعلى؛ ولا يمكن تغيير التاريخ هنا."],
    ["On a draft, **Quick fill** can copy **Same as last order** or **Usual for this weekday**.","في المسودة، يمكن لـ **تعبئة سريعة** نسخ **مثل آخر طلب** أو **المعتاد لهذا اليوم من الأسبوع**.","[data-fill]"],
    ["Find lines with **Search item or code…** or **Only items I entered**; change quantities by typing or with − and +.","ابحث عن البنود في **ابحث بالصنف أو الرمز…** أو **الأصناف التي أدخلتها فقط**؛ وغيّر الكميات بالكتابة أو بـ − و+.","#search"],
    ["A draft: **Save draft** keeps it, **Submit order** sends it.","المسودة: **حفظ كمسودة** يحتفظ بها، و**إرسال الطلب** يرسلها.","#submit"],
    ["A sent order: **Save changes** replaces the quantities the warehouse or factory sees.","الطلب المرسل: **حفظ التغييرات** يستبدل الكميات التي يراها المستودع أو المصنع."]
  ],
  tips: [
    ["Once accepted, the order cannot be changed; its details open instead.","بعد القبول لا يمكن تعديل الطلب؛ وتُفتح تفاصيله بدلًا من ذلك."],
    ["After ordering for that day closes, changes are refused — call the warehouse.","بعد إغلاق الطلب لذلك اليوم تُرفض التغييرات — اتصل بالمستودع."]
  ],
});
H("orders", "BRANCH", {
  title: ["My Orders","طلباتي"],
  what: ["All your branch’s orders, with requested, accepted and received quantities.","كل طلبات فرعك، مع الكميات المطلوبة والمقبولة والمستلمة."],
  steps: [
    ["Each line shows the **Date**, where it comes **From** (warehouse or factory) and its **Status**.","يعرض كل سطر **التاريخ** والمصدر في **من** (المستودع أو المصنع) و**الحالة**.","table.t"],
    ["Compare **Requested**, **Accepted** and **Received**. Accepted shows only after the order is accepted.","قارن **المطلوب** و**مقبول** و**مُستلم**. تظهر الكمية المقبولة فقط بعد قبول الطلب."],
    ["A status like **Received · 2 differences** means what arrived was not what was sent.","حالة مثل **مُستلم · 2 فروقات** تعني أن ما وصل يختلف عمّا أُرسل."],
    ["When an order is **Dispatched**, press **Receive** on its line to confirm the delivery.","عندما يكون الطلب **مُرسل للتوصيل** اضغط **استلام** على سطره لتأكيد التوريد."],
    ["Tap any line to open the order details.","اضغط أي سطر لفتح تفاصيل الطلب."]
  ],
  tips: [
    ["The bell tells you when your order is accepted, when its quantities are changed afterwards, and when the car leaves. If you have not confirmed receiving by the evening, it reminds you.","يخبرك الجرس عند قبول طلبك، وعند تغيير كمياته لاحقًا، وعند خروج السيارة. وإذا لم تؤكد الاستلام حتى المساء يذكّرك."],
    ["The bell tells you when your order is accepted or rejected.","يخبرك الجرس عند قبول طلبك أو رفضه."],
    ["This screen refreshes itself when something changes.","تتحدّث هذه الشاشة تلقائيًا عند حدوث أي تغيير."]
  ],
});
H("orders/:id", "BRANCH", {
  title: ["Order details","تفاصيل الطلب"],
  what: ["One order from start to finish: when it was requested, accepted, loaded, delivered and received, and the quantities at each step.","طلب واحد من البداية إلى النهاية: متى طُلب وقُبل وحُمّل ووُصّل واستُلم، والكميات في كل مرحلة."],
  steps: [
    ["The top card shows the time of each step — **Requested**, **Accepted**, **Loaded**, **Delivered (driver)**, **Received** — and the driver and stop number.","تعرض البطاقة العلوية وقت كل مرحلة — **المطلوب**، **مقبول**، **تم التحميل**، **تم التوصيل (السائق)**، **مُستلم** — والسائق ورقم المحطة.",".summary"],
    ["The **Items** table shows **Requested**; **Accepted** appears once accepted, and **Received** and **Difference** after you confirm receiving.","جدول **الأصناف** يعرض **المطلوب**؛ ويظهر **مقبول** بعد القبول، و**مُستلم** و**الفرق** بعد تأكيد الاستلام.","#lines"],
    ["A draft has **Continue editing**; an order waiting for approval has **Edit order**.","المسودة فيها **متابعة التعديل**؛ والطلب بانتظار الموافقة فيه **تعديل الطلب**."],
    ["When the order is on its way, press **Confirm receiving**.","عندما يكون الطلب في الطريق اضغط **تأكيد الاستلام**.","a[href^=\"#/receive/\"]"],
    ["If the order was rejected, the reason shows at the top. Press **Back** to return to My Orders.","إذا رُفض الطلب يظهر السبب في الأعلى. اضغط **رجوع** للعودة إلى طلباتي."]
  ],
  tips: [
    ["Receiving differences are reported to the warehouse; your receiving note and photos are shown here too.","تُبلَّغ فروقات الاستلام إلى المستودع؛ وتظهر هنا أيضًا ملاحظة الاستلام وصورك."]
  ],
});
H("menu-screens", "BRANCH", {
  title: ["Menu Screens","شاشات القائمة"],
  what: ["The TV screens in your branch: what each one plays now, and whether it is on. You only look here; marketing chooses what they play.","شاشات التلفاز في فرعك: ما تعرضه كل شاشة الآن، وهل تعمل. هنا للاطلاع فقط، والتسويق هو من يختار ما تعرضه."],
  steps: [
    ["When a screen goes offline you get a notification. Look at the TV first: is it switched on?","عندما تنقطع شاشة يصلك إشعار. انظر إلى التلفاز أولًا: هل هو مشغّل؟"],
    ["If the TV is on but does not play the menu, open the **First Taste Co** app on it. It goes on by itself.","إذا كان التلفاز يعمل ولا يعرض القائمة، افتح عليه تطبيق **First Taste Co**. يبدأ العرض من نفسه."],
    ["Check that the TV is connected to the branch internet, in the settings of the TV.","تأكد من اتصال التلفاز بإنترنت الفرع من إعدادات التلفاز."],
    ["If the TV shows a code of 8 digits, it is no longer linked. Send the code to marketing in **Messages & requests**: they link it. A code works for 15 minutes, then a new one shows.","إذا أظهر التلفاز رمزًا من 8 أرقام فهو لم يعد مربوطًا. أرسل الرمز إلى التسويق في **الرسائل والطلبات** ليربطوه. الرمز صالح لمدة 15 دقيقة ثم يظهر رمز جديد."],
    ["If it still shows **Offline** after 15 minutes, tell marketing which screen it is.","إذا بقيت الشاشة **غير متصلة** بعد 15 دقيقة، أخبر التسويق برقم الشاشة."]
  ],
  tips: [
    ["Without internet the TV goes on playing the last menu it has. It only gets changes when the internet is back.","بدون إنترنت يستمر التلفاز في عرض آخر قائمة لديه، ولا تصله التغييرات إلا بعد عودة الإنترنت."],
    ["In **closed hours** the screen is black on purpose.","في **ساعات الإغلاق** تكون الشاشة سوداء عن قصد."],
    ["A wrong price or picture on a screen: tell marketing, it cannot be changed from the branch.","إذا ظهر سعر خاطئ أو صورة خاطئة على الشاشة فأخبر التسويق، فلا يمكن تغييرها من الفرع."]
  ],
});
H("receiving", "BRANCH", {
  title: ["Receiving","الاستلام"],
  what: ["Deliveries on their way to your branch, and the ones you received recently.","التوريدات التي في طريقها إلى فرعك، وما استلمته مؤخرًا."],
  steps: [
    ["Under **On the way**, find the delivery by date and source; the driver and the number of units are shown.","تحت **في الطريق** ابحث عن التوصيلة حسب التاريخ والمصدر؛ ويظهر السائق وعدد الوحدات."],
    ["Press **Receive** to count it and confirm what arrived.","اضغط **استلام** لعدّها وتأكيد ما وصل."],
    ["Under **Recently received**, tap a line to open the order and see any differences.","تحت **المستلم مؤخرًا** اضغط على سطر لفتح الطلب ورؤية أي فروقات."]
  ],
  tips: [
    ["If only one delivery is on the way, this screen opens it straight away.","إذا كانت هناك توصيلة واحدة فقط في الطريق، تفتحها هذه الشاشة مباشرة."],
    ["A delivery shows here once the driver has loaded it.","تظهر التوصيلة هنا بمجرد أن يحمّلها السائق."]
  ],
});
H("receive/:id", "BRANCH", {
  title: ["Receive delivery","استلام التوريد"],
  what: ["Count a delivery and confirm what you physically received. Differences are reported to the warehouse.","اعدد التوصيلة وأكّد ما استلمته فعليًا. تُبلَّغ الفروقات إلى المستودع."],
  steps: [
    ["**Received** is already filled with what was **Sent**. Count each item and change only what is different.","خانة **مُستلم** معبأة مسبقًا بما **تم الإرسال**. اعدد كل صنف وغيّر فقط ما يختلف."],
    ["The **Diff** column and the bar at the bottom show the differences, or **Everything matches**.","عمود **الفرق** والشريط في الأسفل يعرضان الفروقات، أو **كل شيء مطابق**.","#sum"],
    ["Write a **Note (optional)**, for example what was damaged.","اكتب **ملاحظة (اختياري)**، مثلًا ما الذي وصل تالفًا.","#notes"],
    ["Press **Add photo** to attach up to 3 photos of damaged or missing goods.","اضغط **إضافة صورة** لإرفاق حتى 3 صور للبضاعة التالفة أو الناقصة.",".photos"],
    ["Press **Confirm receiving**, check the list of differences, and press **Confirm**.","اضغط **تأكيد الاستلام**، وراجع قائمة الفروقات، ثم اضغط **تأكيد**.","#confirm"]
  ],
  tips: [
    ["Confirming cannot be undone — count before you confirm.","لا يمكن التراجع عن التأكيد — اعدد قبل أن تؤكد."],
    ["Every item needs a whole number; enter 0 for an item that did not arrive.","كل صنف يحتاج رقمًا صحيحًا؛ أدخل 0 للصنف الذي لم يصل."]
  ],
});
H("checklists", "BRANCH", {
  title: ["Checklists","قوائم التحقق"],
  what: ["The checklists your branch fills today, such as opening, closing and cleaning.","قوائم التحقق التي يعبئها فرعك اليوم، مثل الفتح والإغلاق والنظافة."],
  steps: [
    ["Under **Today** press **Fill** beside a checklist, or **Continue** if it was started.","تحت **اليوم** اضغط **تعبئة** بجانب القائمة، أو **متابعة** إن كانت قد بدأت."],
    ["Answer every line, then press **Finish checklist**.","أجب عن كل بند، ثم اضغط **إنهاء القائمة**."],
    ["**Last 14 days** shows how many checklists were due each day and how many were finished.","**آخر 14 يومًا** يعرض عدد القوائم المستحقة كل يوم وعدد ما انتهى منها."]
  ],
  tips: [
    ["A checklist counts for the day only once it is finished. The day ends at 4:00 in the morning.","تُحسب القائمة لليوم فقط بعد إنهائها. ينتهي اليوم الساعة 4:00 صباحًا."],
    ["Missed checklists lower your branch’s score.","القوائم الفائتة تخفض درجة فرعك."]
  ],
});
H("checklists/fill/:id", "BRANCH", {
  title: ["Fill a checklist","تعبئة قائمة تحقق"],
  what: ["One checklist, answered line by line.","قائمة واحدة، يُجاب عنها بندًا بندًا."],
  steps: [
    ["On each line press **OK**, **Problem** or **Not applicable**.","في كل بند اضغط **سليم** أو **مشكلة** أو **لا ينطبق**."],
    ["On a line that asks for a number, type what you measured and press **Save**. A value outside the allowed range is saved as a problem.","في البند الذي يطلب رقمًا، اكتب ما قسته واضغط **حفظ**. القيمة خارج الحد المسموح تُحفظ كمشكلة."],
    ["For a problem, write what is wrong. Choose **Open a maintenance request** if something needs repair.","عند وجود مشكلة، اكتب ما الخطأ. اختر **فتح طلب صيانة** إذا كان هناك ما يحتاج إصلاحًا."],
    ["Press **Add photo** on a line marked **Photo needed**. Up to 3 photos on a line.","اضغط **إضافة صورة** في البند الموسوم **الصورة مطلوبة**. حتى 3 صور للبند."],
    ["Press **Finish checklist** when every line is answered.","اضغط **إنهاء القائمة** عندما يُجاب عن كل البنود."]
  ],
  tips: [
    ["A finished checklist cannot be changed.","القائمة المنتهية لا يمكن تعديلها."]
  ],
});
H("supplier-invoices", "BRANCH", {
  title: ["Invoice Photos","صور الفواتير"],
  what: ["Photograph every invoice a supplier hands to the branch (bread, buns, drinks). The daily order cannot be sent until the day’s invoices are in.","صوّر كل فاتورة يسلّمها مورد للفرع (الخبز، خبز البرجر، المشروبات). لا يُرسل الطلب اليومي حتى تُرفع فواتير اليوم."],
  steps: [
    ["Each card is a supplier expected today, with how many invoices it should bring.","كل بطاقة مورد متوقع اليوم، وكم فاتورة يُفترض أن يحضر.",".grid2"],
    ["Press **Add invoice photo**, take the photo, type the **Total** as printed (VAT included) and the **Invoice number** if you can read it, then **Save invoice**.","اضغط **إضافة صورة فاتورة**، التقط الصورة، اكتب **الإجمالي** كما هو مطبوع (شامل الضريبة) و**رقم الفاتورة** إن قرأته، ثم **حفظ الفاتورة**."],
    ["If nothing came from a supplier, press **No delivery today** so your order is not held up.","إن لم يصل شيء من مورد، اضغط **لا توريد اليوم** حتى لا يتوقف طلبك."],
    ["**Invoice from another supplier** adds one that was not expected.","**فاتورة من مورد آخر** تضيف فاتورة لم تكن متوقعة."],
    ["**Day** at the top opens an earlier day (up to a week back) to add a photo you missed.","**اليوم** في الأعلى يفتح يومًا سابقًا (حتى أسبوع) لإضافة صورة فاتتك.","#biday"],
    ["In **Last 30 days**, **Cancel** removes a wrong photo within a week, with a reason.","في **آخر 30 يومًا**، **إلغاء** يحذف صورة خاطئة خلال أسبوع، مع ذكر السبب."]
  ],
  tips: [
    ["One photo per invoice: the whole page, flat and readable.","صورة واحدة لكل فاتورة: الصفحة كاملة، مستوية ومقروءة."],
    ["When AI is switched on, the number and the total are filled in from the photo; check them against the paper before you save.","عند تشغيل الذكاء الاصطناعي يُعبَّأ الرقم والإجمالي من الصورة؛ راجعهما مع الورقة قبل الحفظ."],
    ["Every morning the office is told if a branch uploaded fewer or more invoices than expected the day before.","كل صباح يُبلَّغ المكتب إن رفع فرع فواتير أقل أو أكثر من المتوقع في اليوم السابق."]
  ],
});
H("stock", "BRANCH", {
  title: ["Stock & Waste","المخزون والهدر"],
  what: ["Count your branch’s stock, record waste, move stock between branches, and see what was used.","اجرد مخزون فرعك، وسجّل الهدر، وانقل المخزون بين الفروع، واعرف ما استُهلك."],
  steps: [
    ["Choose a tab: **Stock count**, **Waste**, **Transfers**, **Returns** or **Usage**.","اختر تبويبًا: **جرد المخزون**، **الهدر**، **التحويلات**، **المرتجعات**، **الاستهلاك**.",".seg"],
    ["**Stock count**: at closing time, enter only the items you counted and press **Save today’s count**.","**جرد المخزون**: عند الإغلاق أدخل الأصناف التي جردتها فقط واضغط **حفظ جرد اليوم**.","#csave"],
    ["**Waste**: fill in the item, **Quantity**, **Reason**, **Date** and an optional **Note** or photo; press **Save waste**.","**الهدر**: أدخل الصنف و**الكمية** و**السبب** و**التاريخ** و**ملاحظة** أو صورة اختيارية؛ ثم اضغط **حفظ الهدر**.","#wf"],
    ["**Transfers**: for stock **Coming to you**, press **Received** and type what arrived (it is filled with what was sent), or **Refuse** with a reason.","**التحويلات**: للمخزون **قادم إليك** اضغط **مُستلم** واكتب ما وصل (معبأ بما أُرسل)، أو **رفض** مع السبب."],
    ["If your transfer **arrived short**, press **Came back or lost** and say how much came back; the rest counts as lost and management is told.","إذا **وصل تحويلك ناقصًا** اضغط **رجع أو فُقد** ووضّح كم رجع؛ الباقي يُحسب مفقودًا وتُبلَّغ الإدارة."],
    ["To move stock, choose **To branch** (or **For my branch** to ask for stock from any branch), add lines and press **Send for approval**. Management approves every move.","لنقل مخزون اختر **إلى الفرع** (أو **لفرعي** لطلب مخزون من أي فرع)، وأضف البنود واضغط **إرسال للموافقة**. الإدارة توافق على كل نقل."],
    ["Once approved, the sending branch presses **Sent** when it leaves; **Can’t send** hands it back to management to choose another branch.","بعد الموافقة يضغط الفرع المرسل **أُرسل** عند خروجه؛ و**لا أستطيع الإرسال** يعيده إلى الإدارة لاختيار فرع آخر."],
    ["**Returns**: to send goods back to the warehouse or the factory, choose the **Reason**, add a photo, add the lines and press **Send return**. Give the goods to the driver; the manager confirms what arrives.","**المرتجعات**: لإعادة بضاعة إلى المستودع أو المصنع اختر **السبب** وأضف صورة والبنود واضغط **إرسال المرتجع**. سلّم البضاعة للسائق ويؤكد المدير ما يصل."],
    ["**Usage** shows what the branch used between its last two counts. **Expected from sales** is what the portions sold should have taken by the recipes, and **Difference** is how much more (+) or less was used.","**الاستهلاك** يعرض ما استهلكه الفرع بين آخر جردين. و**المتوقع من المبيعات** هو ما كان يجب أن تستهلكه الحصص المباعة بحسب الوصفات، و**الفرق** هو الزيادة (+) أو النقص في الاستهلاك."]
  ],
  tips: [
    ["The bell reminds you every morning about a transfer you have not confirmed, a missing quantity you have not explained, or an approved request you have not sent. After two days management is told too.","يذكّرك الجرس كل صباح بتحويل لم تؤكده، أو نقص لم توضحه، أو طلب معتمد لم ترسله. وبعد يومين تُبلَّغ الإدارة أيضًا."],
    ["A warning appears when you send more than your branch can have by its last count and deliveries; you can still send it.","يظهر تنبيه عند إرسال أكثر مما يمكن أن يكون لدى فرعك بحسب آخر جرد وتوريدات؛ ويمكنك الإرسال رغم ذلك."],
    ["The bell tells you when another branch sends you a transfer, and when yours is received, refused or cancelled.","يخبرك الجرس عندما يرسل إليك فرع آخر تحويلًا، وعندما يُستلم تحويلك أو يُرفض أو يُلغى."],
    ["Saving a count again on the same day replaces it. Usage needs at least two counts.","حفظ الجرد مرة أخرى في اليوم نفسه يستبدله. والاستهلاك يحتاج جردين على الأقل."],
    ["A difference often means waste, a transfer or a delivery that was not recorded, or a wrong count. Record waste every day so the figure stays right.","الفرق يعني غالبًا هدرًا أو تحويلًا أو استلامًا لم يُسجَّل، أو جردًا غير صحيح. سجّل الهدر كل يوم ليبقى الرقم صحيحًا."],
    ["Waste can be dated up to 7 days back; the reason **Other** needs a note. Refusing a transfer needs a reason.","يمكن تسجيل الهدر بتاريخ حتى 7 أيام سابقة؛ والسبب **أخرى** يحتاج ملاحظة. ورفض التحويل يحتاج سببًا."]
  ],
});
H("complaints", "BRANCH", {
  title: ["Complaints","الشكاوى"],
  what: ["What customers complained about in your branch, who is settling each complaint and by when, and what the customer was given.","ما اشتكى منه العملاء في فرعك، ومن يسوّي كل شكوى ومتى، وما قُدِّم للعميل."],
  steps: [
    ["Read the tiles: **Complaints to settle** and **Past the deadline**.","اقرأ البطاقات: **شكاوى بانتظار التسوية** و**تجاوزت الموعد النهائي**."],
    ["Read each complaint. **Follow-up** shows its deadline, the person responsible, the order and what the customer was given.","اقرأ كل شكوى. تعرض **المتابعة** الموعد النهائي والمسؤول والطلب وما قُدِّم للعميل."],
    ["Press **Write our answer** and write what happened from the branch’s side. The person responsible is told.","اضغط **اكتب جوابنا** واكتب ما حدث من جهة الفرع. يُبلَّغ المسؤول بذلك."]
  ],
  tips: [
    ["You can change your answer until the complaint is settled. A settled complaint stays in the list for 90 days.","يمكنك تعديل جوابك إلى أن تُسوّى الشكوى. تبقى الشكوى بعد تسويتها في القائمة 90 يومًا."],
    ["Each complaint the branch was at fault for takes 2 points off the branch score, 10 at most.","كل شكوى كان الفرع سببًا فيها تخصم نقطتين من تقييم الفرع، وبحد أقصى 10 نقاط."]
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
H("loyalty-cards", "BRANCH", {
  title: ["Loyalty Cards","بطاقات الولاء"],
  what: ["The stamp card for customers who do not use the Spicy Meal app. Each order brings a stamp, and a full card brings the reward written at the top of the page.","بطاقة الأختام للعملاء الذين لا يستخدمون تطبيق سبايسي ميل. كل طلب يعطي ختمًا، والبطاقة المكتملة تعطي المكافأة المكتوبة في أعلى الصفحة."],
  steps: [
    ["Print the **Counter sheet** once and put it at the till. A customer scans it and opens a card alone.","اطبع **ورقة الكاونتر** مرة واحدة وضعها عند الكاشير. يمسحها العميل ويفتح بطاقته بنفسه."],
    ["Scan the customer’s card, or type the mobile number, and press **Find**.","امسح بطاقة العميل أو اكتب رقم جواله واضغط **بحث**.","#lc-find"],
    ["Type the number printed on the receipt and press **Give a stamp**. One receipt gives one stamp.","اكتب الرقم المطبوع على الإيصال واضغط **إعطاء ختم**. كل إيصال يعطي ختمًا واحدًا."],
    ["When a reward is ready, enter the free item on the till first, then press **Give the reward**. A reward works once.","عندما تكون المكافأة جاهزة، أدخل الصنف المجاني في الكاشير أولًا، ثم اضغط **إعطاء المكافأة**. تُستخدم المكافأة مرة واحدة."],
    ["A number without a card: ask the customer first, then press **Open a card for this customer** and let the customer scan the code on your screen.","رقم بلا بطاقة: استأذن العميل أولًا، ثم اضغط **فتح بطاقة لهذا العميل** ودع العميل يمسح الرمز على شاشتك."]
  ],
  tips: [
    ["The person who gave a wrong stamp or reward can take it back for 10 minutes with **Take back**. After that, marketing can take back a stamp, or add the stamps of a reward again.","يستطيع من أعطى ختمًا أو مكافأة بالخطأ استرجاعها خلال 10 دقائق بزر **استرجاع**. بعد ذلك يستطيع التسويق استرجاع الختم، أو إضافة أختام المكافأة من جديد."],
    ["Every receipt number is compared with the till. Type it exactly as it is printed.","يُقارن كل رقم إيصال بالكاشير. اكتبه كما هو مطبوع تمامًا."],
    ["Use **Replace a lost card** only when the owner of the number is in front of you. The old card stops working.","استخدم **استبدال بطاقة مفقودة** فقط عندما يكون صاحب الرقم أمامك. تتوقف البطاقة القديمة عن العمل."],
    ["A warning on a card found by its number means that nobody checked the number yet: somebody else may have opened the card. Ask the customer to show it before you give a stamp.","التحذير على بطاقة وُجدت بالرقم يعني أن الرقم لم يتأكد بعد: ربما فتح البطاقة شخص آخر. اطلب من العميل إظهارها قبل إعطاء الختم."]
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
H("phone-orders", "BRANCH", {
  title: ["Phone Orders","طلبات الهاتف"],
  what: ["Orders the call centre took for your branch. You type each one into the till.","طلبات أخذها مركز الاتصال لفرعك. تدخل كل طلب في نقطة البيع."],
  steps: [
    ["Type the order into the till, with its sizes, add-ons and notes.","أدخل الطلب في نقطة البيع بأحجامه وإضافاته وملاحظاته."],
    ["Press **It is in the till**. You can write the order’s number on the till.","اضغط **تم إدخاله في نقطة البيع**. يمكنك كتابة رقم الطلب في نقطة البيع."],
    ["If you cannot make it, press **We cannot make it** and write why. The call centre is told at once.","إذا لم تستطع تحضيره، اضغط **لا نستطيع تحضيره** واكتب السبب. يُبلغ مركز الاتصال فورًا."]
  ],
  tips: [
    ["Answer within 5 minutes: after that you get a reminder.","رد خلال 5 دقائق: بعدها يصلك تذكير."],
    ["A customer’s number and address are hidden after the day of the order, or after the day it is wanted.","يُخفى رقم العميل وعنوانه بعد يوم الطلب، أو بعد اليوم المطلوب فيه."]
  ],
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
