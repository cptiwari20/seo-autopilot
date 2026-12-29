// Extra page checks that need no network: hreflang, images, schema fields, link text, security headers.
// Each returns findings as [category, severity, id, title, detail, urls, fix, owner?].
import { robotsAllowed, bareHost } from './util.js';

const GENERIC = /^(click here|here|read more|learn more|more|see more|find out more|this|link|this page|continue|details|view)$/i;
const isStub = (n) => Object.keys(n).every((k) => ['@type', '@id', '@context'].includes(k)); // a reference to another node

// Fields Google requires before a page can earn the rich result. An array means "at least one of".
const REQUIRED = {
  Product: ['name', ['offers', 'review', 'aggregateRating']],
  BreadcrumbList: ['itemListElement'],
  Event: ['name', 'startDate', 'location'],
  JobPosting: ['title', 'description', 'datePosted', 'hiringOrganization', ['jobLocation', 'applicantLocationRequirements']],
  Recipe: ['name', 'image'],
  VideoObject: ['name', 'thumbnailUrl', 'uploadDate'],
  LocalBusiness: ['name', 'address'],
  SoftwareApplication: ['name', 'offers', ['aggregateRating', 'review']],
};
export function schemaGaps(nodes) {
  const out = [];
  for (const n of nodes) {
    if (isStub(n)) continue;
    for (const t of [].concat(n['@type'])) {
      const missing = (REQUIRED[t] || []).filter((f) => ![].concat(f).some((k) => n[k] !== undefined && n[k] !== '' && n[k] !== null)).map((f) => [].concat(f).join(' or '));
      if (missing.length) out.push(`${t}: ${missing.join(', ')}`);
    }
  }
  return [...new Set(out)];
}

