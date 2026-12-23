// Help content — GR, government relations (public/gov.js; server src/gov.js).

H('_intro', 'GR_OFFICER', {
  title: ['GR officer — how your day works', 'موظف العلاقات الحكومية — كيف يسير يومك'],
  what: ['You keep every government paper valid: employees\' Iqamas and passports, branch licences and vehicle papers, and you record the government fees you pay.',
    'تحافظ على سريان كل الوثائق الحكومية: إقامات الموظفين وجوازاتهم، ورخص الفروع، ووثائق المركبات، وتسجل الرسوم الحكومية التي تدفعها.'],
  steps: [
    ['Each morning open **Overview**: red tiles are papers that have expired or GR tasks that are late.',
      'كل صباح افتح **نظرة عامة**: المربعات الحمراء هي وثائق منتهية أو مهام متأخرة.'],
    ['For each paper that is expiring, press **Start task** so everyone can see that someone is on it.',
      'لكل وثيقة قاربت على الانتهاء اضغط **بدء مهمة** ليعرف الجميع أن هناك من يتابعها.'],
    ['Follow your work on **GR Tasks**; mark a task **Waiting for the government** while the ministry has it.',
      'تابع عملك في **مهام العلاقات الحكومية**، وضع المهمة **بانتظار الجهة الحكومية** أثناء وجودها لدى الجهة.'],
    ['When a fee is paid, press **Record a fee** with the SADAD number. Accounts post it to the books.',
      'عند دفع رسم اضغط **تسجيل رسم** مع رقم سداد، وتقوم الحسابات بترحيله إلى الدفاتر.'],
    ['When the work is finished press **Done**. For a licence, give the new expiry date.',
      'عند انتهاء العمل اضغط **تم**، وللرخصة أدخل تاريخ الانتهاء الجديد.'],
  ],
  tips: [
    ['Employee papers are kept by HR in each employee file. When you finish an employee task, HR is told to add the new copy.',
      'وثائق الموظفين تحفظها الموارد البشرية في ملف كل موظف، وعند إنهاء مهمة لموظف يتم إبلاغ الموارد البشرية لإضافة النسخة الجديدة.'],
    ['The bell tells you before each paper expires, unless a task is already open for it.', 'يخبرك الجرس قبل انتهاء كل وثيقة، إلا إذا كانت لها مهمة مفتوحة.'],
  ],
});

H('home', 'GR_OFFICER', {
  title: ['Government Relations', 'العلاقات الحكومية'],
  what: ['Every government paper with an expiry date in one list, soonest first.', 'كل وثيقة حكومية لها تاريخ انتهاء في قائمة واحدة، الأقرب انتهاءً أولًا.'],
  steps: [
    ['Use **Expired** and **Expiring soon** to see what needs work now.', 'استخدم **منتهية** و**تنتهي قريبًا** لرؤية ما يحتاج إلى عمل الآن.', '.seg'],
    ['Press **Start task** on a row to open a GR task for that paper.', 'اضغط **بدء مهمة** على أي سطر لفتح مهمة لتلك الوثيقة.'],
    ['Press **Add licence or certificate** for a branch, company or vehicle paper that is not in the list yet.',
      'اضغط **إضافة رخصة أو شهادة** لوثيقة فرع أو شركة أو مركبة غير موجودة في القائمة.', '#gradd'],
    ['Press **Renewed** on a licence when you have the new one, with its new expiry date.', 'اضغط **تم التجديد** على الرخصة عند استلام الجديدة مع تاريخ انتهائها الجديد.'],
  ],
  tips: [['Employee papers are added and changed by HR in the employee file.', 'تضيف الموارد البشرية وثائق الموظفين وتعدلها في ملف الموظف.']],
});

H('gr', 'ADMIN', {
  title: ['Government Relations', 'العلاقات الحكومية'],
  what: ['What the GR officer watches: every government paper that expires, read only for you.', 'ما يتابعه موظف العلاقات الحكومية: كل وثيقة حكومية تنتهي، للاطلاع فقط.'],
  steps: [
    ['Red tiles are expired papers and late GR tasks.', 'المربعات الحمراء هي الوثائق المنتهية والمهام المتأخرة.'],
    ['Open **GR Tasks** and **Government Fees** from the menu to see the work and what it cost.', 'افتح **مهام العلاقات الحكومية** و**الرسوم الحكومية** من القائمة لرؤية العمل وتكلفته.'],
  ],
});

H('gr/tasks', 'GR_OFFICER ADMIN', {
  title: ['GR Tasks', 'مهام العلاقات الحكومية'],
  what: ['Renewals, visas and other government work, each with a due date.', 'التجديدات والتأشيرات وغيرها من المعاملات الحكومية، لكل منها تاريخ استحقاق.'],
  steps: [
    ['Press **New task** for work that is not linked to a paper on the board, such as an exit re-entry visa.',
      'اضغط **مهمة جديدة** لعمل غير مرتبط بوثيقة في القائمة، مثل تأشيرة خروج وعودة.', '#gtadd'],
    ['For an exit re-entry visa, fill **Must be back by**: it turns red when the person is late.',
      'لتأشيرة الخروج والعودة املأ **يجب العودة قبل**، ويظهر بالأحمر عند تأخر الموظف.'],
    ['Tap a row to open the task, record a fee, mark it done or cancel it.', 'اضغط على أي سطر لفتح المهمة وتسجيل رسم أو إنهائها أو إلغائها.'],
  ],
});

H('gr/fees', 'GR_OFFICER ADMIN ACCOUNTANT CFO', {
  title: ['Government Fees', 'الرسوم الحكومية'],
  what: ['Government fees paid by GR. Accounts post each one to the books.', 'الرسوم الحكومية التي دفعتها العلاقات الحكومية، وتقوم الحسابات بترحيل كل منها إلى الدفاتر.'],
  steps: [
    ['GR: press **Record a fee** with the type, amount, date and SADAD number.', 'العلاقات الحكومية: اضغط **تسجيل رسم** مع النوع والمبلغ والتاريخ ورقم سداد.', '#gfadd'],
    ['Accounts: press **Post to the books** and choose the bank or cash account it was paid from.', 'الحسابات: اضغط **ترحيل إلى الدفاتر** واختر حساب البنك أو النقد الذي دُفع منه.'],
    ['A fee typed by mistake is cancelled with a reason before it is posted; nothing is deleted.', 'الرسم المدخل خطأً يُلغى مع ذكر السبب قبل ترحيله، ولا يُحذف شيء.'],
  ],
});
