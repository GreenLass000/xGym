# Revisión del diseño XGym v1

**Diseño aceptado provisionalmente por el usuario el 13/11/2026 para continuar el plan.** La auditoría completa de la interfaz del producto queda expresamente pendiente; esta aceptación no la sustituye.

[Prototipo](prototype.html) · [Especificación](../superpowers/specs/2026-11-12-actualizacion-xgym-design.md) · [61 pantallas/estados](screen-state-matrix.md).

## Cambios vigentes por indicación del usuario

- **Morado principal:** #6B3FA0 en claro y #D3B7FF en oscuro para CTA, marca, foco, activo y calendario. Se mantienen lavandas y acentos cálidos. La indicación directa prevalece sobre el rol azul sugerido anterior; maestro y planes se conservan intactos.
- **Calendario con detalle:** seleccionar una fecha conserva semana o mes visible y muestra P03 junto al calendario en escritorio o debajo en móvil. 9–15 noviembre usan el plan de muestra; los demás días muestran ausencia explícita. Descansos/omisiones no abren un entrenamiento ficticio. Flechas y Atrás restauran fecha y origen.
- **Sesión completa:** Inicio, día y ficha abren T03 con tres ejercicios identificados y sus nueve series. T02 es una vista opcional. Tren superior y piernas tienen fixtures distintos; fechas distintas no comparten series. Recolocar una sesión conserva sus mismas series en la nueva fecha y el origen de muestra.
- **Descanso modal:** completar una serie abre T04 como dialog sobre T02/T03, sin cambiar la vista ni su scroll. Tiene nombre/descripción, foco atrapado, cierre/Escape, retorno al marcador, pausa, +/-15 y límite cero. Cerrar mantiene el reloj y el indicador permite reabrirlo. No se acredita temporización en segundo plano del sistema operativo.
- **Tres conceptos personales:** D02 guarda aspiración/horizonte/versiones sin saltar; D03 guarda resultado medible, fecha, hitos y progreso sin crear victoria; D04 registra un hecho logrado en su propia línea temporal, con vínculo opcional. D01 los presenta por separado. Los tres conservan su propio estado por cuenta en memoria.

## Cómo revisar

Abrir `prototype.html` directamente o servir el repositorio por HTTP. El laboratorio inferior permite elegir61 IDs, cinco estados, claro/oscuro/wireframe y F01–F10. Seleccionar T04 en laboratorio abre un modal sobre una sesión de muestra; cerrar permite explorar la vista subyacente. El siguiente paso del recorrido es una guía y no aprueba decisiones en nombre del usuario.

Pruebas reproducibles desde la raíz:

```bash
python3 -m http.server 4176 --bind 127.0.0.1
/home/marcos/.nvm/versions/node/v24.21.0/bin/node docs/design/qa/user-visual-feedback.mjs
/home/marcos/.nvm/versions/node/v24.21.0/bin/node docs/design/qa/check-design.mjs --focused
/home/marcos/.nvm/versions/node/v24.21.0/bin/node docs/design/qa/check-contrast.mjs
/home/marcos/.nvm/versions/node/v24.21.0/bin/node docs/design/qa/check-design.mjs
```

El servidor debe estar disponible antes de los comandos de navegador. Entorno: Node24.21.0, Playwright Core1.60.0, Chromium148.0.7778.96. QA usa locale es-ES, zona Europe/Madrid, flags de idioma y entorno es_ES para que también los controles nativos de fecha se muestren en español; se conserva almacenamiento ISO. No se modificaron dependencias ni tests de producto. Todos los datos son ficticios.

## Evidencia de esta revisión

| Verificación | Evidencia y alcance |
|---|---|
| RED antes de corregir | [user-feedback-red.json](qa/user-feedback-red.json):31 checks,23 fallos y0 errores JS. Reproduce color, calendario/fecha, lista/identidades, modal, retorno y conceptos personales. |
| GREEN visual focalizado | [user-feedback-green.json](qa/user-feedback-green.json):67/67 checks y0 errores. Incluye T04 de laboratorio y encaje del modal en los cuatro tamaños; variantes de fechas/descanso/ausencia, piernas, fechas/ejercicios independientes, recolocación, flechas/Atrás, modal y tres modelos con dos cuentas. |
| Regresiones anteriores adaptadas | [fix-results.json](qa/fix-results.json):39/39 checks y0 errores. Se conserva intención de alternativas A/B/C, permisos independientes/off, zona correcta/ausencia, aislamiento, valoración e intensidad y pausa; las expectativas de T04 como ruta obligatoria se sustituyen por modal. |
| Barrido final | [results.json](qa/results.json), ejecución única:1.220 renders sin desbordes ni controles pequeños;136/138 checks. Detectó4errores de selector de foco vacío al cerrar T04 desde laboratorio. Se corrigió la guarda y se verificó después con67/67 casos focalizados, incluidos apertura/cierre/foco y límites del modal en los cuatro tamaños. No se repitió el barrido completo. [Resumen verificable por etapas](qa/verification-summary.json) y [resultado previo conservado](qa/user-feedback-full-before-focus-fix.json). |
| Contraste recalculado | [contrast.json](qa/contrast.json) y [script](qa/check-contrast.mjs):25/25 parejas≥4,5:1, mínimo5,28:1. Cubre claro, oscuro, CTA/foco/calendario, modal, vídeo y superficies personales. |

Se comprueban objetivos de botón/formulario44×44, foco visible, Tab/Enter, modal con Tab/Escape y retorno, etiquetas y ausencia de desborde horizontal. Checkbox visual22px con etiqueta clicable≥44px. Los gráficos tienen texto y huecos explícitos. Estas comprobaciones parciales no constituyen una auditoría WCAG integral ni una prueba de lector de pantalla.

