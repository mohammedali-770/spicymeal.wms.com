// Guides: the Spicy Meal App (the customer ordering app's console, inside the ERP). Administrator only.
const SMA_NOTE = ["These screens read the customer app's own database. Changes you make here (order status, POS retry, the menu, the POS link, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.", "هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، المنيو، الربط مع الكاشير، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."];
H("sma", "ADMIN", {
  title: ["App Overview", "نظرة عامة على التطبيق"],
  what: ["The day's orders from the Spicy Meal customer app: how many, the sales, and the orders still open.", "طلبات اليوم من تطبيق سبايسي ميل للعملاء: عددها، والمبيعات، والطلبات التي ما زالت مفتوحة."],
  steps: [
    ["Pick a **Date** and press **Show**. Days are Riyadh time.", "اختر **التاريخ** واضغط **عرض**. الأيام بتوقيت الرياض."],
    ["**Open right now** counts orders not yet delivered or cancelled. Press a status to see those orders.", "**مفتوحة الآن** تعدّ الطلبات التي لم تُسلَّم ولم تُلغَ. اضغط على حالة لترى طلباتها."],
    ["Sales include VAT and leave out cancelled orders.", "المبيعات تشمل الضريبة ولا تحسب الطلبات الملغاة."]
  ],
  tips: [SMA_NOTE],
});
H("sma-orders", "ADMIN", {
  title: ["App Orders", "طلبات التطبيق"],
  what: ["Every order placed in the customer app, newest first, 50 to a page.", "كل طلب في تطبيق العملاء، الأحدث أولًا، 50 في كل صفحة."],
  steps: [
    ["Search by order number, customer name or phone, or filter by status, branch, type and day.", "ابحث برقم الطلب أو اسم العميل أو الجوال، أو صفِّ حسب الحالة والفرع والنوع واليوم."],
    ["Press an order to see its items with their add-ons, the delivery address, the payment, discounts and whether it reached the POS.", "اضغط على طلب لترى أصنافه وإضافاتها وعنوان التوصيل والدفع والخصومات وهل وصل إلى نقطة البيع."],
    ["On an unpaid card order, **Check with Moyasar** asks whether the payment went through; if it did, the app marks the order paid.", "في طلب بطاقة غير مدفوع، **تحقق من ميسّر** يسأل هل تمت الدفعة؛ وإذا تمت يسجّل التطبيق الطلب مدفوعًا."],
    ["A new order rings and shows a strip at the top while any Spicy Meal App screen is open. The button at the top of this page turns the sound on or off on this device.", "الطلب الجديد يصدر صوتًا ويظهر شريطًا في الأعلى ما دامت أي شاشة من تطبيق سبايسي ميل مفتوحة. الزر أعلى هذه الصفحة يشغّل الصوت أو يوقفه على هذا الجهاز."],
    ["The list refreshes by itself when an order is placed or changes. **Card payments that need attention** appears on top only when a card payment needs someone.", "تتحدث القائمة تلقائيًا عند وصول طلب أو تغيّره. تظهر **مدفوعات بطاقات تحتاج إلى متابعة** في الأعلى فقط عندما تحتاج دفعة بطاقة إلى متابعة."]
  ],
  tips: [SMA_NOTE, ["Customer names and phones are private. Do not copy them out of the system.", "أسماء العملاء وأرقامهم خاصة. لا تنسخها خارج النظام."]],
});
H("sma-menu", "ADMIN", {
  title: ["App Menu", "منيو التطبيق"],
  what: ["The app's categories, items, sizes, add-ons and prices as customers see them, and where you change them.", "فئات التطبيق وأصنافه وأحجامه وإضافاته وأسعاره كما يراها العملاء، ومكان تغييرها."],
  steps: [
    ["Search for an item by its English or Arabic name.", "ابحث عن صنف باسمه الإنجليزي أو العربي."],
    ["**Add category** or **Add item** to add; **Edit** on a row to change names, price, picture, add-ons, or untick **Shown in the app** to hide it.", "**إضافة فئة** أو **إضافة صنف** للإضافة؛ **تعديل** على أي سطر لتغيير الأسماء أو السعر أو الصورة أو الإضافات، أو ألغِ تحديد **ظاهر في التطبيق** لإخفائه."],
    ["Use ↑ and ↓ to change the order customers see. **Add size** gives an item more than one price.", "استخدم ↑ و↓ لتغيير الترتيب الذي يراه العملاء. **إضافة حجم** يعطي الصنف أكثر من سعر."],
    ["Add-on groups are at the bottom: set the least and most a customer chooses, then tick the group in each item's **Edit**.", "مجموعات الإضافات في الأسفل: حدّد أقل وأكبر عدد يختاره العميل، ثم حدّد المجموعة في **تعديل** كل صنف."]
  ],
  tips: [SMA_NOTE, ["Changes reach the customer app at once. Hide an item instead of deleting it if it will come back.", "التغييرات تصل إلى تطبيق العملاء فورًا. أخفِ الصنف بدل حذفه إن كان سيعود."]],
});
H("sma-pos", "ADMIN", {
  title: ["App POS Link", "ربط التطبيق بالكاشير"],
  what: ["How app orders reach the LazyWait tills: the connection, the POS menu, and which app branch, item and add-on is which in the POS.", "كيف تصل طلبات التطبيق إلى كاشير LazyWait: الاتصال، وقائمة الكاشير، وأي فرع وصنف وإضافة في التطبيق يقابل أيها في الكاشير."],
  steps: [
    ["**Edit** in **Connection** sets the POS address, client ID and keys, and turns the link on or off. A key left empty keeps the one already set.", "**تعديل** في **الاتصال** يضبط عنوان الكاشير ومعرّف العميل والمفاتيح، ويفعّل الربط أو يوقفه. المفتاح المتروك فارغًا يبقى كما هو."],
    ["**Get the POS menu** brings the POS names for matching and changes nothing in the app.", "**جلب قائمة الكاشير** يجلب أسماء الكاشير للمطابقة ولا يغيّر شيئًا في التطبيق."],
    ["Pick **Branches**, **Items** or another tab, then **Match** each row to its POS record. A suggestion is shown by name; check it before you save.", "اختر **الفروع** أو **الأصناف** أو تبويبًا آخر، ثم **مطابقة** كل سطر بسجله في الكاشير. يظهر اقتراح حسب الاسم؛ تحقق منه قبل الحفظ."],
    ["**Copy into the app menu** replaces the app's names, prices and order with the POS ones, adds what is new and hides what the POS no longer has.", "**نسخ إلى قائمة التطبيق** يستبدل أسماء التطبيق وأسعاره وترتيبه بما في الكاشير، ويضيف الجديد ويخفي ما لم يعد في الكاشير."]
  ],
  tips: [SMA_NOTE, ["An app order is sent to the POS only when its branch and every item in it are matched.", "يُرسل طلب التطبيق إلى الكاشير فقط إذا كان فرعه وكل أصنافه مطابقة."]],
});
H("sma-branches", "ADMIN", {
  title: ["App Branches", "فروع التطبيق"],
  what: ["Each branch in the app: shown or hidden, pickup and delivery, a delivery pause, the fee, minimum order and delivery time.", "كل فرع في التطبيق: ظاهر أو مخفي، الاستلام والتوصيل، إيقاف التوصيل المؤقت، الرسوم والحد الأدنى للطلب ومدة التوصيل."],
  steps: [
    ["Press a branch's name to open it: change its details and press **Save**, or set its **Opening hours**.", "اضغط اسم الفرع لفتحه: غيّر تفاصيله واضغط **حفظ**، أو اضبط **ساعات العمل**."],
    ["The branch opens and closes by itself at its **Opening hours**. A branch you closed yourself stays closed until you open it.", "يفتح الفرع ويغلق تلقائيًا في **ساعات العمل**. الفرع الذي أغلقته بنفسك يبقى مغلقًا حتى تفتحه."],
    ["**Delivery zone** shows whether the branch has one; **Open on the delivery map** is where you draw or change it.", "**نطاق التوصيل** يبيّن هل للفرع نطاق؛ و**فتح في خريطة التوصيل** هو مكان رسمه أو تغييره."],
    ["**Requests to close delivery** at the top come from the branches: press **Close delivery** (you can change how long) or **Decline** with a reason.", "**طلبات إيقاف التوصيل** في الأعلى تأتي من الفروع: اضغط **أوقف التوصيل** (ويمكنك تغيير المدة) أو **ارفض** مع ذكر السبب."],
    ["A branch's **Reference sheet** holds what its cashiers look up: notes, links, phone numbers and passwords. **Show** reveals a password for 30 seconds and is recorded.", "**ورقة المعلومات** في صفحة الفرع فيها ما يرجع إليه الكاشيرون: ملاحظات وروابط وأرقام هواتف وكلمات مرور. **عرض** يُظهر كلمة المرور 30 ثانية ويُسجَّل."]
  ],
  tips: [SMA_NOTE, ["Without a zone the app refuses delivery orders from that branch. A branch with orders cannot be deleted: hide it instead.", "بدون نطاق يرفض التطبيق طلبات التوصيل من ذلك الفرع. والفرع الذي له طلبات لا يُحذف: أخفِه بدلًا من ذلك."]],
});
H("sma-map", "ADMIN", {
  title: ["App Delivery Map", "خريطة توصيل التطبيق"],
  what: ["Every branch's delivery areas on one map, and the streets no branch delivers to.", "مناطق التوصيل لكل الفروع في خريطة واحدة، والشوارع التي لا يوصّل إليها أي فرع."],
  steps: [
    ["**Draw an area**: tap the map to add pins, tap the first pin to close the shape, then choose its branch.", "**ارسم منطقة**: اضغط على الخريطة لإضافة النقاط، ثم اضغط على أول نقطة لإغلاق الشكل، ثم اختر الفرع."],
    ["Tap an area to change it: drag a pin, delete one, give the area to another branch or delete it.", "اضغط على منطقة لتعديلها: اسحب نقطة أو احذفها، أو اربط المنطقة بفرع آخر، أو احذفها."],
    ["To go to a place, type its name in the search box above the map and press Enter.", "للذهاب إلى مكان، اكتب اسمه في خانة البحث فوق الخريطة واضغط Enter."],
    ["**Try a customer** and tap a place to see which branch gets the order.", "**جرّب موقع عميل** واضغط على مكان لترى أي فرع يستلم الطلب."],
    ["Press **Save**. Until then customers see no change, and **Undo** takes back the last one.", "اضغط **حفظ**. قبل ذلك لا يتغير شيء عند العملاء، و**تراجع** يلغي آخر تعديل."]
  ],
  tips: [SMA_NOTE, ["When areas of several branches cover a place, the nearest open branch gets the order. Without an area the app refuses delivery orders from that branch.", "إذا غطّى المكان أكثر من فرع، يستلم الطلب أقرب فرع مفتوح. وبدون منطقة يرفض التطبيق طلبات التوصيل من ذلك الفرع."]],
});
H("sma-reports", "ADMIN", {
  title: ["App Sales Report", "تقرير مبيعات التطبيق"],
  what: ["The app's sales between two days: totals, VAT, discounts, the split by branch, type, payment and day, and the best-selling items.", "مبيعات التطبيق بين يومين: الإجمالي والضريبة والخصومات، والتوزيع حسب الفرع والنوع والدفع واليوم، والأصناف الأكثر مبيعًا."],
  steps: [["Choose **From** and **To** (at most 92 days) and press **Show**. **Print** gives a paper copy.", "اختر **من** و**إلى** (92 يومًا كحد أقصى) واضغط **عرض**. **طباعة** تعطيك نسخة ورقية."]],
  tips: [["Cancelled orders are counted but left out of the money.", "الطلبات الملغاة تُعدّ لكنها لا تدخل في المبالغ."]],
});
H("sma-coupons", "ADMIN", {
  title: ["App Promo Codes", "رموز الخصم في التطبيق"],
  what: ["The codes customers can enter at checkout, their limits, dates and how often each was used.", "الرموز التي يدخلها العملاء عند الدفع، وحدودها وتواريخها وعدد مرات استخدام كل رمز."],
  steps: [
    ["**Add a promo code**: a percentage or a fixed amount, a minimum order, the most it takes off, how many times it can be used, and its dates.", "**إضافة رمز خصم**: نسبة أو مبلغ ثابت، وحد أدنى للطلب، وأقصى خصم، وعدد مرات الاستخدام، وتواريخه."],
    ["Tick **First-order gift** for a code the app applies by itself for a customer who has never ordered, once per phone number.", "فعّل **هدية أول طلب** لرمز يطبّقه التطبيق تلقائيًا لمن لم يطلب من قبل، مرة واحدة لكل رقم جوال."],
    ["**Switch off** stops a code at once. **Now** shows whether it works today: live, not started, ended or used up.", "**إيقاف** يوقف الرمز فورًا. **الآن** يبيّن هل يعمل اليوم: يعمل، لم يبدأ، انتهى أو استُنفد."]
  ],
  tips: [SMA_NOTE, ["A code used in an order cannot be renamed or deleted. Every change is written to the change log.", "الرمز المستخدم في طلب لا يمكن تغيير اسمه أو حذفه. كل تغيير يُسجَّل في سجل التغييرات."]],
});
H("sma-push", "ADMIN", {
  title: ["App Notifications", "إشعارات التطبيق"],
  what: ["Offers sent to customers' phones, how many phones have offers switched on, and what was sent lately.", "العروض المرسلة إلى جوالات العملاء، وعدد الجوالات المفعّل فيها العروض، وما أُرسل مؤخرًا."],
  steps: [
    ["Write the title and message in English and Arabic, then press **Check and send**.", "اكتب العنوان والرسالة بالإنجليزية والعربية، ثم اضغط **تحقق وأرسل**."],
    ["Read the number of phones it reaches and both texts, then press **Send now**.", "اقرأ عدد الجوالات التي يصل إليها والنصين، ثم اضغط **أرسل الآن**."]
  ],
  tips: [SMA_NOTE, ["An offer cannot be taken back. Only phones with offers switched on get it; order updates are sent by the app itself.", "لا يمكن استرجاع العرض. يصل فقط إلى الجوالات المفعّل فيها العروض؛ تحديثات الطلبات يرسلها التطبيق نفسه."]],
});
H("sma-loyalty", "ADMIN", {
  title: ["App Loyalty", "ولاء التطبيق"],
  what: ["The points customers earn on app orders and spend at checkout: the rules, double points campaigns, and each customer's balance and history.", "النقاط التي يكسبها العملاء من طلبات التطبيق ويستخدمونها عند الدفع: القواعد، وحملات مضاعفة النقاط، ورصيد كل عميل وسجله."],
  steps: [
    ["Change the rules (points per riyal, value of a point, points needed, pickup only, expiry), then press **Save the rules**.", "غيّر القواعد (النقاط لكل ريال، وقيمة النقطة، والنقاط المطلوبة، والاستلام فقط، وانتهاء الصلاحية)، ثم اضغط **حفظ القواعد**."],
    ["**Add a campaign** gives more points for a while: on the whole menu, one category or one item, in one branch or all.", "**إضافة حملة** تمنح نقاطًا أكثر لفترة: على القائمة كاملة أو فئة واحدة أو صنف واحد، في فرع واحد أو كل الفروع."],
    ["Find a customer by name or phone. **History** shows their points; **Correct points** adds or takes points with a reason.", "ابحث عن العميل بالاسم أو الجوال. **السجل** يعرض نقاطه، و**تصحيح النقاط** يضيف نقاطًا أو يخصمها مع ذكر السبب."]
  ],
  tips: [SMA_NOTE, ["Turning on expiry resets every customer's points to zero on each reset date: tell customers first. Every change is written to the change log.", "تفعيل انتهاء الصلاحية يصفّر نقاط كل عميل في كل تاريخ تصفير: أبلغ العملاء أولًا. كل تغيير يُسجَّل في سجل التغييرات."]],
});
H("sma-staff", "ADMIN", {
  title: ["App Staff", "موظفو التطبيق"],
  what: ["Who can use the customer app's console: administrators, accountants and branch accounts.", "من يستطيع استخدام لوحة تطبيق العملاء: المسؤولون والمحاسبون وحسابات الفروع."],
  steps: [
    ["To make someone an administrator or accountant, find their app account under **Give someone an office role**, press **Change role** and write a reason.", "لجعل شخص مديرًا أو محاسبًا، ابحث عن حسابه في التطبيق تحت **امنح شخصًا دورًا إداريًا**، واضغط **تغيير الدور** واكتب السبب."],
    ["A new administrator or accountant sets up an authenticator app. After checking with them, press **Confirm authenticator**: only then does their role work.", "يُعدّ المدير أو المحاسب الجديد تطبيق مصادقة. بعد التحقق منه اضغط **تأكيد تطبيق المصادقة**: عندها فقط يبدأ دوره بالعمل."],
    ["**Add an account** creates a branch account. **Make one** gives a strong password: copy it and hand it over. **New password** and **Delete** manage these accounts.", "**أضف حسابًا** ينشئ حساب فرع. **أنشئ واحدة** تعطي كلمة مرور قوية: انسخها وسلّمها. **كلمة المرور الجديدة** و**احذف** لإدارة هذه الحسابات."]
  ],
  tips: [SMA_NOTE, ["The ERP account's own role cannot be changed here. Passwords are never kept in the ERP's change log.", "لا يمكن تغيير دور حساب النظام نفسه هنا. ولا تُحفظ كلمات المرور في سجل تغييرات النظام."]],
});
H("sma-settings", "ADMIN", {
  title: ["App Settings", "إعدادات التطبيق"],
  what: ["The customer app's general settings: how customers pay, the support contacts shown in the app, order limits per customer, and VAT.", "إعدادات تطبيق العملاء العامة: طرق الدفع، وأرقام الدعم الظاهرة في التطبيق، وحدود الطلبات لكل عميل، والضريبة."],
  steps: [
    ["Under **How customers pay**, tick card and cash, choose which is picked first, then **Save how customers pay**. Card can be switched on only when the card payment connection (Moyasar) is switched on.", "في **طرق الدفع** حدّد البطاقة والنقد واختر المختار أولًا، ثم **حفظ طرق الدفع**. لا يمكن تشغيل البطاقة إلا إذا كان ربط الدفع بالبطاقة (ميسر) مفعّلًا."],
    ["Fill in the support phone, WhatsApp and email, and tick **Show it in the app** for each one customers should see.", "عبّئ هاتف الدعم وواتساب والبريد، وحدّد **إظهاره في التطبيق** لكل ما يجب أن يراه العملاء."],
    ["Set the order limits and VAT, then **Save the settings**. A VAT change asks you to confirm first.", "اضبط حدود الطلبات والضريبة، ثم **حفظ الإعدادات**. تغيير الضريبة يطلب التأكيد أولًا."]
  ],
  tips: [SMA_NOTE],
});
H("sma-legal", "ADMIN", {
  title: ["App Legal Pages", "صفحات التطبيق القانونية"],
  what: ["The privacy policy, terms and other policies customers read in the app: English and Arabic title and text, version, effective date, shown or hidden, and whether customers must accept it.", "سياسة الخصوصية والشروط والسياسات الأخرى التي يقرؤها العملاء في التطبيق: العنوان والنص بالإنجليزية والعربية، والإصدار، وتاريخ السريان، والإظهار أو الإخفاء، وهل يجب على العملاء قبولها."],
  steps: [
    ["Open a page, change the text in both languages, raise the **Version** and set the **Effective date**.", "افتح الصفحة، وعدّل النص باللغتين، وارفع **الإصدار** وحدّد **تاريخ السريان**."],
    ["Press **Save in the app** and confirm. A shown page changes for every customer at once.", "اضغط **حفظ في التطبيق** وأكّد. الصفحة الظاهرة تتغير لكل العملاء فورًا."],
    ["The app keeps no earlier text, but the ERP does: under **Earlier versions**, put an old text back in the form and save it again.", "لا يحتفظ التطبيق بالنص السابق، لكن النظام يحتفظ به: من **الإصدارات السابقة** أعد نصًا قديمًا إلى النموذج ثم احفظه."]
  ],
  tips: [SMA_NOTE],
});
H("sma-messages", "ADMIN", {
  title: ["App Messages", "رسائل التطبيق"],
  what: ["How the customer app sends sign-in codes on WhatsApp (Meta) and its emails (mail server), each with a test send. SMS is not used.", "كيف يرسل تطبيق العملاء رموز الدخول عبر واتساب (ميتا) ورسائله بالبريد (خادم البريد)، مع إرسال تجريبي لكل منهما. لا تُستخدم الرسائل النصية."],
  steps: [
    ["Fill in the WhatsApp details from Meta and paste the tokens. Tokens and the mail password are never shown again; leave a box empty to keep the saved one.", "عبّئ بيانات واتساب من ميتا والصق الرموز. لا تُعرض الرموز وكلمة مرور البريد مرة أخرى؛ اترك الخانة فارغة للإبقاء على المحفوظ."],
    ["Press **Send a test code** or **Send a test email** to check it works.", "اضغط **إرسال رمز تجريبي** أو **إرسال بريد تجريبي** للتأكد من أنه يعمل."],
    ["Switching WhatsApp, WhatsApp sign-in or email on or off changes the app at once, so it asks you to confirm.", "تشغيل واتساب أو الدخول عبر واتساب أو البريد أو إيقافها يغيّر التطبيق فورًا، لذا يطلب التأكيد."]
  ],
  tips: [SMA_NOTE],
});
H("sma-payment", "ADMIN", {
  title: ["App Card Payment", "الدفع بالبطاقة في التطبيق"],
  what: ["The customer app's card payment connection (Moyasar): test or live, the keys, the payment page time limit, and a connection test. Whether customers may pay by card is switched in App Settings.", "ربط الدفع بالبطاقة في تطبيق العملاء (ميسر): تجريبي أو مباشر، والمفاتيح، ومهلة صفحة الدفع، واختبار الربط. السماح للعملاء بالدفع بالبطاقة يُضبط من إعدادات التطبيق."],
  steps: [
    ["Paste the keys and webhook token from the Moyasar dashboard. Secret keys are never shown again; leave a box empty to keep the saved one.", "الصق المفاتيح ورمز الويب هوك من لوحة ميسر. لا تُعرض المفاتيح السرية مرة أخرى؛ اترك الخانة فارغة للإبقاء على المحفوظ."],
    ["Start in **Test** mode, tick **Connection switched on**, save, then press **Test the connection**.", "ابدأ بالوضع **تجريبي**، وحدّد **الربط مفعّل**، واحفظ، ثم اضغط **اختبار الربط**."],
    ["Switching to **Live** takes real payments and asks you to confirm first.", "التحويل إلى **مباشر** يأخذ دفعات حقيقية ويطلب التأكيد أولًا."]
  ],
  tips: [SMA_NOTE],
});
H("sma-health", "ADMIN", {
  title: ["App Health", "صحة التطبيق"],
  what: ["Is the customer app working? The app's own health check, what needs attention, order problems and open alerts, on one screen.", "هل يعمل تطبيق العملاء؟ فحص التطبيق نفسه، وما يحتاج انتباهًا، ومشكلات الطلبات، والتنبيهات المفتوحة، في شاشة واحدة."],
  steps: [
    ["Start with **Needs attention**: urgent items first.", "ابدأ بـ**يحتاج انتباهًا**: العاجل أولًا."],
    ["Under **Order problems**, open the order, then press **I'm on it** so others know you are dealing with it. A problem leaves the list by itself once it is fixed.", "في **مشكلات الطلبات** افتح الطلب، ثم اضغط **سأتابعها** ليعرف الآخرون أنك تتابعها. تختفي المشكلة تلقائيًا بعد حلها."],
    ["Under **Account deletions waiting for a decision**, press **Try again** once the reason is cleared, or **Close without deleting** to keep the account (write why).", "في **طلبات حذف حسابات تنتظر قرارًا** اضغط **حاول مرة أخرى** بعد زوال السبب، أو **إغلاق دون حذف** للإبقاء على الحساب (اكتب السبب)."],
    ["**Alert emails** switches the app's alert emails on or off and sets which alerts are sent and how often they are repeated.", "**رسائل التنبيه بالبريد** تشغّل رسائل التنبيه أو توقفها وتحدد أي التنبيهات تُرسل وكم مرة تتكرر."],
    ["**Check again** reads everything once more.", "**فحص مرة أخرى** يقرأ كل شيء من جديد."]
  ],
  tips: [SMA_NOTE],
});
H("sma-comps", "ADMIN", {
  title: ["Comped Customers", "عملاء الضيافة"],
  what: ["Customers whose app orders are free (hospitality).", "العملاء الذين تكون طلباتهم في التطبيق مجانية (ضيافة)."],
  tips: [SMA_NOTE],
});
H("sma-banners", "ADMIN", {
  title: ["App Banners", "بانرات التطبيق"],
  what: ["The pictures at the top of the app's home screen, in the order customers see them.", "الصور أعلى الشاشة الرئيسية في التطبيق، بالترتيب الذي يراه العملاء."],
  steps: [
    ["**Add a banner**: choose a picture, an optional title in both languages, the dates it shows, and what a tap opens.", "**إضافة بانر**: اختر صورة وعنوانًا اختياريًا باللغتين، والتواريخ التي يظهر فيها، وما يفتحه الضغط عليه."],
    ["Use ↑ and ↓ to change the order. **Switch off** hides a banner without deleting it.", "استخدم ↑ و↓ لتغيير الترتيب. **إيقاف** يخفي البانر دون حذفه."]
  ],
  tips: [SMA_NOTE, ["Changes reach the customer app at once.", "التغييرات تصل إلى تطبيق العملاء فورًا."]],
});
