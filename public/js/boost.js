/* Reqwise boost layer: spelling-mistake tolerance + Hinglish/Hindi support.
 * It rewrites the request into plain English ONLY for matching, then maps every
 * quote and highlight back to the client's ORIGINAL words. No API key needed. */
import { analyse as core } from './engine.js';

const W = (w) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${w})(?![\\p{L}\\p{M}\\p{N}])`, 'giu');

/* [pattern, replacement] — order matters, longer phrases first */
const RULES = [
  [W('(\\d+)\\s*(?:din|dino|days?)\\s*(?:me|mein|ke andar|tak)'), (m) => `within ${m[1]} days`],
  [W('(\\d+)\\s*(?:hafte|hafta|haphte|saptah|हफ्ते)\\s*(?:me|mein|ke andar|tak)'), (m) => `within ${m[1]} weeks`],
  [W('(\\d+)\\s*(?:mahine|mahina|maheene|महीने)\\s*(?:me|mein|ke andar|tak)'), (m) => `within ${m[1]} months`],
  [W('(\\d{1,2}\\s+[A-Za-z]{3,9}(?:\\s+\\d{4})?)\\s+tak'), (m) => `by ${m[1]}`],
  [W('agle mahine|agla mahina'), () => 'next month'],
  [W('agle hafte|agla hafta'), () => 'next week'],
  [W('agle saal'), () => 'next year'],
  [W('is mahine'), () => 'this month'],
  [W('bahut saare|bahut sare'), () => 'lots of'],
  [W('sab ?kuch|sabkuch|सब कुछ'), () => 'everything'],
  [W('hamare baare mein|hamare bare mein'), () => 'about us'],
  [W('jaldi|jldi|jaldi se|turant|जल्दी'), (m) => (/turant/i.test(m[0]) ? 'immediately' : 'quickly')],
  [W('sundar|khubsurat|khoobsurat|aakarshak|सुंदर|खूबसूरत'), () => 'attractive'],
  [W('aadhunik|आधुनिक'), () => 'modern'],
  [W('saral|सरल'), () => 'simple'],
  [W('aasan|asaan|aasaan|आसान'), () => 'easy'],
  [W('tez|तेज़|तेज'), () => 'fast'],
  [W('chahiye|chahie|chahta hu|chahti hu|chahte hain|चाहिए'), () => 'need'],
  [W('banana|banani|banao|banwana|banwani|banvana|banvani|बनाना|बनानी'), () => 'build'],
  [W('mujhe|hamein|humein|humko|hamen'), () => 'I'],
  [W('mera|meri|mere|hamara|hamari|hamare'), () => 'our'],
  [W('ek|एक'), () => 'a'],
  [W('aur|और'), () => 'and'],
  [W('kuch'), () => 'some'],
  [W('bajat|budjet|बजट'), () => 'budget'],
  [W('rupaye|rupay|rupaiye|रुपये'), () => 'rupees'],
  [W('bhugtan|bhugtaan|भुगतान'), () => 'payment'],
  [W('grahak|graahak|ग्राहक'), () => 'customers'],
  [W('sevayein|sevayen|seva|sewa'), () => 'services'],
  [W('sampark|संपर्क'), () => 'contact'],
  [W('वेबसाइट'), () => 'website'],
  [W('लॉगिन'), () => 'login'],
  [W('ऐप|एप'), () => 'app'],
];

/* words the engine understands; misspellings of these are fixed */
const VOCAB = ['website', 'webpage', 'application', 'portal', 'dashboard', 'login', 'payment', 'payments', 'invoice', 'invoices', 'download', 'downloads',
  'shipment', 'shipments', 'tracking', 'booking', 'bookings', 'appointment', 'appointments', 'customer', 'customers', 'mobile', 'responsive', 'deadline',
  'budget', 'modern', 'quickly', 'attractive', 'beautiful', 'professional', 'simple', 'secure', 'ecommerce', 'checkout', 'catalogue', 'catalog', 'product',
  'products', 'contact', 'services', 'portfolio', 'gallery', 'newsletter', 'analytics', 'reports', 'notifications', 'registration', 'password', 'account',
  'accounts', 'integration', 'integrate', 'database', 'wordpress', 'shopify', 'multilingual', 'translation', 'search', 'filter', 'upload', 'subscription',
  'testimonials', 'homepage', 'responsive', 'friendly', 'scalable', 'reliable', 'minimal', 'creative', 'urgent', 'immediately', 'february', 'september',
  'november', 'december', 'wednesday', 'thursday', 'saturday', 'january', 'quarter', 'staff', 'admin', 'panel', 'design', 'designer', 'developer'];
const STOP = new Set(['simply', 'modest', 'modem', 'decimal', 'products', 'designs', 'quarters', 'staffs']);
const VSET = new Set(VOCAB);

function dist(a, b) { // Damerau–Levenshtein, small strings only
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function fixWord(w) {
  const l = w.toLowerCase();
  if (l.length < 6 || VSET.has(l) || STOP.has(l)) return null;
  const max = l.length >= 9 ? 2 : 1;
  let best = null, bd = 99;
  for (const v of VOCAB) {
    if (v[0] !== l[0] || Math.abs(v.length - l.length) > max) continue;
    const x = dist(l, v);
    if (x <= max && x < bd) { bd = x; best = v; }
  }
  if (!best) return null;
  return w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase() ? best[0].toUpperCase() + best.slice(1) : best;
}

/* rewrite text while tracking where every new character came from */
function rewrite(text, pm, re, fn) {
  let out = '', npm = [], last = 0;
  const copy = (from, to) => { for (let i = from; i < to; i++) npm.push(pm[i]); out += text.slice(from, to); };
  for (const m of text.matchAll(re)) {
    const rep = fn(m); if (rep == null || rep === m[0]) continue;
    copy(last, m.index);
    const s = pm[m.index], e = pm[m.index + m[0].length];
    for (let k = 0; k < rep.length; k++) npm.push(k < rep.length / 2 ? s : e);
    out += rep; last = m.index + m[0].length;
  }
  copy(last, text.length); npm.push(pm[text.length]);
  return { text: out, pm: npm };
}

export function analyse(rawText) {
  const orig = String(rawText ?? '').replace(/\r\n?/g, '\n').trim();
  let cur = { text: orig, pm: Array.from({ length: orig.length + 1 }, (_, i) => i) };
  let hinglish = false;
  try {
    for (const [re, fn] of RULES) cur = rewrite(cur.text, cur.pm, re, fn);
    hinglish = cur.text !== orig;
    cur = rewrite(cur.text, cur.pm, /[A-Za-z]{6,}/g, (m) => fixWord(m[0]));
  } catch { cur = { text: orig, pm: Array.from({ length: orig.length + 1 }, (_, i) => i) }; }

  const r = core(cur.text);
  const back = (s, e) => { const a = cur.pm[Math.min(s, cur.pm.length - 1)], b = cur.pm[Math.min(e, cur.pm.length - 1)]; return [a, Math.max(a, b)]; };
  const fix = (x) => { if (typeof x.start !== 'number') return x; const [a, b] = back(x.start, x.end); return { ...x, start: a, end: b, quote: x.quote !== undefined ? orig.slice(a, b) : x.quote }; };
  r.confirmed = r.confirmed.map(fix); r.unclear = r.unclear.map(fix);
  r.marks = r.marks.map(fix);
  r.vagueTerms = r.vagueTerms.map((v) => { const f = fix(v); return { ...f, term: orig.slice(f.start, f.end) || v.term }; });
  if (hinglish) r.title = r.projectType ? `${r.projectType} project` : 'Client project';
  r.sourceText = orig; r.wordCount = orig.split(/\s+/).filter(Boolean).length;

  const recognised = r.score.confirmed + r.score.unclear;
  r.lowConfidence = r.wordCount >= 3 && recognised <= 1;
  return r;
}
export default analyse;