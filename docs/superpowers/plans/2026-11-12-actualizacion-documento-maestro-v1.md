# Actualización de XGym al documento maestro v1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Evolucionar la app existente hacia los requisitos confirmados del documento maestro, conservando los datos y la biblioteca actuales, con diseño validado, entrenamiento offline y cambios de plan aprobados por el usuario.

**Architecture:** Evolución incremental de la PWA Vite/JavaScript. Separar dominio, persistencia y vistas mediante módulos pequeños; usar almacenamiento local transaccional y adaptadores independientes para cuentas, sincronización, Harbiz y Android. El diseño completo precede al desarrollo funcional; las integraciones solo se habilitan después de demostrar su viabilidad.

**Tech Stack:** Base existente: JavaScript ES modules, Vite 8.1.5, Node.js >=24, node:test, jsdom 26.1.0 y playwright-core 1.60.0. Propuesta para persistencia: IndexedDB y Cache Storage del navegador. Proveedor de identidad/backend y tecnología del puente Android pendientes de las pruebas de viabilidad; no se introduce React ni se cambia de framework por defecto.

**Spec:** [Documento maestro v1](../../Documento_maestro_APP_entrenamiento_v1.md), especialmente §§0–8. Este plan adapta su supuesto inicial «no se ha iniciado la programación» al prototipo que ya existe. Las propuestas técnicas aquí descritas no equivalen a decisiones de producto aprobadas.

## Global Constraints

Requisitos del maestro que se aplican a todas las tareas:

- «Que el usuario apruebe cambios de entrenamiento y vea claramente lo que se va a modificar.»
- «Que el descanso nunca se convierta en un fracaso de la gamificación.»
- «Que salud, ciclo y diario personal sean privados y configurables.»
- «Que el historial importado conserve su procedencia y no se mezcle silenciosamente con registros nuevos.»
- «Que una ausencia de datos, vídeo o conexión se muestre honestamente en la interfaz.»
- «Excluir de recomendaciones ejercicios sin vídeo validado; almacenar URL/enlace en vez de descargar medios sin permiso.»
- «Sueño registrado y analizado por separado, pero no utilizado por ahora para adaptar la planificación.»
- «Registro de esfuerzo, sensaciones, dolor y molestias solo para historial y estadísticas, no como señal automática de aprendizaje que modifique el plan.»
- Importación: «01/10/2025–31/10/2026»; piloto de una semana antes de ampliar el rango.
- Navegación con 4–5 favoritos; controles táctiles de al menos 44×44 CSS px; contraste WCAG AA; claro principal y oscuro disponible.
- «Primero diseño visual completo y validación de flujos; solo después se valorará desarrollar la aplicación.»
- Priorizar coste recurrente cero, sin prometer cuotas gratuitas ilimitadas ni disponibilidad de integraciones pendientes.
- Conservar los archivos del usuario y los cambios locales ya existentes. No sustituir el documento maestro ni los planes anteriores.

## Review Focus

1. Migración interrumpida, datos corruptos o cuota agotada: preservar los bytes originales y las series, ofrecer exportación y no declarar guardado si falló. Pruebas: tareas 3 y 4.
2. Dos cuentas, cierre de sesión con trabajo pendiente y restauración ajena: impedir lectura, envío o importación al propietario equivocado. Pruebas: tareas 13 y 14.
3. Cambio de hora/zona, pestaña suspendida y reloj de dispositivo incorrecto: fechas civiles estables, temporizadores recuperables y conflictos sin pérdida silenciosa. Pruebas: tareas 6, 7 y 14.
4. Catálogo vacío, vídeo retirado o sin Internet: impedir recomendaciones nuevas sin validación y conservar el historial y el registro de la sesión ya iniciada. Pruebas: tareas 5, 7 y 8.
5. Harbiz parcial, nombres ambiguos y reimportaciones: no inventar ceros, no fusionar variantes ni duplicar sesiones; fuente y cobertura consultables. Pruebas: tareas 9 y 10.

---

## 1. Diagnóstico de la app actual

Inspección del árbol de trabajo del 12/11/2026, HEAD `1f2e6cf`; el trabajo local sin commit también forma parte de esta base.

| Área | Evidencia actual | Diferencia respecto al maestro |
|---|---|---|
| Interfaz | `src/main.js`, `src/style.css`: semana, entrenamiento, progreso, biblioteca y perfil local | Faltan Inicio centrado en hoy, configuración de navegación/widgets, mapa corporal, salud y Mi espacio. Identidad actual verde/naranja frente a azul/morado/cálidos propuesta. |
| Dominio | `src/engine.js`: `createWeek`, `adaptWeek`, `recommend` | Reglas de demostración; falta plan multisemanal, propuestas versionadas, restricciones completas e historial como base del motor. |
| Comportamientos incompatibles | `recommend` usa esfuerzo para variar carga; finalizar con dolor llama a `adaptWeek` y bloquea ejercicios futuros | Retirar aprendizaje por sensaciones y mutaciones derivadas del resumen final. Separar registro estadístico, restricciones declaradas y propuestas voluntarias. |
| Datos | `localStorage`, claves `xgym-prototype-v1` y `xgym-prototype-v1-recovery`; validación, recuperación y exportación | Sin cuentas ni almacenamiento transaccional; semana e historial repiten sesiones; faltan IDs estables de sesión/serie, procedencia y revisiones. |
| Sesión | Series, peso/repeticiones, cronómetro de sesión y persistencia local | Falta descanso automático persistente, vista protagonista, notas ampliadas, resumen con marcas y edición histórica trazable. |
| Biblioteca | `src/library.js`, `scripts/library.js`, `vite.config.js`: parejas vídeo/JSON recursivas, filtros y estados de error | Está separada del catálogo deportivo; falta validación explícita del vídeo, normalización canónica, variantes y colecciones. |
| Contenido | `src/catalogue.js`: 10 ejemplos con URL `null`; `public/exercises/` solo contiene `.gitkeep` | Ningún ejercicio de demostración debe activarse como recomendación real. El índice compilado actual es `[]`. |
| PWA | `index.html`, manifest, iconos y `public/sw.js` | Instalable, pero el service worker no tiene manejador `fetch` ni caché: no permite recarga offline. No confundir persistencia local con arranque sin conexión. |
| Integraciones | Sin backend, cuentas, importador Harbiz, Android ni IA remota | Requieren contratos, pruebas reales y alternativas manuales; no asumir que existen. |
| Verificación | 32 pruebas unitarias/DOM correctas y compilación correcta con Node 24.21.0 | Las pruebas actuales fijan algunos comportamientos que el nuevo maestro cambia. Actualizarlas expresamente, sin conservar expectativas incompatibles. |

