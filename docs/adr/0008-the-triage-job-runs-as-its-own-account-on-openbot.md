# 0008 — The triage job runs as its own account on openbot

- **Status:** Superseded by [0009](0009-retire-automated-problem-triage.md)
- **Date:** 2026-12-02

## Context

[ADR-0006](0006-a-triage-job-files-verified-problems-as-public-issues.md)
runs the triage job as the `team` user, in systemd user units that the fleet
role `team_vm` of bketelsen/fleet installs on the team VM. Its consequences
record that the token file is readable by every process of `team`, and that
every agent runs as `team`.

bketelsen/fleet
[ADR-0011](https://github.com/bketelsen/fleet/blob/main/docs/adr/0011-openbot-replaces-the-team-vm.md)
replaces the team VM with the VM `openbot` (Ubuntu 26.04, Incus project
`team` on Minideb). The team VM was deleted on 2026-12-01; the fleet role
`team_vm`, its `team` user and its flag `problem_triage_enabled` no longer
exist. On openbot the OpenBot agents run as the account `openbot`. Before
the delete, the team VM was archived once to Minideb's backup share
(`team-final-20261201`), with the triage state; the state folder of `team`
was restored into the state folder of the new account on 2026-12-01, so the
history of `published.json` and `health.json` continues.

## Decision

- **Host and account.** The job runs on the VM `openbot` as the system
  account `problem-triage`, home `/var/lib/problem-triage`, not as `openbot`.
  The fleet role `openbot_problem_triage` installs it, applied by the fleet
  playbook `ansible/playbooks/minideb-openbot-vm.yml`.
- **System units.** `problem-triage.service` and
  `problem-triage-watchdog.service` are system units with
  `User=problem-triage`, `Group=problem-triage` and
  `Environment=HOME=/var/lib/problem-triage`, started by their timers at
  06:15 and 12:00 America/New_York, as before. The service keeps the 2 fetch
  steps, the 2 `ExecStart` lines and `TimeoutStartSec=35min`, and adds
  `UMask=0077`, `NoNewPrivileges=yes`, `PrivateTmp=yes`,
  `ProtectSystem=strict`, `ProtectHome=yes` and
  `ReadWritePaths=/var/lib/problem-triage`. The account owns its clone, and
  the service fetches `main` into it before each run, as under `team`.
- **Pinned tools by path.** The units call Node and `gh` by full path, from
  versions that the fleet role pins and unpacks under `/usr/local/lib/fleet/`:
  `/usr/local/lib/fleet/node-24.22.1/bin/node` and
  `/usr/local/lib/fleet/gh-2.103.3/bin/gh`. No mise is involved.
- **Token and sign-in.** The token file is
  `/var/lib/problem-triage/.config/problem-triage/glitchtip-read.token`,
  owner `problem-triage`, directory mode `0700`, file mode `0600`, with
  `glitchtip-read.created` beside it. The account has its own `gh` sign-in,
  as `frostyard-machines`. 2 root helpers, `problem-triage-set-token` and
  `problem-triage-gh-login`, write them as the account.
- **Enable gate.** The fleet play enables both timers only when the fleet
  variable `fleet_problem_triage_enabled` is true, the token file exists, and
  `gh auth status` of the account shows `frostyard-machines` as the active
  account on github.com. The play never starts a run.
- Every other part of ADR-0006 stands: the scripts, the token scopes, the
  verification rules, the key, the limits and the agent rules.

## Consequences

- Easier: the token file and the `gh` sign-in belong to `problem-triage`,
  not to `openbot`, the account that the agents run as. This removes the
  ADR-0006 consequence that the token file is readable by every agent
  process. Root on openbot can still read them.
- Easier: a `gh` sign-in of another account, or a logout that leaves
  `hosts.yml` behind, keeps the timers off, so the job does not publish as a
  person.
- Harder: an operator command in the clone runs as `problem-triage`, through
  `incus exec` and `sudo -u problem-triage`, not in the agents' own shell.
- Harder: the Node and `gh` paths carry their versions, so a fleet pin update
  changes the path that the docs name.
- New obligation: fleet's daily Minideb backup of openbot holds OpenBot's state
  under `/var/lib/openbot` only, not `/var/lib/problem-triage`. After a
  rebuild of openbot the operator writes the token file and the `gh` sign-in
  again, and the publisher rebuilds `published.json` as
  [specs/triage.md (historical)](https://github.com/frostyard/problem-intake/blob/62ce7bbde76e4dc93690668c1d13ae8790bf9a0a/docs/specs/triage.md#close-the-loop) states.

## Alternatives considered

- **Run the job as `openbot`, as it ran as `team`:** every agent process then
  reads the token file and the `gh` sign-in, the cost that ADR-0006 records.
- **Call the Node of openbot's mise:** the units would follow openbot's own
  tool versions; the pinned binaries leave openbot's tools untouched.

## References

- Shapes: [design/triage.md (historical)](https://github.com/frostyard/problem-intake/blob/62ce7bbde76e4dc93690668c1d13ae8790bf9a0a/docs/design/triage.md),
  [specs/triage.md (historical)](https://github.com/frostyard/problem-intake/blob/62ce7bbde76e4dc93690668c1d13ae8790bf9a0a/docs/specs/triage.md),
  [runbook/triage.md (historical)](https://github.com/frostyard/problem-intake/blob/62ce7bbde76e4dc93690668c1d13ae8790bf9a0a/docs/runbook/triage.md)
- Builds on: [ADR-0006](0006-a-triage-job-files-verified-problems-as-public-issues.md)
  (supersedes its host and account part)
- Cause: bketelsen/fleet
  [ADR-0011](https://github.com/bketelsen/fleet/blob/main/docs/adr/0011-openbot-replaces-the-team-vm.md)
