// Shared helpers: HTTP with redirect tracking, robots.txt, sitemaps, URL handling.
import { gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

export const UA = 'Mozilla/5.0 (compatible; seo-autopilot/0.2; +https://github.com/cptiwari20/seo-autopilot)';

/** GET a URL, following redirects by hand so the chain is recorded. Never throws. */
export async function get(url, opts = {}) {
  const { ua = UA, timeout = 15000, maxRedirects = 8, method = 'GET', maxBytes = 3e6, binary = false, anyType = false, headers = {} } = opts;
  const chain = [];
  let cur = url;
  const t0 = Date.now();
  try {
    for (let i = 0; i <= maxRedirects; i++) {
      const res = await fetch(cur, {
        method,
        redirect: 'manual',
        headers: { 'user-agent': ua, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', ...headers },
        signal: AbortSignal.timeout(timeout),
      });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) {
        chain.push({ url: cur, status: res.status });
        await res.body?.cancel();
        cur = new URL(loc, cur).href;
        continue;
      }
      const h = Object.fromEntries(res.headers);
      const type = h['content-type'] || '';
      let body = '';
      let buf = null;
      if (method !== 'HEAD') {
        if (binary) buf = Buffer.from(await res.arrayBuffer());
        else if (anyType || !type || /text|xml|json|javascript/.test(type)) body = (await res.text()).slice(0, maxBytes);
        else await res.body?.cancel();
      }
      return { url, finalUrl: cur, status: res.status, headers: h, body, buf, chain, ms: Date.now() - t0 };
    }
    return { url, finalUrl: cur, status: 0, headers: {}, body: '', chain, ms: Date.now() - t0, error: 'too many redirects' };
  } catch (e) {
    const error = e.name === 'TimeoutError' ? 'timeout' : e.cause?.code || e.message;
    return { url, finalUrl: cur, status: 0, headers: {}, body: '', chain, ms: Date.now() - t0, error };
  }
}

export async function getJson(url, opts = {}) {
  const r = await get(url, { anyType: true, ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) } });
  if (r.status !== 200) return { ok: false, status: r.status, error: r.error };
  try {
    return { ok: true, data: JSON.parse(r.body) };
  } catch {
    return { ok: false, status: r.status, error: 'not JSON' };
  }
}

let rankQueue = Promise.resolve();
/** Tranco popularity rank: a number, null when the domain has none, undefined when the lookup failed.
 *  Tranco refuses more than about one request a second, so all lookups share one queue. */
export function trancoRank(host) {
  const job = rankQueue.then(async () => {
    for (let i = 0; i < 3; i++) {
      const r = await getJson(`https://tranco-list.eu/api/ranks/domain/${host}`, { timeout: 12000 });
      await new Promise((s) => setTimeout(s, r.ok ? 1100 : 2000 * (i + 1)));
      if (r.ok) return r.data.ranks?.[0]?.rank ?? null; // newest first
    }
  });
  rankQueue = job.catch(() => {});
  return job;
}

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const n = i++;
        out[n] = await fn(items[n], n);
      }
    }),
  );
  return out;
}

// ---------- URLs ----------
export const bareHost = (h) => h.toLowerCase().replace(/^www\./, '');

export function normalizeSite(site) {
  const s = /^https?:\/\//i.test(site) ? site : `https://${site}`;
  return new URL(s).href;
}

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|zip|gz|mp4|mp3|webm|mov|woff2?|ttf|eot|dmg|exe|csv|xlsx?|docx?|pptx?)$/i;

/** Canonical form of a link for crawling: no hash, no tracking params. Null if not crawlable. */
export function normUrl(href, base) {
  let u;
  try {
    u = new URL(href, base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|mc_)/i.test(k)) u.searchParams.delete(k);
  return u.href;
}
export const isHtmlLike = (url) => !SKIP_EXT.test(new URL(url).pathname);

// ---------- robots.txt ----------
export function parseRobots(txt) {
  const groups = [];
  const sitemaps = [];
  let cur = null;
  let lastUA = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === 'user-agent') {
      if (!lastUA) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase());
      lastUA = true;
    } else {
      lastUA = false;
      if (k === 'sitemap') sitemaps.push(v);
      else if ((k === 'allow' || k === 'disallow') && cur) cur.rules.push({ allow: k === 'allow', path: v });
    }
  }
  return { groups, sitemaps };
}

const escRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
function ruleMatches(pattern, p) {
  const end = pattern.endsWith('$');
  const body = (end ? pattern.slice(0, -1) : pattern).split('*').map(escRe).join('.*');
  return new RegExp('^' + body + (end ? '$' : '')).test(p);
}

/** Is `ua` allowed to fetch `p`? Longest matching rule wins; Allow wins ties (Google's rule). */
export function robotsAllowed(robots, ua, p = '/') {
  if (!robots) return true;
  const name = ua.toLowerCase();
  let gs = robots.groups.filter((g) => g.agents.some((a) => a !== '*' && name.includes(a)));
  if (!gs.length) gs = robots.groups.filter((g) => g.agents.includes('*'));
  let best = null;
  for (const r of gs.flatMap((g) => g.rules)) {
    if (!r.path || !ruleMatches(r.path, p)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

// ---------- sitemaps ----------
const decodeXml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

export async function loadSitemaps(urls, limit = 5000) {
  const seen = new Set();
  const files = [];
  const locs = [];
  const lastmod = {};
  const queue = [...urls];
  while (queue.length && files.length < 40 && locs.length < limit) {
    const u = queue.shift();
    if (seen.has(u)) continue;
    seen.add(u);
    const gz = /\.gz($|\?)/.test(u);
    const r = await get(u, { binary: gz });
    let xml = r.body;
    if (r.buf) {
      try {
        xml = gunzipSync(r.buf).toString();
      } catch {
        xml = r.buf.toString();
      }
    }
    const isXml = r.status === 200 && /<(urlset|sitemapindex)/i.test(xml);
    files.push({ url: u, status: r.status, valid: isXml });
    if (!isXml) continue;
    const found = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decodeXml(m[1]));
    if (/<sitemapindex/i.test(xml)) queue.push(...found);
    else {
      locs.push(...found);
      for (const [block] of xml.matchAll(/<url>[\s\S]*?<\/url>/gi)) {
        const loc = block.match(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/i)?.[1];
        const mod = block.match(/<lastmod>\s*([^<\s]+)/i)?.[1];
        if (loc && mod) lastmod[decodeXml(loc)] = mod;
      }
    }
  }
  return { files, urls: [...new Set(locs)].slice(0, limit), lastmod };
}

// ---------- config + output ----------
export function loadConfig(cwd = process.cwd()) {
  const f = path.join(cwd, 'seo.config.json');
  if (!fs.existsSync(f)) return {};
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    throw new Error(`seo.config.json is not valid JSON: ${e.message}`);
  }
}

export function writeOut(dir, name, content) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, name);
  fs.writeFileSync(f, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  return f;
}

export const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []);
