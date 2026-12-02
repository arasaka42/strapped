# AGENTS.md — strapped

Canonical docs (the "Polar H10 Build Plan" doc, `README.md`, `docs/`) win over this file; flag any conflict.

## Read first, every session
1. `README.md`. 2. `state.md`: run its verify-first check before trusting it. 3. This file.
4. On demand, by ID, never read whole: `docs/decisions-log.md`, `docs/open-questions.md`, `docs/runbook.md` (grep here first when something breaks oddly).

Never state the current step, an ID range or a test count from memory. Read it.

## Operating mode
- Auto up to pull requests (D003). Commit, push to your own working branch and open a pull request without asking, once `node --test` shows `fail 0` and `skipped 0`. Merging into `main` is the user's step: it deploys to GitHub Pages. Never force-push. Deploys, repository settings, the plan doc and anything on the user's PC are never touched unprompted.
- One logical step at a time; the gates that wait for the user are merges, steps on the user's PC, live-device checks and plan changes.
- Stop and report when an instruction contradicts a file you can read.
- Edge case not in the spec: plain version plus one line in your report. Don't handle it.
- Report only what you did. No self-audit sections.

## Commands
- Tests: `node --test` from the repo root. Node 22 or later. A run is accepted only when its last lines show `fail 0` and `skipped 0`.
- Baseline: none yet (read it from a run at a named commit; never recall it).

## Tests
- Node's built-in runner only; no test packages.
- `node --test` runs every `.js` file under `test/`, so test files are named `*.test.js` and helpers are kept out of `test/` until one is needed (see backlog).
- External APIs and Bluetooth are mocked. Dates are computed at run time.
- Real recordings live in `test/fixtures/private/` (git-ignored). A test that needs one lists it by name and skips when it is missing, so a missing fixture shows as skipped, never as a pass.

## Editing
- Never write files through the shell. Edit/Write tools only.
- Docstrings carry contract, never status.

## Git
- Fetch, then status. Stage by explicit path. The staged set equals the reviewed set, by filename.
- Diffs are written by git into `scratch/` (git-ignored), named by purpose or date.

## Docs governance
- Design decisions live in the plan doc's Decisions table. `docs/decisions-log.md` records build-time decisions and changes to the plan, each with a pointer to the doc section it amends.
- Every decision made in chat reaches a doc before the thread closes.

## Working style
- A correction becomes a check: a test, lint rule, hook or script refusal wherever one can catch it, with a failure message that names the fix.
- Recurring gates are committed, tested scripts under `tools/`, called by blocks rather than rewritten.

## Secrets and personal data
- No credentials exist in this project. If one ever appears, it never enters the repo.
- Personal recordings and health data never enter the repo. Anything under a `private/` folder is git-ignored.

## Project-specific contracts
- Plain HTML and JavaScript ES modules. No framework, no build step, no runtime dependencies; every file runs as written.
- `ble/`: connect, reconnect, parsers. Parsers are pure functions over bytes.
- `dsp/`: pure functions only, arrays in, numbers out. All maths lives here.
- `store/`: the only code that touches IndexedDB.
- `io/`: CSV export and Polar Sensor Logger import. Round-trips give identical arrays.
- `ui/`: one page per feature and the shared live chart. No maths.
- `test/`: Node tests and fixtures.
- The page runs top-level (never framed), over HTTPS or localhost, and Bluetooth starts only from a click.
