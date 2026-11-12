# XGym v1 · Diseño para revisión, P0–P6

**12 de noviembre de 2026. Estado: diseño propuesto; aprobación del usuario PENDIENTE.** Esta entrega permite revisar la experiencia antes de decidir su implementación. No inicia desarrollo de la aplicación ni acredita integraciones operativas.

Autoridad: [Documento maestro v1](../../Documento_maestro_APP_entrenamiento_v1.md), especialmente §§2, 3, 4 y 7. Inventario: **61 pantallas**, con 61 IDs únicos conservados. Prototipo independiente: [abrir diseño](../../design/prototype.html). [Matriz de estados](../../design/screen-state-matrix.md). [QA, incidencias y aprobación](../../design/review.md).

## Alcance de esta entrega

P0: inventario, arquitectura y tokens. P1: representación wireframe navegable seleccionable para todos los IDs, con referencias 390×844 y 360×800. P2: componentes, avatar original SVG, claro/oscuro y excepciones. P3: escritorio responsive 1280×800 y 1440×900, con navegación lateral, contenido en columnas y registro junto al vídeo. P4: diez recorridos conectados, decisiones y ramas. P5: controles de navegador y revisión visual documentados. P6: contratos de diseño y pendientes para el siguiente trabajo. **La fase de aprobación P5 sigue abierta.**

Los datos de Alex y Sam son ficticios. Se guardan exclusivamente en memoria durante la pestaña; no se escriben localStorage, sessionStorage, IndexedDB, cookies ni service workers. No se consulta ni modifica el almacenamiento de la aplicación. Los flujos de Google, correo, importación, vídeo, Health Connect, nube y persistencia son simulaciones explícitas. Las exportaciones descargan únicamente muestras ficticias.

El laboratorio del pie permite seleccionar cualquier pantalla, contenido/vacío/carga/error/sin Internet, claro/oscuro/wireframe y F01–F10. Un enlace `prototype.html#O06` abre directamente un ID. El botón de recorrido siguiente sirve de guía de revisión; las acciones internas permiten completar las decisiones de cada flujo. No sustituye la aprobación explícita de propuestas.

## Inventario real: conservar, sustituir, ampliar

Se inspeccionaron `src/main.js`, `src/style.css`, la especificación anterior de 29 octubre y la existencia de `src/library.js`. Estos archivos y el trabajo local ajeno permanecen intactos. El diagnóstico técnico compartido confirma que el service worker existente no cachea recursos para offline; la persistencia y el aislamiento de cuentas deben probarse en producto por separado.

| Pieza existente | Tratamiento de diseño | Motivo y límite |
|---|---|---|
| Vite + JavaScript, sin framework | Conservar como base existente; elección del stack final pendiente | El maestro §5 no cierra stack. El prototipo HTML no obliga a migrar ni aprueba backend. |
| Portada / semana y siete días | Conservar jerarquía; ampliar I01, P01–P03 | Sesión protagonista, próximos días y descanso; mostrar procedencia y día sin datos. |
| Adaptación por reglas y catálogo demo | Mantener referencia; sustituir cambios directos por P04/P05/P06 con comparación y aprobación | Un cambio propuesto no se aplica sin aceptación; sueño y sensaciones no son señales de aprendizaje. |
| Serie, kg, repeticiones, descanso, pausa | Conservar patrón de registro; rediseñar T01–T07 | Botones de 44 px, dos vistas, descanso automático, corrección e historial recuperable. Persistencia real pendiente. |
| Progreso básico e historial | Ampliar E01–E09 | Unidades, intervalo, origen, cero frente a ausencia; sueño/ciclo separados. |
| Perfil local de Alex | Sustituir el concepto visual por O01–O06 y cuentas autenticadas independientes | El perfil local no acredita autenticación. En diseño Alex/Sam son cuentas ficticias separadas en memoria. |
| Biblioteca en trabajo local, vídeo e IDs/etiquetas/músculos | Conservar inventario y formato conceptual; ampliar B01–B05 | No se altera `library.js`, archivos multimedia ni importadores ajenos. Vídeo pendiente visible pero excluido de recomendaciones. |
| Crema, verde oscuro y naranja (spec octubre) | Sustituir por morado principal y acentos cálidos | La última instrucción directa del usuario confirma el morado principal y prevalece sobre roles sugeridos. Maestro y planes no se modifican. |
| Encuesta diaria o adaptación por esfuerzo | No incorporar; chequeo contextual y registro estadístico | Regla confirmada en ronda 6 prevalece. |
| Duraciones cerradas 20/30/45/60 y días 2–5 del perfil anterior | Diseñar duración libre y días elegidos por el usuario | La validación final de rangos es decisión de producto; no imponer menús 5/10/15. |
| Sin backend, sin Google real ni sincronización verificada | Diseñar las pantallas y contratos; no anunciar disponibilidad | R01–R12 se mantienen abiertos según pruebas reales. |
| Área personal, cuerpo, importaciones y salud nuevas | Añadir diseño C/D/A y estados E06–E08 | Área personal independiente y privacidad granular. |

