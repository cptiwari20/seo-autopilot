// IndexNow: tell Bing, Yandex, Seznam and Naver which pages changed. Google does not take part.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get } from './util.js';

const PUBLIC = { hugo: 'static', sveltekit: 'static', gatsby: 'static', static: '.', jekyll: '.', eleventy: '.', unknown: '.' };
/** Create the key file where this framework serves static files from the site root. */
export function setupKey(cwd, framework = 'unknown', key = crypto.randomBytes(16).toString('hex')) {
  const dir = fs.existsSync(path.join(cwd, 'public')) ? 'public' : PUBLIC[framework] || 'public';
  fs.mkdirSync(path.join(cwd, dir), { recursive: true });
  const file = path.join(dir, `${key}.txt`);
  fs.writeFileSync(path.join(cwd, file), key);
  return { key, file };
}

/** Pages that are new or whose sitemap <lastmod> moved since they were last sent. */
export function changedUrls(sitemap, sent) {
  return sitemap.urls.filter((u) => !(u in sent) || (sitemap.lastmod[u] && sitemap.lastmod[u] !== sent[u]));
}

export async function keyIsLive(origin, key) {
  const r = await get(`${origin}/${key}.txt`, { timeout: 10000, maxBytes: 200 });
  return r.status === 200 && r.body.trim() === key;
}

const MEANING = { 200: 'accepted', 202: 'received, key check pending', 400: 'bad request', 403: 'the key file was not found or does not match', 422: 'some URLs do not belong to this host', 429: 'too many requests, try later' };
export async function submitUrls({ origin, key, urls, endpoint = process.env.INDEXNOW_ENDPOINT || 'https://api.indexnow.org/indexnow' }) {
  const host = new URL(origin).host;
  const urlList = urls.filter((u) => new URL(u).host === host).slice(0, 10000);
  if (!urlList.length) return { ok: false, count: 0, message: `none of the URLs are on ${host}` };
  const res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host, key, keyLocation: `${origin}/${key}.txt`, urlList }), signal: AbortSignal.timeout(20000) });
  return { ok: res.status === 200 || res.status === 202, status: res.status, count: urlList.length, urls: urlList, message: MEANING[res.status] || `HTTP ${res.status}` };
}
