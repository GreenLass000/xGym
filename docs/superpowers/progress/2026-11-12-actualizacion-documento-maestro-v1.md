# Progreso — actualización al documento maestro v1

Plan: `docs/superpowers/plans/2026-11-12-actualizacion-documento-maestro-v1.md`.
Maestro: `docs/Documento_maestro_APP_entrenamiento_v1.md`.
Rama: `codex/maestro-v1-sdd`; base inicial `1f2e6cf`.

## Punto actual

**Entrega B en marcha: tarea 3 completada y revisada; tareas 3–7 completadas y revisadas; tarea 8 base guardada SIN revisión independiente. Parada solicitada por el usuario. Diseño aceptado provisionalmente el 13/11/2026.** Mensaje: «De momento servira, pero habra una auditoria completa de la interfaz, continua con el plan». La auditoría completa de interfaz es condición pendiente de tarea 17, no una aprobación ya concedida.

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
| Tarea 3 | Completada y revisada en6c68f1f:48/48 pruebas y build correcto. |
| Tarea 4 | Completada y revisada enafd1f50:64/64, build,9grupos IndexedDB y E2E390/1440. |
| Tarea 5 | Completada y revisada en08f3a8c:78/78, build,10grupos IndexedDB, E2E y contraste corregido. |
| Tarea 6 | Completada y revisada endc73523: algoritmo local, propuestas aprobadas, rutinas y calendario. |
| Tarea 7 | Completada y revisada enbae8d24: registro, dos vistas, descanso y corrección histórica recuperable. |
| Tarea 8 | Base implementada en4b53d70 y comprobada; revisor NO ejecutado por petición del usuario. |
| Tareas 9–17 | Pendientes. Respetar condiciones de integraciones y auditoría final. |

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

Al retomar, comprobar git status/log y no repetir trabajo ya revisado. Presentar versión corregida. Si el usuario pide cambios, aplicarlos con revisión scoped y guardar evidencia. **Aprobación provisional recibida13/11/2026 y registrada en review.md: continuar el plan.** La auditoría completa de interfaz sigue pendiente en17; no reabrir el gate de diseño para tareas ordinarias.

La biblioteca recursiva de vídeo+JSON/etiquetas se conserva para tarea5 y el motor local se implementará en6; IA opcional en16. No se han cambiado ni desarrollado esos módulos ahora.

No hay sesión Harbiz/fichero real, teléfono, proveedor probado/seleccionado ni vídeo autorizado en esta sesión. No crear subplanes ejecutables ni habilitar integraciones sin sus pruebas. No declarar toda la tarea2 ni todo el maestro completados.

Observaciones menores anteriores fuera del feedback actual: conservar foco al cambiar alternativa P05 al implementar/revisión final; aclarar antes de tarea13 la distinción entre tokens de sesión y credenciales privilegiadas en backend/README.md:13. No son nuevos hallazgos de esta revisión.

Los once archivos previos del usuario se preservaron byte a byte en el snapshot dedicado679c77b antes del código funcional. Ahora src/main.js y src/library.js tienen cambios deliberados y revisados de tarea3, con origen recuperable en ese commit. Maestro y planes se conservan. No resetear ni limpiar datos/archivos del usuario.

Verificación de cierre: 11 archivos originales comparados byte a byte con la copia inicial, sin diferencias. Los cambios desde c0e3cd3 están limitados a diseño/spec; evidencia GREEN 35/35,67/67 y39/39 confirmada en archivos, sin repetir suites.

## Reanudación del 13/11/2026

La autorización actual sustituye las notas históricas que indicaban falta de aprobación. Continuar desde tarea 3 con SDD, revisiones por tarea y progreso en disco. Auditoría completa definida en `docs/qa/interface-audit-plan.md` para el cierre17; no confundir con QA del prototipo. Snapshot dedicado de los once archivos previos antes del desarrollo, verificados byte a byte: preservación intencional, sin mezclar con commits funcionales nuevos.

## Tarea 3 cerrada / siguiente tarea 4

Commit6c68f1f, revisión task-3-review.md: cumplimiento y calidad aprobados,0Critical/Important. Se extraen mountApp/destroy y validadores opt-in de dominio/fechas; pruebas DOM ahora importan módulos reales. El cambio mínimo de biblioteca añade desmontaje/fetch inyectable sin cambiar emparejamiento/etiquetas.48/48 pruebas y build correcto. Minor de representación JS exótica se incorpora a frontera de persistencia de4.

