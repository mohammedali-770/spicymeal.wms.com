// Help content: Call Centre and Phone Orders (public/calls.js; server src/calls.js).

H('_intro', 'CALL_CENTER', {
  title: ['Call centre: how your day works', 'مركز الاتصال: كيف يسير يومك'],
  what: ['You answer customers on the phone, take their orders for the branches, and ring back everybody who could not reach you.',
    'ترد على العملاء بالهاتف، وتأخذ طلباتهم للفروع، وتعاود الاتصال بكل من لم يستطع الوصول إليك.'],
  steps: [
    ['Keep **Call Centre**, **Now** open: a call shows there while it rings.', 'أبقِ **مركز الاتصال**، **الآن** مفتوحًا: تظهر المكالمة هناك أثناء الرنين.'],
    ['Press **Take an order** when the customer wants to order.', 'اضغط **أخذ طلب** عندما يريد العميل أن يطلب.'],
    ['Between calls open **Missed calls** and ring each person back.', 'بين المكالمات افتح **المكالمات الفائتة** وعاود الاتصال بكل شخص.'],
  ],
  tips: [
    ['Never write card numbers in a note.', 'لا تكتب أرقام البطاقات في الملاحظات أبدًا.'],
  ],
});
H('calls', 'CALL_CENTER ADMIN', {
  title: ['Call Centre', 'مركز الاتصال'],
  what: ['Who is calling and what they ordered before, the orders taken on the phone, and the missed calls to ring back.',
    'من يتصل وماذا طلب من قبل، والطلبات المأخوذة بالهاتف، والمكالمات الفائتة التي يجب معاودة الاتصال بأصحابها.'],
  steps: [
    ['**Now** shows the calls of this moment. Press **Show the caller** to see the name, the note, the last orders and the last address.', '**الآن** يعرض مكالمات هذه اللحظة. اضغط **عرض المتصل** لترى الاسم والملاحظة وآخر الطلبات وآخر عنوان.'],
    ['When no phone system is connected, type the number under **The caller’s number** and press **Find the caller**.', 'إذا لم يكن نظام الهاتف متصلًا، اكتب الرقم في **رقم المتصل** واضغط **البحث عن المتصل**.'],
    ['Press **Same again** beside an earlier order to start a new order with the same items. The add-ons and notes of an order made on the till are not copied, so ask for them.', 'اضغط **نفس الطلب** بجانب طلب سابق لبدء طلب جديد بالأصناف نفسها. إضافات وملاحظات الطلب المسجل في نقطة البيع لا تُنسخ، فاسأل عنها.'],
    ['Under **Orders that need somebody**, ring a branch that has not answered, or open **Details** and press **Send to another branch**. An order a branch refused has **Send it again**.', 'تحت **طلبات تحتاج إلى متابعة**، اتصل بالفرع الذي لم يرد، أو افتح **التفاصيل** واضغط **إرسال إلى فرع آخر**. وللطلب الذي رفضه فرع زر **إرساله مرة أخرى**.'],
    ['In **Missed calls** ring the customer, then press **Rung back**. **Do not ring back** asks for a reason.', 'في **المكالمات الفائتة** اتصل بالعميل ثم اضغط **تمت معاودة الاتصال**. أما **عدم معاودة الاتصال** فيطلب سببًا.'],
  ],
  tips: [
    ['A caller leaves the missed calls by itself once somebody speaks to them.', 'يخرج المتصل من المكالمات الفائتة تلقائيًا بعد أن يتحدث معه أحد.'],
    ['A branch gets a reminder when an order has waited 5 minutes.', 'يصل الفرع تذكير عندما ينتظر الطلب 5 دقائق.'],
    ['Under **Settings** the administrator connects the phone system, sets the delivery fee and adds an extension for each phone.', 'في **الإعدادات** يربط مدير النظام نظام الهاتف ويحدد رسوم التوصيل ويضيف تحويلة لكل هاتف.'],
  ],
});
H('calls', 'CFO', {
  title: ['Call Centre', 'مركز الاتصال'],
  what: ['How calls are answered and what the phone sells, without customer names or numbers.', 'كيف يُرد على المكالمات وكم يبيع الهاتف، بدون أسماء العملاء أو أرقامهم.'],
  steps: [
    ['Choose the days with **From** and **To**.', 'اختر الأيام من **من** و**إلى**.'],
    ['**By person** and **By branch** compare the call centre’s people and the branches.', '**حسب الشخص** و**حسب الفرع** يقارنان موظفي مركز الاتصال والفروع.'],
  ],
  tips: [
    ['The values are what customers ordered. The sale itself is counted on the till, never twice.', 'القيم هي ما طلبه العملاء. أما المبيعات فتُحسب في نقطة البيع، ولا تُحسب مرتين.'],
  ],
});
H('calls/order', 'CALL_CENTER ADMIN', {
  title: ['Take an order', 'أخذ طلب'],
  what: ['An order taken on the phone and sent to a branch, which types it into its till.', 'طلب يُؤخذ بالهاتف ويُرسل إلى فرع يدخله في نقطة البيع.'],
  steps: [
    ['Fill in the customer’s number, choose pickup or delivery, and choose the branch.', 'أدخل رقم العميل، واختر الاستلام أو التوصيل، ثم اختر الفرع.'],
    ['Find each item in the menu and press **Add**. Choose the size and the add-ons when asked.', 'ابحث عن كل صنف في القائمة واضغط **إضافة**. اختر الحجم والإضافات عند الطلب.'],
    ['Tell the customer the total, then press **Send to the branch**.', 'أخبر العميل بالإجمالي ثم اضغط **إرسال إلى الفرع**.'],
  ],
  tips: [
    ['Prices come from the tills and include VAT.', 'الأسعار من نقاط البيع وتشمل الضريبة.'],
    ['For an order wanted later, choose the day and the time.', 'للطلب المطلوب لاحقًا، اختر اليوم والوقت.'],
  ],
});
H('phone-orders', 'BRANCH', {
  title: ['Phone Orders', 'طلبات الهاتف'],
  what: ['Orders the call centre took for your branch. You type each one into the till.', 'طلبات أخذها مركز الاتصال لفرعك. تدخل كل طلب في نقطة البيع.'],
  steps: [
    ['Type the order into the till, with its sizes, add-ons and notes.', 'أدخل الطلب في نقطة البيع بأحجامه وإضافاته وملاحظاته.'],
    ['Press **It is in the till**. You can write the order’s number on the till.', 'اضغط **تم إدخاله في نقطة البيع**. يمكنك كتابة رقم الطلب في نقطة البيع.'],
    ['If you cannot make it, press **We cannot make it** and write why. The call centre is told at once.', 'إذا لم تستطع تحضيره، اضغط **لا نستطيع تحضيره** واكتب السبب. يُبلغ مركز الاتصال فورًا.'],
  ],
  tips: [
    ['Answer within 5 minutes: after that you get a reminder.', 'رد خلال 5 دقائق: بعدها يصلك تذكير.'],
    ['A customer’s number and address are hidden after the day of the order, or after the day it is wanted.', 'يُخفى رقم العميل وعنوانه بعد يوم الطلب، أو بعد اليوم المطلوب فيه.'],
  ],
});
