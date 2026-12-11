/* Reqwise analysis engine
 * ---------------------------------------------------------------
 * Deterministic, rule-based analysis of a raw project request.
 * No API key, no network, no AI service: it runs identically in the
 * browser and in Node, so the site can never fail with a key error.
 *
 * Principle: nothing is invented. Every "confirmed" item carries an
 * exact quote (a verbatim substring) from the client's request. Anything
 * vague becomes "unclear"; anything a builder must know but the client
 * never said becomes "missing".
 */

const NUM = '\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a|an';
const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

/* ---------- 1. Vague wording lexicon ---------- */
const VAGUE = [
  {
    id: 'style', topic: 'Look and feel', cat: 'SUBJECTIVE AESTHETIC', priority: 'Medium', key: 'design',
    re: /\b(modern|trendy|sleek|stylish|fresh|cutting[- ]edge|state[- ]of[- ]the[- ]art|attractive|beautiful|pretty|good[- ]looking|eye[- ]catching|stunning|awesome|amazing|elegant|polished|catchy|creative|unique|premium|clean|minimal(?:ist)?|professional(?! services))\b/gi,
    why: (t) => `“${t}” is a matter of taste. Two people will picture two different designs.`,
    ask: 'Could you share 2–3 websites or apps whose look you like (and one you dislike), plus any logo, brand colours or fonts we should use?'
  },
  {
    id: 'usability', topic: 'Ease of use', cat: 'USABILITY CLAIM', priority: 'Medium', key: 'usability',
    re: /\b(user[- ]friendly|easy to use|easy[- ]to[- ]use|intuitive|seamless|smooth|simple|easy|effortless|hassle[- ]free|easy to (?:manage|update|maintain))\b/gi,
    why: (t) => `“${t}” has no test attached. There is no way to show it has been achieved.`,
    ask: 'What should a first-time user be able to do without help, and how quickly? (For example: “place an order in under 2 minutes”.)'
  },
  {
    id: 'perf', topic: 'Speed / performance', cat: 'UNMEASURED PERFORMANCE', priority: 'Medium', key: 'performance',
    re: /\b(fast(?!\s+turnaround)|speedy|lightning[- ]fast|high[- ]performance|snappy|quick to load|loads? quickly)\b/gi,
    why: (t) => `“${t}” can mean a 1-second page or a 5-second page. No target is given.`,
    ask: 'What speed counts as “fast” for you? (For example: pages load in under 2 seconds on a mobile connection.)'
  },
  {
    id: 'urgency', topic: 'Delivery date', cat: 'UNDEFINED TIMELINE', priority: 'High', key: 'deadline',
    re: /\b(quickly|asap|a\.s\.a\.p|as soon as possible|urgent(?:ly)?|soon|immediately|right away|rapidly|in no time|short (?:time|notice)|tight deadline|at the earliest|fast turnaround|quick turnaround|rush)\b/gi,
    why: (t) => `“${t}” is a feeling, not a date. It could mean 3 days or 3 months.`,
    ask: 'What is the exact date the work must be delivered or launched, and is anything (an event, a campaign) depending on it?'
  },
  {
    id: 'reltime', topic: 'Delivery date', cat: 'RELATIVE DEADLINE', priority: 'High', key: 'deadline',
    re: /\b((?:sometime\s+)?next (?:quarter|month|week|year)|this (?:quarter|year|month)|sometime(?: soon)?|(?:early|late|mid)[- ](?:next )?(?:week|month|quarter|year)|end of (?:the )?(?:week|month|quarter|year)|by (?:the )?(?:summer|winter|spring|autumn|fall)|(?:a )?(?:couple|few) of (?:days|weeks|months)|a few (?:days|weeks|months)|shortly|in a while|when (?:you|we) can|whenever)\b/gi,
    why: (t) => `“${t}” moves depending on today’s date and who is reading it, so it cannot be scheduled.`,
    ask: 'Please give an exact calendar date for the launch, and say whether it is a hard deadline or a target.'
  },
  {
    id: 'quality', topic: 'Quality bar', cat: 'UNMEASURED QUALITY', priority: 'Medium', key: 'quality',
    re: /\b(scalable|robust|reliable|secure|safe|powerful|flexible|future[- ]proof|enterprise[- ]grade|stable|high[- ]quality|top[- ]notch|world[- ]class|best[- ]in[- ]class|industry[- ]standard|perfect|best)\b/gi,
    why: (t) => `“${t}” is a quality claim with no number behind it.`,
    ask: 'What are the real limits? (For example: how many users at once, expected uptime, what data is sensitive, any required standards.)'
  },
  {
    id: 'quantity', topic: 'How many', cat: 'UNDEFINED QUANTITY', priority: 'Medium', key: 'quantity',
    re: /\b(a few|several|some|many|lots of|a lot of|multiple|various|numerous|a number of|a bunch of|a couple of|plenty of)\b(?=\s+\w)/gi,
    why: (t) => `“${t}” hides the real number, and the number decides the effort.`,
    ask: 'Please give an exact number or a list for this. (For example: “5 pages: Home, About, Services, Blog, Contact”.)'
  },
  {
    id: 'open', topic: 'Scope boundary', cat: 'OPEN-ENDED SCOPE', priority: 'High', key: 'scope',
    re: /\b(etc\.?|and so on|and more|and stuff|and others|things like|something like|or something|as needed|as required|whatever|anything else|kind of|sort of|and the like|the usual|standard features|basic|typical|usual)\b/gi,
    why: (t) => `“${t}” leaves the edge of the work undefined, so the scope can grow without anyone agreeing to it.`,
    ask: 'Please list every item that must be included. Which are “must-have for launch” and which are “nice to have later”?'
  },
  {
    id: 'unbounded', topic: 'Scope boundary', cat: 'UNBOUNDED SCOPE', priority: 'High', key: 'scope',
    re: /\b(everything|all (?:the )?features|full[- ]featured|fully functional|end[- ]to[- ]end|complete (?:solution|system|platform|website)|all[- ]in[- ]one)\b/gi,
    why: (t) => `“${t}” can’t be estimated, because there is no list of what “everything” includes.`,
    ask: 'Which specific features make up the first release? A rough list is fine.'
  },
  {
    id: 'budget', topic: 'Budget', cat: 'UNDEFINED BUDGET', priority: 'High', key: 'budget',
    re: /\b(cheap(?:ly)?|affordabl[ey]|low[- ]cost|budget[- ]friendly|reasonable (?:price|cost|budget|rate)s?|not (?:too )?expensive|within (?:my |our )?budget|competitive (?:price|rate)s?|low budget|small budget)\b/gi,
    why: (t) => `“${t}” means something different to client and builder.`,
    ask: 'What is your budget, as a fixed amount or a range? That lets us propose what fits.'
  },
  {
    id: 'seo', topic: 'Search visibility', cat: 'UNMEASURED REQUIREMENT', priority: 'Medium', key: 'seo',
    re: /\b(seo[- ]friendly|seo|search engine optimi[sz]ed?|optimi[sz]ed for search|rank(?:ing)? (?:on|in) google|google ranking)\b/gi,
    why: (t) => `“${t}” can mean basic page titles or a months-long marketing campaign.`,
    ask: 'What does SEO mean here: technical basics only (titles, speed, sitemap), or ongoing keyword work with a target ranking?'
  },
  {
    id: 'behaviour', topic: 'Behaviour', cat: 'UNDEFINED BEHAVIOUR', priority: 'Medium', key: 'behaviour',
    re: /\b(interactive|dynamic|engaging|animations?|ai[- ]powered|smart|intelligent|automated|automatic(?:ally)?|automation|personali[sz]ed|real[- ]time)\b/gi,
    why: (t) => `“${t}” doesn’t say what the system should actually do, or when.`,
    ask: 'What exactly should happen, and what triggers it? (For example: “when an invoice is uploaded, the customer gets an email”.)'
  },
  {
    id: 'unseen', topic: 'Unwritten context', cat: 'REFERS TO UNSEEN CONTEXT', priority: 'High', key: 'context',
    re: /\b(as discussed|as we talked|as per our (?:call|chat|meeting|discussion)|as agreed|like last time|as before|same as before|as usual|you know what i mean|as mentioned)\b/gi,
    why: (t) => `“${t}” points to a conversation this brief can’t see. Only written details can be relied on.`,
    ask: 'Please restate what was agreed in that conversation in writing, so the brief matches your expectations.'
  },
];

