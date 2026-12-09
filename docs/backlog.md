# Backlog

Every edge case and idea raised at a thread close is recorded here with its verdict, KEEP and CUT both. Default **CUT**: **KEEP** only if it was observed in a real run or blocks the next milestone. CUT items are recorded here and nowhere else. The plan doc's own backlog table (rows from planning) stays in the doc.

## Work queue
1. M1 live gate (HR within 1 bpm of Polar Beat) when the H10 arrives; M1's code is merged.
2. M2's remaining part with the strap (D005): the M2 gate, the plan's "to confirm" items from real frames, a parser test against frames saved with the Live view's "Save raw frames" into `test/fixtures/private/`, and whether `store/chunks.js` takes device times (rows 3 and 4 of the M3 storage close). M2's device-free part is merged.
3. M3's remaining part once the strap gives real files and live sessions (D002, D006): export HR, RR, ECG and ACC from Polar Sensor Logger on the user's phone into `test/fixtures/private/` and add a test that imports them, and the page-reload-mid-session check. M3's storage and CSV are merged, and so is the Sessions page that imports, exports and deletes them (D004); the logger import itself is built from public files (D006). Recording a live session from the Live view into the store belongs to this step.
4. M4's real-signal checks once M2 and M3 give real recordings (D001, D007): the ECG gate (R-peaks within 10 ms of the H10's RR for at least 99% of beats) on a captured ECG, breathing rate against a paced timer, and a scripted sit, lie and stand session that confirms `H10_AXES`. M4's RR part, and its R-peak, breathing and posture maths on synthetic signals, are built.

## Closes (one table per thread close, newest on top; rows are never edited after their close)

### Check whether exposed email was archived, 10 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | The private claude-kit repo still has the user's private email on 17 merge commits | claude-kit's commit history, this thread | The kit is made public or shared | KEEP: rewrite it the same way (D008) before it goes public |
| 2 | The Wayback Machine was not checked | The browser needed the user's OK for archive.org | A snapshot caught a commit's raw patch page while the repo was public | CUT |
| 3 | `test/privacy.test.js` cannot catch a city, country or name written in plain words | The manual scan in this thread found a country and a username | A doc names where the user lives | CUT: the AGENTS.md judgment rule and the project instructions cover it |
| 4 | Docs cite commit IDs from the deleted repo, which now lead nowhere | `state.md` and `docs/decisions-log.md` after the rewrite | A thread tries to look up an old commit ID | Resolved: D008 says IDs cited before it are from the deleted repo |

### Check the code against the new skills, 6 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | The kit's `check_block.ps1` passed `m4-check` although its `Set-Clipboard` was not in a `finally`, so a failed fetch copied nothing | This thread, checking `m4/m4-check.ps1.txt` against the powershell-blocks skill | A failed gate prints an error and leaves the clipboard empty or stale, and a stale paste reads as the result | KEEP: observed; `tools/check-block.ps1` copies in a `finally`; the checker gap goes to claude-kit's backlog |
| 2 | UI screens are checked by hand-made screenshots; no committed script drives the app | M1, app shell and M2 screenshots in the project files | A UI change breaks a page and no test opens it | CUT |
| 3 | The boundary checks read imports and globals with regular expressions, not a parser | `test/contracts.test.js` | A `require`, an `eval` or a global reached through `globalThis[name]` slips past | CUT |
| 4 | `tools/check-block.ps1` is checked by the kit's checker and a paste-mode stub run, not by a committed test | This thread | The template is edited and breaks only on the user's PC | CUT: the runbook says to re-check it whenever it changes |

