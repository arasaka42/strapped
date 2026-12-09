# AGENTS.md — strapped

Canonical docs (the "Polar H10 Build Plan" doc, `README.md`, `docs/`) win over this file; flag any conflict.

Each rule ends with what enforces it: `[enforced: <file>]` names the check, `[judgment]` means nothing does. Before adding a rule here, try to make it a check (the `correct` skill); `test/rules-ledger.test.js` fails on a rule with no tag. Claude-kit's `guard.py` hook does not run in cloud project threads, so no rule here leans on it.

## Read first, every session
1. `README.md`. 2. `state.md`: run its verify-first check before trusting it. 3. This file.
4. On demand, by ID, never read whole: `docs/decisions-log.md`, `docs/open-questions.md`, `docs/runbook.md` (grep here first when something breaks oddly).

Never state the current step, an ID range or a test count from memory. Read it.

## Operating mode
- Auto up to pull requests (D003). Commit, push to your own working branch and open a pull request without asking, once `node --test` shows `fail 0` and `skipped 0`. Merging into `main` is the user's step: it deploys to GitHub Pages. Never force-push. Deploys, repository settings, the plan doc and anything on the user's PC are never touched unprompted. [judgment]
- Every pull request and every push to `main` runs the tests on Node 22 and 24, and fails unless they show `fail 0` and `skipped 0`. [enforced: test.yml, check.js]
- One logical step at a time; the gates that wait for the user are merges, steps on the user's PC, live-device checks and plan changes. [judgment]
- Stop and report when an instruction contradicts a file you can read. [judgment]
- Edge case not in the spec: plain version plus one line in your report. Don't handle it. [judgment]
- Report only what you did. No self-audit sections. [judgment]

## Commands
- Tests: `node --test` from the repo root, Node 22 or later. A run is accepted only when it exits 0 and its summary shows `fail 0` and `skipped 0`; `node tools/check.js` applies that verdict, and with `--branch`, `--pin` and `--tests` it is the gate block run on the user's PC. [enforced: check.js, check.test.js]
- Baselines are read from a run at a named commit, never recalled; `state.md` names the latest. [judgment]

## Tests
- Node's built-in runner only; no test packages. [enforced: contracts.test.js]
- `node --test` runs every `.js` file under `test/`, so test files are named `*.test.js` and helpers are kept out of `test/` until one is needed (see backlog). [enforced: contracts.test.js]
- External APIs and Bluetooth are mocked. Dates are computed at run time. [judgment]
- Real recordings live in `test/fixtures/private/` (git-ignored). A test that needs one lists it by name and skips when it is missing, so a missing fixture shows as skipped, never as a pass. [judgment]

## Editing
- Never write files through the shell. Edit/Write tools only. [judgment]
- Docstrings carry contract, never status. [judgment]

## Git
- Fetch, then status. Stage by explicit path. The staged set equals the reviewed set, by filename. [judgment]
- Diffs are written by git into `scratch/` (git-ignored), named by purpose or date. [judgment]

## Docs governance
- Design decisions live in the plan doc's Decisions table. `docs/decisions-log.md` records build-time decisions and changes to the plan, each with a pointer to the doc section it amends. [judgment]
- Every decision made in chat reaches a doc before the thread closes. [judgment]
- Every backlog close-table row fills all five cells, and its verdict starts with KEEP, CUT or Resolved. [enforced: backlog.test.js]

## Working style
- A correction becomes a check: a test, lint rule, hook or script refusal wherever one can catch it, with a failure message that names the fix. [judgment]
- Recurring gates are committed, tested scripts under `tools/`, called by blocks rather than rewritten. [judgment]

## Secrets and personal data
- No credentials exist in this project. If one ever appears, it never enters the repo. [judgment]
- Personal recordings and health data never enter the repo. [judgment]
- Anything under a `private/` folder is git-ignored. [enforced: contracts.test.js]
- The repo is public, so no file, commit message or commit identity holds the user's email, a home-folder path or a named time zone. Commits use the GitHub noreply address; paths are written from `~` or `$HOME`; times are UTC or an offset such as UTC+8. [enforced: privacy.test.js]
- Other personal details (the user's name, where they live, their health data) stay out of the repo, and the privacy test's patterns stay generic so that the test names none of them. [judgment]

## Project-specific contracts
- Plain HTML and JavaScript ES modules. No framework, no build step; every file runs as written. [judgment]
- No runtime dependencies: `package.json` lists none. [enforced: contracts.test.js]
- `ble/`: connect, reconnect, parsers. Parsers (`heart-rate.js`, `pmd.js`) are pure functions over bytes: no imports, no browser calls. [enforced: contracts.test.js]
- `dsp/`: pure functions only, arrays in, numbers out; it imports only its own files and touches no browser global. [enforced: contracts.test.js]
- All maths lives in `dsp/`; `ui/` does none. [judgment]
- `store/`: the only code that touches IndexedDB. [enforced: contracts.test.js]
- `io/`: CSV export and Polar Sensor Logger import. Round-trips give identical arrays. [enforced: csv.test.js, store.test.js]
- `ui/`: one page per feature and the shared live chart. [judgment]
- `test/`: Node tests and fixtures. [judgment]
- The page runs top-level (never framed), over HTTPS or localhost, and Bluetooth starts only from a click. [judgment]
