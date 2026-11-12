# XGym prototype Implementation Plan
> Execution: subagent-driven-development; user explicitly requests parallel implementation and delegates decisions.
**Goal:** Functional mobile-first PWA prototype.
**Architecture:** Vanilla JS views, pure training engine, local persistence; replaceable demo catalogue.
**Tech Stack:** Vite, JavaScript, node:test, Playwright.
**Spec:** docs/superpowers/specs/2026-10-29-prototype.md
## Global Constraints
Spanish UI. Demo catalogue only. No fake backend or sync. Preserve completed records. User authorizes parallel tasks; disjoint file ownership. No commits because .git is a managed read-only placeholder.
## Review Focus
Reload persistence, completed work during adaptation, pain and progression, mobile overflow/accessibility, PWA production assets.
## Shared contract
engine exports createWeek(profile, mondayISO), adaptWeek(week, dayIndex, options), recommend(exercise), catalogue.
profile: {name,days:3,minutes:45,place:'gym'|'home',goal:'strength'|'muscle'|'fitness'}.
Day: {date:'YYYY-MM-DD',title,exercises:Exercise[],status:'pending'|'completed',startedAt:null,elapsed:0,note:''}.
Exercise: {id,name,group,equipment:'gym'|'bodyweight',zones:string[],targetReps:10,rest:90,sets:[{reps:10,kg:0,done:false}],effort:null,pain:null,blocked:false}. Zones: rodilla,hombro,espalda,cadera,codo.
adapt options: {place?,minutes?,pain?,intensity?}; pure clone, preserve performed records, adapt selected day's pending work for location/time, pause affected pending movements across remaining week for pain. recommend returns {kg:number|null,message:string}.
Storage owned by UI: key xgym-prototype-v1 state {profile,week,history:[]}; persisted selected day optional. Initial default 3 sessions/week. History receives finalized sessions; no fabricated history.
### Task 1: Interface
Files src/main.js src/style.css. Own UI/persistence: responsive dashboard, week selector, exercise session set editing/checks, timer, completion review effort/pain, adaptation modal, progress/history and profile. Plan component details then implement. Import engine functions and stylesheet; root #app. Call engine via shared contract. Escape user strings, validate numbers, preserve recorded sessions on profile changes. Tests via browser after integration by parent. Report .superpowers/sdd/prototype/ui-report.md.
### Task 2: Training domain
Files src/engine.js src/catalogue.js tests/engine.test.js. Plan rule behavior, implement contract against existing failing tests and add meaningful cases. Demo movements with bodyweight variants, no medical advice or universal starting weight prescription (default 0). Progression illustration max +5%, only completed sufficient reps + known effort, no pain/blocked. Clear messages. Report .superpowers/sdd/prototype/engine-report.md.
### Task 3: PWA shell
Files index.html public/* README.md. Plan then implement manifest and PNG icons, service worker registration via index module script (no offline caching), accessible document meta and #app, favicon. Document local-only prototype and future backend, run/build/test. Do not edit package.json (parent owns). Report .superpowers/sdd/prototype/pwa-report.md.
### Task 4: Integration and review
Parent owns package.json, lock, browser tests/config and docs. Verify build, unit tests, browser flows at desktop and phone, storage reload, adaptation, review, manifest assets. Fresh review agent evaluates spec and quality per task and overall. Fix issues then reverify.

## Resultado de ejecución
- [x] Interfaz, persistencia y catálogo visible; revisión independiente aprobada.
- [x] Motor ilustrativo y pruebas de conservación de registros.
- [x] Manifest, iconos y service worker de producción sin caché offline.
- [x] Integración y corrección de los hallazgos: recuperación de datos y sesiones con solo temporizador.
- [x] `npm test`: 29 pruebas correctas. `npm run build`: correcto.
- [ ] Verificación visual y de instalación Android: bloqueada en este entorno por permisos para abrir puertos y ejecutar Chrome. Prueba reproducible preparada en `tests/browser.mjs`.

Decisiones del prototipo: datos locales con exportación, catálogo y algoritmo ilustrativos, Vite + JavaScript modular. El backend y la progresión automática entre semanas quedan pendientes. Se trabajó en paralelo por archivos separados y se conservaron los informes locales porque `.git` es un directorio administrado de solo lectura.
