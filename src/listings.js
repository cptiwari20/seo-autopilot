// Listings: works out what kind of business a site is, picks and ranks the places it should be listed, prepares one
// consistent submission pack, and verifies the profiles you have already created. It never submits anything.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { get, trancoRank, mapLimit, bareHost, normalizeSite } from './util.js';
import { parsePage } from './page.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'directories.json');

export const TYPES = ['saas', 'ai', 'dev-tool', 'mobile', 'ecommerce', 'ecommerce-app', 'agency', 'local', 'extension', 'wordpress'];
export const INDUSTRIES = ['health', 'legal', 'real-estate', 'home-services', 'restaurant', 'travel', 'weddings', 'education', 'finance', 'manufacturing', 'automotive', 'nonprofit', 'games', 'podcast', 'hr'];
export const REGIONS = ['us', 'uk', 'in', 'ca', 'au', 'ae', 'de', 'eu'];

export function defaultBrand(a) {
  const guess = a?.home ? guessProfile(a.home, a.site) : { productType: ['any'], industry: [], region: [] };
  return {
    name: a?.home?.org?.name || (a?.home?.title || '').split(/[|–—-]/)[0].trim(),
    url: a?.site || '',
    tagline: '',
    shortDescription: a?.home?.description || '',
    longDescription: '',
    category: '',
    productType: guess.productType, // see TYPES
    industry: guess.industry, // see INDUSTRIES
    region: guess.region, // see REGIONS; where the customers are
    profileGuessed: true, // set to false once someone has checked the three lines above
    foundedYear: '',
    location: '',
    logoUrl: '',
    contactEmail: '',
    profiles: a?.home?.org?.sameAs || [],
  };
}

/** The homepage as defaultBrand needs it. Fails loudly: a guess made from an error page would be nonsense. */
export async function readHome(site) {
  const r = await get(normalizeSite(site), { timeout: 20000 });
  if (r.status !== 200) throw new Error(`Could not read ${site}: ${r.status ? `HTTP ${r.status}. If the site blocks scripts, write seo/brand.json yourself (name, url, productType) and run this again` : `${r.error}. Check the address and your connection, then try again`}.`);
  return { site: normalizeSite(site), home: parsePage(r.body, r.finalUrl) };
}

/** Apply --type / --industry / --region. Setting any of them means someone has looked, so the guess flag goes. */
export function applyProfile(brand, flags) {
  const b = { ...brand };
  for (const [flag, key, allowed] of [['type', 'productType', TYPES], ['industry', 'industry', INDUSTRIES], ['region', 'region', REGIONS]]) {
    if (flags[flag] === undefined) continue;
    const v = String(flags[flag]).toLowerCase().split(',').map((x) => x.trim()).filter((x) => x && x !== 'none');
    const bad = v.filter((x) => !allowed.includes(x));
    if (bad.length || flags[flag] === true) throw new Error(`--${flag} must be from: ${allowed.join(', ')} (or none)${bad.length ? `; got ${bad.join(', ')}` : ''}`);
    b[key] = v.length || key !== 'productType' ? v : ['any'];
    b.profileGuessed = false;
  }
  return b;
}

