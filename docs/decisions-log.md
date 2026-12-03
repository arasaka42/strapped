# Decisions log

> **Last updated:** 2026-12-04 · **Coverage:** D001 to D005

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
- **Amends:** plan doc, "Rules that apply to every milestone" ("Commits and pushes each get a gate"). The doc line was changed to match on 4 Dec 2026 (UTC+8), with the user's OK.
- **Decision:** Claude commits, pushes to its own working branch and opens pull requests without a go-ahead, once the tests pass with `fail 0` and `skipped 0`. Merging into `main` stays the user's step, as do steps on the user's PC, live-device checks and plan changes. Force-pushes are never made. The user chose this on a decision card in the "Build M3 storage and CSV" thread.
- **Why:** a prompt for every commit and push slowed the work without protecting anything; branch commits and pull requests are easy to undo, and the merge is the one step that reaches the live site.

## D004 · One app shell with a view per page, and the Sessions page before M2 · 3 Dec 2026 (UTC+8)
- **Amends:** plan doc, "Code layout" (`ui/`: "One page per feature") and "Milestones and gates" (milestone order); builds on D002.
- **Decision:** the app is one top-level HTML page (`index.html`) with one view per page, switched by the URL hash (`#/live`, `#/sessions`; `ui/routes.js` lists them). Views are hidden, never torn down, so a Bluetooth link survives moving between pages. "One page per feature" now means one view and one `ui/` module per feature. The M1 live page became the Live view, and a Sessions view (list, CSV export per stream, CSV import as a new session, delete) is built now on M3's merged `store/` and `io/`, while the H10 is in transit. The user asked for a UI pass while the strap is in transit (3 Dec 2026, UTC+8).
- **Why:** separate HTML pages would drop the Bluetooth link on every navigation, and later features (F1 live, F2 overnight) need the link to outlive a page change. Hash routing needs no server rules, so it works on GitHub Pages as written.
- **Gate:** `node --test` with `fail 0`, `skipped 0`, including `test/routes.test.js` (one view per route in `index.html`, unique ids) and `test/session-import.test.js` (two-stream import round-trip, bad files named); plus a Chromium run with a fake strap: connect, move to Sessions and back with the link still streaming, import three CSVs, export each byte-identical, delete in two taps.

## D005 · M2's device-free part is built before the strap arrives · 4 Dec 2026 (UTC+8)
- **Amends:** plan doc, "Milestones and gates" (M2 row) and "The H10 data feed" (Data frames, Connection sequence); builds on D002 and D004.
- **Decision:** while the H10 is in transit, M2 is split. Its device-free part is built now: PMD commands and control-point responses, a pure frame parser (`ble/pmd.js`; ECG raw type 0, accelerometer raw types 0 to 2, delta-compressed accelerometer type 1), PMD wiring in `ble/connect.js` (control indications, then data, after Heart Rate; one command at a time), the gate numbers in `dsp/stream.js`, and the Live view's ECG trace, per-stream table, contact log and raw-frame download (`ui/streams.js`, `ui/chart.js`). Frame layouts and the control-point response format follow Polar's SDK (polar-ble-sdk: `PmdDataFrame.kt`, `EcgData.kt`, `AccData.kt`, `BlePMDClient.kt`, `PmdControlPointResponse.kt`), since the plan gives only the outline. Streams start once per connection, at the first heart-rate notification whose skin contact is true or not reported. The user said on 4 Dec 2026 (UTC+8) that the strap had not arrived, and the coordinator's brief asked for the device-free work in that case.
- **Why:** commands, parsing and the view need no device; the plan's "to confirm" items (ECG signedness, timestamp unit and epoch, accelerometer frame type) and the gate itself need real frames.
- **Gate:** the device-free part closed on `node --test` with `fail 0`, `skipped 0` at `e301a8f` (95 tests, container, Node 22), including start commands byte-equal to the plan's and a hand-worked delta frame, plus a Chromium run with a fake strap (ECG 130.1 Hz, accelerometer 200.0 Hz, timestamps rising, 998 mG, "contact lost" logged). M2 as a whole closes only on the plan's M2 gate with the real strap and a parser test against captured frames in `test/fixtures/private/`.
