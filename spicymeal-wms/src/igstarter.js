'use strict';
// Instagram starter plan (from the review of @spicymeal on 20 Dec 2026). Loaded once from the Instagram screen.
// posts: four weeks, three posts a week, `day` = days after the day it is loaded. Prices and offer details are left for
// marketing to fill in where it says [..]: nothing here promises a price.
// comments: open comments seen on the account on 20 Dec 2026 (public Instagram comments), each with a drafted reply.
const SOURCE = 'starter-2026-12';
const TAGS = '#سبايسي_ميل #الشرقية #دجاج_مقرمش #مطاعم_الشرقية';

const posts = [
  // Week 1: we're back
  { day: 0, kind: 'REEL', theme: 'BRAND', title: 'We are back: the crunch since 1997',
    caption_ar: 'اشتقتوا؟ 😏🔥\nنفس القرمشة من 1997… ورجعنا لكم بأشياء جديدة كل أسبوع.\nفعّل التنبيهات عشان ما يفوتك شي 🔔\nاطلب من الرابط في البايو 🍗',
    caption_en: 'Missed us? The same crunch since 1997, and something new every week. Turn on notifications. Order from the link in bio.',
    hashtags: TAGS, visual_brief: '10–15 s Reel: chicken dropped into the fryer (sound on), close-up of the crunch when it is broken, ends on the logo and "since 1997". Vertical, no music over the frying sound for the first 3 s.' },
  { day: 2, kind: 'PHOTO', theme: 'QUIZ', title: 'Quiz: which piece is yours?',
    caption_ar: 'سؤال سريع 👀\nأي قطعة تختار أول؟\nA) صدر 🍗\nB) فخذ 🍗\nC) جناح 🍗\nاكتب الحرف في التعليقات 👇 ونشوف وش يفوز!',
    caption_en: 'Quick question: which piece do you grab first? A) breast B) thigh C) wing. Comment the letter.',
    hashtags: TAGS, visual_brief: 'One clean photo of three pieces side by side on the red tray, with big A / B / C labels. The August A/B/C quiz got 38 comments, the most of any post.' },
  { day: 4, kind: 'CAROUSEL', theme: 'OFFER', title: 'Weekend offer',
    caption_ar: 'عرض نهاية الأسبوع 🎉\n[اسم الوجبة] بـ [السعر] ريال فقط!\nمن [اليوم] إلى [اليوم] في جميع الفروع 📍\nللاستلام والتوصيل من الرابط في البايو\n#عروض_الشرقية',
    caption_en: 'Weekend offer: [meal] for SAR [price] only, [day] to [day], all branches. Pickup and delivery from the link in bio.',
    hashtags: TAGS + ' #عروض_الشرقية', visual_brief: 'Slide 1: the meal and the price in big type. Slide 2: dates and "all branches". Slide 3: how to order (link, 920031495). Fill in the offer before posting. Price offers got the most likes (151 for the 17 SAR Coral).' },
  // Week 2
  { day: 7, kind: 'REEL', theme: 'PRODUCT', title: 'Extreme meal, behind the counter',
    caption_ar: 'من الفراية لين يدك 🔥\nوجبة إكستريم… تنطلب وتتجهز قدامك.\nمين جربها؟ 👇',
    caption_en: 'From the fryer to your hand: the Extreme meal, made to order. Who has tried it?',
    hashtags: TAGS + ' #إكستريم', visual_brief: 'Reel in one branch kitchen: order ticket, frying, packing the Extreme meal, handing it over at the counter. Fast cuts, 15–20 s.' },
  { day: 9, kind: 'PHOTO', theme: 'QUIZ', title: 'This or that: ketchup or garlic',
    caption_ar: 'ثوم ولا كاتشب؟ 🧄🍅\nولا أنت من جماعة "الاثنين مع بعض"؟ 😂\nقول رأيك في التعليقات 👇',
    caption_en: 'Garlic or ketchup? Or both together? Tell us in the comments.',
    hashtags: TAGS, visual_brief: 'Split photo: garlic tub on one side, ketchup on the other, a piece of chicken in the middle.' },
  { day: 11, kind: 'CAROUSEL', theme: 'BRAND', title: 'Our meat sources',
    caption_ar: 'تسألون من وين دجاجنا؟ 🤍\nنوضح لكم مصادر اللحوم اللي نستخدمها في كل فروعنا.\nالتفاصيل كاملة في الهايلايت "مصادر اللحوم" 📌',
    caption_en: 'Where does our chicken come from? Our meat sources, used in every branch. Full details in the "meat sources" highlight.',
    hashtags: TAGS, visual_brief: 'Carousel from the existing "مصادر اللحوم" highlight: supplier/certificate slides, the factory, a clean kitchen shot. Builds trust after the quality comments.' },
  // Week 3
  { day: 14, kind: 'REEL', theme: 'BRAND', title: 'Since 1997: our story',
    caption_ar: 'من 1997 وإحنا نقلي نفس الطعم اللي تحبونه ❤️\nقصة سبايسي ميل في 30 ثانية.\nوش أول ذكرى لك معنا؟ 👇',
    caption_en: 'Since 1997, frying the taste you love. The SpicyMeal story in 30 seconds. What is your first memory with us?',
    hashtags: TAGS, visual_brief: 'Old photos of the first branch (if any) → today\'s 17 branches. Voice-over or text on screen. Ask a long-serving staff member to say one line.' },
  { day: 16, kind: 'PHOTO', theme: 'PRODUCT', title: 'Kids meal',
    caption_ar: 'وجبة الصغار المفضلة 😋🍔🍟\nطعم يحبه طفلك، وسعر يريحك.\nمتوفرة في جميع الفروع',
    caption_en: 'The kids\' favourite meal: a taste they love at a price that suits you. All branches.',
    hashtags: TAGS, visual_brief: 'Bright photo of the kids meal box, maybe a child\'s hand reaching for the fries (with a parent\'s permission).' },
  { day: 18, kind: 'CAROUSEL', theme: 'OFFER', title: 'Weekend offer 2',
    caption_ar: 'رجع عرض نهاية الأسبوع 🎉\n[اسم الوجبة] بـ [السعر] ريال!\n[اليوم] و[اليوم] فقط، في جميع الفروع 📍\nلا يفوتك 👇 الرابط في البايو',
    caption_en: 'Weekend offer is back: [meal] for SAR [price], [day] and [day] only, all branches.',
    hashtags: TAGS + ' #عروض_الشرقية', visual_brief: 'Same layout as the first weekend offer so people recognise it. Fill in the offer before posting.' },
  // Week 4
  { day: 21, kind: 'REEL', theme: 'PRODUCT', title: 'Dynamite shrimp: the crunch test',
    caption_ar: 'اختبار القرمشة 🔊🍤\nديناميت روبيان… شغّل الصوت وقول لنا رأيك!',
    caption_en: 'The crunch test: dynamite shrimp. Sound on and tell us what you think.',
    hashtags: TAGS + ' #ديناميت_روبيان', visual_brief: 'ASMR-style Reel: close microphone, one bite, crunch sound. 8–10 s, loopable.' },
  { day: 23, kind: 'PHOTO', theme: 'QUIZ', title: 'Which branch is yours?',
    caption_ar: 'وين أقرب فرع لك؟ 📍\nاكتب اسم الفرع أو الحي في التعليقات 👇\nوإذا ما فيه فرع قريب منك… قول لنا وين تبغانا نفتح! 👀',
    caption_en: 'Which branch is closest to you? Comment its name. No branch near you? Tell us where we should open next.',
    hashtags: TAGS, visual_brief: 'Map graphic of the Eastern Province with the 17 branches as dots. Answers show where people want new branches (Saihat, Awamiyah, Jubail and Hofuf were asked for).' },
  { day: 25, kind: 'CAROUSEL', theme: 'OFFER', title: 'Weekend offer 3 + month recap',
    caption_ar: 'شكرًا على شهر حلو معكم ❤️\nوعرض نهاية الأسبوع: [اسم الوجبة] بـ [السعر] ريال 🎉\n[اليوم] و[اليوم] في جميع الفروع 📍',
    caption_en: 'Thanks for a great month. This weekend: [meal] for SAR [price], [day] and [day], all branches.',
    hashtags: TAGS + ' #عروض_الشرقية', visual_brief: 'Slide 1: offer. Slides 2–4: the best customer comments/photos of the month (ask before reposting).' },
];

