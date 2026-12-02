# Runbook

## Thread start
Gate 0: fetch, then status; "up to date" must hold after the fetch. Verify `state.md`. Once Gate 0 has been run in two threads, commit it as `tools/gate0.ps1` with its own tests and call that.

## Thread end
Open a pull request with the work (D003: no go-ahead needed); the user merges it. Then write `state.md` naming the merged hash, and open its own pull request. Then draft the next thread's starting prompt: the step, docs to read, files to paste as ground truth, decision IDs being built against, scope, gates.

## Symptoms

## Project patterns
General patterns live in the `dev-discipline` skill. Record here only lessons specific to this project's stack, each with its dated instance.
