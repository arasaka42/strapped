# strapped

> **Last updated:** 2026-12-06 · M1 code, M4's maths (RR, and on synthetic signals ECG R-peaks, breathing and posture), M3's storage, CSV and Polar Sensor Logger import, M2's device-free part, and the app shell with a Sessions page built; M1 live gate waits for the H10
> **Status:** current

A personal web app that connects straight to a Polar H10 chest strap over Web Bluetooth, records its raw streams (HR and RR, ECG, accelerometer), and turns them into six tools: live biofeedback, overnight reference and device comparison, an ectopic-beat counter, morning and orthostatic checks, training tools, and personal experiments. One user, Chrome on Android and Windows, no server, no build step. It is not a medical device and never gives a diagnosis.

## Docs
- **Design source of truth:** the Claude Doc "Polar H10 Build Plan" (https://claude.ai/artifact/Ez2BYdDHnW1eFW1uNEaxmG). Scope, protocol, architecture, metrics, features and milestone gates live there. A change to any of those is a change to that doc first.
- `AGENTS.md` (repo root): operating rules and mechanics every agent session reads first.
- `docs/decisions-log.md`: decisions made during the build that are expensive to reverse, one ID each, never renumbered.
- `docs/open-questions.md`: deferred questions, each with a resolution trigger.
- `docs/backlog.md`: edge cases and ideas with a KEEP/CUT verdict.
- `docs/runbook.md`: symptoms and fixes, plus project-specific patterns.
- `state.md` (repo root, not mirrored): the last close's handoff.

## Run
- Tests: `node --test` from the repo root (Node 22 or later). The last lines must show `fail 0` and `skipped 0`; `node tools/check.js` runs them and gives that verdict, and GitHub Actions runs it on every pull request.
- Local page: `node tools/serve.js`, then open http://localhost:8080/ in Chrome (Web Bluetooth needs HTTPS or localhost). Pages are views of `index.html` addressed by hash: `#/live` (default) and `#/sessions` (D004).
- NeuroKit2 reference values (dev only, not needed to run tests): `python tools/nk-reference.py` with numpy, pandas and neurokit2 installed rewrites `test/fixtures/nk-reference.json`, which is committed and records the NeuroKit2 version that made it.

## Live environment
- Dev machine: Windows, PowerShell 7.7.0, Node v24.16.0, git 2.52.0, Chrome. Repo path: `~\Desktop\Projects\strapped`.
- Use: Chrome on Android.
- Hosting: GitHub Pages from `main`, `/(root)`, at https://arasaka42.github.io/strapped/. The repo is public because GitHub's free plan serves Pages only from public repos; no personal data ever enters it.
