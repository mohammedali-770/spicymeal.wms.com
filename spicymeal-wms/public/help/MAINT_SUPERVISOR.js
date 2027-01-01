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
H("handbook/new", "ADMIN CFO HR_MANAGER WAREHOUSE_MANAGER MAINT_SUPERVISOR MARKETING GR_OFFICER", {
  title: ["Writing a handbook page","كتابة صفحة في الدليل"],
  what: ["The topic, the title and the text of a page in English and Arabic, before staff see it.","موضوع الصفحة وعنوانها ونصها بالإنجليزية والعربية قبل أن يراها الموظفون."],
  steps: [
    ["Choose the **Topic**, then write the title and the text in both languages.","اختر **الموضوع**، ثم اكتب العنوان والنص باللغتين.","#hb-f"],
    ["Start a line with # for a heading, - for a point, or 1. for a numbered step, each followed by a space.","ابدأ السطر بـ # للعنوان الفرعي، أو - للنقطة، أو 1. للخطوة المرقمة، وبعد كل منها مسافة."],
    ["**Preview** shows both languages as staff will read them.","**معاينة** تعرض اللغتين كما سيقرؤهما الموظفون.","#hb-look"],
    ["**Save as a draft** keeps it for later. **Send to be published** sends it to the administrator.","**حفظ كمسودة** يحفظها لوقت لاحق. و**إرسال للنشر** يرسلها إلى مدير النظام."],
    ["The administrator presses **Publish**, or **Send back** with what should change.","يضغط مدير النظام **نشر**، أو **إرجاع** مع بيان ما يجب تغييره."]
  ],
  tips: [
    ["Do not write passwords, salaries or anyone’s private details: every employee reads the handbook.","لا تكتب كلمات مرور أو رواتب أو بيانات خاصة بأي شخص: كل موظف يقرأ الدليل."],
    ["Saving a waiting page as a draft takes it back from the administrator.","حفظ صفحة تنتظر النشر كمسودة يسحبها من مدير النظام."]
  ],
});
H("handbook/edit/:id", "ADMIN CFO HR_MANAGER WAREHOUSE_MANAGER MAINT_SUPERVISOR MARKETING GR_OFFICER", {
  title: ["Writing a handbook page","كتابة صفحة في الدليل"],
  what: ["The topic, the title and the text of a page in English and Arabic, before staff see it.","موضوع الصفحة وعنوانها ونصها بالإنجليزية والعربية قبل أن يراها الموظفون."],
  steps: [
    ["Choose the **Topic**, then write the title and the text in both languages.","اختر **الموضوع**، ثم اكتب العنوان والنص باللغتين.","#hb-f"],
    ["Start a line with # for a heading, - for a point, or 1. for a numbered step, each followed by a space.","ابدأ السطر بـ # للعنوان الفرعي، أو - للنقطة، أو 1. للخطوة المرقمة، وبعد كل منها مسافة."],
    ["**Preview** shows both languages as staff will read them.","**معاينة** تعرض اللغتين كما سيقرؤهما الموظفون.","#hb-look"],
    ["**Save as a draft** keeps it for later. **Send to be published** sends it to the administrator.","**حفظ كمسودة** يحفظها لوقت لاحق. و**إرسال للنشر** يرسلها إلى مدير النظام."],
    ["The administrator presses **Publish**, or **Send back** with what should change.","يضغط مدير النظام **نشر**، أو **إرجاع** مع بيان ما يجب تغييره."]
  ],
  tips: [
    ["Do not write passwords, salaries or anyone’s private details: every employee reads the handbook.","لا تكتب كلمات مرور أو رواتب أو بيانات خاصة بأي شخص: كل موظف يقرأ الدليل."],
    ["Saving a waiting page as a draft takes it back from the administrator.","حفظ صفحة تنتظر النشر كمسودة يسحبها من مدير النظام."]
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
H("_intro", "MAINT_SUPERVISOR", {
  title: ["Maintenance supervisor — how your day works","مشرف الصيانة — كيف يسير يومك"],
  what: ["You receive problem reports, assign them, check the work, and keep licenses and costs in order.","تستقبل بلاغات الأعطال وتسندها، وتدقق العمل، وتتابع التراخيص والتكاليف."],
  steps: [
    ["Each morning open **Overview** and check the tiles: new, urgent, overdue and done jobs.","كل صباح افتح **نظرة عامة** وراجع المربعات: الأعمال الجديدة والعاجلة والمتأخرة والمنجزة."],
    ["Open each new request and assign a technician or contractor and a due date, or **Reject** it with a reason.","افتح كل طلب جديد وأسنده إلى فني أو مقاول مع تاريخ استحقاق، أو اضغط **رفض** مع ذكر السبب."],
    ["Follow the work on **Jobs** and add notes where needed.","تابع سير العمل في **أوامر العمل** وأضف ملاحظات عند الحاجة."],
    ["When a job is done, check it, then **Check & close** or **Send back**.","عندما يُنجز عمل دقّقه، ثم اضغط **التدقيق والإغلاق** أو **إرجاع**."],
    ["Enter the cost (and the invoice number for contractors) so accounts can pay the bill.","أدخل التكلفة (ورقم الفاتورة للمقاولين) حتى تتمكن الحسابات من دفع الفاتورة."],
    ["Each week check **Licenses & Documents** and start renewal jobs for anything expiring.","كل أسبوع راجع **التراخيص والوثائق** وابدأ أعمال التجديد لكل ما يقترب انتهاؤه."],
    ["Keep **Schedules**, **Vehicles & Equipment** and **Technicians** up to date; review **Costs** each month.","حافظ على تحديث **الجداول** و**المركبات والمعدات** و**الفنيون**، وراجع **التكاليف** كل شهر."]
  ],
  tips: [],
});
H("maintenance/new", "MAINT_SUPERVISOR", {
  title: ["New maintenance job","أمر عمل صيانة جديد"],
  what: ["Open a job yourself: a request for any place, or a mandatory job such as an inspection.","افتح عملًا بنفسك: طلبًا لأي مكان، أو عملًا إلزاميًا مثل الفحص."],
  steps: [
    ["Pick the type under **What kind of problem?**, then write a **Short description** and any details.","اختر النوع من **ما نوع المشكلة؟** ثم اكتب **وصف مختصر** وأي تفاصيل.",".cat-grid"],
    ["Set the **Priority** and, if the job is about one, the vehicle or equipment.","حدّد **الأولوية**، والمركبة أو المعدة إن كان العمل يخصها.","[name=\"priority\"]"],
    ["Choose the **Type**: **Request** or **Mandatory (supervisor)**.","اختر **النوع**: **الطلب** أو **إلزامي (المشرف)**.","[name=\"kind\"]"],
    ["Choose **Where** the work is; for a branch, also pick the **Branch**.","اختر **المكان** الذي فيه العمل، وإن كان في فرع فاختر **الفرع** أيضًا.","[name=\"location_type\"]"],
    ["Optionally pick a **Technician** or type an **Outside contractor**, and set a **Due date**.","اختر إن شئت **الفني** أو اكتب اسم **مقاول خارجي**، وحدّد **تاريخ الاستحقاق**.","[name=\"tech_id\"]"],
    ["Tap **Create job**. With a technician or contractor it starts as Assigned, otherwise as New.","اضغط **إنشاء أمر عمل**. إذا أسندته إلى فني أو مقاول يبدأ بحالة مُسند، وإلا بحالة جديد.",".actionbar button"]
  ],
  tips: [
    ["A contractor name that is not in the list yet is added as a new contractor; accounts keep its bank details under **Company & Suppliers**.","اسم المقاول غير الموجود في القائمة يُضاف كمقاول جديد، وتحتفظ الحسابات ببياناته البنكية في **الشركة والموردون**."]
  ],
});
H("maintenance/:id", "MAINT_SUPERVISOR", {
  title: ["Maintenance job","أمر عمل الصيانة"],
  what: ["Plan, follow and close one job, and record its cost.","خطّط لعمل واحد وتابعه وأغلقه، وسجّل تكلفته."],
  steps: [
    ["A request sent as a **Voice note** shows a player at the top: play it to hear the problem. Its title is then simply **Voice note**.","الطلب المرسل **رسالة صوتية** يظهر فيه مشغّل في الأعلى: شغّله لتسمع المشكلة، ويكون عنوانه **رسالة صوتية** فقط."],
    ["In **Assign & plan** set the **Technician** or contractor, **Due date**, **Priority** and **Category**, then tap **Save**.","في **الإسناد والتخطيط** حدّد **الفني** أو المقاول و**تاريخ الاستحقاق** و**الأولوية** و**الفئة**، ثم اضغط **حفظ**.","#ef"],
    ["Use **Start work** and **Mark as done** to record the work yourself.","استخدم **بدء العمل** و**تحديد كمنجز** لتسجيل العمل بنفسك.","[data-a=\"finish\"]"],
    ["When the job is Done, check it and tap **Check & close** (a renewal job asks for the new expiry date), or **Send back**.","عندما يصبح العمل منجزًا دقّقه واضغط **التدقيق والإغلاق** (ويطلب عمل التجديد تاريخ الانتهاء الجديد)، أو **إرجاع**.","[data-a=\"close\"]"],
    ["**Reject** a New or Assigned job with a reason, or **Cancel** a job no longer needed.","اضغط **رفض** لعمل جديد أو مُسند مع ذكر السبب، أو **إلغاء** لعمل لم يعد مطلوبًا.","[data-a=\"reject\"]"],
    ["In **Cost** enter the cost excl. VAT and any **Contractor invoice no.**, then tap **Save cost**.","في **التكلفة** أدخل التكلفة بدون الضريبة و**رقم فاتورة المقاول** إن وُجد، ثم اضغط **حفظ التكلفة**.","#cf"],
    ["Add updates with **Add note**; changes are listed under **History**.","أضف التحديثات عبر **إضافة ملاحظة**، وتظهر التغييرات في **السجل**.","#nf"]
  ],
  tips: [
    ["Once accounts check the bill, the cost is locked and the job cannot be sent back or cancelled.","بعد أن تدقق الحسابات الفاتورة تُقفل التكلفة، ولا يمكن إرجاع العمل أو إلغاؤه."]
  ],
});
H("home", "MAINT_SUPERVISOR", {
  title: ["Overview","نظرة عامة"],
  what: ["Your maintenance overview for today: what is new, late, urgent or waiting for you to close.","نظرة عامة على الصيانة اليوم: ما هو جديد أو متأخر أو عاجل أو ينتظر إغلاقك."],
  steps: [
    ["Tap a tile, such as **New requests to assign**, **Overdue** or **Done — check & close**, to open that list.","اضغط على أي مربع، مثل **طلبات جديدة للإسناد** أو **متأخر** أو **منجز — للتدقيق والإغلاق**، لفتح تلك القائمة.",".tiles"],
    ["Work through **Needs attention**; tap a row to open a job, or **All jobs** for the full list.","راجع **يحتاج انتباهًا** واضغط على أي سطر لفتح العمل، أو **كل أوامر العمل** للقائمة الكاملة."],
    ["**Documents to renew** lists expired and expiring licenses; **Register** opens Licenses & Documents.","تعرض **وثائق للتجديد** التراخيص المنتهية والتي تقترب من الانتهاء، ويفتح **السجل** شاشة التراخيص والوثائق."],
    ["**Mandatory work — next 30 days** lists scheduled work; tap a row to open its job, or **Schedules**.","تعرض **الأعمال الإلزامية — الـ30 يومًا القادمة** الأعمال المجدولة، اضغط على السطر لفتح أمر العمل، أو **الجداول**."],
    ["**Not working** lists vehicles and equipment out of order or under repair; **Warranties ending** lists warranties ending within 30 days. Tap a row to open the asset.","تعرض **لا تعمل** المركبات والمعدات المعطلة أو قيد الإصلاح، وتعرض **ضمانات تنتهي قريبًا** الضمانات التي تنتهي خلال 30 يومًا. اضغط على السطر لفتح الأصل."],
    ["Use the buttons under **Open jobs by type** to see open jobs of one type.","استخدم الأزرار تحت **أوامر العمل المفتوحة حسب النوع** لعرض الأعمال المفتوحة من نوع واحد."],
    ["Tap **New job** to open a job yourself.","اضغط **أمر عمل جديد** لفتح عمل بنفسك.","a[href=\"#/maintenance/new\"]"]
  ],
  tips: [
    ["Jobs from schedules are created automatically, so check this page every morning.","تُنشأ أعمال الجداول تلقائيًا، لذا راجع هذه الصفحة كل صباح."]
  ],
});
H("jobs", "MAINT_SUPERVISOR", {
  title: ["Maintenance Jobs","أوامر عمل الصيانة"],
  what: ["The full list of maintenance jobs, with filters, to plan and follow the work.","القائمة الكاملة لأوامر عمل الصيانة مع عوامل التصفية، لتخطيط العمل ومتابعته."],
  steps: [
    ["Use the tabs: **Open**, **New**, **Assigned**, **In progress**, **To close**, **Closed** or **All**.","استخدم التبويبات: **مفتوح** و**جديد** و**مُسند** و**قيد التنفيذ** و**للإغلاق** و**مغلق** و**الكل**.",".seg"],
    ["Narrow the list by **Type**, **Place**, **Technician** or **Kind** (requests or mandatory), type in **Search**, or tick **Overdue only**, then tap **Show**.","ضيّق القائمة حسب **النوع** أو **المكان** أو **الفني** أو نوع العمل (طلبات أو إلزامي)، أو اكتب في **بحث**، أو اختر **المتأخرة فقط**، ثم اضغط **عرض**.","#jf"],
    ["Tap a row to open the job to assign it, close it or enter its cost.","اضغط على أي سطر لفتح العمل وإسناده أو إغلاقه أو إدخال تكلفته."],
    ["Tap **New job** to open a job yourself.","اضغط **أمر عمل جديد** لفتح عمل بنفسك.","a[href=\"#/maintenance/new\"]"],
    ["Tap **Excel** to download the list you see.","اضغط **إكسل** لتنزيل القائمة المعروضة.","[data-xlsx]"]
  ],
  tips: [
    ["The bell tells you about new requests, and about work that is finished and waits for your check.","يخبرك الجرس بالطلبات الجديدة، وبالأعمال المنتهية التي تنتظر فحصك."],
    ["Jobs are sorted with work in progress first, then by priority and due date.","تُرتب الأعمال بحيث يظهر ما هو قيد التنفيذ أولًا، ثم حسب الأولوية وتاريخ الاستحقاق."],
    ["When you come from Vehicles & Equipment, only that item's jobs show; tap **Show all** to see every job.","عند القدوم من المركبات والمعدات تظهر أعمال تلك المركبة أو المعدة فقط، اضغط **عرض الكل** لرؤية كل الأعمال."]
  ],
});
H("schedules", "MAINT_SUPERVISOR", {
  title: ["Mandatory Schedules","الجداول الإلزامية"],
  what: ["Repeating work such as vehicle services or pest control. A job is created automatically before each due date.","أعمال متكررة مثل صيانة المركبات ومكافحة الحشرات. يُنشأ العمل تلقائيًا قبل كل موعد استحقاق."],
  steps: [
    ["Tap **Add schedule** and fill in **Work to do**, **Type**, **Priority** and **Where**.","اضغط **إضافة جدول** واملأ **أعمال للتنفيذ** و**النوع** و**الأولوية** و**المكان**.","#sadd"],
    ["Set **Repeat every** and **Unit**, the **Next due date**, and **Create the job … days before**.","حدّد **التكرار كل** و**الوحدة** و**تاريخ الاستحقاق القادم** و**أنشئ أمر العمل قبل … يوم**."],
    ["Optionally choose a **Technician** or **Contractor**, add a **Checklist / details**, and tap **Save**.","اختر إن شئت **الفني** أو **المقاول**، وأضف **قائمة التحقق / التفاصيل**، ثم اضغط **حفظ**."],
    ["**Next due** turns red when the date has passed; **Open job** opens the current job.","يظهر **الاستحقاق القادم** بالأحمر إذا فات موعده، ويفتح **فتح أمر العمل** العمل الحالي."],
    ["Tap **Edit** to change a schedule, or set **Status** to **Paused** to stop it.","اضغط **تعديل** لتغيير الجدول، أو اجعل **الحالة** **متوقف** لإيقافه.","[data-edit]"]
  ],
  tips: [
    ["Each schedule has one open job at a time; the next is created after it is closed.","لكل جدول عمل مفتوح واحد في كل مرة، ويُنشأ التالي بعد إغلاقه."],
    ["When a job is created, the next due date moves forward by itself.","عند إنشاء العمل يتقدم تاريخ الاستحقاق القادم تلقائيًا."]
  ],
});
H("documents", "MAINT_SUPERVISOR", {
  title: ["Licenses & Documents","التراخيص والوثائق"],
  what: ["Government licenses, certificates and vehicle papers, with expiry reminders.","التراخيص الحكومية والشهادات وأوراق المركبات، مع تنبيهات الانتهاء."],
  steps: [
    ["Use the tabs **All**, **Expired**, **Expiring soon** and **Valid**; each shows a count.","استخدم التبويبات **الكل** و**منتهية** و**تنتهي قريبًا** و**سارية**، ويظهر بجانب كل منها العدد.",".seg"],
    ["Tap **Add document** and fill in the **Type**, **Name**, where it belongs, **Reference / license no.**, **Expires on** and **Warn … days before**.","اضغط **إضافة وثيقة** واملأ **النوع** و**الاسم** ومكانها و**المرجع / رقم الترخيص** و**تاريخ الانتهاء** و**التنبيه قبل … يوم**.","#dadd"],
    ["Tap **Start renewal job** and pick who will do it; the job number then shows under **Renewal**.","اضغط **بدء أمر عمل التجديد** واختر من سينفذه، فيظهر رقم العمل تحت **التجديد**.","[data-job]"],
    ["When a document is renewed, tap **Renewed**, enter the **New expiry date**, then **Save renewal**.","عند تجديد الوثيقة اضغط **تم التجديد** وأدخل **تاريخ الانتهاء الجديد** ثم **حفظ التجديد**.","[data-renew]"],
    ["Tap **Edit** to correct a document or make it **Inactive (no longer needed)**.","اضغط **تعديل** لتصحيح الوثيقة أو جعلها **غير نشط (لم يعد مطلوبًا)**.","[data-edit]"],
    ["Tap **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة.","[data-xlsx]"]
  ],
  tips: [
    ["The new expiry date must be after the current one.","يجب أن يكون تاريخ الانتهاء الجديد بعد التاريخ الحالي."],
    ["Closing a renewal job also asks for the new expiry date.","إغلاق عمل التجديد يطلب أيضًا تاريخ الانتهاء الجديد."]
  ],
});
H("assets", "MAINT_SUPERVISOR", {
  title: ["Vehicles & Equipment","المركبات والمعدات"],
  what: ["The register of everything maintenance looks after: where each vehicle or piece of equipment is, whether it works, its warranty and what it has cost.","سجل كل ما تعتني به الصيانة: مكان كل مركبة أو معدة، وهل تعمل، وضمانها، وما كلّفته."],
  steps: [
    ["Tap **Add**. Choose **Vehicle or equipment** and the **Type** (fryer, oven, freezer, van…), then fill in the **Name**, **Brand**, **Model** and **Plate / serial no.**","اضغط **إضافة**. اختر **مركبة أو معدة** و**النوع** (قلاية، فرن، فريزر، فان…)، ثم املأ **الاسم** و**العلامة التجارية** و**الطراز** و**رقم اللوحة / التسلسلي**.","#aadd"],
    ["Leave the **Asset code** empty: the system gives the next one (EQ-0001 for equipment, VH-0001 for vehicles).","اترك **رمز الأصل** فارغًا: يعطي النظام الرمز التالي (EQ-0001 للمعدات و VH-0001 للمركبات)."],
    ["Set **Kept at** (and the branch if it is at a branch), the **Driver (vehicles)** for a van, and **Bought on**, **Bought from** and **Warranty until** if you know them. Then **Save**: its own page opens.","حدّد **موجود في** (والفرع إن كانت في فرع)، و**السائق (للمركبات)** للفان، و**تاريخ الشراء** و**اشتُريت من** و**الضمان حتى** إن كنت تعرفها. ثم **حفظ**: تُفتح صفحتها."],
    ["Use **Find** and the **Type**, **Where** and **Status** lists to narrow the list. **Status** starts on **Not retired**.","استخدم **بحث** وقوائم **النوع** و**أين** و**الحالة** لتضييق القائمة. تبدأ **الحالة** على **غير المستبعدة**.","#af"],
    ["The tiles count what is **Working**, **Out of order** and **Under repair**, and warranties ending in 30 days. Tap one to list them.","تعدّ المربعات ما **تعمل** و**معطلة** و**قيد الإصلاح**، والضمانات التي تنتهي خلال 30 يومًا. اضغط أيًّا منها لعرضها.",".tiles"],
    ["Tick some rows and tap **Print labels**, or tap it with nothing ticked to print a label for every row shown.","حدّد بعض الأسطر واضغط **طباعة الملصقات**، أو اضغطه دون تحديد لطباعة ملصق لكل سطر ظاهر.","#alabels"],
    ["Tap **Scan label** to scan a QR label with the camera (or type the asset code) and open that asset.","اضغط **مسح الملصق** لمسح ملصق QR بالكاميرا (أو كتابة رمز الأصل) وفتح ذلك الأصل.","#ascan"],
    ["Tap a row to open the asset. **Excel** downloads the list as shown.","اضغط على أي سطر لفتح الأصل. ويُنزّل **إكسل** القائمة كما تظهر."]
  ],
  tips: [
    ["Add the equipment once with its brand, serial and warranty: a repair company will ask for them.","أضف المعدة مرة واحدة بعلامتها ورقمها التسلسلي وضمانها، فشركة الإصلاح ستسألك عنها."],
    ["Retired items are not offered when someone reports a problem, and their history stays.","العناصر المستبعدة لا تظهر عند الإبلاغ عن مشكلة، ويبقى سجلها محفوظًا."],
    ["**Cost SAR** is everything maintenance has spent on it: contractor bills, own costs and parts from stock.","**التكلفة (ريال)** هي كل ما صرفته الصيانة عليها: فواتير المقاولين والتكاليف الداخلية والقطع من المخزون."]
  ],
});
H("assets/:id", "MAINT_SUPERVISOR", {
  title: ["One vehicle or piece of equipment","مركبة أو معدة واحدة"],
  what: ["Everything about one asset: its details, status, warranty, jobs, schedules, documents, what it has cost and where it has been.","كل شيء عن أصل واحد: بياناته وحالته وضمانه وأعماله وجداوله ووثائقه وما كلّفه وأين كان."],
  steps: [
    ["Tap **Move** when it goes to another branch, the warehouse, the factory or head office. Choose **Move to**, add a note if you like, and it is kept in the **History**.","اضغط **نقل** عندما تنتقل إلى فرع آخر أو المستودع أو المصنع أو المكتب الرئيسي. اختر **نقل إلى** وأضف ملاحظة إن شئت، ويُحفظ ذلك في **السجل**.","#amove"],
    ["Tap **Change status** to set **Working**, **Out of order**, **Under repair** or **Retired**. Retiring needs a reason (sold, scrapped, stolen…).","اضغط **تغيير الحالة** لتحديد **تعمل** أو **معطلة** أو **قيد الإصلاح** أو **مستبعدة**. يحتاج الاستبعاد إلى سبب (بيعت، أُتلفت، سُرقت…).","#astatus"],
    ["Tap **Edit** to change its details, driver or warranty.","اضغط **تعديل** لتغيير بياناته أو سائقه أو ضمانه.","#aedit"],
    ["Tap **Report a problem** to open a job with this asset already chosen, or **Print label** for its QR label.","اضغط **الإبلاغ عن مشكلة** لفتح عمل وهذا الأصل مختار مسبقًا، أو **طباعة الملصق** لملصق QR الخاص به."],
    ["The tiles and **Maintenance spent by year** show what it has cost. **Jobs** lists every job on it; tap one to open it.","تعرض المربعات و**ما صُرف على الصيانة حسب السنة** ما كلّفه. وتعرض **الأعمال** كل عمل عليه؛ اضغط أيًّا منها لفتحه."]
  ],
  tips: [
    ["Jobs change the status by themselves: a problem reported as **It has stopped working** makes it **Out of order**, starting the work makes it **Under repair**, and closing the last open job makes it **Working** again.","الأعمال تغيّر الحالة تلقائيًا: البلاغ المرسل مع **توقفت عن العمل** يجعلها **معطلة**، وبدء العمل يجعلها **قيد الإصلاح**، وإغلاق آخر عمل مفتوح يعيدها **تعمل**."],
    ["If a report is rejected or cancelled before any work began, it goes back to **Working**.","إذا رُفض البلاغ أو أُلغي قبل بدء أي عمل، تعود إلى **تعمل**."],
    ["The **History** can never be changed or deleted.","لا يمكن تعديل **السجل** أو حذفه أبدًا."]
  ],
});
H("asset-labels", "MAINT_SUPERVISOR", {
  title: ["Asset labels","ملصقات الأصول"],
  what: ["A sheet of QR labels to stick on vehicles and equipment. Scanning one with any phone camera opens that asset's page.","ورقة ملصقات QR لتلصقها على المركبات والمعدات. مسح أي ملصق بكاميرا أي جوال يفتح صفحة ذلك الأصل."],
  steps: [
    ["Tap **Print**, cut the labels out and stick each one where it can be seen and stays dry.","اضغط **طباعة**، وقصّ الملصقات، والصق كلًّا منها في مكان ظاهر لا يبتل.","[data-print]"],
    ["Each label shows the asset code, name and place, so it can be read without a phone too.","يعرض كل ملصق رمز الأصل واسمه ومكانه، فيمكن قراءته دون جوال أيضًا."]
  ],
  tips: [
    ["Print the labels from the live system address, not a test one: the label opens the address it was printed from.","اطبع الملصقات من عنوان النظام الفعلي لا من نسخة تجريبية، لأن الملصق يفتح العنوان الذي طُبع منه."],
    ["A label stays right after a move: the page always shows where the asset is now.","يبقى الملصق صحيحًا بعد النقل، فالصفحة تعرض دائمًا مكان الأصل الحالي."]
  ],
});
H("technicians", "MAINT_SUPERVISOR", {
  title: ["Technicians","الفنيون"],
  what: ["Your own maintenance staff. Each technician has a login to see and finish their jobs.","فريق الصيانة الداخلي. لكل فني حساب دخول ليرى أعماله وينهيها."],
  steps: [
    ["Tap **Add technician**, enter the **Name**, **Login username** and **First password (min 8)**, then tap **Create login**.","اضغط **إضافة فني** وأدخل **الاسم** و**اسم المستخدم للدخول** و**كلمة المرور الأولى (8 أحرف على الأقل)**، ثم اضغط **إنشاء دخول**.","#tadd"],
    ["Give the technician the username and password; they choose their own password the first time they sign in.","أعطِ الفني اسم المستخدم وكلمة المرور، وسيختار كلمة مروره الخاصة عند أول دخول."],
    ["Check **Open jobs**, **Overdue** and **Done (30 days)** for each technician; tap the open jobs number to see those jobs.","راجع **أوامر العمل المفتوحة** و**متأخر** و**منجز (30 يومًا)** لكل فني، واضغط رقم الأعمال المفتوحة لرؤيتها."],
    ["Tap **Deactivate** when someone leaves: they are signed out at once and cannot sign in. **Activate** brings them back.","اضغط **إيقاف** عند مغادرة أحدهم: يُسجَّل خروجه فورًا ولا يستطيع الدخول. ويعيده **تفعيل**.","[data-act]"]
  ],
  tips: [
    ["Outside contractors are not added here: type a new contractor on a job. Accounts keep their bank details under **Company & Suppliers**.","لا يُضاف المقاولون الخارجيون هنا، بل يُكتب المقاول الجديد داخل العمل. وتحتفظ الحسابات ببياناتهم البنكية في **الشركة والموردون**."],
    ["Inactive technicians cannot be picked on jobs.","لا يمكن اختيار فني غير نشط في الأعمال."]
  ],
});
H("maint-costs", "MAINT_SUPERVISOR", {
  title: ["Maintenance Costs","تكاليف الصيانة"],
  what: ["What finished maintenance jobs cost in a period, excluding VAT.","تكلفة أوامر عمل الصيانة المنجزة خلال فترة، بدون الضريبة."],
  steps: [
    ["Pick **From** and **To** dates and tap **Show**; the screen opens on the current month.","اختر تاريخي **من** و**إلى** ثم اضغط **عرض**، وتفتح الشاشة على الشهر الحالي.","#mcf"],
    ["If a warning says finished jobs have no cost entered, open those jobs and enter the cost.","إذا ظهر تنبيه بأن أعمالًا منجزة بلا تكلفة، فافتح تلك الأعمال وأدخل تكلفتها."],
    ["Read **Total**, **Contractors**, **Own technicians** and **Jobs finished**.","اقرأ **الإجمالي** و**المقاولون** و**الفنيون الداخليون** و**أوامر العمل المنجزة**.",".summary"],
    ["Compare spending **By type**, **By place**, **By contractor** and **By vehicle / equipment**.","قارن الإنفاق **حسب النوع** و**حسب المكان** و**حسب المقاول** و**حسب المركبة / المعدة**."],
    ["Tap a row under **Jobs** to open that job.","اضغط على أي سطر تحت **أوامر العمل** لفتح أمر العمل."],
    ["Tap **Excel** or **Print / PDF** to share the report.","اضغط **إكسل** أو **طباعة / PDF** لمشاركة التقرير.","[data-xlsx]"]
  ],
  tips: [
    ["A job counts in the period of the day it was marked done, even before you close it.","يُحسب العمل في الفترة التي حُدد فيها كمنجز، حتى قبل أن تغلقه."]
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
