# Final prototype review

## Task spec verdict

**UI / Task 1: changes requested.** The week/session/profile/history flows, effort and pain review, local-only disclosure, and catalogue detail contract are implemented. Resolve the two persistence/session lifecycle defects below before closing this task.

**Engine / Task 2: pass.** Adaptations preserve performed sets and completed days; history snapshots remain separate. Pain suspends affected unfinished movements. The previous intensity integration finding is resolved: the unsupported lighter-session selector and submitted intensity value are absent (`src/main.js:76,132`). Catalogue records contain stable exercise and video IDs, descriptions, tags and muscles; video URLs remain null.

**Shell / Task 3: source-level pass.** Manifest/icons, production-only service-worker registration and documented local-only/network requirements match the spec. Actual installation is unverified.

**Integration / Task 4: provisional.** Parent confirms 17 passing tests (11 engine + 6 DOM integration) and a successful build. A portable browser test is prepared but has not run successfully in this sandbox. Browser/server execution is blocked by sandbox EPERM, so responsive rendering, native dialog behavior and Android installation are not verified. Source CSS includes mobile navigation, adaptive layouts, dialog scrolling and reduced-motion handling.

## Quality verdict

**Changes requested: two P2 findings.** No architecture or cosmetic changes requested for this prototype.

1. **P2 — Validate saved state before rendering and retain invalid source data.** `src/main.js:13` accepts any truthy profile plus arrays, without checking their contents. Reproduce by storing `{"profile":{"name":"Alex"},"week":[null],"history":[]}` under `xgym-prototype-v1` and reloading. Startup throws `Cannot read properties of null (reading 'status')`; `#app` stays empty. Missing exercise/sets arrays and wrong profile field types have similar failure paths. Invalid JSON instead silently creates a fresh state and the unconditional startup save (`src/main.js:146`) overwrites the original data. **Requested change:** validate/normalize the persisted schema before rendering, show a recoverable local-data error for invalid records, and preserve the raw stored value for recovery/export before any replacement. Add a DOM regression for parseable malformed state and preservation of existing data.

2. **P2 — Timer-only sessions cannot be closed and permanently block week advancement.** `src/main.js:92,115,118`. Reproduce: open a session, start the timer, let a second elapse, pause without checking a set, then try “Terminar sesión” and “Crear próxima semana”. Finishing rejects zero performed sets; creating a week stays disabled because elapsed time is nonzero. There is no close/reset path, so the user must fabricate a performed set to advance. This also happens after removing the only done check. **Requested change:** provide an explicit way to close a started session with no performed sets while retaining its actual elapsed time and zero-set record; ensure it releases the next-week guard without inventing exercise work. Cover timer-only closure and subsequent week generation.

## Review evidence

Read the spec, implementation plan, all task reports/reviews, `src/main.js`, `src/style.css`, engine/catalogue, shell, and DOM integration tests. Independently reproduced both findings through JSDOM against the actual application source: malformed state produced a blank root and TypeError; a saved timer-only session rejected finishing and disabled next-week confirmation. No blocked browser/server commands were rerun and no production files were edited.
