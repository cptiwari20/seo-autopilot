// Turn one HTML document into the facts the checks need. No network here.
import * as cheerio from 'cheerio';
import { normUrl, words } from './util.js';
import { schemaGaps, isGenericText, isPlaceholderHref } from './checks.js';

const ANALYTICS = [
  ['GA4', /gtag\/js\?id=G-[A-Z0-9]+|["']G-[A-Z0-9]{6,}["']/],
  ['Google Tag Manager', /googletagmanager\.com\/gtm\.js|["']GTM-[A-Z0-9]{4,}["']/],
  ['Plausible', /plausible\.io\/js|\/js\/plausible/],
  ['Umami', /umami(\.is)?\/script|data-website-id=/],
  ['Matomo', /matomo\.js|piwik\.js/],
  ['PostHog', /posthog/i],
  ['Fathom', /usefathom\.com/],
  ['Vercel Analytics', /_vercel\/insights/],
  ['Cloudflare Web Analytics', /static\.cloudflareinsights\.com/],
  ['Microsoft Clarity', /clarity\.ms\/tag/],
];

export function parsePage(html, url) {
  const $ = cheerio.load(html);
  const baseHref = $('base[href]').attr('href');
  let base = url;
  try {
    if (baseHref) base = new URL(baseHref, url).href;
  } catch {}
  const meta = (sel) => ($(sel).attr('content') || '').trim();
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  // Structured data
  const jsonld = [];
  const jsonldErrors = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text();
    try {
      const data = JSON.parse(raw);
      const walk = (n) => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (n && typeof n === 'object') {
          if (n['@graph']) walk(n['@graph']);
          if (n['@type']) jsonld.push(n);
        }
      };
      walk(data);
    } catch (e) {
      jsonldErrors.push(e.message.slice(0, 120));
    }
  });
  const types = [...new Set(jsonld.flatMap((n) => [].concat(n['@type'])))];
  const byType = (re) => jsonld.find((n) => [].concat(n['@type']).some((t) => re.test(t)));
  const org = byType(/Organization|Business|Corporation|Service$|Store$|Agency|Brand|SoftwareApplication|Person$/);
  const article = byType(/Article|BlogPosting|NewsArticle/);

  // Links
  const links = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    const n = normUrl(href, base);
    if (n) links.push({ url: n, text: clean($(el).text()).slice(0, 80), nofollow: /nofollow/i.test($(el).attr('rel') || '') });
  });
  const hostName = new URL(url).hostname;
  const genericLinks = $('a[href]').toArray().filter((el) => !$(el).attr('aria-label') && isGenericText(clean($(el).text())) && normUrl($(el).attr('href'), base)?.includes('//' + hostName)).length;
  const placeholderLinks = $('a[href]').toArray().map((el) => $(el).attr('href')).filter(isPlaceholderHref).slice(0, 5);
  const assets = $('link[rel="stylesheet"][href], script[src]').toArray().map((el) => normUrl($(el).attr('href') || $(el).attr('src'), base)).filter(Boolean);

  // Images
  const imgs = $('img').toArray();
  const imgsNoAlt = imgs.filter((el) => $(el).attr('alt') === undefined && $(el).attr('role') !== 'presentation').length;

  const sized = (el) => ($(el).attr('width') && $(el).attr('height')) || /aspect-ratio|height/.test($(el).attr('style') || '');
  const lead = $('main img, article img').first();
  const imageUrls = imgs.map((el) => $(el).attr('src')).filter((u) => u && !u.startsWith('data:')).map((u) => { try { return new URL(u, base).href; } catch { return null; } }).filter(Boolean);

  // Headings
  const headings = $('h1,h2,h3,h4').toArray().map((el) => ({ level: +el.tagName[1], text: clean($(el).text()) })).filter((h) => h.text);

  // Text as a crawler without JavaScript sees it
  const mount = $('#root, #app, #__next, #__nuxt, #svelte, [data-reactroot]').length > 0;
  const scripts = $('script[src]').length;
  const hasTable = $('table').length > 0;
  const $b = cheerio.load(html);
  $b('script,style,noscript,svg,template,iframe').remove();
  const rawWords = words($b('body').text()).length;
  $b('nav,header,footer,aside,form').remove();
  const mainText = clean($b('main').length ? $b('main').text() : $b('body').text());
  const wordCount = words(mainText).length;

  // Passages: what sits directly under each H2/H3. Answer engines lift the block under the matching heading.
  const isQ = (t) => /\?$/.test(t) || /^(how|what|why|when|which|who|where|can|should|is|are|does|do)\b/i.test(t);
  const passages = [];
  $('h2,h3').each((_, el) => {
    const heading = clean($(el).text());
    if (!heading) return;
    const first = $(el).nextUntil('h1,h2,h3').filter('p').first();
    const scope = first.length ? first : $(el).parent().nextUntil('h1,h2,h3').find('p').first();
    if (!scope.length) return;
    passages.push({ heading, question: isQ(heading), firstWords: words(clean(scope.text())).length });
  });
  const figure = /\b\d+(?:\.\d+)?\s?(?:%|percent\b|million\b|billion\b)/i;
  const statParas = $('p,li').toArray().filter((el) => figure.test($(el).text()));
  const unsourcedStats = statParas.filter((el) => !$(el).find('a[href^="http"]').length).length;
  const metaDate = meta('meta[property="article:modified_time"]') || meta('meta[property="og:updated_time"]') || meta('meta[name="last-modified"]') || $('time[datetime]').last().attr('datetime') || '';

  const robotsMeta = (meta('meta[name="robots"]') + ' ' + meta('meta[name="googlebot"]')).toLowerCase();
  const icon = $('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').attr('href');

  return {
    title: clean($('head > title').first().text() || $('title').first().text()),
    description: meta('meta[name="description"]'),
    canonical: normUrl($('link[rel="canonical"]').attr('href') || '', base),
    robotsMeta,
    noindex: /noindex/.test(robotsMeta),
    lang: ($('html').attr('lang') || '').trim(),
    viewport: meta('meta[name="viewport"]'),
    og: { title: meta('meta[property="og:title"]'), description: meta('meta[property="og:description"]'), image: meta('meta[property="og:image"]'), type: meta('meta[property="og:type"]') },
    twitterCard: meta('meta[name="twitter:card"]'),
    h1: headings.filter((h) => h.level === 1).map((h) => h.text),
    headings,
    questionHeadings: headings.filter((h) => h.level > 1 && (/\?$/.test(h.text) || /^(how|what|why|when|which|who|where|can|should|is|are|does|do)\b/i.test(h.text))).length,
    hasTable,
    images: imgs.length,
    imagesNoAlt: imgsNoAlt,
    imagesNoSize: imgs.filter((el) => !sized(el)).length,
    firstImageLazy: lead.attr('loading') === 'lazy',
    imageUrls: [...new Set(imageUrls)],
    hreflang: $('link[rel="alternate"][hreflang]').toArray().map((el) => ({ lang: ($(el).attr('hreflang') || '').trim(), url: normUrl($(el).attr('href') || '', base) })),
    headingSkips: headings.some((h, i) => i > 0 && h.level - headings[i - 1].level > 1),
    genericLinks,
    placeholderLinks,
    assets,
    schemaGaps: schemaGaps(jsonld),
    links,
    wordCount,
    rawWords,
    spaShell: rawWords < 60 && (mount || scripts > 2),
    schemaTypes: types,
    jsonldErrors,
    org: org ? { type: [].concat(org['@type'])[0], id: org['@id'] || '', name: org.name, logo: !!org.logo, sameAs: [].concat(org.sameAs || []), url: org.url } : null,
    article: article ? { author: !!article.author, datePublished: article.datePublished, dateModified: article.dateModified } : null,
    analytics: ANALYTICS.filter(([, re]) => re.test(html)).map(([n]) => n),
    gscVerified: !!meta('meta[name="google-site-verification"]'),
    bingVerified: !!meta('meta[name="msvalidate.01"]'),
    favicon: icon || null,
    mixedContent: url.startsWith('https:') ? (html.match(/(?:src|href)=["']http:\/\/[^"']+\.(?:js|css|png|jpe?g|gif|webp|svg)/gi) || []).length : 0,
    htmlBytes: html.length,
    text: mainText.slice(0, 30000),
    passages,
    stats: statParas.length,
    unsourcedStats,
    hasRisks: headings.some((h) => /risk|limitation|drawback|downside|when not|trade-?off|not (a good fit|for)|cons\b/i.test(h.text)),
    modified: article?.dateModified || metaDate || article?.datePublished || meta('meta[property="article:published_time"]') || '',
    authorVisible: !!(article?.author || meta('meta[name="author"]') || $('[rel="author"], [itemprop="author"]').length),
    people: jsonld.filter((n) => [].concat(n['@type']).includes('Person')).map((n) => ({ name: n.name, worksFor: !!n.worksFor, sameAs: [].concat(n.sameAs || []) })),
  };
}
