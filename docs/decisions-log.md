# Decisions log

> **Last updated:** 2026-12-03 · **Coverage:** D001 to D003

Design decisions live in the "Polar H10 Build Plan" doc's Decisions table and are not repeated here. This log records build-time decisions and changes to that plan, each pointing at the doc section it amends.

Only decisions that are expensive to reverse get an ID. An ID is claimed by being written here, never by being drafted against. Amend with a back-annotation on the earlier entry: `> **Update (<date>): amended by DNNN.**`

## D001 · M4's RR maths is built before M2 and M3 · 3 Dec 2026 (UTC+8)
- **Amends:** plan doc, "Milestones and gates" (milestone order M0 to M9).
- **Decision:** while the H10 has not arrived, M4 is split. Its RR part (artifact correction, RMSSD, lnRMSSD, SDNN, mean HR, DFA alpha1, and the Python script that writes NeuroKit2 reference values) is built now, checked against NeuroKit2 on synthetic RR. The rest of M4 (ECG R-peaks, breathing, posture) waits for real recordings, after M2 and M3. The user chose this on a decision card in the M1 thread.
- **Why:** the RR maths needs no device, so it can move while the strap is in transit; the ECG and accelerometer maths can't be checked without recordings.
- **Gate:** the RR part closes on the plan's M4 tolerances (RMSSD within 1%, DFA alpha1 within 0.05) plus the shuffled-RR check built to fail. M4 as a whole closes only when its ECG gate (beats within 10 ms of the H10's RR for at least 99% of beats) also passes.

## D002 · M3's device-free part is built before M2 · 3 Dec 2026 (UTC+8)
- **Amends:** plan doc, "Milestones and gates" (milestone order M0 to M9); builds on D001.
- **Decision:** while the H10 has not arrived, M3 is split. Its device-free part (IndexedDB sessions and per-minute chunks per stream in `store/`, CSV export and import per stream per session in `io/`) is built now and checked on a synthetic 10-minute session, with IndexedDB replaced by an in-memory stand-in in Node tests. Polar Sensor Logger import waits for real files, and the page-reload-mid-session check waits for a live session after M2. The user asked for the next thread to start while the strap is in transit.
- **Why:** storage and CSV need no device; the logger import and the reload check can't be tested without real files and a live session.
- **Gate:** the device-free part closes on the plan's M3 round-trip ("export then import of a 10-minute session gives identical arrays, per stream") plus a dropped-row CSV built to fail. M3 as a whole closes only when the logger import and the reload check also pass.

## D003 · Claude commits, pushes and opens pull requests without asking · 3 Dec 2026 (UTC+8)
- **Amends:** plan doc, "Rules that apply to every milestone" ("Commits and pushes each get a gate"). The doc line itself still needs changing to match.
- **Decision:** Claude commits, pushes to its own working branch and opens pull requests without a go-ahead, once the tests pass with `fail 0` and `skipped 0`. Merging into `main` stays the user's step, as do steps on the user's PC, live-device checks and plan changes. Force-pushes are never made. The user chose this on a decision card in the "Build M3 storage and CSV" thread.
- **Why:** a prompt for every commit and push slowed the work without protecting anything; branch commits and pull requests are easy to undo, and the merge is the one step that reaches the live site.