### Build M4 ECG, breathing and posture (synthetic signals), 6 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | The beat check needs the H10's RR placed on the ECG's clock, and nothing does that yet | `dsp/rpeaks.js` beatAgreement contract | The real ECG gate runs and every interval mismatches | KEEP: the M4 ECG gate on a real recording needs it; build it in that step |
| 2 | R waves are assumed to point up | `dsp/rpeaks.js` rPeaks locate step | The H10's lead shows R pointing down, so beats land on the wrong wave | CUT: a captured ECG shows the polarity |
| 3 | The accelerometer axes are assumed (`H10_AXES`: up = -X, forward = +Z, left = +Y) | `dsp/posture.js`, D007 | Postures come out wrong | CUT: the scripted posture session is in the work queue |
| 4 | An upside-down reading is classed as lying | `dsp/posture.js` | The strap is worn upside down, so standing reads as lying | CUT |
| 5 | The 250 ms refractory period caps detection at 240 bpm | `dsp/rpeaks.js` REFRACTORY_S | Heart rate goes above 240 | CUT |
| 6 | Removing detrending or the Hann window broke no test | Scratch planted-bug run on `dsp/breathing.js`, this thread | A refactor drops them, and a minute with posture drift reads the wrong rate | CUT |
| 7 | A breathing rate is reported even for noise; peakShare is not thresholded | `dsp/breathing.js` | The Live view shows a made-up rate during movement | CUT: until the Live view shows breathing |
| 8 | A test file was edited through the shell (a Python one-liner) despite AGENTS.md; the kit's guard hook does not run in cloud project threads | This thread, `test/rpeaks.test.js`; caught by the agent, not a check | A shell-routed edit truncates a file silently and the diff reads as a deliberate cut | KEEP: observed a second time; recurrence goes to claude-kit's backlog |

### Build Polar Sensor Logger import, 5 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | Phone times are read in the browser's time zone; the logger's files carry no zone | `io/polar-logger.js` phoneTime | A file recorded in another zone, or across a daylight-saving change, imports shifted by hours | CUT: the user's time zone has no DST; a UTC offset picker on the import form is the fix if travel files appear |
| 2 | Each ECG or ACC file is anchored at its own first phone time, so separate files can be offset by Bluetooth delay | `io/polar-logger.js` | M4's 10 ms beat match is run on logger files instead of live data | CUT |
| 3 | ACC is assumed to be 200 Hz | `store/chunks.js` STREAMS, used by the import | The logger's ACC is set to 25, 50 or 100 Hz, so every frame starts a new chunk with wrong times | CUT: same as row 4 of the M3 storage close |
| 4 | Only header strings seen in public files are accepted; no real ACC export was found | D006 sources | The user's app version writes different column names | CUT: the private-fixture test with the user's own files settles it |
| 5 | Nothing checks that files imported together come from one recording | Sessions import | Files from two recordings merge into one long session | CUT |
| 6 | A planted-bug run ran out of memory in a `deepEqual` diff over thousands of chunks instead of failing cleanly | This thread, the scratch mutation run | A real regression crashes the test runner instead of naming the failure | KEEP: observed; `test/polar-logger.test.js` compares chunk counts before `deepEqual`; the lesson goes to claude-kit's backlog |

### Build M2 ECG and accelerometer (device-free part), 4 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | A zero-width delta block decodes to repeated samples, while Polar's SDK decodes it to none | `ble/pmd.js` decodeDeltaFrames, compared with the SDK's `parseDeltaFramesAll` | The H10 sends compressed accelerometer frames containing such a block, so sample counts drift from the SDK's | CUT: captured frames show which frame type the H10 sends |
| 2 | Status 6 ("already in that state") rejects a start as an error | `ble/connect.js` | A reconnect without a stop logs "did not start" while the stream is actually running | CUT: there is no reconnect yet |
| 3 | A stream start that fails is not retried | `ui/streams.js` | The strap refuses the first start, and the user has to reconnect | CUT |
| 4 | Streams start when skin contact is not reported | `ui/streams.js` | A strap without contact detection streams noise | CUT: the H10 reports contact |
| 5 | Raw-frame capture stops at 5,000 frames | `ui/streams.js` CAPTURE_LIMIT | A fixture longer than about 10 minutes is needed | CUT |
| 6 | The session's safety check refused `git commit` although D003 allows it | This thread, 4 Dec 2026; one decision card cleared it | Each thread stalls at the commit until the user taps | CUT: project memory records it |

### Build app shell and Sessions page, 3 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | CSV import writes the chunks and the session record in two separate transactions | `ui/sessions.js` import handler | Storage fills mid-import and leaves orphan chunks no session points to | CUT |
| 2 | Export builds a whole stream's CSV as one string in memory | `ui/sessions.js` exportStream | Exporting a full night of ECG (about 3.7 million rows) crashes the Android tab | CUT |
| 3 | Every session shows all four export buttons, even for streams it has no data for | Sessions list, Chromium check with a fake strap | Tapping one only says "no data"; mild confusion | CUT |

