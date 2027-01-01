// Help content — warehouse manager (WAREHOUSE_MANAGER) and factory / central-kitchen manager (FACTORY),
// plus the read-only views of some of these screens for the accountant, the CFO and the administrator.
// Entries for FACTORY come before WAREHOUSE_MANAGER entries of the same screen.

// ───────────────────────── your day ─────────────────────────
H('_intro', 'WAREHOUSE_MANAGER', {
  title: ['Warehouse manager — how your day works', 'مدير المستودع — كيف يسير يومك'],
  what: ['You accept branch orders, send them out with drivers, receive supplier goods and keep the warehouse stock right.', 'تقبل طلبات الفروع، وترسلها مع السائقين، وتستلم بضائع الموردين، وتحافظ على صحة مخزون المستودع.'],
  steps: [
    ['Start on **Overview** (in **My Day**) to see what needs you today.', 'ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما يحتاج عملك اليوم.'],
    ['In **Daily Orders**, review each submitted order and accept or reject it.', 'في **الطلبات اليومية** راجع كل طلب مُرسل، ثم اقبله أو ارفضه.'],
    ['In **Drivers & Picking**, put each section in a car (frozen and chicken in one, dry and drinks in another), for warehouse and factory orders alike, then print the sheets.', 'في **السائقون والتجهيز** ضع كل قسم في سيارة (المجمدات والدجاج في واحدة، والجافة والمشروبات في أخرى)، لطلبات المستودع والمصنع معًا، ثم اطبع الأوراق.'],
    ['Order from suppliers in **Purchase Orders**.', 'اطلب من الموردين في **أوامر الشراء**.'],
    ['Record arriving goods with **Receive delivery**, or in **Supplier Receiving**.', 'سجّل البضائع الواصلة من **استلام التوريد** أو في **استلام الموردين**.'],
    ['Daily, use **Stock Count**, **Expiry Dates** and **Write-offs & Returns**.', 'يوميًا استخدم **جرد المخزون** و**تواريخ الانتهاء** و**الشطب والمرتجعات**.'],
    ['Give drivers tasks and follow their results in **Drivers**.', 'أعطِ السائقين مهامًا وتابع نتائجهم في **السائقون**.'],
    ['Each week, review **Losses**, **Branch Stock** and **Accepted Report**.', 'كل أسبوع راجع **الفاقد** و**مخزون الفروع** و**تقرير المقبول**.'],
  ],
  tips: [
    ['Use **Messages**, **Calendar** and **Maintenance** to work with other teams.', 'استخدم **الرسائل** و**التقويم** و**الصيانة** للتنسيق مع الفرق الأخرى.'],
    ['Nothing dated in a month closed by accounts can be changed.', 'لا يمكن تغيير أي شيء بتاريخ شهر أقفلته الحسابات.'],
  ],
});

H('_intro', 'FACTORY', {
  title: ['Factory manager — how your day works', 'مدير المصنع — كيف يسير يومك'],
  what: ['You plan and record production, buy raw material, and accept and send out the branches’ factory orders.', 'تخطط للإنتاج وتسجّله، وتشتري المواد الخام، وتقبل طلبات الفروع من المصنع وترسلها.'],
  steps: [
    ['Start on **Overview** (in **My Day**) to see what needs you today.', 'ابدأ من **نظرة عامة** (ضمن **يومي**) لترى ما يحتاج عملك اليوم.'],
    ['Open **Production Plan** to see what to make tomorrow.', 'افتح **خطة الإنتاج** لترى ما يجب إنتاجه للغد.'],
    ['Buy raw material in **Purchase Orders**, or record direct buys in **Purchases**.', 'اشترِ المواد الخام من **أوامر الشراء**، أو سجّل المشتريات المباشرة في **المشتريات**.'],
    ['After each batch, record it in **Production** and print its **Labels**.', 'بعد كل دفعة سجّلها في **الإنتاج** واطبع **الملصقات** الخاصة بها.'],
    ['In **Daily Orders**, review and accept the branch orders.', 'في **الطلبات اليومية** راجع طلبات الفروع واقبلها.'],
    ['The warehouse manager chooses the cars. In **Drivers & Picking**, see what each car takes from the factory and **Mark loaded** when it leaves.', 'مدير المستودع يختار السيارات. في **السائقون والتجهيز** شاهد ما تأخذه كل سيارة من المصنع واضغط **تسجيل التحميل** عند مغادرتها.'],
    ['Daily, use **Stock Count**, **Expiry Dates** and **Write-offs & Returns**.', 'يوميًا استخدم **جرد المخزون** و**تواريخ الانتهاء** و**الشطب والمرتجعات**.'],
    ['Each week, check **Yield Check** and keep **Recipes** up to date.', 'كل أسبوع راجع **فحص الإنتاجية** وحدّث **الوصفات**.'],
  ],
  tips: [
    ['Use **Messages**, **Calendar** and **Maintenance** to work with other teams.', 'استخدم **الرسائل** و**التقويم** و**الصيانة** للتنسيق مع الفرق الأخرى.'],
    ['Drivers are added and tracked by the warehouse manager.', 'إضافة السائقين ومتابعتهم من مهام مدير المستودع.'],
  ],
});

// ───────────────────────── home & orders ─────────────────────────
H('home', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Overview', 'نظرة عامة'],
  what: ['Your daily overview of branch orders, stock alerts and receiving differences.', 'نظرة يومية على طلبات الفروع وتنبيهات المخزون وفروقات الاستلام.'],
  steps: [
    ['Tap **Review orders** to see the orders waiting for your approval.', 'اضغط **مراجعة الطلبات** لترى الطلبات التي تنتظر موافقتك.'],
    ['Tap a tile to open its list, for example **Need a driver**, **Items to reorder** or **Expired or expiring this week**.', 'اضغط على أي مربع لفتح قائمته، مثل **تحتاج سائقًا** و**أصناف لإعادة الطلب** و**منتهي أو ينتهي هذا الأسبوع**.', '.tiles'],
    ['**Branches not ordered today** shows which branches have not ordered yet.', '**فروع لم تطلب اليوم** يبيّن الفروع التي لم تطلب بعد.'],
    ['**Stock alerts** lists items that are out, at their reorder level, or requested beyond stock; tap a row for the item’s history.', '**تنبيهات المخزون** تعرض الأصناف النافدة، أو التي بلغت حد إعادة الطلب، أو المطلوب منها أكثر من المخزون؛ اضغط على السطر لرؤية حركة الصنف.'],
    ['**Set reorder levels** opens Inventory.', '**تحديد حدود إعادة الطلب** يفتح المخزون.'],
    ['**Short items without a reason** and **Returns from branches to confirm** open the Short Deliveries and Branch Returns pages.', '**نواقص بلا سبب** و**مرتجعات من الفروع بانتظار التأكيد** يفتحان صفحتي النواقص في التوصيل ومرتجعات الفروع.'],
    ['**Receiving differences** shows what branches received in a different quantity in the last 14 days; tap a row to open the order.', '**فروقات الاستلام** تعرض ما استلمته الفروع بكمية مختلفة خلال آخر 14 يومًا؛ اضغط على السطر لفتح الطلب.'],
  ],
  tips: [
    ['The screen updates itself when something changes, unless you are typing.', 'تتحدث الشاشة تلقائيًا عند حدوث تغيير، إلا إذا كنت تكتب.'],
  ],
});

H('orders', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Daily Orders', 'الطلبات اليومية'],
  what: ['All branch orders sent to your warehouse or factory. Open them to accept or reject.', 'كل طلبات الفروع المرسلة إلى مستودعك أو مصنعك. افتحها لقبولها أو رفضها.'],
  steps: [
    ['Choose the **Date**, **Branch** and **Status**; the list changes at once.', 'اختر **التاريخ** و**الفرع** و**الحالة**؛ تتغير القائمة فورًا.', '#f-date'],
    ['Tap **Any date** to see orders of every day.', 'اضغط **أي تاريخ** لرؤية طلبات كل الأيام.', '#f-any'],
    ['Choose **Received with differences** to find orders a branch received in a different quantity.', 'اختر **مُستلم مع فروقات** لتجد الطلبات التي استلمها الفرع بكمية مختلفة.', '#f-status'],
    ['Tap an order (submitted ones show **Review**), adjust the accepted quantities, then **Accept & finalize** or **Reject order**.', 'اضغط على الطلب (المرسل منها يظهر عليه **مراجعة**)، وعدّل الكميات المقبولة، ثم **قبول واعتماد** أو **رفض الطلب**.'],
    ['For one date with no branch or status chosen, a line at the bottom lists the branches that have not ordered.', 'عند اختيار تاريخ واحد دون فرع أو حالة، يظهر في الأسفل سطر بالفروع التي لم تطلب.'],
  ],
  tips: [
    ['Accepting takes the quantities out of stock; you are warned if stock would go below zero.', 'القبول يخصم الكميات من المخزون، ويظهر لك تنبيه إذا كان المخزون سينزل تحت الصفر.'],
    ['Accepted quantities can be changed until the order is dispatched.', 'يمكن تعديل الكميات المقبولة حتى يتم إرسال الطلب.'],
    ['Rejecting needs a reason, which the branch sees.', 'الرفض يحتاج سببًا يراه الفرع.'],
    ['The bell tells you at once when a branch sends an order, and again if it is still waiting after 2 hours. An **Urgent** order is a second order for the same day, with the branch’s reason; accept or reject it like any other.', 'يخبرك الجرس فور إرسال فرع لطلب، ومرة أخرى إذا بقي بانتظارك بعد ساعتين. الطلب **العاجل** طلب ثانٍ لليوم نفسه مع سبب الفرع؛ اقبله أو ارفضه كأي طلب.'],
  ],
});

H('short-deliveries', 'WAREHOUSE_MANAGER', {
  title: ['Short Deliveries', 'النواقص في التوصيل'],
  what: ['Items a branch received less of than you sent. Each one needs a reason, so that losses can be followed.', 'أصناف استلم الفرع منها أقل مما أرسلت. كل صنف يحتاج سببًا حتى تُتابَع الخسائر.'],
  steps: [
    ['For each item, choose the **Reason**: **Loading mistake**, **Driver**, **Damaged** or **Counting mistake**, add a **Note** if useful, and press **Save the reasons**.', 'لكل صنف اختر **السبب**: **خطأ في التحميل** أو **السائق** أو **تالف** أو **خطأ في العدّ**، وأضف **ملاحظة** إن لزم، واضغط **حفظ الأسباب**.', '.card'],
    ['Press **Open the order** to see the receiving and its photos.', 'اضغط **فتح الطلب** لرؤية الاستلام وصوره.'],
    ['The table below shows the reasons of the last 90 days; **Change** corrects one.', 'يعرض الجدول أدناه أسباب آخر 90 يومًا، و**تغيير** يصحح أحدها.'],
  ],
  tips: [
    ['**Loading mistake** and **Driver** cost your warehouse or factory in the books; **Damaged**, **Counting mistake** and items without a reason cost the branch.', '**خطأ في التحميل** و**السائق** يتحمل تكلفتهما مستودعك أو مصنعك في الدفاتر؛ أما **تالف** و**خطأ في العدّ** والأصناف بلا سبب فيتحملها الفرع.'],
    ['The bell tells you when a branch confirms a short delivery, and reminds you each morning while items are still without a reason.', 'يخبرك الجرس عندما يؤكد فرع استلامًا ناقصًا، ويذكّرك كل صباح ما دامت هناك أصناف بلا سبب.'],
  ],
});