// ---------- what kind of business is this? ----------
// A rough first guess from the homepage wording. The listing-finder agent, or the owner, corrects it.
const TYPE_WORDS = {
  saas: /\b(saas|software|platform|dashboard|free trial|start free|book a demo|integrations?|per month|\/mo\b|sign up)\b/gi,
  ai: /\b(ai|artificial intelligence|llms?|gpt|chatbot|ai agents?|machine learning)\b/gi,
  'dev-tool': /\b(api|sdk|cli|open[- ]source|developers?|npm|github|docs|self-host(ed)?)\b/gi,
  mobile: /\b(app store|google play|download the app|ios|android)\b/gi,
  ecommerce: /\b(add to cart|free shipping|shop now|checkout|returns policy|new arrivals|best ?sellers|cart)\b/gi,
  agency: /\b(agency|our clients|case studies|our work|consult(ing|ancy)|studio|we (build|design|develop)|services we offer|hire us|done[- ]for[- ]you)\b/gi,
  local: /\b(opening hours|visit us|near you|directions|walk-ins?|appointments?|call us today|our (clinic|store|office|restaurant|showroom)|serving [A-Z][a-z]+)\b/gi,
  extension: /\b(chrome extension|browser extension|add to chrome)\b/gi,
  wordpress: /\b(wordpress plugin|wp plugin|gutenberg|elementor)\b/gi,
};
const INDUSTRY_WORDS = {
  health: /\b(clinic|patients?|doctors?|dentists?|dental|therap(y|ist)|physio\w*|hospital|medical)\b/gi,
  legal: /\b(law firm|attorneys?|lawyers?|solicitors?|litigation|legal advice)\b/gi,
  'real-estate': /\b(real estate|realtors?|property listings?|apartments?|homes for sale|estate agents?)\b/gi,
  'home-services': /\b(plumb(er|ing)|roofing|hvac|electricians?|remodel\w*|landscaping|pest control|interior design|house cleaning)\b/gi,
  restaurant: /\b(restaurant|menu|dine|cuisine|reservations?|caf[eé]|bakery|catering)\b/gi,
  travel: /\b(hotels?|tours?|travel|itinerar(y|ies)|resort|guests?|bookings?)\b/gi,
  weddings: /\b(weddings?|bridal|brides?)\b/gi,
  education: /\b(courses?|students?|curriculum|bootcamp|tutoring|enrol\w*|academy)\b/gi,
  finance: /\b(financial advis[eo]rs?|wealth|mortgages?|insurance|accounting firm|loans?|tax filing)\b/gi,
  manufacturing: /\b(manufactur(er|ers|ing)|suppliers?|industrial|machinery|fabrication|oem|wholesale)\b/gi,
  automotive: /\b(car dealer(ship)?|used cars|auto repair|vehicles?)\b/gi,
  nonprofit: /\b(nonprofit|non-profit|charity|donate|donations?|ngo|501\(c\)\(3\))\b/gi,
  games: /\b(gameplay|steam|multiplayer|indie game|wishlist)\b/gi,
  podcast: /\b(podcast|episodes?|listen on)\b/gi,
  hr: /\b(payroll|applicant tracking|recruit(ing|ment)|hr software|employee onboarding)\b/gi,
};
const REGION_TLD = { in: 'in', uk: 'uk', ca: 'ca', au: 'au', ae: 'ae', de: 'de', us: 'us', eu: 'eu', fr: 'eu', nl: 'eu', es: 'eu', it: 'eu' };
const REGION_WORDS = { in: /₹|\+91[\s-]?\d|\bGSTIN?\b|\bIndia\b/g, uk: /£|\+44[\s-]?\d|\bUnited Kingdom\b/g, ae: /\bAED\b|\+971|\bDubai\b/g, au: /\bAustralia\b|\+61[\s-]?\d|\bABN\b/g, ca: /\bCanada\b|\bCAD\b/g, de: /\bImpressum\b|\+49[\s-]?\d/g, us: /\bUnited States\b|\bUSA\b|\bU\.S\.|\bUS (companies|businesses|clients|customers|market)\b/g };

/** @param home a parsed page (see page.js) */
export function guessProfile(home, url = '') {
  // Title, description and headings say what the business is; body text mostly adds noise, so it counts once.
  const strong = [home.title, home.description, ...[].concat(home.h1 || [])].filter(Boolean).join(' . ');
  const body = `${(home.headings || []).map((h) => h.text).join(' . ')} . ${home.text || ''}`;
  const score = (re) => (strong.match(re) || []).length * 4 + Math.min(6, (body.match(re) || []).length);
  const rank = (table, min) => {
    const s = Object.entries(table).map(([k, re]) => [k, score(re)]).filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]);
    return s.filter(([, n]) => n >= s[0][1] / 2).slice(0, 2).map(([k]) => k);
  };
  const productType = rank(TYPE_WORDS, 4);
  const schema = (home.schemaTypes || []).join(' ');
  if (/LocalBusiness|Store\b|Restaurant|Dentist|Physician|LegalService|HomeAndConstructionBusiness/.test(schema) && !productType.includes('local')) productType.unshift('local');
  let tld = '';
  try {
    tld = new URL(url).hostname.split('.').at(-1);
  } catch {}
  const region = REGION_TLD[tld] ? [REGION_TLD[tld]] : Object.entries(REGION_WORDS).map(([k, re]) => [k, (`${strong} ${body}`.match(re) || []).length]).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 1).map(([k]) => k);
  return { productType: productType.length ? productType : ['any'], industry: rank(INDUSTRY_WORDS, 6).slice(0, 1), region };
}