Verificación de navegador intentada: `npm run test:e2e` no llega a ejecutar escenarios porque falta el ejecutable Chromium de Playwright. No se atribuye un resultado satisfactorio a esta comprobación; instalar/configurar el navegador al ejecutar el plan. Node/npm existen en `/home/marcos/.nvm/versions/node/v24.21.0/bin`, pero no estaban en el PATH inicial de esta sesión.

Hay modificaciones previas en `README.md`, `src/main.js`, `src/style.css` y archivos nuevos de biblioteca. Antes de implementar, inventariar y preservar ese trabajo; no hacer un reset ni incluirlo por accidente en commits nuevos.

## 2. Enfoque propuesto y límites

Alternativas consideradas:

| Alternativa | Ventaja | Coste / limitación |
|---|---|---|
| Evolución modular de la app existente — recomendada | Reutiliza registro, recuperación, biblioteca y pruebas; permite migraciones pequeñas | Exige extraer gradualmente responsabilidades de `main.js` y adaptar pruebas. |
| Reescritura completa con otro framework | Permite reorganizar toda la interfaz de una vez | Añade migración y regresiones sin una necesidad demostrada; no resuelve vídeos ni integraciones. |
| Solo cambiar estilos y pantallas | Aporta una renovación visual rápida | No cumple aislamiento por cuenta, offline real, consentimiento ni trazabilidad. Solo sirve como prototipo de diseño. |

Este plan recomienda la primera alternativa. La tarea 1 concreta el diseño revisable y recoge su aprobación antes del código funcional. La creación de este plan no autoriza a ejecutar la implementación ni a desplegarla.

Separar tres entregas: **A, diseño completo y viabilidad**; **B, núcleo local utilizable**; **C, producto ampliado e integraciones verificadas**. B no se anuncia como cumplimiento de todo el maestro. Cada subsistema de C dispone de su propia tarea y prueba de salida; ampliar a un subplan específico cuando el proveedor elegido requiera más detalle.

No activar por defecto hábitos futuros, rankings, red social, subida de vídeos, compra de IA ni entrenamiento modificado por sueño/esfuerzo. Mapa anatómico 2D es el objetivo inicial; 3D y sincronización periódica Harbiz dependen de evidencia.

## 3. Orden y dependencias

| Entrega | Tareas | Condición de salida |
|---|---|---|
| A · Antes de desarrollo | 1–2 | Diseño móvil/escritorio revisado, flujos F01–F10 representados y registro R01–R12 con límites y alternativas. |
| B · Núcleo local | 3–8 | Migración recuperable, biblioteca validada, planes aprobados, sesión persistente y recarga offline. |
| C1 · Historial y acompañamiento | 9–12 | Importación trazable, métricas, recuperación contextual y Mi espacio independiente. |
| C2 · Cuentas y sincronización | 13–14 | Proveedor validado, aislamiento real, cola por registro, conflictos y restauración probados. |
| C3 · Salud e integraciones | 15–16 | Registro manual privado y conexión Android demostrada; IA solo si pasa R12. |
| Cierre | 17 | Pruebas completas de F01–F10, documentación y límites reales actualizados. |

Dependencias: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8. Tareas 9–12 consumen 4–8; 10 depende de 9. Tarea 13 consume 2 y 4; 14 depende de 13 y se verifica con registros producidos por 7 y 9–12. Tarea 15 depende de 12–14. Tarea 16 depende de 2, 5, 6 y 14. Tarea 17 integra todas las tareas exigibles, documentando como no habilitadas las capacidades que no superen viabilidad.

## 4. Mapa de archivos y contratos

Rutas propuestas, no archivos ya existentes salvo los identificados en el diagnóstico:

| Ruta | Responsabilidad |
|---|---|
| `src/main.js` | Arranque y composición de módulos, sin lógica de planificación ni serialización. |
| `src/app.js`, `src/navigation.js`, `src/views/` | Montaje de aplicación, rutas y vistas por área. |
| `src/ui/tokens.css`, `src/ui/components.css`, `src/style.css` | Tokens, componentes y adaptación responsive. |
| `src/domain/model.js`, `src/domain/dates.js` | Validación/versiones del dominio y fechas civiles. |
| `src/data/database.js`, `migration.js`, `repository.js`, `backup.js` | IndexedDB, migración v1, transacciones y copias. |
| `src/exercises/catalogue.js`, `videos.js`, `collections.js` | Catálogo canónico, disponibilidad de vídeos y colecciones. |
| `src/planning/planner.js`, `proposals.js`, `routines.js`, `progression.js` | Distribución, aprobación, autoría y progresión objetiva. |
| `src/workouts/session.js`, `timers.js`, `history.js` | Registro, descanso y corrección histórica. |
| `src/offline/cache.js`, `public/sw.js` | Recursos offline, actualización segura y estado de conectividad. |
| `src/imports/harbiz.js`, `normalization.js`, `coverage.js` | Fuentes inmutables, importación idempotente y cobertura. |
| `src/stats/metrics.js`, `reports.js`, `gamification.js` | Agregaciones, informes y motivación configurable. |
| `src/body/issues.js`, `wildcards.js`, `src/personal/service.js` | Molestias y actividades voluntarias; desarrollo personal separado. |
| `src/accounts/auth.js`, `privacy.js`, `src/sync/queue.js`, `merge.js` | Identidad, políticas de datos, envío y resolución de conflictos. |
| `src/health/records.js`, `bridge.js`, `src/integrations/ai.js` | Salud manual, contrato Android e IA opcional. |
| `backend/README.md`, `android/README.md` | Contratos y proveedor/tecnología elegidos tras viabilidad; sus subplanes definen las rutas específicas. |