H('returns', 'WAREHOUSE_MANAGER', {
  title: ['Branch Returns', 'مرتجعات الفروع'],
  what: ['Goods a branch sends back to you with a reason and photos. Confirm what arrives, and it goes back into stock.', 'بضاعة يعيدها فرع إليك مع السبب والصور. أكد ما يصل فيعود إلى المخزون.'],
  steps: [
    ['When the goods arrive, press **Arrived**, correct the quantities if less came, and **Confirm**.', 'عند وصول البضاعة اضغط **وصل**، وصحح الكميات إن وصل أقل، ثم **تأكيد**.', '.card'],
    ['Press **Refuse** with a reason if the goods did not come or cannot be taken back; nothing goes into stock.', 'اضغط **رفض** مع السبب إذا لم تصل البضاعة أو لا يمكن قبولها؛ لا يدخل شيء إلى المخزون.'],
  ],
  tips: [
    ['What you confirm is recorded as a stock adjustment of kind **Branch return**, and the branch is told. A return for the reason **Damaged** is written off at once, so it never counts as usable stock.', 'ما تؤكده يُسجَّل تسوية مخزون من نوع **مرتجع فرع**، ويُبلَّغ الفرع. المرتجع بسبب **تالف** يُشطب فورًا فلا يُحسب مخزونًا صالحًا.'],
  ],
});

// ───────────────────────── drivers & picking ─────────────────────────
H('picking', 'FACTORY', {
  title: ['Drivers & Picking', 'السائقون والتجهيز'],
  what: ['What each car takes from the factory on one day. The warehouse manager chooses the cars.', 'ما تأخذه كل سيارة من المصنع في يوم واحد. مدير المستودع هو من يختار السيارات.'],
  steps: [
    ['Choose the day in the date box.', 'اختر اليوم من خانة التاريخ.', '#pdate'],
    ['Each car’s card shows **Load at the factory** with the total per item, then its stops with the factory sections for each branch.', 'تعرض بطاقة كل سيارة **التحميل من المصنع** مع الإجمالي لكل صنف، ثم توقفاتها مع أقسام المصنع لكل فرع.', '.board'],
    ['Tap **Print sheet** or **Print all** to prepare the goods.', 'اضغط **طباعة الورقة** أو **طباعة الكل** لتجهيز البضاعة.', '#print-all'],
    ['When the car leaves, tap **Mark loaded**; its factory sections are then on the way.', 'عند مغادرة السيارة اضغط **تسجيل التحميل**؛ فتصبح أقسام المصنع فيها في الطريق.'],
  ],
  tips: [
    ['The driver’s **Loaded** button at the factory does the same.', 'زر **تم التحميل** لدى السائق في المصنع يقوم بالشيء نفسه.'],
  ],
});

H('picking', 'WAREHOUSE_MANAGER', {
  title: ['Drivers & Picking', 'السائقون والتجهيز'],
  what: ['Accepted warehouse and factory orders for one day, loaded by section: one car can carry frozen and chicken, another dry items and drinks.', 'طلبات المستودع والمصنع المقبولة ليوم واحد، تُحمّل حسب القسم: سيارة تحمل المجمدات والدجاج، وأخرى الجافة والمشروبات.'],
  steps: [
    ['Choose the day in the date box.', 'اختر اليوم من خانة التاريخ.', '#pdate'],
    ['In **Sections → cars**, choose a car for each section; it puts that section of every branch in that car (saved at once). Or tap **Apply usual cars**.', 'في **الأقسام ← السيارات** اختر سيارة لكل قسم؛ فيوضع هذا القسم لكل الفروع في تلك السيارة (يُحفظ فورًا). أو اضغط **تطبيق السيارات المعتادة**.', '#defaults'],
    ['Under **Needs a car**, or in a car’s card, move one branch’s section to another car, or change the stop number.', 'في **تحتاج سيارة** أو في بطاقة السيارة انقل قسم فرع واحد إلى سيارة أخرى، أو غيّر رقم المحطة.', '.board'],
    ['Each car’s card shows what to load at the warehouse and at the factory, then one stop per branch. Tap **Print sheet** or **Print all**.', 'تعرض بطاقة كل سيارة ما يُحمّل من المستودع ومن المصنع، ثم توقفًا واحدًا لكل فرع. اضغط **طباعة الورقة** أو **طباعة الكل**.', '#print-all'],
    ['When the car is loaded, tap **Mark loaded**. An order is on its way once all its sections are loaded; the branch can then receive.', 'عند انتهاء التحميل اضغط **تسجيل التحميل**. يصبح الطلب في الطريق عندما تُحمّل كل أقسامه؛ وبعدها يستطيع الفرع الاستلام.'],
    ['In **Usual cars & routes**, set each section’s usual car, each branch’s usual driver and **Stop #**, or add a driver.', 'في **السيارات والمسارات المعتادة** حدّد السيارة المعتادة لكل قسم، والسائق المعتاد و**رقم المحطة** لكل فرع، أو أضف سائقًا.'],
  ],
  tips: [
    ['A section with no usual car goes with the branch’s usual driver.', 'القسم الذي ليس له سيارة معتادة يذهب مع سائق الفرع المعتاد.'],
    ['Once a section is loaded its quantities are locked; the other sections of the order can still change.', 'بعد تحميل قسم تُقفل كمياته؛ أما بقية أقسام الطلب فيمكن تغييرها.'],
  ],
});

H('drivers', 'WAREHOUSE_MANAGER', {
  title: ['Drivers', 'السائقون'],
  what: ['How each driver is doing: deliveries, receiving differences and tasks. You also add new drivers here.', 'أداء كل سائق: التوصيلات وفروقات الاستلام والمهام. ومن هنا تضيف سائقًا جديدًا.'],
  steps: [
    ['Choose **From** and **To**, then tap **Update**. The last 30 days are shown at first.', 'اختر **من** و**إلى** ثم اضغط **تحديث**. تظهر آخر 30 يومًا في البداية.', '#df'],
    ['Read each row: stops, delivered, **Orders with differences**, **Units short**, **Tasks done**, open and overdue tasks, and **Avg task time**.', 'اقرأ كل سطر: المحطات، والمُوصل، و**طلبات بها فروقات**، و**الوحدات الناقصة**، و**المهام المنجزة**، والمهام المفتوحة والمتأخرة، و**متوسط وقت المهمة**.'],
    ['Tap a driver to open his page, give him a task or change his details.', 'اضغط على السائق لفتح صفحته، أو إعطائه مهمة، أو تعديل بياناته.'],
    ['To add a driver, fill in **Name** and **Phone**, and if he needs a login, a **Login username** and **Password**; then tap **Add driver**.', 'لإضافة سائق اكتب **الاسم** و**الجوال**، وإن احتاج دخولًا للنظام فاكتب **اسم المستخدم للدخول** و**كلمة المرور**، ثم اضغط **إضافة سائق**.', '#nd'],
  ],
  tips: [
    ['A new driver with a login must choose his own password the first time he signs in.', 'السائق الجديد الذي له دخول يجب أن يختار كلمة مروره عند أول تسجيل دخول.'],
    ['Differences are what branches reported when they received the order.', 'الفروقات هي ما أبلغت عنه الفروع عند استلام الطلب.'],
  ],
});

H('drivers/:id', 'WAREHOUSE_MANAGER', {
  title: ['Driver page', 'صفحة السائق'],
  what: ['One driver’s results for the last 30 days, his tasks and his deliveries.', 'نتائج سائق واحد لآخر 30 يومًا، ومهامه، وتوصيلاته.'],
  steps: [
    ['Read the tiles: stops delivered, receiving differences, units short and tasks.', 'اقرأ المربعات: المحطات المُوصَّلة، وفروقات الاستلام، والوحدات الناقصة، والمهام.'],
    ['Under **Give a task**, type the **Task**, add **Details (optional)** and a **Due date**, then tap **Assign task**.', 'في **إعطاء مهمة** اكتب **المهمة**، وأضف **التفاصيل (اختياري)** و**تاريخ الاستحقاق**، ثم اضغط **إسناد مهمة**.', '#nt'],
    ['The driver sees it in **My Tasks**; when he marks it done, his note shows in **Tasks**.', 'يراها السائق في **مهامي**، وعندما ينجزها تظهر ملاحظته في **المهام**.'],
    ['Tap **Cancel** beside an open task to cancel it.', 'اضغط **إلغاء** بجانب مهمة مفتوحة لإلغائها.'],
    ['In **Driver details**, change the **Name** or **Phone**, or untick **Active**, then tap **Save**.', 'في **بيانات السائق** غيّر **الاسم** أو **الجوال**، أو أزل علامة **نشط**، ثم اضغط **حفظ**.', '#ed'],
    ['In **Deliveries**, tap a row to open that order. **All drivers** goes back.', 'في **التوصيلات** اضغط على السطر لفتح الطلب. و**كل السائقين** للرجوع.'],
  ],
  tips: [
    ['Unticking **Active** also switches off his login and signs him out; an inactive driver cannot be assigned orders.', 'إزالة علامة **نشط** توقف دخوله للنظام وتخرجه منه، ولا يمكن إسناد طلبات لسائق غير نشط.'],
  ],
});

