/* Shared helpers: header/footer, storage, escaping, toast, copy */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const BRAND = 'BriefReady';

const KEY_RESULT = 'briefready:result';
const KEY_INPUT = 'briefready:input';
const store = (() => { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return localStorage; } catch { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; } })();
export const save = (k, v) => { try { store.setItem(k, JSON.stringify(v)); } catch {} };
export const load = (k) => { try { return JSON.parse(store.getItem(k)); } catch { return null; } };
export const drop = (k) => { try { store.removeItem(k); } catch {} };
export const saveResult = (r) => save(KEY_RESULT, r);
export const loadResult = () => { const r = load(KEY_RESULT); return r && r.version === 2 ? r : null; };
export const saveInput = (t) => save(KEY_INPUT, t);
export const loadInput = () => load(KEY_INPUT) || '';

export const ICON = {
  logo: '<svg viewBox="0 0 24 24"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>',
  q: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/></svg>',
  x: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
};

export function mountChrome(active, light = true) {
  const links = [['index.html', 'Home'], ['input.html', 'Analyse'], ['analysis.html', 'Results'], ['brief.html', 'Brief'], ['about.html', 'How it works']];
  const h = document.getElementById('site-header');
  if (h) h.innerHTML = `<header class="nav ${light ? 'light' : ''}" id="nav"><div class="wrap">
    <a class="logo" href="index.html" aria-label="${BRAND} home"><i>${ICON.logo}</i>${BRAND}</a>
    <nav class="links" aria-label="Primary">${links.map(([u, t]) => `<a href="${u}" ${u === active ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div style="display:flex;gap:10px;align-items:center"><a class="btn btn-primary btn-sm" href="input.html">Try it free ${ICON.arrow}</a>
    <button class="burger" aria-label="Menu" aria-expanded="false" id="burger">☰</button></div></div></header>`;
  document.getElementById('burger')?.addEventListener('click', (e) => { const n = document.getElementById('nav'); n.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', n.classList.contains('open')); });
  const f = document.getElementById('site-footer');
  if (f) f.innerHTML = `<footer class="f"><div class="wrap"><div><div class="logo" style="color:#fff"><i>${ICON.logo}</i>${BRAND}</div><p style="margin-top:8px">Clear briefs before work begins. No sign-up, no API key.</p></div>
    <nav>${links.map(([u, t]) => `<a href="${u}">${t}</a>`).join('')}</nav></div></footer>`;
}

let toastTimer;
export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}
export async function copyText(text, okMsg = 'Copied to clipboard') {
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch {} a.remove(); }
  toast(okMsg);
}
export function reveal() {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) return els.forEach((e) => e.classList.add('in'));
  const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: 0.12 });
  els.forEach((e) => io.observe(e));
}

export const EXAMPLES = {
  'Vague website': 'Build a modern website quickly',
  'Customer portal': "Hi team, we need a modern B2B customer portal for our logistics business with a fast and attractive design. Clients need to log in to view their monthly invoices, download PDF receipts, and track active shipments. Our internal staff should have an admin panel to upload new invoices and update shipment statuses. It needs to be very user-friendly on both desktop and mobile, and we'd like to launch sometime next quarter.",
  'Clear-ish brief': "I need a 5 page website for my bakery: Home, About, Menu and Contact. I will provide the logo and photos. Must be live by 15 March 2026, budget is $800. Use WordPress or Shopify. Maybe add online ordering if possible, similar to Domino's. No login needed.",
};

/* highlight source text with marks (c = confirmed quote, u = unclear, v = vague word) */
export function highlight(text, marks) {
  const bit = { c: 1, u: 2, v: 4 };
  const flags = new Uint8Array(text.length);
  (marks || []).forEach((m) => { for (let i = Math.max(0, m.start); i < Math.min(text.length, m.end); i++) flags[i] |= bit[m.type]; });
  let out = '', i = 0;
  while (i < text.length) {
    let j = i; while (j < text.length && flags[j] === flags[i]) j++;
    const seg = esc(text.slice(i, j)), f = flags[i];
    out += !f ? seg : `<mark class="${f & 4 ? 'v' : f & 2 ? 'u' : 'c'}">${seg}</mark>`;
    i = j;
  }
  return out;
}
