// Google PageSpeed Insights: Lighthouse lab scores plus real-user Core Web Vitals when Chrome has enough data.
// Works without a key at low volume; set PSI_API_KEY for reliable use.
import { get } from './util.js';

export async function pageSpeed(url, key = process.env.PSI_API_KEY, strategy = 'mobile') {
  const q = new URLSearchParams({ url, strategy });
  for (const c of ['performance', 'seo', 'accessibility', 'best-practices']) q.append('category', c);
  if (key) q.set('key', key);
  const r = await get(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { timeout: 90000, maxBytes: 5e6, headers: { accept: 'application/json' } });
  if (r.status !== 200) return { ok: false, error: r.status === 429 ? 'rate limited (set PSI_API_KEY)' : r.error || `HTTP ${r.status}` };
  let d;
  try {
    d = JSON.parse(r.body);
  } catch {
    return { ok: false, error: 'unreadable response' };
  }
  const lh = d.lighthouseResult;
  if (!lh) return { ok: false, error: 'no Lighthouse result' };
  const score = (c) => Math.round((lh.categories[c]?.score ?? 0) * 100);
  const a = lh.audits;
  const lab = { lcp: a['largest-contentful-paint']?.displayValue, cls: a['cumulative-layout-shift']?.displayValue, tbt: a['total-blocking-time']?.displayValue, fcp: a['first-contentful-paint']?.displayValue };
  const opportunities = Object.values(a)
    .filter((x) => x.details?.type === 'opportunity' && x.details.overallSavingsMs > 150)
    .sort((x, y) => y.details.overallSavingsMs - x.details.overallSavingsMs)
    .slice(0, 4)
    .map((x) => `${x.title} (~${Math.round(x.details.overallSavingsMs)} ms)`);
  const a11yIssues = (lh.categories.accessibility?.auditRefs || []).map((ref) => a[ref.id]).filter((x) => x && x.score === 0).slice(0, 5).map((x) => x.title);
  const le = d.loadingExperience?.metrics;
  const field = le && d.loadingExperience.overall_category
    ? {
        overall: d.loadingExperience.overall_category,
        lcpMs: le.LARGEST_CONTENTFUL_PAINT_MS?.percentile,
        inpMs: le.INTERACTION_TO_NEXT_PAINT?.percentile,
        cls: le.CUMULATIVE_LAYOUT_SHIFT_SCORE ? le.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : undefined,
      }
    : null;
  return {
    ok: true, strategy,
    performance: score('performance'), seo: score('seo'), accessibility: score('accessibility'), bestPractices: score('best-practices'),
    lab, field, opportunities, a11yIssues,
    summary: `Lab: LCP ${lab.lcp}, CLS ${lab.cls}, blocking time ${lab.tbt}.`,
    fieldSummary: field ? `p75 LCP ${field.lcpMs} ms, INP ${field.inpMs ?? 'n/a'} ms, CLS ${field.cls ?? 'n/a'}.` : '',
  };
}
