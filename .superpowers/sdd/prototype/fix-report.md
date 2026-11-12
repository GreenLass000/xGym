# Final review fix report

Addressed the two P2 findings from `final-review.md` in one scoped fix wave. Also added the requested regression for retaining a prior home adaptation when the location selector is left on its default “keep location” option.

## Local-data recovery

`src/main.js` now validates profile, week, history, day, exercise and set fields before rendering. Optional metadata, timer fields and selection receive safe defaults; valid performed sets and history remain intact. Invalid JSON and malformed nested records render a usable fresh plan with a visible recovery notice.

The exact original storage string is backed up under `xgym-prototype-v1-recovery` before replacement of the primary value. The notice persists across reloads and offers a download of the original bytes. If reading storage or writing that backup fails, primary writes are blocked, leaving existing data untouched while the in-memory app remains usable. An existing different recovery backup is also left untouched; the current original remains in the primary slot and available for download. Storage write failures are disclosed visibly.

## Zero-set session closure

The timer records whether it has been started, including a pause before one complete second. A session with performed sets, a started timer or saved elapsed time can open the existing finish/review flow. Finishing preserves actual elapsed seconds and zero performed sets in history. The next-week guard uses that same lifecycle definition and releases after closure. An untouched session still requires activity before it can be finalized.

## Verification

Before implementation, `npm test` ran with the new regressions: **18 passed, 8 failed**. Failures reproduced the null-day render exception, missing backup/export/notice behavior, missing optional-field normalization, and rejection of timer-only, unchecked-last-set and immediate-pause closure.

Final verification after all scoped changes:

- `npm test`: **29 passed, 0 failed** (11 engine tests, 18 DOM integration tests).
- `npm run build`: **passed**, Vite production build completed successfully.

DOM tests execute the actual application source in JSDOM with the real engine. They cover malformed records, exact backup/export data and recovery reload, storage read/backup failures, preservation of existing work, paused/running/legacy zero-set timers, actual elapsed time, zero-set history, next-week advancement and repeated home adaptation.

Changed files: `src/main.js`, `src/style.css` (recovery notice only), `tests/ui.test.js`, and this report. No commits or subagents. Browser layout, native dialog behavior and Android installation remain outside this fix verification; no blocked browser/server commands were rerun.
