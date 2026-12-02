// Guards the rule of docs/runbook/triage.md, "Node in the triage clone": the
// triage clone on openbot runs the job scripts with the fleet's pinned Node,
// /usr/local/lib/fleet/node-<version>/bin/node, as the fleet units do (ADR-0008).
// A bare `node` is not that Node, and in a checkout with mise it is the mise
// shim, which stops on the untrusted mise.toml. A cross-review of
// frostyard/problem-intake#15 found a bare `node scripts/triage/read.mjs
// --summary` left in docs/specs/triage.md. Every doc names the same version, so
// a pin bump in the fleet updates all of them.
// ADRs are records of a decision and keep their text, so they are not scanned.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

// The docs that give commands for the clone: AGENTS.md and every Markdown file
// of the design, runbook and specs folders, except the templates.
function scannedDocs(base = root) {
  const files = ["AGENTS.md"];
  for (const dir of ["docs/design", "docs/runbook", "docs/specs"]) {
    for (const name of readdirSync(join(base, dir)).sort()) {
      if (name.endsWith(".md") && name !== "TEMPLATE.md") files.push(`${dir}/${name}`);
    }
  }
  return files;
}

// The job scripts that run in the clone. seed-allow.mjs runs in a working
// checkout with a snosi checkout beside it, not in the clone.
const jobScript = /(\S*)node\s+scripts\/triage\/(read|publish|watchdog)\.mjs/g;

// The fleet's Node, by its full path, ends the text before `node`.
const fleetNode = /\/usr\/local\/lib\/fleet\/node-(\d+\.\d+\.\d+)\/bin\/$/;

// Each call of a job script whose Node is not the fleet's Node.
function bareCalls(text) {
  return [...text.matchAll(jobScript)]
    .filter((m) => !fleetNode.test(m[1]))
    .map((m) => m[0]);
}

// The Node versions that the calls of a job script name.
function nodeVersions(text) {
  return [...text.matchAll(jobScript)]
    .map((m) => fleetNode.exec(m[1]))
    .filter((v) => v !== null)
    .map((v) => v[1]);
}

test("bareCalls finds a bare node and accepts the fleet's Node", () => {
  assert.deepEqual(bareCalls("run `node scripts/triage/read.mjs --summary`"), ["`node scripts/triage/read.mjs"]);
  assert.deepEqual(bareCalls("node\n  scripts/triage/watchdog.mjs"), ["node\n  scripts/triage/watchdog.mjs"]);
  assert.deepEqual(bareCalls("ExecStart=-/usr/local/lib/fleet/node-24.22.1/bin/node scripts/triage/read.mjs"), []);
  assert.deepEqual(bareCalls("node scripts/triage/seed-allow.mjs --snosi x"), []);
  // Another Node by its full path is not the fleet's.
  assert.deepEqual(bareCalls("/usr/local/bin/node scripts/triage/read.mjs"), ["/usr/local/bin/node scripts/triage/read.mjs"]);
  assert.deepEqual(bareCalls("/usr/local/lib/fleet/node-24/bin/node scripts/triage/read.mjs"), ["/usr/local/lib/fleet/node-24/bin/node scripts/triage/read.mjs"]);
  assert.deepEqual(nodeVersions("`/usr/local/lib/fleet/node-24.22.1/bin/node scripts/triage/publish.mjs`"), ["24.22.1"]);
});

test("every job script command in the docs calls the fleet's Node, at 1 version", () => {
  const files = scannedDocs();
  assert.ok(files.length >= 6, `expected AGENTS.md and the docs, found ${files.length} files`);
  let calls = 0;
  const versions = new Set();
  for (const file of files) {
    const text = readFileSync(join(root, file), "utf8");
    calls += [...text.matchAll(jobScript)].length;
    assert.deepEqual(bareCalls(text), [], `${file} calls a job script with another node`);
    for (const version of nodeVersions(text)) versions.add(version);
  }
  // The runbook, the design doc, the spec and AGENTS.md name the full path.
  assert.ok(calls >= 6, `expected at least 6 job script commands, found ${calls}`);
  assert.equal(versions.size, 1, `the docs name ${versions.size} Node versions: ${[...versions].join(", ")}`);
});
