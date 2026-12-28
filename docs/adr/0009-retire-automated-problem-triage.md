# 0009 — Retire automated problem triage

- **Status:** Accepted
- **Date:** 2026-12-28

## Context

[Fleet ADR-0015](https://github.com/bketelsen/fleet/blob/main/docs/adr/0015-retire-openbot-and-coder-from-minideb.md)
retired openbot, the host that ran the job that read GlitchTip and filed
verified problems as public GitHub issues. The Worker takes reports and
forwards problems to GlitchTip independently of that job.

## Decision

Remove the retired reader, publisher and watchdog, along with their
configuration, tests, documentation and GlitchTip CI steps. Do not move
issue filing to another host. Keep report intake, GlitchTip storage, report
deletion, health checks and weekly public aggregates unchanged.

## Consequences

Sending a report does not automatically open or update a public GitHub
issue. The GlitchTip CI workflow still checks event ingest, report deletion
and retention cleanup. The old job remains in Git history.

## Alternatives considered

- **Move the job to another host:** fleet's retirement decision requires a
  new decision before the job gets a new home.

## References

- Shapes: [Problem intake design](../design/intake.md)
- Supersedes: [ADR-0006](0006-a-triage-job-files-verified-problems-as-public-issues.md)
  and [ADR-0008](0008-the-triage-job-runs-as-its-own-account-on-openbot.md)
