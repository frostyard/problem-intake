import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { healthPoint, reportPoint } from "../../src/analytics.ts";
import appProblem from "../fixtures/examples/app_problem.json" with { type: "json" };
import count from "../fixtures/examples/count.json" with { type: "json" };

// Vite resolves the unadorned schema import in stats.ts. Supply the JSON
// format for that same file when loading the jobs directly in Node.
const schemaURL = new URL("../../schema/v1.json", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const result = nextResolve(specifier, context);
    return result.url === schemaURL ? { ...result, importAttributes: { type: "json" } } : result;
  },
});
const { runWeeklyJob, runHealthJob } = await import("../../src/jobs.ts").finally(() => hooks.deregister());

function localAnalytics(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE problem_reports (timestamp TEXT, _sample_interval INTEGER,
      blob1 TEXT, blob2 TEXT, blob3 TEXT, blob4 TEXT, blob5 TEXT,
      blob6 TEXT, blob7 TEXT, blob8 TEXT, blob9 TEXT, blob10 TEXT);
    CREATE TABLE problem_intake_health (timestamp TEXT, _sample_interval INTEGER, blob1 TEXT, blob2 TEXT);
  `);
  // SQLite checks column mapping and aggregation, not Analytics Engine's
  // dialect. Timestamps already use sortable UTC text; format JSON ourselves.
  db.function("toDateTime", (value) => value);
  const account = "0".repeat(32);
  t.mock.method(globalThis, "fetch", async (url, { method, body }) => {
    assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`);
    assert.equal(method, "POST");
    const data = db.prepare(body.replace(/ FORMAT JSON$/, "")).all();
    return Response.json({ data });
  });

  const kv = new Map();
  const env = {
    AE_READ_TOKEN: "test-ae-token-not-a-real-secret",
    CF_ACCOUNT_ID: account,
    STATS: {
      get: async (key) => kv.get(key) ?? null,
      put: async (key, value) => { kv.set(key, JSON.parse(value)); },
    },
  };
  return { db, env, kv };
}

test("weekly SQL groups reports by app and class, and installs by image version", async (t) => {
  const { db, env, kv } = localAnalytics(t);
  const insert = db.prepare("INSERT INTO problem_reports VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const { frames, ...detail } = appProblem.detail;
  const error = { ...appProblem, detail: { ...detail, class: "error", code: "cache.load_failed" } };
  // Same app and image, but two different classes, with unsuppressed counts.
  const inWeek = "2026-11-04 12:00:00";
  insert.run(inWeek, 7, ...reportPoint(appProblem).blobs);
  insert.run(inWeek, 6, ...reportPoint(error).blobs);
  insert.run(inWeek, 9, ...reportPoint(count).blobs);
  insert.run("2026-11-09 00:00:00", 100, ...reportPoint(count).blobs);

  await runWeeklyJob(env, Date.UTC(2026, 10, 9, 3, 23));

  const { app_problems, installs } = kv.get("aggregates/2026-W45.json").tables;
  assert.deepEqual(app_problems.groups, { "org.frostyard.nsl": { total: 13, cells: { error: 6, panic: 7 } } });
  assert.deepEqual(installs.groups, { floe: { total: 9, cells: { "20261031093822": 9 } } });
});

test("health SQL weights forward failures by sample interval in each window", async (t) => {
  const { db, env, kv } = localAnalytics(t);
  const insert = db.prepare("INSERT INTO problem_intake_health VALUES (?, ?, ?, ?)");
  insert.run("2026-11-09 11:30:00", 10, ...healthPoint("5xx").blobs);
  insert.run("2026-11-09 09:00:00", 6, ...healthPoint("3xx").blobs);

  await runHealthJob(env, Date.UTC(2026, 10, 9, 12));

  assert.deepEqual(kv.get("health/latest.json").forward_failures, { last_hour: 10, last_day: 16 });
});