// ───────────────────────── receiving from suppliers ─────────────────────────
H('supplier', 'FACTORY', {
  title: ['Purchases', 'المشتريات'],
  what: ['Record raw chicken and other goods bought without a purchase order. Stock goes up when you confirm.', 'سجّل الدجاج الخام والبضائع الأخرى المشتراة بدون أمر شراء. يزيد المخزون عند التأكيد.'],
  steps: [
    ['Enter the **Supplier**, the **Date received** and, if you have it, the **Supplier invoice no.**', 'أدخل **المورد** و**تاريخ الاستلام**، و**رقم فاتورة المورد** إن وُجد.', '#sup'],
    ['On each line, pick the item and enter the **Quantity received**; **Unit price SAR**, **Expiry date** and **Weight kg** are optional.', 'في كل بند اختر الصنف وأدخل **الكمية المستلمة**؛ و**سعر الوحدة (ريال)** و**تاريخ الانتهاء** و**الوزن كجم** اختيارية.', '#rl'],
    ['**+ Add line** (or Enter in a quantity box) adds an item; **Remove** deletes one.', '**+ إضافة بند** (أو Enter في خانة الكمية) يضيف صنفًا؛ و**إزالة** تحذفه.', '#addl'],
    ['Add a **Note (optional)** if needed.', 'أضف **ملاحظة (اختياري)** عند الحاجة.', '#rnote'],
    ['Write **Why is there no purchase order?** It is required, and the CFO is told.', 'اكتب **لماذا لا يوجد أمر شراء؟** وهو مطلوب، ويُبلَّغ به المدير المالي.', '#rwhy'],
    ['Tap **Confirm receipt**, check, then **Confirm & add to stock**.', 'اضغط **تأكيد الاستلام**، وراجع، ثم **تأكيد وإضافة للمخزون**.', '#rsave'],
    ['The list below shows recent purchases and who recorded them.', 'تعرض القائمة في الأسفل المشتريات الأخيرة ومن سجّلها.'],
  ],
  tips: [
    ['For goods on a purchase order, use **Receive delivery** on that order instead.', 'للبضائع التي لها أمر شراء استخدم **استلام التوريد** في ذلك الأمر بدلًا من هنا.'],
    ['A repeated invoice number shows **Possible duplicate**; **Save anyway** needs a reason.', 'رقم الفاتورة المكرر يظهر معه **تكرار محتمل**؛ و**حفظ على أي حال** يحتاج سببًا.'],
    ['On a phone, the barcode button scans the item.', 'على الجوال، زر الباركود يمسح الصنف.'],
  ],
});

H('supplier', 'WAREHOUSE_MANAGER', {
  title: ['Supplier Receiving', 'استلام الموردين'],
  what: ['Record goods that arrived from a supplier without a purchase order. Stock goes up when you confirm.', 'سجّل البضائع التي وصلت من مورد بدون أمر شراء. يزيد المخزون عند التأكيد.'],
  steps: [
    ['Enter the **Supplier**, the **Date received** and, if you have it, the **Supplier invoice no.**', 'أدخل **المورد** و**تاريخ الاستلام**، و**رقم فاتورة المورد** إن وُجد.', '#sup'],
    ['On each line, pick the item and enter the **Quantity received**; **Unit price SAR** and **Expiry date** are optional.', 'في كل بند اختر الصنف وأدخل **الكمية المستلمة**؛ و**سعر الوحدة (ريال)** و**تاريخ الانتهاء** اختياريان.', '#rl'],
    ['**+ Add line** (or Enter in a quantity box) adds an item; **Remove** deletes one.', '**+ إضافة بند** (أو Enter في خانة الكمية) يضيف صنفًا؛ و**إزالة** تحذفه.', '#addl'],
    ['Add a **Note (optional)** if needed.', 'أضف **ملاحظة (اختياري)** عند الحاجة.', '#rnote'],
    ['Write **Why is there no purchase order?** It is required, and the CFO is told.', 'اكتب **لماذا لا يوجد أمر شراء؟** وهو مطلوب، ويُبلَّغ به المدير المالي.', '#rwhy'],
    ['Tap **Confirm receipt**, check, then **Confirm & add to stock**.', 'اضغط **تأكيد الاستلام**، وراجع، ثم **تأكيد وإضافة للمخزون**.', '#rsave'],
    ['**Recent receipts** below shows what was recorded and by whom.', '**الاستلامات الأخيرة** في الأسفل تعرض ما سُجّل ومن سجّله.'],
  ],
  tips: [
    ['For goods on a purchase order, use **Receive delivery** on that order instead.', 'للبضائع التي لها أمر شراء استخدم **استلام التوريد** في ذلك الأمر بدلًا من هنا.'],
    ['A repeated invoice number shows **Possible duplicate**; **Save anyway** needs a reason.', 'رقم الفاتورة المكرر يظهر معه **تكرار محتمل**؛ و**حفظ على أي حال** يحتاج سببًا.'],
    ['On a phone, the barcode button scans the item.', 'على الجوال، زر الباركود يمسح الصنف.'],
  ],
});

// ───────────────────────── quotation requests ─────────────────────────
H('quotes', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Quotation Requests', 'طلبات عروض الأسعار'],
  what: ['The prices you asked suppliers for on WhatsApp, and what they answered.', 'الأسعار التي طلبتها من الموردين عبر واتساب، وردودهم.'],
  steps: [
    ['Tap **Ask for a quotation** to ask one or more suppliers for a price.', 'اضغط **اطلب عرض سعر** لطلب السعر من مورد أو أكثر.', 'a[href="#/quotes/new"]'],
    ['The **Status** shows whether you are waiting for a price, have one, or already ordered.', 'توضح **الحالة** هل تنتظر السعر أم وصل أم تم الطلب.'],
    ['Tap a request to read the answer and save the price.', 'اضغط على الطلب لقراءة الرد وحفظ السعر.'],
  ],
  tips: [
    ['You can also start from a low item in **Inventory**, **Stock alerts** or **Suggested orders**.', 'يمكنك البدء أيضًا من صنف منخفض في **المخزون** أو **تنبيهات المخزون** أو **طلبات مقترحة**.'],
    ['Nothing is sent to a supplier until you press Send.', 'لا يُرسل شيء إلى أي مورد حتى تضغط إرسال.'],
  ],
});

H('quotes', 'ADMIN', {
  title: ['Quotation Requests', 'طلبات عروض الأسعار'],
  what: ['The prices the warehouse and the factory asked suppliers for. You can read them; the managers send them.', 'الأسعار التي طلبها المستودع والمصنع من الموردين. يمكنك الاطلاع عليها، والمدراء هم من يرسلونها.'],
  steps: [
    ['Tap a request to see the messages and the price.', 'اضغط على الطلب لرؤية الرسائل والسعر.'],
    ['Set who sells each item in **Item suppliers**.', 'حدد من يبيع كل صنف في **موردو الأصناف**.', 'a[href="#/item-suppliers"]'],
  ],
  tips: [
    ['Connect the company number on the **WhatsApp** screen, under **Quotation requests to suppliers**.', 'اربط رقم الشركة في شاشة **واتساب** ضمن **طلبات عروض الأسعار للموردين**.'],
  ],
});

H('quotes/new', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Ask for a quotation', 'اطلب عرض سعر'],
  what: ['Ask suppliers for a price. Each one gets a WhatsApp message with only the items they sell.', 'اطلب السعر من الموردين. تصل إلى كل منهم رسالة واتساب فيها الأصناف التي يبيعها فقط.'],
  steps: [
    ['Pick the items and, if you know it, the **Quantity**.', 'اختر الأصناف، و**الكمية** إن كنت تعرفها.', '#ql'],
    ['Under **Send to**, untick a supplier you do not want to ask.', 'ضمن **إرسال إلى** أزل العلامة عن المورد الذي لا تريد سؤاله.', '#qsup'],
    ['Press **Send on WhatsApp**.', 'اضغط **إرسال عبر واتساب**.', '#qsend'],
  ],
  tips: [
    ['If an item has no supplier, press **Add its supplier** on its line.', 'إذا لم يكن للصنف مورد فاضغط **أضف مورده** في سطره.'],
  ],
});

H('quotes/:id', 'FACTORY WAREHOUSE_MANAGER ADMIN', {
  title: ['Quotation request', 'طلب عرض سعر'],
  what: ['One request: the message, the supplier’s answers and the price.', 'طلب واحد: الرسالة وردود المورد والسعر.'],
  steps: [
    ['While the company WhatsApp is not connected, the manager presses **Open WhatsApp**, sends the text, then presses **I sent it**.', 'ما دام واتساب الشركة غير مربوط، يضغط المدير **فتح واتساب** ويرسل النص ثم يضغط **أرسلتها**.'],
    ['When the price comes, the manager presses **Enter the price** and compares it with the last price paid and other suppliers.', 'عند وصول السعر يضغط المدير **أدخل السعر** ويقارنه بآخر سعر مدفوع وبالموردين الآخرين.'],
    ['**Create purchase order** opens an order with this supplier, items and prices already filled in.', '**إنشاء أمر شراء** يفتح أمرًا معبأ بهذا المورد والأصناف والأسعار.'],
  ],
  tips: [
    ['You can answer the supplier here for 24 hours after their last message; WhatsApp does not allow it later.', 'يمكن الرد على المورد من هنا خلال 24 ساعة من آخر رسالة له؛ وبعدها لا يسمح واتساب بذلك.'],
  ],
});

H('item-suppliers', 'FACTORY WAREHOUSE_MANAGER ADMIN', {
  title: ['Item Suppliers', 'موردو الأصناف'],
  what: ['Who sells each item, and the WhatsApp number to ask for a price.', 'من يبيع كل صنف، ورقم الواتساب لطلب السعر.'],
  steps: [
    ['Press **Add supplier** on an item and enter the name, WhatsApp number and contact person.', 'اضغط **إضافة مورد** عند الصنف وأدخل الاسم ورقم الواتساب والشخص المسؤول.'],
    ['To fill many at once, press **Download Excel**, fill it in and use **Upload Excel**.', 'لتعبئة أصناف كثيرة دفعة واحدة اضغط **تنزيل Excel** وعبّئه ثم استخدم **رفع Excel**.', '#isdown'],
    ['**Supplier numbers** lists every supplier with their number.', '**أرقام الموردين** تعرض كل مورد ورقمه.', '.seg'],
    ['**Supplier scores** shows how each supplier delivered over the last 180 days. Press **Details** to see the orders behind a score.', '**تقييم الموردين** يعرض أداء كل مورد في التوريد خلال آخر 180 يومًا. اضغط **التفاصيل** لمعرفة الأوامر التي بُني عليها التقييم.', '.seg'],
  ],
  tips: [
    ['The score is worked out from your purchase orders, deliveries and returns. Nobody types it. It also shows beside the supplier when you ask for a quotation and compare prices.', 'يُحسب التقييم من أوامر الشراء والتوريدات والمرتجعات، ولا يكتبه أحد. ويظهر أيضًا بجانب المورد عند طلب عرض سعر ومقارنة الأسعار.'],
    ['The first supplier of an item is used for **Suggested orders**.', 'المورد الأول للصنف هو المستخدم في **طلبات مقترحة**.'],
    ['An uploaded file only adds suppliers; it never removes any.', 'الملف المرفوع يضيف الموردين فقط ولا يحذف أحدًا.'],
  ],
});

