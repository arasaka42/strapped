# Runbook

## Thread start
Gate 0: fetch, then status; "up to date" must hold after the fetch. Verify `state.md`.

## Test gate on the user's PC
Send `tools/check-block.ps1` with its SLOTS filled (branch, pinned commit, expected test count), never a hand-written block. It runs main's `tools/check.js`, which fetches, refuses a moved branch or a dirty tree, switches, and accepts the run only on `fail 0` and `skipped 0`; the output goes to the clipboard on every path. It replaced the copied `m1-check`, `m3-check` and `m4-check` blocks on 6 Dec 2026 (UTC+8). Run it through the kit's `check_block.ps1` and a paste-mode stub before sending it if the template changed. A step after the tests (such as starting `tools/serve.js` for a live gate) is added after the block's `try`, inside the same `& { }`.

## CI
`.github/workflows/test.yml` runs `node tools/check.js` on Node 22 and 24 for every pull request and every push to `main`. A red check on a PR means the same as a `check: FAIL` line locally.

## Thread end
Open a pull request with the work (D003: no go-ahead needed); the user merges it. Then write `state.md` naming the merged hash, and open its own pull request. Then draft the next thread's starting prompt: the step, docs to read, files to paste as ground truth, decision IDs being built against, scope, gates.

## Symptoms

## Project patterns
General patterns live in the `dev-discipline` skill. Record here only lessons specific to this project's stack, each with its dated instance.