const REFERENCE_RE = /\b(similar to|same as|just like|something like|inspired by|in the style of|along the lines of|like)\s+(?:the\s+)?([A-Z][\w'’\-]*(?:\.[\w'’\-]+)*(?:\s+[A-Z][\w'’\-]*(?:\.[\w'’\-]+)*)?)/g;

/* ---------- 2. Concrete feature catalogue ---------- */
const F = (id, cat, title, detail, re, deliverable) => ({ id, cat, title, detail, re, deliverable });
const FEATURES = [
  F('auth', 'Feature', 'User accounts and login', 'Users need an account or a login.', /\b(log ?in|log ?on|sign ?in|sign ?up|register(?:ed)?|registration|user accounts?|authenticat\w+|passwords?)\b/gi, 'User accounts and login'),
  F('admin', 'Feature', 'Admin / content management', 'Someone on the client side must manage content or data.', /\b(admin(?:istrator)?(?:\s+(?:panel|dashboard|area|side|interface|portal|section))?|back ?office|cms|content management|manage (?:the |their |our )?(?:content|products|orders|users|listings|posts|data)|update (?:the |their |our )?(?:content|products|prices))\b/gi, 'Admin area for managing content or data'),
  F('payments', 'Feature', 'Online payments', 'Payments or checkout are part of the request.', /\b(payments?|pay online|checkout|stripe|razorpay|paypal|credit cards?|debit cards?|upi|apple pay|google pay|billing|subscriptions?)\b/gi, 'Payment / checkout flow'),
  F('invoices', 'Feature', 'Invoices', 'Invoices are shown, created or managed.', /\b(invoices?|receipts?)\b/gi, 'Invoice handling (view / upload)'),
  F('downloads', 'Feature', 'Downloads and exports', 'Users can download or export files.', /\b(download\w*|export\w*|pdf|csv|excel|spreadsheets?)\b/gi, 'File downloads / exports'),
  F('tracking', 'Feature', 'Tracking and status updates', 'Users can follow the status of something.', /\b(track(?:ing)?|order status|shipments?|delivery status|status updates?|progress)\b/gi, 'Status / tracking view'),
  F('search', 'Feature', 'Search and filtering', 'Users can search, filter or sort content.', /\b(search|filter(?:s|ing)?|sort(?:ing)?)\b/gi, 'Search and filtering'),
  F('forms', 'Feature', 'Forms', 'The site collects input through forms.', /\b(contact form|inquiry form|enquiry form|lead form|quote request|get a quote|forms?)\b/gi, 'Forms (with submission handling)'),
  F('booking', 'Feature', 'Booking / scheduling', 'Users can book or schedule something.', /\b(bookings?|book (?:a|an|online|appointments?|tables?|slots?)|appointments?|reservations?|scheduling)\b/gi, 'Booking / scheduling'),
  F('chat', 'Feature', 'Chat / messaging', 'Users can chat or message.', /\b(live chat|chat ?bot|chat|messaging|whatsapp)\b/gi, 'Chat / messaging'),
  F('notify', 'Feature', 'Notifications', 'Users receive notifications or reminders.', /\b(notifications?|email alerts?|e-?mail notifications?|sms|reminders?|push notifications?)\b/gi, 'Notifications / reminders'),
  F('newsletter', 'Feature', 'Newsletter signup', 'Visitors can subscribe to updates.', /\b(newsletters?|mailing list|subscribe)\b/gi, 'Newsletter signup'),
  F('lang', 'Feature', 'Multiple languages', 'More than one language is mentioned.', /\b(multi-?lingual|multiple languages|bilingual|translations?|languages)\b/gi, 'Multi-language support'),
  F('analytics', 'Feature', 'Analytics and reports', 'Reports, analytics or statistics are expected.', /\b(analytics|reports?|reporting|statistics|metrics|kpis?)\b/gi, 'Analytics / reporting'),
  F('social', 'Feature', 'Social media', 'Social platforms are part of the request.', /\b(social media|instagram|facebook|twitter|linkedin|youtube|share buttons?)\b/gi, 'Social media links / feeds'),
  F('maps', 'Feature', 'Maps / locations', 'A map or location feature is expected.', /\b(google maps?|maps?|store locator)\b/gi, 'Map / location display'),
  F('reviews', 'Feature', 'Reviews / testimonials', 'Reviews or testimonials appear on the site.', /\b(reviews?|ratings?|testimonials?)\b/gi, 'Reviews / testimonials'),
  F('upload', 'Feature', 'File uploads', 'Users or staff upload files.', /\b(upload\w*|attachments?|file sharing)\b/gi, 'File upload'),
  F('roles', 'Feature', 'Different user types', 'More than one type of user is implied.', /\b(user roles?|roles?|permissions?|access levels?|internal staff|staff members?|internal team|moderators?)\b/gi, 'User roles and permissions'),
  F('shop', 'Feature', 'Products / catalogue', 'Products, ordering or inventory are involved.', /\b(shopping cart|cart|catalog(?:ue)?|products?|inventory|stock levels?|orders?|ordering)\b/gi, 'Product catalogue / ordering'),
  F('responsive', 'Feature', 'Works on named devices', 'The client named the devices it must work on.', /\b(mobile(?!\s+app)|responsive|tablets?|desktops?|smartphones?|all devices|cross-?browser)\b/gi, 'Responsive layout for the named devices'),
  F('effects', 'Feature', 'Visual effects', 'Specific visual effects are named.', /\b(parallax|dark mode|video background|3d)\b/gi, 'Visual effects / dark mode'),
];