// ───────────────────────── purchase orders ─────────────────────────
H('po', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Purchase Orders', 'أوامر الشراء'],
  what: ['Your orders to suppliers, from draft to delivery, with suggestions of what to order.', 'طلباتك من الموردين من المسودة حتى التسليم، مع اقتراحات لما يجب طلبه.'],
  steps: [
    ['Tap **New purchase order** to write an order.', 'اضغط **أمر شراء جديد** لكتابة طلب.', 'a[href="#/po/new"]'],
    ['Under **Suggested orders**, see per supplier what is running low, then tap **Create order** to open an order already filled in.', 'في **طلبات مقترحة** ترى لكل مورد ما يقترب من النفاد، ثم اضغط **إنشاء الطلب** لفتح طلب معبأ مسبقًا.'],
    ['Switch between the tabs **Open**, **Delivered** and **Rejected / cancelled**.', 'تنقّل بين التبويبات **مفتوح** و**تم التوصيل** و**مرفوض / ملغى**.', '.seg'],
    ['Tap an order to see it, place it, receive it or print it.', 'اضغط على الطلب لعرضه أو تأكيده أو استلامه أو طباعته.'],
  ],
  tips: [
    ['The bell tells you when the CFO approves or rejects an order that needed approval.', 'يخبرك الجرس عندما يوافق المدير المالي على أمر كان يحتاج موافقة أو يرفضه.'],
    ['Suggestions use the last 28 days of usage, the delivery time and the days of stock to keep, and count what is already on order.', 'تعتمد الاقتراحات على استهلاك آخر 28 يومًا، ومدة التوريد، وعدد أيام المخزون المطلوب، وتحسب ما هو قيد الطلب.'],
    ['The **Delivered** column shows units delivered out of units ordered.', 'عمود **تم التوصيل** يبيّن الوحدات المسلَّمة من الوحدات المطلوبة.'],
  ],
});

H('po', 'ADMIN', {
  title: ['Purchase Orders', 'أوامر الشراء'],
  what: ['Purchase orders from the warehouse and the factory. Large orders wait here for your approval.', 'أوامر الشراء من المستودع والمصنع. الطلبات الكبيرة تنتظر موافقتك هنا.'],
  steps: [
    ['A note at the top says how many orders are waiting for your approval.', 'تظهر في الأعلى ملاحظة بعدد الطلبات التي تنتظر موافقتك.'],
    ['Switch between the tabs **Open**, **Delivered** and **Rejected / cancelled**.', 'تنقّل بين التبويبات **مفتوح** و**تم التوصيل** و**مرفوض / ملغى**.', '.seg'],
    ['Each number shows whether the order is for the warehouse or the factory.', 'يظهر بجانب كل رقم إن كان الطلب للمستودع أو للمصنع.'],
    ['Tap an order marked **Waiting for approval** to open it and approve or reject it.', 'اضغط على طلب عليه **بانتظار الموافقة** لفتحه والموافقة عليه أو رفضه.'],
  ],
  tips: [
    ['The bell tells you when a purchase order waits for your approval.', 'يخبرك الجرس عندما ينتظر أمر شراء موافقتك.'],
    ['Drafts appear only after the manager places them.', 'المسودات لا تظهر إلا بعد أن يؤكدها المدير.'],
  ],
});

H('po', 'ACCOUNTANT CFO', {
  title: ['Purchase Orders', 'أوامر الشراء'],
  what: ['A read-only list of the warehouse and factory orders to suppliers.', 'قائمة للاطلاع فقط على طلبات المستودع والمصنع من الموردين.'],
  steps: [
    ['Switch between the tabs **Open**, **Delivered** and **Rejected / cancelled**.', 'تنقّل بين التبويبات **مفتوح** و**تم التوصيل** و**مرفوض / ملغى**.', '.seg'],
    ['Each number shows whether the order is for the warehouse or the factory.', 'يظهر بجانب كل رقم إن كان الطلب للمستودع أو للمصنع.'],
    ['Tap an order to see its lines, deliveries and supplier receipts.', 'اضغط على الطلب لرؤية بنوده وتوريداته واستلاماته.'],
  ],
  tips: [
    ['The managers create the orders and the CFO approves the large ones (the administrator can too). Drafts are not shown.', 'المدراء ينشئون الطلبات والمدير المالي يوافق على الكبيرة منها (ويستطيع مدير النظام ذلك أيضًا). المسودات لا تظهر.'],
  ],
});

H('po/new', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['New purchase order', 'أمر شراء جديد'],
  what: ['Write an order to one supplier, then save it as a draft or place it.', 'اكتب طلبًا لمورد واحد، ثم احفظه كمسودة أو أكّده.'],
  steps: [
    ['Type or choose the **Supplier** and, if known, the **Expected delivery** date.', 'اكتب أو اختر **المورد**، و**التسليم المتوقع** إن كان معروفًا.', '#psup'],
    ['On each line pick the item and enter the **Quantity**; the **Unit price SAR** fills with the last purchase price and can be changed.', 'في كل بند اختر الصنف وأدخل **الكمية**؛ يُملأ **سعر الوحدة (ريال)** بآخر سعر شراء ويمكن تغييره.', '#pl'],
    ['Tap **+ Add line** for more items; **Remove** deletes a line.', 'اضغط **+ إضافة بند** لأصناف أخرى؛ و**إزالة** تحذف البند.', '#padd'],
    ['Add a **Note to the supplier (optional)**.', 'أضف **ملاحظة للمورد (اختياري)**.', '#pnote'],
    ['Tap **Save draft** to finish it later.', 'اضغط **حفظ كمسودة** لإكماله لاحقًا.', '#psave'],
    ['Tap **Place order**: within the approval limit it is approved at once; above it, it goes to the CFO.', 'اضغط **تأكيد الطلب**: إن كان ضمن حد الموافقة يُعتمد فورًا، وإن تجاوزه يذهب إلى المدير المالي.', '#pplace'],
  ],
  tips: [
    ['The limit counts all orders placed with the same supplier that day, so splitting an order does not avoid approval.', 'الحد يشمل كل الطلبات المؤكدة لنفس المورد في ذلك اليوم، لذلك تقسيم الطلب لا يلغي الحاجة إلى الموافقة.'],
    ['Once placed, the order can no longer be changed.', 'بعد التأكيد لا يمكن تعديل الطلب.'],
  ],
});

H('po/:id/edit', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Edit purchase order', 'تعديل أمر الشراء'],
  what: ['Change a draft order, then save it again or place it. Only drafts can be edited.', 'عدّل طلبًا في حالة مسودة، ثم احفظه مجددًا أو أكّده. المسودات فقط قابلة للتعديل.'],
  steps: [
    ['Check the **Supplier** and the **Expected delivery** date.', 'راجع **المورد** و**التسليم المتوقع**.', '#psup'],
    ['Change items, **Quantity** or **Unit price SAR** on the lines.', 'غيّر الأصناف أو **الكمية** أو **سعر الوحدة (ريال)** في البنود.', '#pl'],
    ['Tap **+ Add line** for more items; **Remove** deletes a line.', 'اضغط **+ إضافة بند** لأصناف أخرى؛ و**إزالة** تحذف البند.', '#padd'],
    ['Update the **Note to the supplier (optional)** if needed.', 'حدّث **ملاحظة للمورد (اختياري)** عند الحاجة.', '#pnote'],
    ['Tap **Save draft** to keep it as a draft, or **Place order** to send it on.', 'اضغط **حفظ كمسودة** لإبقائه مسودة، أو **تأكيد الطلب** لإرساله.', '#pplace'],
    ['Tap **Back** to return to the order without saving.', 'اضغط **رجوع** للعودة إلى الطلب دون حفظ.'],
  ],
  tips: [
    ['Above the approval limit, the order goes to the CFO; within it, it is approved at once.', 'فوق حد الموافقة يذهب الطلب إلى المدير المالي، وضمنه يُعتمد فورًا.'],
    ['Once placed, the order can no longer be changed.', 'بعد التأكيد لا يمكن تعديل الطلب.'],
  ],
});

H('po/:id/receive', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Receive delivery', 'استلام التوريد'],
  what: ['Record what arrived on an approved purchase order. Stock goes up when you confirm.', 'سجّل ما وصل على أمر شراء معتمد. يزيد المخزون عند التأكيد.'],
  steps: [
    ['Set the **Date received**, the **Supplier invoice no.** if you have it, and a **Note (optional)**.', 'حدّد **تاريخ الاستلام**، و**رقم فاتورة المورد** إن وُجد، و**ملاحظة (اختياري)**.', '#rdate'],
    ['**Arrived now** shows what is still to come; change it to what really arrived (0 if nothing).', 'خانة **وصل الآن** تعرض المتبقي؛ غيّرها إلى ما وصل فعلًا (0 إن لم يصل شيء).'],
    ['If the delivery note shows another price, change the **Unit price SAR**.', 'إذا كان سعر سند التسليم مختلفًا فغيّر **سعر الوحدة (ريال)**.'],
    ['Add an **Expiry date** where known (at the factory, also the **Weight kg**).', 'أضف **تاريخ الانتهاء** إن كان معروفًا (وفي المصنع **الوزن كجم** أيضًا).'],
    ['Tap **Confirm receipt**, then **Confirm & add to stock**.', 'اضغط **تأكيد الاستلام** ثم **تأكيد وإضافة للمخزون**.', '#rsave'],
  ],
  tips: [
    ['The bar warns about more than ordered or a price above the order; accounts will see the difference.', 'ينبهك الشريط عند إدخال أكثر من المطلوب أو سعر أعلى من سعر الطلب، وسترى الحسابات هذا الفرق.'],
    ['If not everything came, the order stays **Partly delivered** and you can receive the rest later.', 'إن لم يصل كل شيء يبقى الطلب **تسليم جزئي** ويمكنك استلام الباقي لاحقًا.'],
    ['A repeated invoice number shows **Possible duplicate**; save again only with a reason.', 'رقم الفاتورة المكرر يظهر معه **تكرار محتمل**؛ احفظ مجددًا فقط مع ذكر السبب.'],
  ],
});

