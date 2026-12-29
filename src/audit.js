// Crawl a site and run every check. Returns one plain object (pages, findings, scores, checklist).
import { get, mapLimit, bareHost, normalizeSite, normUrl, isHtmlLike, parseRobots, robotsAllowed, loadSitemaps } from './util.js';
import { parsePage } from './page.js';
import { pageSpeed } from './psi.js';
import { semantics } from './semantic.js';
import { extraChecks } from './checks.js';

// Bots that fetch pages to answer a live question. Blocking these removes you from that product's answers.
export const SEARCH_BOTS = [
  ['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Google Search'],
  ['Bingbot', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', 'Bing and Copilot'],
  ['OAI-SearchBot', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot', 'ChatGPT search'],
  ['ChatGPT-User', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot', 'ChatGPT browsing'],
  ['PerplexityBot', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)', 'Perplexity'],
  ['Claude-SearchBot', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)', 'Claude search'],
  ['Claude-User', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)', 'Claude browsing'],
];
// Bots that collect training data. Blocking these is a business choice, not an SEO error.
export const TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot', 'Applebot-Extended', 'Bytespider', 'meta-externalagent'];

export const CATEGORIES = ['Crawling & indexing', 'On-page', 'Content', 'Structured data', 'AI search', 'Performance', 'Tracking & setup'];
const PENALTY = { critical: 25, warning: 8, info: 2 };

export async function audit(site, o = {}) {
  const maxPages = o.maxPages ?? 50;
  const log = o.log || (() => {});
  const start = normalizeSite(site);
  const findings = [];
  /** owner: 'agent' = fixable by editing the repo, 'you' = needs an account, DNS, or a decision. */
  const add = (category, severity, id, title, detail, urls = [], fix = '', owner = 'agent') =>
    findings.push({ category, severity, id, title, detail, urls: [...new Set(urls)].slice(0, 25), count: new Set(urls).size, fix, owner });

  log(`Fetching ${start}`);
  const home = await get(start);
  if (!home.status || home.status >= 400) throw new Error(`Could not load ${start} (${home.error || 'HTTP ' + home.status})`);
  const homeUrl = normUrl(home.finalUrl);
  const origin = new URL(homeUrl).origin;
  const host = bareHost(new URL(homeUrl).hostname);
  const internal = (u) => bareHost(new URL(u).hostname) === host;

  // ---------- site-level files ----------
  const robotsRes = await get(origin + '/robots.txt');
  const robots = robotsRes.status === 200 && !/<html/i.test(robotsRes.body) ? parseRobots(robotsRes.body) : null;
  const sitemap = await loadSitemaps(robots?.sitemaps.length ? robots.sitemaps : [origin + '/sitemap.xml']);
  const sitemapOk = sitemap.files.some((f) => f.valid);

  // ---------- crawl ----------
  log(`Crawling up to ${maxPages} pages`);
  const pages = new Map();
  const queued = new Set([homeUrl]);
  const queue = [{ url: homeUrl, depth: 0 }];
  const enqueue = (url, depth) => {
    if (!url || queued.has(url) || !internal(url) || !isHtmlLike(url)) return;
    if (!robotsAllowed(robots, 'seo-autopilot', new URL(url).pathname)) return;
    queued.add(url);
    queue.push({ url, depth });
  };
  while (queue.length && pages.size < maxPages) {
    const batch = queue.splice(0, Math.min(5, maxPages - pages.size));
    await Promise.all(
      batch.map(async ({ url, depth }) => {
        const r = url === homeUrl ? home : await get(url);
        const p = { url, depth, status: r.status, ms: r.ms, error: r.error, headers: r.headers };
        if (r.chain.length && url !== homeUrl) {
          p.status = r.chain[0].status;
          p.redirectTo = normUrl(r.finalUrl);
          p.hops = r.chain.length;
          enqueue(p.redirectTo, depth);
        } else if (r.status === 200 && /html/.test(r.headers['content-type'] || '')) {
          Object.assign(p, parsePage(r.body, r.finalUrl), { html: true });
          if (/noindex/i.test(r.headers['x-robots-tag'] || '')) p.noindex = true;
          for (const l of p.links) enqueue(l.url, depth + 1);
        }
        pages.set(url, p);
      }),
    );
  }
  const truncated = queue.length > 0;
  const all = [...pages.values()];
  const htmlPages = all.filter((p) => p.html);
  const indexable = htmlPages.filter((p) => !p.noindex && (!p.canonical || p.canonical === p.url));
  const homePage = pages.get(homeUrl);
  // Identity guard: stop before judging (or changing) the wrong site.
  const expect = [].concat(o.expect || []).filter(Boolean);
  if (expect.length) {
    const seen = [homePage.title, homePage.h1?.join(' '), homePage.og?.title, homePage.org?.name, homePage.text].join(' ').toLowerCase();
    if (!expect.some((e) => seen.includes(String(e).toLowerCase()))) throw new Error(`${homeUrl} does not mention "${expect.join('" or "')}". This may be the wrong site or a parking page, so the audit stopped. Fix "site" or "expect" in seo.config.json.`);
  }

  // Link graph
  const linkSources = new Map(); // target -> pages that link to it
  for (const p of htmlPages)
    for (const l of p.links) {
      if (!linkSources.has(l.url)) linkSources.set(l.url, new Set());
      linkSources.get(l.url).add(p.url);
    }
  for (const p of all) p.inlinks = [...(linkSources.get(p.url) || [])].filter((u) => u !== p.url).length;
  pageRank(htmlPages, internal);

  // Links to URLs we did not crawl: check they resolve.
  const uncrawledInternal = [...linkSources.keys()].filter((u) => internal(u) && !pages.has(u)).slice(0, 100);
  const external = o.external === false ? [] : [...linkSources.keys()].filter((u) => !internal(u)).slice(0, 40);
  log(`Checking ${uncrawledInternal.length + external.length} links`);
  const linkStatus = new Map();
  await mapLimit([...uncrawledInternal, ...external], 8, async (u) => {
    const r = await get(u, { timeout: 10000, maxBytes: 1000 });
    linkStatus.set(u, r);
  });

  // ---------- checks: crawling & indexing ----------
  const C = 'Crawling & indexing';
  const asked = bareHost(new URL(start).hostname);
  if (asked !== host) add(C, 'warning', 'site-forwards', `${asked} forwards to a different domain (${host})`, `This whole report describes ${host}, because that is where the address given leads.`, [start], `If ${host} is not the site you meant, correct the address or the domain forwarding. If the move is intended, set "site" to ${host}.`, 'you');
  const httpsOk = homeUrl.startsWith('https://');
  if (!httpsOk) add(C, 'critical', 'https', 'Site is not served over HTTPS', `The homepage resolves to ${homeUrl}.`, [homeUrl], 'Enable HTTPS on the host and redirect all HTTP traffic to it.', 'you');
  const httpVariant = await get(`http://${new URL(homeUrl).hostname}/`, { timeout: 10000 });
  const httpRedirects = httpVariant.status === 0 || httpVariant.finalUrl.startsWith('https://');
  if (httpsOk && !httpRedirects) add(C, 'warning', 'http-redirect', 'HTTP does not redirect to HTTPS', 'The http:// address serves a page instead of redirecting.', [httpVariant.url], 'Add a permanent (301) redirect from http:// to https:// at the host or CDN.', 'you');

  const hn = new URL(homeUrl).hostname;
  const alt = hn.startsWith('www.') ? hn.slice(4) : 'www.' + hn;
  const altRes = hn.split('.').length <= 3 ? await get(`https://${alt}/`, { timeout: 10000 }) : null;
  const singleHost = !altRes || altRes.status === 0 || new URL(altRes.finalUrl).hostname === hn;
  const altHost = altRes && altRes.status ? new URL(altRes.finalUrl).hostname : '';
  const altElsewhere = !singleHost && bareHost(altHost) !== host;
  if (altElsewhere) add(C, 'critical', 'host-elsewhere', `${alt} sends visitors to a different site (${altHost})`, `Anyone typing or linking to ${alt} lands on ${altHost}, not on this site, and links to ${alt} pass their value there.`, [`https://${alt}/`], `Point ${alt} at this site and redirect it to ${hn} with a 301 (DNS or domain-forwarding setting).`, 'you');
  else if (!singleHost) add(C, 'warning', 'host-duplicate', 'Both www and non-www versions serve the site', `${alt} answers without redirecting to ${hn}, so every page exists twice.`, [`https://${alt}/`], `Redirect ${alt} to ${hn} with a 301.`, 'you');

  if (!robots) add(C, 'warning', 'robots-missing', 'No robots.txt', `${origin}/robots.txt returned ${robotsRes.status || robotsRes.error}.`, [], 'Add a robots.txt that allows crawling and lists the sitemap.');
  else {
    if (!robotsAllowed(robots, 'Googlebot', '/')) add(C, 'critical', 'robots-blocks-google', 'robots.txt blocks Googlebot from the whole site', 'A Disallow: / rule applies to Googlebot.', [origin + '/robots.txt'], 'Remove the Disallow: / rule (often left over from staging).');
    if (!robots.sitemaps.length && sitemapOk) add(C, 'info', 'robots-no-sitemap', 'robots.txt does not list the sitemap', 'Crawlers find sitemaps fastest through a Sitemap: line.', [], `Add "Sitemap: ${origin}/sitemap.xml" to robots.txt.`);
  }

  if (!sitemapOk) add(C, 'warning', 'sitemap-missing', 'No XML sitemap found', `Looked at ${sitemap.files.map((f) => f.url).join(', ')}.`, [], 'Generate sitemap.xml from the site routes and reference it in robots.txt.');
  else {
    const sample = sitemap.urls.filter((u) => !pages.has(normUrl(u))).slice(0, 25);
    const sampleRes = await mapLimit(sample, 8, (u) => get(u, { timeout: 10000, maxBytes: 1000 }));
    const bad = sample.filter((u, i) => sampleRes[i].status !== 200 || sampleRes[i].chain.length);
    for (const u of sitemap.urls) { const p = pages.get(normUrl(u)); if (p && (p.status !== 200 || p.redirectTo)) bad.push(u); }
    if (bad.length) add(C, 'warning', 'sitemap-bad-urls', 'Sitemap lists URLs that redirect or fail', 'A sitemap should contain only final, 200-status, indexable URLs.', bad, 'Regenerate the sitemap so it lists only live canonical URLs.');
    const inMap = new Set(sitemap.urls.map((u) => normUrl(u)));
    const missing = indexable.filter((p) => !inMap.has(p.url)).map((p) => p.url);
    if (missing.length) add(C, 'warning', 'sitemap-incomplete', 'Indexable pages are missing from the sitemap', `${missing.length} crawled pages are not listed.`, missing, 'Add these routes to the sitemap generator.');
    if (!truncated) {
      const orphans = sitemap.urls.map((u) => normUrl(u)).filter((u) => u && internal(u) && !queued.has(u));
      if (orphans.length) add(C, 'warning', 'orphans', 'Orphan pages: in the sitemap but not linked from anywhere', `${orphans.length} URLs have no internal link pointing to them.`, orphans, 'Link each page from a relevant hub, listing, or related-content block.');
    }
  }

  const notFound = await get(origin + '/seo-autopilot-missing-page-check', { timeout: 10000 });
  const soft404 = notFound.status === 200;
  if (soft404) add(C, 'warning', 'soft-404', 'Missing pages return 200 instead of 404', 'A made-up URL returned HTTP 200, so search engines can index error pages.', [notFound.url], 'Return a real 404 status from the not-found route.');

  const errorPages = all.filter((p) => p.status >= 400 || p.status === 0);
  const brokenTargets = [...errorPages.map((p) => p.url), ...uncrawledInternal.filter((u) => { const s = linkStatus.get(u)?.status; return s >= 400 || s === 0; })];
  if (brokenTargets.length) {
    const lines = brokenTargets.slice(0, 15).map((u) => `${u} ← linked from ${[...(linkSources.get(u) || [])][0] || 'sitemap'}`);
    add(C, 'critical', 'broken-internal', 'Broken internal links', lines.join('\n'), brokenTargets, 'Fix or remove each link, or restore the page / add a redirect.');
  }
  const redirected = all.filter((p) => p.redirectTo && linkSources.has(p.url));
  if (redirected.length) add(C, 'info', 'links-to-redirects', 'Internal links point at redirecting URLs', 'Each redirect hop wastes crawl budget and a little link value.', redirected.map((p) => `${p.url} → ${p.redirectTo}`), 'Update the links to point straight at the final URL.');
  const chains = all.filter((p) => p.hops > 1);
  if (chains.length) add(C, 'warning', 'redirect-chains', 'Redirect chains (more than one hop)', '', chains.map((p) => p.url), 'Collapse each chain into a single 301.', 'you');
  const brokenExternal = external.filter((u) => [404, 410].includes(linkStatus.get(u)?.status) || /ENOTFOUND/.test(linkStatus.get(u)?.error || ''));
  if (brokenExternal.length) add(C, 'warning', 'broken-external', 'Broken outbound links', '', brokenExternal, 'Replace or remove the dead links.');

  if (homePage.noindex) add(C, 'critical', 'home-noindex', 'Homepage is set to noindex', 'Search engines are told not to index the homepage.', [homeUrl], 'Remove the noindex robots directive.');
  const noindexed = htmlPages.filter((p) => p.noindex && p !== homePage);
  if (noindexed.length) add(C, 'info', 'noindex-pages', 'Pages set to noindex', 'Confirm each of these is meant to stay out of search.', noindexed.map((p) => p.url), 'Remove noindex from any page that should rank.');
  const deep = indexable.filter((p) => p.depth > 3);
  if (deep.length) add(C, 'warning', 'click-depth', 'Pages more than 3 clicks from the homepage', 'Deep pages are crawled less and receive little internal authority.', deep.map((p) => p.url), 'Link them from hub pages, navigation, or related-content blocks.');
  const weak = indexable.filter((p) => p.inlinks <= 1 && p !== homePage && p.depth > 0);
  if (weak.length && htmlPages.length > 5) add(C, 'info', 'few-inlinks', 'Pages with only one internal link pointing to them', '', weak.map((p) => p.url), 'Add contextual links from related pages.');

  const paramPages = indexable.filter((p) => new URL(p.url).search);
  if (paramPages.length) add(C, 'warning', 'param-urls', 'URLs with query parameters are indexable', 'Filter, sort and tracking parameters create near-identical copies of a page. Each of these declares itself canonical (or has no canonical).', paramPages.map((p) => p.url), 'Point the canonical at the clean URL, or noindex filter and sort variants.');

  // ---------- on-page ----------
  const P = 'On-page';
  const urlsOf = (arr) => arr.map((p) => p.url);
  const dupes = (key) => {
    const m = new Map();
    for (const p of indexable) if (p[key]) m.set(p[key], [...(m.get(p[key]) || []), p.url]);
    return [...m.values()].filter((v) => v.length > 1).flat();
  };
  const sel = (fn) => indexable.filter(fn);
  let x;
  if ((x = sel((p) => !p.title)).length) add(P, 'critical', 'title-missing', 'Pages without a <title>', '', urlsOf(x), 'Give every page a unique title of 30–60 characters that leads with its main topic.');
  if ((x = sel((p) => p.title.length > 60)).length) add(P, 'info', 'title-long', 'Titles longer than 60 characters', 'Google truncates long titles in results.', urlsOf(x), 'Shorten to 60 characters, keeping the main topic first.');
  if ((x = sel((p) => p.title && p.title.length < 15)).length) add(P, 'info', 'title-short', 'Very short titles', '', urlsOf(x), 'Expand the title to describe the page.');
  if ((x = dupes('title')).length) add(P, 'warning', 'title-dupe', 'Duplicate titles', 'Pages sharing a title compete with each other.', x, 'Write a distinct title for each page.');
  if ((x = sel((p) => !p.description)).length) add(P, 'warning', 'desc-missing', 'Pages without a meta description', '', urlsOf(x), 'Add a 120–160 character description that states what the page offers.');
  if ((x = sel((p) => p.description.length > 165)).length) add(P, 'info', 'desc-long', 'Meta descriptions longer than 160 characters', '', urlsOf(x), 'Trim to 160 characters.');
  if ((x = dupes('description')).length) add(P, 'info', 'desc-dupe', 'Duplicate meta descriptions', '', x, 'Write a distinct description for each page.');
  if ((x = sel((p) => !p.h1.length)).length) add(P, 'warning', 'h1-missing', 'Pages without an H1', '', urlsOf(x), 'Add one H1 that names the page topic.');
  if ((x = sel((p) => p.h1.length > 1)).length) add(P, 'info', 'h1-multiple', 'Pages with more than one H1', '', urlsOf(x), 'Keep one H1; demote the rest to H2.');
  // A canonical is an instruction to index a different URL. If that URL redirects, errors or lives on
  // another host, the page it sits on is unlikely to be indexed at all.
  const elsewhere = htmlPages.filter((p) => !p.noindex && p.canonical && p.canonical !== p.url);
  const targets = [...new Set(elsewhere.map((p) => p.canonical))].filter((u) => !pages.has(u) || pages.get(u).status !== 200 || pages.get(u).redirectTo).slice(0, 40);
  const targetRes = await mapLimit(targets, 6, (u) => get(u, { timeout: 10000, maxBytes: 500 }));
  const deadTargets = new Map(targets.map((u, i) => [u, targetRes[i]]).filter(([, r]) => r.status !== 200 || r.chain.length));
  const badCanon = elsewhere.filter((p) => deadTargets.has(p.canonical));
  if (badCanon.length) {
    const eg = deadTargets.get(badCanon[0].canonical);
    add(C, 'critical', 'canonical-broken', 'Canonical tags point at URLs that redirect or do not load', `${badCanon.length} of ${htmlPages.length} pages tell search engines to index a different address, and that address ${eg.chain.length ? `redirects to ${eg.finalUrl}` : `returns ${eg.status || eg.error}`}. Pages in this state are usually not indexed. Example: ${badCanon[0].url} → ${badCanon[0].canonical}`, badCanon.map((p) => p.url), 'Make each canonical the exact final URL the page is served from (same host, same protocol, same trailing-slash style).');
  }
  if ((x = htmlPages.filter((p) => !p.noindex && !p.canonical)).length) add(P, 'warning', 'canonical-missing', 'Pages without a canonical tag', 'Without it, URL variants (parameters, trailing slashes) can split ranking signals.', urlsOf(x), 'Add a self-referencing <link rel="canonical"> to every page.');
  if ((x = htmlPages.filter((p) => !p.lang)).length) add(P, 'info', 'lang-missing', 'Missing lang attribute on <html>', '', urlsOf(x), 'Set <html lang="en"> (or the right language).');
  if ((x = htmlPages.filter((p) => !p.viewport)).length) add(P, 'critical', 'viewport-missing', 'Pages without a mobile viewport tag', 'Google indexes the mobile version; these pages render as desktop on phones.', urlsOf(x), 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
  if ((x = sel((p) => !p.og.title || !p.og.image)).length) add(P, 'warning', 'og-missing', 'Missing Open Graph title or image', 'Links shared on social and chat apps show a bare URL.', urlsOf(x), 'Add og:title, og:description, og:image (1200×630) and twitter:card to the page head.');
  const imgTotal = htmlPages.reduce((n, p) => n + p.images, 0);
  const imgNoAlt = htmlPages.reduce((n, p) => n + p.imagesNoAlt, 0);
  if (imgNoAlt && imgNoAlt / imgTotal > 0.1) add(P, 'warning', 'img-alt', `${imgNoAlt} of ${imgTotal} images have no alt text`, 'Alt text is how image search and screen readers understand an image.', urlsOf(htmlPages.filter((p) => p.imagesNoAlt)), 'Add descriptive alt text; use alt="" for decorative images.');
  if ((x = htmlPages.filter((p) => p.mixedContent)).length) add(P, 'warning', 'mixed-content', 'HTTPS pages load resources over HTTP', '', urlsOf(x), 'Change the resource URLs to https://.');
  if (!homePage.favicon) add(P, 'info', 'favicon', 'No favicon declared', 'Google shows the favicon next to mobile results.', [], 'Add <link rel="icon"> pointing at a 48×48 or larger icon.');

  for (const f of extraChecks({ all, htmlPages, indexable, homePage, robots, host })) add(...f);
  const images = [...new Set(htmlPages.flatMap((p) => p.imageUrls))].slice(0, 40);
  const imageRes = await mapLimit(images, 8, (u) => get(u, { method: 'HEAD', timeout: 8000 }));
  const heavy = images.map((u, i) => [u, +(imageRes[i].status === 200 && imageRes[i].headers['content-length']) || 0]).filter(([, n]) => n > 300000).sort((a, b) => b[1] - a[1]);
  if (heavy.length) add('Performance', 'warning', 'img-heavy', `${heavy.length} images are larger than 300 KB`, `Checked ${images.length} images.`, heavy.map(([u, n]) => `${u} (${Math.round(n / 1024)} KB)`), 'Resize to the displayed size and serve WebP or AVIF.');

  // ---------- content ----------
  const T = 'Content';
  if ((x = sel((p) => p.wordCount < 200 && !p.spaShell)).length) add(T, 'warning', 'thin', 'Thin pages (under 200 words of main content)', 'Thin pages rarely rank and drag down the site-wide quality signal.', urlsOf(x), 'Expand with useful, specific content, merge into a stronger page, or noindex.');
  const trust = ['about', 'contact', 'privacy', 'terms'].filter((w) => !htmlPages.some((p) => p.links.some((l) => new RegExp(w, 'i').test(l.url + ' ' + l.text))));
  if (trust.length) add(T, 'warning', 'trust-pages', `No link found to: ${trust.join(', ')}`, 'About, contact, privacy and terms pages are basic trust signals for users and quality raters.', [], 'Create the missing pages and link them from the footer.');

  // ---------- structured data ----------
  const S = 'Structured data';
  if ((x = htmlPages.filter((p) => p.jsonldErrors.length)).length) add(S, 'critical', 'jsonld-invalid', 'Invalid JSON-LD (does not parse)', x[0].jsonldErrors[0], urlsOf(x), 'Fix the JSON syntax; generate it with JSON.stringify rather than by hand.');
  if (!homePage.org) add(S, 'warning', 'org-schema', 'Homepage has no Organization schema', 'Organization markup tells search and AI engines exactly who the brand is.', [homeUrl], 'Add Organization (or LocalBusiness / SoftwareApplication) JSON-LD with name, url, logo and sameAs profile links.');
  else {
    if (!homePage.org.sameAs.length) add(S, 'warning', 'sameas', 'Organization schema has no sameAs links', 'sameAs ties the site to its official profiles so engines resolve one entity.', [homeUrl], 'List the official LinkedIn, X, GitHub, Crunchbase and review-platform profile URLs in sameAs.');
    if (!homePage.org.logo) add(S, 'info', 'org-logo', 'Organization schema has no logo', '', [homeUrl], 'Add a logo URL to the Organization markup.');
  }
  if (homePage.org) {
    if (!homePage.org.id) add(S, 'info', 'org-id', 'Organization schema has no @id', 'A stable @id (for example https://yoursite.com/#organization) lets every other page and schema block refer to the same entity.', [homeUrl], 'Add "@id" to the Organization and reference it from Article publisher and WebSite publisher.');
    const same = homePage.org.sameAs.filter((u) => /^https?:/.test(u));
    const own = same.filter((u) => { try { return bareHost(new URL(u).hostname) === host; } catch { return false; } });
    if (own.length) add(S, 'warning', 'sameas-self', 'sameAs lists your own site', 'sameAs must point at other sites\' profiles of the same entity. A wrong URL here can make engines merge two different entities.', own, 'Remove these from sameAs; keep only official third-party profiles.');
    const sameRes = await mapLimit(same.filter((u) => !own.includes(u)).slice(0, 12), 4, (u) => get(u, { timeout: 10000, maxBytes: 1000 }));
    const dead = same.filter((u) => !own.includes(u)).slice(0, 12).filter((u, i) => [404, 410].includes(sameRes[i].status) || /ENOTFOUND/.test(sameRes[i].error || ''));
    if (dead.length) add(S, 'warning', 'sameas-dead', 'sameAs links to profiles that no longer exist', '', dead, 'Fix or remove the dead profile URLs.');
  }
  const badPeople = htmlPages.flatMap((p) => p.people.filter((x) => x.sameAs.some((u) => { try { return bareHost(new URL(u).hostname) === host && new URL(u).pathname === '/'; } catch { return false; } })).map(() => p.url));
  if (badPeople.length) add(S, 'warning', 'person-sameas', 'A Person schema lists the company homepage in sameAs', 'This tells engines the company site is that person\'s personal site. Use worksFor for the company.', badPeople, 'Move the company URL to worksFor and keep only the person\'s own profiles in sameAs.');
  const longform = indexable.filter((p) => p.wordCount >= 600 && p !== homePage);
  const articles = longform.filter((p) => p.og.type === 'article' || /\/(blog|articles?|posts?|guides?|news|learn|resources|insights)\//i.test(p.url));
  if ((x = articles.filter((p) => !p.article)).length) add(S, 'info', 'article-schema', 'Articles without Article schema', '', urlsOf(x), 'Add Article/BlogPosting JSON-LD with headline, author (a Person), datePublished and dateModified.');
  if ((x = articles.filter((p) => p.article && (!p.article.author || !p.article.dateModified))).length) add(S, 'info', 'article-fields', 'Article schema missing author or dateModified', 'A named author and a visible update date are the cheapest trust and freshness signals.', urlsOf(x), 'Add author and dateModified to the Article markup.');

  // ---------- AI search ----------
  const A = 'AI search';
  if ((x = htmlPages.filter((p) => p.spaShell && !p.noindex)).length) add(A, x.includes(homePage) || x.length / htmlPages.length > 0.2 ? 'critical' : 'warning', 'js-only', 'Content is invisible without JavaScript', `These pages contain almost no text in the raw HTML (${x[0].rawWords} words on the first). ChatGPT, Claude and Perplexity crawlers do not run JavaScript, so they see a blank page.`, urlsOf(x), 'Render pages on the server (SSR) or pre-render them at build time (SSG).');
  if (robots) {
    const blocked = SEARCH_BOTS.filter(([n]) => !robotsAllowed(robots, n, '/')).map(([n, , what]) => `${n} (${what})`);
    if (blocked.length) add(A, 'critical', 'ai-bots-robots', 'robots.txt blocks search and answer-engine crawlers', `Blocked: ${blocked.join(', ')}. The site cannot be cited by those products.`, [origin + '/robots.txt'], 'Allow these user agents in robots.txt. Blocking training-only bots (GPTBot, ClaudeBot, Google-Extended) is a separate choice.');
  }
  log('Testing crawler access');
  const botRes = await mapLimit(SEARCH_BOTS, 4, ([, ua]) => get(homeUrl, { ua, timeout: 12000, maxBytes: 2000 }));
  const botAccess = SEARCH_BOTS.map(([name], i) => ({ name, status: botRes[i].status, error: botRes[i].error }));
  const refused = botAccess.filter((b) => b.status !== 200);
  if (refused.length) add(A, 'critical', 'ai-bots-firewall', 'The server refuses some crawlers', refused.map((b) => `${b.name}: ${b.status || b.error}`).join(', ') + '. This is usually a CDN or firewall bot rule, not robots.txt. (Tested by user-agent only; a firewall may still treat real crawler IPs differently.)', [homeUrl], 'In the CDN/WAF (Cloudflare, Vercel, etc.), allow verified search and AI-search bots.', 'you');
  const training = robots ? TRAINING_BOTS.filter((n) => !robotsAllowed(robots, n, '/')) : [];
  if (longform.length) {
    if ((x = longform.filter((p) => p.questionHeadings === 0)).length) add(A, 'info', 'question-headings', 'Long-form pages with no question-style headings', 'Answer engines split a prompt into sub-questions and pull the passage under the matching heading.', urlsOf(x), 'Phrase H2/H3s as the questions buyers ask and answer each in the first 1–2 sentences below it.');
    if ((x = longform.filter((p) => !p.hasTable)).length) add(A, 'info', 'tables', 'Long-form pages with no table', 'Comparisons in real HTML tables are easier for engines to extract than prose.', urlsOf(x), 'Where the page compares options, add a factual table.');
  }

  // Passage-level checks on long-form pages: is each block liftable as an answer?
  const slowAnswers = longform.filter((p) => { const q = p.passages.filter((x) => x.question); return q.length >= 2 && q.filter((x) => x.firstWords < 8 || x.firstWords > 110).length / q.length > 0.5; });
  if (slowAnswers.length) add(A, 'warning', 'answer-first', 'Question headings are not followed by a direct answer', 'On these pages most paragraphs under a question heading are too short or too long to stand alone as the answer.', urlsOf(slowAnswers), 'Open each section with a 1–3 sentence answer to its heading, then add detail.');
  const unsourced = articles.filter((p) => p.stats >= 3 && p.unsourcedStats / p.stats > 0.6);
  if (unsourced.length) add(A, 'warning', 'unsourced-stats', 'Figures stated without a source beside them', 'Most numeric claims on these pages have no link in the same paragraph. Engines attach a citation to the nearest claim, and unsupported numbers reduce trust.', urlsOf(unsourced), 'Link each figure to its primary source in the same sentence, or remove it.');
  if ((x = articles.filter((p) => !p.hasRisks)).length) add(A, 'info', 'no-limits', 'Articles with no risks or limitations section', '', urlsOf(x), 'Add a short "risks, limitations, or when not to use" section with concrete thresholds.');
  const ageDays = (d) => (Date.now() - new Date(d)) / 864e5;
  const stale = articles.filter((p) => p.modified && ageDays(p.modified) > 90);
  if (stale.length) add(T, 'info', 'stale', 'Articles not updated in over 90 days', 'Freshness matters most for answer engines. Oldest first.', urlsOf(stale.sort((a, b) => new Date(a.modified) - new Date(b.modified))), 'Recheck figures against their sources, update what changed, and bump dateModified.');
  if ((x = articles.filter((p) => !p.modified)).length) add(T, 'info', 'undated', 'Articles with no published or updated date', '', urlsOf(x), 'Show a date on the page and in Article schema (datePublished, dateModified).');
  if ((x = articles.filter((p) => !p.authorVisible)).length) add(T, 'warning', 'no-author', 'Articles with no named author', 'Anonymous content fails the basic experience and expertise test.', urlsOf(x), 'Add a real author with a bio page, and Person schema linked from the article.');

  // Meaning-level checks
  const sem = semantics(indexable);
  if (sem.duplicates.length) add(T, 'warning', 'near-duplicates', 'Pages that are more than 40% identical', 'Near-duplicate pages are the signature of scaled, templated content.', sem.duplicates.flatMap((d) => [`${d.a} ≈ ${d.b} (${Math.round(d.overlap * 100)}%)`]), 'Merge them into one page with a redirect, or rewrite each around data only it has.');
  if (sem.competing.length) add(T, 'info', 'cannibalisation', 'Pages competing for the same topic', 'Two pages about one subject split clicks and links between them.', sem.competing.map((d) => `${d.a} ↔ ${d.b}`), 'Give each a distinct angle and intent, or merge and redirect.');
  if (sem.offTopic.length) add(T, 'info', 'off-topic', 'Pages far from the site\'s core subject', `Estimated from the words on each page. The site centres on: ${sem.coreTerms.join(', ')}.`, sem.offTopic.map((p) => p.url), 'Check each: improve and connect it to the core topic, or prune it. Legal and contact pages are expected here and can be ignored.');

  // ---------- performance ----------
  const F = 'Performance';
  if (home.ms > 1500) add(F, 'warning', 'ttfb', `Homepage took ${home.ms} ms to respond`, 'Measured from this machine, one request. Slow server response delays everything else.', [homeUrl], 'Cache the page at the CDN/edge or pre-render it.', 'you');
  const slow = htmlPages.filter((p) => p.ms > 3000 && p !== homePage);
  if (slow.length) add(F, 'info', 'slow-pages', 'Pages slower than 3 s to respond', '', urlsOf(slow), 'Cache or pre-render these routes.');
  if (homePage.htmlBytes > 500000) add(F, 'info', 'html-size', `Homepage HTML is ${(homePage.htmlBytes / 1024).toFixed(0)} KB`, '', [homeUrl], 'Trim inlined data, SVGs and scripts.');
  let psi = null;
  if (o.psi !== false) {
    log('Running PageSpeed Insights (mobile)');
    psi = await pageSpeed(homeUrl, o.psiKey);
    if (psi.ok) {
      if (psi.performance < 50) add(F, 'critical', 'psi-perf', `Mobile performance score is ${psi.performance}/100`, psi.summary, [homeUrl], psi.opportunities.join('; ') || 'Reduce JavaScript, optimise images, and cache.');
      else if (psi.performance < 90) add(F, 'warning', 'psi-perf', `Mobile performance score is ${psi.performance}/100`, psi.summary, [homeUrl], psi.opportunities.join('; ') || 'Reduce JavaScript, optimise images, and cache.');
      if (psi.field && psi.field.overall === 'SLOW') add(F, 'critical', 'cwv', 'Real-user Core Web Vitals are failing', psi.fieldSummary, [homeUrl], 'Fix the failing metric first: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.');
      if (psi.accessibility < 90) add(F, 'warning', 'psi-a11y', `Accessibility score is ${psi.accessibility}/100`, psi.a11yIssues.join('; '), [homeUrl], 'Fix contrast, labels, and alt text flagged by Lighthouse.');
    }
  }

  // ---------- tracking & setup ----------
  const K = 'Tracking & setup';
  const analytics = [...new Set(htmlPages.flatMap((p) => p.analytics))];
  if (!analytics.length) add(K, 'warning', 'analytics', 'No analytics tag detected', 'No GA4, Tag Manager, Plausible, Umami, Matomo, PostHog or similar script was found in the HTML. (Tags loaded only through a consent manager can be missed.)', [], 'Add a GA4 (or privacy-friendly) analytics tag to the site layout.', 'you');
  if (!homePage.gscVerified) add(K, 'info', 'gsc', 'No Google Search Console verification tag on the homepage', 'The site may still be verified by DNS. Without Search Console there is no query, index or AI-feature data.', [], 'Verify the domain in Search Console and submit the sitemap.', 'you');
  const llms = await get(origin + '/llms.txt', { timeout: 8000, maxBytes: 2000 });

  // ---------- scores ----------
  const scores = {};
  for (const c of CATEGORIES) scores[c] = Math.max(0, 100 - findings.filter((f) => f.category === c).reduce((n, f) => n + PENALTY[f.severity], 0));
  const overall = Math.round(CATEGORIES.reduce((n, c) => n + scores[c], 0) / CATEGORIES.length);

  const has = (id) => findings.some((f) => f.id === id);
  const item = (label, ok, how = '') => ({ label, status: ok ? 'pass' : 'fail', how });
  const manual = (label, how) => ({ label, status: 'manual', how });
  const checklist = [
    item('Served over HTTPS, HTTP redirects to it', httpsOk && httpRedirects),
    item('One hostname (www or non-www), the other redirects', singleHost),
    item('robots.txt present and not blocking Google', !!robots && !has('robots-blocks-google')),
    item('XML sitemap present and listed in robots.txt', sitemapOk && !!robots?.sitemaps.length),
    item('Missing pages return a real 404', !soft404),
    item('No broken internal links', !has('broken-internal')),
    item('Every page has a unique title and description', !has('title-missing') && !has('title-dupe') && !has('desc-missing')),
    item('Every page has one H1 and a working canonical tag', !has('h1-missing') && !has('canonical-missing') && !has('canonical-broken')),
    item('Mobile viewport tag on every page', !has('viewport-missing')),
    item('Open Graph image and title on every page', !has('og-missing')),
    item('Organization schema with sameAs on the homepage', !!homePage.org && homePage.org.sameAs.length > 0),
    item('Content readable without JavaScript', !has('js-only')),
    item('Search and AI-search crawlers allowed (robots.txt and firewall)', !has('ai-bots-robots') && !has('ai-bots-firewall')),
    item('About, contact, privacy and terms pages linked', !has('trust-pages')),
    item(`Analytics tag installed${analytics.length ? ' (' + analytics.join(', ') + ')' : ''}`, analytics.length > 0, 'Create a GA4 property at analytics.google.com and add the tag to the layout.'),
    psi?.ok ? item(`PageSpeed mobile performance ≥ 90 (now ${psi.performance})`, psi.performance >= 90) : manual('PageSpeed Insights mobile score ≥ 90', `Run https://pagespeed.web.dev/analysis?url=${encodeURIComponent(homeUrl)} (set PSI_API_KEY to automate this).`),
    psi?.ok && psi.field ? item('Core Web Vitals pass for real users', psi.field.overall !== 'SLOW') : manual('Core Web Vitals pass for real users', 'Needs enough Chrome traffic to appear; check Search Console → Core Web Vitals.'),
    manual('Google Search Console: domain verified, sitemap submitted', 'https://search.google.com/search-console'),
    manual('Bing Webmaster Tools: site added (also feeds ChatGPT and Copilot)', 'https://www.bing.com/webmasters — it can import straight from Search Console.'),
    manual('GA4 is receiving data and key events are marked', 'analytics.google.com → Reports → Realtime'),
    manual('Rich results valid', `https://search.google.com/test/rich-results?url=${encodeURIComponent(homeUrl)}`),
    manual('Google Business Profile claimed (if you serve a local area)', 'https://business.google.com'),
  ];

  const strip = ({ links, headers, headings, text, passages, people, assets, imageUrls, ...p }) => ({ ...p, outlinks: links?.length });
  return {
    site: homeUrl, host, generatedAt: new Date().toISOString(),
    stats: { crawled: all.length, htmlPages: htmlPages.length, indexable: indexable.length, truncated, sitemapUrls: sitemap.urls.length, avgWords: Math.round(indexable.reduce((n, p) => n + p.wordCount, 0) / (indexable.length || 1)), homeMs: home.ms },
    overall, scores, findings, checklist,
    robots: { present: !!robots, sitemaps: robots?.sitemaps || [], trainingBotsBlocked: training },
    botAccess, analytics, llmsTxt: llms.status === 200 && !/<html/i.test(llms.body),
    psi: psi?.ok ? psi : { ok: false, error: psi?.error || 'skipped' },
    home: { title: homePage.title, description: homePage.description, h1: homePage.h1[0] || '', org: homePage.org, ogImage: homePage.og.image, schemaTypes: homePage.schemaTypes },
    semantics: { focus: sem.focus, coreTerms: sem.coreTerms, linkIdeas: sem.linkIdeas.slice(0, 60) },
    topPages: [...htmlPages].sort((a, b) => b.pr - a.pr).slice(0, 10).map((p) => ({ url: p.url, score: +p.pr.toFixed(4), inlinks: p.inlinks })),
    pages: all.map(strip),
  };
}

/** Internal PageRank: which pages the site's own links treat as most important. */
function pageRank(pages, internal, d = 0.85, iters = 20) {
  const idx = new Map(pages.map((p, i) => [p.url, i]));
  const n = pages.length;
  if (!n) return;
  const out = pages.map((p) => [...new Set(p.links.map((l) => l.url))].filter((u) => idx.has(u) && u !== p.url && internal(u)).map((u) => idx.get(u)));
  let pr = new Array(n).fill(1 / n);
  for (let k = 0; k < iters; k++) {
    const next = new Array(n).fill((1 - d) / n);
    let dangling = 0;
    out.forEach((targets, i) => {
      if (!targets.length) dangling += pr[i];
      else for (const t of targets) next[t] += (d * pr[i]) / targets.length;
    });
    pr = next.map((v) => v + (d * dangling) / n);
  }
  pages.forEach((p, i) => (p.pr = pr[i]));
}
