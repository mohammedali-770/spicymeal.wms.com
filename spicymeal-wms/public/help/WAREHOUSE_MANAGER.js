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
H("orders/:id", "WAREHOUSE_MANAGER", {
  title: ["Order details","تفاصيل الطلب"],
  what: ["Accept or reject a branch order, change it before dispatch, and see what the branch received.","اقبل طلب الفرع أو ارفضه، وعدّله قبل الإرسال، واطّلع على ما استلمه الفرع."],
  steps: [
    ["For a **Submitted** order, check **Available** and **Stock after**, and type the quantity to send in **Accepted**.","في الطلب **مُرسل** راجع **المتوفر** و**المخزون بعد**، واكتب الكمية التي ستُرسل في **مقبول**."],
    ["**Set all to requested** copies the requested quantities; **Remove** sends none of that item.","**اجعل الكل مثل المطلوب** ينسخ الكميات المطلوبة؛ و**إزالة** لا يرسل شيئًا من ذلك الصنف.","#all-req"],
    ["**Accept & finalize** takes the accepted quantities from your stock and makes the order ready for picking.","**قبول واعتماد** يخصم الكميات المقبولة من مخزونك ويجعل الطلب جاهزًا للتجهيز.","#accept"],
    ["**Reject order** needs a reason; no stock moves and the branch sees the reason.","**رفض الطلب** يحتاج سببًا؛ لا يتحرك المخزون ويرى الفرع السبب.","#reject"],
    ["Until the driver loads it, change the quantities and press **Save changes**; only the difference goes to stock.","إلى أن يحمّله السائق عدّل الكميات واضغط **حفظ التغييرات**؛ ولا يُسجَّل في المخزون إلا الفرق.","#save"],
    ["After dispatch it is read-only, showing **Received**, **Difference** and the branch’s note and photos.","بعد الإرسال يصبح للقراءة فقط، ويعرض **مُستلم** و**الفرق** وملاحظة الفرع وصوره."]
  ],
  tips: [
    ["Lines that take stock below zero are flagged but allowed.","البنود التي تُنزل المخزون تحت الصفر تُميَّز لكنها مسموحة."],
    ["If the branch changed the order meanwhile, accepting is refused — reload the page.","إذا عدّل الفرع الطلب في الأثناء يُرفض القبول — أعد تحميل الصفحة."],
    ["A receiving difference does not change accepted quantities or stock.","فرق الاستلام لا يغيّر الكميات المقبولة ولا المخزون."]
  ],
});
H("_intro", "WAREHOUSE_MANAGER", {
  title: ["Warehouse manager — how your day works","مدير المستودع — كيف يسير يومك"],
  what: ["You accept branch orders, send them out with drivers, receive supplier goods and keep the warehouse stock right.","تقبل طلبات الفروع، وترسلها مع السائقين، وتستلم بضائع الموردين، وتحافظ على صحة مخزون المستودع."],
  steps: [
    ["Start on **Overview** (in **My Day**) to see what needs you today.","ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما يحتاج عملك اليوم."],
    ["In **Daily Orders**, review each submitted order and accept or reject it.","في **الطلبات اليومية** راجع كل طلب مُرسل، ثم اقبله أو ارفضه."],
    ["In **Drivers & Picking**, put each section in a car (frozen and chicken in one, dry and drinks in another), for warehouse and factory orders alike, then print the sheets.","في **السائقون والتجهيز** ضع كل قسم في سيارة (المجمدات والدجاج في واحدة، والجافة والمشروبات في أخرى)، لطلبات المستودع والمصنع معًا، ثم اطبع الأوراق."],
    ["Order from suppliers in **Purchase Orders**.","اطلب من الموردين في **أوامر الشراء**."],
    ["Record arriving goods with **Receive delivery**, or in **Supplier Receiving**.","سجّل البضائع الواصلة من **استلام التوريد** أو في **استلام الموردين**."],
    ["Daily, use **Stock Count**, **Expiry Dates** and **Write-offs & Returns**.","يوميًا استخدم **جرد المخزون** و**تواريخ الانتهاء** و**الشطب والمرتجعات**."],
    ["Give drivers tasks and follow their results in **Drivers**.","أعطِ السائقين مهامًا وتابع نتائجهم في **السائقون**."],
    ["Each week, review **Losses**, **Branch Stock** and **Accepted Report**.","كل أسبوع راجع **الفاقد** و**مخزون الفروع** و**تقرير المقبول**."]
  ],
  tips: [
    ["Use **Messages**, **Calendar** and **Maintenance** to work with other teams.","استخدم **الرسائل** و**التقويم** و**الصيانة** للتنسيق مع الفرق الأخرى."],
    ["Nothing dated in a month closed by accounts can be changed.","لا يمكن تغيير أي شيء بتاريخ شهر أقفلته الحسابات."]
  ],
});
H("_intro", "FACTORY", {
  title: ["Factory manager — how your day works","مدير المصنع — كيف يسير يومك"],
  what: ["You plan and record production, buy raw material, and accept and send out the branches’ factory orders.","تخطط للإنتاج وتسجّله، وتشتري المواد الخام، وتقبل طلبات الفروع من المصنع وترسلها."],
  steps: [
    ["Start on **Overview** (in **My Day**) to see what needs you today.","ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما يحتاج عملك اليوم."],
    ["Open **Production Plan** to see what to make tomorrow.","افتح **خطة الإنتاج** لترى ما يجب إنتاجه للغد."],
    ["Buy raw material in **Purchase Orders**, or record direct buys in **Purchases**.","اشترِ المواد الخام من **أوامر الشراء**، أو سجّل المشتريات المباشرة في **المشتريات**."],
    ["After each batch, record it in **Production** and print its **Labels**.","بعد كل دفعة سجّلها في **الإنتاج** واطبع **الملصقات** الخاصة بها."],
    ["In **Daily Orders**, review and accept the branch orders.","في **الطلبات اليومية** راجع طلبات الفروع واقبلها."],
    ["The warehouse manager chooses the cars. In **Drivers & Picking**, see what each car takes from the factory and **Mark loaded** when it leaves.","مدير المستودع يختار السيارات. في **السائقون والتجهيز** شاهد ما تأخذه كل سيارة من المصنع واضغط **تسجيل التحميل** عند مغادرتها."],
    ["Daily, use **Stock Count**, **Expiry Dates** and **Write-offs & Returns**.","يوميًا استخدم **جرد المخزون** و**تواريخ الانتهاء** و**الشطب والمرتجعات**."],
    ["Each week, check **Yield Check** and keep **Recipes** up to date.","كل أسبوع راجع **فحص الإنتاجية** وحدّث **الوصفات**."]
  ],
  tips: [
    ["Use **Messages**, **Calendar** and **Maintenance** to work with other teams.","استخدم **الرسائل** و**التقويم** و**الصيانة** للتنسيق مع الفرق الأخرى."],
    ["Drivers are added and tracked by the warehouse manager.","إضافة السائقين ومتابعتهم من مهام مدير المستودع."]
  ],
});
H("home", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Overview","نظرة عامة"],
  what: ["Your daily overview of branch orders, stock alerts and receiving differences.","نظرة يومية على طلبات الفروع وتنبيهات المخزون وفروقات الاستلام."],
  steps: [
    ["Tap **Review orders** to see the orders waiting for your approval.","اضغط **مراجعة الطلبات** لترى الطلبات التي تنتظر موافقتك."],
    ["Tap a tile to open its list, for example **Need a driver**, **Items to reorder** or **Expired or expiring this week**.","اضغط على أي مربع لفتح قائمته، مثل **تحتاج سائقًا** و**أصناف لإعادة الطلب** و**منتهي أو ينتهي هذا الأسبوع**.",".tiles"],
    ["**Branches not ordered today** shows which branches have not ordered yet.","**فروع لم تطلب اليوم** يبيّن الفروع التي لم تطلب بعد."],
    ["**Stock alerts** lists items that are out, at their reorder level, or requested beyond stock; tap a row for the item’s history.","**تنبيهات المخزون** تعرض الأصناف النافدة، أو التي بلغت حد إعادة الطلب، أو المطلوب منها أكثر من المخزون؛ اضغط على السطر لرؤية حركة الصنف."],
    ["**Set reorder levels** opens Inventory.","**تحديد حدود إعادة الطلب** يفتح المخزون."],
    ["**Short items without a reason** and **Returns from branches to confirm** open the Short Deliveries and Branch Returns pages.","**نواقص بلا سبب** و**مرتجعات من الفروع بانتظار التأكيد** يفتحان صفحتي النواقص في التوصيل ومرتجعات الفروع."],
    ["**Receiving differences** shows what branches received in a different quantity in the last 14 days; tap a row to open the order.","**فروقات الاستلام** تعرض ما استلمته الفروع بكمية مختلفة خلال آخر 14 يومًا؛ اضغط على السطر لفتح الطلب."]
  ],
  tips: [
    ["The screen updates itself when something changes, unless you are typing.","تتحدث الشاشة تلقائيًا عند حدوث تغيير، إلا إذا كنت تكتب."]
  ],
});
H("orders", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Daily Orders","الطلبات اليومية"],
  what: ["All branch orders sent to your warehouse or factory. Open them to accept or reject.","كل طلبات الفروع المرسلة إلى مستودعك أو مصنعك. افتحها لقبولها أو رفضها."],
  steps: [
    ["Choose the **Date**, **Branch** and **Status**; the list changes at once.","اختر **التاريخ** و**الفرع** و**الحالة**؛ تتغير القائمة فورًا.","#f-date"],
    ["Tap **Any date** to see orders of every day.","اضغط **أي تاريخ** لرؤية طلبات كل الأيام.","#f-any"],
    ["Choose **Received with differences** to find orders a branch received in a different quantity.","اختر **مُستلم مع فروقات** لتجد الطلبات التي استلمها الفرع بكمية مختلفة.","#f-status"],
    ["Tap an order (submitted ones show **Review**), adjust the accepted quantities, then **Accept & finalize** or **Reject order**.","اضغط على الطلب (المرسل منها يظهر عليه **مراجعة**)، وعدّل الكميات المقبولة، ثم **قبول واعتماد** أو **رفض الطلب**."],
    ["For one date with no branch or status chosen, a line at the bottom lists the branches that have not ordered.","عند اختيار تاريخ واحد دون فرع أو حالة، يظهر في الأسفل سطر بالفروع التي لم تطلب."]
  ],
  tips: [
    ["Accepting takes the quantities out of stock; you are warned if stock would go below zero.","القبول يخصم الكميات من المخزون، ويظهر لك تنبيه إذا كان المخزون سينزل تحت الصفر."],
    ["Accepted quantities can be changed until the order is dispatched.","يمكن تعديل الكميات المقبولة حتى يتم إرسال الطلب."],
    ["Rejecting needs a reason, which the branch sees.","الرفض يحتاج سببًا يراه الفرع."],
    ["The bell tells you at once when a branch sends an order, and again if it is still waiting after 2 hours. An **Urgent** order is a second order for the same day, with the branch’s reason; accept or reject it like any other.","يخبرك الجرس فور إرسال فرع لطلب، ومرة أخرى إذا بقي بانتظارك بعد ساعتين. الطلب **العاجل** طلب ثانٍ لليوم نفسه مع سبب الفرع؛ اقبله أو ارفضه كأي طلب."]
  ],
});
H("short-deliveries", "WAREHOUSE_MANAGER", {
  title: ["Short Deliveries","النواقص في التوصيل"],
  what: ["Items a branch received less of than you sent. Each one needs a reason, so that losses can be followed.","أصناف استلم الفرع منها أقل مما أرسلت. كل صنف يحتاج سببًا حتى تُتابَع الخسائر."],
  steps: [
    ["For each item, choose the **Reason**: **Loading mistake**, **Driver**, **Damaged** or **Counting mistake**, add a **Note** if useful, and press **Save the reasons**.","لكل صنف اختر **السبب**: **خطأ في التحميل** أو **السائق** أو **تالف** أو **خطأ في العدّ**، وأضف **ملاحظة** إن لزم، واضغط **حفظ الأسباب**.",".card"],
    ["Press **Open the order** to see the receiving and its photos.","اضغط **فتح الطلب** لرؤية الاستلام وصوره."],
    ["The table below shows the reasons of the last 90 days; **Change** corrects one.","يعرض الجدول أدناه أسباب آخر 90 يومًا، و**تغيير** يصحح أحدها."]
  ],
  tips: [
    ["**Loading mistake** and **Driver** cost your warehouse or factory in the books; **Damaged**, **Counting mistake** and items without a reason cost the branch.","**خطأ في التحميل** و**السائق** يتحمل تكلفتهما مستودعك أو مصنعك في الدفاتر؛ أما **تالف** و**خطأ في العدّ** والأصناف بلا سبب فيتحملها الفرع."],
    ["The bell tells you when a branch confirms a short delivery, and reminds you each morning while items are still without a reason.","يخبرك الجرس عندما يؤكد فرع استلامًا ناقصًا، ويذكّرك كل صباح ما دامت هناك أصناف بلا سبب."]
  ],
});
H("returns", "WAREHOUSE_MANAGER", {
  title: ["Branch Returns","مرتجعات الفروع"],
  what: ["Goods a branch sends back to you with a reason and photos. Confirm what arrives, and it goes back into stock.","بضاعة يعيدها فرع إليك مع السبب والصور. أكد ما يصل فيعود إلى المخزون."],
  steps: [
    ["When the goods arrive, press **Arrived**, correct the quantities if less came, and **Confirm**.","عند وصول البضاعة اضغط **وصل**، وصحح الكميات إن وصل أقل، ثم **تأكيد**.",".card"],
    ["Press **Refuse** with a reason if the goods did not come or cannot be taken back; nothing goes into stock.","اضغط **رفض** مع السبب إذا لم تصل البضاعة أو لا يمكن قبولها؛ لا يدخل شيء إلى المخزون."]
  ],
  tips: [
    ["What you confirm is recorded as a stock adjustment of kind **Branch return**, and the branch is told. A return for the reason **Damaged** is written off at once, so it never counts as usable stock.","ما تؤكده يُسجَّل تسوية مخزون من نوع **مرتجع فرع**، ويُبلَّغ الفرع. المرتجع بسبب **تالف** يُشطب فورًا فلا يُحسب مخزونًا صالحًا."]
  ],
});
H("picking", "FACTORY", {
  title: ["Drivers & Picking","السائقون والتجهيز"],
  what: ["What each car takes from the factory on one day. The warehouse manager chooses the cars.","ما تأخذه كل سيارة من المصنع في يوم واحد. مدير المستودع هو من يختار السيارات."],
  steps: [
    ["Choose the day in the date box.","اختر اليوم من خانة التاريخ.","#pdate"],
    ["Each car’s card shows **Load at the factory** with the total per item, then its stops with the factory sections for each branch.","تعرض بطاقة كل سيارة **التحميل من المصنع** مع الإجمالي لكل صنف، ثم توقفاتها مع أقسام المصنع لكل فرع.",".board"],
    ["Tap **Print sheet** or **Print all** to prepare the goods.","اضغط **طباعة الورقة** أو **طباعة الكل** لتجهيز البضاعة.","#print-all"],
    ["When the car leaves, tap **Mark loaded**; its factory sections are then on the way.","عند مغادرة السيارة اضغط **تسجيل التحميل**؛ فتصبح أقسام المصنع فيها في الطريق."]
  ],
  tips: [
    ["The driver’s **Loaded** button at the factory does the same.","زر **تم التحميل** لدى السائق في المصنع يقوم بالشيء نفسه."]
  ],
});
H("picking", "WAREHOUSE_MANAGER", {
  title: ["Drivers & Picking","السائقون والتجهيز"],
  what: ["Accepted warehouse and factory orders for one day, loaded by section: one car can carry frozen and chicken, another dry items and drinks.","طلبات المستودع والمصنع المقبولة ليوم واحد، تُحمّل حسب القسم: سيارة تحمل المجمدات والدجاج، وأخرى الجافة والمشروبات."],
  steps: [
    ["Choose the day in the date box.","اختر اليوم من خانة التاريخ.","#pdate"],
    ["In **Sections → cars**, choose a car for each section; it puts that section of every branch in that car (saved at once). Or tap **Apply usual cars**.","في **الأقسام ← السيارات** اختر سيارة لكل قسم؛ فيوضع هذا القسم لكل الفروع في تلك السيارة (يُحفظ فورًا). أو اضغط **تطبيق السيارات المعتادة**.","#defaults"],
    ["Under **Needs a car**, or in a car’s card, move one branch’s section to another car, or change the stop number.","في **تحتاج سيارة** أو في بطاقة السيارة انقل قسم فرع واحد إلى سيارة أخرى، أو غيّر رقم المحطة.",".board"],
    ["Each car’s card shows what to load at the warehouse and at the factory, then one stop per branch. Tap **Print sheet** or **Print all**.","تعرض بطاقة كل سيارة ما يُحمّل من المستودع ومن المصنع، ثم توقفًا واحدًا لكل فرع. اضغط **طباعة الورقة** أو **طباعة الكل**.","#print-all"],
    ["When the car is loaded, tap **Mark loaded**. An order is on its way once all its sections are loaded; the branch can then receive.","عند انتهاء التحميل اضغط **تسجيل التحميل**. يصبح الطلب في الطريق عندما تُحمّل كل أقسامه؛ وبعدها يستطيع الفرع الاستلام."],
    ["In **Usual cars & routes**, set each section’s usual car, each branch’s usual driver and **Stop #**, or add a driver.","في **السيارات والمسارات المعتادة** حدّد السيارة المعتادة لكل قسم، والسائق المعتاد و**رقم المحطة** لكل فرع، أو أضف سائقًا."]
  ],
  tips: [
    ["A section with no usual car goes with the branch’s usual driver.","القسم الذي ليس له سيارة معتادة يذهب مع سائق الفرع المعتاد."],
    ["Once a section is loaded its quantities are locked; the other sections of the order can still change.","بعد تحميل قسم تُقفل كمياته؛ أما بقية أقسام الطلب فيمكن تغييرها."]
  ],
});
H("drivers", "WAREHOUSE_MANAGER", {
  title: ["Drivers","السائقون"],
  what: ["How each driver is doing: deliveries, receiving differences and tasks. You also add new drivers here.","أداء كل سائق: التوصيلات وفروقات الاستلام والمهام. ومن هنا تضيف سائقًا جديدًا."],
  steps: [
    ["Choose **From** and **To**, then tap **Update**. The last 30 days are shown at first.","اختر **من** و**إلى** ثم اضغط **تحديث**. تظهر آخر 30 يومًا في البداية.","#df"],
    ["Read each row: stops, delivered, **Orders with differences**, **Units short**, **Tasks done**, open and overdue tasks, and **Avg task time**.","اقرأ كل سطر: المحطات، والمُوصل، و**طلبات بها فروقات**، و**الوحدات الناقصة**، و**المهام المنجزة**، والمهام المفتوحة والمتأخرة، و**متوسط وقت المهمة**."],
    ["Tap a driver to open his page, give him a task or change his details.","اضغط على السائق لفتح صفحته، أو إعطائه مهمة، أو تعديل بياناته."],
    ["To add a driver, fill in **Name** and **Phone**, and if he needs a login, a **Login username** and **Password**; then tap **Add driver**.","لإضافة سائق اكتب **الاسم** و**الجوال**، وإن احتاج دخولًا للنظام فاكتب **اسم المستخدم للدخول** و**كلمة المرور**، ثم اضغط **إضافة سائق**.","#nd"]
  ],
  tips: [
    ["A new driver with a login must choose his own password the first time he signs in.","السائق الجديد الذي له دخول يجب أن يختار كلمة مروره عند أول تسجيل دخول."],
    ["Differences are what branches reported when they received the order.","الفروقات هي ما أبلغت عنه الفروع عند استلام الطلب."]
  ],
});
H("drivers/:id", "WAREHOUSE_MANAGER", {
  title: ["Driver page","صفحة السائق"],
  what: ["One driver’s results for the last 30 days, his tasks and his deliveries.","نتائج سائق واحد لآخر 30 يومًا، ومهامه، وتوصيلاته."],
  steps: [
    ["Read the tiles: stops delivered, receiving differences, units short and tasks.","اقرأ المربعات: المحطات المُوصَّلة، وفروقات الاستلام، والوحدات الناقصة، والمهام."],
    ["Under **Give a task**, type the **Task**, add **Details (optional)** and a **Due date**, then tap **Assign task**.","في **إعطاء مهمة** اكتب **المهمة**، وأضف **التفاصيل (اختياري)** و**تاريخ الاستحقاق**، ثم اضغط **إسناد مهمة**.","#nt"],
    ["The driver sees it in **My Tasks**; when he marks it done, his note shows in **Tasks**.","يراها السائق في **مهامي**، وعندما ينجزها تظهر ملاحظته في **المهام**."],
    ["Tap **Cancel** beside an open task to cancel it.","اضغط **إلغاء** بجانب مهمة مفتوحة لإلغائها."],
    ["In **Driver details**, change the **Name** or **Phone**, or untick **Active**, then tap **Save**.","في **بيانات السائق** غيّر **الاسم** أو **الجوال**، أو أزل علامة **نشط**، ثم اضغط **حفظ**.","#ed"],
    ["In **Deliveries**, tap a row to open that order. **All drivers** goes back.","في **التوصيلات** اضغط على السطر لفتح الطلب. و**كل السائقين** للرجوع."]
  ],
  tips: [
    ["Unticking **Active** also switches off his login and signs him out; an inactive driver cannot be assigned orders.","إزالة علامة **نشط** توقف دخوله للنظام وتخرجه منه، ولا يمكن إسناد طلبات لسائق غير نشط."]
  ],
});
H("supplier", "FACTORY", {
  title: ["Purchases","المشتريات"],
  what: ["Record raw chicken and other goods bought without a purchase order. Stock goes up when you confirm.","سجّل الدجاج الخام والبضائع الأخرى المشتراة بدون أمر شراء. يزيد المخزون عند التأكيد."],
  steps: [
    ["Enter the **Supplier**, the **Date received** and, if you have it, the **Supplier invoice no.**","أدخل **المورد** و**تاريخ الاستلام**، و**رقم فاتورة المورد** إن وُجد.","#sup"],
    ["On each line, pick the item and enter the **Quantity received**; **Unit price SAR**, **Expiry date** and **Weight kg** are optional.","في كل بند اختر الصنف وأدخل **الكمية المستلمة**؛ و**سعر الوحدة (ريال)** و**تاريخ الانتهاء** و**الوزن كجم** اختيارية.","#rl"],
    ["**+ Add line** (or Enter in a quantity box) adds an item; **Remove** deletes one.","**+ إضافة بند** (أو Enter في خانة الكمية) يضيف صنفًا؛ و**إزالة** تحذفه.","#addl"],
    ["Add a **Note (optional)** if needed.","أضف **ملاحظة (اختياري)** عند الحاجة.","#rnote"],
    ["Write **Why is there no purchase order?** It is required, and the CFO is told.","اكتب **لماذا لا يوجد أمر شراء؟** وهو مطلوب، ويُبلَّغ به المدير المالي.","#rwhy"],
    ["Tap **Confirm receipt**, check, then **Confirm & add to stock**.","اضغط **تأكيد الاستلام**، وراجع، ثم **تأكيد وإضافة للمخزون**.","#rsave"],
    ["The list below shows recent purchases and who recorded them.","تعرض القائمة في الأسفل المشتريات الأخيرة ومن سجّلها."]
  ],
  tips: [
    ["For goods on a purchase order, use **Receive delivery** on that order instead.","للبضائع التي لها أمر شراء استخدم **استلام التوريد** في ذلك الأمر بدلًا من هنا."],
    ["A repeated invoice number shows **Possible duplicate**; **Save anyway** needs a reason.","رقم الفاتورة المكرر يظهر معه **تكرار محتمل**؛ و**حفظ على أي حال** يحتاج سببًا."],
    ["On a phone, the barcode button scans the item.","على الجوال، زر الباركود يمسح الصنف."]
  ],
});
H("supplier", "WAREHOUSE_MANAGER", {
  title: ["Supplier Receiving","استلام الموردين"],
  what: ["Record goods that arrived from a supplier without a purchase order. Stock goes up when you confirm.","سجّل البضائع التي وصلت من مورد بدون أمر شراء. يزيد المخزون عند التأكيد."],
  steps: [
    ["Enter the **Supplier**, the **Date received** and, if you have it, the **Supplier invoice no.**","أدخل **المورد** و**تاريخ الاستلام**، و**رقم فاتورة المورد** إن وُجد.","#sup"],
    ["On each line, pick the item and enter the **Quantity received**; **Unit price SAR** and **Expiry date** are optional.","في كل بند اختر الصنف وأدخل **الكمية المستلمة**؛ و**سعر الوحدة (ريال)** و**تاريخ الانتهاء** اختياريان.","#rl"],
    ["**+ Add line** (or Enter in a quantity box) adds an item; **Remove** deletes one.","**+ إضافة بند** (أو Enter في خانة الكمية) يضيف صنفًا؛ و**إزالة** تحذفه.","#addl"],
    ["Add a **Note (optional)** if needed.","أضف **ملاحظة (اختياري)** عند الحاجة.","#rnote"],
    ["Write **Why is there no purchase order?** It is required, and the CFO is told.","اكتب **لماذا لا يوجد أمر شراء؟** وهو مطلوب، ويُبلَّغ به المدير المالي.","#rwhy"],
    ["Tap **Confirm receipt**, check, then **Confirm & add to stock**.","اضغط **تأكيد الاستلام**، وراجع، ثم **تأكيد وإضافة للمخزون**.","#rsave"],
    ["**Recent receipts** below shows what was recorded and by whom.","**الاستلامات الأخيرة** في الأسفل تعرض ما سُجّل ومن سجّله."]
  ],
  tips: [
    ["For goods on a purchase order, use **Receive delivery** on that order instead.","للبضائع التي لها أمر شراء استخدم **استلام التوريد** في ذلك الأمر بدلًا من هنا."],
    ["A repeated invoice number shows **Possible duplicate**; **Save anyway** needs a reason.","رقم الفاتورة المكرر يظهر معه **تكرار محتمل**؛ و**حفظ على أي حال** يحتاج سببًا."],
    ["On a phone, the barcode button scans the item.","على الجوال، زر الباركود يمسح الصنف."]
  ],
});
H("quotes", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Quotation Requests","طلبات عروض الأسعار"],
  what: ["The prices you asked suppliers for on WhatsApp, and what they answered.","الأسعار التي طلبتها من الموردين عبر واتساب، وردودهم."],
  steps: [
    ["Tap **Ask for a quotation** to ask one or more suppliers for a price.","اضغط **اطلب عرض سعر** لطلب السعر من مورد أو أكثر.","a[href=\"#/quotes/new\"]"],
    ["The **Status** shows whether you are waiting for a price, have one, or already ordered.","توضح **الحالة** هل تنتظر السعر أم وصل أم تم الطلب."],
    ["Tap a request to read the answer and save the price.","اضغط على الطلب لقراءة الرد وحفظ السعر."]
  ],
  tips: [
    ["You can also start from a low item in **Inventory**, **Stock alerts** or **Suggested orders**.","يمكنك البدء أيضًا من صنف منخفض في **المخزون** أو **تنبيهات المخزون** أو **طلبات مقترحة**."],
    ["Nothing is sent to a supplier until you press Send.","لا يُرسل شيء إلى أي مورد حتى تضغط إرسال."]
  ],
});
H("quotes/new", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Ask for a quotation","اطلب عرض سعر"],
  what: ["Ask suppliers for a price. Each one gets a WhatsApp message with only the items they sell.","اطلب السعر من الموردين. تصل إلى كل منهم رسالة واتساب فيها الأصناف التي يبيعها فقط."],
  steps: [
    ["Pick the items and, if you know it, the **Quantity**.","اختر الأصناف، و**الكمية** إن كنت تعرفها.","#ql"],
    ["Under **Send to**, untick a supplier you do not want to ask.","ضمن **إرسال إلى** أزل العلامة عن المورد الذي لا تريد سؤاله.","#qsup"],
    ["Press **Send on WhatsApp**.","اضغط **إرسال عبر واتساب**.","#qsend"]
  ],
  tips: [
    ["If an item has no supplier, press **Add its supplier** on its line.","إذا لم يكن للصنف مورد فاضغط **أضف مورده** في سطره."]
  ],
});
H("quotes/:id", "FACTORY WAREHOUSE_MANAGER ADMIN", {
  title: ["Quotation request","طلب عرض سعر"],
  what: ["One request: the message, the supplier’s answers and the price.","طلب واحد: الرسالة وردود المورد والسعر."],
  steps: [
    ["While the company WhatsApp is not connected, the manager presses **Open WhatsApp**, sends the text, then presses **I sent it**.","ما دام واتساب الشركة غير مربوط، يضغط المدير **فتح واتساب** ويرسل النص ثم يضغط **أرسلتها**."],
    ["When the price comes, the manager presses **Enter the price** and compares it with the last price paid and other suppliers.","عند وصول السعر يضغط المدير **أدخل السعر** ويقارنه بآخر سعر مدفوع وبالموردين الآخرين."],
    ["**Create purchase order** opens an order with this supplier, items and prices already filled in.","**إنشاء أمر شراء** يفتح أمرًا معبأ بهذا المورد والأصناف والأسعار."]
  ],
  tips: [
    ["You can answer the supplier here for 24 hours after their last message; WhatsApp does not allow it later.","يمكن الرد على المورد من هنا خلال 24 ساعة من آخر رسالة له؛ وبعدها لا يسمح واتساب بذلك."]
  ],
});
H("item-suppliers", "FACTORY WAREHOUSE_MANAGER ADMIN", {
  title: ["Item Suppliers","موردو الأصناف"],
  what: ["Who sells each item, and the WhatsApp number to ask for a price.","من يبيع كل صنف، ورقم الواتساب لطلب السعر."],
  steps: [
    ["Press **Add supplier** on an item and enter the name, WhatsApp number and contact person.","اضغط **إضافة مورد** عند الصنف وأدخل الاسم ورقم الواتساب والشخص المسؤول."],
    ["To fill many at once, press **Download Excel**, fill it in and use **Upload Excel**.","لتعبئة أصناف كثيرة دفعة واحدة اضغط **تنزيل Excel** وعبّئه ثم استخدم **رفع Excel**.","#isdown"],
    ["**Supplier numbers** lists every supplier with their number.","**أرقام الموردين** تعرض كل مورد ورقمه.",".seg"],
    ["**Supplier scores** shows how each supplier delivered over the last 180 days. Press **Details** to see the orders behind a score.","**تقييم الموردين** يعرض أداء كل مورد في التوريد خلال آخر 180 يومًا. اضغط **التفاصيل** لمعرفة الأوامر التي بُني عليها التقييم.",".seg"]
  ],
  tips: [
    ["The score is worked out from your purchase orders, deliveries and returns. Nobody types it. It also shows beside the supplier when you ask for a quotation and compare prices.","يُحسب التقييم من أوامر الشراء والتوريدات والمرتجعات، ولا يكتبه أحد. ويظهر أيضًا بجانب المورد عند طلب عرض سعر ومقارنة الأسعار."],
    ["The first supplier of an item is used for **Suggested orders**.","المورد الأول للصنف هو المستخدم في **طلبات مقترحة**."],
    ["An uploaded file only adds suppliers; it never removes any.","الملف المرفوع يضيف الموردين فقط ولا يحذف أحدًا."]
  ],
});
H("po", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Purchase Orders","أوامر الشراء"],
  what: ["Your orders to suppliers, from draft to delivery, with suggestions of what to order.","طلباتك من الموردين من المسودة حتى التسليم، مع اقتراحات لما يجب طلبه."],
  steps: [
    ["Tap **New purchase order** to write an order.","اضغط **أمر شراء جديد** لكتابة طلب.","a[href=\"#/po/new\"]"],
    ["Under **Suggested orders**, see per supplier what is running low, then tap **Create order** to open an order already filled in.","في **طلبات مقترحة** ترى لكل مورد ما يقترب من النفاد، ثم اضغط **إنشاء الطلب** لفتح طلب معبأ مسبقًا."],
    ["Switch between the tabs **Open**, **Delivered** and **Rejected / cancelled**.","تنقّل بين التبويبات **مفتوح** و**تم التوصيل** و**مرفوض / ملغى**.",".seg"],
    ["Tap an order to see it, place it, receive it or print it.","اضغط على الطلب لعرضه أو تأكيده أو استلامه أو طباعته."]
  ],
  tips: [
    ["The bell tells you when the CFO approves or rejects an order that needed approval.","يخبرك الجرس عندما يوافق المدير المالي على أمر كان يحتاج موافقة أو يرفضه."],
    ["Suggestions use the last 28 days of usage, the delivery time and the days of stock to keep, and count what is already on order.","تعتمد الاقتراحات على استهلاك آخر 28 يومًا، ومدة التوريد، وعدد أيام المخزون المطلوب، وتحسب ما هو قيد الطلب."],
    ["The **Delivered** column shows units delivered out of units ordered.","عمود **تم التوصيل** يبيّن الوحدات المسلَّمة من الوحدات المطلوبة."]
  ],
});
H("po/new", "FACTORY WAREHOUSE_MANAGER", {
  title: ["New purchase order","أمر شراء جديد"],
  what: ["Write an order to one supplier, then save it as a draft or place it.","اكتب طلبًا لمورد واحد، ثم احفظه كمسودة أو أكّده."],
  steps: [
    ["Type or choose the **Supplier** and, if known, the **Expected delivery** date.","اكتب أو اختر **المورد**، و**التسليم المتوقع** إن كان معروفًا.","#psup"],
    ["On each line pick the item and enter the **Quantity**; the **Unit price SAR** fills with the last purchase price and can be changed.","في كل بند اختر الصنف وأدخل **الكمية**؛ يُملأ **سعر الوحدة (ريال)** بآخر سعر شراء ويمكن تغييره.","#pl"],
    ["Tap **+ Add line** for more items; **Remove** deletes a line.","اضغط **+ إضافة بند** لأصناف أخرى؛ و**إزالة** تحذف البند.","#padd"],
    ["Add a **Note to the supplier (optional)**.","أضف **ملاحظة للمورد (اختياري)**.","#pnote"],
    ["Tap **Save draft** to finish it later.","اضغط **حفظ كمسودة** لإكماله لاحقًا.","#psave"],
    ["Tap **Place order**: within the approval limit it is approved at once; above it, it goes to the CFO.","اضغط **تأكيد الطلب**: إن كان ضمن حد الموافقة يُعتمد فورًا، وإن تجاوزه يذهب إلى المدير المالي.","#pplace"]
  ],
  tips: [
    ["The limit counts all orders placed with the same supplier that day, so splitting an order does not avoid approval.","الحد يشمل كل الطلبات المؤكدة لنفس المورد في ذلك اليوم، لذلك تقسيم الطلب لا يلغي الحاجة إلى الموافقة."],
    ["Once placed, the order can no longer be changed.","بعد التأكيد لا يمكن تعديل الطلب."]
  ],
});
H("po/:id/edit", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Edit purchase order","تعديل أمر الشراء"],
  what: ["Change a draft order, then save it again or place it. Only drafts can be edited.","عدّل طلبًا في حالة مسودة، ثم احفظه مجددًا أو أكّده. المسودات فقط قابلة للتعديل."],
  steps: [
    ["Check the **Supplier** and the **Expected delivery** date.","راجع **المورد** و**التسليم المتوقع**.","#psup"],
    ["Change items, **Quantity** or **Unit price SAR** on the lines.","غيّر الأصناف أو **الكمية** أو **سعر الوحدة (ريال)** في البنود.","#pl"],
    ["Tap **+ Add line** for more items; **Remove** deletes a line.","اضغط **+ إضافة بند** لأصناف أخرى؛ و**إزالة** تحذف البند.","#padd"],
    ["Update the **Note to the supplier (optional)** if needed.","حدّث **ملاحظة للمورد (اختياري)** عند الحاجة.","#pnote"],
    ["Tap **Save draft** to keep it as a draft, or **Place order** to send it on.","اضغط **حفظ كمسودة** لإبقائه مسودة، أو **تأكيد الطلب** لإرساله.","#pplace"],
    ["Tap **Back** to return to the order without saving.","اضغط **رجوع** للعودة إلى الطلب دون حفظ."]
  ],
  tips: [
    ["Above the approval limit, the order goes to the CFO; within it, it is approved at once.","فوق حد الموافقة يذهب الطلب إلى المدير المالي، وضمنه يُعتمد فورًا."],
    ["Once placed, the order can no longer be changed.","بعد التأكيد لا يمكن تعديل الطلب."]
  ],
});
H("po/:id/receive", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Receive delivery","استلام التوريد"],
  what: ["Record what arrived on an approved purchase order. Stock goes up when you confirm.","سجّل ما وصل على أمر شراء معتمد. يزيد المخزون عند التأكيد."],
  steps: [
    ["Set the **Date received**, the **Supplier invoice no.** if you have it, and a **Note (optional)**.","حدّد **تاريخ الاستلام**، و**رقم فاتورة المورد** إن وُجد، و**ملاحظة (اختياري)**.","#rdate"],
    ["**Arrived now** shows what is still to come; change it to what really arrived (0 if nothing).","خانة **وصل الآن** تعرض المتبقي؛ غيّرها إلى ما وصل فعلًا (0 إن لم يصل شيء)."],
    ["If the delivery note shows another price, change the **Unit price SAR**.","إذا كان سعر سند التسليم مختلفًا فغيّر **سعر الوحدة (ريال)**."],
    ["Add an **Expiry date** where known (at the factory, also the **Weight kg**).","أضف **تاريخ الانتهاء** إن كان معروفًا (وفي المصنع **الوزن كجم** أيضًا)."],
    ["Tap **Confirm receipt**, then **Confirm & add to stock**.","اضغط **تأكيد الاستلام** ثم **تأكيد وإضافة للمخزون**.","#rsave"]
  ],
  tips: [
    ["The bar warns about more than ordered or a price above the order; accounts will see the difference.","ينبهك الشريط عند إدخال أكثر من المطلوب أو سعر أعلى من سعر الطلب، وسترى الحسابات هذا الفرق."],
    ["If not everything came, the order stays **Partly delivered** and you can receive the rest later.","إن لم يصل كل شيء يبقى الطلب **تسليم جزئي** ويمكنك استلام الباقي لاحقًا."],
    ["A repeated invoice number shows **Possible duplicate**; save again only with a reason.","رقم الفاتورة المكرر يظهر معه **تكرار محتمل**؛ احفظ مجددًا فقط مع ذكر السبب."]
  ],
});
H("po/:id", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Purchase order","أمر شراء"],
  what: ["One order to a supplier: its lines, what was delivered and what is still to come.","طلب واحد من مورد: بنوده، وما سُلِّم، وما هو متبقٍ."],
  steps: [
    ["While it is a draft, tap **Edit and place** to finish and place it.","ما دام مسودة، اضغط **تعديل وتأكيد** لإكماله وتأكيده."],
    ["Once approved, print it with **Print / PDF** or share it, then tap **Mark as sent to supplier**.","بعد اعتماده اطبعه من **طباعة / PDF** أو شاركه، ثم اضغط **تحديد كمُرسل للمورد**.","[data-a=\"sent\"]"],
    ["When the goods arrive, tap **Receive delivery**.","عند وصول البضائع اضغط **استلام التوريد**."],
    ["Tap **Cancel order** to cancel it; this works only while nothing has been delivered.","اضغط **إلغاء الطلب** لإلغائه؛ هذا ممكن فقط ما دام لم يُسلَّم شيء.","[data-a=\"cancel\"]"],
    ["If part came and the rest will not, tap **Close — rest not coming** and write why.","إذا وصل جزء ولن يصل الباقي، اضغط **إغلاق — الباقي لن يصل** واكتب السبب.","[data-a=\"close\"]"],
    ["**Supplier deliveries** lists each receipt with its supplier invoice number.","**التوريدات** تعرض كل استلام مع رقم فاتورة المورد."]
  ],
  tips: [
    ["While **Waiting for approval**, it cannot be received; the CFO must approve it first.","ما دام **بانتظار الموافقة** لا يمكن استلامه؛ يجب أن يوافق عليه المدير المالي أولًا."],
    ["If the CFO rejects it, the reason shows at the top.","إذا رفضه المدير المالي يظهر السبب في الأعلى."]
  ],
});
H("adjust", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Write-offs & Returns","الشطب والمرتجعات"],
  what: ["Record stock that leaves or comes back outside normal orders.","سجّل المخزون الذي يخرج أو يعود خارج الطلبات العادية."],
  steps: [
    ["Choose the tab: **Write off**, **Return to supplier** or **Return from branch**.","اختر التبويب: **شطب** أو **إرجاع للمورد** أو **مرتجع من فرع**.",".seg"],
    ["Set the **Date** and the **Reason**; for a return, also choose the **Supplier** or the **Branch**.","حدّد **التاريخ** و**السبب**؛ وفي المرتجعات اختر أيضًا **المورد** أو **الفرع**.","#areason"],
    ["Write a **Note** on what happened (required when the reason is **Other**).","اكتب **ملاحظة** عمّا حدث (مطلوبة إذا كان السبب **أخرى**).","#anote"],
    ["Pick each item and enter the **Quantity**; **+ Add line** adds more.","اختر كل صنف وأدخل **الكمية**؛ و**+ إضافة بند** يضيف المزيد.","#aadd"],
    ["Tap **Confirm**, check the list and confirm.","اضغط **تأكيد**، وراجع القائمة، ثم أكّد.","#asave"],
    ["**Last 30 days** below shows what was recorded.","**آخر 30 يومًا** في الأسفل تعرض ما سُجّل."]
  ],
  tips: [
    ["Write-offs and supplier returns take stock out; returns from a branch put it back. Write-offs show in **Losses**.","الشطب والإرجاع للمورد يُخرجان المخزون، والمرتجع من فرع يعيده. ويظهر الشطب في **الفاقد**."],
    ["The date cannot be in the future or in a month closed by accounts. Entries cannot be edited later.","لا يمكن أن يكون التاريخ في المستقبل أو في شهر أقفلته الحسابات. ولا يمكن تعديل القيود لاحقًا."]
  ],
});
H("direct-sales", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Direct Sales","المبيعات المباشرة"],
  what: ["Goods you sell from your stock straight to a customer. You record what is sold; accounts issue the invoice.","بضاعة تبيعها من مخزونك إلى العميل مباشرة. أنت تسجّل ما يُباع، والحسابات تصدر الفاتورة."],
  steps: [
    ["Press **New sale** and record the customer, items and quantities.","اضغط **بيع جديد** وسجّل العميل والأصناف والكميات.","a[href=\"#/direct-sales/new\"]"],
    ["**Not invoiced yet** shows sales that still need the CFO or accounts. Open one to see what it waits for.","**لم تصدر فاتورتها** تعرض المبيعات التي تنتظر المدير المالي أو الحسابات. افتح أي بيع لترى ما ينتظره.",".seg"],
    ["When the sale is invoiced you get a message. Hand over the goods then, not before.","عندما تصدر الفاتورة تصلك رسالة. سلّم البضاعة عندها وليس قبلها."]
  ],
  tips: [
    ["The stock goes down when the invoice is issued, not when you record the sale.","ينقص المخزون عند إصدار الفاتورة، وليس عند تسجيل البيع."],
    ["A sale without an invoice can be withdrawn with a reason.","يمكن سحب البيع الذي لم تصدر فاتورته مع ذكر السبب."]
  ],
});
H("direct-sales/new", "FACTORY WAREHOUSE_MANAGER", {
  title: ["New sale","بيع جديد"],
  what: ["Record what a customer buys from your stock.","سجّل ما يشتريه العميل من مخزونك."],
  steps: [
    ["Choose the **Customer**. If the customer is not in the list, ask accounts to add them.","اختر **العميل**. إذا لم يكن في القائمة فاطلب من الحسابات إضافته.","#ds-cust"],
    ["Pick each item and enter the **Quantity**. The list price is used by itself.","اختر كل صنف وأدخل **الكمية**. يُستخدم سعر القائمة تلقائيًا.","#ds-lines"],
    ["Agreed another price? Type it and say why. The CFO approves the sale first.","اتفقت على سعر آخر؟ اكتبه واذكر السبب. يوافق المدير المالي على البيع أولًا."],
    ["Press **Record sale**.","اضغط **تسجيل البيع**.","#ds-save"]
  ],
  tips: [
    ["You can sell what is in stock less what other waiting sales already need.","يمكنك بيع الموجود في المخزون ناقص ما تحتاجه المبيعات الأخرى المنتظرة."]
  ],
});
H("direct-sales/:id", "FACTORY WAREHOUSE_MANAGER", {
  title: ["One sale","بيع واحد"],
  what: ["What was sold, at what price, and what the sale waits for.","ما بيع وبأي سعر، وما الذي ينتظره البيع."],
  steps: [
    ["Read the note at the top: it says whether the goods can be handed over.","اقرأ الملاحظة في الأعلى: تخبرك هل يمكن تسليم البضاعة."],
    ["Press **Withdraw sale** if the customer changed their mind before the invoice.","اضغط **سحب البيع** إذا غيّر العميل رأيه قبل صدور الفاتورة."],
    ["For a stopped sale, **Record again** opens a new sale with the same items.","للبيع المتوقف، يفتح **تسجيل من جديد** بيعًا جديدًا بالأصناف نفسها."]
  ],
  tips: [],
});
H("losses", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Losses","الفاقد"],
  what: ["Stock written off from your warehouse or factory, valued at cost, with returns shown for comparison.","المخزون المُتلف في مستودعك أو مصنعك بسعر التكلفة، مع المرتجعات للمقارنة."],
  steps: [
    ["Choose **From** and **To**, then tap **Show**. This month is shown at first.","اختر **من** و**إلى** ثم اضغط **عرض**. يظهر الشهر الحالي في البداية.","#lf"],
    ["The tiles show the value and units written off, and the value returned to suppliers and from branches.","تعرض المربعات قيمة ووحدات المُتلف، وقيمة المرتجعات للموردين ومن الفروع."],
    ["**By reason** and **By item** show where the losses come from.","**حسب السبب** و**حسب الصنف** يوضحان مصدر الفاقد."],
    ["**Short deliveries by reason** shows what arrived short at the branches, its cost, and who pays: the warehouse or factory for loading and driver mistakes, the branch for the rest.","**النواقص في التوصيل حسب السبب** يعرض ما وصل ناقصًا إلى الفروع وتكلفته ومن يتحملها: المستودع أو المصنع لأخطاء التحميل والسائق، والفرع للباقي."],
    ["**Every entry** lists each write-off and return with who recorded it.","**كل القيود** تعرض كل شطب ومرتجع ومن سجّله."],
    ["Tap **Excel** to download the list, or **Print / PDF**.","اضغط **إكسل** لتنزيل القائمة، أو **طباعة / PDF**.","[data-xlsx]"]
  ],
  tips: [
    ["Lines without a cost price count as zero; the accountant sets costs under **Item Costs**.","البنود التي ليس لها سعر تكلفة تُحسب صفرًا؛ ويحدد المحاسب التكاليف في **تكاليف الأصناف**."],
    ["To record a loss, use **Write-offs & Returns**.","لتسجيل فاقد استخدم **الشطب والمرتجعات**."]
  ],
});
H("expiry", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Expiry Dates","تواريخ الانتهاء"],
  what: ["Stock that has expired or will expire soon, so you use it or write it off first.","المخزون المنتهي أو القريب من الانتهاء، لتستخدمه أو تتلفه أولًا."],
  steps: [
    ["Choose **Next 7 days**, **Next 14 days** or **Next 30 days**.","اختر **الأيام 7 القادمة** أو **الأيام 14 القادمة** أو **الأيام 30 القادمة**.",".seg"],
    ["Expired stock is marked **Expired** and highlighted; the rest shows the time left.","المخزون المنتهي عليه **منتهية** ومظلل، والباقي يظهر معه الوقت المتبقي."],
    ["To remove spoiled stock, tap **Write off stock** and record it.","لإزالة المخزون التالف اضغط **شطب مخزون** وسجّله."]
  ],
  tips: [
    ["Quantities are estimated: the system assumes the oldest stock leaves first.","الكميات تقديرية: يفترض النظام أن المخزون الأقدم يخرج أولًا."],
    ["Goods appear here only if an expiry date was entered when they were received or produced.","لا تظهر البضائع هنا إلا إذا أُدخل تاريخ انتهاء عند استلامها أو إنتاجها."]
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
H("production", "FACTORY", {
  title: ["Production","الإنتاج"],
  what: ["Record one batch: the raw material used and the products made. Stock updates when you confirm.","سجّل دفعة واحدة: المواد الخام المستخدمة والمنتجات المصنوعة. يُحدَّث المخزون عند التأكيد."],
  steps: [
    ["Set the **Production date**, and optionally a note and the expiry date of what is produced.","حدّد **تاريخ الإنتاج**، ويمكنك إضافة ملاحظة وتاريخ انتهاء المنتَج.","#pdate"],
    ["Under **Used**, enter the raw items used (and **Kg**); leave others empty.","في **المستخدم** أدخل المواد الخام المستخدمة (و**كجم**)، واترك الباقي فارغًا.","#in"],
    ["Under **Produced**, pick each product and enter its quantity and kg; **+ Add item produced** adds a line.","في **منتَج** اختر كل منتج وأدخل كميته ووزنه؛ و**+ إضافة صنف منتَج** يضيف بندًا.","#out"],
    ["**+ Add item used** adds another raw item; **Remove** deletes a line.","**+ إضافة صنف مستخدم** يضيف مادة أخرى؛ و**إزالة** تحذف البند."],
    ["The bottom bar compares with the recipes; red means over 5% more.","يقارن الشريط السفلي بالوصفات؛ الأحمر يعني زيادة تتجاوز 5%."],
    ["Tap **Confirm production**, check, then **Confirm & update stock**.","اضغط **تأكيد الإنتاج**، وراجع، ثم **تأكيد وتحديث المخزون**.","#psave"],
    ["In **Recent production**, tap **Labels** to print a batch’s labels.","في **الإنتاج الأخير** اضغط **الملصقات** لطباعة ملصقات الدفعة."]
  ],
  tips: [
    ["Enter kg on both sides to get the yield by weight in **Yield Check**.","أدخل الوزن في الجهتين لتحصل على المردود بالوزن في **فحص الإنتاجية**."],
    ["The expiry date is printed on the batch labels.","يُطبع تاريخ الانتهاء على ملصقات الدفعة."]
  ],
});
H("plan", "FACTORY", {
  title: ["Production Plan","خطة الإنتاج"],
  what: ["What to produce for a day and the raw material needed, from branch orders, the usual weekday quantities and your stock.","ما يجب إنتاجه ليوم ما والمواد الخام اللازمة، من طلبات الفروع والكميات المعتادة لذلك اليوم ومخزونك."],
  steps: [
    ["Choose the day in the date box; the plan opens on tomorrow.","اختر اليوم من خانة التاريخ؛ تفتح الخطة على يوم الغد.","#pdate"],
    ["In the products table, **To produce** is what to make, next to the orders, **Usual** and **In stock**.","في جدول المنتجات **للإنتاج** هو ما يجب صنعه، بجانب الطلبات و**المعتاد** و**في المخزون**."],
    ["Under **Raw material needed**, **Short** is what you must buy first.","في **المواد الخام المطلوبة** يبيّن **النقص** ما يجب شراؤه أولًا."],
    ["If a warning says some products have no recipe, tap **Set recipes**.","إذا ظهر تنبيه بأن بعض المنتجات بلا وصفة، اضغط **حدد الوصفات**."],
    ["Tap **Print / PDF** for the kitchen, and **Record production** when the batch is done.","اضغط **طباعة / PDF** للمطبخ، و**تسجيل الإنتاج** عند انتهاء الدفعة.","#pprint"]
  ],
  tips: [
    ["**Usual** is the average of up to the last 4 same weekdays. Stock here already has accepted orders taken out.","**المعتاد** هو متوسط آخر 4 أيام مماثلة من الأسبوع كحد أقصى. والمخزون هنا مخصوم منه الطلبات المقبولة."]
  ],
});
H("recipes", "FACTORY", {
  title: ["Recipes","الوصفات"],
  what: ["What one unit of each product should take. Recipes are used to check every batch and to plan production.","ما تحتاجه الوحدة الواحدة من كل منتج. تُستخدم الوصفات لفحص كل دفعة ولتخطيط الإنتاج."],
  steps: [
    ["Each product shows what one unit takes, or **No recipe yet**.","يظهر لكل منتج ما تحتاجه الوحدة الواحدة، أو **لا توجد وصفة بعد**."],
    ["Tap **Edit** or **Set recipe** to change a product’s recipe.","اضغط **تعديل** أو **تحديد الوصفة** لتغيير وصفة المنتج."],
    ["A warning at the top counts the products without a recipe.","يظهر تنبيه في الأعلى بعدد المنتجات التي ليس لها وصفة."],
    ["**Menu items** shows what one portion of each menu item takes from stock. You can read it; the administrator and the CFO type it.","**أصناف القائمة** تعرض ما تحتاجه الحصة الواحدة من كل صنف في القائمة من المخزون. يمكنك الاطلاع عليها؛ ويكتبها مدير النظام والمدير المالي.",".seg"]
  ],
  tips: [
    ["If one raw item makes 4 units, the recipe is 0.25 of that raw item.","إذا كانت المادة الخام الواحدة تُنتج 4 وحدات، فالوصفة 0.25 من تلك المادة."],
    ["Batches of products without a recipe cannot be checked, and the plan cannot count their raw material.","لا يمكن فحص دفعات المنتجات التي بلا وصفة، ولا تستطيع الخطة حساب موادها الخام."]
  ],
});
H("recipes/:id", "FACTORY", {
  title: ["Recipe","الوصفة"],
  what: ["Set what ONE unit of this product takes.","حدّد ما تحتاجه وحدة واحدة من هذا المنتج."],
  steps: [
    ["On each line, choose the **Ingredient** and type the **Quantity for one unit**; decimals are fine (0.25 means a quarter).","في كل بند اختر **المكوّن** واكتب **الكمية للوحدة الواحدة**؛ الكسور مقبولة (0.25 تعني الربع).","#rc"],
    ["Tap **+ Add ingredient** for another line; **Remove** deletes one.","اضغط **+ إضافة مكوّن** لبند آخر؛ و**إزالة** تحذف البند.","#radd"],
    ["Tap **Save recipe**.","اضغط **حفظ الوصفة**.","#rsave"],
    ["Tap **Back** to return to the recipe list.","اضغط **رجوع** للعودة إلى قائمة الوصفات."]
  ],
  tips: [
    ["Quantities must be above 0, with up to 3 decimals.","يجب أن تكون الكميات أكبر من صفر، وبثلاث خانات عشرية كحد أقصى."],
    ["Saving with every line removed deletes the recipe.","الحفظ بعد إزالة كل البنود يحذف الوصفة."],
    ["Yield Check always uses the current recipe, also for earlier batches.","فحص الإنتاجية يستخدم دائمًا الوصفة الحالية، حتى للدفعات السابقة."]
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
H("labels/:id", "FACTORY", {
  title: ["Labels","الملصقات"],
  what: ["Print labels for the products of one production batch, with the batch number, dates and a barcode.","اطبع ملصقات منتجات دفعة إنتاج واحدة، مع رقم الدفعة والتواريخ والباركود."],
  steps: [
    ["For each product, type the number in **Labels to print**, or tap **One per unit**.","لكل منتج اكتب العدد في **عدد الملصقات**، أو اضغط **ملصق لكل وحدة**."],
    ["Check the labels shown below; they change as you type.","راجع الملصقات المعروضة في الأسفل؛ تتغير أثناء الكتابة.","#labels"],
    ["Tap **Print labels** and choose your label printer, or print on plain paper and cut.","اضغط **طباعة الملصقات** واختر طابعة الملصقات، أو اطبع على ورق عادي وقصّه.","#lprint"],
    ["Tap **Back** to return to Production.","اضغط **رجوع** للعودة إلى الإنتاج."]
  ],
  tips: [
    ["Labels are 60 × 40 mm. **Use by** is the expiry date entered with the batch.","مقاس الملصق 60 × 40 ملم. و**يُستخدم قبل** هو تاريخ الانتهاء المُدخل مع الدفعة."],
    ["The barcode on a label can be scanned into the item box on other screens.","يمكن مسح الباركود الموجود على الملصق في خانة الصنف في الشاشات الأخرى."]
  ],
});
H("inventory", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Inventory","المخزون"],
  what: ["The current stock of every item in your warehouse or factory, worked out from all stock movements.","المخزون الحالي لكل صنف في مستودعك أو مصنعك، محسوبًا من كل حركات المخزون."],
  steps: [
    ["Search by code or name, choose a category, or tick **Only items to reorder**.","ابحث بالرمز أو الاسم، أو اختر فئة، أو ضع علامة على **الأصناف التي تحتاج إعادة طلب فقط**.","#s"],
    ["Type a number in **Reorder at** to be warned when stock falls to it; it saves when you leave the box. Empty removes the alert.","اكتب رقمًا في **إعادة الطلب عند** ليصلك تنبيه عندما ينزل المخزون إليه؛ يُحفظ عند الخروج من الخانة. تركها فارغة يلغي التنبيه."],
    ["Tap an item to see every movement behind its stock.","اضغط على الصنف لرؤية كل الحركات التي كوّنت مخزونه."],
    ["**Stock count** opens the count screen; **Receive goods** (**Purchases** at the factory) opens receiving.","**جرد المخزون** يفتح شاشة الجرد؛ و**استلام بضائع** (**المشتريات** في المصنع) يفتح شاشة الاستلام."]
  ],
  tips: [
    ["Items at or below their reorder level are marked **Reorder**; at zero or less, **Out of stock**. Their number shows on the **Inventory** card of the home screen and on the **Inventory** tab at the top.","الأصناف عند حد إعادة الطلب أو أقل يظهر عليها **إعادة طلب**، وعند الصفر أو أقل **نفد المخزون**. ويظهر عددها على بطاقة **المخزون** في الشاشة الرئيسية وعلى تبويب **المخزون** في الأعلى."],
    ["Items marked **Internal — not orderable** cannot be ordered by branches.","الأصناف المعلَّمة **داخلي — لا يمكن طلبه** لا تستطيع الفروع طلبها."]
  ],
});
H("inventory/:id", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Stock ledger","دفتر المخزون"],
  what: ["Every stock movement of one item, where it came from, and the balance after each one.","كل حركة مخزون لصنف واحد، ومصدرها، والرصيد بعد كل حركة."],
  steps: [
    ["Read **Current stock** and the **Stock ledger**: date, type, reference, in, out, balance, who and note.","اقرأ **المخزون الحالي** و**دفتر المخزون**: التاريخ، والنوع، والمرجع، والوارد، والصادر، والرصيد، ومن قام بها، والملاحظة."],
    ["Tap an order reference to open that order.","اضغط على مرجع الطلب لفتحه."],
    ["Change the **Unit** and tap **Save unit**.","غيّر **الوحدة** واضغط **حفظ الوحدة**.","#save-unit"],
    ["Set **Reorder at** and tap **Save**; leave it empty to remove the alert.","حدّد **إعادة الطلب عند** واضغط **حفظ**؛ اتركها فارغة لإلغاء التنبيه.","#save-rl"],
    ["Tap **Back to inventory** to return to the list.","اضغط **العودة للمخزون** للرجوع إلى القائمة."]
  ],
  tips: [
    ["Stock cannot be typed in here: to correct it, do a **Stock Count**.","لا يمكن كتابة المخزون هنا مباشرة؛ لتصحيحه قم بـ**جرد المخزون**."],
    ["A note warns when stock is at or below the reorder level.","تظهر ملاحظة عندما يكون المخزون عند حد إعادة الطلب أو أقل."]
  ],
});
H("count", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Stock Count","جرد المخزون"],
  what: ["Enter what you physically counted. The differences are posted to stock only when you confirm.","أدخل ما جردته فعليًا. تُسجَّل الفروقات في المخزون فقط عند التأكيد."],
  steps: [
    ["Set the **Count date** and the **Reason (required)**, for example a monthly count.","حدّد **تاريخ الجرد** و**السبب (مطلوب)**، مثل جرد شهري.","#reason"],
    ["Find items with the search box and category, or tap **Today’s list** for the items not counted for the longest time.","ابحث عن الأصناف بخانة البحث والفئة، أو اضغط **قائمة اليوم** للأصناف التي لم تُجرد منذ أطول مدة.","#todays"],
    ["Type the counted quantity in **Physical**; **Variance** shows the difference from **System**. Leave items you did not count empty.","اكتب الكمية المجرودة في **الفعلي**؛ ويعرض **الفرق** الاختلاف عن **النظام**. اترك الأصناف التي لم تجردها فارغة."],
    ["Tick **Only counted** to see only what you entered.","ضع علامة على **المعدودة فقط** لرؤية ما أدخلته فقط.","#only"],
    ["Tap **Review & confirm**, check the differences, then confirm.","اضغط **المراجعة والتأكيد**، وراجع الفروقات، ثم أكّد.","#csave"],
    ["**Recent counts** below shows earlier counts.","**الجرد الأخير** في الأسفل يعرض عمليات الجرد السابقة."]
  ],
  tips: [
    ["**System** includes goods accepted for branches but not yet dispatched, because they are still on the shelf.","يشمل **النظام** البضائع المقبولة للفروع التي لم تُرسل بعد، لأنها ما زالت على الرف."],
    ["System quantities are checked again when you confirm. A confirmed count cannot be undone.","يُعاد حساب كميات النظام عند التأكيد. ولا يمكن التراجع عن جرد مؤكد."]
  ],
});
H("report", "FACTORY WAREHOUSE_MANAGER", {
  title: ["Accepted Quantities","الكميات المقبولة"],
  what: ["How much of each item your warehouse or factory accepted for one branch over a period.","كمية كل صنف قبلها مستودعك أو مصنعك لفرع واحد خلال فترة."],
  steps: [
    ["Choose the **Branch**, the **From** and **To** dates, then tap **Search**.","اختر **الفرع** والتاريخين **من** و**إلى**، ثم اضغط **بحث**.","#rf"],
    ["The summary shows the number of orders and items and the total accepted.","يعرض الملخص عدد الطلبات والأصناف وإجمالي المقبول."],
    ["**Accepted by item** lists each item’s accepted quantity.","**المقبول حسب الصنف** يعرض الكمية المقبولة لكل صنف."],
    ["**Orders in this period** lists the orders; tap one to see requested, accepted and received.","**الطلبات في هذه الفترة** تعرض الطلبات؛ اضغط على أحدها لرؤية المطلوب والمقبول والمستلم."]
  ],
  tips: [
    ["Only your own warehouse or factory is included. Rejected and not yet accepted orders are left out.","يشمل التقرير مستودعك أو مصنعك فقط، ولا يشمل الطلبات المرفوضة أو غير المقبولة بعد."]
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
H("company-sales", "MARKETING FACTORY WAREHOUSE_MANAGER CFO ADMIN", {
  title: ["Company Sales","مبيعات الشركات"],
  what: ["Companies that may order meals or goods from us, from the first contact to the invoice. Each one has a person who follows up and a next day to do it.","الشركات التي قد تطلب منا وجبات أو بضاعة، من أول تواصل حتى الفاتورة. لكل شركة شخص يتابعها ويوم محدد للمتابعة القادمة."],
  steps: [
    ["Press **New lead** and write the company, what it needs and the day to follow up.","اضغط **فرصة جديدة** واكتب الشركة وما تحتاجه ويوم المتابعة.","#cb-new"],
    ["Start with **To follow up today or late**. The person who follows up gets a message on that day.","ابدأ بـ **للمتابعة اليوم أو متأخرة**. تصل رسالة إلى المسؤول عن المتابعة في ذلك اليوم.",".tiles"],
    ["Open a company to add a note, make a quote or close it.","افتح الشركة لإضافة ملاحظة أو إعداد عرض سعر أو إغلاقها.","table.t"]
  ],
  tips: [
    ["The amount is the last quote, or the expected value while there is no quote. It is before VAT.","المبلغ هو آخر عرض سعر، أو القيمة المتوقعة ما دام لا يوجد عرض. وهو قبل الضريبة."]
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
H("company-sales/:id/quote", "MARKETING FACTORY WAREHOUSE_MANAGER CFO ADMIN", {
  title: ["A quote","عرض سعر"],
  what: ["The meals or goods we offer the company, with prices before VAT.","الوجبات أو البضاعة التي نعرضها على الشركة، بأسعار قبل الضريبة."],
  steps: [
    ["Choose **Cooked meals** or **Goods from the warehouse or factory**.","اختر **وجبات مطبوخة** أو **بضاعة من المستودع أو المصنع**.",".seg"],
    ["Pick each line and its quantity. An empty price means the list price.","اختر كل بند وكميته. السعر الفارغ يعني سعر القائمة.","#cq-lines"],
    ["With another price, or something that is not on the menu, say why. The CFO approves the quote before the company gets it.","إذا كان السعر مختلفًا أو كان البند خارج قائمة الطعام فاذكر السبب. يوافق المدير المالي على العرض قبل تقديمه للشركة."],
    ["Press **Save quote**, then print it or save it as a PDF.","اضغط **حفظ عرض السعر** ثم اطبعه أو احفظه كملف PDF.","#cq-save"]
  ],
  tips: [
    ["A new quote takes the place of the last one. The earlier quotes stay under **Earlier quotes**.","العرض الجديد يحل محل السابق، وتبقى العروض القديمة تحت **عروض الأسعار السابقة**."]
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