H('po/:id', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Purchase order', 'أمر شراء'],
  what: ['One order to a supplier: its lines, what was delivered and what is still to come.', 'طلب واحد من مورد: بنوده، وما سُلِّم، وما هو متبقٍ.'],
  steps: [
    ['While it is a draft, tap **Edit and place** to finish and place it.', 'ما دام مسودة، اضغط **تعديل وتأكيد** لإكماله وتأكيده.'],
    ['Once approved, print it with **Print / PDF** or share it, then tap **Mark as sent to supplier**.', 'بعد اعتماده اطبعه من **طباعة / PDF** أو شاركه، ثم اضغط **تحديد كمُرسل للمورد**.', '[data-a="sent"]'],
    ['When the goods arrive, tap **Receive delivery**.', 'عند وصول البضائع اضغط **استلام التوريد**.'],
    ['Tap **Cancel order** to cancel it; this works only while nothing has been delivered.', 'اضغط **إلغاء الطلب** لإلغائه؛ هذا ممكن فقط ما دام لم يُسلَّم شيء.', '[data-a="cancel"]'],
    ['If part came and the rest will not, tap **Close — rest not coming** and write why.', 'إذا وصل جزء ولن يصل الباقي، اضغط **إغلاق — الباقي لن يصل** واكتب السبب.', '[data-a="close"]'],
    ['**Supplier deliveries** lists each receipt with its supplier invoice number.', '**التوريدات** تعرض كل استلام مع رقم فاتورة المورد.'],
  ],
  tips: [
    ['While **Waiting for approval**, it cannot be received; the CFO must approve it first.', 'ما دام **بانتظار الموافقة** لا يمكن استلامه؛ يجب أن يوافق عليه المدير المالي أولًا.'],
    ['If the CFO rejects it, the reason shows at the top.', 'إذا رفضه المدير المالي يظهر السبب في الأعلى.'],
  ],
});

H('po/:id', 'ADMIN', {
  title: ['Purchase order', 'أمر شراء'],
  what: ['One purchase order. When it waits for your approval, approve or reject it here.', 'أمر شراء واحد. عندما ينتظر موافقتك، وافق عليه أو ارفضه من هنا.'],
  steps: [
    ['Read the note at the top: it says why approval is needed — the total, or the total with other orders to this supplier today, is above the limit.', 'اقرأ الملاحظة في الأعلى: توضح سبب الحاجة للموافقة — الإجمالي، أو الإجمالي مع طلبات أخرى لنفس المورد اليوم، فوق الحد.'],
    ['Check the supplier, the items, the prices and the total.', 'راجع المورد والأصناف والأسعار والإجمالي.'],
    ['Tap **Approve** and confirm; the manager can then send it to the supplier.', 'اضغط **موافقة** وأكّد؛ بعدها يستطيع المدير إرساله للمورد.', '[data-a="approve"]'],
    ['Or tap **Reject** and write the reason; the manager will see it.', 'أو اضغط **رفض** واكتب السبب؛ سيراه المدير.', '[data-a="reject"]'],
    ['Tap **Print / PDF** to print the order.', 'اضغط **طباعة / PDF** لطباعة الطلب.', '[data-a="print"]'],
  ],
  tips: [
    ['The CFO approves or rejects a purchase order above the limit; the administrator can do it too.', 'المدير المالي يوافق على أمر الشراء الذي يتجاوز الحد أو يرفضه، ويستطيع مدير النظام ذلك أيضًا.'],
  ],
});

H('po/:id', 'ACCOUNTANT CFO', {
  title: ['Purchase order', 'أمر شراء'],
  what: ['One purchase order and its deliveries. When an order above the limit waits for approval, the CFO approves or rejects it here.', 'أمر شراء واحد وتوريداته. عندما ينتظر أمر يتجاوز الحد الموافقة، يوافق عليه المدير المالي أو يرفضه من هنا.'],
  steps: [
    ['Check the lines: ordered, unit price, amount, delivered and still to come.', 'راجع البنود: المطلوب، وسعر الوحدة، والمبلغ، والمسلَّم، والمتبقي.'],
    ['In **Supplier deliveries**, tap a receipt to open its supplier invoice.', 'في **التوريدات** اضغط على الاستلام لفتح فاتورة المورد الخاصة به.'],
    ['Tap **Print / PDF** to print the order.', 'اضغط **طباعة / PDF** لطباعة الطلب.', '[data-a="print"]'],
    ['CFO: on an order marked **Waiting for approval**, check the supplier, the items and the total, then tap **Approve** and confirm, or **Reject** with a reason.', 'المدير المالي: على أمر عليه **بانتظار الموافقة**، راجع المورد والأصناف والإجمالي، ثم اضغط **موافقة** وأكّد، أو **رفض** مع ذكر السبب.'],
  ],
  tips: [
    ['The supplier invoice shows where the order, the delivery and the invoice differ.', 'تُظهر فاتورة المورد مواضع الاختلاف بين الطلب والتوريد والفاتورة.'],
  ],
});

// ───────────────────────── write-offs, losses, expiry ─────────────────────────
H('adjust', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Write-offs & Returns', 'الشطب والمرتجعات'],
  what: ['Record stock that leaves or comes back outside normal orders.', 'سجّل المخزون الذي يخرج أو يعود خارج الطلبات العادية.'],
  steps: [
    ['Choose the tab: **Write off**, **Return to supplier** or **Return from branch**.', 'اختر التبويب: **شطب** أو **إرجاع للمورد** أو **مرتجع من فرع**.', '.seg'],
    ['Set the **Date** and the **Reason**; for a return, also choose the **Supplier** or the **Branch**.', 'حدّد **التاريخ** و**السبب**؛ وفي المرتجعات اختر أيضًا **المورد** أو **الفرع**.', '#areason'],
    ['Write a **Note** on what happened (required when the reason is **Other**).', 'اكتب **ملاحظة** عمّا حدث (مطلوبة إذا كان السبب **أخرى**).', '#anote'],
    ['Pick each item and enter the **Quantity**; **+ Add line** adds more.', 'اختر كل صنف وأدخل **الكمية**؛ و**+ إضافة بند** يضيف المزيد.', '#aadd'],
    ['Tap **Confirm**, check the list and confirm.', 'اضغط **تأكيد**، وراجع القائمة، ثم أكّد.', '#asave'],
    ['**Last 30 days** below shows what was recorded.', '**آخر 30 يومًا** في الأسفل تعرض ما سُجّل.'],
  ],
  tips: [
    ['Write-offs and supplier returns take stock out; returns from a branch put it back. Write-offs show in **Losses**.', 'الشطب والإرجاع للمورد يُخرجان المخزون، والمرتجع من فرع يعيده. ويظهر الشطب في **الفاقد**.'],
    ['The date cannot be in the future or in a month closed by accounts. Entries cannot be edited later.', 'لا يمكن أن يكون التاريخ في المستقبل أو في شهر أقفلته الحسابات. ولا يمكن تعديل القيود لاحقًا.'],
  ],
});

// ───────────────────────── goods sold straight to a customer ─────────────────────────
H('direct-sales', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Direct Sales', 'المبيعات المباشرة'],
  what: ['Goods you sell from your stock straight to a customer. You record what is sold; accounts issue the invoice.', 'بضاعة تبيعها من مخزونك إلى العميل مباشرة. أنت تسجّل ما يُباع، والحسابات تصدر الفاتورة.'],
  steps: [
    ['Press **New sale** and record the customer, items and quantities.', 'اضغط **بيع جديد** وسجّل العميل والأصناف والكميات.', 'a[href="#/direct-sales/new"]'],
    ['**Not invoiced yet** shows sales that still need the CFO or accounts. Open one to see what it waits for.', '**لم تصدر فاتورتها** تعرض المبيعات التي تنتظر المدير المالي أو الحسابات. افتح أي بيع لترى ما ينتظره.', '.seg'],
    ['When the sale is invoiced you get a message. Hand over the goods then, not before.', 'عندما تصدر الفاتورة تصلك رسالة. سلّم البضاعة عندها وليس قبلها.'],
  ],
  tips: [
    ['The stock goes down when the invoice is issued, not when you record the sale.', 'ينقص المخزون عند إصدار الفاتورة، وليس عند تسجيل البيع.'],
    ['A sale without an invoice can be withdrawn with a reason.', 'يمكن سحب البيع الذي لم تصدر فاتورته مع ذكر السبب.'],
  ],
});

H('direct-sales/new', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['New sale', 'بيع جديد'],
  what: ['Record what a customer buys from your stock.', 'سجّل ما يشتريه العميل من مخزونك.'],
  steps: [
    ['Choose the **Customer**. If the customer is not in the list, ask accounts to add them.', 'اختر **العميل**. إذا لم يكن في القائمة فاطلب من الحسابات إضافته.', '#ds-cust'],
    ['Pick each item and enter the **Quantity**. The list price is used by itself.', 'اختر كل صنف وأدخل **الكمية**. يُستخدم سعر القائمة تلقائيًا.', '#ds-lines'],
    ['Agreed another price? Type it and say why. The CFO approves the sale first.', 'اتفقت على سعر آخر؟ اكتبه واذكر السبب. يوافق المدير المالي على البيع أولًا.'],
    ['Press **Record sale**.', 'اضغط **تسجيل البيع**.', '#ds-save'],
  ],
  tips: [
    ['You can sell what is in stock less what other waiting sales already need.', 'يمكنك بيع الموجود في المخزون ناقص ما تحتاجه المبيعات الأخرى المنتظرة.'],
  ],
});

H('direct-sales/:id', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['One sale', 'بيع واحد'],
  what: ['What was sold, at what price, and what the sale waits for.', 'ما بيع وبأي سعر، وما الذي ينتظره البيع.'],
  steps: [
    ['Read the note at the top: it says whether the goods can be handed over.', 'اقرأ الملاحظة في الأعلى: تخبرك هل يمكن تسليم البضاعة.'],
    ['Press **Withdraw sale** if the customer changed their mind before the invoice.', 'اضغط **سحب البيع** إذا غيّر العميل رأيه قبل صدور الفاتورة.'],
    ['For a stopped sale, **Record again** opens a new sale with the same items.', 'للبيع المتوقف، يفتح **تسجيل من جديد** بيعًا جديدًا بالأصناف نفسها.'],
  ],
  tips: [],
});

