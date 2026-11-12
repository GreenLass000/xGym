# Engine task plan

1. Extend tests before implementation: replaceable sample catalogue metadata, profile-driven weekly sessions, pure adaptations that preserve recorded work, effort-based recommendations with no starting-load prescription.
2. Implement the sample catalogue and pure engine functions within the shared contract. Home adaptation replaces only unstarted movements; time adaptation removes only unstarted work; pain pauses affected remaining work without claiming therapeutic alternatives.
3. Run the engine tests with Node test isolation disabled (sandbox constraint), then the project suite. Report evidence and integration concerns.

Status: implementing; no commits or UI changes.

# Implementation report

Implemented `src/catalogue.js`, `src/engine.js`, and expanded `tests/engine.test.js`. No UI files or commits touched.

- Catalogue: ten clearly marked sample movements (five gym, five bodyweight), stable exercise/video IDs, null video URLs, purpose tags, muscle tags, descriptions, equipment, movement group, affected zones, and explicit optional alternative IDs. Content is kept in one replaceable module.
- Generation: seven dated days, evenly spaced sessions from 1–7 selected training days, duration controls 1–5 example movements, goals alter repetitions/rest/set count, and all starting loads are zero. Every generated record is independent.
- Adaptation: returns a deep copy; completed days and any movement with a performed set retain recorded work. Location changes apply only to unstarted movements. Shorter sessions remove only unstarted work. Pain pauses affected unfinished movements from the selected day onward and prevents progression. Combined location/pain changes retain and suspend the original affected movement rather than suggesting an injury substitute.
- Recommendation: illustrates +5% only for completed sufficient repetitions with effort ≤7, preserves the load with missing effort/incomplete work, illustrates −5% for completed high-effort work, and returns no recommendation for pain or blocked movements. A zero starting load never increases automatically. Spanish copy labels rules as examples.

Validation (fresh run):

- Initial red run against stubs: 0/10 passing, missing implementations observed.
- Additional combined location/pain regression: failed before fix, then passed.
- `node --test --test-isolation=none tests/engine.test.js`: 11/11 passing, exit 0.
- `npm test`: 11/11 passing, exit 0; parent updated project command to disable isolation for the sandbox.

Limits and integration notes:

- Workload/duration and progression are illustrative heuristics, not a sports prescription; there are no real exercise videos or backend.
- Home examples can have different movement properties (e.g. prone arm raise is explicitly not equivalent to loaded rowing). They do not claim medical suitability.
- Catalogue replacement should preserve stable IDs for stored history; existing sessions embed metadata snapshots.
- Pain is represented as a zone string and optional 0–10 `painIntensity`. A completed exercise/day is not retroactively edited by an adaptation. The UI owns actual review answers/history and persistence.
