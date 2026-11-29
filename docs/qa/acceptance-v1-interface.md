# Tarea 17 · evidencia local de interfaz

Auditoría parcial, no aceptación global. Chromium de Playwright, aplicación Vite local en puerto aislado, revisión sobre `15bac22`, 29/11/2026. Datos sintéticos `tests/fixtures/legacy.js`, almacenamiento aislado por contexto; no se usaron datos privados. La matriz de diseño contiene 61 IDs y cinco estados seleccionables por ID: esta evidencia no convierte esos 305 escenarios de diseño en pruebas de producción. El barrido anterior y sus límites están en [acceptance-local.md](acceptance-local.md); el criterio completo está en [interface-audit-plan.md](interface-audit-plan.md).

## Hallazgo abierto: tamaños de control

El plan exige controles de al menos 44 × 44 CSS px. En Chromium, con fixture sintético y tema claro u oscuro:

1. A 360 × 800 abrir **Mi semana**. Los primeros botones de día miden aproximadamente 38,84 × 90 px; a 390 × 844 miden aproximadamente 43,14 × 90 px. Medición: `getBoundingClientRect()` sobre `.day-tile`.
2. Abrir **Entrenar**: **Reanudar** mide 83,19 × 40,19 px y **Adaptar** 93,69 × 42,19 px a ambos tamaños móviles. En escritorio **Reanudar** mide 93,19 × 43 px.
3. En **Más y buscar**, **Buscar** mide 81,58 × 43,59 px en los tamaños probados.

Resultado: incumplimiento del umbral explícito del plan. Corregir y repetir las mediciones; no se declara cerrado. Las diferencias de redondeo cercanas a 44 px no se han tratado como fallos adicionales. No se ha medido el área interactiva efectiva ampliada mediante otros mecanismos ni el conjunto completo de controles.

## Evidencia nueva y límites

| Escenario | Observado | Alcance |
| --- | --- | --- |
| Reflujo en cuatro tamaños y dos temas | En 360×800, 390×844, 1280×800 y 1440×900, claro y oscuro, Mi semana, Entrenar, Progreso y Más no desbordaron horizontalmente el documento (`documentElement.scrollWidth <= innerWidth`). Se navegó con botones y fixture sintético. | Comprobación geométrica automática de esas cuatro vistas, no inspección visual exhaustiva ni garantía de ausencia de contenido recortado dentro de contenedores. Capturas sintéticas de Progreso a 360 px examinadas; la tabla requiere desplazamiento horizontal. |
| Aproximación de reflujo a 200% | A 640×400, claro y oscuro, las mismas cuatro vistas no desbordaron el documento. Equivale al espacio CSS disponible de 1280×800 al 200%, pero **no** prueba zoom real del navegador, tamaño de texto ni todos los efectos del zoom. | Pendiente prueba de zoom de página real. Cinco pulsaciones Ctrl+Plus en Chromium automatizado sin interfaz y Ctrl+Equal en Chromium con ventana bajo Xvfb no cambiaron `innerWidth` ni `devicePixelRatio`; no se cuentan como zoom. |
| Descanso T04 | En 1280×800, marcar una serie abrió el diálogo; foco inicial en botón «Cerrar», 12 pulsaciones Tab permanecieron dentro del diálogo, Escape lo cerró y devolvió foco al botón de la serie. | Comprobación automática de un recorrido; no cubre Shift+Tab, scroll, reapertura, pausa y ajustes en esta ejecución ni todos los tamaños. El recorrido previo de `tests/browser.mjs` cubre otras acciones, sujeto a ejecución independiente. |
| Progreso E01/E02 | Con fixture, la tabla «Actividad por semana» presenta intervalo, series, volumen, estado y origen; la lista textual identifica zonas y series. El árbol AX de Chromium expuso `table`, `row` y celdas con valores. A 360 px la tabla tiene `clientWidth=320`, `scrollWidth=455`; Tab llega a ella y ArrowRight desplazó `scrollLeft` a 40. | Árbol AX y teclado de Chromium, no equivalen a lectura humana con lector de pantalla ni verifican todos los gráficos/estados. |
| Nombres | En 1280×800 se inspeccionaron automáticamente controles visibles de Inicio, Mi semana, Entrenar, Progreso y Más buscando ausencia de texto, etiqueta o título; no se encontraron candidatos vacíos con esa heurística. | No garantiza nombres accesibles correctos, relaciones de etiquetas, anuncios, contraste, ni foco visible. |
| Tecnología de asistencia | Hay ejecutables Orca y espeak-ng en el sistema, pero no se ha realizado una sesión humana de lector de pantalla ni se capturó una locución Orca verificable. | Pendiente validación real con tecnología de asistencia; el árbol AX no se presenta como sustituto. |

No se midieron contraste AA por componente/estado/tema, textos largos, todos los controles, errores y anuncios de guardado. Las capturas generadas en `/tmp/xgym-progress-{light,dark}.png` son temporales, no artefactos versionados.

## Estado de los 61 IDs

«Muestra» significa únicamente las observaciones concretas de la tabla anterior, no todos los estados o requisitos del ID. «Pendiente» significa que esta revisión no aporta evidencia suficiente para ese ID; no afirma que la función no exista. Las integraciones remotas, Android físico y tecnología de asistencia humana requieren verificación en sus entornos reales.

| IDs | Estado de esta revisión |
| --- | --- |
| I04, P01, T03, T04, E01, E02 | Muestra local parcial, según escenarios concretos anteriores. I04 incluye Más y buscar, no todas las variantes de resultados. |
| O01, O02, O03, O04, O05, O06 | Pendiente. Acceso remoto/recuperación y transferencia de bóveda requieren integración real; no inferirlas del acceso local. |
| I01, I02, I03, I05 | Pendiente. Sincronización remota y cola requieren servidor. |
| P02, P03, P04, P05, P06, P07 | Pendiente. |
| T01, T02, T05, T06, T07 | Pendiente en esta revisión. |
| B01, B02, B03, B04, B05 | Pendiente; validación remota de vídeo no acreditada. |
| C01, C02, C03, C04, C05, C06, C07 | Pendiente. |
| E03, E04, E05, E06, E07, E08, E09 | Pendiente. Salud manual local no acredita Health Connect ni permisos de Android físico. |
| D01, D02, D03, D04, D05, D06, D07, D08 | Pendiente. |
| A01, A02, A03, A04, A05, A06, A07 | Pendiente; Harbiz, conexión Android y sincronización requieren sus integraciones reales. |

Tampoco se han completado aquí F01–F10, sus variantes, ni la revisión visual y de teclado integral. Las pruebas previas pueden aportar evidencia adicional pero no sustituyen la auditoría de cada estado exigida para el cierre.