// ---------- choosing and ranking ----------
/** Host to look up in Tranco, which ranks registered domains: business.yelp.com -> yelp.com */
export function rankHost(url) {
  const parts = bareHost(new URL(url).hostname).split('.');
  const two = /^(co|com|org|net|gov|ac)$/.test(parts.at(-2) || '') && parts.at(-1).length === 2;
  return parts.slice(two ? -3 : -2).join('.');
}
const overlap = (a = [], b = []) => a.some((x) => b.includes(x));

/** Does this site suit the business? Industry and region, when a site has them, must match. */
export function fits(d, brand) {
  const types = (brand.productType || []).filter((t) => t !== 'any');
  if (d.industry && !overlap(d.industry, brand.industry)) return false;
  // An unknown region shows regional sites only when the industry already matched.
  if (d.region && !(overlap(d.region, brand.region) || (!brand.region?.length && d.industry))) return false;
  return d.fit.includes('any') || overlap(d.fit, types);
}

/** 0-100 for ordering only: closeness to the business first, then the site's own reputation, link and cost. */
export function scoreSite(d, brand) {
  let s = d.industry || d.found ? 60 : overlap(d.fit, brand.productType) && !d.fit.includes('any') ? 30 : 15;
  if (d.region && overlap(d.region, brand.region)) s += 10;
  if (overlap(d.core, brand.productType)) s += 25; // where buyers of this kind of business actually look
  if (d.rank) s += Math.max(0, Math.min(20, 5 * (6 - Math.log10(d.rank)))); // a famous domain must not outrank a relevant one
  if (/^dofollow/.test(d.link)) s += 10;
  if (/^free/i.test(d.cost)) s += 10;
  if (d.status === 'broken') s -= 40;
  return Math.max(0, Math.min(100, Math.round(s)));
}

/** undefined means the lookup failed, which is not the same as having no rank. */
export const reputation = (rank) => (rank === undefined ? 'not checked' : rank === null || rank > 1e6 ? 'low (outside the top 1M)' : `${rank <= 10000 ? 'very high' : rank <= 100000 ? 'high' : 'moderate'} (#${rank.toLocaleString('en-US')})`);

