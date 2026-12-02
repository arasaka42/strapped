# Decisions log

> **Last updated:** 2026-12-03 · **Coverage:** D001

Design decisions live in the "Polar H10 Build Plan" doc's Decisions table and are not repeated here. This log records build-time decisions and changes to that plan, each pointing at the doc section it amends.

Only decisions that are expensive to reverse get an ID. An ID is claimed by being written here, never by being drafted against. Amend with a back-annotation on the earlier entry: `> **Update (<date>): amended by DNNN.**`

## D001 · M4's RR maths is built before M2 and M3 · 3 Dec 2026 (UTC+8)
- **Amends:** plan doc, "Milestones and gates" (milestone order M0 to M9).
- **Decision:** while the H10 has not arrived, M4 is split. Its RR part (artifact correction, RMSSD, lnRMSSD, SDNN, mean HR, DFA alpha1, and the Python script that writes NeuroKit2 reference values) is built now, checked against NeuroKit2 on synthetic RR. The rest of M4 (ECG R-peaks, breathing, posture) waits for real recordings, after M2 and M3. The user chose this on a decision card in the M1 thread.
- **Why:** the RR maths needs no device, so it can move while the strap is in transit; the ECG and accelerometer maths can't be checked without recordings.
- **Gate:** the RR part closes on the plan's M4 tolerances (RMSSD within 1%, DFA alpha1 within 0.05) plus the shuffled-RR check built to fail. M4 as a whole closes only when its ECG gate (beats within 10 ms of the H10's RR for at least 99% of beats) also passes.