const P = (code) => `https://www.instagram.com/spicymeal/p/${code}/`;
const comments = [
  { post_url: P('Ddg1VQvodGV'), author: 'h.qo10', comment_day: '2026-12-20', topic: 'QUALITY', comment_text: 'حطو صوصات ترا نشفانن',
    reply_draft: 'هلا فيك 🤍 شكرًا على ملاحظتك، وصلت للفريق. تقدر تطلب صوص إضافي مع أي وجبة من الفرع أو من التطبيق، ولو صار معك شي في طلب معيّن راسلنا خاص برقم الطلب ونخدمك 🙏' },
  { post_url: P('DaSd5nBN4HN'), author: 'um_abbas222', comment_day: '2026-11-29', topic: 'QUALITY', comment_text: 'الطعم مو نفس قبل أبد 👎',
    reply_draft: 'نعتذر منك 🙏 رأيك يهمنا. ممكن تراسلنا خاص وتقول لنا أي فرع وأي يوم؟ نبغى نتأكد بنفسنا ونرجع لك.' },
  { post_url: P('Ddg1VQvodGV'), author: 'wala_salmanb', comment_day: '2026-10-25', topic: 'DELIVERY', comment_text: 'الحين حاطين توصيل الشبيلي في التطبيق و هم مايقبلو الطلبات و الناصره ماتوصلو بعد؟ 🙃',
    reply_draft: 'نعتذر عن الإزعاج 🙏 نراجع التوصيل من فرع الشبيلي في التطبيق الحين. راسلنا خاص بالحي اللي تطلب منه ونبلغك أول ما يتوفر التوصيل لكم.' },
  { post_url: P('Ddg1VQvodGV'), author: 'mjtbhmd581', comment_day: '2026-10-25', topic: 'QUESTION', comment_text: 'وينكم مختفيين لا يكون بتقفلوا😢',
    reply_draft: 'لا أبدًا 😄 موجودين في 17 فرع ورجعنا لكم بقوة، تابعونا الأيام الجاية 🔥' },
  { post_url: P('Ddg1VQvodGV'), author: 'kh_ebrahim', comment_day: '2026-09-27', topic: 'OFFER', comment_text: 'فيه كود خصم ؟',
    reply_draft: 'تابعنا 👀 نعلن العروض هنا كل نهاية أسبوع، وأول واحد بيكون قريب 🔥' },
  { post_url: P('Ddg1VQvodGV'), author: 'hussainaltarouti6', comment_day: '2026-10-04', topic: 'MENU', comment_text: 'نطالب بارجاع اصابع جبن',
    reply_draft: 'طلبك وصل 😄🧀 نرفعه للفريق، ولو رجعت بتكون أول من يعرف!' },
  { post_url: P('Dcqd8BhIFFd'), author: 'sahwa.m', comment_day: '2026-09-06', topic: 'DELIVERY',
    comment_text: 'Long complaint: delivery took 1 h 25 min, food cold and soggy, the manager they were told would call never called back.',
    reply_draft: 'نعتذر لك جدًا عن هذي التجربة 🙏 هذا مو المستوى اللي نرضاه لعملائنا. راسلنا خاص برقم الطلب ورقم جوالك، والمسؤول بيتواصل معك بنفسه اليوم.' },
  { post_url: P('DdG2TV_oGcF'), author: 'h8490135', comment_day: '2026-09-13', topic: 'OFFER', comment_text: 'مافي عرض على الدنر؟',
    reply_draft: 'فكرة حلوة 😋 العروض الجاية نعلنها هنا كل نهاية أسبوع، تابعنا!' },
  { post_url: P('DdG2TV_oGcF'), author: 'ali_jassim_24', comment_day: '2026-09-13', topic: 'NEW_BRANCH', comment_text: 'نبغى سيهات بعد',
    reply_draft: 'إن شاء الله 🤍 سجلنا طلبك، ونعلن أي فرع جديد هنا أول بأول.' },
  { post_url: P('DdG2TV_oGcF'), author: '7xyz.6', comment_day: '2026-09-13', topic: 'NEW_BRANCH', comment_text: 'خلو فرع العوامية بعد',
    reply_draft: 'فرعنا في العوامية موجود ويستقبلكم من 12 الظهر إلى 1 بعد منتصف الليل 🤍 وتقدر تطلب توصيل من الرابط في البايو.' },
  { post_url: P('DcsVn-HoRej'), author: '9z_.e0', comment_day: '2026-09-06', topic: 'NEW_BRANCH', comment_text: 'نبقا فرع الضاحيه',
    reply_draft: 'فرعنا في الضاحية موجود ويستقبلكم من 12 الظهر إلى 1 بعد منتصف الليل 🤍 وتقدر تطلب توصيل من الرابط في البايو.' },
  { post_url: P('DcsVn-HoRej'), author: 'sucdelv', comment_day: '2026-09-06', topic: 'QUESTION', comment_text: 'طلعتوا من lazy wait؟',
    reply_draft: 'لا 😊 الطلب من الرابط في البايو شغال، أو اتصل على 920031495.' },
  { post_url: P('DcsV3aoo_kz'), author: 'asif__hasnain', comment_day: '2026-09-06', topic: 'SPAM', comment_text: 'Job request (asks for a visa).',
    reply_draft: 'Hide the comment. Job requests go to HR, not the public page.' },
];

