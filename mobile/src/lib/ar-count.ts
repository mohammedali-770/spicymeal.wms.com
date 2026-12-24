// ── Counting in Arabic ──
// The word after a number changes with it: صنف واحد, صنفان, 3 أصناف, 30 صنفًا, 100 صنف. The dictionary holds one form of a
// phrase ("{n} صنف"); arCount puts the right one in once the number is known. Counted words: singular → plural.
// The same as arCount in the website (spicymeal-wms/public/i18n.js).
const COUNTED: Record<string, string> = {
  يوم: 'أيام', صنف: 'أصناف', طلب: 'طلبات', فرع: 'فروع', شهر: 'أشهر', أسبوع: 'أسابيع', سطر: 'أسطر', حرف: 'أحرف', بند: 'بنود', صف: 'صفوف',
  منتج: 'منتجات', فرق: 'فروقات', ملف: 'ملفات', قسم: 'أقسام', شخص: 'أشخاص', سعر: 'أسعار', سجل: 'سجلات', منشور: 'منشورات', تعليق: 'تعليقات', عميل: 'عملاء',
  توريد: 'توريدات', تغيير: 'تغييرات', مستند: 'مستندات', مورد: 'موردين', إغلاق: 'إغلاقات', مكوّن: 'مكوّنات', ملصق: 'ملصقات', أمر: 'أوامر', قيد: 'قيود', مركز: 'مراكز', إجراء: 'إجراءات', رد: 'ردود', صندوق: 'صناديق',
  دقيقة: 'دقائق', ساعة: 'ساعات', سنة: 'سنوات', صورة: 'صور', رسالة: 'رسائل', مهمة: 'مهام', فاتورة: 'فواتير', حركة: 'حركات', دفعة: 'دفعات', وحدة: 'وحدات', فترة: 'فترات',
  وردية: 'ورديات', نقطة: 'نقاط', تسوية: 'تسويات', محادثة: 'محادثات', إضافة: 'إضافات', بصمة: 'بصمات', سيارة: 'سيارات', كمية: 'كميات', وصفة: 'وصفات', توصيلة: 'توصيلات',
};
const COUNTED_FORM: Record<string, string> = {};
for (const [one, many] of Object.entries(COUNTED)) for (const w of [one, many, `${one}ًا`]) COUNTED_FORM[w] = one;
// Words after the counted word that agree with it (3 طلبات مفتوحة, 30 طلبًا مفتوحًا)
const COUNT_ADJ = /^(مفتوح|منجز|متأخر|متكرر|متغير|مشطوب|مقبول|مطلوب|جديد|بنكي|مدفوع|مخطط)ة?$/;
const COUNT_PEOPLE = /^(شخص|عميل|مورد)$/;
// "أمر شراء", "يوم عمل": two nouns, so the first takes no ending
const COUNT_NOUN2 = /^(شراء|عمل|دفع|تكلفة|صيانة|عهدة|تجديد|استلام|نقدية|إجازة|تحويل)$/;
// After these words two is ـين; anywhere else it is ـان
const COUNT_AFTER = /(^|[\s(«])و?(من|إلى|في|على|عن|خلال|قبل|بعد|منذ|كل|لكل|آخر|عبر|حتى|مع|بلا|بدون|دون|أول|بين|تتجاوز|لمدة|قراءة|استيراد|ترحيل|تعبئة|جرد|حفظ|تصدير|يحتاج|يكفي)$/;
export function arCount(text: string): string {
  return text.replace(/(^|[^\d/:.,#\-–])(\d[\d,]*(?:\.\d+)?) ([\u0621-\u0652]+)(?: ([\u0621-\u0652]+))?(?: ([\u0621-\u0652]+))?/g, (all: string, before: string, digits: string, word: string, next: string | undefined, third: string | undefined, at: number) => {
    const lead = text.slice(0, at) + before;
    const one = Object.prototype.hasOwnProperty.call(COUNTED_FORM, word) ? COUNTED_FORM[word] : null;
    if (!one || (one === 'قيد' && next?.startsWith('ال')) || /(رقم|السطر|الصف|الساعة|الإصدار|المستوى) $/.test(lead)) return all;
    const n = Number(digits.replace(/,/g, '')), last = n % 100;
    const fem = one.endsWith('ة'), pair = !!next && COUNT_NOUN2.test(next);
    const adj = (pair ? third : next)?.match(COUNT_ADJ)?.[1];
    const dual = COUNT_AFTER.test(lead.trimEnd()) ? 'ي' : 'ا';
    const two = (w: string) => `${w.endsWith('ة') ? `${w.slice(0, -1)}ت` : w}${dual}`;
    let out = `${digits} ${one}`, tail = adj && fem ? `${adj}ة` : adj;
    if (n === 1 && !pair) out = `${one} ${fem ? 'واحدة' : 'واحد'}`;
    else if (n === 2) { out = `${two(one)}${pair ? '' : 'ن'}`; tail = adj && `${two(fem ? `${adj}ة` : adj)}ن`; }
    else if (last >= 3 && last <= 10 && Number.isInteger(n)) { out = `${digits} ${COUNTED[one]}`; tail = adj && !COUNT_PEOPLE.test(one) ? `${adj}ة` : undefined; }
    else if (last >= 11 && Number.isInteger(n) && !fem) { if (!pair) out += one.endsWith('اء') ? 'ً' : 'ًا'; tail = adj && `${adj}ًا`; }
    const rest = pair ? [next, tail || third] : [tail || next, third];
    return [`${before}${out}`, ...rest].filter(Boolean).join(' ');
  });
}
