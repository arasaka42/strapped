# Backlog

Every edge case and idea raised at a thread close is recorded here with its verdict, KEEP and CUT both. Default **CUT**: **KEEP** only if it was observed in a real run or blocks the next milestone. CUT items are recorded here and nowhere else. The plan doc's own backlog table (rows from planning) stays in the doc.

## Work queue
1. M1 connect, HR and RR: parser and its flag-case tests now; the live gate (Polar Beat match) when the H10 arrives.
2. M2 onward per the plan doc.

## Closes (one table per thread close, newest on top; rows are never edited after their close)

### Build M0 repo and tooling, 2 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | `node --test` runs every `.js` file under `test/`, so a helper module there is counted as a passing test | Probe of Node 22's runner, 1 Dec 2026 | The first shared helper is added under `test/` and inflates the count | CUT: AGENTS.md's naming rule covers it |
| 2 | No `.nojekyll`: Pages builds a branch with Jekyll, which drops files and folders whose names start with `_` | M0 Pages setup, 2 Dec 2026 | A file or folder named with a leading underscore goes missing on the site | CUT: not observed |
| 3 | Every PowerShell block copies its result to the clipboard and prints the line count | User correction after the M0 test-gate block, 2 Dec 2026 | Results have to be selected by hand from the console | KEEP: observed; lands in claude-kit as a rule plus a checker refusal |
