// Listings tracker: picks the directories that fit the product, prepares one consistent submission pack,
// and verifies the profiles you have already created. It never submits anything; every listing needs your account.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, mapLimit } from './util.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'directories.json');

export function defaultBrand(a) {
  return {
    name: a?.home?.org?.name || (a?.home?.title || '').split(/[|–—-]/)[0].trim(),
    url: a?.site || '',
    tagline: '',
    shortDescription: a?.home?.description || '',
    longDescription: '',
    category: '',
    // Any of: saas, ai, dev-tool, mobile, ecommerce, ecommerce-app, agency, local, extension, wordpress
    productType: ['any'],
    foundedYear: '',
    location: '',
    logoUrl: '',
    contactEmail: '',
    profiles: a?.home?.org?.sameAs || [],
  };
}

export async function listings(outDir, brand, siteHost) {
  const all = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const types = new Set([...(brand.productType || []), 'any']);
  const picked = all.filter((d) => d.fit.some((f) => types.has(f)));
  const stateFile = path.join(outDir, 'listings.json');
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
  await mapLimit(picked, 4, async (d) => {
    const s = (state[d.name] ||= { status: 'todo', profileUrl: '' });
    if (!s.profileUrl) return;
    const r = await get(s.profileUrl, { timeout: 12000 });
    s.checkedAt = new Date().toISOString().slice(0, 10);
    s.reachable = r.status === 200;
    s.linksBack = r.status === 200 && siteHost ? r.body.includes(siteHost) : null;
    s.nameMatches = r.status === 200 && brand.name ? r.body.toLowerCase().includes(brand.name.toLowerCase()) : null;
    if (s.reachable && s.status === 'todo') s.status = 'live';
    if (s.status === 'live') s.updatedAt ||= s.checkedAt;
    s.refreshDue = s.status === 'live' && (Date.now() - new Date(s.updatedAt)) / 864e5 > 90;
  });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  return { picked: picked.map((d) => ({ ...d, ...state[d.name] })), brand };
}

export function listingsMarkdown({ picked, brand }) {
  const missing = ['name', 'tagline', 'shortDescription', 'longDescription', 'category', 'logoUrl', 'contactEmail'].filter((k) => !brand[k]);
  const box = (s) => (s === 'live' ? 'x' : ' ');
  let md = `# Listings tracker\n\nOne set of facts, used word-for-word everywhere. Engines trust a brand whose name, description and category match across every profile.\n\n`;
  md += `## Submission pack (from seo/brand.json)\n\n| Field | Value |\n|---|---|\n`;
  for (const k of ['name', 'url', 'tagline', 'shortDescription', 'longDescription', 'category', 'foundedYear', 'location', 'logoUrl', 'contactEmail']) md += `| ${k} | ${String(brand[k] || '_missing_').replace(/\|/g, '\\|')} |\n`;
  if (missing.length) md += `\n**Fill these in seo/brand.json before submitting anywhere:** ${missing.join(', ')}\n`;
  if ((brand.productType || ['any']).join() === 'any') md += `\n**Set productType in seo/brand.json** (saas, ai, dev-tool, mobile, ecommerce, ecommerce-app, agency, local, extension, wordpress) to get the directories that fit. Only the universal ones are shown below.\n`;
  md += `\n## Where to list (${picked.length} that fit: ${(brand.productType || ['any']).join(', ')})\n\nFinish five profiles completely before starting a sixth. Half-filled profiles on thirty directories do less than five complete ones.\n\n`;
  for (const d of picked) {
    md += `- [${box(d.status)}] **[${d.name}](${d.url})** — ${d.why}\n  - Cost: ${d.cost}. Gate: ${d.gate}. Link: ${d.link}.\n`;
    if (d.profileUrl) md += `  - Profile: ${d.profileUrl} — ${d.reachable ? 'reachable' : 'NOT reachable'}${d.linksBack === false ? ', does not mention your domain' : ''}${d.nameMatches === false ? ', brand name not found on the page' : ''} (checked ${d.checkedAt})\n`;
    if (d.refreshDue) md += `  - **Refresh due:** last updated ${d.updatedAt}. Update screenshots, features, pricing and review count, then set updatedAt in seo/listings.json.\n`;
    else md += `  - After creating it, put the profile URL in seo/listings.json so it gets verified and added to sameAs.\n`;
  }
  return md;
}