const PAGE_NAMES = [
  ['Home', /\bhome(?:\s?page)?\b/i], ['Menu', /\bmenu\b/i], ['About', /\babout(?:\s+(?:us|page|section|me))?\b/i],
  ['Services', /\bservices?\b/i], ['Contact', /\bcontact(?:\s+(?:us|page))?\b/i],
  ['Pricing', /\b(?:pricing|plans)\b/i], ['Blog', /\b(?:blog|news|articles)\b/i],
  ['Portfolio', /\b(?:portfolio|case studies|our work)\b/i], ['Gallery', /\bgallery\b/i],
  ['FAQ', /\bfaqs?\b/i], ['Team', /\b(?:team|our people)\b/i], ['Careers', /\b(?:careers|jobs)\b/i],
  ['Testimonials', /\btestimonials?\b/i], ['Privacy / Terms', /\b(?:privacy policy|terms(?: of service| and conditions)?)\b/i],
];

const TECH_SRC = 'react(?: native)?|next\.?js|vue(?:\.js)?|angular|svelte|wordpress|shopify|wix|squarespace|webflow|woocommerce|laravel|django|flask|node(?:\.js)?|express|php|python|java|flutter|swift|kotlin|figma|tailwind|bootstrap|mongodb|postgres(?:ql)?|mysql|firebase|aws|vercel|netlify|heroku|render';
const TECH_RE = new RegExp(`\\b(${TECH_SRC})\\b`, 'gi');
const NAMED_SYSTEM_RE = /\b(stripe|razorpay|paypal|zapier|quickbooks|tally|zoho|salesforce|hubspot|mailchimp|slack|whatsapp|google [a-z]+|shopify|woocommerce|twilio|sendgrid|firebase|aws|sap|odoo|notion|airtable)\b/i;
const INTEGRATION_RE = /\b(api|integrat\w+|connect(?:ed)? (?:with|to)|sync(?:hroni[sz]e)?|webhooks?|crm|erp)\b/gi;

const TYPES = [
  { id: 'store', re: /\b(e-?commerce|online (?:store|shop)|web ?shop|store ?front|marketplace|(?:a|an|the|our) shop)\b/i, label: 'Online store' },
  { id: 'mobile', re: /\b(mobile app(?:lication)?|ios app|android app|iphone app)\b/i, label: 'Mobile app' },
  { id: 'portal', re: /\b((?:customer |client |vendor |partner |member |student |employee |b2b )?portal)\b/i, label: 'Portal' },
  { id: 'webapp', re: /\b(web ?app(?:lication)?|saas|dashboard|crm|management system|admin system|platform)\b/i, label: 'Web application' },
  { id: 'landing', re: /\blanding page\b/i, label: 'Landing page' },
  { id: 'site', re: /\b(web ?site|web ?page|site|portfolio|blog)\b/i, label: 'Website' },
];