Convenciones compartidas, expresadas como contratos JavaScript/JSDoc:

- `OwnerId`, `RecordId`, `OperationId`: cadenas opacas estables. `LocalDate`: `YYYY-MM-DD` civil; instantes técnicos: UTC ISO. Toda entidad privada lleva `ownerId`, `id`, `revision`, `updatedAt` y `origin` (`local`, `legacy-demo`, `harbiz`, `manual`, `health-connect`).
- `WorkoutSession`: fecha, lugar, estado (`scheduled`, `in-progress`, `completed`, `skipped`, `rest`), revisión de plan y referencias a series. `WorkoutSet`: ID de sesión/ejercicio, orden, `planned` y `actual` separados. Valor no informado = `null`, nunca cero inventado.
- `ExerciseVideo`: `id`, `exerciseId`, `url`, `source`, `language`, `rightsStatus`, `reviewStatus` (`pending`, `validated`, `rejected`, `unavailable`), `reviewedAt`. Una URL presente no implica validación.
- `PlanProposal`: `id`, `ownerId`, `baseRevision`, `changes`, `reasons`, `status` (`pending`, `approved`, `rejected`). Aprobar requiere comparar la revisión vigente; una propuesta obsoleta se recalcula.
- `PrivacyPolicy`: por categoría (`workout`, `sleep`, `activity`, `cycle`, `personal`), `storage` (`local`, `cloud`), consentimiento y versión. Sin opt-in de nube para salud o contenido personal.
- `ChangeEvent`: entidad/registro, operación, versión anterior, revisión base y autor/dispositivo. `SyncOperation`: `operationId`, `ownerId`, `recordId`, `category`, `baseRevision`, payload y estado.
- API local común: `repository.get(ownerId, collection, id) -> Promise<Record|null>`, `list(ownerId, collection, query) -> Promise<Record[]>`, `save(ownerId, collection, record, {operationId, expectedRevision}) -> Promise<Record>` y `remove(ownerId, collection, id, {operationId, expectedRevision}) -> Promise<ChangeEvent>`. `save` persiste registro y evento de forma atómica; añadir operación de cola en la misma transacción solo cuando la política permita nube. Rechazar propietario o revisión incorrectos. `remove` crea tombstone y evento, sin borrar el historial recuperable antes de su plazo de retención.
- Funciones de propuesta y métricas puras reciben datos por parámetro; no consultan red, reloj global ni almacenamiento. Vistas consumen servicios, no IndexedDB directamente.

## 5. Tareas de ejecución

Para tareas de código: escribir primero el caso indicado, ejecutarlo y comprobar que falla por la ausencia del comportamiento; implementar la interfaz descrita y volver a ejecutarlo. Usar `node --test --test-isolation=none tests/<archivo>.test.js` para cada archivo nuevo. Cada tarea termina con revisión de diff y commit exclusivo de sus archivos; no hacer `git add .` sobre la base sucia. Los comandos con varios archivos de prueba deben enumerarlos.

### Tarea 1 · Diseño completo sobre el inventario real (P0–P6)

**Archivos:** crear `docs/superpowers/specs/2026-11-12-actualizacion-xgym-design.md`, `docs/design/screen-state-matrix.md`, `docs/design/prototype.html` y `docs/design/review.md`.
**Interfaces:** consume maestro y diagnóstico; produce diseño aprobado con IDs de pantalla y recorridos de aceptación.

- [ ] Documentar conservación/sustitución de componentes existentes, alternativas anteriores y decisiones técnicas propuestas, distinguiéndolas de las confirmadas por el usuario.
- [ ] Inventariar todos los IDs O01–O06, I01–I05, P01–P07, T01–T07, B01–B05, C01–C07, E01–E09, D01–D08 y A01–A07. Para cada pantalla registrar vacío, carga, error, sin Internet y contenido, o justificar no aplicabilidad.
- [ ] Crear wireframes móviles 390×844 y 360×800; completar kit visual, avatar propio, claro/oscuro y diseño escritorio 1280×800 y 1440×900. Prototipo separado de la app, con datos ficticios rotulados y sin modificar almacenamiento real.
- [ ] Enlazar F01–F10 en el prototipo, incluyendo consentimiento, vídeos pendientes, importación parcial, conflicto y cambio de cuenta. Documentar caminos y componentes conforme a §§4 y 7 del maestro.
- [ ] Verificar Inicio → sesión en ≤2 acciones salvo chequeo contextual; teclado, foco, objetivos táctiles de 44×44, contraste AA y ausencia de scroll horizontal. Registrar incidencias y correcciones en `review.md`.
- [ ] Presentar el diseño concreto para aprobación. El maestro exige esta validación antes del desarrollo: no iniciar la tarea 3 hasta que se apruebe; registrar aprobación y alcance, sin asumirla por haber solicitado el plan.

### Tarea 2 · Viabilidad y contratos de integración

**Archivos:** crear `docs/integrations/validation-matrix.md`, `backend/README.md`, `android/README.md` y los subplanes de integración que se enumeran debajo.
**Interfaces:** consume R01–R12; produce evidencia, alternativas y contratos que las tareas 9 y 13–16 puedan implementar.

