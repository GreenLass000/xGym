# Progreso — actualización al documento maestro v1

Plan: `docs/superpowers/plans/2026-11-12-actualizacion-documento-maestro-v1.md`.
Maestro: `docs/Documento_maestro_APP_entrenamiento_v1.md`.
Rama: `codex/maestro-v1-sdd`; base inicial `1f2e6cf`.

## Punto actual

**Continuación autorizada el 13/11/2026: diseño aceptado provisionalmente; comienza tarea 3.** Mensaje: «De momento servira, pero habra una auditoria completa de la interfaz, continua con el plan». La auditoría completa de interfaz es condición pendiente de tarea 17, no una aprobación ya concedida.

| Parte | Estado |
|---|---|
| P0 Inventario | 61 IDs y cinco estados por pantalla guardados. |
| P1 Wireframes | Móvil 390×844 y 360×800 guardados. |
| P2 Diseño móvil | Morado principal confirmado por usuario, claro/oscuro, kit y avatar actualizados. |
| P3 Escritorio | 1280×800 y 1440×900 guardados. |
| P4 Prototipo | Calendario, sesiones, modal y Mi espacio corregidos; F01–F10 representados en memoria. |
| P5 QA y revisión técnica | Revisión del feedback cerrada sin hallazgos abiertos en su alcance; head de diseño `822035b`. |
| P6 Entrega predesarrollo | Aceptación provisional recibida el13/11/2026; auditoría final pendiente. |
| Tarea 2 Viabilidad | Documentación revisada en `c6d6d9d`. Tarea global pendiente de pruebas reales/proveedor/dispositivo. |
| Tarea 3 | En ejecución: extracción de arranque y contratos de dominio. |
| Tareas 4–17 | Pendientes. Respetar condiciones de integraciones y auditoría final. |

## Correcciones visuales confirmadas

- Morado como color principal en ambos temas; azul como máximo secundario. Esta indicación directa prevalece sobre la propuesta cromática anterior; maestro y plan originales se preservan.
- Seleccionar un día mantiene calendario semanal/mensual y detalle con fecha correcta; enumera todos los ejercicios previstos antes de abrir la sesión. Distingue descanso, omisión y falta de datos.
- Entrenamiento completo en lista por defecto; vista individual opcional. Ejercicios y días tienen registros independientes, y las flechas/Atrás recuperan fecha, ejercicio y origen correctos. Recolocar una sesión conserva sus series.
- Descanso en modal sobre la sesión, con pausa, ajustes, Escape, foco, cierre y reapertura sin perder registro o posición.
- Mi visión: aspiración a largo plazo y versiones. Objetivo: resultado concreto con criterio, plazo, hitos y microacciones. Mini victoria: hecho logrado con fecha/categoría y vínculo opcional a objetivo. Formularios, datos, acciones y estados vacíos propios por cuenta.
- Editor histórico vinculado a su entidad visible: corregir Press del 9 no altera Peso muerto del 14. Selección mensual distinguible visualmente y mediante ARIA.

## Evidencia vigente y límites

- `docs/design/qa/review-round-2-green.json`: **35/35** comprobaciones de los hallazgos de revisión, cero fallos/errores.
- `docs/design/qa/user-feedback-green.json`: **67/67** comprobaciones de la revisión visual, cero fallos/errores.
- `docs/design/qa/fix-results.json`: **39/39** regresiones focalizadas, cero fallos/errores.
- `docs/design/qa/contrast.json`: **25/25** parejas AA, mínimo **5,28:1**. No equivale a auditoría integral WCAG.
- Un único barrido de **1.220** combinaciones verificó geometría sin desbordes ni controles menores de44px; terminó136/138 por cuatro errores de foco al cerrar T04 desde laboratorio. Se conservó ese resultado, se corrigió la causa y se verificaron después los casos afectados en cuatro tamaños. **No se repitió el barrido general ni se afirma una segunda pasada completa.** `verification-summary.json` explica ambas etapas y la ronda posterior.
- Base de producto comprobada anteriormente:32/32 pruebas, build y E2E online correctos con Node24.21.0. Recarga offline de la app existente falla; R09 sigue pendiente. No se repitieron suites de producto al cambiar solo diseño/documentación.

