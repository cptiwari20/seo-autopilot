// Listing forms: read what a page asks for and decide what to answer. No browser control here (see submit.js).

/** Runs inside the page. Tags every field with data-seo-id so it can be found again, and returns plain data. */
export function readForm() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    // checkVisibility also sees through closed <details> sections, whose fields still have a size.
    return r.width > 1 && r.height > 1 && el.checkVisibility({ visibilityProperty: true });
  };
  const chrome = (el) => el.closest('header, nav, footer, [role=search], [role=navigation], [role=contentinfo]');
  // Checkbox and radio inputs are often hidden behind a styled label, so their label may stand in for them.
  const shown = (el) => visible(el) || (/^(checkbox|radio|file)$/.test(el.type) && [...(el.labels || [])].some(visible));
  const INPUT = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=search]), textarea, select';
  const all = [...document.querySelectorAll(INPUT)].filter((el) => shown(el) && !chrome(el) && !el.disabled && !el.readOnly);
  const forms = [...document.forms].map((f) => [f, all.filter((el) => f.contains(el)).length]).sort((a, b) => b[1] - a[1]);
  const scope = forms[0]?.[1] >= 2 && forms[0][1] >= all.length / 2 ? forms[0][0] : document.querySelector('main') || document.body;
  const inputs = all.filter((el) => scope.contains(el));

  let n = 0;
  const tag = (el) => {
    if (!el.dataset.seoId) {
      while (document.querySelector(`[data-seo-id="f${n}"]`)) n++;
      el.dataset.seoId = `f${n}`;
    }
    return el.dataset.seoId;
  };
  const labelOf = (el) => {
    const own = clean([...(el.labels || [])].find((l) => visible(l) && clean(l.innerText))?.innerText);
    if (own) return own;
    const by = clean((el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => id && document.getElementById(id)?.innerText).filter(Boolean).join(' '));
    if (by || clean(el.getAttribute('aria-label'))) return by || clean(el.getAttribute('aria-label'));
    // No proper label: take the nearest text above, as long as the block holds this field only.
    for (let a = el.parentElement, i = 0; a && a !== scope && i < 4; a = a.parentElement, i++) {
      if (inputs.filter((x) => a.contains(x)).length > 1) break;
      const above = (list) => [...list].filter((c) => !c.contains(el) && visible(c) && clean(c.innerText) && c.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
      const t = above(a.querySelectorAll('label, legend')) || above([...a.children].filter((c) => !c.matches('button')));
      if (t && clean(t.innerText)) return clean(t.innerText);
    }
    return clean(el.placeholder || el.name || el.id);
  };
  const groupLabel = (el) => clean(el.closest('fieldset')?.querySelector('legend')?.innerText || el.closest('[role=radiogroup], [role=group]')?.getAttribute('aria-label'));
  const hintOf = (el) => {
    const ids = clean((el.getAttribute('aria-describedby') || '').split(/\s+/).map((id) => id && document.getElementById(id)?.innerText).filter(Boolean).join(' '));
    if (ids) return ids.slice(0, 200);
    const next = el.nextElementSibling;
    return next && !next.querySelector(INPUT) && !next.matches('button, label') ? clean(next.innerText).slice(0, 200) : '';
  };
  const fields = [];
  const radios = new Map();
  for (const el of inputs) {
    const type = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : el.type || 'text';
    const label = labelOf(el);
    if (type === 'radio') {
      const key = el.name || groupLabel(el) || label;
      if (!radios.has(key)) {
        const f = { id: tag(el), type: 'choice', label: groupLabel(el) || el.name, multiple: false, required: false, hint: '', options: [], value: [] };
        radios.set(key, f);
        fields.push(f);
      }
      const f = radios.get(key);
      f.options.push({ id: tag(el), label });
      if (el.checked) f.value.push(label);
      if (el.required) f.required = true;
      continue;
    }
    const near = hintOf(el);
    const hint = label.includes(near) ? '' : near;
    const counter = label.match(/\(\s*\d+\s*\/\s*(\d+)\s*\)/) || hint.match(/\b\d+\s*\/\s*(\d+)\b/) || hint.match(/max(?:imum)?\.?\s*(\d+)\s*char/i);
    fields.push({
      id: tag(el), type, hint, name: el.name || el.id || '', placeholder: clean(el.placeholder),
      label: clean(label.replace(/\(\s*\d+\s*\/\s*\d+\s*\)/, '').replace(/\s*\*\s*$/, '').replace(/\s*\*\s+/, ' ')),
      required: el.required || el.getAttribute('aria-required') === 'true' || /\*/.test(label),
      maxLength: el.maxLength > 0 ? el.maxLength : counter ? +counter[1] : null,
      value: type === 'checkbox' ? el.checked : type === 'file' ? '' : el.value,
      ...(type === 'select' ? { options: [...el.options].filter((o) => o.value !== '' && !o.disabled).map((o) => ({ label: clean(o.text) })), value: el.value === '' ? '' : clean(el.selectedOptions[0]?.text) } : {}),
      combobox: el.getAttribute('role') === 'combobox' || !!el.getAttribute('list'),
    });
  }
  // Groups of plain buttons used as choices ("chips"). Each belongs to the last loose label before it.
  let last = null;
  const owned = new Set(inputs.flatMap((el) => [...(el.labels || [])]));
  const groups = new Map();
  for (const el of scope.querySelectorAll('label, legend, button, input, textarea, select')) {
    if (el.matches('label, legend')) {
      if (!owned.has(el) && visible(el)) last = el;
    } else if (inputs.includes(el)) last = null;
    else if (el.matches('button') && el.type === 'button' && last && visible(el) && !el.getAttribute('aria-haspopup') && !el.hasAttribute('aria-expanded')) {
      const t = clean(el.innerText);
      if (t && t.length <= 70) groups.set(last, [...(groups.get(last) || []), el]);
    }
  }
  for (const [l, els] of groups) {
    if (els.length < 2) continue;
    const text = clean(l.innerText);
    const on = (b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' || b.dataset.seoOn === '1';
    fields.push({ id: tag(els[0]), type: 'choice', chips: true, multiple: true, label: clean(text.replace(/\*/g, '')), required: /\*/.test(text), hint: '', options: els.map((b) => ({ id: tag(b), label: clean(b.innerText) })), value: els.filter(on).map((b) => clean(b.innerText)) });
  }
  const order = new Map([...scope.querySelectorAll('[data-seo-id]')].map((el, i) => [el.dataset.seoId, i]));
  fields.sort((a, b) => order.get(a.id) - order.get(b.id));

  const chips = new Set([...groups.values()].flat());
  const words = (b) => clean(b.innerText || b.value || b.getAttribute('aria-label'));
  const buttons = [...scope.querySelectorAll('button, input[type=submit], input[type=button], [role=button], a[href="#"], a:not([href])')].filter((b) => visible(b) && !chips.has(b) && !chrome(b));
  const SEND = /\b(submit|send|publish|finish|get listed|(list|add|create|register|claim) (my|your|a|an|new|the)?\s*\w*\s*(agency|company|business|product|tool|app|startup|listing|profile|site|website)?)\b/i;
  const NEXT = /^(next|continue|save (and|&) continue|next step)\b/i;
  const signIn = /\b(sign|log)[ -]?(in|up)\b|google|github|linkedin/i;
  // A link counts only when it is plainly a "Next" button.
  const usable = buttons.filter((b) => !signIn.test(words(b)) && !b.disabled && (b.tagName !== 'A' || NEXT.test(words(b))));
  const go = usable.filter((b) => NEXT.test(words(b))).at(-1) || usable.filter((b) => b.type === 'submit').at(-1) || usable.filter((b) => SEND.test(words(b)) && words(b).length > 3).at(-1);
  const signInPage = all.some((el) => el.type === 'password') && fields.length <= 3;
  const newsletter = fields.length <= 2 && fields.some((f) => f.type === 'email') && /subscribe|newsletter|sign up/i.test(scope.closest('form') ? scope.innerText : words(go || document.body).slice(0, 200));
  const listing = signInPage || newsletter ? [] : fields.filter((f) => f.type !== 'password');
  return {
    url: location.href,
    title: document.title,
    // Sign-in pages and newsletter boxes are not listing forms: leave those to the person.
    fields: listing,
    button: go && listing.length ? { id: tag(go), label: words(go), next: NEXT.test(words(go)) } : null,
    captcha: !!document.querySelector('iframe[src*="recaptcha/api2/anchor"], iframe[src*="recaptcha/enterprise/anchor"], iframe[src*="hcaptcha.com"], iframe[src*="challenges.cloudflare.com"], .g-recaptcha:not([data-size=invisible]), .h-captcha, .cf-turnstile'),
    login: !!all.find((el) => el.type === 'password'),
    blocked: /just a moment|checking your browser|verify you are human|attention required/i.test(`${document.title} ${document.body.innerText.slice(0, 400)}`) && inputs.length < 2,
    errors: [...document.querySelectorAll('[role=alert], [aria-invalid=true], .error, .error-message, .field-error, .invalid-feedback')].filter(visible).map((e) => (e.matches(INPUT) ? `${labelOf(e)} was not accepted` : clean(e.innerText))).filter(Boolean).slice(0, 6),
    text: clean(document.body.innerText).slice(0, 3000),
  };
}

// ---------- which company fact does a field ask for? ----------
// Order matters: the specific ones come before the general ones.
const KINDS = [
  ['linkedin', /linked\s?in/i], ['github', /git\s?hub/i], ['twitter', /twitter|\bx\.com\b|\bx (url|profile|handle)/i], ['facebook', /facebook/i], ['youtube', /you\s?tube/i], ['instagram', /instagram/i],
  ['logo', /\blogo\b|\bicon\b/i],
  ['firstName', /\b(first|given)[ _-]?name\b/i], ['lastName', /\b(last|family)[ _-]?name\b|\bsurname\b/i],
  ['name', /\b(company|agency|business|product|tool|start-?up|app|organi[sz]ation|brand|service|project|software|listing)['’]?s?[ _-]?(legal )?(name|title)\b|\bname of (the |your )?(company|agency|business|product|tool|startup|app)/i],
  ['contactName', /\b(your|full|contact|founder|submitter|person)['’]?s?[ _-]?name\b|contact person/i],
  ['workEmail', /e-?mail/i], ['phone', /phone|mobile|whatsapp|\btel\b/i],
  ['tagline', /tag\s?line|one[- ]?liner|slogan|headline|short pitch|(one|single) (sentence|line)/i],
  ['shortDescription', /short[ _-]?(desc|summary|bio)|\bsummary\b|brief (desc|intro)/i],
  ['longDescription', /descri|about (your|the|us)|\babout\b|tell us (more )?about (your|the)|overview|\bbio\b/i],
  ['foundedYear', /found(ed|ing)|established|year (started|of inc)|since when/i],
  ['teamSize', /team size|employees|company size|head ?count|number of (staff|people)/i],
  ['services', /\bservices?\b|speciali[sz]|expertise|capabilit|what (do )?you (do|offer)/i],
  ['category', /categor|industry you are in|type of (business|company|product)|\btags?\b/i],
  ['city', /\b(city|town)\b/i], ['state', /\bstate\b|province|\bregion\b|county/i], ['postcode', /zip|post(al)? ?code|\bpin ?code\b/i], ['country', /country/i], ['address', /address|street/i], ['location', /location|headquarter|where are you based|\bhq\b/i],
  ['url', /website|web ?site|\burl\b|home ?page|\bdomain\b|\blink to (your|the)/i],
  ['name', /^name$/i],
];
export function kindOf(f) {
  if (f.type === 'email') return 'workEmail';
  if (f.type === 'tel') return 'phone';
  // The label is the question. Name and placeholder only help when it says nothing useful.
  for (const text of [f.label, f.name?.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' '), f.placeholder]) {
    const hit = text && KINDS.find(([, re]) => re.test(text));
    if (hit) return hit[0];
  }
  return f.type === 'url' ? 'url' : null;
}

/** Facts about a person stay on this computer (see submit.js), never in the repository. */
export const PERSONAL = ['contactName', 'firstName', 'lastName', 'workEmail', 'phone', 'address', 'postcode'];
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const profile = (brand, host) => (brand.profiles || []).find((p) => p.includes(host)) || '';

function factFor(kind, f, brand, contact) {
  const fits = (v) => v && (!f.maxLength || v.length <= f.maxLength);
  const longest = (...vs) => vs.find(fits) || '';
  const first = (contact.contactName || '').split(' ')[0];
  switch (kind) {
    case 'tagline': return longest(brand.tagline, brand.shortDescription);
    case 'shortDescription': return longest(brand.shortDescription, brand.tagline);
    case 'longDescription': return longest(brand.longDescription, brand.shortDescription, brand.tagline);
    case 'workEmail': return contact.workEmail || '';
    case 'firstName': return contact.firstName || first || '';
    case 'lastName': return contact.lastName || (contact.contactName || '').split(' ').slice(1).join(' ');
    case 'logo': return brand.logoFile || (f.type === 'file' ? '' : brand.logoUrl || '');
    case 'linkedin': return profile(brand, 'linkedin.com');
    case 'github': return profile(brand, 'github.com');
    case 'twitter': return profile(brand, 'x.com/') || profile(brand, 'twitter.com');
    case 'facebook': return profile(brand, 'facebook.com');
    case 'youtube': return profile(brand, 'youtube.com');
    case 'instagram': return profile(brand, 'instagram.com');
    case 'location': return [brand.city, brand.state, brand.country || brand.location].filter(Boolean).join(', ');
    case 'country': return brand.country || (/^[\p{L} ]+$/u.test(brand.location || '') ? brand.location : '');
    default: return String((PERSONAL.includes(kind) ? contact[kind] : brand[kind]) ?? '');
  }
}

/** Options whose wording matches one of the facts. Close is not enough: a wrong claim is worse than a blank. */
function pick(options, facts, multiple) {
  const want = [].concat(facts || []).map(norm).filter(Boolean);
  const hits = options.map((o) => o.label).filter((l) => want.includes(norm(l)));
  return multiple ? hits : hits.slice(0, 1);
}

const PROMISE = /\b(agree|accept|consent|confirm|certify|terms|privacy|policy|authori[sz]ed|i['’]ll|i will|we will|commit|guarantee)\b/i;
const MARKETING = /newsletter|marketing|promotion|updates|offers|subscribe/i;

/**
 * Decide an answer for each field. `answers` maps a field's label to a value and wins over everything,
 * except that a promise or a legal agreement is always left for the person to tick.
 */
export function planForm(fields, brand, { contact = {}, answers = {} } = {}) {
  const given = new Map(Object.entries(answers).map(([k, v]) => [norm(k), v]));
  return fields.map((f) => {
    const kind = f.type === 'checkbox' ? null : kindOf(f);
    const out = { ...f, kind, value: f.value, source: '', note: '' };
    const said = given.get(norm(f.label));
    if (f.type === 'checkbox') {
      out.value = false;
      out.promise = PROMISE.test(f.label) && !MARKETING.test(f.label);
      if (out.promise) out.note = 'A promise or legal agreement. Read it and tick it yourself.';
      else if (typeof said === 'boolean') Object.assign(out, { value: said, source: 'prepared answer' });
    } else if (f.type === 'choice' || f.type === 'select') {
      const multiple = !!f.multiple;
      const chosen = pick(f.options, said ?? (kind === 'services' ? [...(brand.services || []), brand.category] : factFor(kind, f, brand, contact)), multiple);
      out.value = f.type === 'select' ? chosen[0] || '' : chosen;
      out.source = chosen.length ? (said !== undefined ? 'prepared answer' : 'company details') : '';
      if (!chosen.length && f.value?.length) Object.assign(out, { value: f.value, source: 'already in the form', note: 'The site chose this. Check it is right.' });
      if (said !== undefined && [].concat(said).length > chosen.length) out.note = 'Some prepared answers are not among the options.';
    } else {
      const fact = said !== undefined ? String(said) : factFor(kind, f, brand, contact);
      out.value = f.maxLength && fact.length > f.maxLength ? '' : fact;
      out.source = out.value ? (said !== undefined ? 'prepared answer' : PERSONAL.includes(kind) ? 'your saved contact details' : 'company details') : '';
      if (fact && !out.value) out.note = `The prepared text is longer than the ${f.maxLength} characters allowed.`;
      else if (!out.value && ['longDescription', 'shortDescription', 'tagline'].includes(kind) && f.maxLength) out.note = `No saved text fits in ${f.maxLength} characters.`;
      if (!out.value && f.value) Object.assign(out, { value: f.value, source: 'already in the form', note: 'This was in the form already. Check it is right.' });
      if (f.combobox && out.value) out.note = 'This field has a pick-list. Check in the form tab that it was accepted.';
    }
    return out;
  });
}

const empty = (f) => (Array.isArray(f.value) ? !f.value.length : f.value === false || !String(f.value ?? '').trim());
/** What still stops this form from being sent. */
export function problems(plan) {
  const out = [];
  for (const f of plan) {
    if (f.required && empty(f)) out.push(`${f.label || 'A required field'} is ${f.type === 'checkbox' ? 'not ticked' : 'empty'}`);
    if (f.maxLength && String(f.value).length > f.maxLength) out.push(`${f.label} is over ${f.maxLength} characters`);
    if (f.type === 'email' && f.value && !/^\S+@\S+\.\S+$/.test(f.value)) out.push(`${f.label} is not a valid email address`);
  }
  return out;
}