### Build M3 storage and CSV, 3 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | The round-trip gate's first version missed a lossy time format because the synthetic session started exactly on a minute | This thread: a scratch mutation writing times to 3 decimals still passed | A round-trip test built on round-number inputs passes a precision bug | KEEP: observed; `test/store.test.js` now starts on a fractional time and fails that mutation; the general lesson goes to claude-kit's backlog for the next skill batch |
| 2 | The in-memory IndexedDB in tests never auto-commits a transaction the way the browser does when code awaits something outside it | `test/store.test.js` | A store method awaits non-database work mid-transaction and Chrome fails it while Node passes | CUT: M3's reload check runs on the real database |
| 3 | ECG and accelerometer sample times come from the nominal rate and the wall clock, not the H10's own timestamps | `store/chunks.js` | M2 shows the real rate drifts from 130 or 200 Hz, so times slip by seconds over a night | CUT: M2 measures the rate |
| 4 | The accelerometer rate is fixed at 200 Hz | `store/chunks.js` STREAMS | A feature records the accelerometer at 25, 50 or 100 Hz and its times are wrong | CUT |
| 5 | CSV import does not strip the byte-order mark Excel writes for "CSV UTF-8" | `io/csv.js` | An exported CSV edited in Excel and re-imported is refused with a header error | CUT |
| 6 | Requesting the user's review on a PR fails because PRs are opened under the user's own account | PR #4 | Nothing; assigning the PR still works | CUT |

### Build M4 HRV maths, 3 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | The artifact correction flags beats on a clean, very steady series | Synthetic 140 bpm series in the NeuroKit2 reference, 3 Dec 2026; NeuroKit2 flags the same 5 beats | Real hard efforts show an artifact rate above 5%, which greys out F5's alpha1 windows | CUT |
| 2 | RR intervals are rounded to whole ms before correction | `dsp/artifacts.js`, matching NeuroKit2's integer peaks | RMSSD from the H10's raw 1/1024 s values and from the corrected series differ by more than 1% on a real recording | CUT |
| 3 | DFA alpha1 is NaN until a window holds more than 16 beats | `dsp/dfa.js` NaN test | The F5 live page shows a blank or broken value at the start of a session instead of "waiting" | CUT |
| 4 | NeuroKit2's built-in alpha1 (`hrv_nonlinear`) uses boxes 4 to 11, but the plan uses 4 to 16 | Reading NeuroKit2 0.3.0's source, 3 Dec 2026 | Someone checks a value against `nk.hrv()` instead of `tools/nk-reference.py` and sees a false mismatch | CUT |
| 5 | A file was edited through the shell despite AGENTS.md's rule | This thread, `tools/nk-reference.py` | A shell-routed edit truncates a file silently, and a diff reads it as a deliberate cut | KEEP: observed; lands in claude-kit as a hook that refuses shell writes |
| 6 | A close block shown in chat left "where seen" and "what would make it bite" empty | User correction in this thread, 3 Dec 2026 | A CUT item can't be re-judged later because nothing says when it would matter | KEEP: observed; `test/backlog.test.js` fails on any empty cell |

### Build M0 repo and tooling, 2 Dec 2026 (UTC+8)
| # | Item | Where seen | What would make it bite | Verdict |
|---|---|---|---|---|
| 1 | `node --test` runs every `.js` file under `test/`, so a helper module there is counted as a passing test | Probe of Node 22's runner, 1 Dec 2026 | The first shared helper is added under `test/` and inflates the count | CUT: AGENTS.md's naming rule covers it |
| 2 | No `.nojekyll`: Pages builds a branch with Jekyll, which drops files and folders whose names start with `_` | M0 Pages setup, 2 Dec 2026 | A file or folder named with a leading underscore goes missing on the site | CUT: not observed |
| 3 | Every PowerShell block copies its result to the clipboard and prints the line count | User correction after the M0 test-gate block, 2 Dec 2026 | Results have to be selected by hand from the console | KEEP: observed; lands in claude-kit as a rule plus a checker refusal |