La alternativa anterior **Expo Android+web** no se recupera como decisión. La elección previa PWA/Vite se respeta como contexto del proyecto, y el puente Android se propone únicamente para Health Connect cuando se valide. No se elige Supabase ni un proveedor de IA por dibujar estas pantallas. 3D, IA remota, hábitos completos, sincronización Harbiz automática y biblioteca compartida siguen pendientes o futuros; no se prometen gratuitos e ilimitados.

## Decisiones confirmadas y propuestas

**Confirmado por el maestro:** 4–5 favoritos; todos los apartados accesibles; claro principal y oscuro; identidad deportiva editorial con acentos cálidos; avatar casa/gimnasio; vídeo validado obligatorio para recomendaciones; número de días elegido por usuario; cambio aprobado y versionado; descanso sin penalización; privacidad por categoría; importación 01/10/2025–31/10/2026 con piloto; procedencia conservada; sueño independiente; sensaciones solo históricas; diseño completo antes de valorar desarrollo.

**Confirmado por el usuario en su revisión visual:** morado principal en claro y oscuro; calendario visible con fecha y situación reales de la muestra; lista completa predeterminada; flechas al destino anterior; descanso modal; visión, objetivo y mini victoria separados. Esta indicación prevalece sobre la propuesta azul anterior sin modificar el maestro.

**Propuesto para esta revisión:** cinco favoritos iniciales Hoy, Plan, Biblioteca, Progreso y Mi espacio; Más por debajo de las vistas y dentro del selector; laboratorio de diseño fuera de los flujos de producto; avatar propio SVG con atuendos; mapa 2D por regiones con selección textual accesible; tipografía de sistema equivalente a Inter sin descargar fuentes; radio 12–18, retícula de 4/8 px, separación 20–24 px, dos columnas escritorio; contenido simulado de cuatro semanas; exportación JSON/CSV de muestra. Todos pueden revisarse sin alterar los requisitos cerrados.

**Límites del prototipo:** controles de configuración, revisión semanal, versiones, colecciones y algunas métricas dan confirmaciones de interacción o muestran escenarios, sin implementar repositorios reales. Guardar series por ejercicio/fecha, visión/versiones, objetivo, victoria y diario sí modifica la memoria de la cuenta demo. «Simular reapertura» prueba continuidad de navegación en esta pestaña, no cierre real. La garantía de que ninguna serie desaparece tras cerrar la aplicación debe verificarse en una implementación futura. El mapa actual es una representación anatómica simplificada por regiones; detalle exhaustivo por músculo/3D requiere refinamiento y validación. Ningún vídeo real se reproduce ni valida.

## Sistema visual y componentes (§4 y §7.1)

| Token | Claro | Tratamiento |
|---|---|---|
| Fondo / texto / texto secundario | #FAFAFC / #262B3B / #596176 | Base legible, cuerpo 15 px; títulos 30–44 px, sección 21 px, auxiliar 12–13 px. |
| Acción / lavanda principal | #6B3FA0 / #F2EAFB | Blanco en CTA morado; morado en foco, marca, calendario y activo. |
| Morado / lavanda | #8065BA / #F1EDFA | Color sugerido decorativo; texto personal usa #685096 o carbón para mantener contraste. |
| Coral / melocotón | #EA9C81 / #FCE8DF | Decoración y superficies; texto #7C3F28. Nunca blanco pequeño sobre coral. |
| Confirmación | #176D63 sobre #E7F4EF | Ajuste más oscuro respecto al #26867C sugerido para AA. Texto «Completado» además del color. |
| Oscuro | #151A29 / #1E2639 / #F1F3FB / #BCC5DE | Acción #D3B7FF y texto #2A1941 en botón; semántica equivalente. |