- [ ] Registrar para cada R01–R12 estado, responsable, fecha, prueba, evidencia, límites de coste y alternativa; no actualizar a aprobado por leer documentación pública. Consultar fuentes oficiales vigentes al ejecutar estas pruebas, sin asumir precios/cuotas actuales desde el maestro.
- [ ] R01–R03: probar una semana accesible y un mes antiguo en Harbiz móvil/web mediante acceso autorizado; definir formato real de entrada. R02 exige ≥95% de campos visibles capturados, cero duplicados y reporte de ausentes; contar numerador/denominador y validar ese umbral orientativo antes de la carga masiva. Sin acceso: importador de fichero y estado pendiente.
- [ ] R04–R06: probar una noche y pasos reales en el dispositivo, fases presentes y FC disponible. Sin permiso/dispositivo/dato: registro manual y campos ausentes explícitos. No escribir puente Android basándose solo en una capacidad genérica.
- [ ] R07–R08: comparar proveedores por Google, email/contraseña, recuperación, autorización por fila/registro, versiones, exportación, borrado, cuotas y coste previsto. Elegir uno mediante evidencia y generar `docs/superpowers/plans/2026-11-12-cuentas-sincronizacion.md` con esquema, reglas de acceso y comandos de pruebas reales del proveedor antes de tareas 13–14.
- [ ] R09–R11: demostrar recarga offline, vídeo autorizado/reproducible y mapa 2D; decidir si merece la pena un experimento 3D sin hacerlo requisito del núcleo. R12: comprobar un servicio opcional y sus costes; si no se valida, motor local sin IA remota.
- [ ] Especificar `docs/superpowers/plans/2026-11-12-puente-android.md` después de elegir tecnología y disponer de teléfono; definir importación local hacia navegador sin paso obligatorio por nube. Para adquisición Harbiz automatizada crear subplan solo si R01–R03 aportan una fuente estable y autorizada.
- [ ] Revisar que ninguna función pendiente se anuncia como disponible. Guardar únicamente evidencia sin credenciales ni datos sanitarios personales en el repositorio.

### Tarea 3 · Extraer arranque y formalizar dominio sin perder comportamiento

**Archivos:** modificar `src/main.js`, `tests/ui.test.js`; crear `src/app.js`, `src/domain/model.js`, `src/domain/dates.js`, `tests/model.test.js`, `tests/dates.test.js`.
**Interfaces:** producir `mountApp(root, services) -> {destroy()}`, `validateRecord(collection, value) -> record` y `toLocalDate(date, timeZone) -> LocalDate`.

- [ ] Añadir casos que rechacen fecha imposible, NaN y propietarios ausentes en entidades nuevas; aceptar peso corporal cero y campos desconocidos preservables. Comprobar `2026-10-25` en Europe/Madrid sin desplazar la fecha civil.
- [ ] Ejecutar pruebas nuevas en rojo; extraer el montaje con `destroy()` que retire listeners e intervalos. Migrar la prueba DOM que hoy elimina imports mediante regex a imports de `mountApp` con servicios inyectados.
- [ ] Mantener firmas públicas de `src/engine.js` hasta sustituir sus consumidores; introducir modelo versionado sin reescribir datos persistidos todavía.
- [ ] Ejecutar `npm test` y `npm run build`; revisar que se mantienen las 32 comprobaciones de base o documentar su sustitución equivalente. Commit: `refactor: isolate app lifecycle and domain contracts`.

### Tarea 4 · Persistencia transaccional, migración y copias

**Archivos:** crear `src/data/database.js`, `src/data/migration.js`, `src/data/repository.js`, `src/data/backup.js`, `tests/storage.test.js`, `tests/migration.test.js`; modificar `src/app.js`.
**Interfaces:** API repository del §4; `migrateV1(raw, recoveryRaw, ownerId) -> MigrationResult`; `exportBackup(ownerId) -> Blob`; `restoreBackup(ownerId, backup) -> RestorePreview` con aprobación posterior.

- [ ] Fijar fixtures v1: semana e historial con misma sesión completada, sesión parcial, solo cronómetro, JSON corrupto y copia previa distinta. Afirmar que el trabajo realizado se conserva y una segunda migración mantiene los mismos IDs y recuentos.
- [ ] Probar fallo a mitad de transacción y cuota insuficiente: no marcar migración completa, no borrar claves v1/recovery ni sobrescribir originales; permitir exportar bytes exactos. Probar rechazo de copia de otro propietario.
- [ ] Implementar IndexedDB con stores de entidades, eventos y cola. Para registros v1 sin IDs generar correspondencias deterministas persistidas y separar el ejemplo heredado como `legacy-demo`. Al no existir cuenta, usar propietario local explícito; asociarlo a una cuenta solo tras vista previa y aprobación, nunca por el simple login.
- [ ] Guardar cada serie inmediatamente en transacción. Mostrar estado de guardado real; quitar cualquier afirmación de éxito si la escritura falla. Restaurar mediante vista previa, validación de versión y copia anterior; política de retención explícita en ajustes.
- [ ] Ejecutar pruebas locales y prueba IndexedDB en navegador (el DOM simulado no basta); verificar recarga, exportación/restauración y reintento de migración. Commit: `feat: add recoverable transactional local storage`.

### Tarea 5 · Biblioteca canónica y validación de vídeos

**Archivos:** conservar y ampliar `src/library.js`, `scripts/library.js`, `vite.config.js`, `tests/library.test.js`; crear `src/exercises/catalogue.js`, `src/exercises/videos.js`, `src/exercises/collections.js`, `src/views/library.js`, `tests/videos.test.js`.
**Interfaces:** `normalizeLibrary(entries, existingMappings) -> Exercise[]`; `canRecommend(exercise, videos) -> boolean`; `reviewVideo(videoId, decision, evidence) -> ExerciseVideo`; `saveCollection(ownerId, collection)`.

- [ ] Probar biblioteca vacía, JSON roto, vídeo sin ficha, URL no autorizada, candidato sin revisión, vídeo retirado, variantes homónimas y dos extensiones con mismo nombre base. La URL o extensión por sí solas nunca producen `validated`.
- [ ] Mantener escaneo recursivo y fichas originales. Establecer ID canónico explícito y tabla de correspondencias conservada; no usar el nombre del fichero como única identidad ante cambios de ruta o varias fuentes.
- [ ] Unificar entrenamiento y biblioteca por ID sin cambiar las instantáneas históricas. Añadir ficha con músculos principales/secundarios, patrón, material, dificultad, ejecución, errores, precauciones, variantes/progresiones/regresiones y revisión manual de candidatos en B05.
- [ ] Conservar elementos pendientes visibles para revisión, pero excluirlos de nuevos planes. Añadir favoritos y colecciones privadas. Reproducción fallida ofrece aviso y alternativa validada; no descarga medios externos por defecto.
- [ ] Verificar pruebas y build, revisar ficha/playback con un archivo real autorizado cuando exista; si no, documentar la limitación. Commit: `feat: unify exercise catalogue and validated videos`.

