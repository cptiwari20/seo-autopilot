// Maintainers: refresh the catalogue. Checks every link and stores each site's Tranco popularity rank.
// Usage: node scripts/check-directories.mjs   (under a minute; needs `unzip`)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { get, mapLimit, bareHost } from '../src/util.js';
import { rankHost } from '../src/listings.js';

const FILE = new URL('../data/directories.json', import.meta.url);
const all = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const today = new Date().toISOString().slice(0, 10);
const browser = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

const links = () => mapLimit(all, 12, async (d) => {
  const r = await get(d.url, { ua: browser, timeout: 12000 });
  // These statuses mean the site is up but refuses scripts; only a person can confirm those pages.
  d.status = r.status >= 200 && r.status < 300 ? 'ok' : [400, 401, 403, 405, 406, 429].includes(r.status) ? 'blocks-bots' : 'broken';
  d.checked = today;
  if (d.status === 'broken') console.log(`BROKEN  ${d.name}  ${d.url}  ${r.status || r.error}`);
  else if (bareHost(new URL(r.finalUrl).hostname) !== bareHost(new URL(d.url).hostname)) console.log(`MOVED   ${d.name}  ${d.url} -> ${r.finalUrl.slice(0, 120)}`);
});

// One download of the daily list instead of one rate-limited API call per domain.
async function ranks() {
  const res = await fetch('https://tranco-list.eu/top-1m.csv.zip', { signal: AbortSignal.timeout(50000) });
  if (!res.ok) throw new Error(`Tranco list: HTTP ${res.status}`);
  const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tranco-')), 'list.zip');
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  const wanted = new Map(all.map((d) => [d.rankDomain || rankHost(d.url), null]));
  let lines = 0;
  for await (const line of readline.createInterface({ input: spawn('unzip', ['-p', zip]).stdout })) {
    const [n, host] = line.trim().split(',');
    lines++;
    if (wanted.has(host)) wanted.set(host, +n);
  }
  fs.rmSync(path.dirname(zip), { recursive: true });
  if (lines < 900000) throw new Error(`Tranco list looks incomplete (${lines} lines); ranks left unchanged`);
  for (const d of all) d.rank = wanted.get(d.rankDomain || rankHost(d.url));
}

const [, r] = await Promise.allSettled([links(), ranks()]);
if (r.status === 'rejected') console.log(`RANKS NOT UPDATED: ${r.reason.message}`);
fs.writeFileSync(FILE, '[\n' + all.map((d) => '  ' + JSON.stringify(d)).join(',\n') + '\n]\n');
console.log(`${all.length} sites: ${['ok', 'blocks-bots', 'broken'].map((s) => `${all.filter((d) => d.status === s).length} ${s}`).join(', ')}; ${all.filter((d) => d.rank).length} ranked`);
