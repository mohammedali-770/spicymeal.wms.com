// Guides: the Spicy Meal App (the customer ordering app's console, inside the ERP). Administrator only.
const SMA_NOTE = ["These screens read the customer app's own database. Changes you make here (order status, POS retry, closing an item or size, pausing delivery, comped customers) go through the app's own rules with the ERP account, and the ERP logs your name. Other changes still need the app's console for now.", "هذه الشاشات تقرأ قاعدة بيانات تطبيق العملاء مباشرة. التغييرات التي تجريها هنا (حالة الطلب، إعادة الإرسال لنقطة البيع، إغلاق صنف أو حجم، إيقاف التوصيل، العملاء المجانيون) تمر بقواعد التطبيق نفسه عبر حساب ERP، ويسجل النظام اسمك. التغييرات الأخرى ما زالت من لوحة التطبيق حاليًا."];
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
    ["Press an order to see its items, payment, discounts and whether it reached the POS.", "اضغط على طلب لترى أصنافه والدفع والخصومات وهل وصل إلى نقطة البيع."]
  ],
  tips: [SMA_NOTE, ["Customer names and phones are private. Do not copy them out of the system.", "أسماء العملاء وأرقامهم خاصة. لا تنسخها خارج النظام."]],
});
H("sma-menu", "ADMIN", {
  title: ["App Menu", "منيو التطبيق"],
  what: ["The app's categories, items, sizes and prices as customers see them.", "أقسام التطبيق وأصنافه وأحجامه وأسعاره كما يراها العملاء."],
  steps: [["Search for an item by its English or Arabic name.", "ابحث عن صنف باسمه الإنجليزي أو العربي."]],
  tips: [SMA_NOTE],
});
H("sma-branches", "ADMIN", {
  title: ["App Branches", "فروع التطبيق"],
  what: ["Each branch in the app: shown or hidden, pickup and delivery, a delivery pause, the fee, minimum order and delivery time.", "كل فرع في التطبيق: ظاهر أو مخفي، الاستلام والتوصيل، إيقاف التوصيل المؤقت، الرسوم والحد الأدنى للطلب ومدة التوصيل."],
  tips: [SMA_NOTE],
});
H("sma-reports", "ADMIN", {
  title: ["App Sales Report", "تقرير مبيعات التطبيق"],
  what: ["The app's sales between two days: totals, VAT, discounts, and the split by branch, type, payment and day.", "مبيعات التطبيق بين يومين: الإجمالي والضريبة والخصومات، والتوزيع حسب الفرع والنوع والدفع واليوم."],
  steps: [["Choose **From** and **To** (at most 92 days) and press **Show**. **Print** gives a paper copy.", "اختر **من** و**إلى** (92 يومًا كحد أقصى) واضغط **عرض**. **طباعة** تعطيك نسخة ورقية."]],
  tips: [["Cancelled orders are counted but left out of the money.", "الطلبات الملغاة تُعدّ لكنها لا تدخل في المبالغ."]],
});
H("sma-coupons", "ADMIN", {
  title: ["App Promo Codes", "رموز الخصم في التطبيق"],
  what: ["The codes customers can enter at checkout, their limits, dates and how often each was used.", "الرموز التي يدخلها العملاء عند الدفع، وحدودها وتواريخها وعدد مرات استخدام كل رمز."],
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
  tips: [SMA_NOTE],
});