### Tarea 6 · Planes, rutinas y propuestas aprobadas

**Archivos:** crear `src/planning/planner.js`, `src/planning/proposals.js`, `src/planning/routines.js`, `src/planning/progression.js`, `src/views/plan.js`, `tests/planning.test.js`, `tests/progression.test.js`; modificar consumidores de `src/engine.js` y expectativas incompatibles en `tests/engine.test.js`.
**Interfaces:** `proposeWeek(profile, exercises, history, startDate) -> PlanProposal`; `proposeReschedule(plan, request, history) -> PlanProposal[]`; `approveProposal(ownerId, proposalId, expectedRevision) -> Plan`; `suggestProgression(history, constraints) -> PlanProposal`; `saveRoutine(ownerId, routine)`.

- [ ] Fijar disponibilidad de 1–7 días como propuesta técnica del rango, duración libre positiva en minutos, material y lugar (`home`, `gym`, `outdoor`); rechazar valores no finitos. Catálogo sin vídeos válidos devuelve propuesta vacía explicada, nunca catálogo demo activo.
- [ ] Probar que cambiar esfuerzo, sensaciones, sueño o dolor del resumen no altera la propuesta; restricciones físicas declaradas sí excluyen movimientos incompatibles. Probar dos o tres alternativas cuando haya opciones y descanso/omisión cuando no quepan sin sobrecarga.
- [ ] Aprobar una propuesta conserva series realizadas y revisión anterior; cancelar no escribe plan; aprobación repetida es idempotente; revisión obsoleta se rechaza. Recolocar entre semanas y durante cambio de hora mantiene `LocalDate` y evita superposiciones.
- [ ] Implementar semanas/meses, bloques multisemana, rutinas propias, plantillas y duplicado con IDs nuevos. P03/T07 permiten pasado con trazabilidad; no imponer elección libre de ejercicios durante una sesión ni sustitución arbitraria no confirmada.
- [ ] Usar historial objetivo de carga/repeticiones y frecuencia muscular para progresión, estancamientos, regresión y descarga orientativos; registrar motivo y límites de reglas revisables. Retirar dependencia de esfuerzo de `recommend` y no efectuar cambios al finalizar con molestias.
- [ ] Ejecutar pruebas nuevas y regresión completa; añadir aserciones de no mutación al finalizar. Commit: `feat: add versioned training proposals and planning`.

### Tarea 7 · Registro diario, dos vistas y descanso recuperable

**Archivos:** crear `src/workouts/session.js`, `src/workouts/timers.js`, `src/workouts/history.js`, `src/views/workout.js`, `tests/workout.test.js`, `tests/timers.test.js`; modificar `src/app.js`, `tests/ui.test.js` y `tests/browser.mjs`.
**Interfaces:** `recordSet(ownerId, sessionId, setId, actual, operationId)`; `startRest(sessionId, setId, durationSeconds, now) -> TimerState`; `remainingRest(timer, now) -> number`; `reviseSession(ownerId, sessionId, patch, expectedRevision)`.

- [ ] Probar tres series, con 0 kg permitido, corrección antes de terminar, cambio entre vista protagonista/lista y vídeo abierto: mismos IDs y datos tras recarga. Cerrar sesión no duplica historial aunque se repita la acción.
- [ ] Marcar una serie completada inicia descanso una sola vez; desmarcarla no duplica eventos. Reloj inyectable: pausa, reanudar, +/− duración, recarga tras suspensión y reloj que retrocede; no valores negativos ni dependencia de intervalos ejecutados en segundo plano.
- [ ] Persistir inicio/deadline y pausas; tiempo transcurrido y descanso son estados distintos. Un salto incoherente del reloj pide revisar el temporizador, sin modificar series ni reclamar precisión que no tiene.
- [ ] Añadir notas y esfuerzo/sensaciones finales opcionales, resumen con marcas basadas en datos comparables y T07 con versión anterior recuperable. No encuesta obligatoria al entrar ni adaptación automática al cerrar. Si un vídeo de la sesión iniciada falla, conservar el registro y avisar sin bloquear guardado.
- [ ] Probar cierre/reapertura real y bloqueo en Android; avisos de descanso configurables y fallback visual si no hay permisos. Commit: `feat: add durable workout and rest controls`.

### Tarea 8 · Inicio configurable, navegación y PWA offline real

**Archivos:** crear `src/navigation.js`, `src/views/home.js`, `src/views/settings.js`, `src/offline/cache.js`, `src/ui/tokens.css`, `src/ui/components.css`, `tests/navigation.test.js`, `tests/offline.mjs`; modificar `src/style.css`, `src/app.js`, `index.html`, `public/sw.js`, `public/manifest.webmanifest`, `vite.config.js`, `package.json`.
**Interfaces:** `saveLayout(ownerId, {tabs, widgets})`; `searchAll(ownerId, query) -> SearchResult[]`; `getOfflineStatus() -> {ready, pendingCount, lastSyncAt}`.

- [ ] Probar elección de 4–5 favoritos sin destinos duplicados y acceso al resto por Más/buscador; widgets ordenables/ocultables/redimensionables por cuenta, restaurar diseño no elimina datos. Búsqueda de ejercicios, rutinas, fechas, comodines e historial.
- [ ] Llevar el diseño aprobado a tokens azul/morado/cálidos y modo oscuro; Home usa la fecha de hoy, no el primer día de la semana. Añadir próximos entrenos/descansos y acciones No puedo, Molestias y Situación especial. Si hoy no hay sesión, mostrar estado honesto sin inventar un plan.
- [ ] Implementar caché versionada de shell, assets con hash y metadatos necesarios. Generar manifiesto de precache en build, excluir medios pesados y respuestas privadas de red. No usar `skipWaiting` para forzar una actualización durante una sesión; ofrecer activación segura.
- [ ] En `tests/offline.mjs`, iniciar preview, cargar producción, esperar preparación, desconectar, recargar y registrar serie; reconectar y comprobar estado conservado. Primer acceso nunca preparado muestra límite real. Añadir script `test:offline`.
- [ ] Verificar cuatro tamaños del diseño, teclado/foco, sin overflow y navegación persistente sin tapar controles. Hasta tener backend, mostrar «Guardado en este dispositivo», sin afirmar que se enviará después. Commit: `feat: add configurable home and offline app shell`.

