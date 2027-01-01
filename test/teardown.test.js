import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { pageKind, hasEquivalent, sample, teardown, teardownMarkdown } from '../src/teardown.js';

const u = (p) => 'https://x.com' + p;
async function serve(routes) {
  const s = http.createServer((q, r) => {
    const body = routes(`http://127.0.0.1:${s.address().port}`)[q.url];
    r.writeHead(body ? 200 : 404, { 'content-type': q.url.endsWith('.xml') ? 'text/xml' : /\.(txt|md)$/.test(q.url) ? 'text/plain' : 'text/html' }).end(body || '<html>no</html>');
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}
const map = (o, paths, date) => `<urlset>${paths.map((p, i) => `<url><loc>${o}${p}</loc><lastmod>${date || `2026-01-${10 + i}`}</lastmod></url>`).join('')}</urlset>`;

test('pages are sorted into kinds by address', () => {
  const cases = { '/': 'company', '/de/wrapped': 'localised', '/blog/taplio-pricing': 'comparison', '/blog/kleo-alternatives': 'comparison', '/pricing': 'landing', '/blog/a-vs-b': 'comparison', '/blog/best-linkedin-mcp-server': 'roundup', '/tools/headline-generator': 'tool', '/impressions-checker': 'tool', '/linkedin-benchmark': 'data', '/blog/anna-case-study': 'proof', '/blog/how-to-start': 'article', '/docs/api': 'docs', '/blog': 'company', '/linkedin-mcp': 'landing', '/free-tools/post-templates/launch': 'template' };
  for (const [p, kind] of Object.entries(cases)) assert.equal(pageKind(u(p)), kind, p);
});

test('an equivalent page is found by subject, ignoring words the whole site shares', () => {
  const mine = [u('/free-tools/carousel-maker'), u('/blog/linkedin-growth')];
  const common = new Set(['linkedin']);
  assert.ok(hasEquivalent('https://r.com/tools/linkedin-carousels', mine, common));
  assert.ok(hasEquivalent('https://r.com/pricing', [...mine, u('/pricing/')], common));
  assert.ok(!hasEquivalent('https://r.com/tools/linkedin-headline-generator', mine, common));
});

test('the sample covers every kind before taking more of one', () => {
  const urls = [...Array(20)].map((_, i) => u(`/blog/post-${i}`)).concat(u('/tools/a'), u('/linkedin-benchmark'));
  assert.deepEqual(new Set(sample(urls, 3).map(pageKind)), new Set(['article', 'tool', 'data']));
  assert.equal(sample(urls, 10).length, 10);
  assert.equal(sample(urls, 0).length, 0);
});

test('teardown reports gaps, AI files and stamped dates', async () => {
  const paths = ['/', '/tools/headline-generator', '/tools/carousel-maker', ...[...Array(9)].map((_, i) => `/blog/subject${i}`)];
  const rival = await serve((o) => ({
    '/': '<title>Rival</title><p>hi</p>', '/robots.txt': `User-agent: *\nDisallow: /blog/subject1\nSitemap: ${o}/sitemap.xml`, '/sitemap.xml': map(o, paths, '2026-12-31T10:00:00Z'),
    '/llms.txt': '# Rival', '/blog/subject0.md': '# Post', '/tools/headline-generator': '<title>Headline</title><script type="application/ld+json">{"@type":"WebApplication"}</script><main>one two three</main>',
  }));
  const me = await serve((o) => ({ '/': '<title>Me</title>', '/robots.txt': `User-agent: *\nAllow: /\nSitemap: ${o}/sitemap.xml`, '/sitemap.xml': map(o, ['/', '/free-tools/carousel-maker']) }));
  try {
    const t = await teardown(me.url, rival.url);
    const tools = t.kinds.find((k) => k.kind === 'tool');
    assert.equal(tools.theirs, 2);
    assert.equal(tools.mine, 1);
    assert.deepEqual(tools.missing, [rival.url + '/tools/headline-generator']);
    assert.deepEqual(tools.schema, ['WebApplication']);
    assert.ok(t.rival.llmsTxt && t.rival.markdownArticles && t.rival.stampedDates);
    assert.ok(!t.me.llmsTxt && !t.me.markdownArticles && !t.me.stampedDates);
    assert.ok(!t.pages.some((p) => p.url.endsWith('/subject1')), 'robots.txt is respected');
    const md = teardownMarkdown(t);
    assert.match(md, /not\*\* what works for them/);
    assert.match(md, /headline-generator/);
  } finally { rival.close(); me.close(); }
});