Botones y selectores tienen 44×44 px mínimos. Checkbox visual 22 px dentro de etiqueta clicable ≥44 px. El foco usa contorno de 3 px y se traslada al contenido al navegar. Hay salto de navegación, encabezado principal único, etiquetas, `aria-pressed` en series y mensajes de estado. Las barras incluyen etiqueta de lectura con valores y ausencias; ningún estado se transmite solo por color. Las transiciones no bloquean acciones y se respeta reduced-motion.

Catálogo propio de componentes: navegación/favoritos/Más/buscador; tarjeta de sesión con avatar; editor de portada con vista previa; mini semana/mes con detalle persistente y fecha seleccionada; propuesta antes/después; peso/repeticiones +/- y serie completada; vídeo de muestra y alternativa pendiente; dialog de descanso con foco atrapado, Escape, cierre/reapertura y cronómetro editable/pausa; mapa de frente/espalda y subzona; alarmas conservadoras; resultado de comodín; columnas y barras con unidad/origen/hueco; permisos local/nube/desactivado; cola y conflicto por registro; yo ideal, objetivo/hito, victoria, diario y revisión.

## Recorridos y condiciones de aceptación

| Flujo | Camino principal clicable | Ramas y decisiones |
|---|---|---|
| F01 Primera visita | O01 → O02/O03 → O06 → I03 → A04 opcional → I01 | Correo demo válido y aviso aceptado; recuperación sin envío; privacidad por dato; 4–5 favoritos; vacío guía a P04. |
| F02 Sesión | I01 / P03 / T01 → T03; T02 opcional; T04 modal sobre T02/T03; T05 → T06 | Lista de 3 ejercicios por defecto; datos independientes por ejercicio y fecha. Chequeo solo si se declara contexto. Modal conserva vista, foco, scroll y duración/pausa al cerrar. Flechas vuelven al calendario/fecha, lista o biblioteca reales. |
| F03 Imprevisto | I01 → P05 → P01 | Antes/después, tres alternativas (mover/reducir/omitir), aprobar o conservar. La demo modifica el calendario solo tras aprobar. |
| F04 Molestias | C01 → C02 → C03/C05 → C04 | Frente/espalda y zona; tipo/intensidad/subzona; alarma bloquea recomendaciones; descanso permitido; resultado ayudó/no cambió/empeoró. |
| F05 Modo | C06 → C07 → P05 → P01 | Viaje/estrés/etc., fechas, entorno/material y tiempo; aprobación explícita; desactivar conduce a propuesta de regreso. |
| F06 Importación | A01 → A02 → A03 → B05 → A01 | Permiso de fuente, piloto 1–7 octubre 2025, datos fuente, normalización, 0 duplicados ficticios, lagunas y vídeo pendiente; aceptación antes del rango completo; reimportación simulada sin filas nuevas. |
| F07 Xiaomi | A04 → O06 → E06 → E07 | Permisos por tipo, local/nube/desactivado; revocar sin bloquear entreno; REM/FC ausentes explícitos; corrección manual; no se usa sueño para planificar. |
| F08 Offline | I01/T03 estado Sin Internet → T04 modal → I05 → A05 → T05/T03 | Serie en memoria y aviso; vídeo remoto ausente; reconexión simulada, conflicto por serie, última versión y recuperación anterior. No acredita offline real. |
| F09 Personal | D01 abre D02 visión, D03 objetivo o D04 victoria de forma independiente; D05/D06/D08 aparte | D02 guarda aspiración y versiones sin saltar. D03 guarda resultado medible/fecha/hitos sin crear victoria. D04 registra un hecho pasado en una línea temporal; vínculo a objetivo opcional. Estado propio por cuenta. |
| F10 Cuentas | O04 → O01 → O03/I01 | Cambiar a Sam retira vista de Alex y exige acceso demo; sin series/diario/meta anterior. Pendientes anteriores quedan solo en memoria de Alex. |