### Tarea 9 · Importación Harbiz trazable e idempotente

**Archivos:** crear `src/imports/harbiz.js`, `src/imports/normalization.js`, `src/imports/coverage.js`, `src/views/imports.js`, `tests/imports.test.js`, `tests/fixtures/harbiz-week.json`.
**Interfaces:** `previewImport(ownerId, sourceRecords, range) -> ImportPreview`; `commitImport(ownerId, previewId, operationId) -> ImportReport`; `calculateCoverage(sourceRecords, range) -> DayCoverage[]`.

- [ ] Fixture desidentificado: semana con una sesión completa, otra con campos ausentes, descanso confirmado, día confirmado sin actividad y día no accesible. Repetir lote dos veces: cero duplicados; una corrección de origen crea revisión y preserva fuente previa.
- [ ] Conservar `ImportBatch` y `SourceRecord` inmutables, hash de contenido, identidad de fuente y captura; deduplicar por identidad/origen, con huella auxiliar cuando no exista ID. No fusionar automáticamente variantes o sesiones distintas del mismo día.
- [ ] Separar prescrito/realizado y preservar orden, programas, instrucciones, fechas, pesos, series, repeticiones, descansos y enlaces presentes. Pantalla de revisión para nombres ambiguos, fecha desconocida, vídeos pendientes y conflictos.
- [ ] Ejecutar piloto autorizado de una semana y emitir reporte con campos capturados/visibles, ausencias y duplicados. Tras validación del piloto, ampliar al rango inclusivo 2025-10-01–2026-10-31: 396 fechas con cobertura explícita; no convertir ausencia de fuente en descanso o cero actividad.
- [ ] Activar solo ejercicios con vídeo validado; las sesiones históricas permanecen consultables aunque su vídeo falte. Verificar reimportación y exportación de procedencia. Commit: `feat: add auditable Harbiz import pipeline`.

### Tarea 10 · Estadísticas, informes y motivación configurable

**Archivos:** crear `src/stats/metrics.js`, `src/stats/reports.js`, `src/stats/gamification.js`, `src/views/progress.js`, `tests/stats.test.js`.
**Interfaces:** `computeMetrics(sessions, exercises, range) -> Metrics`; `buildReport(ownerId, range, format) -> Blob`; `computeAchievements(sessions, settings) -> Achievement[]`.

- [ ] Fijar prueba: 3 series realizadas de 10×20 kg = 600 kg de volumen; series no hechas no suman; peso corporal se informa sin inventar carga externa. Datos desconocidos producen `null`/sin datos, no cero. Reimportación no duplica volumen.
- [ ] Probar variantes y rangos de repeticiones diferentes sin récords comparables falsos; actividad por día/semana/mes con unidad, intervalo, origen y supuestos de reparto muscular visibles.
- [ ] Añadir mapa de calor frente/espalda, frecuencia, marcas, comparativas, constancia, informes semanales/mensuales y exportaciones JSON/CSV. Panel con filtros, agrupaciones y widgets persistidos; exportar texto como datos, evitando fórmulas ejecutables en CSV.
- [ ] Descanso programado y regreso tras pausa no rompen motivación; desactivar por separado rachas, mensajes, puntos, recompensas, insignias y retos según ajustes. Sin ranking obligatorio. Series temporales de molestias muestran «correlación no equivale a causalidad».
- [ ] Ejecutar casos con historial vacío, parcial, importado y corrección retrospectiva; verificar alternativas textuales de gráficos. Commit: `feat: add sourced training metrics and optional achievements`.

### Tarea 11 · Mapa corporal, comodines y situaciones especiales

**Archivos:** crear `src/body/issues.js`, `src/body/wildcards.js`, `src/views/body.js`, `src/assets/body-front.svg`, `src/assets/body-back.svg`, `tests/body.test.js`.
**Interfaces:** `recordIssue(ownerId, issue) -> BodyIssue`; `suggestWildcards(issue, constraints, exercises) -> WildcardProposal[]`; `proposeSpecialMode(plan, mode) -> PlanProposal`; `recordWildcardOutcome(ownerId, executionId, outcome)`.

- [ ] Probar selección frontal/posterior con subzona, intensidad y tipo; registrar «ayudó», «sin cambio», «empeoró». Registro de molestias no modifica por sí solo el plan. Restricción física declarada permanece activa hasta revisión explícita.
- [ ] Incorporar reglas conservadoras de señales de alarma revisadas por profesional antes de producción. Mientras no exista revisión, no presentar clasificación como validada; ante caso marcado de alarma no sugerir tratamiento/ejercicio y orientar a evaluación.
- [ ] Añadir mapa anatómico 2D con alternativa de lista accesible, catálogo ampliable de cuello/espalda/cadera/coche y vídeos validados. Sin alternativa válida, ofrecer descanso y estado pendiente.
- [ ] Implementar viaje, vacaciones, estrés, sedentarismo, semana complicada, cansancio, poco descanso y vuelta a la rutina; entorno/material/duración libres. Mostrar 2–3 alternativas si existen y conservar plan original. Desactivar modo propone retorno progresivo, sin acumulaciones automáticas.
- [ ] Verificar que una mala valoración de comodín solo registra historial y que ninguna recomendación repite un movimiento excluido por restricción declarada. Commit: `feat: add contextual body support and special modes`.

### Tarea 12 · Mi espacio independiente

**Archivos:** crear `src/personal/service.js`, `src/views/personal.js`, `tests/personal.test.js`.
**Interfaces:** `saveIdealSelf(ownerId, draft) -> IdealSelfVersion`; `saveGoal(ownerId, goal)`; `addVictory(ownerId, victory)`; `saveJournalEntry(ownerId, entry)`; `buildWeeklyReview(ownerId, range, templateId)`.