H('losses', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Losses', 'الفاقد'],
  what: ['Stock written off from your warehouse or factory, valued at cost, with returns shown for comparison.', 'المخزون المُتلف في مستودعك أو مصنعك بسعر التكلفة، مع المرتجعات للمقارنة.'],
  steps: [
    ['Choose **From** and **To**, then tap **Show**. This month is shown at first.', 'اختر **من** و**إلى** ثم اضغط **عرض**. يظهر الشهر الحالي في البداية.', '#lf'],
    ['The tiles show the value and units written off, and the value returned to suppliers and from branches.', 'تعرض المربعات قيمة ووحدات المُتلف، وقيمة المرتجعات للموردين ومن الفروع.'],
    ['**By reason** and **By item** show where the losses come from.', '**حسب السبب** و**حسب الصنف** يوضحان مصدر الفاقد.'],
    ['**Short deliveries by reason** shows what arrived short at the branches, its cost, and who pays: the warehouse or factory for loading and driver mistakes, the branch for the rest.', '**النواقص في التوصيل حسب السبب** يعرض ما وصل ناقصًا إلى الفروع وتكلفته ومن يتحملها: المستودع أو المصنع لأخطاء التحميل والسائق، والفرع للباقي.', '#short-costs'],
    ['**Every entry** lists each write-off and return with who recorded it.', '**كل القيود** تعرض كل شطب ومرتجع ومن سجّله.'],
    ['Tap **Excel** to download the list, or **Print / PDF**.', 'اضغط **إكسل** لتنزيل القائمة، أو **طباعة / PDF**.', '[data-xlsx]'],
  ],
  tips: [
    ['Lines without a cost price count as zero; the accountant sets costs under **Item Costs**.', 'البنود التي ليس لها سعر تكلفة تُحسب صفرًا؛ ويحدد المحاسب التكاليف في **تكاليف الأصناف**.'],
    ['To record a loss, use **Write-offs & Returns**.', 'لتسجيل فاقد استخدم **الشطب والمرتجعات**.'],
  ],
});

H('losses', 'ACCOUNTANT CFO ADMIN', {
  title: ['Losses', 'الفاقد'],
  what: ['Stock written off by the warehouse and the factory, valued at cost, with returns shown for comparison. Read-only.', 'المخزون المُتلف في المستودع والمصنع بسعر التكلفة، مع المرتجعات للمقارنة. للاطلاع فقط.'],
  steps: [
    ['Choose **From** and **To**, then tap **Show**. This month is shown at first.', 'اختر **من** و**إلى** ثم اضغط **عرض**. يظهر الشهر الحالي في البداية.', '#lf'],
    ['The tiles show the value and units written off, and the value returned to suppliers and from branches.', 'تعرض المربعات قيمة ووحدات المُتلف، وقيمة المرتجعات للموردين ومن الفروع.'],
    ['**By reason** and **By item** show where the losses come from.', '**حسب السبب** و**حسب الصنف** يوضحان مصدر الفاقد.'],
    ['**Short deliveries by reason** shows what arrived short at the branches, its cost, and who pays: the warehouse or factory for loading and driver mistakes, the branch for the rest.', '**النواقص في التوصيل حسب السبب** يعرض ما وصل ناقصًا إلى الفروع وتكلفته ومن يتحملها: المستودع أو المصنع لأخطاء التحميل والسائق، والفرع للباقي.', '#short-costs'],
    ['**Every entry** shows each line, whether it was the warehouse or the factory, and who recorded it.', '**كل القيود** تعرض كل بند، وهل هو من المستودع أو المصنع، ومن سجّله.'],
    ['Tap **Excel** to download the list, or **Print / PDF**.', 'اضغط **إكسل** لتنزيل القائمة، أو **طباعة / PDF**.', '[data-xlsx]'],
  ],
  tips: [
    ['Lines without a cost price count as zero; the accountant can set them under **Item Costs**.', 'البنود التي ليس لها سعر تكلفة تُحسب صفرًا؛ ويمكن للمحاسب تحديدها في **تكاليف الأصناف**.'],
    ['Only the warehouse and factory managers record write-offs and returns.', 'مدير المستودع ومدير المصنع فقط يسجّلان الشطب والمرتجعات.'],
  ],
});

H('expiry', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Expiry Dates', 'تواريخ الانتهاء'],
  what: ['Stock that has expired or will expire soon, so you use it or write it off first.', 'المخزون المنتهي أو القريب من الانتهاء، لتستخدمه أو تتلفه أولًا.'],
  steps: [
    ['Choose **Next 7 days**, **Next 14 days** or **Next 30 days**.', 'اختر **الأيام 7 القادمة** أو **الأيام 14 القادمة** أو **الأيام 30 القادمة**.', '.seg'],
    ['Expired stock is marked **Expired** and highlighted; the rest shows the time left.', 'المخزون المنتهي عليه **منتهية** ومظلل، والباقي يظهر معه الوقت المتبقي.'],
    ['To remove spoiled stock, tap **Write off stock** and record it.', 'لإزالة المخزون التالف اضغط **شطب مخزون** وسجّله.'],
  ],
  tips: [
    ['Quantities are estimated: the system assumes the oldest stock leaves first.', 'الكميات تقديرية: يفترض النظام أن المخزون الأقدم يخرج أولًا.'],
    ['Goods appear here only if an expiry date was entered when they were received or produced.', 'لا تظهر البضائع هنا إلا إذا أُدخل تاريخ انتهاء عند استلامها أو إنتاجها.'],
  ],
});

H('branch-stock', 'FACTORY WAREHOUSE_MANAGER ACCOUNTANT CFO ADMIN', {
  title: ['Branch Stock', 'مخزون الفروع'],
  what: ['What branches waste, use and pass to each other, from what they record. The administrator and the CFO approve every move of stock between branches here.', 'ما تهدره الفروع وتستهلكه وتتبادله، بحسب ما تسجّله. ومن هنا يوافق مدير النظام والمدير المالي على كل نقل مخزون بين الفروع.'],
  steps: [
    ['On **Branch waste**, choose **From** and **To** and tap **Show**; the total value appears beside it.', 'في **هدر الفروع** اختر **من** و**إلى** واضغط **عرض**؛ يظهر إجمالي القيمة بجانبها.', '#wf'],
    ['Read the waste **By branch**, **By reason** and **By item**; **Every entry** shows each line with its photos.', 'اقرأ الهدر **حسب الفرع** و**حسب السبب** و**حسب الصنف**؛ و**كل القيود** تعرض كل بند مع صوره.'],
    ['On **Branch usage**, choose the branch and tap **Show** to see what it used between its last two stock counts.', 'في **استهلاك الفروع** اختر الفرع واضغط **عرض** لترى ما استهلكه بين آخر جردين.', '#uf'],
    ['Compare **Used** with **Expected from sales** (portions sold × the menu recipes). **Difference** in red means more was used than the sales explain; the note under the table says how many portions sold have no recipe yet.', 'قارن **المستخدم** مع **المتوقع من المبيعات** (الحصص المباعة × وصفات القائمة). **الفرق** بالأحمر يعني استهلاكًا أكثر مما تفسره المبيعات، والملاحظة أسفل الجدول تذكر عدد الحصص المباعة التي ليس لها وصفة بعد.'],
    ['For an earlier period, choose a count in **Up to the count of**.', 'لفترة سابقة اختر جردًا من **حتى جرد يوم**.'],
    ['On **Transfers**, requests **Waiting for approval** come first: **Approve** (choose the sending branch when the branch only asked for stock, and lower a quantity if needed) or **Refuse** with a reason.', 'في **التحويلات** تأتي الطلبات **بانتظار الموافقة** أولًا: **موافقة** (اختر الفرع المرسل عندما يطلب الفرع مخزونًا فقط، وخفّض الكمية عند الحاجة) أو **رفض** مع السبب.'],
    ['Beside each branch you see the most it can have of the item, from its last count and what came in and went out since.', 'بجانب كل فرع ترى أقصى ما يمكن أن يكون لديه من الصنف، بحسب آخر جرد وما دخل وخرج منذ ذلك.'],
    ['Below, every transfer shows what was sent, what arrived, what came back and what was lost. A loss is booked to the sending branch.', 'في الأسفل يعرض كل تحويل ما أُرسل وما وصل وما رجع وما فُقد. ويُقيَّد المفقود على الفرع المرسل.'],
  ],
  tips: [
    ['**Returns** lists what branches sent back and what arrived. **Monthly counts** shows, for a month, which branches counted their stock and which did not; the warehouse manager and the administrator are told on the 1st.', '**المرتجعات** تعرض ما أعادته الفروع وما وصل. **الجرد الشهري** يبيّن لشهر معيّن أي الفروع جردت مخزونها وأيها لم تجرد؛ ويُبلَّغ مدير المستودع والمسؤول في اليوم الأول.'],
    ['Usage needs two saved counts and covers only items counted both times. A negative figure usually means a wrong count or receipt.', 'الاستهلاك يحتاج جردين محفوظين ويشمل فقط الأصناف المجرودة في المرتين. والرقم السالب يعني غالبًا خطأ في الجرد أو الاستلام.'],
    ['Values are at cost.', 'القيم بسعر التكلفة.'],
  ],
});

// ───────────────────────── factory: production ─────────────────────────
H('production', 'FACTORY', {
  title: ['Production', 'الإنتاج'],
  what: ['Record one batch: the raw material used and the products made. Stock updates when you confirm.', 'سجّل دفعة واحدة: المواد الخام المستخدمة والمنتجات المصنوعة. يُحدَّث المخزون عند التأكيد.'],
  steps: [
    ['Set the **Production date**, and optionally a note and the expiry date of what is produced.', 'حدّد **تاريخ الإنتاج**، ويمكنك إضافة ملاحظة وتاريخ انتهاء المنتَج.', '#pdate'],
    ['Under **Used**, enter the raw items used (and **Kg**); leave others empty.', 'في **المستخدم** أدخل المواد الخام المستخدمة (و**كجم**)، واترك الباقي فارغًا.', '#in'],
    ['Under **Produced**, pick each product and enter its quantity and kg; **+ Add item produced** adds a line.', 'في **منتَج** اختر كل منتج وأدخل كميته ووزنه؛ و**+ إضافة صنف منتَج** يضيف بندًا.', '#out'],
    ['**+ Add item used** adds another raw item; **Remove** deletes a line.', '**+ إضافة صنف مستخدم** يضيف مادة أخرى؛ و**إزالة** تحذف البند.'],
    ['The bottom bar compares with the recipes; red means over 5% more.', 'يقارن الشريط السفلي بالوصفات؛ الأحمر يعني زيادة تتجاوز 5%.'],
    ['Tap **Confirm production**, check, then **Confirm & update stock**.', 'اضغط **تأكيد الإنتاج**، وراجع، ثم **تأكيد وتحديث المخزون**.', '#psave'],
    ['In **Recent production**, tap **Labels** to print a batch’s labels.', 'في **الإنتاج الأخير** اضغط **الملصقات** لطباعة ملصقات الدفعة.'],
  ],
  tips: [
    ['Enter kg on both sides to get the yield by weight in **Yield Check**.', 'أدخل الوزن في الجهتين لتحصل على المردود بالوزن في **فحص الإنتاجية**.'],
    ['The expiry date is printed on the batch labels.', 'يُطبع تاريخ الانتهاء على ملصقات الدفعة.'],
  ],
});