La persistencia sigue legada hasta completar4; no afirmar migración ni cumplimiento del nuevo motor. Las reglas esfuerzo/dolor se retiran en6. Continuar SDD desde4, no repetir3 ni tareas de diseño/viabilidad ya revisadas.

## Tarea 4: revisión y correcciones en curso

Candidato43d3b88: repositorio IndexedDB transaccional, migración conservando originales, guardado asíncrono y copias con previsualización/confirmación. Evidencia del controlador:61/61 pruebas Node, build correcto, recorrido de producción390/1440 y7grupos de IndexedDB real. La cuota se simula con error dentro de una transacción real; no se ha llenado el disco.

La revisión independiente exige corregir dos casos antes de aceptar: conservar repeticiones prescritas nulas o distintas por serie al guardar preferencias, y rechazar perfiles/metadatos de copia malformados antes de sustituir datos. Fix round1/5 con implementador original en curso; tarea4 todavía abierta. Minor diferido: explicar formato de descarga de emergencia y su recuperación.

Punto de continuación: task-4-report.md y task-4-review.md en el workspace SDD. No repetir tarea3 ni iniciar5 antes de cerrar hallazgos Important. El núcleo funcional ya cambia deliberadamente desde3; las notas anteriores sobre ausencia de cambios funcionales describen únicamente la entrega del prototipo.

## Tarea 4 cerrada / siguiente tarea 5

Fixafd1f50, re-review task-4-rereview-1.md: I1/I2 ADDRESSED, cumplimiento y calidad aprobados, sin nuevos hallazgos. Conservación de prescripción por serie y validación semántica de restauración verificadas.64/64 pruebas, build20módulos,9grupos IndexedDB y E2E de producción390/1440 correctos. La observación menor sobre explicar el formato de emergencia se conserva para revisión de interfaz.

Continuar desde5 con los contratos documentados en task-4-report.md; no repetir3/4. Vídeos reales, identidad entre instalaciones y servicios externos siguen con sus límites explícitos.

## Reanudación 14/11/2026 — biblioteca en ejecución

El primer intento de5 no llegó a modificar archivos por límite de uso. Reanudado el mismo implementador desde6acb19a, sin repetir1–4. Checkpoint y evidencia en task-5-report.md. Primer bloque RED→GREEN10/10 focalizados: identidades por ID/correspondencias, fichas completas/etiquetas, candidatos pendientes, archivo sustituido invalida revisión y contratos privados. Servicios asíncronos, revisión manual y colecciones siguen en desarrollo; todavía no se declara5 terminada ni reproducción real.

## Tarea 5 cerrada / siguiente tarea 6

Commitdc2c373 más fix08f3a8c, revisión task-5-review.md y cierre task-5-rereview-1.md: cumplimiento/calidad aprobados,0Critical/Important. Catálogo por identidad explícita/correspondencia, fichas y etiquetas originales, revisión manual ligada al archivo/URL vigente, favoritos y colecciones privados. Entrenamiento enlaza por ID sin reescribir historial.78/78pruebas, build24,10grupos IndexedDB y E2E390/1440 correctos; fixCSS posterior verificado en navegador conAA6,89claro/9,16oscuro y44px.

No se ha reproducido un vídeo real autorizado (no disponible), ni se activa nuevo motor hasta6. Carpetas/enlaces/revisión descritos en README. Las colecciones conservan IDs anteriores tras asignar identidad nueva y permiten edición explícita. Próximo6; las API de integración y detalles están en task-5-report.md.

## Tarea 6 en curso

BASEfbf9e22, implementador nuevo; checkpointtask-6-report.md. Primer bloque RED7→GREEN7: planner con disponibilidad1–7, duración libre positiva, material/lugar/restricciones declaradas y vídeos validados; progresión objetiva orientativa, sin aplicar cambios ni usar resúmenes subjetivos. RED del navegador confirmado antes de integrar servicio de aprobación al almacenamiento. Aún faltan integración, interfaz, regresión y revisión independiente: no se declara el algoritmo terminado.

## Tarea 6: revisión y correcciones

Candidato3d7f42d guarda algoritmo local, propuestas/aprobación, rutinas y calendario. Evidencia:82/82 pruebas, build28,11grupos IndexedDB y E2E390/1440 correctos; posterior ajusteCSS44px comprobado320/390 con buildactualizado. La revisión task-6-review.md detecta cuatro casos fuera de esas pruebas: cambios de sesión posteriores al preview, comparación incompleta de dosis/rango, dosis reiniciadas al renombrar rutina y guardado de otra semana tras navegar.