- [ ] Probar creación de meta/hito/microacción/victoria/diario sin plan deportivo; editar yo ideal conserva versiones; calendario y métricas personales no dependen de sesiones ni puntos deportivos.
- [ ] Implementar D01–D08: áreas vitales, visión con imágenes/frases, plazos/prioridad, revisión semanal con plantillas, aprendizajes y adjuntos con tipo/tamaño validados y cuota visible. Proponer límite inicial configurable de 10 MiB por adjunto, etiquetado como decisión técnica revisable.
- [ ] Exportar datos/adjuntos y restaurarlos por propietario. Sin opt-in el contenido permanece local y no genera payload para nube; Home no incluye widgets personales hasta configurarlos.
- [ ] Verificar entradas vacías, texto largo, eliminación recuperable conforme a retención y cuota agotada sin pérdida del texto. Commit: `feat: add private personal development space`.

### Tarea 13 · Cuentas reales, ajustes y privacidad por categoría

**Archivos:** crear `src/accounts/auth.js`, `src/accounts/privacy.js`, `src/views/access.js`, `tests/accounts.test.js` y archivos backend definidos por el subplan de tarea 2; modificar `src/data/repository.js`, `src/app.js`, `src/navigation.js`.
**Interfaces:** `signIn(provider, credentials) -> Account`; `signOut({pendingPolicy})`; `switchAccount(accountId)`; `setPrivacy(ownerId, category, policy)`; API remota autenticada con owner derivado de la sesión, nunca confiado desde el payload.

- [ ] No empezar backend sin elegir proveedor y cerrar el subplan. Preparar pruebas de dos identidades reales de prueba: A no puede leer/escribir/exportar ni referenciar IDs privados de B, tampoco con peticiones construidas fuera de la interfaz.
- [ ] Implementar Google y correo/contraseña, verificación, recuperación, expiración y revocación; secretos y credenciales fuera del repositorio. Onboarding de material, días, objetivos y preferencias; perfil, avatar casa/gimnasio y ajustes visuales por cuenta.
- [ ] Al salir bloquear almacenes de A, eliminar datos de vistas/memoria y respuestas privadas accesibles; preservar trabajo pendiente de A separado de B. El navegador compartido no debe permitir abrir IndexedDB privado sin protección: elegir cifrado/bloqueo o borrado con recuperación protegida en el subplan; no llamar seguro a un filtro `ownerId` en UI.
- [ ] Categorías sueño/actividad/ciclo/personal independientes, locales por defecto; revocar nube detiene nuevos envíos y ofrece tratamiento explícito de la copia ya sincronizada. Biblioteca común y asignación voluntaria de rutinas requieren autorización; nunca comparten sueño ni Mi espacio por defecto.
- [ ] Probar cambio de cuenta offline, recuperación de contraseña, cierre con series pendientes y restauración ajena. Evidencia R07 y revisión de autorización antes de habilitar acceso real. Commit: `feat: add authenticated accounts and granular privacy`.

### Tarea 14 · Sincronización por registro y restauración de versiones

**Archivos:** crear `src/sync/queue.js`, `src/sync/merge.js`, `src/views/sync.js`, `tests/sync.test.js`, `tests/sync.mjs`; ampliar backend según subplan, `src/data/repository.js` y `src/data/backup.js`.
**Interfaces:** `enqueueChange(change, policy) -> SyncOperation | null`; `flushQueue(ownerId, transport) -> SyncReport`; `mergeRecord(local, remote, serverRevision) -> MergeResult`; `restoreRevision(ownerId, recordId, revisionId)`.

- [ ] Probar timeout después de aceptación remota: reenviar `operationId` produce una única escritura. Dos dispositivos editan series distintas de la misma sesión: ambas sobreviven; misma serie en conflicto conserva versión previa y permite recuperarla.
- [ ] Respetar última modificación por registro con versión coherente de servidor, no reloj cliente desnudo. Rechazar base obsoleta; registrar edición/conflicto, normalizar orden de recepción y conservar ambos candidatos si el orden real no es deducible. Nunca reemplazar sesión completa por una serie.
- [ ] Restringir cola por propietario/categoría/política vigente antes de cada envío; pruebas de revocación con operaciones ya en cola y cambio A→B. Tratamiento de borrados con tombstones evita resurrecciones en reconexión.
- [ ] Añadir A05/A06 e I05: pendiente, error, última sincronización real, versiones y copias. Verificar reconexión, token vencido, límites de cuota y servicio caído sin impedir registro local.
- [ ] Probar con dos contextos/dispositivos y backend real de prueba mediante script `test:sync` definido aquí en `package.json`; guardar evidencia R08. Commit: `feat: add idempotent record sync and revision recovery`.

### Tarea 15 · Salud manual y puente Android validado

**Archivos:** crear `src/health/records.js`, `src/health/bridge.js`, `src/views/health.js`, `tests/health.test.js`; implementar archivos nativos y pruebas definidos por el subplan Android.
**Interfaces:** `saveSleep(ownerId, record)`; `saveActivity(ownerId, record)`; `saveCycle(ownerId, record)`; `importHealthBatch(ownerId, {source, records, capturedAt, permissions}) -> HealthImportReport`.

- [ ] Probar noche parcial sin REM: fase ausente queda `null`, edición manual conserva origen y valor anterior; permisos de sueño/pasos/FC/ciclo independientes. Revocación de uno no rompe entrenamiento ni los otros módulos.
- [ ] Implementar sueño, fases, despertares, actividad (pasos/distancia/FC disponible), ciclo opcional privado, exportación y última actualización. No usar estos datos como entrada del planificador; probar igualdad de propuestas antes/después de editar sueño/ciclo.
- [ ] Ejecutar puente Android solo tras R04–R06 y subplan; web no intenta leer SDK Health Connect directamente. Transferencia local y sincronización opcional según categoría; correcciones manuales no desaparecen silenciosamente con una nueva lectura del dispositivo.
- [ ] Comprobar teléfono real con Mi Fitness y permisos revocados; registrar datos realmente presentes, nunca inferir fases/FC. Si no se demuestra conexión, entregar registro manual y conexión pendiente claramente visible.
- [ ] Probar ocultación de datos sensibles en notificaciones de pantalla bloqueada salvo opt-in explícito y categorías/horarios de avisos. Commit: `feat: add private health records and verified Android bridge` (ajustar título a registro manual si el puente sigue pendiente).

