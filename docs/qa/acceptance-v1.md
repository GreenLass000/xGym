# XGym v1 · Aceptación del alcance local

**Fecha de verificación:** 29/11/2026. Rama `codex/maestro-v1-sdd`. La aceptación distingue los recorridos locales de los que requieren un servicio, un medio autorizado o un dispositivo externo. Las pruebas de navegador se ejecutan con registros sintéticos. El contraste previo con Harbiz conserva únicamente resultados agregados en el repositorio.

## Flujos del documento maestro

| Flujo | Evidencia comprobable | Parte pendiente |
| --- | --- | --- |
| F01 · Primera visita | Alta local, espacio vacío por cuenta, preferencias y favoritos de navegación. `test:accounts` y pruebas de navegación. | Google, correo, recuperación remota y conexión inicial con el teléfono. |
| F02 · Sesión del día | Inicio abre la sesión del día. Chromium verifica registrar tres series, pausar el descanso, reabrir y finalizar. Las pruebas de IndexedDB cubren el peso cero válido y la corrección. | Reproducción de un vídeo real autorizado del catálogo del titular. |
| F03 · No puedo entrenar hoy | Previsualización, cancelación, aprobación y conservación de sesiones completadas. La prueba de planificación restaura el estado anterior mediante una copia local. | Validación profesional de las reglas deportivas. |
| F04 · Molestia o comodín | Mapa, alternativa textual, alarma marcada por el usuario, resultado y comportamiento ante medio no disponible. `tests/body-browser.mjs`. | Revisión clínica y validación de medios reales. |
| F05 · Modos especiales | Comparación y aprobación, vuelta, conservación de fechas ajenas al modo y de sesiones completadas. `tests/body-browser.mjs`. | Validación profesional de las reglas deportivas. |
| F06 · Importación Harbiz | El informe real documenta un piloto autorizado de 13 registros, segunda importación sin altas y ampliación a 396 fechas, con 105 sin evidencia. `test:imports` verifica previsualización, duplicados, persistencia y copias con un lote sintético. | Exhaustividad de toda la fuente en directo, unidad de pesos, medios reales y adquisición periódica. [Informe del piloto](../integrations/harbiz-pilot-report.md) |
| F07 · Xiaomi y Salud | Entrada manual, campos ausentes, permisos independientes, descarga selectiva y conflictos entre pestañas. `test:accounts` y `tests/health.test.js`. | Lectura de datos reales y revocación en Android. |
| F08 · Entrenar sin Internet | Preparación del shell, recarga, registro de tres series con peso cero explícito en una, pausa y conservación al reabrir y reconectar. `test:offline` y restauración local de una serie. | Envío idempotente al servidor, conflictos entre dispositivos y vídeo offline autorizado. |
| F09 · Mi espacio | Visión, objetivos, hitos, mini victorias, diario, revisión, adjuntos y restauración en pruebas de navegador y de servicio. | — |
| F10 · Cambio de cuenta | Dos cuentas cifradas aisladas, bloqueo con conflicto o borrador, reapertura offline y copias por propietario. `test:accounts`. | Cambio de cuenta remota, sesiones revocadas en servidor y avisos en pantalla bloqueada. |

## Ejecución reproducible

En Node.js 24.21.0, `npm test` completó 316 pruebas. `npm run build`, `npm run test:e2e`, `npm run test:offline`, `npm run test:accounts` y `npm run test:imports` terminaron con código 0. Los recorridos del navegador usaron Chromium 148.0.7778.96 e IndexedDB. Las pruebas de importación usaron un lote sintético y verificaron previsualización, duplicados, confirmación, detalle de origen, reapertura y copia.

`node tests/navigation-browser.mjs` pasó en móvil 360×800 y 390×844 y escritorio 1280×800 y 1440×900. Comprobó Inicio, entrenamiento, biblioteca y calendario en ambos temas, controles de navegación de al menos 44×44 px, contraste de la etiqueta de biblioteca seleccionada, salto al contenido y descanso en pausa. Estas comprobaciones no equivalen a una medición de contraste de cada componente y estado.

El plan reserva `test:sync` para un backend de pruebas validado. La suite local verifica persistencia y revisiones entre pestañas del mismo navegador.

La comprobación de las integraciones con servicios ficticios y el recorrido de las 305 combinaciones del prototipo están en [Aceptación en simulación](acceptance-simulation.md).

## Auditoría de interfaz

`node tests/page-zoom-browser.mjs` comprobó zoom real de pestaña al 200% en Chromium. Se verificaron ocho destinos, dos tamaños de escritorio y ambos temas, sin desborde horizontal del documento en la muestra. La regresión utiliza el Chromium de Playwright y una extensión temporal sobre un perfil desechable.

`node tests/touch-targets-browser.mjs` verifica los controles corregidos en Semana, Entrenar y Buscar. Abarca siete anchos de 320 a 1440 px en ambos temas y cuatro casos con barra clásica, para un total de 18 combinaciones. El calendario mantiene las siete fechas dentro de su contenedor y permite seleccionarlas con Enter.

La inspección verificó foco y Escape en el diálogo de descanso, lectura estructural de la tabla de Progreso y acceso con teclado a su desplazamiento. Sol aprobó el alcance local verificado y repitió las pruebas de controles y zoom. La auditoría de los 61 IDs y sus variantes sigue parcial. Quedan pendientes la lectura de controles con un lector de pantalla y una persona, contraste por componente y estado, y la revisión integral de teclado y textos largos. [Evidencia de interfaz](acceptance-v1-interface.md)

## Integraciones y operación

- **Cuentas y sincronización.** El ensayo previo de Supabase se ejecutó en local con identidades sintéticas y una tabla temporal. El entorno revisado carecía de configuración de proveedor y de indicios de un proyecto de pruebas autorizado. Para validar R07–R08 hacen falta el proyecto, dos identidades de prueba, configuración de correo y Google y límites de uso acordados. [Contratos de backend](../../backend/README.md)
- **Android.** La revisión del entorno no encontró un teléfono Android conectado por USB ni `adb` en el entorno de trabajo. R04–R06 requieren un teléfono con Mi Fitness y Health Connect, revisión de permisos y una muestra autorizada que confirme qué datos existen. Salud manual queda disponible. [Contratos del puente](../../android/README.md)
- **IA.** Ajustes indica que está desactivada y las propuestas usan el planificador local. La viabilidad de un servicio remoto, el consentimiento y el coste quedan pendientes. [Matriz R01–R12](../integrations/validation-matrix.md)
- **Copias, borrado y retención.** La copia canónica de Mi perfil es JSON sin cifrar. La vista previa verifica el propietario y la restauración conserva una recuperación previa. Borrar almacenamiento del navegador elimina tanto los datos locales como el identificador necesario para restaurar en esa cuenta. Mi espacio conserva eliminaciones recuperables sin caducidad automática. La política de retención remota queda pendiente. [Instalación y cuentas](../../README.md#cuentas-locales-y-salud)
- **Instalación y red.** La PWA requiere HTTPS o localhost para preparar la caché y abrir cuentas cifradas. Espera «App preparada sin conexión» antes de cerrar. La caché contiene la interfaz y el índice público del catálogo. Los vídeos dependen de su origen y disponibilidad. [Instalación como aplicación](../../README.md#instalación-como-aplicación)
