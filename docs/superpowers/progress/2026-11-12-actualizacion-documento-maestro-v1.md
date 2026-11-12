# Progreso — documento maestro v1

Plan: `docs/superpowers/plans/2026-11-12-actualizacion-documento-maestro-v1.md`.
Maestro: `docs/Documento_maestro_APP_entrenamiento_v1.md`.
Rama: `codex/maestro-v1-sdd`; base anterior al trabajo: `1f2e6cf`.

## Estado actual

**Entrega A; diseño técnicamente revisado, aprobación visual del usuario PENDIENTE.** No se ha iniciado la tarea 3 ni el desarrollo funcional. La petición de ejecutar el plan y las consultas de estado no equivalen a aprobación visual. El usuario eligió «Revisar el diseño antes de continuar». Falta recibir comentarios o aprobación visual explícita; no iniciar la tarea 3.

| Parte | Estado |
|---|---|
| P0 Inventario | Entregables guardados: 61 IDs y cinco estados por ID. |
| P1 Wireframes móviles | Guardados en dos tamaños. |
| P2 Diseño móvil | Claro, oscuro, kit y avatar guardados. |
| P3 Escritorio | Diseños 1280×800 y 1440×900 guardados. |
| P4 Prototipo | 61 rutas, F01–F10 y variantes en memoria, datos ficticios rotulados. |
| P5 QA/revisión técnica | 4 Important y 2 Minor corregidos; re-review spec ✅ y calidad aprobada. Un Minor de foco diferido. |
| P6 Entrega predesarrollo | Lista para presentar; aprobación visual explícita pendiente. |
| Tarea 2 Viabilidad | Entrega documental revisada en `c6d6d9d`, sin bloqueantes. Tarea global pendiente de pruebas privadas/proveedor/dispositivo. |
| Tareas 3–17 | Pendientes; respetar condiciones de diseño y proveedor/dispositivo. |

## Artefactos y commits

- Prototipo: `docs/design/prototype.html` (abrible en navegador, separado de la app).
- Especificación: `docs/superpowers/specs/2026-11-12-actualizacion-xgym-design.md`.
- Matriz: `docs/design/screen-state-matrix.md`; QA: `docs/design/review.md`, `docs/design/qa/`.
- `5bee4e5`: primer checkpoint de seguimiento.
- `7c6e3f9`: diseño inicial y evidencia.
- `eb104bb`: correcciones revisadas de propuestas, privacidad, zonas, cuentas, pausa e historial.
- `c6d6d9d`: matriz de viabilidad y contratos backend/Android, revisados sin bloqueantes.

## Verificaciones y límites

Base de producto: 32/32 pruebas, build y E2E online 390/1440 correctos usando Node24.21.0. Recarga offline de la app existente falla con `net::ERR_INTERNET_DISCONNECTED`; R09 no aprobado. No se han cambiado estos comportamientos de la app.

Prototipo: RED focalizado 40 checks / 28 fallos → GREEN 40/40; final 85/85 checks y 1.220 renders, cero errores JS/desbordes/controles menores de 44 px en el alcance automatizado. 21 pares de contraste de tokens pasan AA; no equivale a auditoría integral WCAG. Persistencia/cierre real/autenticación/importación/nube/Android/vídeo reales no implementados en el prototipo.

Observaciones menores diferidas, no bloqueantes del prototipo/documentación:

- P05 debe conservar foco de teclado al cambiar alternativa; atender al implementar o en revisión final.
- Antes de tarea 13, aclarar `backend/README.md:13`: se prohíben credenciales y tokens privilegiados en cliente; los tokens de sesión del usuario se gestionarán por mecanismo seguro elegido, nunca URL/logs/Git. La redacción actual es demasiado amplia.

Cambios previos del usuario preservados y respaldados; 11 archivos cotejados byte a byte sin diferencias. No están incluidos en commits nuevos. Maestro y planes anteriores se conservan sin modificación.

## Recuperación

Registro detallado: `.superpowers/sdd/2026-11-12-actualizacion-documento-maestro-v1/progress.md`. Misma carpeta contiene briefs, informes, paquetes diff, investigación pública, copia de originales y resultados de preservación. Es scratch ignorado por git; este documento conserva el mapa versionado.

Al retomar: leer este archivo y el ledger, comprobar `git status` y `git log`, no volver a despachar tareas ya revisadas. Presentar diseño y recoger comentarios: el usuario eligió revisarlo antes de continuar. Si pide cambios, corregir y revisar el diseño. Registrar mensaje/fecha/alcance de aprobación antes de tarea 3. La entrega documental de tarea 2 ya está revisada; no repetirla. No crear subplanes ejecutables de backend/Android sin evidencia previa.

Las consultas del usuario sobre algoritmo, biblioteca vídeo+JSON y fases se respondieron sin cambiar alcance: motor local en tarea 6, biblioteca recursiva preservada en 5, IA opcional 16. No hubo aprobación visual.

## Viabilidad y condiciones externas

Matriz: `docs/integrations/validation-matrix.md`; contratos: `backend/README.md`, `android/README.md`. No hay acceso Harbiz ni fichero real, teléfono ni proyecto/proveedor verificado ni vídeo autorizado en esta sesión. No se han creado subplanes ejecutables prematuros ni habilitado integraciones. Estas carencias no son validaciones aprobadas.

El núcleo local puede seguir tras aprobación visual conforme al plan; backend/Android y las pruebas reales deben cumplir sus propias condiciones. No describir todo el maestro como implementado ni toda la tarea 2 como completada.