H('plan', 'FACTORY', {
  title: ['Production Plan', 'خطة الإنتاج'],
  what: ['What to produce for a day and the raw material needed, from branch orders, the usual weekday quantities and your stock.', 'ما يجب إنتاجه ليوم ما والمواد الخام اللازمة، من طلبات الفروع والكميات المعتادة لذلك اليوم ومخزونك.'],
  steps: [
    ['Choose the day in the date box; the plan opens on tomorrow.', 'اختر اليوم من خانة التاريخ؛ تفتح الخطة على يوم الغد.', '#pdate'],
    ['In the products table, **To produce** is what to make, next to the orders, **Usual** and **In stock**.', 'في جدول المنتجات **للإنتاج** هو ما يجب صنعه، بجانب الطلبات و**المعتاد** و**في المخزون**.'],
    ['Under **Raw material needed**, **Short** is what you must buy first.', 'في **المواد الخام المطلوبة** يبيّن **النقص** ما يجب شراؤه أولًا.'],
    ['If a warning says some products have no recipe, tap **Set recipes**.', 'إذا ظهر تنبيه بأن بعض المنتجات بلا وصفة، اضغط **حدد الوصفات**.'],
    ['Tap **Print / PDF** for the kitchen, and **Record production** when the batch is done.', 'اضغط **طباعة / PDF** للمطبخ، و**تسجيل الإنتاج** عند انتهاء الدفعة.', '#pprint'],
  ],
  tips: [
    ['**Usual** is the average of up to the last 4 same weekdays. Stock here already has accepted orders taken out.', '**المعتاد** هو متوسط آخر 4 أيام مماثلة من الأسبوع كحد أقصى. والمخزون هنا مخصوم منه الطلبات المقبولة.'],
  ],
});

H('recipes', 'FACTORY', {
  title: ['Recipes', 'الوصفات'],
  what: ['What one unit of each product should take. Recipes are used to check every batch and to plan production.', 'ما تحتاجه الوحدة الواحدة من كل منتج. تُستخدم الوصفات لفحص كل دفعة ولتخطيط الإنتاج.'],
  steps: [
    ['Each product shows what one unit takes, or **No recipe yet**.', 'يظهر لكل منتج ما تحتاجه الوحدة الواحدة، أو **لا توجد وصفة بعد**.'],
    ['Tap **Edit** or **Set recipe** to change a product’s recipe.', 'اضغط **تعديل** أو **تحديد الوصفة** لتغيير وصفة المنتج.'],
    ['A warning at the top counts the products without a recipe.', 'يظهر تنبيه في الأعلى بعدد المنتجات التي ليس لها وصفة.'],
    ['**Menu items** shows what one portion of each menu item takes from stock. You can read it; the administrator and the CFO type it.', '**أصناف القائمة** تعرض ما تحتاجه الحصة الواحدة من كل صنف في القائمة من المخزون. يمكنك الاطلاع عليها؛ ويكتبها مدير النظام والمدير المالي.', '.seg'],
  ],
  tips: [
    ['If one raw item makes 4 units, the recipe is 0.25 of that raw item.', 'إذا كانت المادة الخام الواحدة تُنتج 4 وحدات، فالوصفة 0.25 من تلك المادة.'],
    ['Batches of products without a recipe cannot be checked, and the plan cannot count their raw material.', 'لا يمكن فحص دفعات المنتجات التي بلا وصفة، ولا تستطيع الخطة حساب موادها الخام.'],
  ],
});

H('recipes', 'ACCOUNTANT CFO ADMIN', {
  title: ['Recipes', 'الوصفات'],
  what: ['What one unit of each factory product should take, and what one portion of each menu item takes from stock. Only the factory manager changes the factory recipes; the administrator and the CFO type the menu recipes.', 'ما تحتاجه الوحدة الواحدة من كل منتج في المصنع، وما تحتاجه الحصة الواحدة من كل صنف في القائمة من المخزون. مدير المصنع وحده يغيّر وصفات المصنع؛ ومدير النظام والمدير المالي يكتبان وصفات القائمة.'],
  steps: [
    ['Each product shows what one unit takes, or **No recipe yet**.', 'يظهر لكل منتج ما تحتاجه الوحدة الواحدة، أو **لا توجد وصفة بعد**.'],
    ['A warning at the top counts the products without a recipe.', 'يظهر تنبيه في الأعلى بعدد المنتجات التي ليس لها وصفة.'],
    ['Compare batches with these recipes in **Yield Check**.', 'قارن الدفعات بهذه الوصفات في **فحص الإنتاجية**.'],
    ['**Menu items** lists every menu item and size from the till with its price and what one portion takes. Search by menu item or ingredient, or tick **Only menu items without a recipe**.', '**أصناف القائمة** تعرض كل صنف وحجم من قائمة نقطة البيع مع سعره وما تحتاجه الحصة الواحدة. ابحث باسم الصنف أو المكوّن، أو فعّل **أصناف القائمة بدون وصفة فقط**.', '.seg'],
    ['The administrator and the CFO tap **Set recipe** or **Edit** on a menu item. **Version** shows every earlier recipe and who saved it.', 'يضغط مدير النظام والمدير المالي **تحديد الوصفة** أو **تعديل** عند صنف القائمة. و**الإصدار** يعرض كل وصفة سابقة ومن حفظها.'],
  ],
  tips: [
    ['Batches of products without a recipe cannot be checked.', 'لا يمكن فحص دفعات المنتجات التي ليس لها وصفة.'],
    ['Menu recipe quantities are in the ingredient’s own stock unit: 0.15 of an item stocked by the kilogram means 150 grams.', 'كميات وصفات القائمة بوحدة تخزين المكوّن نفسه: 0.15 من صنف يُخزَّن بالكيلوجرام تعني 150 جرامًا.'],
  ],
});

H('recipes/menu', 'CFO ADMIN', {
  title: ['Menu recipe', 'وصفة صنف القائمة'],
  what: ['Set what ONE portion of this menu item (and size) takes from stock.', 'حدّد ما تحتاجه حصة واحدة من هذا الصنف (والحجم) من المخزون.'],
  steps: [
    ['On each line, choose the **Ingredient** and type the **Quantity for one portion**, in the ingredient’s own stock unit (shown in brackets).', 'في كل بند اختر **المكوّن** واكتب **الكمية للحصة الواحدة** بوحدة تخزين المكوّن نفسه (تظهر بين قوسين).', '#rc'],
    ['Tap **+ Add ingredient** for another line; **Remove** deletes one.', 'اضغط **+ إضافة مكوّن** لبند آخر؛ و**إزالة** تحذف البند.', '#radd'],
    ['Tap **Save recipe**.', 'اضغط **حفظ الوصفة**.', '#rsave'],
    ['Tap **Back** to return to the menu items.', 'اضغط **رجوع** للعودة إلى أصناف القائمة.'],
  ],
  tips: [
    ['Quantities must be above 0, with up to 4 decimals: 0.15 of an item stocked by the kilogram means 150 grams.', 'يجب أن تكون الكميات أكبر من صفر، وبأربع خانات عشرية كحد أقصى: 0.15 من صنف يُخزَّن بالكيلوجرام تعني 150 جرامًا.'],
    ['Each size of a menu item has its own recipe.', 'لكل حجم من الصنف وصفته الخاصة.'],
    ['Every save is kept as a version, so earlier days keep the recipe they had.', 'كل حفظ يبقى كإصدار، فتحتفظ الأيام السابقة بالوصفة التي كانت لها.'],
  ],
});

H('recipes/:id', 'FACTORY', {
  title: ['Recipe', 'الوصفة'],
  what: ['Set what ONE unit of this product takes.', 'حدّد ما تحتاجه وحدة واحدة من هذا المنتج.'],
  steps: [
    ['On each line, choose the **Ingredient** and type the **Quantity for one unit**; decimals are fine (0.25 means a quarter).', 'في كل بند اختر **المكوّن** واكتب **الكمية للوحدة الواحدة**؛ الكسور مقبولة (0.25 تعني الربع).', '#rc'],
    ['Tap **+ Add ingredient** for another line; **Remove** deletes one.', 'اضغط **+ إضافة مكوّن** لبند آخر؛ و**إزالة** تحذف البند.', '#radd'],
    ['Tap **Save recipe**.', 'اضغط **حفظ الوصفة**.', '#rsave'],
    ['Tap **Back** to return to the recipe list.', 'اضغط **رجوع** للعودة إلى قائمة الوصفات.'],
  ],
  tips: [
    ['Quantities must be above 0, with up to 3 decimals.', 'يجب أن تكون الكميات أكبر من صفر، وبثلاث خانات عشرية كحد أقصى.'],
    ['Saving with every line removed deletes the recipe.', 'الحفظ بعد إزالة كل البنود يحذف الوصفة.'],
    ['Yield Check always uses the current recipe, also for earlier batches.', 'فحص الإنتاجية يستخدم دائمًا الوصفة الحالية، حتى للدفعات السابقة.'],
  ],
});

H('yield-check', 'FACTORY ACCOUNTANT CFO ADMIN', {
  title: ['Yield Check', 'فحص الإنتاجية'],
  what: ['Each production batch compared with its recipes, to spot batches that used too much raw material.', 'مقارنة كل دفعة إنتاج بوصفاتها، لاكتشاف الدفعات التي استهلكت مواد خام أكثر من اللازم.'],
  steps: [
    ['Choose **From** and **To** and tap **Show**. The last 30 days are shown at first.', 'اختر **من** و**إلى** واضغط **عرض**. تظهر آخر 30 يومًا في البداية.', '#yf'],
    ['The badge beside it says how many batches used more than 5% over the recipe.', 'تبيّن الشارة بجانبها عدد الدفعات التي استهلكت أكثر من الوصفة بنسبة تزيد على 5%.'],
    ['**Raw material: used against recipe** totals each raw item: used, expected, difference and %.', '**المواد الخام: المستخدم مقابل الوصفة** يجمع لكل مادة: المستخدم، والمتوقع، والفرق، والنسبة.'],
    ['**Batches** lists each batch with what it produced, what it used against the recipe, **Yield by weight** and the **Check** result.', '**الدفعات** تعرض كل دفعة مع ما أنتجته، وما استهلكته مقابل الوصفة، و**المردود بالوزن**، ونتيجة **التدقيق**.'],
    ['Tap **Print / PDF** to print.', 'اضغط **طباعة / PDF** للطباعة.', '[data-print]'],
  ],
  tips: [
    ['Yield by weight = kg produced ÷ kg of raw material, when both were entered.', 'المردود بالوزن = الكيلوغرامات المنتجة ÷ كيلوغرامات المواد الخام، عند إدخال الوزنين.'],
    ['Batches of products without a recipe show **No recipe** and cannot be checked.', 'دفعات المنتجات التي بلا وصفة يظهر عليها **بدون وصفة** ولا يمكن فحصها.'],
  ],
});