const SUPPLIED_RE = /\b(?:we|i)(?:'ll| will| can| shall)?\s+(?:provide|supply|send|share|give|have)\b[^.;,]{0,60}|\b(?:content|copy|text|images?|photos?|logo|branding|designs?|mockups?|wireframes?) (?:is|are|will be) (?:ready|provided|supplied)\b|\bhave (?:the |our |a |all )?(?:logo|content|copy|images|photos|branding|brand guidelines|designs?|mockups?|wireframes?)\b|\bbrand(?:ing)? guidelines?\b|\bfigma\b/gi;
const BUILDER_WRITES_RE = /\b(?:you|your team|the developer|the designer|builder)\s+(?:will\s+)?(?:write|create|prepare|source|take care of)\s+(?:the\s+)?(?:content|copy|text|images)|\bcopy-?writing\b/i;
const DATE_RES = [
  new RegExp(`\\b(?:by|before|until|till|on|from)\\s+(?:the\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?(?:${MONTH})\\b\\.?(?:\\s+\\d{1,2}(?:st|nd|rd|th)?(?!\\d))?(?:,?\\s+\\d{4})?`, 'gi'),
  new RegExp(`\\b(?:within|in|over|under|inside)\\s+(?:the next\\s+)?(?:${NUM})\\s+(?:business\\s+|working\\s+)?(?:days?|weeks?|months?)\\b`, 'gi'),
  /\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g, /\b\d{4}-\d{2}-\d{2}\b/g, /\bq[1-4]\s*(?:of\s*)?\d{4}\b/gi,
  new RegExp(`\\b(?:end of|middle of|start of|beginning of|mid)[- ](?:the\\s+)?(?:${MONTH})\\b`, 'gi'),
];
DATE_RES.push(
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTH})\\b(?:,?\\s+\\d{4})?`, 'gi'),
  new RegExp(`\\b(?:${MONTH})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4})?`, 'gi'),
);
VAGUE.push({
  id: 'weekday', topic: 'Delivery date', cat: 'RELATIVE DEADLINE', priority: 'High', key: 'deadline',
  re: /\b(?:(?:next|this|coming|by|before|on)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|tomorrow|tonight|next weekend|this weekend|end of day|eod)\b/gi,
  why: (t) => `“${t}” depends on today’s date, so it is not an exact deadline.`,
  ask: 'Please give the exact calendar date (day, month, year) and say whether it is a hard deadline or a target.'
});
FEATURES.find((f) => f.id === 'payments').re = /\b(payments?|pay online|checkout|stripe|razorpay|paypal|credit cards?|debit cards?|upi|apple pay|google pay|billing|subscriptions?|pay(?:ing)? (?:by|with|via|using)|card payments?|net ?banking|cash on delivery)\b/gi;

const BUDGET_RES = [
  /(?:[$€£₹]|\busd|\binr|\brs\.?|\beur|\bgbp)\s?\d[\d,.]*\s*(?:k\b|lakhs?|lacs?|crores?|million|m\b)?/gi,
  /\b\d[\d,.]*\s*(?:k\s*)?(?:usd|inr|eur|gbp|dollars?|rupees?|euros?)\b/gi,
  /\bbudget\b[^.;]{0,25}\d/gi,
];
const AUDIENCE_RES = [
  /\b(b2b|b2c)\b/gi,
  /\b(?:customers?|clients?|students?|patients?|members?|vendors?|suppliers?|visitors?|users?|shoppers?|buyers?|teachers?|parents?|doctors?|farmers?|employees)\s+(?:need|needs|should|must|can|will|want|wants)\b/gi,
  /\b(?:for|serve|serving|targeting|aimed at|used by)\s+(?:our |my |the |small |local )?(?:customers?|clients?|students?|patients?|members?|vendors?|suppliers?|visitors?|users?|shoppers?|buyers?|teachers?|parents?|doctors?|farmers?|employees|businesses)\b/gi,
];
const HEDGE_RE = /\b(maybe|perhaps|possibly|might|could be|would be nice|nice to have|if possible|if budget allows|if time permits|not sure|ideally|preferably|i think|tbd|to be decided|we(?:'ll| will) see|optional(?:ly)?|eventually|down the line|phase 2|later on?)\b/i;
const HEDGE_ONLY_RE = /^(?:if possible|if budget allows|if time permits|ideally|optionally|preferably|but optional|not mandatory|later|maybe|perhaps)$/i;
const NEG_RE = /\b(?:no|not|don'?t|do not|doesn'?t|without|never|neither|nor|skip|exclude|excluding|except)\b[^.;,]{0,25}$/i;
const DONE_RE = /\b(done when|definition of done|acceptance criteri\w+|success (?:criteri\w+|means|is when)|will be (?:complete|finished|done) when|go[- ]live criteri\w+|measure of success|signed? ?off|sign-?off)\b/i;
const REVISION_RE = /\b(revisions?|rounds? of (?:changes|feedback|edits)|review cycles?|approv(?:e|al|ed))\b/i;
const HOSTING_RE = /\b(host(?:ing|ed)?|domain|deploy\w*|server|vercel|netlify|aws|heroku|render|cpanel)\b/i;
const SUPPORT_RE = /\b(maintenance|post-?launch|support after|after launch|handover|training|warranty|ongoing support)\b/i;
const COMPLIANCE_RE = /\b(gdpr|hipaa|compliance|privacy|ssl|https|encrypt\w*|pci|data protection|regulat\w+)\b/i;
const DATA_SOURCE_RE = /\b(existing|current|legacy|migrat\w+|import\w*|database|excel|spreadsheet|csv|erp|crm|already have)\b/i;
const SIGNUP_RE = /\b(sign ?up|self[- ]register|registration|invite|invitation|created by|we(?:'ll| will) create|admin creates|onboard\w*)\b/i;
const ROLE_RULES_RE = /\b(permissions?|access levels?|can only (?:see|view)|only (?:see|view)|role-?based)\b/i;
const PLATFORM_APP_RE = /\b(ios|android|iphone|cross[- ]platform|react native|flutter)\b/i;
const PAYMENT_PROVIDER_RE = /\b(stripe|razorpay|paypal|square|adyen|braintree|upi|apple pay|google pay|payu|cashfree)\b/i;

/* ---------- helpers ---------- */
const NUMWORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const lc = (s) => s.toLowerCase();
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function* matchAll(re, text) {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m;
  while ((m = r.exec(text)) !== null) {
    if (m[0] === '') { r.lastIndex++; continue; }
    yield m;
  }
}

/* Split into sentences, then clauses. All offsets point into the ORIGINAL text,
   so every quote is a verbatim substring. */
function segment(text) {
  const masked = text
    .replace(/\b(?:e\.g|i\.e|etc|vs|approx|incl|mr|mrs|ms|dr|inc|ltd|co|a\.s\.a\.p)\./gi, (m) => m.replace(/\./g, '\u0001'))
    .replace(/(^|\n)([ \t]*\d+)\./g, (m, a, b) => a + b + '\u0001');
  const sentences = [];
  for (const m of masked.matchAll(/[^\n.!?]+(?:[.!?]+(?=\s|$)|(?=\n)|$)/g)) {
    let start = m.index, end = m.index + m[0].length;
    let s = masked.slice(start, end);
    const lead = s.match(/^\s*(?:[-*•–—]|\d+[\u0001.)])?\s*/);
    start += lead[0].length;
    s = masked.slice(start, end).replace(/[\s.!?]+$/, '');
    end = start + s.length;
    if (s.trim().length > 1) sentences.push({ start, end, masked: s });
  }
  const clauses = [];
  sentences.forEach((sen, si) => {
    const delim = /\s*;\s*|\s*,\s*(?:and\s+|but\s+|plus\s+|also\s+|or\s+)?|\s+(?:but|plus|as well as|and also)\s+|\s+[-–—]\s+|:\s+/g;
    let last = 0; const parts = [];
    for (const d of sen.masked.matchAll(delim)) { parts.push([last, d.index]); last = d.index + d[0].length; }
    parts.push([last, sen.masked.length]);
    parts.forEach(([a, b]) => {
      let s = sen.start + a, e = sen.start + b;
      let chunk = text.slice(s, e);
      const lead = chunk.match(/^(?:and|also|then|so|plus|we also|and we)\s+/i);
      if (lead) { s += lead[0].length; chunk = text.slice(s, e); }
      chunk = chunk.trim();
      if (!chunk) return;
      s = text.indexOf(chunk, s); e = s + chunk.length;
      if (chunk.split(/\s+/).length < 2) { if (!/^[A-Za-z0-9+#.\-]{3,}$/.test(chunk)) return; }
      clauses.push({ start: s, end: e, text: chunk, si, hedged: false });
    });
  });
  clauses.forEach((c, i) => { if (HEDGE_ONLY_RE.test(c.text.trim()) && i > 0 && clauses[i - 1].si === c.si) clauses[i - 1].hedged = true; });
  return { sentences, clauses };
}

/* ---------- main ---------- */
export function analyse(rawText) {
  const text = String(rawText ?? '').replace(/\r\n?/g, '\n').trim();
  const { sentences, clauses } = segment(text);
  const clauseAt = (idx) => clauses.find((c) => idx >= c.start && idx < c.end) || null;
  const sentenceOf = (c) => sentences[c.si];
  const marks = [];
  let uid = 0; const id = (p) => `${p}${++uid}`;

  const confirmed = [], unclear = [], missing = [], vagueTerms = [];
  const has = new Set();           // facts established
  const questionKeys = new Set();  // topics already covered by an unclear item

  const quoteFor = (c) => {
    if (c.text.length <= 200) return { quote: c.text, start: c.start, end: c.end };
    const q = c.text.slice(0, 200).replace(/\s+\S*$/, '');
    return { quote: q, start: c.start, end: c.start + q.length };
  };
  const isNegated = (c, idx) => NEG_RE.test(text.slice(Math.max(c.start, idx - 40), idx).replace(/\bnot (?:sure|certain)\b|\bno idea\b/gi, ''));
  const addConfirmed = (o) => { confirmed.push({ id: id('c'), ...o }); marks.push({ start: o.start, end: o.end, type: 'c' }); };

  /* project type */
  let projectType = null;
  for (const t of TYPES) {
    const m = t.re.exec(text);
    if (m) {
      const c = clauseAt(m.index);
      projectType = { id: t.id, label: t.id === 'portal' ? cap(m[1].trim().toLowerCase()).replace(/^B2b/, 'B2B') : t.label, match: m[0] };
      if (c) addConfirmed({ title: `Project type: ${projectType.label.toLowerCase()}`, detail: 'The kind of thing to build is named.', category: 'Platform', ...quoteFor(c) });
      break;
    }
  }

  /* concrete features */
  const featureHits = new Set();
  for (const f of FEATURES) {
    for (const m of matchAll(f.re, text)) {
      const c = clauseAt(m.index); if (!c) continue;
      if (featureHits.has(f.id)) break;
      if (isNegated(c, m.index)) {
        featureHits.add(f.id);
        const q = quoteFor(c);
        addConfirmed({ title: `Not required: ${lc(f.title)}`, detail: 'The client explicitly excludes this. Keep it out of the scope.', category: 'Exclusion', ...q });
        continue;
      }
      featureHits.add(f.id);
      if (c.hedged || HEDGE_RE.test(c.text)) {
        const q = quoteFor(c);
        unclear.push({ id: id('u'), title: `Tentative: ${lc(f.title)}`, why: 'Hedging words such as “maybe” or “if possible” leave it unclear whether this is required for launch.', ...q, clarification: `Is ${lc(f.title)} required for launch, a later phase, or not needed?`, priority: 'Medium', topic: 'Required or optional?', key: `hedge-${f.id}` });
        marks.push({ start: q.start, end: q.end, type: 'u' });
      } else {
        const q = quoteFor(c);
        addConfirmed({ title: f.title, detail: f.detail, category: f.cat, deliverable: f.deliverable, ...q });
        has.add(f.id);
      }
    }
  }
  const hasFeature = (...ids) => ids.some((i) => has.has(i));

  /* pages */
  const pageFound = []; let pageClause = null; const pageSentences = new Set();
  const namesIn = (str) => PAGE_NAMES.filter(([n, re]) => {
    const m = re.exec(str); if (!m) return false;
    if (n === 'About' && !/(us|page|section|me)$/i.test(m[0]) && !/\bAbout\b/.test(str)) return false;
    return true;
  });
  sentences.forEach((sen, si) => {
    const str = text.slice(sen.start, sen.end);
    const names = namesIn(str);
    const explicit = names.filter(([n, re]) => new RegExp(re.source + '\\s+(?:page|section)', 'i').test(str));
    const picked = (names.length >= 2 ? names : explicit).slice().sort((a, b) => a[1].exec(str).index - b[1].exec(str).index);
    if (picked.length) {
      picked.forEach(([n]) => { if (!pageFound.includes(n)) pageFound.push(n); });
      pageClause = pageClause || { start: sen.start, end: sen.end, text: str, si };
      pageSentences.add(si);
    }
  });
  let pageCount = null;
  for (const m of matchAll(new RegExp(`\\b(${NUM.replace('|a|an', '')})\\s+(?:static\\s+|main\\s+|separate\\s+|core\\s+|web\\s+)?(?:pages?|screens?|sections?)\\b`, 'gi'), text)) {
    const c = clauseAt(m.index); if (!c) continue;
    pageCount = { n: /^\d+$/.test(m[1]) ? +m[1] : NUMWORDS[lc(m[1])], clause: c }; break;
  }
  const singlePage = /\b(single[- ]page|one[- ]page|1[- ]page)\b/i.exec(text);
  if (pageFound.length) {
    const sen = sentences[[...pageSentences][0]];
    let quote = text.slice(sen.start, sen.end), st = sen.start;
    if (quote.length > 220) { quote = quote.slice(0, 220).replace(/\s+\S*$/, ''); }
    addConfirmed({ title: 'Pages named by the client', detail: pageFound.join(', '), category: 'Pages', quote, start: st, end: st + quote.length, deliverable: null, pages: pageFound });
    has.add('pages');
  }
  if (pageCount) {
    const q = quoteFor(pageCount.clause);
    addConfirmed({ title: `Size: ${pageCount.n} ${pageCount.n === 1 ? 'page' : 'pages'}`, detail: 'A page count is given.', category: 'Pages', ...q });
    has.add('pageCount'); has.add('pages-any');
  }
  if (pageCount && pageFound.length && pageCount.n !== pageFound.length && pageSentences.size === 1) {
    const q = quoteFor(pageCount.clause);
    unclear.push({ id: id('u'), title: `Page count (${pageCount.n}) doesn’t match the list (${pageFound.length})`, why: `${pageCount.n} pages are requested, but ${pageFound.length} are named (${pageFound.join(', ')}). Either a page is missing from the list or the number is off.`, ...q, clarification: `You mention ${pageCount.n} pages but name ${pageFound.length} (${pageFound.join(', ')}). Which pages are intended?`, priority: 'High', topic: 'Pages', key: 'pagecount' });
    marks.push({ start: q.start, end: q.end, type: 'u' });
  }
  if (singlePage) { const c = clauseAt(singlePage.index); if (c) { addConfirmed({ title: 'Single-page layout', detail: 'The whole site is one page.', category: 'Pages', ...quoteFor(c), deliverable: 'One-page layout' }); has.add('pages'); } }

  /* technology (and undecided alternatives) */
  const techFound = []; let techClause = null;
  for (const m of matchAll(TECH_RE, text)) { const n = m[0]; if (!techFound.some((t) => lc(t) === lc(n))) techFound.push(n); techClause = techClause || clauseAt(m.index); }
  if (techFound.length) {
    const alt = new RegExp(`\\b(${TECH_SRC})\\s+(?:or|/|vs\\.?)\\s+(${TECH_SRC})\\b`, 'i').exec(text);
    if (alt) {
      const c = clauseAt(alt.index); const q = c ? quoteFor(c) : { quote: alt[0], start: alt.index, end: alt.index + alt[0].length };
      unclear.push({ id: id('u'), title: `Platform undecided: ${alt[1]} or ${alt[2]}`, why: 'Two options are offered. The choice changes cost, timeline and who can maintain it afterwards.', ...q, clarification: `Which should be used, ${alt[1]} or ${alt[2]}? If unsure, what matters most to you: low cost, easy editing, or custom features?`, priority: 'High', topic: 'Platform choice', key: 'tech' });
      marks.push({ start: q.start, end: q.end, type: 'u' });
      has.add('tech-alt');
    } else if (techClause) {
      addConfirmed({ title: `Technology named: ${techFound.join(', ')}`, detail: 'The client named specific tools or platforms.', category: 'Technical', ...quoteFor(techClause) });
      has.add('tech');
    }
  }

  /* integrations */
  for (const m of matchAll(INTEGRATION_RE, text)) {
    const c = clauseAt(m.index); if (!c) continue;
    if (NAMED_SYSTEM_RE.test(c.text)) { if (!has.has('integration')) { addConfirmed({ title: 'Integration with a named service', detail: 'A specific outside system is named.', category: 'Feature', ...quoteFor(c), deliverable: 'Integration with the named service' }); has.add('integration'); } }
    else if (!unclear.some((u) => u.key === 'integration')) {
      const q = quoteFor(c);
      unclear.push({ id: id('u'), title: 'Integration without a named system', why: 'It mentions connecting to something, but not which system or what data moves between them.', ...q, clarification: 'Which exact systems must it connect to, what data should flow between them, and is there API documentation or test access?', priority: 'High', topic: 'Integrations', key: 'integration' });
      marks.push({ start: q.start, end: q.end, type: 'u' });
    }
    break;
  }

  /* supplied materials, deadline, budget, audience */
  const firstClause = (res, filter) => { for (const re of res) for (const m of matchAll(re, text)) { const c = clauseAt(m.index); if (c && (!filter || filter(c, m))) return { c, m }; } return null; };
  const sup = firstClause([SUPPLIED_RE]);
  if (sup) { addConfirmed({ title: 'Client-supplied materials', detail: 'The client says they will provide content, assets or designs.', category: 'Content', ...quoteFor(sup.c) }); has.add('content'); }
  if (BUILDER_WRITES_RE.test(text)) has.add('content');
  const dl = firstClause(DATE_RES);
  if (dl) { addConfirmed({ title: 'Deadline / timeframe stated', detail: `A concrete timeframe is given (“${dl.m[0].trim()}”).`, category: 'Timeline', ...quoteFor(dl.c) }); has.add('deadline'); }
  const bd = firstClause(BUDGET_RES);
  if (bd) { addConfirmed({ title: 'Budget stated', detail: `A figure is given (“${bd.m[0].trim()}”).`, category: 'Budget', ...quoteFor(bd.c) }); has.add('budget'); }
  const au = firstClause(AUDIENCE_RES);
  if (au) { addConfirmed({ title: 'Intended users identified', detail: 'The request says who will use it.', category: 'Users', ...quoteFor(au.c) }); has.add('audience'); }

  /* vague wording */
  const seenTerm = new Set();
  const vagueByRule = [];
  for (const v of VAGUE) {
    for (const m of matchAll(v.re, text)) {
      const term = m[0].replace(/\.$/, ''); const key = lc(term);
      const c = clauseAt(m.index); if (!c) continue;
      if (isNegated(c, m.index) || /\b(?:competitors?|rivals?)\b/i.test(c.text)) continue;
      marks.push({ start: m.index, end: m.index + term.length, type: 'v' });
      if (seenTerm.has(key)) continue;
      // "fast" next to a time word is a delivery date, not performance
      seenTerm.add(key);
      vagueTerms.push({ term, category: v.cat, explanation: v.why(term), start: m.index, end: m.index + term.length });
      vagueByRule.push({ v, term, clause: c });
    }
  }
  for (const m of matchAll(REFERENCE_RE, text)) {
    const c = clauseAt(m.index); if (!c) continue;
    if (/^like$/i.test(m[1]) && !/\b(look|feel|work|function|style)s?\b/i.test(c.text)) continue;
    const term = m[0]; const key = lc(term); if (seenTerm.has(key)) continue; seenTerm.add(key);
    marks.push({ start: m.index, end: m.index + term.length, type: 'v' });
    vagueTerms.push({ term, category: 'REFERENCE WITHOUT DETAIL', explanation: `“${term}” says “like ${m[2]}” but not which part: the look, the features, or the flow.`, start: m.index, end: m.index + term.length });
    const q = quoteFor(c);
    unclear.push({ id: id('u'), title: `“${m[2]}” as a reference`, why: `Pointing at ${m[2]} doesn’t say what to copy. Look, features and flow are very different amounts of work.`, ...q, clarification: `Which parts of ${m[2]} do you want: its look, specific features, or the way users move through it? Please name two or three.`, priority: 'High', topic: 'Reference', key: 'reference' });
  }
  // one unclear item per vague term, grouped to avoid noise
  const grouped = new Map();
  vagueByRule.forEach(({ v, term, clause }) => {
    const g = grouped.get(v.id) || { v, terms: [], clause };
    g.terms.push(term); grouped.set(v.id, g);
  });
  grouped.forEach(({ v, terms, clause }) => {
    const shown = [...new Set(terms.map(lc))].slice(0, 3);
    const q = quoteFor(clause);
    unclear.push({ id: id('u'), title: `${shown.map((t) => `“${t}”`).join(' / ')} — ${v.topic.toLowerCase()}`, why: v.why(terms[0]) + (shown.length > 1 ? ` The same applies to ${shown.slice(1).map((t) => `“${t}”`).join(' and ')}.` : ''), ...q, clarification: v.ask, priority: v.priority, topic: v.topic, key: v.key, term: terms[0] });
    questionKeys.add(v.key);
  });
  unclear.forEach((u) => questionKeys.add(u.key));

  /* project-type helpers */
  const T = projectType?.id;
  const isSite = ['site', 'landing', 'store'].includes(T) || (!T && /\bsite|web/i.test(text));
  const isApp = ['webapp', 'portal', 'mobile'].includes(T);
  const wc = text.split(/\s+/).filter(Boolean).length;
  const M = (key, title, why, question, priority, extra = {}) => { if (!missing.some((x) => x.key === key)) missing.push({ id: id('m'), key, title, why, question, priority, ...extra }); };

  /* missing decisions */
  if (!has.has('pages') && !has.has('pageCount') && isSite)
    M('pages', 'Pages and sections', 'The number and names of pages decide most of the design and build effort. None are listed.', 'Which pages does the site need? (For example: Home, About, Services, Contact. A rough list is fine.)', 'High', { deliverable: 'Agreed list of pages' });
  else if (has.has('pageCount') && !has.has('pages'))
    M('pages', 'Which pages?', 'A page count is given, but not which pages they are.', 'You mentioned a number of pages. Which pages are they, and what should each one contain?', 'High', { deliverable: 'Agreed list of pages' });
  if (isApp && !hasFeature('auth', 'admin', 'forms', 'booking', 'shop', 'invoices', 'tracking', 'search', 'payments', 'roles', 'chat', 'notify', 'analytics', 'upload', 'downloads'))
    M('screens', 'Screens and modules', 'It is an app, but no screens or modules are described.', 'What are the main screens or modules, and what should a user be able to do on each?', 'High', { deliverable: 'Agreed list of screens / modules' });
  const featureCount = [...has].filter((h) => !['tech', 'content', 'deadline', 'budget', 'audience', 'pages', 'pageCount', 'tech-alt', 'pages-any'].includes(h)).length;
  if (featureCount === 0)
    M('features', 'What it must do', 'No specific features or user actions are described, only a general goal.', 'What must a visitor or user be able to do? (For example: submit an enquiry, log in, buy something, download a file.) Which are essential for launch?', 'High', { deliverable: 'Agreed feature list' });
  if (!has.has('content') && !questionKeys.has('content'))
    M('content', 'Content and assets', 'It is unclear who writes the text and supplies images, logo and product data, and when they will be ready. Late content is a common cause of delays.', 'Who will provide the text, images and logo, and by when? Or should we write or source them (which may change the quote)?', 'High', { deliverable: 'Content and assets handover plan' });
  if (!has.has('deadline') && !questionKeys.has('deadline'))
    M('deadline', 'Deadline', 'No delivery date or duration is stated.', 'What is the date by which this must be delivered or launched? Is it fixed or flexible?', 'High');
  if (!has.has('budget') && !questionKeys.has('budget'))
    M('budget', 'Budget', 'No budget is given, so the scope can’t be fitted to what you can spend.', 'What budget range do you have in mind? Knowing this helps me suggest what is realistic.', 'Medium');
  if (!DONE_RE.test(text))
    M('done', 'Definition of done', 'There is nothing that says when the work counts as finished. This is the most common source of end-of-project disagreement.', 'How will we agree the project is finished? (For example: all agreed pages and features work, content is published, and you sign off.) Who gives the final approval?', 'High', { deliverable: 'Written acceptance criteria and sign-off' });
  if (!REVISION_RE.test(text) && wc > 15)
    M('revisions', 'Feedback and revision rounds', 'No review process is described. Unlimited revisions are expensive.', 'How many rounds of changes are included, and who gives feedback on your side?', 'Medium');
  if ((isSite || isApp) && !has.has('tech') && !has.has('tech-alt') && !HOSTING_RE.test(text))
    M('hosting', 'Platform, hosting and domain', 'No platform or hosting is named. Both change the cost and the way it is built.', 'Do you have a preferred platform (such as WordPress, Shopify or custom code)? Who provides the domain and hosting?', 'Medium', { deliverable: 'Hosting / domain setup' });
  else if ((isSite || isApp) && !HOSTING_RE.test(text) && (has.has('tech') || has.has('tech-alt')))
    M('hosting', 'Hosting and domain', 'A technology is named, but not where it will run or who owns the domain.', 'Where should this be hosted, and who owns the domain name?', 'Medium', { deliverable: 'Hosting / domain setup' });
  if (!has.has('audience') && wc > 12)
    M('audience', 'Target users', 'It doesn’t say who will use it or what they need to achieve.', 'Who are the main users, and what is the one thing each of them must be able to do?', 'Medium');
  if (hasFeature('auth') && !SIGNUP_RE.test(text))
    M('accounts', 'Account creation and access rules', 'Login is needed, but not how accounts get created or who can see what.', 'How do users get an account (self sign-up, invitation, or created by your staff)? Should each user only see their own data?', 'Medium', { deliverable: 'Account creation and access rules' });
  if (hasFeature('roles', 'admin') && hasFeature('auth') && !ROLE_RULES_RE.test(text))
    M('permissions', 'Roles and permissions', 'More than one type of user is implied, but what each can do is not defined.', 'For each type of user (e.g. customer, staff, admin), what can they see and change?', 'Medium');
  if ((hasFeature('payments') || /\b(sell|selling|buy online|online sales)\b/i.test(text) || T === 'store') && !PAYMENT_PROVIDER_RE.test(text))
    M('payments', 'Payment provider and currencies', 'Taking payments is implied, but not through which provider, in which currencies, or with what fees and taxes.', 'Which payment provider should be used, which currencies and countries, and how are taxes, refunds and shipping handled?', 'High', { deliverable: 'Payment provider integration' });
  if (T === 'mobile' && !PLATFORM_APP_RE.test(text))
    M('mobileplatform', 'Phone platforms', 'A mobile app is requested but not for iOS, Android or both. This can double the work.', 'Should the app be for iOS, Android or both? Is there a minimum version to support?', 'High');
  if (hasFeature('invoices', 'tracking', 'shop', 'analytics', 'upload') && !DATA_SOURCE_RE.test(text))
    M('data', 'Where the data comes from', 'The system will show data (invoices, orders, products or similar), but it’s not said where this data lives now or who will enter it.', 'Where does this information live today (spreadsheet, another system), and does it need to be imported or entered manually?', 'Medium', { deliverable: 'Data import / entry approach' });
  if ((hasFeature('auth', 'payments', 'invoices', 'forms') || isApp) && !COMPLIANCE_RE.test(text))
    M('compliance', 'Privacy and security needs', 'It will handle personal or business data, but no privacy rules or security needs are given.', 'Are there privacy or security rules to follow (such as GDPR), and where must the data be stored?', 'Medium');
  if ((isSite || isApp) && !SUPPORT_RE.test(text) && wc > 20)
    M('support', 'After launch', 'It is unclear who maintains things after launch, or whether training is included.', 'After launch, do you need maintenance, bug fixes or training, and for how long?', 'Low');
  if (wc < 8 && !missing.length) M('more', 'More detail needed', 'The request is very short.', 'Could you describe what you need in a few more sentences?', 'High');

  /* order */
  const rank = { High: 0, Medium: 1, Low: 2 };
  unclear.sort((a, b) => rank[a.priority] - rank[b.priority]);
  missing.sort((a, b) => rank[a.priority] - rank[b.priority]);

  /* questions: one per topic, High first */
  const questions = []; const seenQ = new Set();
  const pushQ = (priority, question, source, topic) => { const k = lc(question); if (seenQ.has(k)) return; seenQ.add(k); questions.push({ id: id('q'), priority, question, source, topic }); };
  [...unclear.map((u) => ({ p: u.priority, q: u.clarification, s: 'Unclear', t: u.topic })), ...missing.map((m) => ({ p: m.priority, q: m.question, s: 'Missing', t: m.title }))]
    .sort((a, b) => rank[a.p] - rank[b.p]).forEach((x) => pushQ(x.p, x.q, x.s, x.t));

  /* deliverables: confirmed ones from the client's words, pending ones that need an answer */
  const deliverables = []; const seenD = new Set();
  const pushD = (label, status, note) => { const k = lc(label); if (seenD.has(k)) return; seenD.add(k); deliverables.push({ id: id('d'), label, status, note: note || '' }); };
  if (projectType) pushD(`${projectType.label} (as described)`, 'confirmed');
  confirmed.forEach((c) => {
    if (c.pages) c.pages.forEach((p) => pushD(`${p} page`, 'confirmed'));
    if (c.deliverable) pushD(c.deliverable, 'confirmed');
  });
  if (has.has('tech')) pushD('Build using the named technology', 'confirmed');
  missing.forEach((m) => { if (m.deliverable) pushD(m.deliverable, 'pending', 'Needs client answer'); });
  unclear.filter((u) => u.priority === 'High' && /Delivery date|Platform choice|Reference|Scope/.test(u.topic)).slice(0, 2).forEach((u) => pushD(`Confirm: ${u.title}`, 'pending', 'Needs client answer'));

  /* summary */
  const C = confirmed.filter((c) => c.category !== 'Exclusion').length, U = unclear.length, Mi = missing.length;
  const total = C + U + Mi;
  const clarity = total ? Math.round(((C + 0.35 * U) / total) * 100) : 0;
  const verdict = clarity >= 70 ? { level: 'good', text: 'Nearly ready. Confirm the open points, then start.' }
    : clarity >= 45 ? { level: 'mid', text: 'Not ready yet. A few client answers are needed first.' }
      : { level: 'low', text: 'Not ready. Too much would have to be guessed.' };

  /* title */
  let title = null;
  const np = /\b(?:need|want|require|looking for|build|create|make|develop|design|set up)\s+(?:us\s+)?(?:(?:a|an|the|my|our)\s+)?([^.,;:\n]{3,70}?)(?=\s+(?:for|with|that|which|where|to|so|using|on)\b|[.,;:\n]|$)/i.exec(text);
  if (np) {
    let t = np[1];
    VAGUE.forEach((v) => { t = t.replace(new RegExp(v.re.source + '\\s*', 'gi'), ''); });
    t = t.replace(/^\d+[- ]pages?\s+/i, '').replace(/\s+(?:and|or)\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
    const generic = /^(?:web ?site|web ?page|site|web ?app(?:lication)?|app|portal|landing page|online store|platform|system)$/i.test(t);
    const biz = /\bfor\s+(?:my|our|a|an|the)\s+([a-z][\w&'’-]*(?:\s+[a-z][\w&'’-]*){0,2}?)(?=\s*(?:[:.,;]|\s+(?:with|that|where|to|which|and)\b|$))/i.exec(text);
    if (t.length >= 3 && t.length <= 60 && !/^(a|an|the|some|something|anything|everything|it|this|that)$/i.test(t)) {
      title = generic ? (biz && !/\bbusiness$/i.test(biz[1]) ? `${cap(biz[1])} ${lc(t)}` : `${cap(t)} project`) : cap(t.replace(/\bb2b\b/i, 'B2B'));
    }
  }
  if (!title) title = projectType ? `${projectType.label} project` : 'Client project';

  const overview = wc < 3 ? 'The request is too short to analyse.'
    : `Draft brief based on a ${wc}-word client request${projectType ? ` for a ${projectType.label.toLowerCase()}` : ''}. ` +
    `${C} requirement${C === 1 ? ' is' : 's are'} stated clearly and quoted below, ${U} use${U === 1 ? 's' : ''} unclear wording, and ${Mi} decision${Mi === 1 ? ' is' : 's are'} not mentioned at all. ` +
    `Nothing has been assumed. Items marked unclear or missing need the client’s answer before work starts.`;

  return {
    version: 2, sourceText: text, wordCount: wc, analysedAt: new Date().toISOString(),
    title, projectType: projectType?.label || null, overview,
    confirmed, unclear, missing, vagueTerms, questions, deliverables, marks,
    score: { confirmed: C, unclear: U, missing: Mi, clarity, verdict },
  };
}
export default analyse;