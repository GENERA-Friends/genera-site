// Fake Google: checks the signed login and each report request, then runs scripts/fetch-ga.mjs against it.
import http from "node:http"; import { generateKeyPairSync, createVerify } from "node:crypto";
import { execFile } from "node:child_process"; import { promisify } from "node:util"; const run = promisify(execFile); import { readFileSync } from "node:fs";
// Run: node scripts/fetch-ga.test.mjs
import { fileURLToPath } from "node:url"; import { tmpdir } from "node:os";
const repo = fileURLToPath(new URL("..", import.meta.url)), out = tmpdir() + "/genera-traffic-test.json";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = { client_email: "ga@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
const seen = []; let ok = true; const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); ok &&= c; };
const row = (d, m) => ({ dimensionValues: d.map(value => ({ value })), metricValues: m.map(value => ({ value: String(value) })) });
const srv = http.createServer((q, r) => { let b = ""; q.on("data", c => b += c); q.on("end", () => {
  if (q.url === "/token") {
    const [h, c, sig] = new URLSearchParams(b).get("assertion").split(".");
    seen.push(createVerify("RSA-SHA256").update(h + "." + c).verify(publicKey, sig, "base64url") ? "jwt-ok" : "jwt-bad");
    return r.end(JSON.stringify({ access_token: "T" }));
  }
  if (q.headers.authorization !== "Bearer T") { r.statusCode = 401; return r.end("no auth"); }
  const j = JSON.parse(b), dim = j.dimensions?.[0]?.name; seen.push(q.url.split(":")[1] + ":" + (dim || (j.dateRanges?.length === 2 ? "weeks" : "-")));
  let rows = [];
  if (q.url.endsWith(":runRealtimeReport")) rows = [row([], [3])];
  else if (dim === "date") rows = [row(["20261129"], [4, 9]), row(["20261130"], [7, 15])];
  else if (!dim) rows = [row(["date_range_1"], [5, 8]), row(["date_range_0"], [11, 24])]; // GA returns ranges in any order
  else if (dim === "eventName") rows = [row(["page_view"], [24]), row(["view_activity"], [6]), row(["book_session"], [2])];
  else if (dim === "customEvent:activity_id") { r.statusCode = 400; return r.end("dimension not registered"); }
  else rows = [row([dim + "-a"], [5])];
  r.end(JSON.stringify({ rows }));
}); });
srv.listen(0, async () => {
  const base = `http://localhost:${srv.address().port}`;
  try {
    const res = await run("node", [repo + "/scripts/fetch-ga.mjs"], { cwd: repo,
      env: { ...process.env, GA_SA_KEY: JSON.stringify(key), GA_PROPERTY_ID: "566260930", GA_TOKEN_URL: base + "/token", GA_API_BASE: base, GA_OUT: out } }); console.log(res.stdout.trim());
    const t = JSON.parse(readFileSync(out, "utf8"));
    check(seen[0] === "jwt-ok", "login signed with the service-account key");
    check(t.activeNow === 3, "realtime users");
    check(t.week.users === 11 && t.week.prevUsers === 5, "this week vs last week picked by range name");
    check(t.daily.length === 2 && t.daily[1].date === "2026-11-30" && t.daily[1].views === 15, "daily series");
    check(t.events.book_session === 2, "booking events");
    check(Array.isArray(t.activities) && t.activities.length === 0, "unregistered activity_id is skipped, not fatal");
    check(!JSON.stringify(t).includes("private_key"), "no key in output");
    let failed = false; try { await run("node", [repo + "/scripts/fetch-ga.mjs"], { cwd: repo, env: { PATH: process.env.PATH } }); } catch { failed = true; }
    check(failed, "exits with an error when the key is missing");
  } finally { srv.close(); process.exitCode = ok ? 0 : 1; }
});