El prototipo es una demo en memoria: cerrar/recargar reinicia. No acredita persistencia, cuentas reales, sincronización, importación, vídeo real, Android o IA. No se ha cambiado el comportamiento funcional de la app. Capturas/fechas usan español y Europe/Madrid.

## Artefactos

- `docs/design/prototype.html`: abrir directamente en navegador o servir el repositorio por HTTP.
- `docs/design/review.md`: capturas, pruebas, incidencias y aprobación pendiente.
- `docs/design/screen-state-matrix.md`: pantallas/estados y recorridos.
- `docs/superpowers/specs/2026-11-12-actualizacion-xgym-design.md`: especificación actualizada.
- `docs/integrations/validation-matrix.md`, `backend/README.md`, `android/README.md`: viabilidad y contratos propuestos.

## Commits principales

- `5bee4e5`: primer checkpoint.
- `7c6e3f9`: diseño inicial y QA.
- `eb104bb`: correcciones iniciales de propuestas, privacidad y cuentas.
- `c6d6d9d`: viabilidad documental y contratos.
- `c0e3cd3`: entrega inicial para revisión visual.
- `71a8520`: feedback visual del usuario (morado/calendario/lista/modal/Mi espacio).
- `822035b`: identidad histórica, retorno de fecha, vacíos personales y selección mensual; revisión técnica PASS.

## Pendientes y recuperación

Registro detallado y artefactos de coordinación: `.superpowers/sdd/2026-11-12-actualizacion-documento-maestro-v1/`. Leer primero `progress.md`. Brief literal de feedback: `user-visual-feedback-brief.md`; implementación y fix: `user-visual-feedback-report.md`; revisión inicial: `user-visual-feedback-review.md`; cierre técnico: `user-visual-feedback-rereview-2.md`. Hay backups del trabajo previo y paquetes diff. Este workspace es scratch ignorado; el documento actual conserva el mapa versionado.

Al retomar, comprobar git status/log y no repetir trabajo ya revisado. Presentar versión corregida. Si el usuario pide cambios, aplicarlos con revisión scoped y guardar evidencia. **Solo si aprueba explícitamente, registrar mensaje/fecha/alcance en review.md y ledger, y después iniciar tarea3 con SDD.** Todavía no se ha concedido esa aprobación.

La biblioteca recursiva de vídeo+JSON/etiquetas se conserva para tarea5 y el motor local se implementará en6; IA opcional en16. No se han cambiado ni desarrollado esos módulos ahora.

No hay sesión Harbiz/fichero real, teléfono, proveedor probado/seleccionado ni vídeo autorizado en esta sesión. No crear subplanes ejecutables ni habilitar integraciones sin sus pruebas. No declarar toda la tarea2 ni todo el maestro completados.

Observaciones menores anteriores fuera del feedback actual: conservar foco al cambiar alternativa P05 al implementar/revisión final; aclarar antes de tarea13 la distinción entre tokens de sesión y credenciales privilegiadas en backend/README.md:13. No son nuevos hallazgos de esta revisión.

Los cambios previos del usuario siguen fuera de los commits nuevos y se conservan con copia; maestro, planes, biblioteca y archivos de producto no se han sustituido. No resetear ni limpiar la base sucia.

Verificación de cierre: 11 archivos originales comparados byte a byte con la copia inicial, sin diferencias. Los cambios desde c0e3cd3 están limitados a diseño/spec; evidencia GREEN 35/35,67/67 y39/39 confirmada en archivos, sin repetir suites.

## Reanudación del 13/11/2026

La autorización actual sustituye las notas históricas que indicaban falta de aprobación. Continuar desde tarea 3 con SDD, revisiones por tarea y progreso en disco. Auditoría completa definida en `docs/qa/interface-audit-plan.md` para el cierre17; no confundir con QA del prototipo. Snapshot dedicado de los once archivos previos antes del desarrollo, verificados byte a byte: preservación intencional, sin mezclar con commits funcionales nuevos.