Desde I01 → T03 (todos los ejercicios) hay **una acción**, salvo contexto declarado. Alternar T02/T03 y «simular reapertura» conserva las series independientes por ejercicio y fecha en esta pestaña. Recolocar una sesión conserva su mismo registro de memoria en la nueva fecha; los demás días no comparten esas series. Cerrar o recargar realmente reinicia todo deliberadamente. Las integraciones remotas no se ejecutan en Sin Internet; la interfaz conserva opciones locales y explica el límite.

## Handoff y aprobación

Cada ruta equivale al ID maestro y cada estado es seleccionable. Formularios muestran unidades, fuente y diferencia entre confirmado/pendiente. Los nombres «demo», «ficticio» y «simulación» deben retirarse solo cuando haya resultados reales y pruebas de cada adaptador. Las futuras escrituras requieren ID estable por serie, fuente inmutable de importación, revisión/versionado, autorización por cuenta y consentimiento granular.

El diseño está preparado para revisión del usuario. Aprobar requiere una respuesta explícita que registre fecha, alcance (identidad, navegación, 61 pantallas y flujos) y cambios solicitados. **No existe esa aprobación todavía. No habilitar tarea 3 ni desarrollo por haber recibido este entregable.** La evidencia de QA y las limitaciones se registran en review.md.


## Ajustes tras revisión técnica · ronda1

Las decisiones de plan A/B/C modifican coherentemente la propuesta, la semana y Hoy solo tras aprobación; el jueves pasa respectivamente a descanso, descanso u omisión. Los tres permisos del conector (sueño, pasos/distancia y FC) son independientes. Desactivar sueño/ciclo/diario en O06 bloquea su contenido y registro aunque se conserve la elección del conector. El contexto corporal y decisiones de plan, importación y vídeo pertenecen a cada cuenta demo. Para zonas sin comodín de muestra validado se presenta ausencia explícita y descanso. El historial conserva tipo/intensidad y resultado exactos en memoria; ajustar descanso no revoca una pausa. Evidencia RED/GREEN y revisión detalladas en review.md.


## Revisión visual vinculante del usuario

P03 mantiene el calendario de origen (semanal o mensual) visible y muestra el detalle de la fecha elegida, nunca un jueves fijo. Fechas 9–15 noviembre2026 usan el plan demo de esa cuenta; las demás muestran «Sin datos de ejemplo». Descansos/omisiones no abren una sesión ficticia. El día14 ofrece piernas y el día12 tren superior en el plan original. Volver desde la lista o usar Atrás del navegador restaura fecha y origen.

Cada fecha tiene una sesión demo con tres identidades de ejercicio y sus propias tres series. T03 es la entrada predeterminada desde Hoy, día y ficha; T02 se elige expresamente. T04 es un dialog nativo sobre la vista actual, con nombre/descripción, objetivos44px, Tab/Shift+Tab, Escape, retorno al marcador, pausa y duración no negativa. Cerrar mantiene el reloj y permite reabrir desde indicador; no hay persistencia fuera de la pestaña.

D02 Mi visión conserva área, horizonte, texto y versiones; guardar mantiene D02. D03 Objetivo conserva resultado, criterio medible, fecha, hito/microacción y progreso; guardar mantiene D03. D04 Mini victoria registra nota de un hecho logrado, fecha/categoría y vínculo opcional, en su propia línea temporal; guardar mantiene D04. D01 presenta los tres resúmenes con papeles visuales y verbales distintos. No se convierten ni crean automáticamente entre sí y Sam no ve las entradas de Alex.


## Ajustes de integridad del prototipo · ronda2

T07 identifica expresamente el registro histórico de muestra (Press con mancuernas,9noviembre2026) y pasa fecha/ejercicio a los controles. La revisión y sus valores originales pertenecen a ese registro por cuenta, sin usar la selección de sesión actual. Toda transición que cambia fecha, sesión o ejercicio guarda antes el snapshot saliente para que Atrás/flechas restauren el contexto anterior. Vacíos de visión/objetivo/victoria tienen acciones propias hacia su mismo concepto; selección mensual distingue visualmente fecha elegida y estado de entrenamiento y expone aria-pressed.