H('labels/:id', 'FACTORY', {
  title: ['Labels', 'الملصقات'],
  what: ['Print labels for the products of one production batch, with the batch number, dates and a barcode.', 'اطبع ملصقات منتجات دفعة إنتاج واحدة، مع رقم الدفعة والتواريخ والباركود.'],
  steps: [
    ['For each product, type the number in **Labels to print**, or tap **One per unit**.', 'لكل منتج اكتب العدد في **عدد الملصقات**، أو اضغط **ملصق لكل وحدة**.'],
    ['Check the labels shown below; they change as you type.', 'راجع الملصقات المعروضة في الأسفل؛ تتغير أثناء الكتابة.', '#labels'],
    ['Tap **Print labels** and choose your label printer, or print on plain paper and cut.', 'اضغط **طباعة الملصقات** واختر طابعة الملصقات، أو اطبع على ورق عادي وقصّه.', '#lprint'],
    ['Tap **Back** to return to Production.', 'اضغط **رجوع** للعودة إلى الإنتاج.'],
  ],
  tips: [
    ['Labels are 60 × 40 mm. **Use by** is the expiry date entered with the batch.', 'مقاس الملصق 60 × 40 ملم. و**يُستخدم قبل** هو تاريخ الانتهاء المُدخل مع الدفعة.'],
    ['The barcode on a label can be scanned into the item box on other screens.', 'يمكن مسح الباركود الموجود على الملصق في خانة الصنف في الشاشات الأخرى.'],
  ],
});

// ───────────────────────── inventory & counts ─────────────────────────
H('inventory', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Inventory', 'المخزون'],
  what: ['The current stock of every item in your warehouse or factory, worked out from all stock movements.', 'المخزون الحالي لكل صنف في مستودعك أو مصنعك، محسوبًا من كل حركات المخزون.'],
  steps: [
    ['Search by code or name, choose a category, or tick **Only items to reorder**.', 'ابحث بالرمز أو الاسم، أو اختر فئة، أو ضع علامة على **الأصناف التي تحتاج إعادة طلب فقط**.', '#s'],
    ['Type a number in **Reorder at** to be warned when stock falls to it; it saves when you leave the box. Empty removes the alert.', 'اكتب رقمًا في **إعادة الطلب عند** ليصلك تنبيه عندما ينزل المخزون إليه؛ يُحفظ عند الخروج من الخانة. تركها فارغة يلغي التنبيه.'],
    ['Tap an item to see every movement behind its stock.', 'اضغط على الصنف لرؤية كل الحركات التي كوّنت مخزونه.'],
    ['**Stock count** opens the count screen; **Receive goods** (**Purchases** at the factory) opens receiving.', '**جرد المخزون** يفتح شاشة الجرد؛ و**استلام بضائع** (**المشتريات** في المصنع) يفتح شاشة الاستلام.'],
  ],
  tips: [
    ['Items at or below their reorder level are marked **Reorder**; at zero or less, **Out of stock**. Their number shows on the **Inventory** card of the home screen and on the **Inventory** tab at the top.', 'الأصناف عند حد إعادة الطلب أو أقل يظهر عليها **إعادة طلب**، وعند الصفر أو أقل **نفد المخزون**. ويظهر عددها على بطاقة **المخزون** في الشاشة الرئيسية وعلى تبويب **المخزون** في الأعلى.'],
    ['Items marked **Internal — not orderable** cannot be ordered by branches.', 'الأصناف المعلَّمة **داخلي — لا يمكن طلبه** لا تستطيع الفروع طلبها.'],
  ],
});

H('inventory/:id', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Stock ledger', 'دفتر المخزون'],
  what: ['Every stock movement of one item, where it came from, and the balance after each one.', 'كل حركة مخزون لصنف واحد، ومصدرها، والرصيد بعد كل حركة.'],
  steps: [
    ['Read **Current stock** and the **Stock ledger**: date, type, reference, in, out, balance, who and note.', 'اقرأ **المخزون الحالي** و**دفتر المخزون**: التاريخ، والنوع، والمرجع، والوارد، والصادر، والرصيد، ومن قام بها، والملاحظة.'],
    ['Tap an order reference to open that order.', 'اضغط على مرجع الطلب لفتحه.'],
    ['Change the **Unit** and tap **Save unit**.', 'غيّر **الوحدة** واضغط **حفظ الوحدة**.', '#save-unit'],
    ['Set **Reorder at** and tap **Save**; leave it empty to remove the alert.', 'حدّد **إعادة الطلب عند** واضغط **حفظ**؛ اتركها فارغة لإلغاء التنبيه.', '#save-rl'],
    ['Tap **Back to inventory** to return to the list.', 'اضغط **العودة للمخزون** للرجوع إلى القائمة.'],
  ],
  tips: [
    ['Stock cannot be typed in here: to correct it, do a **Stock Count**.', 'لا يمكن كتابة المخزون هنا مباشرة؛ لتصحيحه قم بـ**جرد المخزون**.'],
    ['A note warns when stock is at or below the reorder level.', 'تظهر ملاحظة عندما يكون المخزون عند حد إعادة الطلب أو أقل.'],
  ],
});

H('count', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Stock Count', 'جرد المخزون'],
  what: ['Enter what you physically counted. The differences are posted to stock only when you confirm.', 'أدخل ما جردته فعليًا. تُسجَّل الفروقات في المخزون فقط عند التأكيد.'],
  steps: [
    ['Set the **Count date** and the **Reason (required)**, for example a monthly count.', 'حدّد **تاريخ الجرد** و**السبب (مطلوب)**، مثل جرد شهري.', '#reason'],
    ['Find items with the search box and category, or tap **Today’s list** for the items not counted for the longest time.', 'ابحث عن الأصناف بخانة البحث والفئة، أو اضغط **قائمة اليوم** للأصناف التي لم تُجرد منذ أطول مدة.', '#todays'],
    ['Type the counted quantity in **Physical**; **Variance** shows the difference from **System**. Leave items you did not count empty.', 'اكتب الكمية المجرودة في **الفعلي**؛ ويعرض **الفرق** الاختلاف عن **النظام**. اترك الأصناف التي لم تجردها فارغة.'],
    ['Tick **Only counted** to see only what you entered.', 'ضع علامة على **المعدودة فقط** لرؤية ما أدخلته فقط.', '#only'],
    ['Tap **Review & confirm**, check the differences, then confirm.', 'اضغط **المراجعة والتأكيد**، وراجع الفروقات، ثم أكّد.', '#csave'],
    ['**Recent counts** below shows earlier counts.', '**الجرد الأخير** في الأسفل يعرض عمليات الجرد السابقة.'],
  ],
  tips: [
    ['**System** includes goods accepted for branches but not yet dispatched, because they are still on the shelf.', 'يشمل **النظام** البضائع المقبولة للفروع التي لم تُرسل بعد، لأنها ما زالت على الرف.'],
    ['System quantities are checked again when you confirm. A confirmed count cannot be undone.', 'يُعاد حساب كميات النظام عند التأكيد. ولا يمكن التراجع عن جرد مؤكد.'],
  ],
});

// ───────────────────────── accepted quantities report ─────────────────────────
H('report', 'FACTORY WAREHOUSE_MANAGER', {
  title: ['Accepted Quantities', 'الكميات المقبولة'],
  what: ['How much of each item your warehouse or factory accepted for one branch over a period.', 'كمية كل صنف قبلها مستودعك أو مصنعك لفرع واحد خلال فترة.'],
  steps: [
    ['Choose the **Branch**, the **From** and **To** dates, then tap **Search**.', 'اختر **الفرع** والتاريخين **من** و**إلى**، ثم اضغط **بحث**.', '#rf'],
    ['The summary shows the number of orders and items and the total accepted.', 'يعرض الملخص عدد الطلبات والأصناف وإجمالي المقبول.'],
    ['**Accepted by item** lists each item’s accepted quantity.', '**المقبول حسب الصنف** يعرض الكمية المقبولة لكل صنف.'],
    ['**Orders in this period** lists the orders; tap one to see requested, accepted and received.', '**الطلبات في هذه الفترة** تعرض الطلبات؛ اضغط على أحدها لرؤية المطلوب والمقبول والمستلم.'],
  ],
  tips: [
    ['Only your own warehouse or factory is included. Rejected and not yet accepted orders are left out.', 'يشمل التقرير مستودعك أو مصنعك فقط، ولا يشمل الطلبات المرفوضة أو غير المقبولة بعد.'],
  ],
});

H('report', 'ACCOUNTANT CFO', {
  title: ['Accepted Quantities', 'الكميات المقبولة'],
  what: ['The quantities accepted and issued to one branch over a period, with their value at cost.', 'الكميات المقبولة والمصروفة لفرع واحد خلال فترة، مع قيمتها بسعر التكلفة.'],
  steps: [
    ['Choose the **Branch**, the **Source** (**Warehouse + Factory**, or one of them only), the **From** and **To** dates, then tap **Search**.', 'اختر **الفرع** و**المصدر** (**المستودع + المصنع** أو أحدهما فقط) والتاريخين **من** و**إلى**، ثم اضغط **بحث**.', '#rf'],
    ['The summary shows orders, items, total accepted and the value at cost.', 'يعرض الملخص الطلبات والأصناف وإجمالي المقبول والقيمة بسعر التكلفة.'],
    ['**Accepted by item** shows each item’s quantity, **Avg unit cost** and value, with a subtotal per source.', '**المقبول حسب الصنف** يعرض كمية كل صنف و**متوسط تكلفة الوحدة** والقيمة، مع مجموع فرعي لكل مصدر.'],
    ['**Orders in this period** lists the orders; tap one to open it.', '**الطلبات في هذه الفترة** تعرض الطلبات؛ اضغط على أحدها لفتحه.'],
    ['Tap **Monthly statement** for the branch’s statement, **Excel** to download, or **Print / PDF**.', 'اضغط **الكشف الشهري** لكشف الفرع، أو **إكسل** للتنزيل، أو **طباعة / PDF**.', '[data-xlsx]'],
  ],
  tips: [
    ['Items with no cost price for some dates count as zero and are marked; the accountant sets costs under **Item Costs**.', 'الأصناف التي ليس لها سعر تكلفة في بعض التواريخ تُحسب صفرًا وتُعلَّم؛ ويحدد المحاسب التكاليف في **تكاليف الأصناف**.'],
    ['The monthly statement is for the month of the **From** date.', 'الكشف الشهري يخص شهر تاريخ **من**.'],
  ],
});
