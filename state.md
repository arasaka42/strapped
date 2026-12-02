# state.md — last close handoff (repo-only, never mirrored)

**Verify first:** `git fetch origin` and confirm `origin/main` is the "M0 close" commit, whose parent is `52a9111` (the M0 code). If it differs, trust nothing below until reconciled.

## Latest close — Build M0 repo and tooling, 2 Dec 2026 (UTC+8)
- Done: M0 gates all passed. Repo public; `node --test` on Windows failed on a planted test (`fail 1`) and passed clean (`fail 0`, `skipped 0`) at `52a9111`; Pages live at https://arasaka42.github.io/strapped/ with secure context and Web Bluetooth both green.
- Owed (live): the H10 has not arrived; M1's live gate waits for it.
- Next step: M1 (connect, HR and RR). Build the Heart Rate parser and its flag-case tests first; they need no device.