Corrección1/5 con el implementador original en marcha. Tarea6 no está cerrada; no comenzar7 hasta resolverImportant con re-review. Punto de recuperación: task-6-report.md/task-6-review.md/progress.md en workspaceSDD.

## Tarea 6 cerrada / siguiente tarea 7

Candidato3d7f42d y fixdc73523, cierre task-6-rereview-1.md: I1–I4ADDRESSED, cumplimiento y calidad aprobados,0Critical/Important. Algoritmo local usa vídeos validados y datos objetivos, genera propuestas que requieren aprobación, conserva realizados y rechaza contextos desactualizados. Rutinas y calendario mantienen identidad, dosis y semana elegida. Comparación antes/después incluye prescripción y rango real.

Evidencia inicial82/82+build28+11grupos IndexedDB+E2E390/1440; fix posterior37focales+build28+11grupos incluidos rechazo real tras registrar32kg y UIrealpreview/approve/28kg/reopen. No se afirma nuevoE2Eglobaldespuésfix. Reglas orientativas/revisables, sin validación clínica ni vídeos reales disponibles. APIs para7 en task-6-report.md, con presentation/readWeek/workoutContext y guards de estado vigente. Continuar7, no repetir6.

## Tarea 7: revisión y correcciones en curso

Candidato5775cf3: series canónicas, lista/protagonista, descanso modal recuperable, cierre idempotente y editor histórico con versión anterior.109/109 pruebas, build32, almacenamiento/navegador reales y E2E390/1440 correctos. La revisión independiente task-7-review.md reproduce dos casos no cubiertos: vaciar una medición puede reponer el valor prescrito al marcarla y un retroceso entre ticks puede aumentar descanso sin revisión.

Fix1/5 del implementador original en curso; no se declara7 cerrada ni comienza8. Recuperación en task-7-report.md/task-7-review.md/progress.md y controller-resume.md del workspaceSDD. Androidfísico/mediosreales/auditoría17 siguen pendientes explícitos.

## Tarea 7 cerrada / siguiente tarea 8

Candidato5775cf3 y fixbae8d24, re-review task-7-rereview-1.md: I1/I2ADDRESSED, cumplimiento y calidad aprobados. Se conservan null/0 y el descanso detecta retrocesos con pausa/aviso durable sin escrituras periódicas. Lista/protagonista mantienen IDs, T07 corrige/recupera sesión histórica, cierre idempotente sin modificar futuros.

Evidencia inicial109/109+build32+IndexedDBreal+E2E390/1440; fix posterior47focales+build32+nativeinclnull/vistas/reopen/actualyreloj/únicoevento/seriesintactas. No se afirmaE2Eglobalpostfix. Androidfísico/mediosreales/auditoría17pendientes explícitos; Minorformateohistórico conservado para revisiónfinal. Continúa8 con APIsactualizadas de task-7-report.md.

## Tarea 8 en curso

BASE051fbd0, reporte task-8-report.md. Navegación/layout por propietario y Home por fecha civil integrados en la cola compartida; primerGREEN13/13focal. REDoffline real contra versión anterior confirmado por falta de preparación anunciada. Temas, caché versionada generada desde build y QA4tamaños siguen en desarrollo; todavía no se afirma recargaoffline aprobada ni cierre8.

## PARADA — tarea 8 base guardada, sin revisor

Última instrucción del usuario: terminar la base de8 y parar **sin ejecutar al revisor**. Cumplida: no se ha iniciado9 ni se ha despachado revisión independiente8. La implementación no se marca revisada ni como aceptación global.

Commitbase **4b53d70**, rango de implementación **051fbd0..4b53d70**,27archivos. Incluye Inicio por fecha local/configurable, favoritos/widgets/búsqueda por propietario, temas morados claro/oscuro coherentes y shell offline con precache generado/versionado, estado honesto y activación segura. Ayuda de copia de emergencia aclara incompatibilidad con restaurador canónico (Minor4M1 implementado, pendiente evaluar en review8).

Verificación básica guardada:123/123suite inicial; focales posteriores9/9foco y44/44sidebar/nav/UI, buildfinal38módulos. IndexedDB real con preferencias/owner/cola/reapertura correcto. Offline final y E2E390/1440 correctos, incluidos serie0kg9reps y descanso pausado conservados tras desconexión/recarga/reconexión. QAfinal360×800,390×844,1280×800,1440×900 en claro/oscuro correcta; capturas estables en test-results/task8. No se repitió suite123 tras cambios focales ni se declara auditoríaAAglobal17.

