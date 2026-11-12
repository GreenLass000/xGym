# Training engine review

Spec compliance verdict: changes requested for one integration defect. The other Task 2 requirements and shared-contract behaviors are satisfied by the reviewed implementation.

Code quality verdict: generally sound, small pure functions and replaceable catalogue data; resolve the incompatible meaning of `options.intensity` before approval.

## Finding

- **P2 — `src/engine.js:54` and `src/engine.js:91`: the lighter-session option has no effect.** The adaptation UI submits `intensity: 'easy'` for “Una sesión más ligera” (`src/main.js:76,129`). `adaptWeek` only reads intensity when assigning numeric `painIntensity`; it never changes pending workload for `easy`, and converting that string produces the fallback zero. Consequently a user who selects the lighter rhythm with the same location/time receives the original workload despite the success message. Agree the intensity contract with the UI: implement the lighter-session rule while preserving completed/partially recorded movements, or remove the unsupported rhythm choice. Keep pain severity separate if needed. Add a regression asserting that the exposed lighter-session choice changes pending work without changing performed sets or the input week.

## Reviewed behavior

- Seven calendar days, profile-driven session frequency/duration/goals, independent records and zero starting loads.
- Pure location/time adaptation, preservation of performed sets and completed days, and pain pauses across the remaining week, including simultaneous pain/location changes.
- Progression requires completed sufficient repetitions, known effort and no pain/block; illustrative increases stay within 5%, with no automatic increase from zero.
- Stable sample exercise/video IDs, empty video URLs, descriptions, tags, muscles and equipment; stored exercises embed metadata copies.

Reviewed `src/engine.js`, `src/catalogue.js`, `tests/engine.test.js`, the Task 2/shared contract, prototype spec and engine report. UI integration references were read only to verify the options contract. No tests were rerun, as requested; the report records 11/11 passing and the existing assertions cover the other reviewed requirements.
