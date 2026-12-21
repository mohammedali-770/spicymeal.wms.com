// Two looks, one per brand.
// - First Taste (the company, from its identity file: maroon #81494C, rose and plum, mustard): only the opening
//   of the app, sign-in and unlock, then it gives way with a short fade to the brand's own look.
// - Spicy Meal ERP (the website's design tokens, spicymeal-wms/public/css/tokens.css): every signed-in screen.
//   Warm ivory page, satin-white cards, crimson lacquer for the main action, onyx top bar, champagne gold.
// Spicy Meal is the only brand under First Taste Co today; another brand would add its own set to BRANDS.

const spicyMeal = {
  color: {
  bg: '#f7f3ed',
  panel: '#ffffff',
  panel2: '#fdfaf6',
  sunk: '#f4efe8',
  head: '#faf6f0',
  chip: '#f0ebe3',
  goldTint: '#fcf6e6',
  line: '#ebe4d9',
  line2: '#dcd4c7',
  line3: '#c2b9ac',
  ink: '#14110f',
  ink2: '#3f3a35',
  ink3: '#6b635a',
  ink4: '#8f877c',
  accent: '#c8102e',
  accent2: '#b00e28',
  accentSoft: '#fff1f3',
  onAccent: '#ffffff',
  gold: '#aa8236',
  gold200: '#f3e5ab',
  gold300: '#e7cf7c',
  gold400: '#d4af37',
  goldInk: '#7d5d22',
  goldSoft: '#f9f0d9',
  onyx: '#171311',
  onOnyx: '#f6efe2',
  onOnyx2: 'rgba(246,239,226,0.68)',
  rose: '#f2a7b3', roseSoft: '#fff1f3',
  ok: '#1a7f37', okSoft: '#e8f5eb',
  bad: '#c4122b', badSoft: '#fff1f3',
  info: '#0b5cad', infoSoft: '#eaf2fb',
  warn: '#8a4f00', warnSoft: '#fff7e8',
  teal: '#0f7285', tealSoft: '#e6f4f6',
  violet: '#5b45c9', violetSoft: '#f0edfb',
  navy: '#382880', navySoft: '#efedf8',
},
  grad: {
  lacquer: { colors: ['#ea2c49', '#d3152f', '#b40f29'] as const, locations: [0, 0.4, 1] as const },
  lacquerPress: { colors: ['#b40f29', '#c11030'] as const, locations: [0, 1] as const },
  stage: { colors: ['#f2395a', '#d51531', '#a50f25', '#6b0c1c'] as const, locations: [0, 0.26, 0.58, 1] as const },
  onyx: { colors: ['#25201d', '#171311', '#0d0b0a'] as const, locations: [0, 0.52, 1] as const },
  satin: { colors: ['#ffffff', '#f8f4ee'] as const, locations: [0, 1] as const },
  goldBar: { colors: ['#ecd88f', '#aa8236'] as const, locations: [0, 1] as const },
  // gold hairline that fades out (left to right)
  goldRule: { colors: ['#c9a227', 'rgba(212,175,55,0.55)', 'rgba(212,175,55,0.14)', 'rgba(212,175,55,0)'] as const, locations: [0, 0.18, 0.56, 1] as const },
  goldEdge: { colors: ['rgba(170,130,54,0)', '#aa8236', '#f3e5ab', '#d4af37', '#f3e5ab', '#aa8236', 'rgba(170,130,54,0)'] as const, locations: [0, 0.14, 0.38, 0.5, 0.62, 0.86, 1] as const },
},
  shadow: {
  card: { boxShadow: '0 1px 2px rgba(52,38,22,0.05), 0 12px 28px -14px rgba(52,38,22,0.2)' },
  btn: { boxShadow: '0 1px 2px rgba(52,38,22,0.09)' },
  glowRed: { boxShadow: '0 1px 2px rgba(126,16,34,0.4), 0 8px 22px -8px rgba(200,16,46,0.62)' },
  onyx: { boxShadow: '0 8px 18px -8px rgba(20,12,6,0.7)' },
},
};

