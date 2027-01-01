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
H("staff", "ADMIN HR_MANAGER", {
  title: ["Staff","الموظفون"],
  what: ["Everyone who works for the company: number, name, job, department and workplace. The administrator adds and changes people; HR reads the list and keeps the scheduling facts.","كل من يعمل في الشركة: الرقم والاسم والوظيفة والقسم ومكان العمل. يضيف مدير النظام الموظفين ويعدّلهم؛ وتقرأ الموارد البشرية القائمة وتحفظ معطيات الجدولة."],
  steps: [
    ["Use the tabs at the top to reach **Facts check**, **Workplaces**, **Rules**, **Schedules**, **Import** and **Import history**.","استخدم الأزرار العلوية للوصول إلى **فحص البيانات** و**أماكن العمل** و**القواعد** و**الجداول** و**استيراد** و**سجل الاستيراد**."],
    ["Filter by **Search**, **Job**, **Department**, **Workplace** and **Status** (people working now by default), then press **Show**.","صفِّ القائمة حسب **بحث** و**الوظيفة** و**القسم** و**مكان العمل** و**الحالة** (من هم على رأس العمل افتراضيًا)، ثم اضغط **عرض**."],
    ["Press a person's row to open their page.","اضغط على صف الشخص لفتح صفحته."],
    ["Press **Add a person** to type in someone new.","اضغط **إضافة موظف** لإدخال شخص جديد يدويًا.","a[href=\"#/staff/new\"]"],
    ["Press **Excel** or **Print / PDF** to take the list out.","اضغط **إكسل** أو **طباعة / PDF** لإخراج القائمة.","[data-xlsx]"],
    ["When the list is empty, press **Import from a file** to bring in your own staff file.","إذا كانت القائمة فارغة، اضغط **استيراد من ملف** لإدخال ملف موظفيك."]
  ],
  tips: [
    ["Nobody is ever deleted: people who leave are marked as left and keep all their records.","لا يُحذف أحد أبدًا: من يغادر يُسجَّل كمغادر وتبقى كل سجلاته."],
    ["People are never invented, and the staff list holds no pay details.","لا تُختلق أسماء أبدًا، ولا تحتوي قائمة الموظفين على أي بيانات رواتب."]
  ],
});
H("staff/:id", "ADMIN HR_MANAGER", {
  title: ["Staff member","بيانات الموظف"],
  what: ["Everything recorded about one person: details, scheduling facts, the schedules they are on, and the history of changes.","كل ما سُجّل عن شخص واحد: بياناته، وبيانات الجدولة، والجداول التي يظهر فيها، وسجل التغييرات."],
  steps: [
    ["Press **Edit** to change the person's details.","اضغط **تعديل** لتغيير بيانات الشخص."],
    ["When someone leaves, press **Mark as left**, enter the **Last day** and an optional reason, and confirm.","عند مغادرة شخص اضغط **تسجيل المغادرة**، وأدخل **آخر يوم عمل** وسببًا إن أردت، ثم أكّد.","#left"],
    ["If they come back, press **Working again** and write the **Reason**.","إذا عاد، اضغط **عاد إلى العمل** واكتب **السبب**.","#back"],
    ["In **Scheduling facts**, press **Edit facts** to record jobs, shifts, day off and branches.","في **بيانات الجدولة** اضغط **تعديل البيانات** لتسجيل الأعمال والورديات ويوم الإجازة والفروع."],
    ["Under **Schedules**, press a schedule to see this person's days in it.","في **الجداول** اضغط على جدول لرؤية أيام هذا الشخص فيه."],
    ["**History** shows every change: when, by whom and what changed.","يعرض **السجل** كل تغيير: متى، ومن قام به، وما الذي تغيّر."],
    ["Press **Staff list** to go back.","اضغط **قائمة الموظفين** للرجوع."]
  ],
  tips: [
    ["A person marked as left is never deleted: they keep all their records and only stop appearing among the people working now.","لا يُحذف من سُجّل كمغادر أبدًا: تبقى كل سجلاته، ويتوقف فقط عن الظهور ضمن من هم على رأس العمل."],
    ["The last day cannot be in the future.","لا يمكن أن يكون آخر يوم عمل في المستقبل."]
  ],
});
H("staff/check", "ADMIN HR_MANAGER", {
  title: ["Facts check","فحص البيانات"],
  what: ["What is recorded so far about people and workplaces, and what does not fit together. It only points; it changes nothing.","ما سُجّل حتى الآن عن الأشخاص وأماكن العمل، وما لا يتوافق. الصفحة تشير فقط ولا تغيّر شيئًا."],
  steps: [
    ["Read the tiles: **Working now**, **Have facts recorded**, **Facts confirmed**, **On the schedule** and **No facts yet**.","راجع البطاقات: **على رأس العمل** و**لهم بيانات مسجَّلة** و**بيانات مؤكَّدة** و**ضمن الجدول** و**بلا بيانات بعد**.",".tiles"],
    ["Press **Questions waiting for the owner** to open the Rules page.","اضغط **أسئلة بانتظار المالك** لفتح صفحة القواعد."],
    ["In **People to look at**, read **Why it is listed**, then press the row to open the person.","في **أشخاص للمراجعة** اقرأ **سبب الإدراج**، ثم اضغط الصف لفتح صفحة الشخص."],
    ["In **Workplaces to look at**, press a workplace to fill in what is not recorded yet.","في **أماكن عمل للمراجعة** اضغط على مكان العمل لإكمال ما لم يُسجَّل بعد."],
    ["Press **Excel** or **Print / PDF** to take the list out.","اضغط **إكسل** أو **طباعة / PDF** لإخراج القائمة.","[data-xlsx]"]
  ],
  tips: [
    ["Only people working now whose scheduling is **On the schedule** are checked.","يُفحص فقط من هم على رأس العمل وجدولتهم **ضمن الجدول**."],
    ["It points at missing or clashing facts, open branches with missing facts, and branches given the same support priority.","تشير إلى البيانات الناقصة أو المتعارضة، والفروع المفتوحة الناقصة بياناتها، والفروع التي لها أولوية الدعم نفسها."]
  ],
});
H("staff/places", "ADMIN HR_MANAGER", {
  title: ["Workplaces","أماكن العمل"],
  what: ["What the schedule needs to know about each branch and other workplace.","ما يحتاج الجدول معرفته عن كل فرع ومكان عمل آخر."],
  steps: [
    ["Read each row: **People** working there now, **Shifts**, **Own shift times** and **Support priority**.","راجع كل صف: عدد **الأشخاص** العاملين فيه الآن، و**الورديات**، و**أوقات ورديات خاصة**، و**أولوية الدعم**."],
    ["See whether **Opening hours**, **People needed** and **Busy days** are **Recorded** or **Not recorded**.","تحقّق هل **ساعات العمل** و**العدد المطلوب** و**أيام الازدحام** في حالة **تم التسجيل** أو **غير مسجَّل**."],
    ["Press a row to open the workplace and fill in its facts.","اضغط على صف لفتح مكان العمل وإدخال بياناته."],
    ["Press **Excel** or **Print / PDF** to take the list out.","اضغط **إكسل** أو **طباعة / PDF** لإخراج القائمة.","[data-xlsx]"]
  ],
  tips: [
    ["A place that is not a branch shows **(not a branch)** after its name.","المكان الذي ليس فرعًا يظهر بجانب اسمه **(ليس فرعًا)**."]
  ],
});
H("staff/place", "ADMIN HR_MANAGER", {
  title: ["Workplace","مكان العمل"],
  what: ["Record the facts a schedule needs about one branch or workplace.","سجّل البيانات التي يحتاجها الجدول عن فرع أو مكان عمل واحد."],
  steps: [
    ["Choose **Shifts** (**Day and evening** or **Evening only**) and the **Support services priority (1 = gets support first)**.","اختر **الورديات** (**نهاري ومسائي** أو **مسائي فقط**) و**أولوية خدمات الدعم (1 = يحصل على الدعم أولًا)**.","#spf"],
    ["Enter shift times only if this place has its own; empty times use the Rules page.","أدخل أوقات الورديات فقط إذا كانت لهذا المكان أوقات خاصة؛ فالأوقات الفارغة تأخذ أوقات صفحة القواعد."],
    ["In **Opening hours**, enter **Opens** and **Closes** for each day, tick **Closed all day** where needed, and set the **Busy rank (1 = busiest)**.","في **ساعات العمل** أدخل **يفتح** و**يغلق** لكل يوم، وضع علامة على **مغلق طوال اليوم** عند الحاجة، وحدّد **ترتيب الازدحام (1 = الأكثر ازدحامًا)**."],
    ["In **People needed on each shift**, enter how many of each job are needed on the day and evening shift.","في **العدد المطلوب في كل وردية** أدخل عدد المطلوبين من كل عمل في الوردية النهارية والمسائية."],
    ["Add a **Note** and press **Save** to return to Workplaces; **Cancel** goes back without saving.","أضف **ملاحظة** واضغط **حفظ** للرجوع إلى أماكن العمل؛ و**إلغاء** يرجع دون حفظ."]
  ],
  tips: [
    ["Empty means not recorded; 0 means nobody is needed.","الفارغ يعني غير مسجَّل، و0 يعني لا حاجة لأحد."],
    ["A closing time after midnight is fine (for example 01:00). Each open day needs both times.","وقت الإغلاق بعد منتصف الليل مقبول (مثلًا 01:00). وكل يوم عمل يحتاج الوقتين معًا."]
  ],
});
H("staff/rules", "ADMIN HR_MANAGER", {
  title: ["Scheduling rules","قواعد الجدولة"],
  what: ["The rules every schedule must follow, and the questions still waiting for your decision.","القواعد التي يجب أن يتبعها كل جدول، والأسئلة التي ما زالت تنتظر قرارك."],
  steps: [
    ["Press **Add a question** to note something that needs a decision.","اضغط **إضافة سؤال** لتسجيل أمر يحتاج قرارًا.","#qadd"],
    ["Under **Waiting for the owner**, press **Record the decision** and write what was decided.","في **بانتظار المالك** اضغط **تسجيل القرار** واكتب ما تقرر."],
    ["Open **Decided** to see past decisions; press **Reopen** to put a question back on the list.","افتح **تم البتّ فيها** لرؤية القرارات السابقة، واضغط **إعادة فتح** لإرجاع سؤال إلى القائمة."],
    ["Fill in the rules, such as **Days off per week**, **Most days in a row** and **Two shifts in one day**.","املأ القواعد، مثل **أيام الإجازة في الأسبوع** و**أقصى عدد أيام متتالية** و**ورديتان في يوم واحد**.","#srf"],
    ["Tick **No days off on**, enter the **Usual shift times**, and fill in the text boxes, such as **Ramadan and holidays**.","حدّد **لا إجازات في**، وأدخل **أوقات الورديات المعتادة**، واملأ مربعات النص، مثل **رمضان والعطلات**."],
    ["Press **Save the rules**.","اضغط **حفظ القواعد**."]
  ],
  tips: [
    ["Recording a decision does not change any fact or rule; change those on their own pages.","تسجيل القرار لا يغيّر أي بيانات أو قواعد؛ غيّرها من صفحاتها."],
    ["Anything left empty stays **Not recorded**.","ما يُترك فارغًا يبقى **غير مسجَّل**."]
  ],
});
H("staff/:id/facts", "ADMIN HR_MANAGER", {
  title: ["Scheduling facts","بيانات الجدولة"],
  what: ["Record what a schedule needs to know about one person. Fill in only what you know; the system never guesses.","سجّل ما يحتاج الجدول معرفته عن شخص واحد. املأ ما تعرفه فقط؛ فالنظام لا يخمّن أبدًا."],
  steps: [
    ["Choose **Scheduling** (**On the schedule**, **Not on branch schedules** or **On leave**) and add a **Status note (optional)**.","اختر **الجدولة** (**ضمن الجدول** أو **خارج جداول الفروع** أو **في إجازة**) وأضف **ملاحظة الحالة (اختياري)**.","#sff"],
    ["Enter **Daily hours**, **Day off** and **Covers others' days off?**.","أدخل **ساعات العمل اليومية** و**يوم الإجازة** و**هل يغطي أيام إجازة غيره؟**."],
    ["Tick **Jobs they can do**, **Shifts allowed** and **Days they cannot work**.","حدّد **الأعمال التي يستطيع أداءها** و**الورديات المسموحة** و**أيام لا يستطيع العمل فيها**."],
    ["Choose up to five preferred branches in order, and tick the **Branches they can cover**.","اختر حتى خمسة فروع مفضلة بالترتيب، وحدّد **الفروع التي يمكنه تغطيتها**."],
    ["Write a **Scheduling note**, tick **These facts are confirmed** once checked, and press **Save**.","اكتب **ملاحظة الجدولة**، وضع علامة على **هذه البيانات مؤكَّدة** بعد التحقق، ثم اضغط **حفظ**."],
    ["Press **Cancel** to go back to the person without saving.","اضغط **إلغاء** للرجوع إلى صفحة الشخص دون حفظ."]
  ],
  tips: [
    ["Anything left empty stays **Not recorded**.","ما يُترك فارغًا يبقى **غير مسجَّل**."],
    ["Every change is kept in the person's **History**.","كل تغيير يُحفظ في **السجل** الخاص بالشخص."]
  ],
});
H("staff/schedules", "ADMIN HR_MANAGER", {
  title: ["Schedules","الجداول"],
  what: ["Who works where on which day. A schedule is loaded from your own plan file exactly as it is, or made as a draft by the schedule builder. Every change after that is kept.","من يعمل أين وفي أي يوم. يُحمَّل الجدول من ملف خطتك كما هو تمامًا، أو يُعدّه منشئ الجداول كمسودة. ويُحفظ كل تغيير بعد ذلك."],
  steps: [
    ["Press **Load a schedule file** to bring in a new plan.","اضغط **تحميل ملف جدول** لإدخال خطة جديدة.","a[href=\"#/staff/schedules/import\"]"],
    ["Press **Build the next schedule** to have a draft made for the next period.","اضغط **إنشاء الجدول التالي** ليُعَدّ لك مسودة للفترة التالية.","a[href=\"#/staff/schedules/build\"]"],
    ["Read each line: who it is for (branches or call center), **Days**, **Version**, **People**, **Shifts**, **Status** and **Last change**.","راجع كل سطر: لمن الجدول (الفروع أو مركز الاتصال)، و**أيام** و**الإصدار** و**الأشخاص** و**الورديات** و**الحالة** و**آخر تغيير**."],
    ["Press a schedule's name to open it.","اضغط على اسم الجدول لفتحه."]
  ],
  tips: [
    ["A schedule that is **In use** can be changed; one that is **Put away** is kept as it was and cannot be changed.","الجدول الذي حالته **مستخدم** يمكن تغييره؛ أما **مؤرشف** فيبقى كما كان ولا يمكن تغييره."],
    ["A **Draft** is not in use until you open it and press **Start using it**.","الجدول الذي حالته **مسودة** لا يُستخدم حتى تفتحه وتضغط **ابدأ استخدامه**."],
    ["Schedules are never deleted, only put away. The system never changes a schedule in use by itself.","لا تُحذف الجداول أبدًا، بل تُؤرشف. والنظام لا يغيّر الجدول المستخدم من تلقاء نفسه."]
  ],
});
H("staff/schedules/import", "ADMIN HR_MANAGER", {
  title: ["Load a schedule file","تحميل ملف جدول"],
  what: ["Bring in a schedule exactly as it is in your file. Nothing is worked out, filled in or corrected.","أدخل الجدول كما هو في ملفك تمامًا. لا يُحسب شيء ولا يُكمَل ولا يُصحَّح."],
  steps: [
    ["Choose the file in **Schedule file (.json)** (cashier and support services plan, or call center plan) and check the tiles. Nothing is saved yet.","اختر الملف في **ملف الجدول (.json)** (خطة الكاشير وخدمات الدعم، أو خطة مركز الاتصال) وراجع البطاقات. لا يُحفظ شيء بعد.","#scf"],
    ["If **This must be put right before the file can be loaded** appears, correct your file and choose it again.","إذا ظهر **يجب تصحيح هذا قبل تحميل الملف** فصحّح ملفك واختره مرة أخرى."],
    ["If **Where do these workplaces belong?** appears, choose the branch for each name, or **Not a branch (keep the name)**.","إذا ظهر **إلى أين تنتمي أماكن العمل هذه؟** فاختر الفرع لكل اسم، أو **ليس فرعًا (احتفظ بالاسم)**."],
    ["For a call center plan, match each first name to a person; **Use the suggestion ★** picks the suggested one. Check every line.","في خطة مركز الاتصال اربط كل اسم أول بشخص؛ و**استخدم الاقتراح ★** يختار الشخص المقترح. راجع كل سطر."],
    ["Check the **Name of the schedule**, press **Load** and confirm; the schedule opens.","راجع **اسم الجدول**، واضغط **تحميل** وأكّد؛ فيُفتح الجدول.","#scgo"]
  ],
  tips: [
    ["Everyone in the file must already be in the staff list.","يجب أن يكون كل من في الملف موجودًا في قائمة الموظفين."],
    ["Only one schedule of each kind can be in use for the same days: put the old one away first.","لا يُستخدم إلا جدول واحد من كل نوع للأيام نفسها: أرشف القديم أولًا."]
  ],
});
H("staff/schedules/build", "ADMIN HR_MANAGER", {
  title: ["Build the next schedule","إنشاء الجدول التالي"],
  what: ["Make a draft for the next period from the last schedule, the staffing facts and the rules. Nothing is guessed: what is not recorded is listed.","أعِدّ مسودة للفترة التالية من الجدول السابق وبيانات التوظيف والقواعد. لا شيء يُخمَّن: ما ليس مسجَّلًا يُذكر في قائمة."],
  steps: [
    ["Choose **Cashiers and support services** or **Call center** at the top.","اختر **الكاشير وخدمات الدعم** أو **مركز الاتصال** في الأعلى."],
    ["In **Start from** pick the schedule to carry on from (usually the one in use), or **Nothing earlier: only the facts and the rules**.","في **البدء من** اختر الجدول الذي يُكمَل منه (عادةً الجدول المستخدم)، أو **لا شيء سابق: البيانات والقواعد فقط**.","#sbbase"],
    ["Check the **First day** and the **Weeks**, and write a **Name of the draft** if you want one.","راجع **اليوم الأول** و**أسابيع**، واكتب **اسم المسودة** إن أردت.","#sbstart"],
    ["Call center: write the **Agents on the day shift each day** and tick the agents. Branches: tick the standby days.","مركز الاتصال: اكتب **موظفو الوردية النهارية كل يوم** وحدّد الموظفين. الفروع: حدّد أيام الاحتياط."],
    ["Read **The rules it follows**. If one is wrong, press **Change the rules** first.","راجع **القواعد التي يتبعها**. إذا كانت إحداها خاطئة فاضغط **تغيير القواعد** أولًا."],
    ["Press **Check the draft**. Nothing is saved yet.","اضغط **مراجعة المسودة**. لا يُحفظ شيء بعد.","#sbcheck"],
    ["Read the tiles and the lists below them. If **This must be put right before the draft can be made** appears, put it right and check again.","راجع البطاقات والقوائم تحتها. إذا ظهر **يجب تصحيح هذا قبل إعداد المسودة** فصحّحه ثم راجع مرة أخرى."],
    ["Press **Save as a draft** and confirm. The draft opens.","اضغط **حفظ كمسودة** وأكّد. فتُفتح المسودة."]
  ],
  tips: [
    ["The builder only uses what is recorded. To get a better draft, complete the facts it lists, then check again.","منشئ الجداول يستخدم المسجَّل فقط. لمسودة أفضل أكمل البيانات التي يذكرها، ثم راجع مرة أخرى."],
    ["It does not read written rules or notes. Check those by hand.","لا يقرأ القواعد المكتوبة نصًّا ولا الملاحظات. راجعها يدويًا."],
    ["If you change anything on the page, press **Check the draft** again before saving.","إذا غيّرت أي شيء في الصفحة فاضغط **مراجعة المسودة** مرة أخرى قبل الحفظ."]
  ],
});
H("staff/schedules/:id", "ADMIN HR_MANAGER", {
  title: ["Schedule","الجدول"],
  what: ["View one schedule, change one day at a time and spot gaps. Every change is logged.","اعرض جدولًا واحدًا، وغيّر يومًا في كل مرة، واكتشف النواقص. كل تغيير يُسجَّل."],
  steps: [
    ["Pick a view (**By person**, **By branch**, **One person**, **To look at**, **Change log**), the job and the **Week**.","اختر عرضًا (**حسب الشخص**، **حسب الفرع**، **شخص واحد**، **للمراجعة**، **سجل التغييرات**)، والعمل و**الأسبوع**."],
    ["While it is in use or a draft, press a day, a name or **Change** to edit that day.","ما دام الجدول مستخدمًا أو مسودة، اضغط على يوم أو اسم أو **تغيير** لتعديل ذلك اليوم."],
    ["Choose the shift or **Day off**, **Branch**, **From**, **To**, **Note**, any second shift and why, then **Save**.","اختر الوردية أو **يوم الإجازة**، و**الفرع** و**من** و**إلى** و**ملاحظة** وأي وردية ثانية والسبب، ثم **حفظ**."],
    ["**Add a person** adds someone with every day off.","زر **إضافة موظف** يضيف شخصًا تبدأ كل أيامه إجازة.","#scadd"],
    ["**To look at** shows missing cashiers, nights without support and shifts after someone left; **Branches that need support** sets their order.","يعرض **للمراجعة** نقص الكاشير، والليالي بلا مساندة، والورديات بعد مغادرة أحدهم؛ وزر **الفروع التي تحتاج مساندة** يحدد ترتيبها."],
    ["In **Change log**, **Put back** restores a day as a new change.","في **سجل التغييرات** يعيد زر **إرجاع** اليوم كما كان، كتغيير جديد."],
    ["For a draft from the builder, **How it was built** shows what it found. When the draft is right, press **Start using it** and confirm.","في المسودة التي أعدّها منشئ الجداول يعرض **كيف أُعدّ** ما وجده. عندما تصبح المسودة صحيحة اضغط **ابدأ استخدامه** وأكّد.","#scstart"],
    ["Use **Print**, **Name** to rename, **Put it away** when finished, or **Bring back into use**.","استخدم **طباعة**، و**الاسم** لتغيير الاسم، و**أرشفة** عند الانتهاء، أو **إعادة للاستخدام**.","#scarch"]
  ],
  tips: [
    ["Each change raises the version; warnings after saving are only pointers.","كل تغيير يرفع رقم الإصدار، والتنبيهات بعد الحفظ مجرد إشارات."],
    ["**Take off this schedule** works only for someone with no shifts or history in it.","زر **إزالة من هذا الجدول** يعمل فقط لمن ليس له ورديات أو سجل فيه."],
    ["A put-away schedule cannot be changed; nothing is deleted.","الجدول المؤرشف لا يمكن تغييره، ولا يُحذف شيء."],
    ["Only one schedule for the same days can be in use. Put the old one away before you start using a draft for the same days.","لا يُستخدم إلا جدول واحد للأيام نفسها. أرشف القديم قبل أن تبدأ استخدام مسودة للأيام نفسها."]
  ],
});
H("staff/schedules/:id/print", "ADMIN HR_MANAGER", {
  title: ["Print the schedule","طباعة الجدول"],
  what: ["Prepare paper copies of a schedule, in English or Arabic.","جهّز نسخًا ورقية من الجدول بالعربية أو الإنجليزية."],
  steps: [
    ["Choose the **Layout**: **One page for each person**, **One page for each branch** (branch schedules only) or **Everyone, week by week**.","اختر **الشكل**: **صفحة لكل شخص** أو **صفحة لكل فرع** (لجداول الفروع فقط) أو **الجميع، أسبوعًا بأسبوع**.","#pl"],
    ["Choose **Who** (when there is more than one job) and the **Language of the sheet**.","اختر **من** (عند وجود أكثر من عمل) و**لغة الورقة**.","#pg"],
    ["Tick or untick **Show the times** and **Show the notes**.","ضع علامة على **إظهار الأوقات** و**إظهار الملاحظات** أو أزلها.","#pt"],
    ["While the schedule is in use, tick people under **Do not show the days off of these people** to leave their days off blank.","ما دام الجدول مستخدمًا، حدّد الأشخاص في **عدم إظهار أيام إجازة هؤلاء الأشخاص** لتبقى أيام إجازتهم فارغة."],
    ["Press **Print**, and choose landscape in the printer window if needed.","اضغط **طباعة**، واختر الوضع الأفقي في نافذة الطابعة عند الحاجة.","#scprint"],
    ["Press **Back** to return to the schedule.","اضغط **رجوع** للعودة إلى الجدول."]
  ],
  tips: [
    ["Hiding days off changes only the sheet, is kept for next time, and leaves out notes that mention those people.","إخفاء أيام الإجازة يغيّر الورقة فقط، ويُحفظ للمرة القادمة، ولا تظهر في الأوراق الملاحظات التي تذكر هؤلاء الأشخاص."],
    ["Names and notes are printed as they are recorded.","تُطبع الأسماء والملاحظات كما هي مسجلة."]
  ],
});
H("_intro", "HR_MANAGER", {
  title: ["HR manager — how your work goes","مدير الموارد البشرية — كيف يسير عملك"],
  what: ["You keep the employee files, decide requests, look after attendance and leave, and make the monthly payroll.","تحفظ ملفات الموظفين، وتقرر الطلبات، وتتابع الحضور والإجازات، وتعد مسير الرواتب الشهري."],
  steps: [
    ["Each morning open **HR Overview**: who is in, who is late, and the requests waiting for you.","كل صباح افتح **نظرة عامة على الموارد البشرية**: من حضر ومن تأخر والطلبات التي تنتظرك."],
    ["Decide the **Requests**, and approve new phones in **Clock-in Phones**. A new phone cannot clock in before that.","اتخذ قرار **الطلبات**، ووافق على الهواتف الجديدة في **جوالات تسجيل الحضور**. الهاتف الجديد لا يسجل الحضور قبل ذلك."],
    ["When the month ends, open **Payroll** and follow the steps. One button closes the attendance and works out everyone's pay.","عند نهاية الشهر افتح **الرواتب** واتبع الخطوات. زر واحد يقفل الحضور ويحسب رواتب الجميع."],
    ["You send the payroll to the CFO, who approves it. After that nothing in it can change.","ترسل المسير إلى المدير المالي فيعتمده. بعد ذلك لا يتغير فيه شيء."]
  ],
  tips: [
    ["Every time someone opens a person's pay it is written down.","كل مرة يفتح فيها أحد راتب موظف تُسجَّل."],
    ["A request of your own is decided by the CFO when there is no other HR manager.","طلبك أنت يقرره المدير المالي إذا لم يوجد مدير موارد بشرية آخر."]
  ],
});
H("home", "HR_MANAGER", {
  title: ["HR Overview","نظرة عامة على الموارد البشرية"],
  what: ["Today in numbers: who is in, late, absent or on leave, and what is waiting for you.","اليوم بالأرقام: من حضر أو تأخر أو غاب أو في إجازة، وما ينتظرك."],
  steps: [
    ["Press a number to open the list behind it.","اضغط على أي رقم لفتح قائمته."],
    ["Before the first use, check the leave figures, pin each workplace on the map and give each person a login from their file.","قبل أول استخدام راجع أرقام الإجازات، وحدّد كل مكان عمل على الخريطة، وأعطِ كل موظف حساب دخول من ملفه."]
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
H("hr/people/:id", "HR_MANAGER", {
  title: ["Employee file","ملف الموظف"],
  what: ["The person's details, pay, login, documents and leaving.","بيانات الموظف وراتبه وحساب دخوله ومستنداته ومغادرته."],
  steps: [
    ["**Edit the file** changes details, contract, direct manager, usual hours and IBAN.","**تعديل الملف** يغيّر البيانات والعقد والمدير المباشر والدوام المعتاد والآيبان."],
    ["**Change pay** adds a new pay from a date. If it starts in the middle of a month, each part of the month is paid at its own rate.","**تغيير الراتب** يضيف راتبًا جديدًا من تاريخ. إذا بدأ في منتصف الشهر يُحسب كل جزء من الشهر براتبه."],
    ["**Make an employee login** gives a username and a temporary password. A manager who already signs in uses **Link an existing login**.","**إنشاء حساب دخول للموظف** يعطي اسم مستخدم وكلمة مرور مؤقتة. المدير الذي لديه حساب يُستخدم له **ربط حساب موجود**."],
    ["When the person leaves, press **Final settlement**. The CFO approves it. When it is paid, say whether by bank transfer or cash, and from which bank account or petty cash box.","عند المغادرة اضغط **المخالصة النهائية**. يعتمدها المدير المالي. وعند صرفها حدد هل كان بالتحويل أم نقدًا، ومن أي حساب بنكي أو صندوق عهدة."]
  ],
  tips: [
    ["Each person has one login.","لكل موظف حساب دخول واحد."]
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
H("hr/awards", "HR_MANAGER ADMIN", {
  title: ["Staff Awards","جوائز الموظفين"],
  what: ["The best branch and the best employee of a month. The ERP puts the candidates in order, HR chooses, and everyone sees the newest winners on their first screen.","أفضل فرع وأفضل موظف في الشهر. يرتب النظام المرشحين، وتختار الموارد البشرية، ويرى الجميع آخر الفائزين في شاشتهم الأولى."],
  steps: [
    ["Choose the month. Close its attendance first, otherwise the list of employees can still change.","اختر الشهر. أقفل حضوره أولًا، وإلا فقد تتغير قائمة الموظفين."],
    ["Look at the two lists. Each line shows the score and what cost points, and in which months the same branch or person won before.","انظر إلى القائمتين. يعرض كل سطر الدرجة وما خُصم منها، والأشهر التي فاز فيها الفرع أو الموظف نفسه من قبل."],
    ["Press **Choose** beside a name, write a few words for everyone if you like, and press **Give the award**. If you do not choose the first in the list you must give a reason; only HR and the administrator read that.","اضغط **اختر** بجانب الاسم، واكتب كلمة للجميع إن أردت، ثم اضغط **منح الجائزة**. إذا لم تختر الأول في القائمة فعليك ذكر السبب، ولا يقرؤه إلا الموارد البشرية ومدير النظام."],
    ["**Withdraw** takes a wrong award off everyone's first screen within about ten minutes. You must give a reason. It stays under **All awards** and you can choose again. The winner is not told.","**سحب** يزيل الجائزة الخاطئة من شاشات الجميع خلال نحو عشر دقائق، ويجب ذكر السبب. تبقى ضمن **كل الجوائز** ويمكنك الاختيار من جديد. ولا يُبلَّغ الفائز بالسحب."]
  ],
  tips: [
    ["A branch has its Branch Scorecard score, where one stock count in the month is enough. An employee has 70% their own attendance and 30% the score of their branch, or the average of all branches when their workplace has no score.","درجة الفرع هي درجته في صفحة تقييم الفروع، ويكفي فيها جرد واحد في الشهر. ودرجة الموظف 70% من حضوره و30% من درجة فرعه، أو من متوسط كل الفروع إذا لم تكن لمكان عمله درجة."],
    ["Employees with fewer than 15 days at work, or with a written warning about that month, are not in the list. Nobody can choose themself.","لا يظهر في القائمة من عمل أقل من 15 يومًا أو لديه إنذار كتابي عن ذلك الشهر. ولا يمكن لأحد اختيار نفسه."],
    ["Everyone sees only the names and your words, never the scores.","يرى الجميع الاسمين وكلمتك فقط، ولا يرون الدرجات أبدًا."]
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
H("hr/payroll", "HR_MANAGER", {
  title: ["Payroll","الرواتب"],
  what: ["One payroll a month, made by one person. The page always shows the next step.","مسير واحد كل شهر يعده شخص واحد. تعرض الصفحة دائمًا الخطوة التالية."],
  steps: [
    ["Decide the requests still waiting, and put right what the page lists: no pay, no IBAN, a mistyped IBAN, never clocked in.","اتخذ قرار الطلبات المنتظرة، وصحّح ما تعرضه الصفحة: بلا راتب، بلا آيبان، آيبان خاطئ، بلا حضور."],
    ["Press **Close attendance and make the payroll**. Everyone with pay in their file is included.","اضغط **إقفال الحضور وإعداد المسير**. يُضاف كل من له راتب في ملفه."],
    ["Under **Lateness**, choose for each late person whether it is taken from their pay (**Deduct** or **Don't deduct**, or for everyone at once). Until you choose, the starting choice in HR Settings applies.","تحت **التأخير** اختر لكل متأخر هل يُخصم من راتبه (**خصم** أو **لا تخصم**، أو للجميع دفعة واحدة). إلى أن تختار، يسري الخيار الافتراضي في إعدادات الموارد البشرية."],
    ["Add bonuses and deductions one by one, or paste them all with **Add many from Excel**: staff number, amount, reason.","أضف المكافآت والخصومات واحدة واحدة، أو الصقها كلها من **إضافة عدة بنود من Excel**: الرقم الوظيفي، المبلغ، السبب."],
    ["Read **To look at** and **What changed since** last month, then press **Send to the CFO**. You can take it back until it is approved.","اقرأ **للمراجعة** و**ما الذي تغيّر منذ** الشهر الماضي، ثم اضغط **إرسال إلى المدير المالي**. يمكنك استعادته قبل الاعتماد."],
    ["You get a message when the CFO approves. Press **Download the bank file**, upload it to the bank and Mudad, and press **Mark paid** when the bank has paid, choosing the bank account it was paid from.","تصلك رسالة عند اعتماد المدير المالي. اضغط **تنزيل ملف البنك**، وارفعه إلى البنك ومُدد، ثم اضغط **تسجيل الصرف** بعد صرف البنك مع اختيار الحساب البنكي الذي صُرف منه."]
  ],
  tips: [
    ["Before the first real payroll, press **Try the bank file first**: a file with two or three people and SAR 1 each, in the real layout, for the bank to check. It is not a payroll and must not go to Mudad.","قبل أول مسير رواتب حقيقي اضغط **جرّب ملف البنك أولًا**: ملف بموظفَين أو ثلاثة وريال واحد لكل منهم بالتنسيق الحقيقي ليتحقق منه البنك. ليس مسير رواتب ولا يُرفع إلى مُدد."],
    ["**Upload pay from Excel** loads salaries, ID numbers and IBANs for many people at once, after a check screen.","**رفع الرواتب من Excel** يحمّل الرواتب وأرقام الهوية والآيبان لعدة موظفين دفعة واحدة بعد شاشة مراجعة."],
    ["If something changes after the payroll is made, the page says so. Press **Work out again**.","إذا تغيّر شيء بعد إعداد المسير تنبهك الصفحة. اضغط **إعادة الحساب**."],
    ["After approval nothing changes; a correction goes into the next month as an addition or a deduction.","بعد الاعتماد لا يتغير شيء؛ التصحيح يكون في الشهر التالي كإضافة أو خصم."]
  ],
});
H("hr/pay-upload", "HR_MANAGER", {
  title: ["Upload pay from Excel","رفع الرواتب من Excel"],
  what: ["Salaries, allowances, ID numbers and bank accounts for many people at once, from one Excel file, checked row by row before anything is saved.","الرواتب والبدلات وأرقام الهوية والحسابات البنكية لعدة موظفين دفعة واحدة من ملف Excel واحد، تُراجع صفًا صفًا قبل حفظ أي شيء."],
  steps: [
    ["Press **Download Excel form**. It lists everyone working now with their pay and bank details as saved today.","اضغط **تنزيل نموذج Excel**. فيه كل من يعمل حاليًا مع رواتبهم وبياناتهم البنكية كما هي محفوظة اليوم.","#hpform"],
    ["Fill in what changed. Leave a cell empty to keep what is saved. Set **New pay starts from** to the first day the new pay counts.","املأ ما تغيّر. اترك الخلية فارغة للإبقاء على المحفوظ. حدد **يبدأ الراتب الجديد من** بأول يوم يسري فيه الراتب الجديد.","#hpfrom"],
    ["Upload the file and read each row: **Will change** shows the old and new values, **Has a problem** says why the row is left out.","ارفع الملف واقرأ كل صف: **سيتغير** يعرض القيم القديمة والجديدة، و**فيه مشكلة** يذكر سبب استبعاد الصف."],
    ["Press **Save the changes**. The rows with a problem are not saved; correct them and upload again.","اضغط **حفظ التغييرات**. الصفوف التي فيها مشكلة لا تُحفظ؛ صحّحها وارفع الملف مرة أخرى."]
  ],
  tips: [
    ["A mistyped IBAN, an ID number of the wrong shape, a person who has left, or a pay change for a month whose payroll is approved are refused.","يُرفض الآيبان المكتوب خطأ، ورقم الهوية بصيغة غير صحيحة، والموظف الذي غادر، وتغيير الراتب لشهر اعتُمد مسيره."],
    ["Every download of the form is written down as a look at pay, like opening a file.","كل تنزيل للنموذج يُسجَّل كاطلاع على الرواتب، مثل فتح الملف."]
  ],
});
H("hr/sites", "HR_MANAGER ADMIN", {
  title: ["Workplaces on the map","أماكن العمل على الخريطة"],
  what: ["The pin of each branch and workplace. People can clock in only within the distance of their workplace's pin.","موقع كل فرع ومكان عمل. لا يسجل الموظفون حضورهم إلا ضمن المسافة المحددة من موقع مكان عملهم."],
  steps: [
    ["Stand at the workplace and press **Use where I am**, or paste a Google Maps link (or \"latitude, longitude\") into the latitude box.","قف في مكان العمل واضغط **استخدم موقعي**، أو الصق رابط خرائط Google (أو «خط العرض، خط الطول») في خانة خط العرض."],
    ["To check many places at once, press **Download Excel form**, fill in the Google Maps link of each place, and **Upload proposed places**. They appear above the list as proposals, with the distance from the saved pin.","للتحقق من عدة أماكن دفعة واحدة اضغط **تنزيل نموذج Excel**، واملأ رابط خرائط Google لكل مكان، ثم **رفع الأماكن المقترحة**. تظهر فوق القائمة كمقترحات مع المسافة عن الموقع المحفوظ.","#hsform"],
    ["Open **Map** on each proposed row and check it is the right place, then press **Save** on that row. Nothing is saved by itself.","افتح **الخريطة** في كل صف مقترح وتحقق أنه المكان الصحيح، ثم اضغط **حفظ** في ذلك الصف. لا يُحفظ شيء من تلقاء نفسه."]
  ],
  tips: [
    ["A wrong pin stops the whole branch from clocking in. When in doubt, go to the place and use **Use where I am**.","الموقع الخاطئ يمنع الفرع كله من تسجيل الحضور. عند الشك اذهب إلى المكان واستخدم **استخدم موقعي**."]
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
