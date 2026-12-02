# state.md — last close handoff (repo-only, never mirrored)

**Verify first:** `git fetch origin` and confirm `origin/main` is the "M3 storage close" commit, whose parent is `cdc8e0f` (the merge of the M3 code, PR #4). If it differs, trust nothing below until reconciled; another thread's close landing first is the likely reason.

## Latest close — Build M3 storage and CSV, 3 Dec 2026 (UTC+8)
- Done: M3's device-free part, built before M2 while the H10 is in transit (D002). `store/chunks.js` (stream definitions, per-wall-clock-minute chunks, a gap starts a new chunk), `store/db.js` (IndexedDB sessions and chunks), `io/csv.js` (CSV export and import per stream). Tests use an in-memory IndexedDB kept inside `test/store.test.js`. The M3 round-trip on a synthetic 10-minute session gives identical arrays per stream; a dropped-row CSV fails as built, and so does a mutation that writes times to 3 decimals. At `2095266`, `node --test` gave 68 pass, `fail 0`, `skipped 0` on the user's Windows PC (Node 24.16.0).
- Owed (live): M1's live gate (in the M1 thread). M3's Polar Sensor Logger import and page-reload-mid-session check. M4's ECG R-peaks, breathing and posture.
- Next step: when the H10 arrives, the M1 live gate, then M2 (PMD start and stop, frame parser checked against captured real frames), which also settles backlog rows 3 and 4 of this close (ECG and accelerometer timing). Until then no device-free milestone work is left; F-page UI that needs no device could start only after a plan change.
