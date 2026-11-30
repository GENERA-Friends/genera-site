// Pulls GENERA's Google Analytics numbers into data/traffic.json for the /staff dashboard.
// Runs in GitHub Actions (.github/workflows/traffic.yml). Needs:
//   GA_SA_KEY       the Google service-account JSON key (a GitHub secret, never committed)
//   GA_PROPERTY_ID  the GA4 property number, e.g. 566260930
// Only aggregate counts are written: the file is public on GitHub Pages.
import { createSign } from "node:crypto";
import { writeFileSync } from "node:fs";

const TOKEN_URL = process.env.GA_TOKEN_URL || "https://oauth2.googleapis.com/token";
const API = process.env.GA_API_BASE || "https://analyticsdata.googleapis.com/v1beta";
const OUT = process.env.GA_OUT || "data/traffic.json";
const PROPERTY = process.env.GA_PROPERTY_ID;
const key = JSON.parse(process.env.GA_SA_KEY || "null");
if (!PROPERTY || !key?.client_email || !key?.private_key) {
  console.error("Missing GA_PROPERTY_ID or GA_SA_KEY (service-account JSON).");
  process.exit(1);
}

const b64 = s => Buffer.from(s).toString("base64url");
async function token() {
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64(JSON.stringify({
    iss: key.client_email, scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = createSign("RSA-SHA256").update(body).sign(key.private_key, "base64url");
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: body + "." + sig }) });
  if (!r.ok) throw new Error("Google login failed: " + r.status + " " + await r.text());
  return (await r.json()).access_token;
}

const auth = await token();
async function report(kind, req) {
  const r = await fetch(`${API}/properties/${PROPERTY}:${kind}`, { method: "POST",
    headers: { authorization: "Bearer " + auth, "content-type": "application/json" }, body: JSON.stringify(req) });
  if (!r.ok) throw new Error(kind + " failed: " + r.status + " " + await r.text());
  return ((await r.json()).rows || []).map(x => ({ d: (x.dimensionValues || []).map(v => v.value), m: x.metricValues.map(v => +v.value) }));
}
const last28 = [{ startDate: "27daysAgo", endDate: "today" }];
const top = (dim, metric, extra = {}) => report("runReport", { dateRanges: last28, dimensions: [{ name: dim }],
  metrics: [{ name: metric }], orderBys: [{ metric: { metricName: metric }, desc: true }], limit: 8, ...extra })
  .then(rows => rows.map(x => [x.d[0], x.m[0]]));

const [daily, weeks, now, events, pages, devices, countries] = await Promise.all([
  report("runReport", { dateRanges: last28, dimensions: [{ name: "date" }],
    metrics: [{ name: "activeUsers" }, { name: "screenPageViews" }], orderBys: [{ dimension: { dimensionName: "date" } }] }),
  // this week vs the week before (GA names the two ranges date_range_0 / date_range_1)
  report("runReport", { dateRanges: [{ startDate: "6daysAgo", endDate: "today" }, { startDate: "13daysAgo", endDate: "7daysAgo" }],
    metrics: [{ name: "activeUsers" }, { name: "screenPageViews" }] }),
  report("runRealtimeReport", { metrics: [{ name: "activeUsers" }] }),
  top("eventName", "eventCount"),
  top("pageTitle", "screenPageViews"),
  top("deviceCategory", "activeUsers"),
  top("country", "activeUsers"),
]);
// activity_id only exists once it is registered as a custom dimension in GA; skip it until then
const activities = await top("customEvent:activity_id", "eventCount",
  { dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { value: "view_activity" } } } }).catch(() => []);

const week = i => weeks.find(x => x.d[0] === "date_range_" + i)?.m || [0, 0];
const out = {
  updatedAt: new Date().toISOString(),
  activeNow: now[0]?.m[0] || 0,
  week: { users: week(0)[0], views: week(0)[1], prevUsers: week(1)[0], prevViews: week(1)[1] },
  daily: daily.map(x => ({ date: x.d[0].replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3"), users: x.m[0], views: x.m[1] })),
  events: Object.fromEntries(events), pages, activities, devices, countries,
};
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log(`Wrote ${OUT}: ${out.activeNow} active now, ${out.week.users} users this week.`);
