// Location-based theme: one accent colour per country, taken from its national colours.
// Everything else stays neutral; the accent is adjusted so text on it and with it stays readable.

const ACCENT = {
  gb: '#C8102E', ie: '#169B62', fr: '#0055A4', be: '#C8A400', nl: '#F36C21', lu: '#00A3E0', de: '#DD0000',
  at: '#C8102E', ch: '#DA291C', it: '#008C45', es: '#AA151B', pt: '#046A38', ad: '#0018A8', mc: '#CE1126',
  gr: '#0D5EAF', mt: '#CF142B', cy: '#D57800', hr: '#D2001E', si: '#005DA4', ba: '#002395', rs: '#C6363C',
  me: '#C40308', al: '#E41E20', mk: '#D20000', bg: '#00966E', ro: '#002B7F', hu: '#477050', sk: '#0B4EA2',
  cz: '#11457E', pl: '#DC143C', lt: '#006A44', lv: '#9E3039', ee: '#0072CE', fi: '#002F6C', se: '#006AA7',
  no: '#BA0C2F', dk: '#C8102E', is: '#02529C', ua: '#0057B7', tr: '#E30A17', ge: '#E8112D', am: '#D90012',
  ma: '#C1272D', dz: '#006233', tn: '#E70013', eg: '#C8102E', sn: '#00853F', za: '#007749', ke: '#BB0000',
  tz: '#1EB53A', il: '#0038B8', jo: '#007A3D', ae: '#00732F', qa: '#8A1538', om: '#DB161B', in: '#FF671F',
  lk: '#8D153A', np: '#DC143C', th: '#A51931', vn: '#DA251D', kh: '#032EA1', la: '#CE1126', my: '#010066',
  sg: '#EF3340', id: '#CE1126', ph: '#0038A8', cn: '#DE2910', hk: '#DE2910', tw: '#000095', kr: '#0047A0',
  jp: '#BC002D', au: '#00843D', nz: '#00247D', us: '#B31942', ca: '#D52B1E', mx: '#006847', cu: '#002A8F',
  do: '#002D62', cr: '#002B7F', pa: '#DA121A', co: '#003893', pe: '#D91023', cl: '#0039A6', ar: '#3E86C6',
  uy: '#0038A8', br: '#009739', bo: '#007934', ec: '#034EA2', ve: '#CF142B'
};
const NEUTRAL = '#3D5A80';

const hex2rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lum = h => { const [r, g, b] = hex2rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b, t) => { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map((v, i) => v + (y[i] - v) * t)); };

/** move a colour toward black (or white) until it reaches the contrast ratio against `bg` */
export function readable(color, bg, ratio = 4.5) {
  const toward = lum(bg) > 0.5 ? '#000000' : '#ffffff';
  let c = color;
  for (let t = 0; t <= 1 && contrast(c, bg) < ratio; t += 0.05) c = mix(color, toward, t);
  return c;
}

export const accentFor = cc => ACCENT[String(cc || '').toLowerCase()] || NEUTRAL;

export const LIGHT_BG = '#ffffff', DARK_BG = '#121212';

export function applyTheme(cc) {
  const base = accentFor(cc);
  const light = readable(base, LIGHT_BG), dark = readable(base, DARK_BG);
  const r = document.documentElement.style;
  r.setProperty('--accent-l', light);
  r.setProperty('--accent-d', dark);
  const dk = matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dk ? DARK_BG : LIGHT_BG);
  return { light, dark };
}
