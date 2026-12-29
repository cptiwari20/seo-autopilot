// Google APIs with a service account key file and no SDK: Search Console, URL Inspection, GA4. All read-only.
import fs from 'node:fs';
import crypto from 'node:crypto';

const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly';
export const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
export const addDays = (date, n) => isoDay(new Date(date).getTime() + n * 864e5);

export async function googleClient(keyFile) {
  const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3000 })}`;
  const jwt = `${unsigned}.${crypto.createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url')}`;
  const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) }).then((r) => r.json());
  if (!tok.access_token) throw new Error(`Google sign-in failed: ${tok.error_description || tok.error || 'no token'}`);
  const post = async (url, body, what, hint) => {
    const res = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${what}: ${data.error?.message || res.status}. ${hint}`);
    return data;
  };
  return {
    email: key.client_email,
    /** Search Console rows for a date range (inclusive). `page` limits it to one exact URL. */
    async search(property, { from, to, dimensions = ['query', 'page'], page }) {
      const body = { startDate: from, endDate: to, dimensions, rowLimit: 25000 };
      if (page) body.dimensionFilterGroups = [{ filters: [{ dimension: 'page', operator: 'equals', expression: page }] }];
      const data = await post(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, body, 'Search Console', `Add ${key.client_email} as a user on the property ${property}.`);
      return (data.rows || []).map((r) => ({ ...Object.fromEntries(dimensions.map((d, i) => [d, r.keys[i]])), clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }));
    },
    async inspect(property, url) {
      const d = await post('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: url, siteUrl: property }, 'URL Inspection', `${key.client_email} needs full access to ${property}.`);
      return d.inspectionResult?.indexStatusResult || {};
    },
    async analytics(propertyId, body) {
      const d = await post(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, body, 'Google Analytics', `Add ${key.client_email} as a Viewer on GA4 property ${propertyId} and enable the Google Analytics Data API.`);
      return (d.rows || []).map((r) => ({ dims: (r.dimensionValues || []).map((v) => v.value), nums: (r.metricValues || []).map((v) => +v.value || 0) }));
    },
  };
}