// Branch details for the branches post, matched to the ERP's branch names. Hours from the "أوقات العمل" highlight
// (about 28 weeks old on 20 Dec 2026) and the Safwa Saif Plaza post of 10 Sep 2026. Shubailiy's hours were not published.
const H1 = '12 PM – 1 AM', H2 = '5 PM – 1 AM';
const branches = {
  Safwa: { name_ar: 'صفوى', hours: H1 }, Awamiyah: { name_ar: 'العوامية', hours: H1 }, Jish: { name_ar: 'الجش', hours: H1 }, Dhahiyah: { name_ar: 'الضاحية', hours: H1 },
  Zuhoor: { name_ar: 'الزهور', hours: H1 }, Malath: { name_ar: 'ملاذ', hours: H1 }, Nasserah: { name_ar: 'الناصرة', hours: H1 }, Majediyah: { name_ar: 'المجيدية', hours: H1 },
  Qudaih: { name_ar: 'القديح', hours: H2 }, Awjam: { name_ar: 'الأوجام', hours: H2 }, Taroot: { name_ar: 'تاروت', hours: H2 }, Qurtuba: { name_ar: 'قرطبة', hours: H2 },
  Jaroodiyah: { name_ar: 'الجارودية', hours: H2 }, Murooj: { name_ar: 'المروج', hours: H2 },
  CityMall: { name_ar: 'سيتي مول', hours: '2 PM – 11 PM' }, Alsaif: { name_ar: 'صفوى – السيف بلازا', area: 'Safwa', hours: '4 PM – 3 AM' },
  Shubailiy: { name_ar: 'الشبيلي (حي الزهراء)', area: 'Az Zahraa' },
};

module.exports = { SOURCE, posts, comments, branches };