export const isGenericText = (t) => GENERIC.test(t.replace(/[\s→»›>.…]+$/u, '').trim());
/** Links whose address was never filled in by the template. */
export const isPlaceholderHref = (h) => /\{\{|\$\{|%7B%7B|\[(slug|id)\]|(^|\/)(undefined|null)(\/|$|\?)|\[object/i.test(h || '');

const LANG = /^(x-default|[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?)$/i;
export function hreflangProblems(pages) {
  const map = new Map(pages.map((p) => [p.url, p]));
  const out = { invalid: [], noSelf: [], noReturn: [], broken: [], noDefault: [] };
  for (const p of pages) {
    const alts = p.hreflang || [];
    if (!alts.length) continue;
    const bad = alts.filter((a) => !LANG.test(a.lang) || /-uk$/i.test(a.lang) || !a.url);
    if (bad.length) out.invalid.push(`${p.url} (${bad.map((a) => a.lang || 'empty').join(', ')})`);
    if (!alts.some((a) => a.url === p.url)) out.noSelf.push(p.url);
    if (!alts.some((a) => /^x-default$/i.test(a.lang))) out.noDefault.push(p.url);
    for (const a of alts) {
      if (!a.url || a.url === p.url) continue;
      const t = map.get(a.url);
      if (!t) continue; // not crawled: unknown, so say nothing
      if (t.status !== 200 || t.redirectTo) out.broken.push(`${p.url} → ${a.url} (${t.status})`);
      else if (t.html && !t.hreflang.some((b) => b.url === p.url)) out.noReturn.push(`${a.url} does not point back to ${p.url}`);
    }
  }
  return out;
}

const UTILITY = /\/(log-?in|sign-?in|dashboard|my-account|cart|basket|checkout|wp-admin|admin|thank-you|password-reset|forgot-password)\/?$/i;

export function extraChecks({ all, htmlPages, indexable, homePage, robots, host }) {
  const f = [];
  const urls = (ps) => ps.map((p) => p.url);
  const C = 'Crawling & indexing', P = 'On-page', S = 'Structured data', F = 'Performance', K = 'Tracking & setup';
  let x;

  if ((x = all.filter((p) => p.redirectTo && [302, 303, 307].includes(p.status) && !UTILITY.test(new URL(p.redirectTo).pathname))).length)
    f.push([C, 'info', 'temporary-redirects', 'Internal URLs use temporary redirects', 'A 302 or 307 says the move is not final, so the old address can stay in the index.', x.map((p) => `${p.url} → ${p.redirectTo} (${p.status})`), 'Use 301 or 308 where the move is permanent. Leave language and sign-in redirects as they are.']);
  if ((x = indexable.filter((p) => UTILITY.test(new URL(p.url).pathname))).length)
    f.push([C, 'info', 'utility-indexable', 'Sign-in, cart or admin pages can be indexed', '', urls(x), 'Add noindex to pages nobody should reach from search.']);
  if ((x = htmlPages.filter((p) => p.placeholderLinks.length)).length)
    f.push([C, 'critical', 'placeholder-links', 'Links contain unfilled template placeholders', x[0].placeholderLinks[0], urls(x), 'Fix the template so the link receives its value.']);
  if (robots) {
    const blocked = [...new Set(htmlPages.flatMap((p) => p.assets))].filter((u) => bareHost(new URL(u).hostname) === host && !robotsAllowed(robots, 'Googlebot', new URL(u).pathname));
    if (blocked.length) f.push([C, 'warning', 'robots-blocks-assets', 'robots.txt blocks CSS or JavaScript from Googlebot', 'Google renders pages before ranking them. Without these files it may see a broken layout.', blocked, 'Allow the CSS and JavaScript paths in robots.txt.']);
  }

  const h = hreflangProblems(all);
  if (h.invalid.length) f.push([C, 'warning', 'hreflang-invalid', 'Invalid hreflang codes', 'Use a language code, optionally with a country: en, en-GB (not en-UK), pt-BR.', h.invalid, 'Correct the codes; engines ignore ones they do not recognise.']);
  if (h.broken.length) f.push([C, 'warning', 'hreflang-broken', 'hreflang points at pages that redirect or fail', '', h.broken, 'Point each hreflang at the final, working URL.']);
  if (h.noReturn.length) f.push([C, 'warning', 'hreflang-return', 'hreflang links are not returned', 'Both versions must point at each other or the pair is ignored.', h.noReturn, 'Generate the same full set of alternates on every language version.']);
  if (h.noSelf.length) f.push([C, 'info', 'hreflang-self', 'hreflang sets do not include the page itself', '', h.noSelf, 'Add a self-referencing hreflang entry.']);
  if (h.noDefault.length) f.push([C, 'info', 'hreflang-default', 'No x-default hreflang', '', h.noDefault, 'Add hreflang="x-default" for visitors whose language you do not cover.']);

  if ((x = indexable.filter((p) => p.headingSkips)).length) f.push([P, 'info', 'heading-skips', 'Heading levels are skipped', 'For example an H2 followed directly by an H4.', urls(x), 'Step down one level at a time so the outline is clear to screen readers and parsers.']);
  if ((x = htmlPages.filter((p) => p.genericLinks >= 3)).length) f.push([P, 'info', 'generic-anchors', 'Internal links with generic text', '"Read more" and "click here" tell engines nothing about the page they point to.', urls(x), 'Name the destination in the link text, or add a descriptive aria-label.']);
  if ((x = indexable.filter((p) => /lorem ipsum/i.test(p.text))).length) f.push(['Content', 'critical', 'lorem-ipsum', 'Placeholder text is live', '"Lorem ipsum" was found on indexable pages.', urls(x), 'Replace it with real copy, or take the page down.']);

  if ((x = indexable.filter((p) => p.schemaGaps.length)).length) f.push([S, 'info', 'schema-fields', 'Structured data is missing required fields', `Pages in this state cannot earn the rich result. ${[...new Set(x.flatMap((p) => p.schemaGaps))].slice(0, 6).join('; ')}.`, urls(x), 'Add the missing fields from real data on the page. If the data does not exist (such as reviews), remove the markup instead.']);

  const unsized = htmlPages.reduce((n, p) => n + p.imagesNoSize, 0);
  const total = htmlPages.reduce((n, p) => n + p.images, 0);
  if (unsized > 2 && unsized / total > 0.2) f.push([F, 'info', 'img-size', `${unsized} of ${total} images have no width and height`, 'The page can jump as they load, which hurts Cumulative Layout Shift. Images sized in CSS may be fine.', urls(htmlPages.filter((p) => p.imagesNoSize)), 'Set width and height attributes (or a CSS aspect-ratio) on every image.']);
  if ((x = htmlPages.filter((p) => p.firstImageLazy)).length) f.push([F, 'info', 'lazy-lead-image', 'The first content image is lazy-loaded', 'If this is the main image on screen, lazy loading delays Largest Contentful Paint.', urls(x), 'Remove loading="lazy" from the lead image and add fetchpriority="high".']);

  const hd = homePage.headers || {};
  const missing = [
    homePage.url.startsWith('https:') && !hd['strict-transport-security'] && 'Strict-Transport-Security',
    !hd['x-content-type-options'] && 'X-Content-Type-Options',
    !hd['x-frame-options'] && !/frame-ancestors/i.test(hd['content-security-policy'] || '') && 'X-Frame-Options (or CSP frame-ancestors)',
    !hd['referrer-policy'] && 'Referrer-Policy',
  ].filter(Boolean);
  if (missing.length) f.push([K, 'info', 'security-headers', `Security headers not set: ${missing.join(', ')}`, 'Not a ranking factor. They protect visitors and are often asked for in vendor reviews.', [homePage.url], 'Set them in the framework or host configuration.']);
  return f;
}
