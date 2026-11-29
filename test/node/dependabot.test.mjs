// Guards the Dependabot config (core ADR-0089, ADR-0075 and baseline row B13).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";
import { parse } from "yaml";

function dependabotGaps(config) {
  const gaps = [];
  if (config?.version !== 2) gaps.push("version must be 2");
  if (!Array.isArray(config?.updates) || config.updates.length === 0) {
    gaps.push("updates must be a non-empty array");
    return gaps;
  }

  const ecosystems = new Map();
  for (const [index, entry] of config.updates.entries()) {
    const ecosystem = entry?.["package-ecosystem"];
    const label = ecosystem ?? `updates[${index}]`;
    if (typeof ecosystem !== "string" || ecosystem.length === 0) {
      gaps.push(`${label}: package-ecosystem must be a non-empty string`);
    } else {
      ecosystems.set(ecosystem, (ecosystems.get(ecosystem) ?? 0) + 1);
    }
    if (!isDeepStrictEqual(entry?.schedule, { interval: "monthly" })) {
      gaps.push(`${label}: schedule must contain only interval: monthly`);
    }
    const groups = entry?.groups;
    const definitions = groups && typeof groups === "object" && !Array.isArray(groups)
      ? Object.values(groups)
      : [];
    if (definitions.length !== 1 || !isDeepStrictEqual(definitions[0], { patterns: ["*"] })) {
      gaps.push(`${label}: groups must contain exactly one group with only patterns: ["*"]`);
    }
  }
  for (const [ecosystem, count] of ecosystems) {
    if (count !== 1) gaps.push(`${ecosystem}: expected one entry, found ${count}`);
  }
  return gaps;
}

const valid = {
  version: 2,
  updates: ["github-actions", "npm"].map((ecosystem) => ({
    "package-ecosystem": ecosystem,
    directory: "/",
    schedule: { interval: "monthly" },
    groups: { all: { patterns: ["*"] } },
  })),
};

test(".github/dependabot.yml follows the Dependabot rules", () => {
  const text = readFileSync(new URL("../../.github/dependabot.yml", import.meta.url), "utf8");
  assert.deepStrictEqual(dependabotGaps(parse(text)), []);
});

test("the guard accepts a valid two-ecosystem config", () => {
  assert.deepStrictEqual(dependabotGaps(valid), []);
});

const invalidCases = {
  "version other than 2": (config) => { config.version = 1; },
  "weekly interval": (_, npm) => { npm.schedule.interval = "weekly"; },
  "extra schedule day": (_, npm) => { npm.schedule.day = "monday"; },
  "duplicate npm entry in a different directory": (config, npm) => {
    config.updates.push({ ...npm, directory: "/worker" });
  },
  "empty updates": (config) => { config.updates = []; },
  "group-by dependency-name": (_, npm) => { npm.groups.all["group-by"] = "dependency-name"; },
  "applies-to security-updates": (_, npm) => { npm.groups.all["applies-to"] = "security-updates"; },
  "two groups": (_, npm) => { npm.groups.other = { patterns: ["*"] }; },
  "missing schedule": (_, npm) => { delete npm.schedule; },
};

for (const [name, mutate] of Object.entries(invalidCases)) {
  test(`the guard rejects ${name}`, () => {
    const config = structuredClone(valid);
    mutate(config, config.updates[1]);
    assert.ok(dependabotGaps(config).length > 0);
  });
}