### Tarea 16 · IA complementaria opcional

**Archivos:** crear `src/integrations/ai.js`, `tests/ai.test.js`; ampliar ajustes y contratos backend solo si R12 es viable.
**Interfaces:** `requestAssistedProposal(context, adapter) -> PlanProposal`; devuelve las mismas propuestas revisables de tarea 6, nunca guarda planes directamente.

- [ ] Probar servicio caído, cuota agotada, salida malformada, ejercicio inexistente/sin vídeo y propuesta que incumple limitación: rechazar salida y mantener motor local y plan vigente. Sin consentimiento, no enviar contexto ni datos personales.
- [ ] Limitar contexto a datos necesarios autorizados; no incluir sueño, ciclo ni diario. Validar schema, ejercicios, restricciones y revisión base con reglas locales antes de mostrar propuesta.
- [ ] Si el proveedor no se valida, mantener adaptación local y función remota deshabilitada con estado explicado. Activar servicio/credenciales solo mediante flujo de configuración autorizado; sin gasto recurrente implícito.
- [ ] Verificar que aceptar/cancelar usa el mismo contrato de aprobación y que la desconexión no impide entrenar. Commit, si procede: `feat: add optional validated AI proposals`.

### Tarea 17 · Aceptación global, accesibilidad y documentación

**Archivos:** ampliar `tests/browser.mjs`, `tests/offline.mjs`, `tests/sync.mjs`; crear `docs/qa/acceptance-v1.md`; actualizar `README.md` y `docs/integrations/validation-matrix.md`.
**Interfaces:** consume entregables anteriores; produce evidencia de F01–F10, estado de requisitos y versión lista para revisión.

- [ ] Ejecutar `npm test`, `npm run build`, `npm run test:e2e`, `npm run test:offline` y `npm run test:sync` cuando exista backend validado. Esperado: exit 0; documentar escenarios que requieran dispositivo/cuenta en lugar de omitirlos como si pasaran.
- [ ] F01/F10: acceso, recuperación, onboarding, privacidad y dos cuentas sin fugas. F02/F08: Inicio → sesión, tres series, vídeo, pausa, cierre, recarga offline y reconexión sin pérdidas.
- [ ] F03/F05: comparar antes/después, cancelar, aprobar y recuperar plan. F04: mapa, comodín y resultado con señales de alarma. F06: piloto, huecos, rango completo y reimportación idempotente. F07: permisos independientes y dato real/manual. F09: yo ideal, meta, hito, victoria y revisión sin entrenamiento.
- [ ] Revisar móvil 360×800/390×844 y escritorio 1280×800/1440×900, zoom 200%, teclado, foco, controles, lector de pantalla, tablas/gráficas y contraste. Capturas con datos de prueba sin información privada.
- [ ] Documentar backup/restore/borrado/retención, instalación HTTPS, preparación offline, límites de vídeos y sincronización, costes/cuotas conocidos y fallbacks de R01–R12. No describir como completa una integración pendiente.
- [ ] Revisar diff y alcance con el usuario; desplegar solo bajo autorización de despliegue. Commit: `docs: record master v1 acceptance and operating limits`.

## 6. Matriz de cobertura del maestro

| Requisitos / pantallas / flujos | Tareas responsables |
|---|---|
| §§0–0.2: aprobación, descanso, privacidad, honestidad y procedencia | 1–2 y restricciones globales; 4–17 lo verifican por dominio. |
| §1.1; I01–I05; sistema visual §4 | 1, 8, 13, 14, 17. |
| §1.2; P01–P07, T01–T07; F02/F03/F05/F08 | 3–4, 6–8, 14, 17. |
| §1.3: motor híbrido, progresión, limitaciones y sensaciones | 2, 6, 11, 16; validación profesional previa a afirmaciones de seguridad. |
| §1.4; B01–B05, A01–A03; F06 | 2, 5, 9. |
| §1.5; E01–E05/E09; estadísticas/logros/exportación | 10, 11, 17. |
| §1.6; C01–C07; F04/F05 | 1, 6, 11. |
| §1.7; E06–E08, A04; F07 | 2, 13–15. |
| §1.7; D01–D08; F09 | 12, 13–14; integración Home solo opt-in en 8. |
| O01–O06; F01/F10; permisos y biblioteca compartida | 2, 4, 13–14. |
| A05–A07; sincronización, backups y notificaciones | 4, 8, 10, 14–15. |
| §5: entidades, integridad y métricas | Contratos §4 de este plan; tareas 3–16. |
| §6: R01–R12, privacidad y coste | 2 y sus subplanes; evidencia en 5, 8–9, 13–16. |
| §7: P0–P6 y criterios de experiencia | 1 antes del desarrollo; 17 para verificar la implementación. |
| §8: pendientes, exclusiones y futuro | Límites §2; ninguna exclusión se activa implícitamente. |
| §9: fuentes | Referencias del maestro; consultar versión oficial vigente al validar integraciones, sin afirmar aquí sus condiciones actuales. |

## 7. Estado de este plan y siguiente entrega

- Planificación, sin cambios funcionales en la app. Casillas abiertas describen trabajo futuro, no capacidades disponibles.
- Decisiones propuestas por quien redacta: evolución modular en JavaScript, IndexedDB, IDs/eventos por registro, rango técnico inicial 1–7 días y adjuntos de 10 MiB. Se pueden corregir al aprobar diseño; no se presentan como preferencias confirmadas del usuario.
- Primer resultado de ejecución: diseño completo revisable de la tarea 1 y matriz de viabilidad de la tarea 2. El orden de diseño elegido en el maestro se conserva.
- Para ejecutar después de revisión del plan: se recomienda implementación directa con `superpowers:executing-plans` por las dependencias entre persistencia, propuestas y sesión. El usuario puede elegir ejecución con subagentes y revisión por tarea; este documento por sí solo no inicia ninguna modalidad.