/** Sites the agent found for this business. Bad entries are reported, not silently dropped. */
export function readExtra(file, known) {
  if (!fs.existsSync(file)) return { extra: [], problems: [] };
  const problems = [];
  const names = new Set(known.map((d) => d.name.toLowerCase()));
  const hosts = new Set(known.map((d) => bareHost(new URL(d.url).hostname)));
  const extra = [];
  for (const [i, d] of [].concat(JSON.parse(fs.readFileSync(file, 'utf8'))).entries()) {
    const label = d?.name || `entry ${i + 1}`;
    if (!d?.name || !d.why || !/^https?:\/\//.test(d.url || '') || !URL.canParse(d.url)) problems.push(`${label}: needs name, url and why`);
    else if (names.has(d.name.toLowerCase()) || hosts.has(bareHost(new URL(d.url).hostname))) problems.push(`${label}: already in the list`);
    else {
      names.add(d.name.toLowerCase());
      hosts.add(bareHost(new URL(d.url).hostname));
      extra.push({ link: 'unverified', cost: 'Unknown', gate: 'Unknown', ...d, fit: ['any'], industry: undefined, region: undefined, found: true });
    }
  }
  return { extra, problems };
}

/** How a live profile links to the site: 'followed', 'nofollow', or null when there is no link. */
export function linkType(html, siteHost) {
  const $ = cheerio.load(html);
  const rels = $('a[href]').toArray().filter((el) => {
    try {
      const h = bareHost(new URL($(el).attr('href')).hostname);
      return h === siteHost || h.endsWith('.' + siteHost);
    } catch {
      return false;
    }
  }).map((el) => $(el).attr('rel') || '');
  if (!rels.length) return null;
  return rels.some((r) => !/nofollow|ugc|sponsored/i.test(r)) ? 'followed' : 'nofollow';
}

export async function listings(outDir, brand, siteHost) {
  const all = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const { extra, problems } = readExtra(path.join(outDir, 'listings-extra.json'), all);
  const stateFile = path.join(outDir, 'listings.json');
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
  // A profile that already exists stays on the list even if the business type is changed later.
  const picked = [...all.filter((d) => fits(d, brand) || state[d.name]?.profileUrl), ...extra];
  // Rows nobody has touched go when the business type is corrected; anything with progress stays.
  const keep = new Set(picked.map((d) => d.name));
  for (const [name, s] of Object.entries(state)) if (!keep.has(name) && !s.profileUrl && s.status === 'todo') delete state[name];
  for (const d of extra) {
    const s = (state[d.name] ||= { status: 'todo', profileUrl: '' });
    if (s.rank === undefined) s.rank = await trancoRank(rankHost(d.url));
    d.rank = s.rank;
  }
  await mapLimit(picked, 4, async (d) => {
    const s = (state[d.name] ||= { status: 'todo', profileUrl: '' });
    if (!s.profileUrl) return;
    const r = await get(s.profileUrl, { timeout: 12000 });
    s.checkedAt = new Date().toISOString().slice(0, 10);
    s.reachable = r.status === 200;
    s.blocked = [401, 403, 429, 999].includes(r.status); // up, but refuses scripts
    s.linksBack = r.status === 200 && siteHost ? r.body.includes(siteHost) : null;
    s.linkType = r.status === 200 && siteHost ? linkType(r.body, siteHost) : null;
    s.nameMatches = r.status === 200 && brand.name ? r.body.toLowerCase().includes(brand.name.toLowerCase()) : null;
    if (s.reachable && s.status === 'todo') s.status = 'live';
    if (s.status === 'live') s.updatedAt ||= s.checkedAt;
    s.refreshDue = s.status === 'live' && (Date.now() - new Date(s.updatedAt)) / 864e5 > 90;
  });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  // `site` is the health of the directory itself; `status` is where this listing stands.
  const ranked = picked.map((d) => ({ ...d, site: d.status, score: scoreSite(d, brand), ...state[d.name], rank: d.rank })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { picked: ranked, brand, problems };
}

export function listingsMarkdown({ picked, brand, problems = [] }) {
  const missing = ['name', 'tagline', 'shortDescription', 'longDescription', 'category', 'logoUrl', 'contactEmail'].filter((k) => !brand[k]);
  const types = (brand.productType || []).filter((t) => t !== 'any');
  const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');
  const live = picked.filter((d) => d.profileUrl);
  const sent = picked.filter((d) => !d.profileUrl && ['submitted', 'check'].includes(d.status));
  const todo = picked.filter((d) => !d.profileUrl && !sent.includes(d));
  const niche = todo.filter((d) => d.found);
  const ready = todo.filter((d) => !d.needs && !d.found);
  let md = `# Where to list ${brand.name || 'this business'}\n\n`;
  md += `Business type: **${types.join(', ') || 'not set'}** · Industry: **${brand.industry?.join(', ') || 'none'}** · Customers in: **${brand.region?.join(', ') || 'not set'}**\n\n`;
  if (brand.profileGuessed) md += `> These three were guessed from the homepage. If one is wrong, correct it in seo/brand.json, set profileGuessed to false, and run \`seo listings\` again.\n\n`;
  if (!types.length) md += `> **Set productType in seo/brand.json** (${TYPES.join(', ')}). Only the universal sites are shown until then.\n\n`;
  md += `Finish the first five completely before starting a sixth. Real reviews and complete profiles are what help. Hundreds of thin directory entries do not, and Google treats links from low-quality directories as spam.\n\n`;

  const table = (rows) => `| | Site | Why it fits | Site reputation | Link | Cost | What it takes |\n|---|---|---|---|---|---|---|\n` + rows.map((d) => `| ${d.score} | [${cell(d.name)}](${d.url})${d.site === 'broken' ? ' (link failed when last checked)' : ''} | ${cell(d.why)} | ${reputation(d.rank)} | ${cell(d.link)} | ${cell(d.cost)} | ${cell(d.gate)} |`).join('\n') + '\n\n';
  if (ready.length) md += `## Start with these five\n\n${table(ready.slice(0, 5))}`;
  if (niche.length) md += `## Niche sites found for this business\n\nFound by the listing-finder agent, not part of the built-in catalogue.\n\n${table(niche)}`;
  if (ready.length > 5) md += `## Then these\n\n${table(ready.slice(5, 15))}`;
  if (ready.length > 15) md += `## Lower priority\n\n${table(ready.slice(15))}`;
  const gated = todo.filter((d) => d.needs && !d.found);
  if (gated.length) md += `## Only once you have the right thing to list\n\n` + gated.map((d) => `- **[${d.name}](${d.url})**: needs ${d.needs}. ${d.why} (Link: ${d.link}. Cost: ${d.cost}.)`).join('\n') + '\n\n';
  if (sent.length) md += `## Submitted, waiting to go live\n\n` + sent.map((d) => `- **${d.name}**: ${d.status === 'check' ? 'the button was pressed but the result was unclear, so check the site' : 'sent'} on ${d.submittedAt || 'an unknown date'}. Add its profileUrl to seo/listings.json once it is live.`).join('\n') + '\n\n';
  if (live.length) {
    md += `## Profiles you already have\n\n`;
    for (const d of live) {
      const state = d.reachable ? 'reachable' : d.blocked ? 'refuses automated checks, open it yourself' : 'NOT reachable';
      const link = d.reachable ? (d.linkType ? `, ${d.linkType} link to your site` : d.linksBack ? ', mentions your domain without a link' : ', does not mention your domain') : '';
      md += `- [${d.status === 'live' ? 'x' : ' '}] **${d.name}**: ${d.profileUrl} (${state}${link}${d.nameMatches === false ? ', brand name not found on the page' : ''}; checked ${d.checkedAt})\n`;
      if (d.refreshDue) md += `  - **Refresh due:** last updated ${d.updatedAt}. Update screenshots, features and pricing, then set updatedAt in seo/listings.json.\n`;
    }
    md += '\n';
  }
  md += `## Submission pack\n\nFrom seo/brand.json. Use these facts word for word everywhere, so every profile describes the same business.\n\n| Field | Value |\n|---|---|\n`;
  for (const k of ['name', 'url', 'tagline', 'shortDescription', 'longDescription', 'category', 'foundedYear', 'location', 'logoUrl', 'contactEmail']) md += `| ${k} | ${cell(brand[k] || '_missing_')} |\n`;
  if (missing.length) md += `\n**Fill in before submitting anywhere:** ${missing.join(', ')}\n`;
  md += `\n## How to read this\n\n- The first column is a 0–100 order of priority: fit with this business first, then the site's reputation, link type and cost. It is not a Google score.\n- Site reputation is the Tranco popularity rank of the directory's domain. It is not Moz DA or Ahrefs DR.\n- "Unverified" link means nobody has confirmed whether the link is followed. Add the profile URL to seo/listings.json once it is live and the next run reads the real link.\n- Costs and rules change; check them on the site before you sign up.\n`;
  if (problems.length) md += `\n**Skipped from seo/listings-extra.json:** ${problems.join('; ')}\n`;
  return md;
}
