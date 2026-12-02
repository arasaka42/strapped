# state.md — last close handoff (repo-only, never mirrored)

**Verify first:** `git fetch origin` and confirm `origin/main` is the "M4 RR close" commit, whose parent is `aa7ceb2` (the M4 RR code, PR #2). If it differs, trust nothing below until reconciled; another thread's close landing first is the likely reason.

## Latest close — Build M4 HRV maths, 3 Dec 2026 (UTC+8)
- Done: M4's RR part, built early while the H10 is in transit (D001). `dsp/hrv.js` (RMSSD, lnRMSSD, SDNN, mean HR), `dsp/dfa.js` (alpha1, boxes 4 to 16), `dsp/artifacts.js` (Kubios-method correction, a beat-for-beat port of NeuroKit2 0.3.0). `tools/nk-reference.py` writes the committed `test/fixtures/nk-reference.json`. Agreement with NeuroKit2 is at floating-point level; the shuffled-RR check fails as built. At `aa7ceb2`, `node --test` gave 54 pass, `fail 0`, `skipped 0` on the user's Windows PC (Node 24.16.0). The close adds `test/backlog.test.js` (56 tests in the container).
- Owed (live): M1's live gate, still waiting for the H10 in the M1 thread. M4's ECG R-peaks, breathing and posture wait for recordings after M2 and M3.
- Next step: with the H10 still in transit, M3's device-free part (IndexedDB sessions and per-minute chunks in `store/`, CSV export and import in `io/`, round-trip tests on synthetic streams). Building it before M2 is another order change and needs its own decisions-log entry. Once the H10 arrives: the M1 live gate, then M2 (PMD start and stop, frame parser checked against captured real frames).
