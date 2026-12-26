import { expect, it } from "vitest";
import { call, example, makeEnv, reportRequest } from "./helpers.ts";

// The intake API promises 502 for a redirect, even if its destination answers 200.
it("rejects a store redirect to a successful login page", async () => {
  const env = makeEnv();
  const response = await call(reportRequest(JSON.stringify(example("crash"))), env);

  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: "upstream" });
  expect(env.HEALTH.points.map((point) => point.blobs)).toEqual([["forward_failed", "3xx"]]);
  expect(env.REPORTS.points).toEqual([]);
});