## Capturas actuales

Los archivos `qa/user-calendar-{390x844,360x800,1280x800,1440x900}.png`, `user-session-*` y `user-modal-*` documentan calendario+detalle, lista completa y modal en los cuatro tamaños. Se revisaron visualmente calendario360 y mes con detalle de piernas, lista1280, modal360/390 y las tres pantallas personales390, incluido formato de fecha20/12/2026. Las capturas de modal son de ventana completa, evitando la composición artificial de un overlay dentro de una captura de página larga.

D02/D03/D04 tienen capturas propias en los cuatro tamaños: `qa/user-D02-*`, `user-D03-*` y `user-D04-*`. Además se conservan muestras guardadas [Visión](qa/user-vision.png), [Objetivo](qa/user-goal.png), [Victoria](qa/user-victory.png) y [Mes con detalle de piernas](qa/user-calendar-month-detail.png). [Modal sobre lista](qa/user-rest-modal-list.png) y [lista](qa/user-session-list.png) muestran las decisiones en contexto. Inicio, oscuro, wireframes de seis módulos y kit se refrescan con el mismo sistema visual.

En las capturas de página completa, las barras fijas aparecen a la altura de la primera ventana; durante uso normal se desplaza contenido debajo. El margen final permite alcanzar el último control. Los mensajes temporales se ocultan solo al capturar evidencia limpia, sin cambiar su comportamiento en la demo.

## Conservación y límites

Se mantienen aprobación explícita y versiones del plan, descanso sin castigo, permisos por categoría, sueño separado de la planificación y sensaciones solo estadísticas. Los vídeos pendientes no se confunden con recomendaciones activas. Se mantienen los arreglos de la revisión técnica previa; su RED histórico sigue en [red-results.json](qa/red-results.json).

- No hay cuentas, red, importaciones, vídeo, Android, IA ni sincronización reales. R01–R12 siguen sujetos a validación técnica y no se promete servicio gratuito ilimitado.
- El estado de cada cuenta, fecha, ejercicio y concepto personal vive en memoria. Navegar, pausar y simular reapertura lo conserva; recargar o cerrar realmente reinicia todo. No se escriben localStorage, sessionStorage, IndexedDB ni service workers. El historial del navegador conserva solo el contexto de navegación demo y descarta vistas de otra cuenta al volver.
- El mapa2D es simplificado; colecciones, ciertos ajustes, adjuntos y revisión semanal mantienen alcance de representación. Las versiones de visión, objetivos y victorias ahora sí tienen estado propio comprobable en memoria.
- No se hizo prueba de usabilidad humana, lector de pantalla, Android real o persistencia después de cierre. No se afirma inspección visual individual de1.220 combinaciones ni barrido completo en oscuro/wireframe.

## Aprobación humana

| Campo | Estado |
|---|---|
| Persona que aprueba | Usuario, mediante mensaje explícito del 13/11/2026 |
| Fecha / mensaje | 13/11/2026: «De momento servira, pero habra una auditoria completa de la interfaz, continua con el plan» |
| Alcance a revisar | Cambios visuales pedidos,61pantallas/estados, cuatro tamaños, F01–F10 y límites |
| Desarrollo autorizado | **Sí. Continuar desde tarea 3 mediante SDD; integración y despliegue conservan sus condiciones.** |

La conformidad es provisional para avanzar con el plan. La interfaz implementada debe superar una auditoría completa, documentada en `../qa/interface-audit-plan.md`, antes del cierre; no se declara que el diseño ni la app hayan superado esa auditoría.


## Revisión independiente · ronda2

Se reprodujeron los tres Important y el Minor en [RED de ronda2](qa/review-round-2-red.json):33checks,29fallos,0errores. T07 ahora tiene identidad propia `2026-11-09/press`, series por fecha explícita y revisión/original/nota propios. Editar ese registro no cambia hinge14 ni otro ejercicio; el retorno recupera el contexto que se estaba consultando.

La navegación guarda el snapshot saliente antes de aplicar la nueva selección. El cambio se aplica a fecha de calendario, ejercicio y apertura de sesión, con pruebas9→12→Atrás/flecha en semana y mes y retorno de sesión/ejercicio. Los vacíos D02/D03/D04 muestran respectivamente «Escribir mi visión», «Definir mi objetivo» y «Registrar una mini victoria», abriendo su propio formulario. La selección mensual tiene especificidad suficiente frente al estado de entrenamiento, y aria-pressed true/false coherente en ambos temas.

No se repite el barrido1.220 ni producto. Se ejecutan la QA afectada, los67casos visuales anteriores y las39regresiones anteriores, con contraste25/25. Los resultados anteriores focalizados se conservan antes de actualizar los actuales: [visual anterior](qa/round-2-before-user-feedback-green.json), [regresiones anteriores](qa/round-2-before-prior-regressions.json). Capturas nuevas: `round-2-historical-press9.png`, `round-2-empty-D02/D03/D04.png` y `round-2-month-selected-light/dark.png`. Resultado final: **35/35 casos de ronda 2, 67/67 visuales y 39/39 regresiones, sin errores JavaScript**. Ejecución específica: 2026-11-12T22:56:09.884Z. Contraste recalculado: 25/25 AA, mínimo 5,28:1. Se inspeccionaron visualmente el histórico Press 9, vacío de mini victoria y selección mensual. La captura de mes seleccionada anterior se refrescó; las demás capturas ajenas al hallazgo se conservaron.