**Para continuar otro día:** leer primero `.superpowers/sdd/2026-11-12-actualizacion-documento-maestro-v1/controller-resume.md` y `progress.md`; implementación/APIs9–12/evidencia/límites en `task-8-report.md`, requisitos en `task-8-brief.md`. Salvo nueva instrucción, queda revisar8 y resolver sus hallazgos antes de9. No repetir3–7. Vídeosreales, Androidfísico, proveedor/backend, pilotoHarbiz real y auditoría completa17 conservan los límites documentados.

## Tarea 8 cerrada y revisada · 27/11/2026

El usuario reanudó el plan maestro. El revisor independiente reprodujo cinco hallazgos importantes en el candidato `4b53d70`. Las correcciones `6187eb2` y `2c2daa5` mantienen 4–5 favoritos confirmados, permiten buscar datos locales cuando el catálogo falla, restauran el foco de los históricos, preservan la caché activa si una actualización falla y rechazan preferencias malformadas antes de restaurar una copia. La segunda revisión aprobó cumplimiento y calidad sin hallazgos importantes abiertos.

Verificación del candidato final: 131 pruebas, build de 38 módulos, IndexedDB real, E2E de producción a 390 y 1440 px y recarga offline. Pruebas focales reproducen la actualización abortada y el retorno de foco. La presentación de sesiones omitidas en Inicio se difiere a la auditoría final. La instalación en Android físico y la auditoría integral de accesibilidad siguen pendientes.

Siguiente tarea: importación Harbiz trazable. Se inspeccionó solo la estructura de ficheros históricos locales. Las fechas civiles, la cobertura y el piloto de una semana quedan por validar.

## Tarea 9 cerrada y revisada · 27/11/2026

Implementación `2019d91` y correcciones `b76ef5a`, `42ffc3e` y `b1ba31b`. Sol aprobó la revisión técnica final. Pasaron 174 pruebas, build de 44 módulos, Chromium de importación y almacenamiento, E2E 390/1440 y recarga offline después de integrar. La importación conserva el origen, las revisiones y la cobertura y mantiene el historial de Harbiz fuera del plan activo.

Piloto de 13 registros y siete días contrastado con la agenda. El titular aprobó la ampliación al intervalo 01/10/2025–31/10/2026. Se importaron 369 originales, 212 entrenamientos completados y 4.764 series en una base aislada. La cobertura explicita 396 fechas, incluidas 105 sin evidencia. La reapertura y la previsualización de copia pasaron. El informe agregado queda en `docs/integrations/harbiz-pilot-report.md`; los datos privados siguen fuera del repositorio.

Siguiente tarea: estadísticas, informes y motivación configurable. Usar solo sesiones y series vigentes. Los pesos sin unidad pueden consultarse en su fuente, pero no cuentan como kg ni como volumen cero.

## Tarea 10 cerrada y revisada · 27/11/2026

Implementación `b944f4a` y correcciones hasta `2540d4c`. Sol aprobó la revisión final. Progreso usa las series vigentes, distingue orígenes y ausencias, ofrece filtros y mapas por periodo, exporta CSV/JSON y guarda opciones de motivación independientes. Pasaron 219 pruebas, build y comprobaciones de Chromium para reapertura, catálogo no disponible y exportación. La muestra importada conserva 212 sesiones y 4.522 series realizadas, con volumen en kg desconocido.

Pendientes menores: el mapa esquemático mantiene como texto las zonas sin correspondencia, se difiere el extremo semanal del año 9999 y los planes locales antiguos preservan sus IDs aunque un alias posterior pudiera permitir una comparación. La auditoría visual completa sigue en la tarea 17. Siguiente tarea: mapa corporal y modos especiales.

## Tarea 11 cerrada y revisada · 28/11/2026

Implementación `1b86e10` y correcciones hasta `465d55f`. Sol aprobó la revisión final. El mapa corporal y su alternativa accesible guardan molestias y resultados localmente. Los modos especiales muestran el cambio y requieren aprobación explícita. Volver conserva fechas ajenas al modo y sesiones realizadas. La ficha consulta el catálogo y mantiene el vídeo revisado para el contexto. Pasaron 258 pruebas, build y flujos Chromium/IndexedDB de aprobación, vuelta y reproducción.

La alarma se basa en el marcado del usuario. La revisión clínica y la validación de medios reales siguen pendientes. Si dos actualizaciones idénticas del catálogo coinciden, la ficha puede pedir reabrir para consultar un vídeo disponible. Siguiente tarea: Mi espacio independiente.

