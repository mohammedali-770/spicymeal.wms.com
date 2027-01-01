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
H("teams", "ADMIN", {
  title: ["Teams","الفرق"],
  what: ["Groups people can send requests to, for example Procurement. Anyone in the team can take a request, and everyone in it sees it.","مجموعات يمكن إرسال الطلبات إليها، مثل المشتريات. يستطيع أي عضو في الفريق أن يتولى الطلب، ويراه جميع الأعضاء."],
  steps: [
    ["Press **New team**.","اضغط **فريق جديد**.","#tnew"],
    ["Type the **Team name** and, if you like, **What they do (optional)**.","اكتب **اسم الفريق** وإن شئت **ما الذي يقومون به (اختياري)**."],
    ["Under **People in the team**, tick each person; use **Find a person** to search.","تحت **أعضاء الفريق** اختر كل شخص؛ واستخدم **ابحث عن شخص** للبحث."],
    ["Press **Save**. The team can now be chosen when sending a message or request.","اضغط **حفظ**. يمكن الآن اختيار الفريق عند إرسال رسالة أو طلب."],
    ["To edit a team, press **Change** on its card. Untick **In use** to stop people sending to it.","لتعديل فريق اضغط **تغيير** على بطاقته. وأزل علامة **مستخدم** لإيقاف الإرسال إليه.",".team-grid"]
  ],
  tips: [
    ["Two teams cannot have the same name, and a team with nobody in it cannot receive requests.","لا يمكن أن يحمل فريقان الاسم نفسه، ولا يستقبل الفريق الفارغ أي طلبات."],
    ["Changing a team does not change who is in conversations already sent.","تعديل الفريق لا يغيّر المشاركين في المحادثات المرسلة من قبل."]
  ],
});
H("whatsapp", "ADMIN", {
  title: ["WhatsApp","واتساب"],
  what: ["Sends notifications on WhatsApp and brings replies back into the conversation. It only works after the owner connects a WhatsApp Business number.","يرسل الإشعارات على واتساب ويعيد الردود إلى المحادثة. لا يعمل إلا بعد أن يربط المالك رقم واتساب للأعمال."],
  steps: [
    ["Until then the note at the top says **WhatsApp is not working yet. Below is what is missing.** and nothing is sent.","قبل ذلك تقول الملاحظة في الأعلى **واتساب لا يعمل بعد. ما ينقص موضح أدناه.** ولا يُرسل شيء."],
    ["**1. Keys on the server** ticks each key that is set; the person who looks after the server adds them, never here.","**1. المفاتيح على الخادم** تضع علامة صح على كل مفتاح موجود؛ ويضيفها المسؤول عن الخادم، وليس هنا أبدًا.",".checklist"],
    ["In **2. Settings** set **Switched on**, **Message template name**, **Template language** and **Morning summary at**, then press **Save**.","في **2. الإعدادات** حدّد **تم التشغيل** و**اسم قالب الرسالة** و**لغة القالب** و**الملخص الصباحي الساعة**، ثم اضغط **حفظ**.","#waset"],
    ["Follow **How to connect it (done once)** to set it up with Meta.","اتبع **طريقة الربط (مرة واحدة فقط)** لإعداده مع Meta.","ol.steps"],
    ["When ready, press **Send me a test message** (add your number under **My notifications** first).","عندما يصبح جاهزًا اضغط **أرسل لي رسالة تجريبية** (أضف رقمك أولًا في **إشعاراتي**).","#watest"],
    ["Check the counts, **People who switched it on** and **Last messages**.","راجع الأعداد و**من فعّلوه** و**آخر الرسائل**.",".tiles"]
  ],
  tips: [
    ["Only people who switched it on under **My notifications** get messages; Meta charges per conversation.","لا تصل الرسائل إلا لمن فعّله في **إشعاراتي**؛ وتحاسب Meta على كل محادثة."]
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
H("quotes", "ADMIN", {
  title: ["Quotation Requests","طلبات عروض الأسعار"],
  what: ["The prices the warehouse and the factory asked suppliers for. You can read them; the managers send them.","الأسعار التي طلبها المستودع والمصنع من الموردين. يمكنك الاطلاع عليها، والمدراء هم من يرسلونها."],
  steps: [
    ["Tap a request to see the messages and the price.","اضغط على الطلب لرؤية الرسائل والسعر."],
    ["Set who sells each item in **Item suppliers**.","حدد من يبيع كل صنف في **موردو الأصناف**.","a[href=\"#/item-suppliers\"]"]
  ],
  tips: [
    ["Connect the company number on the **WhatsApp** screen, under **Quotation requests to suppliers**.","اربط رقم الشركة في شاشة **واتساب** ضمن **طلبات عروض الأسعار للموردين**."]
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
H("po", "ADMIN", {
  title: ["Purchase Orders","أوامر الشراء"],
  what: ["Purchase orders from the warehouse and the factory. Large orders wait here for your approval.","أوامر الشراء من المستودع والمصنع. الطلبات الكبيرة تنتظر موافقتك هنا."],
  steps: [
    ["A note at the top says how many orders are waiting for your approval.","تظهر في الأعلى ملاحظة بعدد الطلبات التي تنتظر موافقتك."],
    ["Switch between the tabs **Open**, **Delivered** and **Rejected / cancelled**.","تنقّل بين التبويبات **مفتوح** و**تم التوصيل** و**مرفوض / ملغى**.",".seg"],
    ["Each number shows whether the order is for the warehouse or the factory.","يظهر بجانب كل رقم إن كان الطلب للمستودع أو للمصنع."],
    ["Tap an order marked **Waiting for approval** to open it and approve or reject it.","اضغط على طلب عليه **بانتظار الموافقة** لفتحه والموافقة عليه أو رفضه."]
  ],
  tips: [
    ["The bell tells you when a purchase order waits for your approval.","يخبرك الجرس عندما ينتظر أمر شراء موافقتك."],
    ["Drafts appear only after the manager places them.","المسودات لا تظهر إلا بعد أن يؤكدها المدير."]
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
H("po/:id", "ADMIN", {
  title: ["Purchase order","أمر شراء"],
  what: ["One purchase order. When it waits for your approval, approve or reject it here.","أمر شراء واحد. عندما ينتظر موافقتك، وافق عليه أو ارفضه من هنا."],
  steps: [
    ["Read the note at the top: it says why approval is needed — the total, or the total with other orders to this supplier today, is above the limit.","اقرأ الملاحظة في الأعلى: توضح سبب الحاجة للموافقة — الإجمالي، أو الإجمالي مع طلبات أخرى لنفس المورد اليوم، فوق الحد."],
    ["Check the supplier, the items, the prices and the total.","راجع المورد والأصناف والأسعار والإجمالي."],
    ["Tap **Approve** and confirm; the manager can then send it to the supplier.","اضغط **موافقة** وأكّد؛ بعدها يستطيع المدير إرساله للمورد.","[data-a=\"approve\"]"],
    ["Or tap **Reject** and write the reason; the manager will see it.","أو اضغط **رفض** واكتب السبب؛ سيراه المدير.","[data-a=\"reject\"]"],
    ["Tap **Print / PDF** to print the order.","اضغط **طباعة / PDF** لطباعة الطلب.","[data-a=\"print\"]"]
  ],
  tips: [
    ["The CFO approves or rejects a purchase order above the limit; the administrator can do it too.","المدير المالي يوافق على أمر الشراء الذي يتجاوز الحد أو يرفضه، ويستطيع مدير النظام ذلك أيضًا."]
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
H("recipes/menu", "CFO ADMIN", {
  title: ["Menu recipe","وصفة صنف القائمة"],
  what: ["Set what ONE portion of this menu item (and size) takes from stock.","حدّد ما تحتاجه حصة واحدة من هذا الصنف (والحجم) من المخزون."],
  steps: [
    ["On each line, choose the **Ingredient** and type the **Quantity for one portion**, in the ingredient’s own stock unit (shown in brackets).","في كل بند اختر **المكوّن** واكتب **الكمية للحصة الواحدة** بوحدة تخزين المكوّن نفسه (تظهر بين قوسين).","#rc"],
    ["Tap **+ Add ingredient** for another line; **Remove** deletes one.","اضغط **+ إضافة مكوّن** لبند آخر؛ و**إزالة** تحذف البند.","#radd"],
    ["Tap **Save recipe**.","اضغط **حفظ الوصفة**.","#rsave"],
    ["Tap **Back** to return to the menu items.","اضغط **رجوع** للعودة إلى أصناف القائمة."]
  ],
  tips: [
    ["Quantities must be above 0, with up to 4 decimals: 0.15 of an item stocked by the kilogram means 150 grams.","يجب أن تكون الكميات أكبر من صفر، وبأربع خانات عشرية كحد أقصى: 0.15 من صنف يُخزَّن بالكيلوجرام تعني 150 جرامًا."],
    ["Each size of a menu item has its own recipe.","لكل حجم من الصنف وصفته الخاصة."],
    ["Every save is kept as a version, so earlier days keep the recipe they had.","كل حفظ يبقى كإصدار، فتحتفظ الأيام السابقة بالوصفة التي كانت لها."]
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
H("_intro", "CFO", {
  title: ["CFO — how your day works","المدير المالي — كيف يسير يومك"],
  what: ["You approve and pay supplier payments, decide on change requests and watch the money across the company.","توافق على مدفوعات الموردين وتدفعها، وتبتّ في طلبات التغيير، وتتابع الأموال في الشركة كلها."],
  steps: [
    ["Start on **Overview** (in **My Day**): check **Waiting for your approval** and **Approved — to pay**.","ابدأ من **نظرة عامة** (ضمن **يومي**): راجع **بانتظار موافقتك** و**موافق عليه — للدفع**."],
    ["Press **Review payment requests**, open each request and **Approve** it or **Return to accounts**.","اضغط **مراجعة طلبات الدفع**، وافتح كل طلب ثم اختر **موافقة** أو **إعادة للحسابات**."],
    ["After the bank transfer, open the request and press **Mark as paid** with the transfer reference.","بعد التحويل البنكي، افتح الطلب واضغط **تحديد كمدفوع** مع مرجع التحويل."],
    ["Open **Change Requests** and approve or reject what the accountant asked for.","افتح **طلبات التغيير** ووافق أو ارفض ما طلبه المحاسب."],
    ["Look at **Dashboard** and **Branch Scorecard** for the overall picture.","راجع **لوحة المتابعة** و**تقييم الفروع** لرؤية الصورة العامة."],
    ["Set the monthly figures in **Budgets** and compare spending with them.","حدّد أرقام الشهر في **الميزانيات** وقارن الصرف بها."],
    ["After each month, close the bank month in **Reconciliation**.","بعد كل شهر، أغلق شهر البنك من **المطابقة**."],
    ["The books keep themselves: open the **Books Dashboard**, **Balance Sheet** or **Profit & Loss** at any time; post the journals accounts send you and record the VAT return.","الدفاتر تُحدَّث تلقائيًا: افتح **لوحة الدفاتر** أو **قائمة المركز المالي** أو **الأرباح والخسائر** في أي وقت؛ ورحّل القيود التي يرسلها المحاسب وسجّل إقرار الضريبة."]
  ],
  tips: [
    ["Payments above the limit also need the administrator to approve them before you can mark them as paid.","الدفعات التي تتجاوز الحد تحتاج اعتماد مدير النظام قبل أن تحددها كمدفوعة."]
  ],
});
H("home", "CFO", {
  title: ["CFO","المدير المالي"],
  what: ["Your starting page: payments waiting for you, money owed to suppliers and how the month is going.","صفحة البداية: الدفعات التي تنتظرك، والمستحق للموردين، وكيف يسير الشهر."],
  steps: [
    ["Press **Review payment requests** to see the requests waiting for your approval.","اضغط **مراجعة طلبات الدفع** لرؤية الطلبات التي تنتظر موافقتك."],
    ["Check **Waiting for your approval** and **Approved — to pay**.","راجع **بانتظار موافقتك** و**موافق عليه — للدفع**."],
    ["Watch the money tiles, such as **Overdue to suppliers (SAR)**, **Open payment requests (SAR)** and **Paid this month (SAR)**.","تابع بطاقات المبالغ مثل **متأخرات للموردين (ريال)** و**طلبات الدفع المفتوحة (ريال)** و**المدفوع هذا الشهر (ريال)**."],
    ["Some tiles appear only when needed, such as **Change requests waiting for the CFO**, **Payments waiting for the administrator** and **Budget areas over budget**.","تظهر بعض البطاقات عند الحاجة فقط، مثل **طلبات تغيير بانتظار المدير المالي** و**مدفوعات بانتظار مدير النظام** و**بنود تجاوزت الميزانية**."],
    ["Tap any tile to open the list behind it.","اضغط أي بطاقة لفتح القائمة الخاصة بها."],
    ["In **Top branches this month**, tap a branch to open its statement, or press **All branches**.","في **أعلى الفروع هذا الشهر**، اضغط فرعًا لفتح كشفه، أو اضغط **كل الفروع**."]
  ],
  tips: [],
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
H("costs", "CFO", {
  title: ["Item Costs","تكاليف الأصناف"],
  what: ["See the cost price of each item. Only the accountant can change costs.","اطّلع على سعر التكلفة لكل صنف. المحاسب وحده يغيّر التكاليف."],
  steps: [
    ["Filter by **Source** or **Search**, or tick **Only items without a cost**.","صفِّ حسب **المصدر** أو **بحث**، أو اختر الأصناف التي بلا تكلفة فقط.","#cf"],
    ["Compare the cost with the last purchase price; a ≠ mark means they differ by more than 5%.","قارن التكلفة بآخر سعر شراء؛ علامة ≠ تعني فرقًا يزيد عن 5%."],
    ["Press **History** on a row to see its past costs.","اضغط **السجل** في أي سطر لرؤية تكاليفه السابقة."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [],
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
H("invoices/:id", "CFO", {
  title: ["Supplier invoice","فاتورة مورد"],
  what: ["See one supplier invoice, its prices and how it compares with the purchase order. Only the accountant can change or check it.","اطّلع على فاتورة مورد وأسعارها ومقارنتها بأمر الشراء. المحاسب وحده يعدّلها أو يدققها."],
  steps: [
    ["Read the invoice number, the lines and the prices.","اقرأ رقم الفاتورة والبنود والأسعار."],
    ["Look at **Compared with purchase order** to see any differences.","راجع **مقارنة مع أمر الشراء** لمعرفة أي فروقات."],
    ["See whether the invoice is checked or already in a payment request.","تحقق هل الفاتورة مُدققة أو موجودة في طلب دفع."],
    ["Press **Back** to return to the list.","اضغط **رجوع** للعودة إلى القائمة."]
  ],
  tips: [],
});
H("requests", "CFO", {
  title: ["Payment Requests","طلبات الدفع"],
  what: ["Supplier payments sent by accounts for your approval.","مدفوعات الموردين المرسلة من الحسابات لموافقتك."],
  steps: [
    ["The list opens on **Waiting for CFO**; use the other tabs to see **Approved**, **Paid**, **Returned** or **All**.","تفتح القائمة على **بانتظار المدير المالي**؛ استخدم التبويبات الأخرى لرؤية **موافق عليه** و**مدفوعة** و**مُعاد** و**الكل**."],
    ["Tap a request to open it, approve it or return it.","اضغط الطلب لفتحه والموافقة عليه أو إعادته."],
    ["Check the **Approved** tab for payments still to make.","راجع تبويب **موافق عليه** لمعرفة الدفعات التي لم تُنفّذ بعد."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["The bell tells you when accounts send you a request, or withdraw one.","يخبرك الجرس عندما ترسل لك الحسابات طلبًا أو تسحبه."],
    ["**Waiting for administrator** means the payment is above the limit and needs the administrator before you can pay it.","**بانتظار مدير النظام** تعني أن الدفعة تتجاوز الحد وتحتاج اعتماده قبل أن تدفعها."]
  ],
});
H("requests", "ADMIN", {
  title: ["Payment Approvals","اعتماد المدفوعات"],
  what: ["Payments above the limit need your approval after the CFO.","الدفعات التي تتجاوز الحد تحتاج اعتمادك بعد المدير المالي."],
  steps: [
    ["The list opens on **Approved**; look for the **Waiting for administrator** badge.","تفتح القائمة على **موافق عليه**؛ ابحث عن شارة **بانتظار مدير النظام**."],
    ["Use the other tabs to see **All**, **Waiting for CFO**, **Paid** or **Returned**.","استخدم التبويبات الأخرى لرؤية **الكل** و**بانتظار المدير المالي** و**مدفوعة** و**مُعاد**."],
    ["Tap a request to open it and approve the payment or return it.","اضغط الطلب لفتحه واعتماد الدفع أو إعادته."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["The bell tells you when a payment waits for your second approval.","يخبرك الجرس عندما تنتظر دفعة موافقتك الثانية."],
    ["You set the limit in **Settings** (**Your approval needed above (SAR)**).","تحدّد الحد من **الإعدادات** (**يلزم اعتمادك لما يتجاوز (ريال)**)."]
  ],
});
H("requests/new", "CFO", {
  title: ["New Payment Request","طلب دفع جديد"],
  what: ["Only the accountant prepares payment requests. Your part is to approve and pay them.","المحاسب وحده يجهّز طلبات الدفع. دورك هو الموافقة عليها ودفعها."],
  steps: [
    ["Open **Payment Requests** to see the requests sent to you.","افتح **طلبات الدفع** لرؤية الطلبات المرسلة إليك."],
    ["Open a request to **Approve** it or **Return to accounts**.","افتح الطلب لاختيار **موافقة** أو **إعادة للحسابات**."],
    ["After paying, open the request and press **Mark as paid**.","بعد الدفع، افتح الطلب واضغط **تحديد كمدفوع**."]
  ],
  tips: [],
});
H("requests/:id", "CFO", {
  title: ["Payment Request","طلب دفع"],
  what: ["Approve one payment request, return it, or record that it was paid.","وافق على طلب دفع أو أعده أو سجّل أنه دُفع."],
  steps: [
    ["Check the invoices, the total and the supplier bank details.","راجع الفواتير والإجمالي والبيانات البنكية للمورد."],
    ["Press **Approve** and confirm, or **Return to accounts** with a reason.","اضغط **موافقة** وأكّد، أو **إعادة للحسابات** مع ذكر السبب.","#ap"],
    ["After the bank transfer, press **Mark as paid**.","بعد التحويل البنكي، اضغط **تحديد كمدفوع**.","#pd"],
    ["Fill in **Paid from (our bank account)**, **Payment date** and **Bank transfer reference**; all are required.","املأ **الدفع من (حسابنا البنكي)** و**تاريخ الدفع** و**مرجع التحويل البنكي**؛ وكلها مطلوبة."],
    ["Press **Excel** or **Print / PDF**, or **All requests** to go back.","اضغط **إكسل** أو **طباعة / PDF**، أو **كل الطلبات** للعودة."]
  ],
  tips: [
    ["If the payment is above the limit, the administrator must approve it before you can mark it as paid.","إذا تجاوزت الدفعة الحد، يجب أن يعتمدها مدير النظام قبل أن تحددها كمدفوعة."],
    ["The limit counts everything requested for the same supplier in the last 7 days, so splitting a payment does not avoid it.","يُحسب الحد على كل ما طُلب للمورد نفسه خلال آخر 7 أيام، فتقسيم الدفعة لا يتجاوزه."],
    ["A paid request cannot be cancelled or returned.","لا يمكن إلغاء الطلب المدفوع أو إعادته."]
  ],
});
H("requests/:id", "ADMIN", {
  title: ["Payment Request","طلب دفع"],
  what: ["Give the second approval for a large supplier payment after the CFO has approved it.","أعطِ الاعتماد الثاني لدفعة مورد كبيرة بعد موافقة المدير المالي."],
  steps: [
    ["Check the invoices, the total and the supplier bank details.","راجع الفواتير والإجمالي والبيانات البنكية للمورد."],
    ["When it shows **Waiting for administrator**, press **Approve payment**.","عندما يظهر **بانتظار مدير النظام**، اضغط **اعتماد الدفع**.","#oa"],
    ["Or press **Return to accounts** and write the reason.","أو اضغط **إعادة للحسابات** واكتب السبب.","#rj"],
    ["Press **Excel** or **Print / PDF**, or **All requests** to go back.","اضغط **إكسل** أو **طباعة / PDF**، أو **كل الطلبات** للعودة."]
  ],
  tips: [
    ["After your approval, the CFO makes the transfer and marks it as paid.","بعد اعتمادك، يقوم المدير المالي بالتحويل ويحدده كمدفوع."]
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
H("budgets", "CFO", {
  title: ["Budgets","الميزانيات"],
  what: ["Set a monthly budget for each spending area and compare it with what was spent.","حدّد ميزانية شهرية لكل بند صرف وقارنها بما صُرف."],
  steps: [
    ["Choose the **Month**.","اختر **الشهر**.","#bf"],
    ["Type the budget for **Warehouse purchases**, **Factory purchases** and **Maintenance**; leave it empty for no budget.","اكتب الميزانية لـ **مشتريات المستودع** و**مشتريات المصنع** و**الصيانة**؛ واتركها فارغة إن لم تكن هناك ميزانية."],
    ["Press **Save budgets**.","اضغط **حفظ الميزانيات**.","#bsave"],
    ["Compare spent and on order with each budget; a note shows any area over budget.","قارن المصروف وما هو قيد الطلب بكل ميزانية؛ وتظهر ملاحظة لأي بند تجاوزها."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["A budget stays the same in the following months until you change it.","تبقى الميزانية كما هي في الأشهر التالية حتى تغيّرها."],
    ["Spent means priced deliveries received and maintenance jobs finished, before VAT. On order is what approved purchase orders still have to deliver.","المصروف هو الاستلامات المسعّرة وأوامر عمل الصيانة المنتهية قبل الضريبة. وقيد الطلب هو ما لم يُسلَّم بعد من أوامر الشراء الموافق عليها."]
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
H("periods", "CFO", {
  title: ["Month-End","إقفال الشهر"],
  what: ["See which months are closed and what is still open. The accountant closes a month; reopening one needs your approval.","اطّلع على الأشهر المُقفلة وما زال مفتوحًا. المحاسب يقفل الشهر، وإعادة فتحه تحتاج موافقتك."],
  steps: [
    ["Look at the last 12 months and whether each is closed.","راجع آخر 12 شهرًا وهل كل منها مُقفل."],
    ["Read the **Before closing** warnings, or **All clear**.","اقرأ تنبيهات **قبل الإقفال**، أو **لا يوجد ما يقلق**."],
    ["Ask the accountant to clear open items before the month is closed.","اطلب من المحاسب إنهاء البنود المفتوحة قبل إقفال الشهر."],
    ["When the accountant asks to reopen a month, read the reason and press **Reopen the month** or **Refuse** (with a reason).","عندما يطلب المحاسب إعادة فتح شهر، اقرأ السبب واضغط **إعادة فتح الشهر** أو **رفض** (مع ذكر السبب)."]
  ],
  tips: [
    ["A closed month blocks orders, receipts, counts, production, prices and costs dated in it.","الشهر المُقفل يمنع الطلبات والاستلامات والجرد والإنتاج والأسعار والتكاليف المؤرخة فيه."]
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
H("settings", "CFO", {
  title: ["Company & Suppliers","الشركة والموردون"],
  what: ["See the company details, our bank accounts and the suppliers. Only the accountant can change them.","اطّلع على بيانات الشركة وحساباتنا البنكية والموردين. المحاسب وحده يغيّرها."],
  steps: [
    ["Read the company name, VAT rate and company bank accounts.","اقرأ اسم الشركة ونسبة الضريبة والحسابات البنكية للشركة."],
    ["Look through the suppliers and their payment terms and bank details.","راجع الموردين ومدة السداد والبيانات البنكية لكل منهم."],
    ["Ask the accountant to correct anything wrong before you pay.","اطلب من المحاسب تصحيح أي خطأ قبل الدفع."]
  ],
  tips: [],
});
H("dashboard", "CFO ADMIN", {
  title: ["Dashboard","لوحة المتابعة"],
  what: ["The overall picture of the business this month, compared with last month.","الصورة العامة للعمل هذا الشهر مقارنة بالشهر الماضي."],
  steps: [
    ["Read the tiles; each shows the change from last month. Tap a tile to open its list.","اقرأ البطاقات؛ كل بطاقة تعرض التغير عن الشهر الماضي. اضغط البطاقة لفتح قائمتها."],
    ["Check **Waiting for someone** and tap a row to open it.","راجع **بانتظار إجراء** واضغط سطرًا لفتحه."],
    ["Look at the chart of what was issued to branches in the last 14 days (point at a day for its value and number of orders), and the top branches.","راجع الرسم البياني لما صُرف للفروع خلال آخر 14 يومًا (أشر إلى يوم لترى قيمته وعدد الطلبات)، وأعلى الفروع."],
    ["Check **Budgets this month** for areas near or over budget.","راجع **ميزانيات هذا الشهر** للبنود القريبة من الميزانية أو المتجاوزة لها."],
    ["Press **Branch scorecard** for branch scores, or **Print / PDF**.","اضغط **تقييم الفروع** لدرجات الفروع، أو **طباعة / PDF**."]
  ],
  tips: [
    ["Only the administrator and the CFO can see this page.","هذه الصفحة للمدير المالي ومدير النظام فقط."]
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
H("checklists/list/:id", "ADMIN", {
  title: ["Write a checklist","كتابة قائمة تحقق"],
  what: ["The name of a checklist, its days and branches, and the lines the branch answers.","اسم القائمة وأيامها وفروعها والبنود التي يجيب عنها الفرع."],
  steps: [
    ["Type the **Name** in English and, if you wish, in Arabic, and choose the **Kind**.","اكتب **الاسم** بالإنجليزية، وبالعربية إن أردت، واختر **النوع**."],
    ["Tick the days of the week the checklist is due.","ضع علامة على أيام الأسبوع التي تُستحق فيها القائمة."],
    ["Leave **All branches** ticked, or untick it and choose the branches.","اترك **كل الفروع** محددًا، أو ألغِ التحديد واختر الفروع."],
    ["Press **+ Add line** for each thing to check. Choose a tick or a measured number; for a number give the lowest or highest value allowed.","اضغط **+ إضافة بند** لكل شيء يُتحقق منه. اختر علامة أو رقمًا مقاسًا؛ وللرقم حدّد أدنى أو أعلى قيمة مسموحة."],
    ["Tick **Photo needed** on a line the branch must photograph.","ضع علامة **الصورة مطلوبة** على البند الذي يجب أن يصوّره الفرع."],
    ["Press **Save checklist**.","اضغط **حفظ القائمة**."]
  ],
  tips: [
    ["A new checklist is due from the day it is written. Earlier days are not counted as missed.","القائمة الجديدة تُستحق من يوم كتابتها. الأيام السابقة لا تُحسب فائتة."],
    ["A line you remove stays on the days that were already filled.","البند الذي تزيله يبقى في الأيام التي عُبئت من قبل."],
    ["Switch a checklist off instead of deleting it. A switched-off checklist is not counted.","أوقف القائمة بدل حذفها. القائمة الموقوفة لا تُحسب."]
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
H("recurring", "ADMIN", {
  title: ["Recurring Payments","المدفوعات المتكررة"],
  what: ["See the bills that come back regularly. The accountant and the CFO add and change them.","اطّلع على الفواتير المتكررة. المحاسب والمدير المالي يضيفانها ويعدّلانها."],
  steps: [
    ["Read the tiles: **Active recurring payments**, the expected amount per month and year, and active cost centers.","اقرأ البطاقات: **المدفوعات المتكررة النشطة**، والمبلغ المتوقع شهريًا وسنويًا، ومراكز التكلفة النشطة."],
    ["Filter by **Status**, **Category** or **Search**.","صفِّ حسب **الحالة** أو **الفئة** أو **بحث**.","#rf"],
    ["Tap a row to open the payment.","اضغط سطرًا لفتح الدفعة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [],
});
H("recurring/new", "CFO", {
  title: ["Recurring payment","دفعة متكررة"],
  what: ["Add a recurring payment. Yours is live straight away.","أضف دفعة متكررة. ما تضيفه يعمل فورًا."],
  steps: [
    ["Fill in the **Payment name**, **Category** and **Subcategory**.","املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.","#rpf"],
    ["Choose who is paid: a supplier, or type a name; add the **Account / contract number**.","اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**."],
    ["Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.","اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا."],
    ["Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.","اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**."],
    ["Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.","اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**."],
    ["Press **Add recurring payment**, or **Cancel**.","اضغط **إضافة دفعة متكررة**، أو **إلغاء**."]
  ],
  tips: [
    ["If the first due date is in the past, you can tick the box to also create the past periods.","إذا كان أول تاريخ استحقاق في الماضي، يمكنك تفعيل الخيار لإنشاء الفترات السابقة أيضًا."],
    ["Due payments are created ahead automatically. Once payments are recorded, the start date and frequency are locked.","تُنشأ الدفعات المستحقة مسبقًا تلقائيًا. وبعد تسجيل مدفوعات، يُقفل تاريخ البداية والتكرار."]
  ],
});
H("recurring/:id/edit", "CFO", {
  title: ["Recurring payment","دفعة متكررة"],
  what: ["Change the details of a recurring payment. Your own changes are made straight away.","عدّل بيانات دفعة متكررة. تغييراتك أنت تُطبَّق فورًا."],
  steps: [
    ["Fill in the **Payment name**, **Category** and **Subcategory**.","املأ **اسم الدفعة** و**الفئة** و**الفئة الفرعية**.","#rpf"],
    ["Choose who is paid: a supplier, or type a name; add the **Account / contract number**.","اختر المدفوع له: مورد، أو اكتب اسمًا؛ وأضف **رقم الحساب / العقد**."],
    ["Choose the type, **Fixed** or **Variable**, and type the amount; for variable bills it is an estimate.","اختر النوع **ثابتة** أو **متغيرة**، واكتب المبلغ؛ وفي المتغيرة يكون تقديريًا."],
    ["Choose **How often**, the **First due date** and, if needed, the **Last date (optional)**.","اختر **التكرار** و**أول تاريخ استحقاق**، وعند الحاجة **آخر تاريخ (اختياري)**."],
    ["Choose the **Cost center** and **Payment method**, and add a **Description** or **Notes**.","اختر **مركز التكلفة** و**طريقة الدفع**، وأضف **الوصف** أو **ملاحظات**."],
    ["Press **Save changes**, or **Cancel**.","اضغط **حفظ التغييرات**، أو **إلغاء**."]
  ],
  tips: [
    ["Changes the accountant asks for wait for you on **Change Requests** and at the top of the payment's page.","التغييرات التي يطلبها المحاسب تنتظرك في **طلبات التغيير** وأعلى صفحة الدفعة."],
    ["Due payments are created ahead automatically. Once payments are recorded, the start date and frequency are locked.","تُنشأ الدفعات المستحقة مسبقًا تلقائيًا. وبعد تسجيل مدفوعات، يُقفل تاريخ البداية والتكرار."]
  ],
});
H("recurring/:id", "CFO", {
  title: ["Recurring payment","دفعة متكررة"],
  what: ["One recurring payment: its details, its due periods, its cost center split and its documents — and the changes the accountant asked for.","دفعة متكررة واحدة: بياناتها وفترات استحقاقها وتوزيعها على مراكز التكلفة ووثائقها — والتغييرات التي طلبها المحاسب."],
  steps: [
    ["A change the accountant asked for shows at the top with what it changes: press **Approve**, or **Reject** with a reason.","يظهر التغيير الذي طلبه المحاسب في الأعلى مع ما سيغيّره: اضغط **موافقة**، أو **رفض** مع السبب."],
    ["A new payment the accountant added shows **Waiting for CFO approval**: check its details and press **Approve** (its due periods are then created), or **Reject** with a reason. One marked **Not approved** can still be approved with **Approve and switch on**.","الدفعة الجديدة التي أضافها المحاسب تظهر **بانتظار موافقة المدير المالي**: راجع بياناتها واضغط **موافقة** (فتُنشأ فترات استحقاقها)، أو **رفض** مع السبب. والدفعة **غير المعتمدة** يمكن اعتمادها لاحقًا عبر **اعتماد وتشغيل**."],
    ["Press **Edit** to change the details yourself; it is saved straight away.","اضغط **تعديل** لتغيير البيانات بنفسك؛ ويُحفظ فورًا."],
    ["Press **Switch off** and give a reason to stop it, or **Switch on again**.","اضغط **إيقاف** واذكر السبب لإيقافها، أو **إعادة التشغيل**.","#tog"],
    ["Press **Split across cost centers** or **Change the split**, set the shares to total 100%, then **Save the split**; or **Remove the split**.","اضغط **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**، واجعل الحصص 100%، ثم **حفظ التوزيع**؛ أو **إزالة التوزيع**.","#aledit"],
    ["Press **Add a due payment by hand** for an extra period.","اضغط **إضافة دفعة مستحقة يدويًا** لفترة إضافية.","#addo"],
    ["Under **Documents**, press **Attach a file** for a contract.","في **الوثائق**، اضغط **إرفاق ملف** لإضافة العقد.","#fadd"],
    ["Tap a due period to open it, or press **All recurring payments** to go back.","اضغط فترة استحقاق لفتحها، أو **كل المدفوعات المتكررة** للعودة."]
  ],
  tips: [
    ["Approving checks everything again. If the payment changed since the request was sent, approving is refused — reject it, and the accountant sends a new one.","الموافقة تتحقق من كل شيء من جديد. وإذا تغيّرت الدفعة بعد إرسال الطلب، تُرفض الموافقة — ارفض الطلب ويرسل المحاسب طلبًا جديدًا."],
    ["Switching off keeps the history and removes only future periods not yet touched.","الإيقاف يحفظ السجل ويحذف الفترات المستقبلية التي لم تُستخدم فقط."],
    ["Files: PDF, JPEG or PNG up to 5 MB. A removed file stays on record.","الملفات: PDF أو JPEG أو PNG حتى 5 ميجابايت. والملف المُزال يبقى في السجل."]
  ],
});
H("recurring/:id", "ADMIN", {
  title: ["Recurring payment","دفعة متكررة"],
  what: ["See one recurring payment, its due periods, its cost centers and its documents.","اطّلع على دفعة متكررة وفترات استحقاقها ومراكز التكلفة ووثائقها."],
  steps: [
    ["Read the details and the cost center split.","اقرأ البيانات والتوزيع على مراكز التكلفة."],
    ["Tap a due period to open it.","اضغط فترة استحقاق لفتحها."],
    ["Open the documents to see the contract.","افتح الوثائق لرؤية العقد."],
    ["Press **All recurring payments** to go back.","اضغط **كل المدفوعات المتكررة** للعودة."]
  ],
  tips: [
    ["Only the accountant and the CFO can change recurring payments.","المحاسب والمدير المالي فقط يعدّلان المدفوعات المتكررة."]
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
H("due-payments/:id", "CFO", {
  title: ["Due payment","الدفعة المستحقة"],
  what: ["One period of a recurring payment: record, correct or reverse its money, and decide on requests.","فترة واحدة من دفعة متكررة: سجّل أموالها أو صحّحها أو اعكسها، وقرّر في الطلبات."],
  steps: [
    ["Press **Record the invoice** (needed first for a variable bill), then **Record a payment**.","اضغط **تسجيل الفاتورة** (مطلوبة أولًا للفاتورة المتغيرة)، ثم **تسجيل دفعة**.","#pay"],
    ["On a payment the accountant typed in, marked **Waiting for the CFO**, press **Confirm**: it enters the books with the date it was paid. A payment you record, or one matched to a line of the uploaded bank statement, is in the books at once.","على الدفعة التي سجلها المحاسب وعليها **بانتظار المدير المالي**، اضغط **تأكيد**: تدخل الدفاتر بتاريخ دفعها. أما الدفعة التي تسجلها أنت، أو المطابقة بسطر من كشف البنك المرفوع، فتدخل الدفاتر فورًا."],
    ["To correct it: before the invoice, **Change the expected amount or due date**; after the invoice, **Change the due date** for the date, and **Adjust the amount** for what is owed.","للتصحيح: قبل الفاتورة، **تغيير المبلغ المتوقع أو تاريخ الاستحقاق**؛ وبعد الفاتورة، **تغيير تاريخ الاستحقاق** للتاريخ، و**تعديل المبلغ** لما هو مستحق.","#chg"],
    ["Press **Cancel this due payment** when nothing is paid, or **Restore** to bring it back.","اضغط **إلغاء هذه الدفعة المستحقة** إذا لم يُدفع شيء، أو **استعادة** لإرجاعها.","#cx"],
    ["Press **Reverse** on a wrong payment; the amount becomes owed again.","اضغط **عكس** على الدفعة الخاطئة؛ ويعود المبلغ مستحقًا."],
    ["On an accountant request, press **Approve**, or **Reject** with a reason.","على طلب المحاسب، اضغط **موافقة**، أو **رفض** مع السبب."],
    ["Set the cost center split with **Allocate to cost centers** or **Change the split**.","حدّد التوزيع على مراكز التكلفة من **التوزيع على مراكز التكلفة** أو **تغيير التوزيع**.","#aledit"],
    ["Under **Documents**, press **Attach a file**.","في **الوثائق**، اضغط **إرفاق ملف**.","#fadd"]
  ],
  tips: [
    ["Payments are never deleted: a reversed payment stays on record.","لا تُحذف المدفوعات أبدًا: الدفعة المعكوسة تبقى في السجل."],
    ["Only you can **Save anyway** a possible duplicate, with an explanation.","أنت وحدك يمكنك **حفظ على أي حال** للتكرار المحتمل، مع ذكر التوضيح."]
  ],
});
H("due-payments/:id", "ADMIN", {
  title: ["Due payment","الدفعة المستحقة"],
  what: ["See one period of a recurring payment, its invoice, its payments and its documents.","اطّلع على فترة من دفعة متكررة وفاتورتها ومدفوعاتها ووثائقها."],
  steps: [
    ["Read the amount, the due date and what is still to pay.","اقرأ المبلغ وتاريخ الاستحقاق والمتبقي للدفع."],
    ["Check the invoice and the payments recorded.","راجع الفاتورة والمدفوعات المسجلة."],
    ["See the cost center split and the documents.","اطّلع على التوزيع على مراكز التكلفة والوثائق."]
  ],
  tips: [
    ["Only the accountant and the CFO can record or change payments.","المحاسب والمدير المالي فقط يسجلان المدفوعات أو يعدّلانها."]
  ],
});
H("change-requests", "CFO", {
  title: ["Change Requests","طلبات التغيير"],
  what: ["Requests from the accountant: to add a new recurring payment, to change one (its details, switching it off or on, its cost-center split), or to adjust, cancel or reverse a due payment.","طلبات المحاسب: لإضافة دفعة متكررة جديدة، أو لتغيير دفعة (بياناتها أو إيقافها أو تشغيلها أو توزيعها على مراكز التكلفة)، أو لتعديل دفعة مستحقة أو إلغائها أو عكسها."],
  steps: [
    ["Choose **Show** to see requests **Waiting for CFO**, **Approved**, **Rejected**, **Withdrawn** or **All**.","اختر **عرض** لرؤية الطلبات **بانتظار المدير المالي** أو **موافق عليه** أو **مرفوض** أو **مسحوب** أو **الكل**.","#qf"],
    ["Read the request: a change to the details shows each field as it is now → as asked; a new payment shows its type, how often, the amount and the first due date.","اقرأ الطلب: تغيير البيانات يعرض كل حقل كما هو الآن ← كما طُلب؛ والدفعة الجديدة تعرض نوعها وتكرارها ومبلغها وأول تاريخ استحقاق."],
    ["Open the payment from the request if you need to see more.","افتح الدفعة من الطلب إذا احتجت إلى رؤية المزيد."],
    ["Press **Approve**; the change is made straight away.","اضغط **موافقة**؛ ويتم التغيير فورًا."],
    ["Or press **Reject** and write the reason.","أو اضغط **رفض** واكتب السبب."]
  ],
  tips: [
    ["You are told about each new request in your notifications (and on WhatsApp if you switched it on).","تُبلَّغ بكل طلب جديد في إشعاراتك (وعلى واتساب إذا فعّلته)."],
    ["Approving checks everything again. A request that no longer fits — the payment changed, or a cost center was switched off — can only be rejected.","الموافقة تتحقق من كل شيء من جديد. والطلب الذي لم يعد مناسبًا — تغيّرت الدفعة أو أُوقف مركز تكلفة — لا يمكن إلا رفضه."]
  ],
});
H("change-requests", "ADMIN", {
  title: ["Change Requests","طلبات التغيير"],
  what: ["See the requests the accountant sent to the CFO. Only the CFO decides on them.","اطّلع على طلبات المحاسب للمدير المالي. والمدير المالي وحده يقرر فيها."],
  steps: [
    ["Choose **Show** to see requests **Waiting for CFO**, **Approved**, **Rejected**, **Withdrawn** or **All**.","اختر **عرض** لرؤية الطلبات **بانتظار المدير المالي** أو **موافق عليه** أو **مرفوض** أو **مسحوب** أو **الكل**.","#qf"],
    ["Read each request and its reason.","اقرأ كل طلب وسببه."],
    ["Open the payment from a request to see it.","افتح الدفعة من الطلب لرؤيتها."]
  ],
  tips: [],
});
H("cost-centers", "ADMIN", {
  title: ["Cost Centers","مراكز التكلفة"],
  what: ["The list of cost centers that payments are charged to.","قائمة مراكز التكلفة التي تُحمّل عليها المدفوعات."],
  steps: [
    ["Press **Import from Excel** to add or update cost centers from a file.","اضغط **استيراد من Excel** لإضافة مراكز التكلفة أو تحديثها من ملف."],
    ["Filter by **Search** or **Status**.","صفِّ حسب **بحث** أو **الحالة**.","#cf"],
    ["Press **Edit** to change the name, department, branch, status or description.","اضغط **تعديل** لتغيير الاسم أو القسم أو الفرع أو الحالة أو الوصف."],
    ["Press **Import history** to see past imports.","اضغط **سجل الاستيراد** لرؤية عمليات الاستيراد السابقة."],
    ["Press **Excel** or **Print / PDF** to keep a copy.","اضغط **إكسل** أو **طباعة / PDF** للاحتفاظ بنسخة."]
  ],
  tips: [
    ["The code of a cost center cannot be changed.","لا يمكن تغيير رمز مركز التكلفة."]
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
H("cost-centers/import", "ADMIN", {
  title: ["Import Cost Centers","استيراد مراكز التكلفة"],
  what: ["Add or update cost centers from an Excel or CSV file.","أضف مراكز التكلفة أو حدّثها من ملف Excel أو CSV."],
  steps: [
    ["Press **Download the template** if you need a blank file.","اضغط **تنزيل النموذج** إذا احتجت ملفًا فارغًا.","#tpl"],
    ["Choose the file, then the sheet and the row with the headings.","اختر الملف، ثم الورقة والسطر الذي فيه العناوين.","#ccfile"],
    ["Match the columns; the code and the name are required.","طابق الأعمدة؛ الرمز والاسم مطلوبان."],
    ["Press **Check the file** and read the tiles: new, updated, no change, skipped and with a problem.","اضغط **فحص الملف** واقرأ البطاقات: جديد، وسيُحدّث، وبلا تغيير، ومتجاوز، وفيه مشكلة.","#cccheck"],
    ["Fix rows in place or tick **Skip**, then press **Check again**.","صحّح الأسطر مكانها أو اختر **تجاوز**، ثم اضغط **فحص مرة أخرى**.","#ccagain"],
    ["Press **Import** and confirm.","اضغط **استيراد** وأكّد.","#ccgo"]
  ],
  tips: [
    ["Nothing is deleted. Existing codes are updated, codes not in the file are left alone, and rows with a problem are never imported.","لا يُحذف شيء. تُحدّث الرموز الموجودة، وتبقى الرموز غير الموجودة في الملف كما هي، ولا تُستورد الأسطر التي فيها مشكلة."]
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
H("expense-categories", "ADMIN", {
  title: ["Expense Categories","فئات المصروفات"],
  what: ["The categories and subcategories used to group recurring payments.","الفئات والفئات الفرعية المستخدمة لتجميع المدفوعات المتكررة."],
  steps: [
    ["Press **Add category** to add a new category.","اضغط **إضافة فئة** لإضافة فئة جديدة.","#cadd"],
    ["Press **Add subcategory** under a category.","اضغط **إضافة فئة فرعية** تحت الفئة."],
    ["Press **Edit** to change the English name, Arabic name or status.","اضغط **تعديل** لتغيير الاسم الإنجليزي أو العربي أو الحالة."]
  ],
  tips: [
    ["A category in use is switched off, not deleted.","الفئة المستخدمة تُوقف ولا تُحذف."]
  ],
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
H("bank", "ADMIN", {
  title: ["Bank Statement","كشف الحساب البنكي"],
  what: ["See the bank statement lines and how they are matched. The accountant and the CFO do the matching.","اطّلع على حركات كشف البنك ومطابقتها. يقوم المحاسب والمدير المالي بالمطابقة."],
  steps: [
    ["Use the tiles and the filter (**Show**, **From**, **To**, **Search**) to find lines.","استخدم البطاقات والتصفية (**عرض** و**من** و**إلى** و**بحث**) للعثور على الحركات.","#bf"],
    ["Tap a line to see what it is matched to.","اضغط حركة لمعرفة ما طُوبقت معه."],
    ["Use **Reconciliation**, **Import history** and **Bank accounts** for more detail.","استخدم **المطابقة** و**سجل الاستيراد** و**الحسابات البنكية** لمزيد من التفاصيل."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [],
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
H("bank/reconciliation", "CFO", {
  title: ["Bank Reconciliation","مطابقة البنك"],
  what: ["Check that a month of the bank statement agrees with our records, then close it.","تأكد أن شهر كشف البنك يطابق سجلاتنا، ثم أغلقه."],
  steps: [
    ["Choose the bank account and the **Month**.","اختر الحساب البنكي و**الشهر**.","#rf"],
    ["Read the tiles and the lists: **On the statement, still to match** and **Recorded as paid, not on a statement**.","اقرأ البطاقات والقوائم: **في الكشف وبانتظار المطابقة** و**مسجل كمدفوع وغير موجود في كشف**."],
    ["When every line is matched or set aside, press **Close the month**.","عندما تُطابق كل الحركات أو تُستبعد، اضغط **إقفال الشهر**.","#close"],
    ["To change a closed month, press **Reopen the month** and write the reason.","لتغيير شهر مُغلق، اضغط **إعادة فتح الشهر** واكتب السبب.","#reopen"],
    ["See the months closed before, and press **Excel** or **Print / PDF**.","اطّلع على الأشهر المُغلقة سابقًا، واضغط **إكسل** أو **طباعة / PDF**."]
  ],
  tips: [
    ["A month can be closed only after it has ended. In a closed month, nothing on its lines can change.","لا يُغلق الشهر إلا بعد انتهائه. وفي الشهر المُغلق لا يمكن تغيير أي شيء في حركاته."]
  ],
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
H("bank/accounts", "CFO", {
  title: ["Bank Accounts","الحسابات البنكية"],
  what: ["The company bank accounts that statements are imported into.","حسابات الشركة البنكية التي تُستورد إليها الكشوف."],
  steps: [
    ["Press **Add a bank account**.","اضغط **إضافة حساب بنكي**.","#baadd"],
    ["Type the name, the bank and the **Last 4 digits of the account**.","اكتب الاسم والبنك و**آخر 4 أرقام من الحساب**."],
    ["Press **Edit** to change an account or its status.","اضغط **تعديل** لتغيير حساب أو حالته."]
  ],
  tips: [
    ["Only the name and the last 4 digits are kept. An account with lines is switched off, not deleted.","يُحفظ الاسم وآخر 4 أرقام فقط. والحساب الذي فيه حركات يُوقف ولا يُحذف."]
  ],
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
H("bank/lines/:id", "CFO", {
  title: ["Bank line","حركة بنكية"],
  what: ["Match one bank statement line to the payments it covers, set it aside, or void it.","طابق حركة بنكية مع المدفوعات التي تغطيها، أو استبعدها، أو أبطلها."],
  steps: [
    ["Look at the suggested matches and press **Match** on the right one.","راجع المطابقات المقترحة واضغط **مطابقة** على الصحيحة.","#sug"],
    ["For a payment request (approved), press **Match**: it is marked paid with the bank line date and reference, and its invoices show as paid.","لطلب دفع (معتمد)، اضغط **مطابقة**: يُسجّل مدفوعًا بتاريخ الحركة البنكية ومرجعها، وتظهر فواتيره مدفوعة."],
    ["For money in from a customer, press **Match** on the invoice: the money received is recorded and pays that invoice first, then the oldest.","للمبلغ الوارد من عميل، اضغط **مطابقة** على الفاتورة: يُسجّل المبلغ المستلم ويسدد تلك الفاتورة أولًا ثم الأقدم."],
    ["For a due payment, enter the amount; the payment is recorded on the bank line date.","للدفعة المستحقة، أدخل المبلغ؛ وتُسجّل الدفعة بتاريخ الحركة البنكية."],
    ["If it is not suggested, search for it, then press **Back to suggestions**.","إذا لم تظهر في المقترحات، ابحث عنها، ثم اضغط **العودة إلى الاقتراحات**.","#sf"],
    ["Press **Set it aside** or **Set the rest aside** with what it was for; **Bring back for matching** undoes it.","اضغط **استبعاده** أو **استبعاد الباقي** مع ذكر الغرض؛ و**إعادة للمطابقة** تتراجع عنها.","#aside"],
    ["Press **Undo the match** with a reason; only the link is removed and the payment stays.","اضغط **إلغاء المطابقة** مع السبب؛ يُزال الربط فقط وتبقى الدفعة."],
    ["Press **Void this line** if it should not be here; only possible with no matches.","اضغط **إبطال هذه الحركة** إذا لم يكن مكانها هنا؛ ويمكن ذلك فقط دون مطابقات.","#void"]
  ],
  tips: [
    ["A payment request is matched only to a line of exactly its total, with nothing else matched on the line. A request waiting for the administrator cannot be matched.","يُطابق طلب الدفع فقط مع حركة تساوي إجماليه تمامًا ولا شيء آخر مطابق عليها. ولا يُطابق طلب بانتظار اعتماد مدير النظام."],
    ["Undoing a payment request match keeps the request paid. Undoing a customer match cancels the receipt made from the line.","إلغاء مطابقة طلب الدفع يُبقي الطلب مدفوعًا. وإلغاء مطابقة العميل يُلغي سند القبض المسجّل من الحركة."],
    ["Matches cannot exceed the line amount. In a closed month, the line cannot change.","لا يمكن أن تتجاوز المطابقات مبلغ الحركة. وفي الشهر المُغلق لا يمكن تغيير الحركة."]
  ],
});
H("bank/lines/:id", "ADMIN", {
  title: ["Bank line","حركة بنكية"],
  what: ["See one bank statement line and what it is matched to.","اطّلع على حركة بنكية وما طُوبقت معه."],
  steps: [
    ["Read the date, the amount, the reference and the description.","اقرأ التاريخ والمبلغ والمرجع والوصف."],
    ["See the payments it is matched to, or why it was set aside.","اطّلع على المدفوعات المطابقة لها، أو سبب استبعادها."],
    ["Ask the accountant or the CFO if something needs to change.","اطلب من المحاسب أو المدير المالي إذا احتاج شيء للتغيير."]
  ],
  tips: [],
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
H("suppliers-import", "CFO", {
  title: ["Upload Suppliers","رفع الموردين"],
  what: ["Only the accountant uploads suppliers. You can see the result in **Company & Suppliers**.","المحاسب وحده يرفع الموردين. يمكنك رؤية النتيجة في **الشركة والموردون**."],
  steps: [
    ["Open **Company & Suppliers** to see every supplier and their bank details.","افتح **الشركة والموردون** لرؤية كل الموردين وبياناتهم البنكية."]
  ],
  tips: [],
});
H("opening-balances", "CFO", {
  title: ["Supplier Opening Balances","أرصدة الموردين الافتتاحية"],
  what: ["The invoices you still owed when the books started, and how much of them is paid. Accounts keep this list.","الفواتير التي كانت مستحقة عليكم عند بدء الدفاتر، وما دُفع منها. تحتفظ الحسابات بهذه القائمة."],
  steps: [
    ["Read the tiles: owed at the start, paid since, and still to pay.","اقرأ البطاقات: المستحق عند البداية، والمدفوع منذ ذلك، والمتبقي."],
    ["Open **Total per supplier** for the balance of each supplier.","افتح **الإجمالي لكل مورد** لرؤية رصيد كل مورد."],
    ["Press **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة."]
  ],
  tips: [
    ["These invoices are paid only through a payment request that you approve.","لا تُدفع هذه الفواتير إلا من طلب دفع توافق عليه."]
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
H("delivery-drivers", "CFO", {
  title: ["Delivery Drivers (LazyWait)","سائقو التوصيل (LazyWait)"],
  what: ["Orders of the restaurants’ own delivery drivers, by branch and by the name typed on the till, and what the drivers earn for them.","طلبات سائقي التوصيل التابعين للمطاعم، حسب الفرع وحسب الاسم المكتوب على جهاز البيع، وما يكسبونه عنها."],
  steps: [
    ["**Daily overview** and **Hourly tracking** show one day; **Driver performance** and **Branches and months** show the days you choose.","**الملخص اليومي** و**المتابعة بالساعة** تعرضان يومًا واحدًا؛ و**أداء السائقين** و**الفروع والأشهر** تعرضان الأيام التي تختارها."],
    ["**Driver pay**: choose the month and press **Show**.","**أجر السائقين**: اختر الشهر واضغط **عرض**."],
    ["Under **Names not set up**, say who each name is: **New driver** with the rate for each delivery, **Already on the list** for a second name of the same person, or **Not paid here**.","تحت **أسماء غير معرّفة** حدّد صاحب كل اسم: **سائق جديد** مع أجر التوصيلة، أو **موجود في القائمة** لاسم ثانٍ للشخص نفسه، أو **لا يُدفع له هنا**."],
    ["Choose the employee if the driver has a salary with us: their driver pay is then added to the salary.","اختر الموظف إذا كان للسائق راتب لدينا: يُضاف أجر توصيله عندئذ إلى راتبه."],
    ["**Change** changes the rate; **Add or take off** adds or takes an amount for this month, with a reason.","**تغيير** يعدّل الأجر؛ و**إضافة أو خصم** يضيف مبلغًا لهذا الشهر أو يخصمه مع السبب."],
    ["When the month is over, press **Approve**. Employees’ pay goes into the next payroll HR prepares; everyone else’s becomes one due payment.","بعد انتهاء الشهر اضغط **موافقة**. يدخل أجر الموظفين في مسير الرواتب القادم الذي تعدّه الموارد البشرية، ويصبح أجر الباقين دفعة مستحقة واحدة."]
  ],
  tips: [
    ["Approving does not pay anybody: the payroll and the due payment are still approved and paid the usual way.","الموافقة لا تدفع لأحد: يُعتمد مسير الرواتب والدفعة المستحقة ويُدفعان بالطريقة المعتادة."],
    ["**Open again** works until money is paid or the payroll has left HR.","يعمل **إعادة فتح** ما لم يُدفع شيء ولم يخرج مسير الرواتب من الموارد البشرية."]
  ],
});
H("delivery-drivers", "ADMIN", {
  title: ["Delivery Drivers (LazyWait)","سائقو التوصيل (LazyWait)"],
  what: ["Orders of the restaurants’ own delivery drivers, by branch and by the name typed on the till, and what the drivers earn for them.","طلبات سائقي التوصيل التابعين للمطاعم، حسب الفرع وحسب الاسم المكتوب على جهاز البيع، وما يكسبونه عنها."],
  steps: [
    ["**Daily overview** and **Hourly tracking** show one day; **Driver performance** and **Branches and months** show the days you choose.","**الملخص اليومي** و**المتابعة بالساعة** تعرضان يومًا واحدًا؛ و**أداء السائقين** و**الفروع والأشهر** تعرضان الأيام التي تختارها."],
    ["**Driver pay** shows what each driver earns in a month and whether the CFO has approved it.","**أجر السائقين** يعرض ما يكسبه كل سائق في الشهر، وهل وافق عليه المدير المالي."],
    ["**Data quality** and **Collection** show gaps in the figures; **Bring in a file** adds old days.","**جودة البيانات** و**التجميع** يعرضان النواقص في الأرقام؛ و**استيراد ملف** يضيف أيامًا قديمة."]
  ],
  tips: [
    ["Only the CFO sets rates and approves driver pay.","المدير المالي وحده يحدد الأجور ويعتمد أجر السائقين."]
  ],
});
H("maintenance/:id", "CFO", {
  title: ["Maintenance job","أمر عمل الصيانة"],
  what: ["See the details, cost and bill status of a maintenance job. This screen is view-only for you.","اطّلع على تفاصيل أمر عمل الصيانة وتكلفته وحالة فاتورته. هذه الشاشة للعرض فقط بالنسبة لك."],
  steps: [
    ["Read the status, **Where**, **Technician**, **Contractor** and **Work done:**.","اقرأ الحالة و**المكان** و**الفني** و**المقاول** و**العمل المنجز:**."],
    ["When a cost has been entered, the **Cost** box shows the amount excl. VAT, the contractor invoice number and the bill status.","عند إدخال التكلفة، يعرض مربع **التكلفة** المبلغ بدون الضريبة ورقم فاتورة المقاول وحالة الفاتورة.","#cf"],
    ["**Checked by accounts** shows who checked the bill and when; **Payment request** links to the request that pays it.","يبيّن **دققتها الحسابات** من دقق الفاتورة ومتى، ويفتح **طلب دفع** الطلب الذي يدفعها."],
    ["Read **Notes** and **History** to follow every step of the job.","اقرأ **ملاحظات** و**السجل** لتتابع كل خطوة في العمل.",".hist"],
    ["Tap **Back** to return to the screen you came from.","اضغط **رجوع** للعودة إلى الشاشة التي جئت منها."]
  ],
  tips: [
    ["Costs are entered by the maintenance supervisor or the accountant, and bills are checked by the accountant.","يُدخل التكلفة مشرف الصيانة أو المحاسب، ويدقق المحاسب الفواتير."]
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
H("maint-bills", "CFO", {
  title: ["Maintenance Bills","فواتير الصيانة"],
  what: ["See contractor bills from maintenance jobs and where each one stands. The accountant checks them and puts them in payment requests.","اطّلع على فواتير المقاولين من أوامر عمل الصيانة وحالة كل منها. يدققها المحاسب ويضيفها إلى طلبات الدفع."],
  steps: [
    ["Use the tabs **Needs checking**, **Checked**, **In payment request**, **Paid** and **All**.","استخدم التبويبات **تحتاج تدقيقًا** و**مُدققة** و**في طلب دفع** و**مدفوعة** و**الكل**.",".seg"],
    ["Each row shows the job, contractor, work, place, **Invoice no.**, status and amount excl. VAT.","يعرض كل سطر العمل والمقاول ونوع العمل والمكان و**رقم الفاتورة** والحالة والمبلغ بدون الضريبة."],
    ["Tap the payment request number under a status to open that request.","اضغط رقم طلب الدفع تحت الحالة لفتح ذلك الطلب."],
    ["Tap a row to see the job; it is view-only for you.","اضغط على السطر لعرض العمل، وهو للعرض فقط بالنسبة لك."],
    ["Tap **Excel** to download the list.","اضغط **إكسل** لتنزيل القائمة.","[data-xlsx]"]
  ],
  tips: [],
});
H("_intro", "ADMIN", {
  title: ["Administrator — how your day works","مدير النظام — كيف يسير يومك"],
  what: ["You approve what is above your limits, follow the business, and keep users, branches, items, staff and settings up to date.","توافق على ما يتجاوز حدودك، وتتابع سير العمل، وتحدّث المستخدمين والفروع والأصناف والموظفين والإعدادات."],
  steps: [
    ["Start on **Overview** (in **My Day**) to see what is waiting for your approval.","ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما ينتظر موافقتك."],
    ["In **Purchase Orders**, open each order waiting for approval and press **Approve** or **Reject**.","في **أوامر الشراء** افتح كل أمر ينتظر الموافقة واضغط **موافقة** أو **رفض**."],
    ["In **Payment Approvals**, for payments the CFO approved above your limit, press **Approve payment** or **Return to accounts**.","في **اعتماد المدفوعات**، للدفعات التي اعتمدها المدير المالي وتتجاوز حدّك، اضغط **اعتماد الدفع** أو **إعادة للحسابات**."],
    ["Read **Messages** and check the **Calendar**.","اقرأ **الرسائل** وراجع **التقويم**."],
    ["Follow the business on **Dashboard**, **Branch Scorecard**, **Losses** and **Branch Stock**.","تابع سير العمل في **لوحة المتابعة** و**تقييم الفروع** و**الفاقد** و**مخزون الفروع**."],
    ["Keep **Staff** up to date: new people, people who leave, scheduling facts and schedules.","حدّث **الموظفون** أولًا بأول: الأشخاص الجدد، ومن يغادر، وبيانات الجدولة، والجداول."],
    ["When something changes, use **Users**, **Branches**, **Items** and **Settings**.","عند أي تغيير استخدم **المستخدمون** و**الفروع** و**الأصناف** و**الإعدادات**."]
  ],
  tips: [
    ["HR opens the Staff screens too, to keep the scheduling facts and make the schedules; adding, changing and importing people stays with you.","تفتح الموارد البشرية شاشات الموظفين أيضًا لحفظ معطيات الجدولة وإعداد الجداول؛ أما إضافة الموظفين وتعديلهم واستيرادهم فيبقى لك."],
    ["Nothing with history is deleted: users and items are switched off, branches closed, staff marked as left and schedules put away.","لا يُحذف شيء له سجل: يُوقف المستخدم والصنف، ويُغلق الفرع، ويُسجَّل الموظف كمغادر، ويُؤرشف الجدول."]
  ],
});
H("home", "ADMIN", {
  title: ["Administration","الإدارة"],
  what: ["Your starting page: what is waiting for your approval, and a quick count of users, branches and items.","صفحتك الأولى: ما ينتظر موافقتك، مع عدد سريع للمستخدمين والفروع والأصناف."],
  steps: [
    ["Press **Purchase orders waiting for your approval** to open the purchase orders and approve or reject them.","اضغط **أوامر شراء بانتظار موافقتك** لفتح أوامر الشراء والموافقة عليها أو رفضها.",".tiles"],
    ["Press **Payments waiting for your approval** to see the payments the CFO approved that also need your approval.","اضغط **مدفوعات بانتظار اعتمادك** لرؤية الدفعات التي اعتمدها المدير المالي وتحتاج اعتمادك أيضًا."],
    ["Press **Active users** or **Have not chosen a password yet** to open Users, **Branches** for the branch list, and **Active items** for the items.","اضغط **المستخدمون النشطون** أو **لم يختاروا كلمة مرور بعد** لفتح المستخدمين، و**الفروع** لقائمة الفروع، و**الأصناف النشطة** للأصناف."],
    ["Check the **Order cut-off** line and press **Change** to open Settings.","راجع سطر **موعد إغلاق الطلبات** واضغط **تغيير** لفتح الإعدادات."],
    ["Press **Open the dashboard** to go to the Dashboard.","اضغط **افتح لوحة المتابعة** للانتقال إلى لوحة المتابعة."]
  ],
  tips: [
    ["A highlighted tile means something is waiting for you.","البطاقة المميَّزة تعني أن هناك ما ينتظرك."],
    ["The page refreshes by itself when something new arrives.","تتحدّث الصفحة تلقائيًا عند وصول جديد."]
  ],
});
H("users", "ADMIN", {
  title: ["Users","المستخدمون"],
  what: ["Everyone who can sign in: add logins, switch them off, reset passwords.","كل من يستطيع الدخول: أضف الحسابات أو أوقفها أو أعد تعيين كلمات المرور."],
  steps: [
    ["Type a name or username in the search box.","اكتب اسمًا أو اسم مستخدم في مربع البحث.","#usearch"],
    ["Press **Add user**, fill in **Name**, **Username** and **Role** (and the branch or warehouse when needed), then press **Create user**.","اضغط **إضافة مستخدم**، واملأ **الاسم** و**اسم المستخدم** و**الدور** (والفرع أو المستودع عند الحاجة)، ثم اضغط **إنشاء المستخدم**.","#uadd"],
    ["Give the person the username and temporary password shown; they choose their own at first sign-in.","سلّم الشخص اسم المستخدم وكلمة المرور المؤقتة؛ وسيختار كلمة مروره عند أول دخول."],
    ["Press **Edit** to change the name, or set **Can sign in** to No to switch the login off.","اضغط **تعديل** لتغيير الاسم، أو اجعل **يستطيع الدخول** «لا» لإيقاف الحساب."],
    ["For an active user, press **Reset password** to give a new temporary password; the person is signed out everywhere.","للمستخدم النشط اضغط **إعادة تعيين كلمة المرور** لإعطائه كلمة مرور مؤقتة جديدة؛ ويُسجَّل خروجه من كل الأجهزة."],
    ["Press **View as** to see the ERP with that user’s applications and screens. A bar at the top shows whom you view; press **Stop viewing** in it to return to your own screens.","اضغط **العرض كما يراه** لترى النظام بتطبيقات وشاشات ذلك المستخدم. يظهر شريط في الأعلى باسم من تعرض النظام كما يراه؛ اضغط فيه **إيقاف العرض** للعودة إلى شاشاتك."]
  ],
  tips: [
    ["While you view as another user nothing can be changed. Email, pay and personal files stay closed, and messages, notifications and the calendar stay your own. The change log records when you start and stop.","أثناء العرض كمستخدم آخر لا يمكن تغيير أي شيء. يبقى البريد والرواتب والملفات الشخصية مغلقة، وتبقى الرسائل والإشعارات والتقويم خاصة بك. ويُحفظ وقت البدء والتوقف في سجل التغييرات."],
    ["Users are never deleted, only switched off. You cannot switch off your own login, and one administrator must stay active.","لا يُحذف المستخدمون أبدًا، بل يُوقَفون. لا يمكنك إيقاف حسابك، ويجب أن يبقى مدير نظام واحد نشطًا على الأقل."],
    ["Administrators, the CFO, HR and accountants sign in with a password and a 6-digit code from an authenticator app. If one of them loses their phone, press **Reset authenticator** on their row: they scan a new QR code at their next sign-in. You cannot reset your own.","يدخل المسؤولون والمدير المالي والموارد البشرية والمحاسبون بكلمة مرور ورمز من 6 أرقام من تطبيق المصادقة. إذا فقد أحدهم هاتفه، اضغط **إعادة تعيين تطبيق المصادقة** في صفه: يمسح رمز QR جديدًا عند الدخول التالي. لا يمكنك إعادة تعيين حسابك."],
    ["The temporary password shows only once; a reset also unlocks a locked username.","تظهر كلمة المرور المؤقتة مرة واحدة فقط، وإعادة التعيين تفك أيضًا قفل اسم المستخدم."],
    ["The role and branch cannot be changed later. Drivers are added by the warehouse manager, technicians by the maintenance supervisor.","لا يمكن تغيير الدور أو الفرع لاحقًا. يضيف مدير المستودع السائقين، ويضيف مشرف الصيانة الفنيين."]
  ],
});
H("applications", "ADMIN", {
  title: ["Applications","التطبيقات"],
  what: ["Which applications the others see. Hide one that is still being built, and show it when it is ready.","التطبيقات التي يراها الآخرون. أخفِ تطبيقًا ما زال قيد البناء، وأظهره عندما يجهز."],
  steps: [
    ["Find the application. **Who uses it** lists the roles that have it in their menu.","ابحث عن التطبيق. يعرض **من يستخدمه** الأدوار التي يظهر في قائمتها."],
    ["Switch **Show it** off to hide it from everyone but administrators. It is saved at once.","أوقف **إظهاره** لإخفائه عن الجميع عدا مديري النظام. يُحفظ فورًا."],
    ["Switch it on again when it is ready.","شغّله من جديد عندما يجهز."]
  ],
  tips: [
    ["You still see a hidden application, marked **Hidden** on the first screen.","تبقى أنت ترى التطبيق المخفي، وعليه علامة **مخفي** في الشاشة الأولى."],
    ["Hiding changes what people see, not what their role is allowed to do. Nothing is deleted.","الإخفاء يغيّر ما يراه الناس لا ما تسمح به أدوارهم. ولا يُحذف شيء."],
    ["Hiding **Branch POS** also takes the POS till off the branch’s first screen in the phone app.","إخفاء **نقاط البيع في الفروع** يزيل أيضًا جهاز البيع من الشاشة الأولى للفرع في تطبيق الجوال."]
  ],
});
H("branches", "ADMIN", {
  title: ["Branches","الفروع"],
  what: ["The list of branches. Each branch has its own login for ordering and receiving.","قائمة الفروع. لكل فرع حساب دخول خاص به للطلب والاستلام."],
  steps: [
    ["Press **Add branch**, type the **Branch name** and press **Create branch**.","اضغط **إضافة فرع**، واكتب **اسم الفرع**، ثم اضغط **إنشاء الفرع**.","#badd"],
    ["The branch gets a code and a login. Give the username and temporary password shown to the branch.","يحصل الفرع على رمز وحساب دخول. سلّم الفرع اسم المستخدم وكلمة المرور المؤقتة الظاهرين."],
    ["Read each row: **Code**, **Login**, **Default driver**, number of **Orders** and **Status**.","راجع كل صف: **الرمز** و**الدخول** و**السائق الافتراضي** وعدد **الطلبات** و**الحالة**."],
    ["Press **Edit** to rename a branch, or set **Open** to No to close it.","اضغط **تعديل** لتغيير اسم الفرع، أو اجعل **مفتوح** «لا» لإغلاقه."]
  ],
  tips: [
    ["Closing a branch switches off its logins; its orders and history are kept. A branch with orders still in progress cannot be closed.","إغلاق الفرع يوقف حسابات دخوله، وتبقى طلباته وسجله محفوظة. لا يمكن إغلاق فرع لديه طلبات قيد التنفيذ."],
    ["Reopening a branch does not switch its login back on: do that in **Users**.","إعادة فتح الفرع لا تعيد تشغيل حساب دخوله: افعل ذلك من **المستخدمون**."],
    ["The default driver and delivery order are set by the warehouse manager under **Drivers & Picking**.","يحدد مدير المستودع السائق الافتراضي وترتيب التوصيل من **السائقون والتجهيز**."]
  ],
});
H("items", "ADMIN", {
  title: ["Items","الأصناف"],
  what: ["What the warehouse and the factory stock and supply. Add items, change them, or switch them off.","ما يخزّنه ويورّده المستودع والمصنع. أضف الأصناف أو عدّلها أو أوقفها."],
  steps: [
    ["Choose **Warehouse** or **Factory** at the top of the list.","اختر **المستودع** أو **المصنع** أعلى القائمة.",".card-h .seg"],
    ["Type a code or name in the search box.","اكتب رمزًا أو اسمًا في مربع البحث.","#isearch"],
    ["Press **Add item**, fill in **Code**, **English name**, **Arabic name**, **Category** (or **…or a new category**), **Unit**, the barcode and **Branches can order it**, then press **Add item**.","اضغط **إضافة صنف**، واملأ **الرمز** و**الاسم بالإنجليزية** و**الاسم بالعربية** و**الفئة** (أو **…أو فئة جديدة**) و**الوحدة** والباركود و**يمكن للفروع طلبه**، ثم اضغط **إضافة صنف**.","#iadd"],
    ["The new item goes to the list you have open (warehouse or factory).","يُضاف الصنف الجديد إلى القائمة المفتوحة أمامك (المستودع أو المصنع)."],
    ["To give an item a picture, press **Choose picture** while adding or editing it, then save. Branches and pickers see it beside the name and tap it to see it large.","لإضافة صورة للصنف، اضغط **اختر صورة** أثناء إضافته أو تعديله ثم احفظ. تظهر للفروع وللتجهيز بجانب الاسم، وبالضغط عليها تظهر كبيرة."],
    ["Press **Edit** to change an item; set **In use** to No to switch it off.","اضغط **تعديل** لتغيير صنف؛ واجعل **مستخدم** «لا» لإيقافه."]
  ],
  tips: [
    ["Codes cannot be changed and items are never deleted: switch an item off so its history stays.","لا يمكن تغيير الرمز ولا تُحذف الأصناف أبدًا: أوقف الصنف ليبقى سجله."],
    ["Two items cannot have the same barcode.","لا يمكن أن يحمل صنفان الباركود نفسه."],
    ["Cost prices are set by accounts under **Item Costs**.","تحدد الحسابات أسعار التكلفة من **تكاليف الأصناف**."]
  ],
});
H("settings", "ADMIN", {
  title: ["Settings","الإعدادات"],
  what: ["Rules for every branch: the order cut-off, your approval limits and recurring payments.","قواعد لكل الفروع: موعد إغلاق الطلبات، وحدود موافقتك، والمدفوعات المتكررة."],
  steps: [
    ["In **Order cut-off**, set the time and **On which day** (no time means no cut-off), then **Save settings**.","في **موعد إغلاق الطلبات** حدّد الوقت و**في أي يوم** (بلا وقت يعني بلا إغلاق)، ثم **حفظ الإعدادات**.","#sf"],
    ["In **Purchase orders**, set your approval amount, delivery days and days of stock, then **Save purchasing settings**.","في **أوامر الشراء** حدّد مبلغ موافقتك وأيام التوريد وأيام المخزون، ثم **حفظ إعدادات الشراء**.","#pf2"],
    ["In **Payments to suppliers**, set the amount above which you also approve (empty switches it off), then **Save payment settings**.","في **المدفوعات للموردين** حدّد المبلغ الذي تعتمد فوقه أيضًا (الفارغ يوقف ذلك)، ثم **حفظ إعدادات المدفوعات**.","#pf3"],
    ["In **Recurring payments**, under **When a payment stays unpaid**, set the hours before the e-mail and before the escalation, choose the shared mailbox that sends, and type the system address for the links, then **Save**.","في **المدفوعات المتكررة** تحت **عندما تبقى دفعة دون سداد** حدّد الساعات قبل البريد الإلكتروني وقبل التصعيد، واختر صندوق البريد المشترك الذي يرسل، واكتب عنوان النظام للروابط، ثم **حفظ**.","[name=email_hours]"],
    ["In **Recurring payments**, set the days ahead, the week start and the reminders, then **Save**.","في **المدفوعات المتكررة** حدّد الأيام مسبقًا وبداية الأسبوع والتذكيرات، ثم **حفظ**.","#pf4"],
    ["Use the **Cost Centers** and **Expense Categories** links to open those lists.","استخدم رابطي **مراكز التكلفة** و**فئات المصروفات** لفتح هاتين القائمتين."]
  ],
  tips: [
    ["Each box saves on its own; what you typed in the others is kept.","كل مربع يُحفظ وحده، ويبقى ما كتبته في المربعات الأخرى."],
    ["After the cut-off, branches cannot send or change that day's order; the warehouse can still adjust accepted quantities.","بعد موعد الإغلاق لا تستطيع الفروع إرسال طلب ذلك اليوم أو تعديله، ويبقى بإمكان المستودع تعديل الكميات المقبولة."],
    ["A due payment that stays unpaid, or a payment request the CFO has not answered, is shown in the system at once, e-mailed after 24 hours and sent up to you and the General Manager after 48 hours. People enter their e-mail address under My notifications.","الدفعة المستحقة التي تبقى دون سداد، أو طلب الدفع الذي لم يرد عليه المدير المالي، يظهر في النظام فورًا، ويُرسل بالبريد بعد 24 ساعة، ويُرفع إليك وإلى المدير العام بعد 48 ساعة. يُدخل كل شخص بريده الإلكتروني في «إشعاراتي»."],
    ["The CFO approves every supplier payment first; you approve only those above your amount.","يعتمد المدير المالي كل دفعة للموردين أولًا، وأنت تعتمد فقط ما يتجاوز مبلغك."]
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
H("staff/new", "ADMIN", {
  title: ["Add a person","إضافة موظف"],
  what: ["Type in one new person by hand. Enter only what you know; anything left empty stays empty.","أدخل شخصًا جديدًا يدويًا. أدخل ما تعرفه فقط؛ وما يُترك فارغًا يبقى فارغًا."],
  steps: [
    ["Enter the **Staff number** and **Name**; both are required.","أدخل **رقم الموظف** و**الاسم**؛ وكلاهما مطلوب.","#stf"],
    ["Add **Name in English (optional)**, **Job** and **Department** if you know them; the boxes suggest values already used.","أضف **الاسم بالإنجليزية (اختياري)** و**الوظيفة** و**القسم** إن كنت تعرفها؛ وتقترح المربعات قيمًا مستخدمة من قبل."],
    ["In **Works at**, choose the branch, or choose **Not a branch** and type the **Other workplace (head office, call center…)**.","في **يعمل في** اختر الفرع، أو اختر **ليس فرعًا** واكتب **مكان عمل آخر (الإدارة، مركز الاتصال…)**.","#stbr"],
    ["Add a **Note (optional)** and press **Save**; the person's page opens.","أضف **ملاحظة (اختياري)** واضغط **حفظ**؛ فتُفتح صفحة الشخص."],
    ["Press **Cancel** to go back without saving.","اضغط **إلغاء** للرجوع دون حفظ."]
  ],
  tips: [
    ["A staff number can be used only once and may have letters, numbers and - . / (at most 20 characters).","لا يُستخدم رقم الموظف إلا مرة واحدة، ويمكن أن يحتوي حروفًا وأرقامًا و- . / (20 خانة على الأكثر)."],
    ["To add many people at once, use **Import** instead.","لإضافة أشخاص كثيرين دفعة واحدة، استخدم **استيراد**."]
  ],
});
H("staff/:id/edit", "ADMIN", {
  title: ["Edit person","تعديل بيانات الموظف"],
  what: ["Change one person's number, name, job, department, workplace or note.","غيّر رقم الشخص أو اسمه أو عمله أو قسمه أو مكان عمله أو الملاحظة."],
  steps: [
    ["Change what you need in **Staff number**, **Name**, **Name in English (optional)**, **Job** or **Department**.","غيّر ما تحتاجه في **رقم الموظف** أو **الاسم** أو **الاسم بالإنجليزية (اختياري)** أو **الوظيفة** أو **القسم**.","#stf"],
    ["In **Works at**, choose the branch, or choose **Not a branch** and type the **Other workplace (head office, call center…)**.","في **يعمل في** اختر الفرع، أو اختر **ليس فرعًا** واكتب **مكان عمل آخر (الإدارة، مركز الاتصال…)**.","#stbr"],
    ["Press **Save**; the person's page opens and the change is listed in its **History**.","اضغط **حفظ**؛ فتُفتح صفحة الشخص ويظهر التغيير في **السجل**."],
    ["Press **Cancel** to go back without saving.","اضغط **إلغاء** للرجوع دون حفظ."]
  ],
  tips: [
    ["To record that someone left, use **Mark as left** on their page; people are never deleted.","لتسجيل مغادرة شخص استخدم **تسجيل المغادرة** في صفحته؛ فلا يُحذف أحد أبدًا."],
    ["Emptying a box clears that detail; nothing is filled in for you.","إفراغ أي مربع يمسح تلك المعلومة، ولا يُملأ شيء نيابةً عنك."]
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
H("staff/import", "ADMIN", {
  title: ["Import staff from a file","استيراد الموظفين من ملف"],
  what: ["Bring in your own staff file (.json). It adds new people and updates changed details; it never removes anyone.","أدخل ملف موظفيك (‎.json). يضيف الأشخاص الجدد ويحدّث البيانات المتغيرة، ولا يحذف أحدًا أبدًا."],
  steps: [
    ["Choose the file in **Staff file (.json)**. Nothing is saved yet.","اختر الملف في **ملف الموظفين (‎.json)**. لا يُحفظ شيء بعد.","#stfile"],
    ["Check **New people**, **Will change**, **No change** and **Not imported**, and the lists below.","راجع **أشخاص جدد** و**سيتغيّر** و**بلا تغيير** و**لم يُستورد**، والقوائم تحتها.","#stprev"],
    ["If **Where do these workplaces belong?** appears, choose the branch for each name, or **Not a branch (keep the name)**. The choice is remembered.","إذا ظهر **إلى أين تنتمي أماكن العمل هذه؟** فاختر الفرع لكل اسم، أو **ليس فرعًا (احتفظ بالاسم)**. ويُحفظ الاختيار."],
    ["Press **Import** and confirm; the staff list opens.","اضغط **استيراد** وأكّد؛ فتُفتح قائمة الموظفين.","#stgo"],
    ["For days off, shifts and other scheduling facts, press **Import staffing facts**.","لأيام الإجازة والورديات وبقية بيانات الجدولة، اضغط **استيراد بيانات التوظيف**.","a[href=\"#/staff/facts-import\"]"]
  ],
  tips: [
    ["Each row needs a number and a name; **Not imported** says why a row was left out.","يحتاج كل صف رقمًا واسمًا؛ وتوضح قائمة **لم يُستورد** سبب استبعاد أي صف."],
    ["People not in the file stay as they are, and people marked as left stay left.","من ليس في الملف يبقى كما هو، ومن سُجّل كمغادر يبقى كذلك."],
    ["An empty value in the file never wipes what is already recorded.","القيمة الفارغة في الملف لا تمسح أبدًا ما سُجّل من قبل."]
  ],
});
H("staff/imports", "ADMIN", {
  title: ["Import history","سجل الاستيراد"],
  what: ["Every staff file that was imported: when, by whom, and what it did.","كل ملفات الموظفين التي استُوردت: متى، ومن استوردها، وما الذي فعلته."],
  steps: [
    ["Read each line: **When**, **By**, **File** and **Rows**.","راجع كل سطر: **متى** و**بواسطة** و**الملف** و**الصفوف**."],
    ["Compare **New**, **Changed**, **No change** and **Not imported** to see what each import did.","قارن **جديد** و**تغيّر** و**بلا تغيير** و**لم يُستورد** لترى ما فعله كل استيراد."],
    ["To bring in a new file, open the **Import** tab.","لإدخال ملف جديد افتح **استيراد**."]
  ],
  tips: [
    ["Staffing facts imports are listed here too.","تظهر هنا أيضًا عمليات استيراد بيانات التوظيف."],
    ["This page only shows; nothing here can be changed or undone.","هذه الصفحة للعرض فقط؛ لا يمكن تغيير شيء فيها أو التراجع عنه."]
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
H("staff/facts-import", "ADMIN", {
  title: ["Import staffing facts","استيراد بيانات التوظيف"],
  what: ["Bring in the staffing facts sheet: people's scheduling facts, workplace facts, rules and open questions.","أدخل ورقة بيانات التوظيف: بيانات جدولة الأشخاص، وبيانات أماكن العمل، والقواعد، والأسئلة المفتوحة."],
  steps: [
    ["Choose **The whole folder**, or pick files under **Or choose files (.json)**. Nothing is saved yet.","اختر **المجلد كاملًا**، أو اختر ملفات من **أو اختر ملفات (‎.json)**. لا يُحفظ شيء بعد.","#sfdir"],
    ["Check the counts and lists: what changes, **New people**, notes, and what is **Not imported** and why.","راجع الأعداد والقوائم: ما سيتغيّر، و**أشخاص جدد**، والملاحظات، وما **لم يُستورد** وسببه.","#sfprev"],
    ["If **Where do these workplaces belong?** appears, choose the branch for each name, or **Not a branch (keep the name)**.","إذا ظهر **إلى أين تنتمي أماكن العمل هذه؟** فاختر الفرع لكل اسم، أو **ليس فرعًا (احتفظ بالاسم)**."],
    ["Press **Import** and confirm; the Facts check opens.","اضغط **استيراد** وأكّد؛ فتُفتح صفحة فحص البيانات.","#sfgo"]
  ],
  tips: [
    ["Only what the files contain is applied; everything else stays as it is.","يُطبَّق ما في الملفات فقط، وكل ما عداه يبقى كما هو."],
    ["A staff number that is not in the staff list is not imported.","رقم الموظف غير الموجود في قائمة الموظفين لا يُستورد."],
    ["Someone marked as left in the sheet with a leaving date that is not in the future is marked as left, never deleted.","من سُجّل في الورقة كمغادر بتاريخ مغادرة غير مستقبلي يُسجَّل كمغادر ولا يُحذف."],
    ["Questions in the files go to **Waiting for the owner** on the Rules page.","الأسئلة الموجودة في الملفات تُضاف إلى **بانتظار المالك** في صفحة القواعد."]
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
H("profit-plan", "CFO", {
  title: ["Profit Plan","خطة الأرباح"],
  what: ["Set the budget of each income and expense account by month and follow it against what really happened.","حدّد ميزانية كل حساب إيرادات ومصروفات لكل شهر وتابعها مقابل ما حدث فعلًا."],
  steps: [
    ["Choose the year, and a branch or the whole company.","اختر السنة، وفرعًا أو الشركة كلها."],
    ["Press **Set the budget**, type the amount of each month (before VAT) and press **Save the budget**.","اضغط **تحديد الميزانية**، واكتب مبلغ كل شهر (قبل الضريبة) ثم اضغط **حفظ الميزانية**."],
    ["Leave a month empty for no budget.","اترك الشهر فارغًا إن لم تكن له ميزانية."],
    ["Then follow each month: actual, budget in grey and the difference (green is better than planned).","ثم تابع كل شهر: الفعلي، والميزانية بالرمادي، والفرق (الأخضر أفضل من المخطط)."]
  ],
  tips: [
    ["The spending limits by area stay in **Budgets**; the profit plan is by account of the books.","حدود الصرف لكل قسم تبقى في **الميزانيات**؛ أما خطة الأرباح فهي حسب حسابات الدفاتر."]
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
H("journals", "CFO", {
  title: ["Manual Journals","القيود اليدوية"],
  what: ["Journals written by accounts wait for you to post them. Your own journals post at once.","القيود التي يكتبها المحاسب تنتظر ترحيلك. وقيودك أنت تُرحَّل فورًا."],
  steps: [
    ["Open a journal that is **Waiting for the CFO**.","افتح قيدًا **بانتظار المدير المالي**."],
    ["Check the lines and press **Post** or **Return** with a note.","راجع السطور واضغط **ترحيل** أو **إعادة** مع ملاحظة."],
    ["To undo a posted journal, open it and press **Reverse**: a reversing journal is posted on the date you choose.","للتراجع عن قيد مرحّل، افتحه واضغط **عكس**: يُرحَّل قيد عكسي في التاريخ الذي تختاره."]
  ],
  tips: [],
});
H("journals", "ADMIN", {
  title: ["Manual Journals","القيود اليدوية"],
  what: ["The journals written by accounts and posted by the CFO. You can read them.","القيود التي يكتبها المحاسب ويرحّلها المدير المالي. يمكنك الاطلاع عليها."],
  steps: [
    ["Press a journal to see its lines and who wrote and posted it.","اضغط أي قيد لرؤية سطوره ومن كتبه ومن رحّله."]
  ],
  tips: [],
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
H("petty", "CFO ADMIN", {
  title: ["Petty Cash","العهدة النقدية"],
  what: ["The cash boxes at head office, what is in them and what was spent.","صناديق النقد في المكتب الرئيسي، وما فيها وما صُرف منها."],
  steps: [
    ["Press a box to see only its records.","اضغط صندوقًا لرؤية سجلاته فقط."],
    ["Use **Waiting for a second person** to see spending above the second-person amount that another accountant or the CFO must post; the person who recorded it cannot.","استخدم **بانتظار شخص ثانٍ** لرؤية الصرف الذي يتجاوز مبلغ الشخص الثاني ويجب أن يرحّله محاسب آخر أو المدير المالي؛ ولا يستطيع من سجّله ترحيله."],
    ["CFO: open a waiting record and press **Post** (or **Return** with a reason). **Change the amount** sets the amount above which a second person must post (SAR 500 to start).","المدير المالي: افتح السجل المنتظر واضغط **ترحيل** (أو **إعادة** مع ذكر السبب). و**تغيير المبلغ** يحدد المبلغ الذي يلزم فوقه شخص ثانٍ للترحيل (500 ريال في البداية)."]
  ],
  tips: [
    ["The CFO can cancel a posted record with a reason; the books are corrected by themselves.","يمكن للمدير المالي إلغاء سجل مرحّل مع ذكر السبب؛ وتُصحَّح الدفاتر تلقائيًا."]
  ],
});
H("receivables", "CFO ADMIN", {
  title: ["Customers","العملاء"],
  what: ["Companies the company invoices, what they owe and who is late.","الشركات التي تصدر لها الشركة فواتير، وما عليها، ومن تأخر في السداد."],
  steps: [
    ["Open **Aging** to see who is late and by how much.","افتح **أعمار الديون** لترى من تأخر وبكم."],
    ["Press a customer to see its statement of account.","اضغط عميلًا لرؤية كشف حسابه."]
  ],
  tips: [
    ["The CFO can cancel an invoice or a receipt entered by mistake, with a reason.","يمكن للمدير المالي إلغاء فاتورة أو سند قبض أُدخل بالخطأ، مع ذكر السبب."],
    ["An invoice that takes a customer over their credit limit is issued only by the CFO: accounts are stopped and the CFO is told. A customer with no limit is not checked.","الفاتورة التي تتجاوز بالعميل حد ائتمانه لا يصدرها إلا المدير المالي: تُوقف الحسابات ويُبلَّغ المدير المالي. والعميل بلا حد لا يُفحص."]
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
H("selling-prices", "CFO", {
  title: ["Selling Prices","أسعار البيع"],
  what: ["The price list for goods sold from the warehouse or factory, before VAT.","قائمة أسعار البضاعة المبيعة من المستودع أو المصنع، قبل الضريبة."],
  steps: [
    ["Choose the day the new prices start: today or later.","اختر يوم بدء الأسعار الجديدة: اليوم أو بعده.","#speff"],
    ["Type the **New price** next to each item. **Margin** compares the price with the cost price.","اكتب **السعر الجديد** بجانب كل صنف. يقارن **هامش الربح** السعر بسعر التكلفة."],
    ["Press **Save new prices**.","اضغط **حفظ الأسعار الجديدة**.","#spsave"]
  ],
  tips: [
    ["Any other price, higher or lower, comes to you for approval.","أي سعر آخر، أعلى أو أقل، يصل إليك للموافقة."],
    ["Sales already recorded keep the price they were recorded with.","تحتفظ المبيعات المسجلة بالسعر الذي سُجّلت به."]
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
H("fixed-assets", "CFO ADMIN", {
  title: ["Fixed Assets","الأصول الثابتة"],
  what: ["Equipment, vehicles and fit-out the company owns, their book value and monthly depreciation.","المعدات والمركبات والتجهيزات التي تملكها الشركة، وقيمتها الدفترية وإهلاكها الشهري."],
  steps: [
    ["Press an asset to see its depreciation month by month.","اضغط أصلًا لرؤية إهلاكه شهرًا بشهر."]
  ],
  tips: [],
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
H("vat", "CFO", {
  title: ["VAT Return","إقرار ضريبة القيمة المضافة"],
  what: ["The VAT return worked out from the books, box by box, with every document behind it.","إقرار ضريبة القيمة المضافة محسوبًا من الدفاتر، خانة بخانة، مع كل مستند خلفه."],
  steps: [
    ["It opens on the period to file next. Check the figures and the documents.","يفتح على الفترة التالية للتقديم. راجع الأرقام والمستندات."],
    ["File the return on the ZATCA portal as usual, then press **Record as filed** with the reference.","قدّم الإقرار في بوابة هيئة الزكاة كالمعتاد، ثم اضغط **تسجيل كمُقدَّم** مع المرجع.","#vat-file"],
    ["When the VAT is paid, press **Paid** on that return and choose the bank.","عند دفع الضريبة، اضغط **مدفوع** على ذلك الإقرار واختر البنك."],
    ["Use **Monthly or quarterly** to match how the company files.","استخدم **شهري أو ربع سنوي** ليطابق طريقة تقديم الشركة.","#vat-kind"]
  ],
  tips: [
    ["You and accounts get a reminder 10 days before a return is due.","يصلك أنت والمحاسب تذكير قبل 10 أيام من موعد الإقرار."]
  ],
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
H("chart", "ADMIN", {
  title: ["Chart of Accounts","دليل الحسابات"],
  what: ["The list of accounts of the books.","قائمة حسابات الدفاتر."],
  steps: [
    ["Press an account to see its statement.","اضغط أي حساب لرؤية كشفه."]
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
H("lazywait", "CFO ADMIN", {
  title: ["Till Sales (LazyWait)","مبيعات نقاط البيع (LazyWait)"],
  what: ["The branches' sales from LazyWait: by branch, how they were paid, where the orders came from, delivery, and each till closing.","مبيعات الفروع من LazyWait: حسب الفرع، وطريقة الدفع، ومصدر الطلبات، والتوصيل، وكل إغلاق صندوق."],
  steps: [
    ["**Branch report**: choose **From**, **To** and a branch, then **Show**. Tiles show gross sales, cash, Geidea, Locate and delivery.","**تقرير الفروع**: اختر **من** و**إلى** والفرع، ثم **عرض**. تعرض البطاقات إجمالي المبيعات والنقد وجيديا ولوكيت والتوصيل."],
    ["**Till closings** and **Cashiers** show each cashier's counts and shortages; accounts review them.","تعرض **إغلاقات أجهزة البيع** و**الكاشيرية** عدّ كل كاشير والنقص لديه، ويراجعها المحاسبون."],
    ["**Setup**: match LazyWait branches to ours, choose where each payment type is booked, and group LazyWait's names for the report.","**الإعداد**: طابق فروع LazyWait مع فروعنا، واختر حساب كل طريقة دفع، وجمّع أسماء LazyWait للتقرير."],
    ["**Card machines** compares the bank's settlement report and Hala's statement with the card sales the cashiers entered. Press **Bring in a file**, then look at the days with a difference. When a machine moves, change it under **Machines and branches**.","يقارن تبويب **أجهزة الشبكة** تقرير التسوية من البنك وكشف هلا مع مبيعات البطاقات التي أدخلها الكاشيرية. اضغط **استيراد ملف**، ثم راجع الأيام التي فيها فرق. وعند نقل جهاز، غيّره من **الأجهزة والفروع**."],
    ["**App payments**: bring in Moyasar's two files for each transfer (the list of payments and the invoice) under **Bring in Moyasar’s files**. It shows the fees, what each branch gets, and what to check. **Against the app’s orders** finds orders marked as paid that Moyasar has not paid out, and payments without an order.","**مدفوعات التطبيق**: استورد ملفي ميسر لكل حوالة (قائمة المدفوعات والفاتورة) من **استيراد ملفات ميسر**. يعرض الرسوم ونصيب كل فرع وما يحتاج مراجعة. ويكشف **مقابل طلبات التطبيق** الطلبات المسجلة مدفوعة ولم يحوّلها ميسر، والمدفوعات التي لا طلب لها."]
  ],
  tips: [
    ["Each morning a file with the day before is made from LazyWait; bring it in under **Bring in a file**.","كل صباح يُجهَّز ملف بمبيعات اليوم السابق من LazyWait، فاستورده من **استيراد ملف**."]
  ],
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
H("till-watch", "CFO ADMIN", {
  title: ["Tills & Licences","أجهزة البيع والتراخيص"],
  what: ["A daily look at the tills, the e-invoices they send to ZATCA, and the licences. It lists what needs attention and tells you once about each new thing.","نظرة يومية على أجهزة البيع والفواتير الإلكترونية التي ترسلها إلى هيئة الزكاة والتراخيص. تعرض ما يحتاج انتباهًا وتُشعرك مرة واحدة بكل أمر جديد."],
  steps: [
    ["**To look at** lists what is wrong now: a till that sold lately and has stopped reaching the ERP, a branch where every till has, e-invoices ZATCA did not accept or that waited more than 24 hours, sales with no e-invoice, a certificate or licence about to end. A line goes away by itself when it is fixed.","يعرض تبويب **للمراجعة** ما به خلل الآن: جهاز بيع كان يبيع ثم توقف عن الاتصال بالنظام، فرع توقفت كل أجهزته، فواتير إلكترونية لم تقبلها هيئة الزكاة أو تنتظر منذ أكثر من 24 ساعة، مبيعات بلا فاتورة إلكترونية، شهادة أو ترخيص يوشك أن ينتهي. يختفي السطر تلقائيًا بعد معالجته."],
    ["**Tills** shows every till by branch with the last time it reached the ERP, its last sale and whether it is linked to ZATCA.","يعرض تبويب **أجهزة البيع** كل جهاز حسب الفرع مع آخر اتصال له بالنظام وآخر عملية بيع وهل هو مربوط بهيئة الزكاة."],
    ["**E-invoices** shows, branch by branch, how many invoices the tills sent to ZATCA in the last seven days, and lists the ones that need somebody with ZATCA’s answer.","يعرض تبويب **الفواتير الإلكترونية** لكل فرع عدد الفواتير التي أرسلتها أجهزة البيع إلى هيئة الزكاة في آخر سبعة أيام، ويسرد الفواتير التي تحتاج متابعة مع ردّ هيئة الزكاة."],
    ["**Licences**: the administrator presses **Add a licence** and types the name of the licence or subscription and the day it expires. The ERP warns 30 days before and again 7 days before.","**التراخيص**: يضغط مدير النظام **إضافة ترخيص** ويكتب اسم الترخيص أو الاشتراك وتاريخ انتهائه. وينبّه النظام قبل 30 يومًا ثم قبل 7 أيام.","#tw-add"]
  ],
  tips: [
    ["An e-invoice that was not sent: open **Branch POS**, then the **ZATCA** tab, and press **Send again** on it.","فاتورة إلكترونية لم تُرسل: افتح **نقاط البيع في الفروع** ثم تبويب **هيئة الزكاة** واضغط **إرسال مرة أخرى** عليها."],
    ["An e-invoice ZATCA refused cannot be repaired. Correct what ZATCA says there, for example the company’s tax details, then press **Issue again**: the till makes a new invoice for the same sale.","الفاتورة الإلكترونية التي رفضتها هيئة الزكاة لا يمكن إصلاحها. صحّح هناك ما ذكرته الهيئة، مثل البيانات الضريبية للشركة، ثم اضغط **إصدار من جديد**: يُصدر جهاز البيع فاتورة جديدة لعملية البيع نفسها."],
    ["A sale to a company that ZATCA did not accept: open **Branch POS**, then the **ZATCA** tab, find it under **Tax invoices to companies from the tills** and press **Correct the details**, or **Send again** for a credit note. It goes to ZATCA again, and the cashier can then print it at the till.","بيع لشركة لم تقبل هيئة الزكاة فاتورته: افتح **نقاط البيع في الفروع** ثم تبويب **هيئة الزكاة** وابحث عنه في **الفواتير الضريبية للشركات من أجهزة البيع** واضغط **تصحيح البيانات**، أو **إرسال مرة أخرى** للإشعار الدائن. تُرسل من جديد ثم يمكن طباعتها من جهاز البيع."],
    ["When a till’s ZATCA certificate is about to end, link the till again on the iPad with a new code from the Fatoora portal.","عندما توشك شهادة هيئة الزكاة لجهاز البيع أن تنتهي، اربط الجهاز من جديد على الآيباد برمز جديد من بوابة فاتورة."],
    ["Tills are added, linked to an iPad and switched off in **Branch POS**. A training till is never listed as something to look at.","تُضاف أجهزة البيع وتُربط بجهاز iPad وتُوقف من **نقاط البيع في الفروع**. وجهاز التدريب لا يُدرج أبدًا ضمن ما يحتاج مراجعة."]
  ],
});
H("report-mail", "CFO ADMIN", {
  title: ["Scheduled Reports","التقارير المجدولة"],
  what: ["The ERP emails a report by itself, as an Excel file, every day, week or month to the people you choose. Each person gets their own email.","يرسل النظام التقرير تلقائيًا بالبريد كملف Excel كل يوم أو أسبوع أو شهر إلى من تختارهم. ويصل إلى كل شخص بريد خاص به."],
  steps: [
    ["Once only: the administrator opens the **Email addresses** tab and chooses the shared mailbox the reports are sent from.","مرة واحدة فقط: يفتح مدير النظام تبويب **عناوين البريد** ويختار صندوق البريد المشترك الذي تُرسل منه التقارير.","#rm-box"],
    ["In the same tab, check that each person has an email address. The ERP uses the person’s own mailbox in **Email**; the administrator can type another address.","في التبويب نفسه تأكد أن لكل شخص عنوان بريد. يستخدم النظام صندوق الشخص الخاص في **البريد الإلكتروني**، ويمكن لمدير النظام كتابة عنوان آخر."],
    ["In **Email schedules** press **Add a schedule**. Choose the report, the days in it, how often and at what hour it is sent, its language, and who gets it.","في تبويب **مواعيد الإرسال** اضغط **إضافة موعد إرسال**. اختر التقرير وأيامه وكم مرة وفي أي ساعة يُرسل ولغته ومن يصل إليه.","#rm-add"],
    ["Press **Send it to me now** on a schedule to see the email yourself before the others get it.","اضغط **أرسله إليّ الآن** على أي موعد لترى الرسالة بنفسك قبل أن تصل إلى الآخرين."],
    ["**Sent** shows the scheduled emails, whether each went out, and if not, why.","يعرض تبويب **تم الإرسال** الرسائل المجدولة وهل أُرسلت كل منها، وإن لم تُرسل فلماذا."]
  ],
  tips: [
    ["Only people who may open a report in the ERP can get it by email. The ERP checks this again just before every email.","لا يصل التقرير بالبريد إلا إلى من يُسمح له بفتحه في النظام. ويتأكد النظام من ذلك من جديد قبل كل إرسال."],
    ["**Pause** stops a schedule until you start it again. What was due in between is not sent later.","زر **إيقاف مؤقت** يوقف الموعد حتى تستأنفه. وما يفوت خلال الإيقاف لا يُرسل لاحقًا."],
    ["On the website, the reports that can be emailed have a **Schedule by email** button on their own page.","في الموقع، التقارير التي يمكن إرسالها بالبريد فيها زر **جدولة بالبريد** في صفحتها."]
  ],
});
H("customers", "MARKETING ADMIN CFO", {
  title: ["Customers & Campaigns","العملاء والحملات"],
  what: ["One profile per customer mobile number, built from LazyWait orders, and WhatsApp campaigns cut into levels.","ملف لكل رقم جوال عميل، مبني من طلبات ليزي ويت، وحملات واتساب مقسّمة إلى مستويات."],
  steps: [
    ["**Overview** shows how many customers are in each stage. Revenue is before VAT and is not profit.","تعرض **نظرة عامة** عدد العملاء في كل مرحلة. الإيراد قبل الضريبة وليس ربحًا."],
    ["**Campaigns**: build a ready-made campaign. Build Campaign 4 first. Levels go out in order: decide on one before you send the next.","**الحملات**: ابنِ حملة جاهزة. ابدأ بالحملة 4. المستويات تُرسل بالترتيب: اتخذ قرار المستوى قبل إرسال التالي."],
    ["**Sending from the ERP**: the administrator switches it on and sets the hours and the most messages in 24 hours. Then choose the campaign's WhatsApp template, press **Send me a test**, and press **Send** on the level.","**الإرسال من النظام**: يفعّله مدير النظام ويحدد الساعات وأقصى عدد رسائل في 24 ساعة. ثم اختر قالب واتساب للحملة، واضغط **أرسل لي تجربة**، ثم اضغط **إرسال** على المستوى."],
    ["**Pause sending** and **Stop sending** are on the level while it goes out. People not reached when you stop can be in another campaign later.","يظهر **أوقف الإرسال مؤقتًا** و**أوقف الإرسال** على المستوى أثناء إرساله. من لم تصلهم الرسالة عند الإيقاف يمكن أن يكونوا في حملة أخرى لاحقًا."],
    ["**Come-back messages** go out by themselves to a few customers a day: after a first visit, after a second visit, or when a regular stays away. Write the message, press **Send me a test**, then the administrator presses **Switch on**. **Switch off** stops it at once.","**رسائل العودة** تخرج تلقائيًا إلى عدد قليل من العملاء كل يوم: بعد الزيارة الأولى، أو بعد الزيارة الثانية، أو عندما ينقطع عميل دائم. اكتب الرسالة واضغط **أرسل لي تجربة**، ثم يضغط مدير النظام **تشغيل**. ويوقفها **إيقاف** فورًا."],
    ["**Change the code**: when the discount code in LazyWait is different, write it here before the level goes out.","**تغيير الرمز**: إذا كان رمز الخصم في LazyWait مختلفًا فاكتبه هنا قبل إرسال المستوى."],
    ["**Opt-outs**: paste the numbers that asked to stop. They never get a campaign again. A customer who writes only “stop” to our WhatsApp is added by itself.","**طلبات الإيقاف**: الصق الأرقام التي طلبت التوقف. لن تصلها أي حملة بعد ذلك. ومن يكتب «إيقاف» فقط على واتساب الشركة يُضاف تلقائيًا."],
    ["**Data health** shows days that do not match LazyWait yet. Lists and results use complete days only.","تعرض **سلامة البيانات** الأيام التي لا تطابق ليزي ويت بعد. القوائم والنتائج تستخدم الأيام المكتملة فقط."]
  ],
  tips: [
    ["Numbers are masked. Only the administrator and marketing can show one, and every time is logged.","الأرقام مخفية جزئيًا. فقط المدير والتسويق يمكنهم إظهار رقم، وكل مرة تُسجَّل."]
  ],
});
H("social", "MARKETING ADMIN", {
  title: ["Customer Inbox","رسائل العملاء"],
  what: ["Customers' chats, comments and reviews from Instagram, Google Maps and WhatsApp in one list. The AI prepares the simple answers, and a person answers the rest.","محادثات العملاء وتعليقاتهم وتقييماتهم من إنستغرام وخرائط جوجل وواتساب في قائمة واحدة. يُعد الذكاء الاصطناعي الردود البسيطة، ويرد الموظف على الباقي."],
  steps: [
    ["Open **Waiting**: the conversations that have no answer yet.","افتح **قيد الانتظار**: المحادثات التي لم يُرد عليها بعد."],
    ["Start with **Needs a person**: complaints, low ratings, refunds, order problems, and anything the AI was not sure of. The reason is written above the reply box.","ابدأ بـ **يحتاج إلى موظف**: الشكاوى والتقييمات المنخفضة واسترجاع المبالغ ومشاكل الطلبات وكل ما لم يتأكد منه الذكاء الاصطناعي. السبب مكتوب فوق مربع الرد."],
    ["**AI answers**: the AI wrote the answer. Read it, change it if needed, then press **Send**.","**ردود جاهزة**: كتب الذكاء الاصطناعي الرد. اقرأه وعدّله إن لزم ثم اضغط **إرسال**."],
    ["Choose the **Subject** and the **Branch** of a complaint, so it is counted under **Marketing**, **All complaints**.","اختر **الموضوع** و**الفرع** للشكوى حتى تُحسب في **التسويق** ضمن **كل الشكاوى**."],
    ["Answer a complaint in a comment with **Reply privately**. A comment can get one private reply, within 7 days.","رُدّ على الشكوى المكتوبة في تعليق بـ **رد خاص للعميل**. لكل تعليق رد خاص واحد خلال 7 أيام."],
    ["Press **Close** when nothing more is needed. If the customer writes again, the conversation comes back by itself.","اضغط **إغلاق** عندما لا يلزم شيء آخر. إذا كتب العميل مجددًا عادت المحادثة وحدها."],
    ["**Facts for the AI**: write what customers often ask about. The AI answers only from what is written there, the menu, the branches and the offers.","**معلومات للذكاء الاصطناعي**: اكتب ما يسأل عنه العملاء كثيرًا. لا يجيب الذكاء الاصطناعي إلا مما كُتب هناك ومن القائمة والفروع والعروض."]
  ],
  tips: [
    ["In a chat, Instagram and WhatsApp allow a reply only within 24 hours of the customer's last message.","في المحادثات الخاصة لا يسمح إنستغرام وواتساب بالرد إلا خلال 24 ساعة من آخر رسالة للعميل."],
    ["Everyone can read a reply to a comment or a review. Never write a customer's number or order there.","الرد على التعليق أو التقييم يقرؤه الجميع. لا تكتب فيه رقم العميل أو تفاصيل طلبه."]
  ],
});
H("instagram", "MARKETING ADMIN", {
  title: ["Marketing","التسويق"],
  what: ["The plan for @spicymeal: posts to make, comments to answer, a weekly check and the pinned branches post. Give a post its files and a time and the ERP publishes it, or copy the text and post it yourself.","خطة حساب @spicymeal: منشورات للنشر، وتعليقات للرد عليها، ومراجعة أسبوعية، ومنشور الفروع المثبّت. أعطِ المنشور ملفاته ووقته وينشره النظام، أو انسخ النص وانشره بنفسك."],
  steps: [
    ["The first time, press **Load the plan** on **Overview**: four weeks of posts and the open comments with drafted replies.","أول مرة، اضغط **تحميل الخطة** في **نظرة عامة**: منشورات أربعة أسابيع والتعليقات المفتوحة مع ردود مكتوبة."],
    ["**Post plan**: press **Publish from here** on a post, add the picture or video, choose the day and time, then **Schedule**. The ERP publishes it and tells you in the bell.","**خطة المنشورات**: اضغط **النشر من هنا** على المنشور، وأضف الصورة أو الفيديو، واختر اليوم والوقت، ثم **جدولة**. ينشره النظام ويخبرك في الجرس."],
    ["To post it yourself: press **Copy caption**, post on Instagram, then **Edit** it to **Posted on Instagram** with its link, likes and comments.","للنشر بنفسك: اضغط **نسخ النص**، وانشر في إنستغرام، ثم **تعديل** إلى **نُشر على إنستغرام** مع الرابط والإعجابات والتعليقات."],
    ["**Comments**: add new questions and complaints, press **Copy reply**, answer on Instagram, then **Done**.","**التعليقات**: أضف الأسئلة والشكاوى الجديدة، واضغط **نسخ الرد**، وردّ في إنستغرام، ثم **تم**."],
    ["**Weekly check**: once a week record the followers, what people said and anything urgent.","**المراجعة الأسبوعية**: مرة في الأسبوع سجّل المتابعين وما قاله الناس وأي شيء عاجل."],
    ["**Branches post**: fill in each branch once, copy the text and pin the post.","**منشور الفروع**: عبّئ بيانات كل فرع مرة واحدة، وانسخ النص وثبّت المنشور."],
    ["**All complaints**: record complaints from Google Maps, delivery apps, calls and WhatsApp too, with the branch. The table shows the last 30 days per branch.","**كل الشكاوى**: سجّل شكاوى خرائط جوجل وتطبيقات التوصيل والمكالمات وواتساب أيضًا، مع الفرع. يعرض الجدول آخر 30 يومًا لكل فرع."],
    ["**Ratings**: the day after an order the ERP asks some customers how it was, with a link on WhatsApp and one tap. Write the message, press **Send me a test**, then the administrator presses **Switch on**. 3 stars or less opens a complaint by itself.","**التقييمات**: في اليوم التالي للطلب يسأل النظام بعض العملاء عن رأيهم برابط على واتساب وبضغطة واحدة. اكتب الرسالة واضغط **أرسل لي تجربة**، ثم يضغط مدير النظام **تشغيل**. التقييم من 3 نجوم أو أقل يفتح شكوى تلقائيًا."],
    ["**Follow up** a complaint: choose the **Person responsible** and the **Deadline**, the order number, the **Compensation** and its cost. Set **Follow-up state** to **Settled** once **What was done** is written and, when a branch is named, the fault is decided. **To settle** lists the ones still open.","**متابعة** الشكوى: اختر **المسؤول** و**الموعد النهائي**، ورقم الطلب، و**التعويض** وتكلفته. اجعل **حالة المتابعة** **تمت تسويتها** بعد كتابة **ما الذي تم** وتحديد هل كان الفرع هو السبب إذا ذُكر فرع. تعرض **بانتظار التسوية** الشكاوى المفتوحة."],
    ["**Offer check**: press **Record an offer** with its days and branches. The result compares the offer days so far with the same number of days before, and with the other branches.","**نتيجة العروض**: اضغط **تسجيل عرض** مع أيامه وفروعه. تقارن النتيجة أيام العرض بنفس عدد الأيام قبله وبالفروع الأخرى."],
    ["**Links**: press **Add a link** for a post, an offer or a printed card. **QR code** gives a picture to print. The table counts the visits of each link; press its name for the visits per day (on the phone, **Day by day**). A link that has ended or is switched off opens the **link page**, the public list of links for the Instagram profile.","**الروابط**: اضغط **أضف رابطًا** لمنشور أو عرض أو بطاقة مطبوعة. يعطيك **رمز QR** صورة للطباعة. يعدّ الجدول زيارات كل رابط، واضغط اسمه لترى الزيارات في اليوم (في الهاتف **يومًا بيوم**). الرابط المنتهي أو المتوقف يفتح **صفحة الروابط**، وهي القائمة العامة لروابط حساب إنستغرام."],
    ["**Phone orders**: see when the call centre is busiest and which branches get phone orders.","**طلبات الهاتف**: اعرف متى يكون مركز الاتصال في أشد أوقاته وأي الفروع تأتيها طلبات الهاتف."]
  ],
  tips: [
    ["The person responsible is reminded the day before the deadline and on the day; once it has passed, the administrators are told too. The branch sees the complaints about it and can write its answer. Each complaint the branch was at fault for takes 2 points off its Branch Scorecard, 10 at most.","يُذكَّر المسؤول قبل الموعد النهائي بيوم وفي يومه، وبعد تجاوزه يُبلَّغ المديرون أيضًا. يرى الفرع الشكاوى الخاصة به ويستطيع كتابة جوابه. كل شكوى كان الفرع سببًا فيها تخصم نقطتين من تقييم الفروع، وبحد أقصى 10 نقاط."],
    ["Fill in the offer price where a caption says [..] before posting.","عبّئ سعر العرض حيث يوجد [..] في النص قبل النشر."],
    ["Put the branch on a complaint so the weekly check shows complaints per branch.","حدّد الفرع في الشكوى حتى تُظهر المراجعة الأسبوعية الشكاوى لكل فرع."],
    ["Record an offer only when it really ran; a holiday in the same days also changes sales.","سجّل العرض فقط إذا طُبّق فعلًا؛ العطلة في نفس الأيام تغيّر المبيعات أيضًا."]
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
H("price-check", "MARKETING ADMIN", {
  title: ["Price Check","تدقيق الأسعار"],
  what: ["The price of every menu item on the till, in the Spicy Meal App and in each delivery app, size by size, and where they differ. All prices include VAT. Nothing here changes a price on the till or in an app.","سعر كل صنف على جهاز البيع وفي تطبيق سبايسي ميل وفي كل تطبيق توصيل، حجمًا بحجم، وأين تختلف. كل الأسعار شاملة الضريبة. لا شيء هنا يغيّر سعرًا على جهاز البيع أو في أي تطبيق."],
  steps: [
    ["On **Delivery apps**, press **Add delivery app** and write its name, its **Markup** (how much higher its prices should be than the till's) and the **Allowed difference**.","من **تطبيقات التوصيل** اضغط **إضافة تطبيق توصيل** واكتب اسمه و**الزيادة** (كم يجب أن تزيد أسعاره على جهاز البيع) و**الفرق المسموح**."],
    ["Press **Upload prices** and choose the menu file from the delivery app's site, or press **Download the till’s menu to fill in**, write its prices and upload that. Say which column is which, press **Check the prices**, look, then **Save the price list**.","اضغط **رفع الأسعار** واختر ملف القائمة من موقع تطبيق التوصيل، أو اضغط **تنزيل قائمة جهاز البيع لتعبئتها** واكتب أسعاره وارفع الملف. حدد ما يمثله كل عمود واضغط **فحص الأسعار** وراجع ثم **حفظ قائمة الأسعار**."],
    ["On **Prices**, **To look at** lists what differs: a price in red is not what it should be, and **Not sold there** is on the till but not in that app. Correct the price where it is wrong, on the till or in the app.","في **الأسعار** تعرض **للمراجعة** ما يختلف: السعر بالأحمر ليس كما يجب، و**لا يُباع هناك** موجود على جهاز البيع وليس في ذلك التطبيق. صحح السعر حيث الخطأ، على جهاز البيع أو في التطبيق."],
    ["When a difference is meant, tick the item and press **Mark as on purpose** with the reason. A different price comes back when the till's price or the other price changes.","إذا كان الفرق مقصودًا فحدد الصنف واضغط **تحديد كمقصود** مع السبب. ويعود السعر المختلف إلى المراجعة عندما يتغير سعر جهاز البيع أو السعر الآخر."],
    ["Items an app sells that were not found on the till are in the table below. Press **Yes, this one** or **Choose the till item**; the ERP remembers it.","الأصناف التي يبيعها تطبيق ولم يُعثر عليها على جهاز البيع في الجدول أدناه. اضغط **نعم، هو هذا** أو **اختيار صنف جهاز البيع**، ويتذكره النظام."],
    ["**Details** on a row shows every app for that item. There you can type a delivery app's price, also the first one of an app with no list, or say it is **Not the same item**.","**التفاصيل** في أي سطر تعرض كل التطبيقات لذلك الصنف. ومنها يمكنك كتابة سعر تطبيق توصيل، حتى أول سعر لتطبيق بلا قائمة، أو تحديد أنه **ليس نفس الصنف**."]
  ],
  tips: [
    ["A delivery app's prices are as new as its last upload. Upload the list again after you change prices there.","أسعار تطبيق التوصيل حديثة بقدر آخر رفع لها. ارفع القائمة من جديد بعد تغيير الأسعار هناك."],
    ["On the phone: see every price, and match, mark or type a price one item at a time. Delivery apps, files and marking many at once are on the website.","على الجوال: ترى كل الأسعار، وتطابق وتحدد وتكتب السعر صنفًا صنفًا. أما تطبيقات التوصيل والملفات وتحديد عدة أصناف معًا فمن الموقع."]
  ],
});
H("loyalty-cards", "MARKETING ADMIN", {
  title: ["Loyalty Cards","بطاقات الولاء"],
  what: ["The stamp card for customers who do not use the Spicy Meal app: its rules, what it brings and costs, and the stamps that need a look.","بطاقة الأختام للعملاء الذين لا يستخدمون تطبيق سبايسي ميل: قواعدها، وما تجلبه وتكلفه، والأختام التي تحتاج إلى مراجعة."],
  steps: [
    ["**Rules**: write the reward in both languages, how many stamps it takes, the smallest order and what one reward costs, then press **Save the rules**.","**القواعد**: اكتب المكافأة باللغتين، وعدد الأختام اللازمة، وأقل طلب، وتكلفة المكافأة الواحدة، ثم اضغط **حفظ القواعد**."],
    ["Press **Switch on** when the branches know about it. Customers can open a card from then on.","اضغط **تشغيل** بعد إبلاغ الفروع. يستطيع العملاء فتح البطاقات من تلك اللحظة."],
    ["Print the **Counter sheet** for each branch, so the results show where the new cards came from.","اطبع **ورقة الكاونتر** لكل فرع حتى تُظهر النتائج من أين جاءت البطاقات الجديدة."],
    ["**Results**: read **Stamps to look at**. These are receipt numbers the till does not have, or orders that were too small.","**النتائج**: راجع **أختام تحتاج إلى مراجعة**. هي أرقام إيصالات غير موجودة في الكاشير أو طلبات أقل من الحد."],
    ["**Find a card** with a mobile number or a card code to correct its stamps or delete it.","**البحث عن بطاقة** برقم الجوال أو رمز البطاقة لتصحيح أختامها أو حذفها."]
  ],
  tips: [
    ["A change of the rules counts for every card at once. Tell the branches before you ask for more stamps.","يسري تغيير القواعد على كل البطاقات فورًا. أبلغ الفروع قبل زيادة عدد الأختام."],
    ["The mobile numbers are kept encrypted and only the last three digits are shown.","تُحفظ أرقام الجوال مشفّرة ولا يظهر منها إلا آخر ثلاثة أرقام."]
  ],
});
H("loyalty-cards/:id", "MARKETING ADMIN", {
  title: ["Loyalty card","بطاقة الولاء"],
  what: ["One customer’s card: every stamp and reward, who gave it and at which branch.","بطاقة عميل واحد: كل ختم ومكافأة، ومن أعطاها وفي أي فرع."],
  steps: [
    ["Press **Take back** on a stamp that should not be there and say why. The stamp stays on the list with who took it back.","اضغط **استرجاع** على ختم لا يجب أن يكون هناك واكتب السبب. يبقى الختم في القائمة مع اسم من استرجعه."],
    ["**Correct the stamps** adds or takes back stamps when no receipt can show it, for example after the till was down.","**تصحيح الأختام** يضيف أختامًا أو يسترجعها عندما لا يوجد إيصال، مثل فترة تعطل الكاشير."],
    ["**Delete the card** when the customer asks. The name and the number are erased, and it cannot be undone.","**حذف البطاقة** عندما يطلب العميل ذلك. يُمسح الاسم والرقم ولا يمكن التراجع."]
  ],
  tips: [],
});
H("menu-screens", "MARKETING ADMIN", {
  title: ["Menu Screens","شاشات القائمة"],
  what: ["The TV screens in the branches: what each one plays, when, and whether the TV is working. A TV picks up a change within a few minutes, and goes on playing when the internet is down.","شاشات التلفاز في الفروع: ما تعرضه كل شاشة ومتى، وهل يعمل التلفاز. يلتقط التلفاز التغيير خلال دقائق قليلة، ويستمر في العرض عند انقطاع الإنترنت."],
  steps: [
    ["Press **Add screens** and choose the branches: each branch gets screen 1 and screen 2.","اضغط **إضافة شاشات** واختر الفروع: يحصل كل فرع على الشاشة 1 والشاشة 2.","#ms-add"],
    ["Under **Pictures & videos**, upload the menu pictures and videos. A PDF becomes one picture for each page, and **New text slide** makes a slide from words.","في **الصور والفيديوهات** ارفع صور القائمة والفيديوهات. ملف PDF يصبح صورة لكل صفحة، و**شريحة نصية جديدة** تصنع شريحة من كلمات."],
    ["Under **Playlists**, press **New playlist** and put the pictures and videos in order. **Use as default** makes it play on every screen that has no playlist of its own.","في **قوائم العرض** اضغط **قائمة عرض جديدة** ورتّب الصور والفيديوهات. زر **اجعلها الافتراضية** يعرضها على كل شاشة ليست لها قائمة."],
    ["Under **Screens**, give the playlist to the screens: **One playlist for many screens**, or **Edit** on one screen.","في **الشاشات** أعطِ القائمة للشاشات: **قائمة عرض واحدة لعدة شاشات**، أو **تعديل** لشاشة واحدة.","#ms-many"],
    ["To connect a TV, install the First Taste Co app on it and open it. The TV shows a code of 8 digits: press **Link a TV** on its screen here and type the code. A code works for 15 minutes.","لربط تلفاز، ثبّت عليه تطبيق First Taste Co وافتحه. يُظهر التلفاز رمزًا من 8 أرقام: اضغط **ربط تلفاز** عند شاشته هنا واكتب الرمز. الرمز صالح لمدة 15 دقيقة."],
    ["For another playlist at some hours, for example breakfast, press **Add a time slot**. For an offer on many screens for some days, make a campaign under **Campaigns**. Under **Groups**, put screens together to choose them with one click.","لعرض قائمة أخرى في ساعات معينة، مثل الفطور، اضغط **إضافة فترة زمنية**. ولعرض على شاشات كثيرة لعدة أيام، أنشئ حملة في **الحملات**. وفي **المجموعات** اجمع الشاشات لتختارها بضغطة واحدة.","#ms-slot"],
    ["**Closed hours** make a screen black every day while the branch is shut, and it is not reported as offline.","**ساعات الإغلاق** تجعل الشاشة سوداء كل يوم أثناء إغلاق الفرع، ولا تُسجَّل كغير متصلة.","#ms-closed"],
    ["**Urgent message** shows a text, a picture or a playlist ahead of everything else, for the time you choose. **Stop now** takes it away sooner.","**رسالة عاجلة** تعرض نصًا أو صورة أو قائمة عرض قبل أي شيء آخر، للمدة التي تختارها. زر **إيقاف الآن** يزيلها قبل ذلك.","#ms-urgent"],
    ["When a screen shows **Offline** or **Needs a look**, press **Details**: you see what the TV last reported, and **Remote control** can take a picture of the screen or start the player again.","عندما تظهر الشاشة **غير متصلة** أو **تحتاج نظرة**، اضغط **التفاصيل**: ترى آخر ما أرسله التلفاز، ومن **التحكم عن بُعد** يمكنك التقاط صورة للشاشة أو إعادة تشغيل العرض."],
    ["**Play log** says what the screens showed, how many times and for how long. Use it to check that an offer really ran.","**سجل العرض** يبيّن ما عرضته الشاشات، وكم مرة، ولأي مدة. استخدمه للتأكد من أن العرض ظهر فعلًا."]
  ],
  tips: [
    ["A new version of the TV app: the administrator uploads its file once under **TV app**, and the TVs install it by themselves at night. To update one TV at once, press Back on its remote and choose **Search for updates**.","إصدار جديد من تطبيق الشاشات: يرفع المدير الملف مرة واحدة في **تطبيق الشاشات**، وتثبّته الشاشات وحدها ليلًا. لتحديث تلفاز واحد فورًا اضغط زر الرجوع في الريموت واختر **البحث عن تحديثات**."],
    ["What plays first: closed hours, then an urgent message, a campaign, a time slot, the usual playlist, and last the default playlist.","ترتيب الأولوية: ساعات الإغلاق، ثم الرسالة العاجلة، ثم الحملة، ثم الفترة الزمنية، ثم قائمة العرض المعتادة، وأخيرًا القائمة الافتراضية."],
    ["A TV that is switched off shows as offline too. Set the closed hours so that you hear only about real problems.","التلفاز المطفأ يظهر غير متصل أيضًا. حدّد ساعات الإغلاق حتى تصلك المشاكل الحقيقية فقط."],
    ["Moving a TV to another screen, or replacing it: press **Unlink TV**, then link it again with the new code.","عند نقل تلفاز إلى شاشة أخرى أو استبداله: اضغط **فك ربط التلفاز** ثم اربطه من جديد بالرمز الجديد."],
    ["The pictures and videos of the menu are the size of the TV: 1920 × 1080, or 1080 × 1920 for a screen standing up.","اجعل صور القائمة وفيديوهاتها بمقاس التلفاز: 1920 × 1080، أو 1080 × 1920 لشاشة واقفة."]
  ],
});
H("sma", "ADMIN", {
  title: ["App Overview","نظرة عامة على التطبيق"],
  what: ["The day's orders from the Spicy Meal customer app: how many, the sales, and the orders still open.","طلبات اليوم من تطبيق سبايسي ميل للعملاء: عددها، والمبيعات، والطلبات التي ما زالت مفتوحة."],
  steps: [
    ["Pick a **Date** and press **Show**. Days are Riyadh time.","اختر **التاريخ** واضغط **عرض**. الأيام بتوقيت الرياض."],
    ["**Open right now** counts orders not yet delivered or cancelled. Press a status to see those orders.","**مفتوحة الآن** تعدّ الطلبات التي لم تُسلَّم ولم تُلغَ. اضغط على حالة لترى طلباتها."],
    ["Sales include VAT and leave out cancelled orders.","المبيعات تشمل الضريبة ولا تحسب الطلبات الملغاة."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-orders", "ADMIN", {
  title: ["App Orders","طلبات التطبيق"],
  what: ["Every order placed in the customer app, newest first, 50 to a page.","كل طلب في تطبيق العملاء، الأحدث أولًا، 50 في كل صفحة."],
  steps: [
    ["Search by order number, customer name or phone, or filter by status, branch, type and day.","ابحث برقم الطلب أو اسم العميل أو الجوال، أو صفِّ حسب الحالة والفرع والنوع واليوم."],
    ["Press an order to see its items with their add-ons, the delivery address, the payment, discounts and whether it reached the POS.","اضغط على طلب لترى أصنافه وإضافاتها وعنوان التوصيل والدفع والخصومات وهل وصل إلى نقطة البيع."],
    ["On an unpaid card order, **Check with Moyasar** asks whether the payment went through; if it did, the app marks the order paid.","في طلب بطاقة غير مدفوع، **تحقق من ميسّر** يسأل هل تمت الدفعة؛ وإذا تمت يسجّل التطبيق الطلب مدفوعًا."],
    ["A new order rings and shows a strip at the top while any Spicy Meal App screen is open. The button at the top of this page turns the sound on or off on this device.","الطلب الجديد يصدر صوتًا ويظهر شريطًا في الأعلى ما دامت أي شاشة من تطبيق سبايسي ميل مفتوحة. الزر أعلى هذه الصفحة يشغّل الصوت أو يوقفه على هذا الجهاز."],
    ["The list refreshes by itself when an order is placed or changes. **Card payments that need attention** appears on top only when a card payment needs someone.","تتحدث القائمة تلقائيًا عند وصول طلب أو تغيّره. تظهر **مدفوعات بطاقات تحتاج إلى متابعة** في الأعلى فقط عندما تحتاج دفعة بطاقة إلى متابعة."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["Customer names and phones are private. Do not copy them out of the system.","أسماء العملاء وأرقامهم خاصة. لا تنسخها خارج النظام."]
  ],
});
H("sma-menu", "ADMIN", {
  title: ["App Menu","منيو التطبيق"],
  what: ["The app's categories, items, sizes, add-ons and prices as customers see them, and where you change them.","فئات التطبيق وأصنافه وأحجامه وإضافاته وأسعاره كما يراها العملاء، ومكان تغييرها."],
  steps: [
    ["Search for an item by its English or Arabic name.","ابحث عن صنف باسمه الإنجليزي أو العربي."],
    ["**Add category** or **Add item** to add; **Edit** on a row to change names, price, picture, add-ons, or untick **Shown in the app** to hide it.","**إضافة فئة** أو **إضافة صنف** للإضافة؛ **تعديل** على أي سطر لتغيير الأسماء أو السعر أو الصورة أو الإضافات، أو ألغِ تحديد **ظاهر في التطبيق** لإخفائه."],
    ["Use ↑ and ↓ to change the order customers see. **Add size** gives an item more than one price.","استخدم ↑ و↓ لتغيير الترتيب الذي يراه العملاء. **إضافة حجم** يعطي الصنف أكثر من سعر."],
    ["Add-on groups are at the bottom: set the least and most a customer chooses, then tick the group in each item's **Edit**.","مجموعات الإضافات في الأسفل: حدّد أقل وأكبر عدد يختاره العميل، ثم حدّد المجموعة في **تعديل** كل صنف."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["Changes reach the customer app at once. Hide an item instead of deleting it if it will come back.","التغييرات تصل إلى تطبيق العملاء فورًا. أخفِ الصنف بدل حذفه إن كان سيعود."]
  ],
});
H("sma-pos", "ADMIN", {
  title: ["App POS Link","ربط التطبيق بالكاشير"],
  what: ["How app orders reach the LazyWait tills: the connection, the POS menu, and which app branch, item and add-on is which in the POS.","كيف تصل طلبات التطبيق إلى كاشير LazyWait: الاتصال، وقائمة الكاشير، وأي فرع وصنف وإضافة في التطبيق يقابل أيها في الكاشير."],
  steps: [
    ["**Edit** in **Connection** sets the POS address, client ID and keys, and turns the link on or off. A key left empty keeps the one already set.","**تعديل** في **الاتصال** يضبط عنوان الكاشير ومعرّف العميل والمفاتيح، ويفعّل الربط أو يوقفه. المفتاح المتروك فارغًا يبقى كما هو."],
    ["**Get the POS menu** brings the POS names for matching and changes nothing in the app.","**جلب قائمة الكاشير** يجلب أسماء الكاشير للمطابقة ولا يغيّر شيئًا في التطبيق."],
    ["Pick **Branches**, **Items** or another tab, then **Match** each row to its POS record. A suggestion is shown by name; check it before you save.","اختر **الفروع** أو **الأصناف** أو تبويبًا آخر، ثم **مطابقة** كل سطر بسجله في الكاشير. يظهر اقتراح حسب الاسم؛ تحقق منه قبل الحفظ."],
    ["**Copy into the app menu** replaces the app's names, prices and order with the POS ones, adds what is new and hides what the POS no longer has.","**نسخ إلى قائمة التطبيق** يستبدل أسماء التطبيق وأسعاره وترتيبه بما في الكاشير، ويضيف الجديد ويخفي ما لم يعد في الكاشير."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["An app order is sent to the POS only when its branch and every item in it are matched.","يُرسل طلب التطبيق إلى الكاشير فقط إذا كان فرعه وكل أصنافه مطابقة."]
  ],
});
H("sma-branches", "ADMIN", {
  title: ["App Branches","فروع التطبيق"],
  what: ["Each branch in the app: shown or hidden, pickup and delivery, a delivery pause, the fee, minimum order and delivery time.","كل فرع في التطبيق: ظاهر أو مخفي، الاستلام والتوصيل، إيقاف التوصيل المؤقت، الرسوم والحد الأدنى للطلب ومدة التوصيل."],
  steps: [
    ["Press a branch's name to open it: change its details and press **Save**, or set its **Opening hours**.","اضغط اسم الفرع لفتحه: غيّر تفاصيله واضغط **حفظ**، أو اضبط **ساعات العمل**."],
    ["The branch opens and closes by itself at its **Opening hours**. A branch you closed yourself stays closed until you open it.","يفتح الفرع ويغلق تلقائيًا في **ساعات العمل**. الفرع الذي أغلقته بنفسك يبقى مغلقًا حتى تفتحه."],
    ["**Delivery zone** shows whether the branch has one; **Open on the delivery map** is where you draw or change it.","**نطاق التوصيل** يبيّن هل للفرع نطاق؛ و**فتح في خريطة التوصيل** هو مكان رسمه أو تغييره."],
    ["**Requests to close delivery** at the top come from the branches: press **Close delivery** (you can change how long) or **Decline** with a reason.","**طلبات إيقاف التوصيل** في الأعلى تأتي من الفروع: اضغط **أوقف التوصيل** (ويمكنك تغيير المدة) أو **ارفض** مع ذكر السبب."],
    ["A branch's **Reference sheet** holds what its cashiers look up: notes, links, phone numbers and passwords. **Show** reveals a password for 30 seconds and is recorded.","**ورقة المعلومات** في صفحة الفرع فيها ما يرجع إليه الكاشيرون: ملاحظات وروابط وأرقام هواتف وكلمات مرور. **عرض** يُظهر كلمة المرور 30 ثانية ويُسجَّل."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["Without a zone the app refuses delivery orders from that branch. A branch with orders cannot be deleted: hide it instead.","بدون نطاق يرفض التطبيق طلبات التوصيل من ذلك الفرع. والفرع الذي له طلبات لا يُحذف: أخفِه بدلًا من ذلك."]
  ],
});
H("sma-map", "ADMIN", {
  title: ["App Delivery Map","خريطة توصيل التطبيق"],
  what: ["Every branch's delivery areas on one map, and the streets no branch delivers to.","مناطق التوصيل لكل الفروع في خريطة واحدة، والشوارع التي لا يوصّل إليها أي فرع."],
  steps: [
    ["**Draw an area**: tap the map to add pins, tap the first pin to close the shape, then choose its branch.","**ارسم منطقة**: اضغط على الخريطة لإضافة النقاط، ثم اضغط على أول نقطة لإغلاق الشكل، ثم اختر الفرع."],
    ["Tap an area to change it: drag a pin, delete one, give the area to another branch or delete it.","اضغط على منطقة لتعديلها: اسحب نقطة أو احذفها، أو اربط المنطقة بفرع آخر، أو احذفها."],
    ["To go to a place, type its name in the search box above the map and press Enter.","للذهاب إلى مكان، اكتب اسمه في خانة البحث فوق الخريطة واضغط Enter."],
    ["**Try a customer** and tap a place to see which branch gets the order.","**جرّب موقع عميل** واضغط على مكان لترى أي فرع يستلم الطلب."],
    ["Press **Save**. Until then customers see no change, and **Undo** takes back the last one.","اضغط **حفظ**. قبل ذلك لا يتغير شيء عند العملاء، و**تراجع** يلغي آخر تعديل."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["When areas of several branches cover a place, the nearest open branch gets the order. Without an area the app refuses delivery orders from that branch.","إذا غطّى المكان أكثر من فرع، يستلم الطلب أقرب فرع مفتوح. وبدون منطقة يرفض التطبيق طلبات التوصيل من ذلك الفرع."]
  ],
});
H("sma-reports", "ADMIN", {
  title: ["App Sales Report","تقرير مبيعات التطبيق"],
  what: ["The app's sales between two days: totals, VAT, discounts, the split by branch, type, payment and day, and the best-selling items.","مبيعات التطبيق بين يومين: الإجمالي والضريبة والخصومات، والتوزيع حسب الفرع والنوع والدفع واليوم، والأصناف الأكثر مبيعًا."],
  steps: [
    ["Choose **From** and **To** (at most 92 days) and press **Show**. **Print** gives a paper copy.","اختر **من** و**إلى** (92 يومًا كحد أقصى) واضغط **عرض**. **طباعة** تعطيك نسخة ورقية."]
  ],
  tips: [
    ["Cancelled orders are counted but left out of the money.","الطلبات الملغاة تُعدّ لكنها لا تدخل في المبالغ."]
  ],
});
H("sma-coupons", "ADMIN", {
  title: ["App Promo Codes","رموز الخصم في التطبيق"],
  what: ["The codes customers can enter at checkout, their limits, dates and how often each was used.","الرموز التي يدخلها العملاء عند الدفع، وحدودها وتواريخها وعدد مرات استخدام كل رمز."],
  steps: [
    ["**Add a promo code**: a percentage or a fixed amount, a minimum order, the most it takes off, how many times it can be used, and its dates.","**إضافة رمز خصم**: نسبة أو مبلغ ثابت، وحد أدنى للطلب، وأقصى خصم، وعدد مرات الاستخدام، وتواريخه."],
    ["Tick **First-order gift** for a code the app applies by itself for a customer who has never ordered, once per phone number.","فعّل **هدية أول طلب** لرمز يطبّقه التطبيق تلقائيًا لمن لم يطلب من قبل، مرة واحدة لكل رقم جوال."],
    ["**Switch off** stops a code at once. **Now** shows whether it works today: live, not started, ended or used up.","**إيقاف** يوقف الرمز فورًا. **الآن** يبيّن هل يعمل اليوم: يعمل، لم يبدأ، انتهى أو استُنفد."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["A code used in an order cannot be renamed or deleted. Every change is written to the change log.","الرمز المستخدم في طلب لا يمكن تغيير اسمه أو حذفه. كل تغيير يُسجَّل في سجل التغييرات."]
  ],
});
H("sma-push", "ADMIN", {
  title: ["App Notifications","إشعارات التطبيق"],
  what: ["Offers sent to customers' phones, how many phones have offers switched on, and what was sent lately.","العروض المرسلة إلى جوالات العملاء، وعدد الجوالات المفعّل فيها العروض، وما أُرسل مؤخرًا."],
  steps: [
    ["Write the title and message in English and Arabic, then press **Check and send**.","اكتب العنوان والرسالة بالإنجليزية والعربية، ثم اضغط **تحقق وأرسل**."],
    ["Read the number of phones it reaches and both texts, then press **Send now**.","اقرأ عدد الجوالات التي يصل إليها والنصين، ثم اضغط **أرسل الآن**."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["An offer cannot be taken back. Only phones with offers switched on get it; order updates are sent by the app itself.","لا يمكن استرجاع العرض. يصل فقط إلى الجوالات المفعّل فيها العروض؛ تحديثات الطلبات يرسلها التطبيق نفسه."]
  ],
});
H("sma-loyalty", "ADMIN", {
  title: ["App Loyalty","ولاء التطبيق"],
  what: ["The points customers earn on app orders and spend at checkout: the rules, double points campaigns, and each customer's balance and history.","النقاط التي يكسبها العملاء من طلبات التطبيق ويستخدمونها عند الدفع: القواعد، وحملات مضاعفة النقاط، ورصيد كل عميل وسجله."],
  steps: [
    ["Change the rules (points per riyal, value of a point, points needed, pickup only, expiry), then press **Save the rules**.","غيّر القواعد (النقاط لكل ريال، وقيمة النقطة، والنقاط المطلوبة، والاستلام فقط، وانتهاء الصلاحية)، ثم اضغط **حفظ القواعد**."],
    ["**Add a campaign** gives more points for a while: on the whole menu, one category or one item, in one branch or all.","**إضافة حملة** تمنح نقاطًا أكثر لفترة: على القائمة كاملة أو فئة واحدة أو صنف واحد، في فرع واحد أو كل الفروع."],
    ["Find a customer by name or phone. **History** shows their points; **Correct points** adds or takes points with a reason.","ابحث عن العميل بالاسم أو الجوال. **السجل** يعرض نقاطه، و**تصحيح النقاط** يضيف نقاطًا أو يخصمها مع ذكر السبب."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["Turning on expiry resets every customer's points to zero on each reset date: tell customers first. Every change is written to the change log.","تفعيل انتهاء الصلاحية يصفّر نقاط كل عميل في كل تاريخ تصفير: أبلغ العملاء أولًا. كل تغيير يُسجَّل في سجل التغييرات."]
  ],
});
H("sma-staff", "ADMIN", {
  title: ["App Staff","موظفو التطبيق"],
  what: ["Who can use the customer app's console: administrators, accountants and branch accounts.","من يستطيع استخدام لوحة تطبيق العملاء: المسؤولون والمحاسبون وحسابات الفروع."],
  steps: [
    ["To make someone an administrator or accountant, find their app account under **Give someone an office role**, press **Change role** and write a reason.","لجعل شخص مديرًا أو محاسبًا، ابحث عن حسابه في التطبيق تحت **امنح شخصًا دورًا إداريًا**، واضغط **تغيير الدور** واكتب السبب."],
    ["A new administrator or accountant sets up an authenticator app. After checking with them, press **Confirm authenticator**: only then does their role work.","يُعدّ المدير أو المحاسب الجديد تطبيق مصادقة. بعد التحقق منه اضغط **تأكيد تطبيق المصادقة**: عندها فقط يبدأ دوره بالعمل."],
    ["**Add an account** creates a branch account. **Make one** gives a strong password: copy it and hand it over. **New password** and **Delete** manage these accounts.","**أضف حسابًا** ينشئ حساب فرع. **أنشئ واحدة** تعطي كلمة مرور قوية: انسخها وسلّمها. **كلمة المرور الجديدة** و**احذف** لإدارة هذه الحسابات."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["The ERP account's own role cannot be changed here. Passwords are never kept in the ERP's change log.","لا يمكن تغيير دور حساب النظام نفسه هنا. ولا تُحفظ كلمات المرور في سجل تغييرات النظام."]
  ],
});
H("sma-settings", "ADMIN", {
  title: ["App Settings","إعدادات التطبيق"],
  what: ["The customer app's general settings: how customers pay, the support contacts shown in the app, order limits per customer, and VAT.","إعدادات تطبيق العملاء العامة: طرق الدفع، وأرقام الدعم الظاهرة في التطبيق، وحدود الطلبات لكل عميل، والضريبة."],
  steps: [
    ["Under **How customers pay**, tick card and cash, choose which is picked first, then **Save how customers pay**. Card can be switched on only when the card payment connection (Moyasar) is switched on.","في **طرق الدفع** حدّد البطاقة والنقد واختر المختار أولًا، ثم **حفظ طرق الدفع**. لا يمكن تشغيل البطاقة إلا إذا كان ربط الدفع بالبطاقة (ميسر) مفعّلًا."],
    ["Fill in the support phone, WhatsApp and email, and tick **Show it in the app** for each one customers should see.","عبّئ هاتف الدعم وواتساب والبريد، وحدّد **إظهاره في التطبيق** لكل ما يجب أن يراه العملاء."],
    ["Set the order limits and VAT, then **Save the settings**. A VAT change asks you to confirm first.","اضبط حدود الطلبات والضريبة، ثم **حفظ الإعدادات**. تغيير الضريبة يطلب التأكيد أولًا."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-legal", "ADMIN", {
  title: ["App Legal Pages","صفحات التطبيق القانونية"],
  what: ["The privacy policy, terms and other policies customers read in the app: English and Arabic title and text, version, effective date, shown or hidden, and whether customers must accept it.","سياسة الخصوصية والشروط والسياسات الأخرى التي يقرؤها العملاء في التطبيق: العنوان والنص بالإنجليزية والعربية، والإصدار، وتاريخ السريان، والإظهار أو الإخفاء، وهل يجب على العملاء قبولها."],
  steps: [
    ["Open a page, change the text in both languages, raise the **Version** and set the **Effective date**.","افتح الصفحة، وعدّل النص باللغتين، وارفع **الإصدار** وحدّد **تاريخ السريان**."],
    ["Press **Save in the app** and confirm. A shown page changes for every customer at once.","اضغط **حفظ في التطبيق** وأكّد. الصفحة الظاهرة تتغير لكل العملاء فورًا."],
    ["The app keeps no earlier text, but the ERP does: under **Earlier versions**, put an old text back in the form and save it again.","لا يحتفظ التطبيق بالنص السابق، لكن النظام يحتفظ به: من **الإصدارات السابقة** أعد نصًا قديمًا إلى النموذج ثم احفظه."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-messages", "ADMIN", {
  title: ["App Messages","رسائل التطبيق"],
  what: ["How the customer app sends sign-in codes on WhatsApp (Meta) and its emails (mail server), each with a test send. SMS is not used.","كيف يرسل تطبيق العملاء رموز الدخول عبر واتساب (ميتا) ورسائله بالبريد (خادم البريد)، مع إرسال تجريبي لكل منهما. لا تُستخدم الرسائل النصية."],
  steps: [
    ["Fill in the WhatsApp details from Meta and paste the tokens. Tokens and the mail password are never shown again; leave a box empty to keep the saved one.","عبّئ بيانات واتساب من ميتا والصق الرموز. لا تُعرض الرموز وكلمة مرور البريد مرة أخرى؛ اترك الخانة فارغة للإبقاء على المحفوظ."],
    ["Press **Send a test code** or **Send a test email** to check it works.","اضغط **إرسال رمز تجريبي** أو **إرسال بريد تجريبي** للتأكد من أنه يعمل."],
    ["Switching WhatsApp, WhatsApp sign-in or email on or off changes the app at once, so it asks you to confirm.","تشغيل واتساب أو الدخول عبر واتساب أو البريد أو إيقافها يغيّر التطبيق فورًا، لذا يطلب التأكيد."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-payment", "ADMIN", {
  title: ["App Card Payment","الدفع بالبطاقة في التطبيق"],
  what: ["The customer app's card payment connection (Moyasar): test or live, the keys, the payment page time limit, and a connection test. Whether customers may pay by card is switched in App Settings.","ربط الدفع بالبطاقة في تطبيق العملاء (ميسر): تجريبي أو مباشر، والمفاتيح، ومهلة صفحة الدفع، واختبار الربط. السماح للعملاء بالدفع بالبطاقة يُضبط من إعدادات التطبيق."],
  steps: [
    ["Paste the keys and webhook token from the Moyasar dashboard. Secret keys are never shown again; leave a box empty to keep the saved one.","الصق المفاتيح ورمز الويب هوك من لوحة ميسر. لا تُعرض المفاتيح السرية مرة أخرى؛ اترك الخانة فارغة للإبقاء على المحفوظ."],
    ["Start in **Test** mode, tick **Connection switched on**, save, then press **Test the connection**.","ابدأ بالوضع **تجريبي**، وحدّد **الربط مفعّل**، واحفظ، ثم اضغط **اختبار الربط**."],
    ["Switching to **Live** takes real payments and asks you to confirm first.","التحويل إلى **مباشر** يأخذ دفعات حقيقية ويطلب التأكيد أولًا."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-health", "ADMIN", {
  title: ["App Health","صحة التطبيق"],
  what: ["Is the customer app working? The app's own health check, what needs attention, order problems and open alerts, on one screen.","هل يعمل تطبيق العملاء؟ فحص التطبيق نفسه، وما يحتاج انتباهًا، ومشكلات الطلبات، والتنبيهات المفتوحة، في شاشة واحدة."],
  steps: [
    ["Start with **Needs attention**: urgent items first.","ابدأ بـ**يحتاج انتباهًا**: العاجل أولًا."],
    ["Under **Order problems**, open the order, then press **I'm on it** so others know you are dealing with it. A problem leaves the list by itself once it is fixed.","في **مشكلات الطلبات** افتح الطلب، ثم اضغط **سأتابعها** ليعرف الآخرون أنك تتابعها. تختفي المشكلة تلقائيًا بعد حلها."],
    ["Under **Account deletions waiting for a decision**, press **Try again** once the reason is cleared, or **Close without deleting** to keep the account (write why).","في **طلبات حذف حسابات تنتظر قرارًا** اضغط **حاول مرة أخرى** بعد زوال السبب، أو **إغلاق دون حذف** للإبقاء على الحساب (اكتب السبب)."],
    ["**Alert emails** switches the app's alert emails on or off and sets which alerts are sent and how often they are repeated.","**رسائل التنبيه بالبريد** تشغّل رسائل التنبيه أو توقفها وتحدد أي التنبيهات تُرسل وكم مرة تتكرر."],
    ["**Check again** reads everything once more.","**فحص مرة أخرى** يقرأ كل شيء من جديد."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-comps", "ADMIN", {
  title: ["Comped Customers","عملاء الضيافة"],
  what: ["Customers whose app orders are free (hospitality).","العملاء الذين تكون طلباتهم في التطبيق مجانية (ضيافة)."],
  steps: [

  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."]
  ],
});
H("sma-banners", "ADMIN", {
  title: ["App Banners","بانرات التطبيق"],
  what: ["The pictures at the top of the app's home screen, in the order customers see them.","الصور أعلى الشاشة الرئيسية في التطبيق، بالترتيب الذي يراه العملاء."],
  steps: [
    ["**Add a banner**: choose a picture, an optional title in both languages, the dates it shows, and what a tap opens.","**إضافة بانر**: اختر صورة وعنوانًا اختياريًا باللغتين، والتواريخ التي يظهر فيها، وما يفتحه الضغط عليه."],
    ["Use ↑ and ↓ to change the order. **Switch off** hides a banner without deleting it.","استخدم ↑ و↓ لتغيير الترتيب. **إيقاف** يخفي البانر دون حذفه."]
  ],
  tips: [
    ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.","هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."],
    ["Changes reach the customer app at once.","التغييرات تصل إلى تطبيق العملاء فورًا."]
  ],
});
H("gr", "ADMIN", {
  title: ["Government Relations","العلاقات الحكومية"],
  what: ["What the GR officer watches: every government paper that expires, read only for you.","ما يتابعه موظف العلاقات الحكومية: كل وثيقة حكومية تنتهي، للاطلاع فقط."],
  steps: [
    ["Red tiles are expired papers and late GR tasks.","المربعات الحمراء هي الوثائق المنتهية والمهام المتأخرة."],
    ["Open **GR Tasks** and **Government Fees** from the menu to see the work and what it cost.","افتح **مهام العلاقات الحكومية** و**الرسوم الحكومية** من القائمة لرؤية العمل وتكلفته."]
  ],
  tips: [],
});
H("gr/tasks", "GR_OFFICER ADMIN", {
  title: ["GR Tasks","مهام العلاقات الحكومية"],
  what: ["Renewals, visas and other government work, each with a due date.","التجديدات والتأشيرات وغيرها من المعاملات الحكومية، لكل منها تاريخ استحقاق."],
  steps: [
    ["Press **New task** for work that is not linked to a paper on the board, such as an exit re-entry visa.","اضغط **مهمة جديدة** لعمل غير مرتبط بوثيقة في القائمة، مثل تأشيرة خروج وعودة.","#gtadd"],
    ["For an exit re-entry visa, fill **Must be back by**: it turns red when the person is late.","لتأشيرة الخروج والعودة املأ **يجب العودة قبل**، ويظهر بالأحمر عند تأخر الموظف."],
    ["Tap a row to open the task, record a fee, mark it done or cancel it.","اضغط على أي سطر لفتح المهمة وتسجيل رسم أو إنهائها أو إلغائها."]
  ],
  tips: [],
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
H("calls", "CALL_CENTER ADMIN", {
  title: ["Call Centre","مركز الاتصال"],
  what: ["Who is calling and what they ordered before, the orders taken on the phone, and the missed calls to ring back.","من يتصل وماذا طلب من قبل، والطلبات المأخوذة بالهاتف، والمكالمات الفائتة التي يجب معاودة الاتصال بأصحابها."],
  steps: [
    ["**Now** shows the calls of this moment. Press **Show the caller** to see the name, the note, the last orders and the last address.","**الآن** يعرض مكالمات هذه اللحظة. اضغط **عرض المتصل** لترى الاسم والملاحظة وآخر الطلبات وآخر عنوان."],
    ["When no phone system is connected, type the number under **The caller’s number** and press **Find the caller**.","إذا لم يكن نظام الهاتف متصلًا، اكتب الرقم في **رقم المتصل** واضغط **البحث عن المتصل**."],
    ["Press **Same again** beside an earlier order to start a new order with the same items. The add-ons and notes of an order made on the till are not copied, so ask for them.","اضغط **نفس الطلب** بجانب طلب سابق لبدء طلب جديد بالأصناف نفسها. إضافات وملاحظات الطلب المسجل في نقطة البيع لا تُنسخ، فاسأل عنها."],
    ["Under **Orders that need somebody**, ring a branch that has not answered, or open **Details** and press **Send to another branch**. An order a branch refused has **Send it again**.","تحت **طلبات تحتاج إلى متابعة**، اتصل بالفرع الذي لم يرد، أو افتح **التفاصيل** واضغط **إرسال إلى فرع آخر**. وللطلب الذي رفضه فرع زر **إرساله مرة أخرى**."],
    ["In **Missed calls** ring the customer, then press **Rung back**. **Do not ring back** asks for a reason.","في **المكالمات الفائتة** اتصل بالعميل ثم اضغط **تمت معاودة الاتصال**. أما **عدم معاودة الاتصال** فيطلب سببًا."]
  ],
  tips: [
    ["A caller leaves the missed calls by itself once somebody speaks to them.","يخرج المتصل من المكالمات الفائتة تلقائيًا بعد أن يتحدث معه أحد."],
    ["A branch gets a reminder when an order has waited 5 minutes.","يصل الفرع تذكير عندما ينتظر الطلب 5 دقائق."],
    ["Under **Settings** the administrator connects the phone system, sets the delivery fee and adds an extension for each phone.","في **الإعدادات** يربط مدير النظام نظام الهاتف ويحدد رسوم التوصيل ويضيف تحويلة لكل هاتف."]
  ],
});
H("calls", "CFO", {
  title: ["Call Centre","مركز الاتصال"],
  what: ["How calls are answered and what the phone sells, without customer names or numbers.","كيف يُرد على المكالمات وكم يبيع الهاتف، بدون أسماء العملاء أو أرقامهم."],
  steps: [
    ["Choose the days with **From** and **To**.","اختر الأيام من **من** و**إلى**."],
    ["**By person** and **By branch** compare the call centre’s people and the branches.","**حسب الشخص** و**حسب الفرع** يقارنان موظفي مركز الاتصال والفروع."]
  ],
  tips: [
    ["The values are what customers ordered. The sale itself is counted on the till, never twice.","القيم هي ما طلبه العملاء. أما المبيعات فتُحسب في نقطة البيع، ولا تُحسب مرتين."]
  ],
});
H("calls/order", "CALL_CENTER ADMIN", {
  title: ["Take an order","أخذ طلب"],
  what: ["An order taken on the phone and sent to a branch, which types it into its till.","طلب يُؤخذ بالهاتف ويُرسل إلى فرع يدخله في نقطة البيع."],
  steps: [
    ["Fill in the customer’s number, choose pickup or delivery, and choose the branch.","أدخل رقم العميل، واختر الاستلام أو التوصيل، ثم اختر الفرع."],
    ["Find each item in the menu and press **Add**. Choose the size and the add-ons when asked.","ابحث عن كل صنف في القائمة واضغط **إضافة**. اختر الحجم والإضافات عند الطلب."],
    ["Tell the customer the total, then press **Send to the branch**.","أخبر العميل بالإجمالي ثم اضغط **إرسال إلى الفرع**."]
  ],
  tips: [
    ["Prices come from the tills and include VAT.","الأسعار من نقاط البيع وتشمل الضريبة."],
    ["For an order wanted later, choose the day and the time.","للطلب المطلوب لاحقًا، اختر اليوم والوقت."]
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
