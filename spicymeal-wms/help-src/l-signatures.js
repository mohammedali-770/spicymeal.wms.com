// Help content — Signatures (e-signatures), for everyone who signs in (public/esign.js; server src/esign.js).

H('sign', '*', {
  title: ['Signatures', 'التوقيعات'],
  what: ['Upload a document (a PDF or a picture), put your signature on it, and ask other people to sign it. Every signature is kept with who signed, when, and where on the page.', 'ارفع مستندًا (PDF أو صورة) وضع توقيعك عليه، واطلب من آخرين توقيعه. يُحفظ كل توقيع مع اسم الموقّع ووقته وموضعه في الصفحة.'],
  steps: [
    ['Press **Upload a document**, choose the file and give it a title. You can name the people who should sign it now or later.', 'اضغط **رفع مستند** واختر الملف واكتب عنوانًا. يمكنك تسمية من يوقّعونه الآن أو لاحقًا.'],
    ['Draw your signature once under **My signature**. After that one press places it on any document.', 'ارسم توقيعك مرة واحدة في **توقيعي**. بعدها تضعه على أي مستند بضغطة واحدة.'],
    ['**Waiting for my signature** lists the documents others sent you. Open one to sign it.', '**بانتظار توقيعي** تعرض المستندات التي أرسلها لك الآخرون. افتح أحدها لتوقيعه.'],
  ],
  tips: [
    ['Only the person who uploaded a document and the people asked to sign it can open it; nobody else, the administrator included. The administrator can still cancel a document by its link, with a reason, when asked.', 'لا يفتح المستند إلا من رفعه ومن طُلب منهم توقيعه؛ ولا أحد غيرهم، ولا مدير النظام. ويستطيع مدير النظام إلغاء مستند من رابطه مع ذكر السبب عند الطلب.'],
    ['A file is at most 3 MB. A photo of a paper works as well as a PDF.', 'حجم الملف 3 ميغابايت كحد أقصى. صورة الورقة تعمل مثل ملف PDF.'],
    ['The administrator keeps the **Company stamps**: a PNG picture with a see-through background, and the list of people who may place it. Each placing is recorded like a signature.', 'يحتفظ المدير بـ**أختام الشركة**: صورة PNG بخلفية شفافة وقائمة من يحق لهم وضعها. ويُسجَّل كل وضع للختم كما يُسجَّل التوقيع.'],
  ],
});

H('sign/:id', '*', {
  title: ['Signing a document', 'توقيع مستند'],
  what: ['The pages of the document with the signatures already on them. You place yours, move it where it belongs and save.', 'صفحات المستند مع التوقيعات الموجودة عليها. تضع توقيعك وتحرّكه إلى مكانه ثم تحفظ.'],
  steps: [
    ['Press **Add my signature**. It appears in the middle of the page: drag it where it belongs, and pull the red corner to make it bigger or smaller.', 'اضغط **إضافة توقيعي**. يظهر في وسط الصفحة: اسحبه إلى مكانه، واسحب الزاوية الحمراء لتكبيره أو تصغيره.'],
    ['**Add the company stamp** places the company stamp, if the administrator allowed you to use it. It is moved and sized the same way.', '**إضافة ختم الشركة** يضع ختم الشركة إن سمح لك المدير باستخدامه، ويُحرَّك ويُكبَّر بالطريقة نفسها.'],
    ['**Add the date** and **Add my name** put a stamp beside it. Each can be moved the same way.', '**إضافة التاريخ** و**إضافة اسمي** يضعان ختمًا بجانبه، ويمكن تحريك كل منهما بالطريقة نفسها.'],
    ['Press **Save**. From then on the signature is part of the record and cannot be moved or removed.', 'اضغط **حفظ**. بعدها يصبح التوقيع جزءًا من السجل ولا يمكن تحريكه أو إزالته.'],
    ['The person who uploaded the document presses **Mark as finished** when everyone has signed. **Download the signed PDF** gives the copy with every signature on it.', 'من رفع المستند يضغط **إنهاء المستند** عندما يوقّع الجميع. **تنزيل PDF الموقّع** يعطي النسخة بكل التوقيعات.'],
  ],
  tips: [
    ['The original file is never changed. The signed copy is drawn from the file and the signatures each time, and the fingerprint beside each signature proves it was not touched.', 'الملف الأصلي لا يتغيّر أبدًا. تُرسم النسخة الموقّعة من الملف والتوقيعات في كل مرة، والبصمة الرقمية بجانب كل توقيع تثبت أنه لم يُمس.'],
    ['If you should not sign, press **Decline to sign** and say why; the person who asked is told.', 'إذا كان لا ينبغي لك التوقيع اضغط **رفض التوقيع** واذكر السبب، فيُبلَّغ من طلب منك.'],
  ],
});