## Tarea 12 cerrada y revisada · 28/11/2026

Implementación `52b38ee` y correcciones hasta `98bf99c`. Sol aprobó la revisión final. Mi espacio separa visión, objetivos, mini victorias y diario. Incluye versiones, calendario personal, revisiones semanales, estadísticas por área y adjuntos locales. El guardado y la restauración conservan los borradores en los casos verificados. El límite inicial por adjunto es de 10 MiB y opera sobre nuevas incorporaciones. La eliminación permanece recuperable sin caducidad automática por ahora.

Pasaron 287 pruebas, la compilación, los recorridos completos en Chromium/IndexedDB y producción sin conexión. La cobertura incluye persistencia, copias y restauración, bloqueo de escrituras ante una proyección ausente y formularios editados durante guardados asíncronos. El PDF sintético superó la comprobación de formato. El relleno de las referencias cruzadas del PDF queda fuera del chequeo de espacios del código.

## Decisión anterior · Validación de cuentas remotas

El usuario eligió «Dejar cuentas pendientes». Se conserva la prueba de viabilidad con Supabase CLI 3.4.0, dos usuarios sintéticos, confirmación y recuperación de correo en Mailpit, revocación del token de renovación y aislamiento por propietario en una tabla temporal. La prueba utilizó servicios locales y estos se detuvieron al terminar. El acceso real con Google y la validación del entorno autorizado siguen pendientes. La tarea 13 y sus dependientes conservan el orden del maestro. La auditoría global sigue prevista para la tarea 17.

## Reanudación · Entrega local del 28/11/2026

El usuario pidió implementar cuentas locales y completar el trabajo interrumpido. El código quedó integrado en `codex/maestro-v1-sdd`. Las cuentas nuevas guardan sus datos en una bóveda cifrada por contraseña. El selector conserva el acceso al espacio anterior y el bloqueo espera los guardados pendientes. Una edición obsoleta de otra pestaña deja el formulario disponible para revisar o descartar el cambio.

La aplicación recupera revisiones de una sola serie sin alterar el resto de la sesión. Salud permite registrar y descargar datos manuales con permisos por categoría. La revisión de interfaz en Chromium cubrió 96 combinaciones de pantalla, tamaño y tema. El [registro de verificación](../../qa/acceptance-local.md) recoge comandos, resultados y límites.

El límite de uso de agentes interrumpió una revisión y dejó una corrección en un árbol de trabajo. Se recuperó la corrección y se añadió un recorrido de dos pestañas para comprobarla. Para continuar el maestro quedan pendientes la autenticación remota y Google, la sincronización entre dispositivos, Health Connect en Android, la IA remota y la auditoría integral de interfaz y accesibilidad. La importación privada de Harbiz queda en el punto ya documentado.

## Tarea 17 · Aceptación local en curso · 29/11/2026

Se ejecutaron en paralelo la comprobación de dependencias de cuentas y sincronización, la auditoría de interfaz y la actualización de la matriz R01–R12. El ensayo de Supabase local sigue siendo la evidencia disponible. La validación de Google, correo y sincronización espera un proyecto de pruebas autorizado. El puente Android espera un teléfono con Mi Fitness y permisos comprobables. El planificador local sigue disponible y la asistencia remota permanece desactivada.

La auditoría midió controles por debajo de 44 × 44 px en Semana, Entrenar y Buscar. Se corrigió el tamaño y se verificó en siete anchos. Se añadió una prueba de zoom real al 200% y se ampliaron los recorridos de entrenamiento a tres series desde Inicio y sin conexión. La revisión de diálogo y tabla tiene evidencia reproducible. La cobertura de los 61 IDs y la validación con lector de pantalla siguen parciales. [Aceptación v1](../../qa/acceptance-v1.md)

## Cierre del alcance simulado de las tareas 13–17

El usuario pidió simular las integraciones pendientes. Se añadieron pruebas de contrato para cuentas, sincronización, Health Connect, IA y privacidad de notificaciones. Se reprodujeron vídeos generados en la biblioteca real y se comprobó su comportamiento ante fallo de red y sustitución del archivo. El prototipo recorrió los 61 IDs en sus cinco estados. Chromium verificó además foco, teclado, semántica de tabla, etiquetas y una región de estado en la aplicación local. [Registro de simulación](../../qa/acceptance-simulation.md)

Las pruebas con servicios reales, Android físico, medios del titular y una persona con lector de pantalla conservan sus requisitos externos. Los simuladores quedan en las pruebas y la aplicación de producción mantiene su alcance local.