const firstTaste = {
  color: {
  bg: '#f8f4f2',
  panel: '#ffffff',
  panel2: '#fcf9f8',
  sunk: '#f3ecea',
  head: '#faf6f5',
  chip: '#f3e9e8',
  goldTint: '#fdf6e6',
  line: '#ede3e1',
  line2: '#ddcfcd',
  line3: '#c5b2b1',
  ink: '#302122',
  ink2: '#4d2f31',
  ink3: '#715c5d',
  ink4: '#968486',
  accent: '#81494c',
  accent2: '#66393c',
  accentSoft: '#f7eced',
  onAccent: '#ffffff',
  gold: '#b7801a',
  gold200: '#f6e0a8',
  gold300: '#efc565',
  gold400: '#d9a032',
  goldInk: '#7c560f',
  goldSoft: '#fbf0d8',
  onyx: '#302122',
  onOnyx: '#f8eeec',
  rose: '#e6a5aa', roseSoft: '#fbf0f1',
  ok: '#1a7f37', okSoft: '#e8f5eb',
  bad: '#c4122b', badSoft: '#fff1f3',
  info: '#0b5cad', infoSoft: '#eaf2fb',
  warn: '#8a4f00', warnSoft: '#fff7e8',
  teal: '#0f7285', tealSoft: '#e6f4f6',
  violet: '#5b45c9', violetSoft: '#f0edfb',
  navy: '#382880', navySoft: '#efedf8',
},
  grad: {
  lacquer: { colors: ['#99595d', '#81494c', '#6d3c3f'] as const, locations: [0, 0.45, 1] as const },
  lacquerPress: { colors: ['#6d3c3f', '#774245'] as const, locations: [0, 1] as const },
  stage: { colors: ['#a86a6e', '#81494c', '#66393c', '#4d2f31'] as const, locations: [0, 0.3, 0.65, 1] as const },
  onyx: { colors: ['#4d2f31', '#3b2729', '#302122'] as const, locations: [0, 0.52, 1] as const },
  satin: { colors: ['#ffffff', '#fbf6f5'] as const, locations: [0, 1] as const },
  goldBar: { colors: ['#f3cf73', '#d9a032'] as const, locations: [0, 1] as const },
  // mustard hairline that fades out (left to right)
  goldRule: { colors: ['#d9a032', 'rgba(217,160,50,0.55)', 'rgba(217,160,50,0.14)', 'rgba(217,160,50,0)'] as const, locations: [0, 0.18, 0.56, 1] as const },
  goldEdge: { colors: ['rgba(217,160,50,0)', '#d9a032', '#f6e0a8', '#efc565', '#f6e0a8', '#d9a032', 'rgba(217,160,50,0)'] as const, locations: [0, 0.14, 0.38, 0.5, 0.62, 0.86, 1] as const },
},
  shadow: {
  card: { boxShadow: '0 1px 2px rgba(48,33,34,0.05), 0 12px 28px -14px rgba(48,33,34,0.2)' },
  btn: { boxShadow: '0 1px 2px rgba(48,33,34,0.09)' },
  glowRed: { boxShadow: '0 1px 2px rgba(77,47,49,0.4), 0 8px 22px -8px rgba(129,73,76,0.6)' },
  onyx: { boxShadow: '0 8px 18px -8px rgba(48,33,34,0.7)' },
},
};

export const BRANDS = { 'spicy-meal': spicyMeal } as const;
// The company's look for the opening, sign-in and unlock screens.
export const company = firstTaste;

// The signed-in screens wear the brand's look (Spicy Meal ERP).
export const color = spicyMeal.color;
export const grad = spicyMeal.grad;
export const shadow = spicyMeal.shadow;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32 } as const;
export const radius = { xs: 5, sm: 8, md: 10, lg: 14, xl: 18, full: 999 } as const;
// --t-xs … --t-3xl
export const text = { xxs: 11, xs: 12, sm: 13, base: 14, md: 15, lg: 17, xl: 20, xxl: 24, xxxl: 30 } as const;
export const TAP = 46; // --btn-h-lg: the big buttons drivers press

type Weight = '400' | '500' | '600' | '700';
// Inter for English, IBM Plex Sans Arabic for Arabic (the brand's own name is drawn from its logo artwork, see Wordmark).
export function font(lang: 'en' | 'ar', weight: Weight = '400'): string {
  const w = { '400': 'Regular', '500': 'Medium', '600': 'SemiBold', '700': 'Bold' }[weight];
  return lang === 'ar' ? `IBMPlexSansArabic_${weight}${w}` : `Inter_${weight}${w}`;
}
