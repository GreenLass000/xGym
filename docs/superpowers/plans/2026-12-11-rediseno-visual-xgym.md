# Plan de implementación del rediseño visual de xGym

> Ejecutar en un árbol de trabajo aislado, con una persona implementadora por tarea y revisión independiente por tarea y al final. Para cada cambio de comportamiento, escribir primero una prueba que falle, aplicar el cambio mínimo, verificar que pase y refactorizar.

**Objetivo.** Llevar el sistema visual del ZIP actualizado a todas las pantallas de la app xGym.

**Arquitectura.** Mantener los puntos de entrada y servicios de la app Vite. Incorporar el kit mediante variables CSS compartidas, componentes HTML accesibles y recursos locales importados por módulo. Usar la galería del ZIP como referencia visual y de interacción. Reutilizar los modelos de sesión, planificación, navegación, catálogo y progreso del producto.

**Referencia.** `xGym-kit-visual.zip`, con `xGym-kit/index.html`, `catalogo.json`, `tokens.json`, `recursos/` y `movimiento/`. Copiar al código los recursos usados por pantallas reales, con su ID de catálogo, origen y atribución cuando corresponda.

## Referencias comprobadas

Se extrajeron e inspeccionaron 775 imágenes del kit (412 PNG, 357 SVG y 6 WebP). La composición de pantallas se toma de las 14 vistas interactivas de `xGym-kit/index.html`. Las fichas de recursos son muestras de componentes. El marco, la etiqueta «Vista de móvil» y las casillas de catálogo pertenecen a la galería.

| Vista | Referencia y requisitos visuales |
|---|---|
| Inicio | `homeView()` y `.home-dashboard`. Fecha y saludo seguidos de la tarjeta Movimiento para hoy, con la mezcla radial/lineal y el avatar al lado. Cuatro accesos con icono, título, descripción y las cuatro superficies de la muestra. Los recorridos y valores se obtienen del producto. |
| Emociones | `emotionView()`, `rotaryCorner()` y las reglas finales de `.emotion-space`. Cuarto de rueda a sangre arriba a la derecha, tres anillos activos, recorte, marcas de borde, reflejos claros, halos y sombra exterior. Título centrado bajo la rueda, intensidad deslizante de 1 a 5, opciones de texto plegables, nota y últimos siete días. |
| Comodines | `drawShortcuts()`. Fondo Alivio, chips de formas y seis PNG orgánicos sobre una cuadrícula de dos columnas. La estrella de acceso es el requisito explícito de xGym. Las casillas de exportación y los identificadores forman parte de la galería. |
| Mi semana y Calendario | `plannerView()` y PAN-CALENDARIO. Rango de semana entre flechas, filas compactas con fecha y selector. El mapa de actividad usa casillas redondeadas con intensidad y leyenda a partir de registros. |
| Rutinas, detalle, creación y ejercicio | PAN-RUTINAS, PAN-DETALLE, PAN-CREAR y PAN-EJERCICIO. Chips de lugar, filas tintadas con icono y chevrón, controles incrementales del kit y panel Ciruela con ilustración sobre Lavanda y temporizador centrado en ejercicio activo. |
| Progreso, registro corporal, apuntes y ajustes | PAN-PROGRESO, PAN-CORPORAL, PAN-NOTAS y PAN-AJUSTES. Anillo de minutos y línea de energía solo con métricas equivalentes, siluetas y escala del kit, filas de nota sobre superficie crema y controles de ajustes en Niebla. Respetar unidades, datos ausentes y estados vacíos. |
| Navegación y controles | `.device-nav`, `navegacion/`, `controles/`, `formularios/` y `superficies/`. Usar formas, radios, iconografía y estados del kit. Mantener destinos y controles de cuenta, ya que el prototipo no contiene sus flujos. |

`tokens.json` fija los colores, la familia system-ui/Noto Sans, la escala 52/36/26/20/16/13, los pesos 400/500/600/700, el espaciado, los radios y 44 px de objetivo táctil. Las reglas de cada composición y sus SVG fijan las excepciones. En Emociones, el vidrio aparece como gradientes superpuestos, ribetes SVG de 1.35 y 1.75, halos y sombras con valores explícitos. El kit no declara `backdrop-filter` ni sombras CSS `inset` para esa vista. Las pantallas sin composición, el tema oscuro y la operativa privada conservan su estructura y reutilizan los componentes documentados donde haya correspondencia.

## Tareas y responsables

| Orden | Responsable | Implementación y archivos de entrada | Verificación para aceptar la tarea |
|---|---|---|---|
| 1. Recursos y nombres | Luna | Incorporar las piezas utilizadas desde el catálogo del ZIP en `src/assets/`. Resolver pictogramas, avatar, fondos y las tres familias de PNG originales. Dejar atribución de Uicons junto a los recursos. | Rutas válidas, sin IDs duplicados, alfa en los PNG que lo requieren y recursos locales resolubles tras `npm run build`. |
| 2. Paleta, componentes y navegación | Terra | Adaptar `src/ui/tokens.css`, `src/ui/components.css`, `src/ui/access.css`, `src/style.css`, `src/views/shell.js` y la selección de iconos en `src/app.js`. Aplicar variantes a botones, campos, etiquetas, tarjetas, diálogos y estados. | Temas claro y oscuro, contraste de texto, foco visible, controles táctiles y preferencias de pestañas operativas. Ejecutar `tests/navigation-ui.test.js`, `tests/navigation-browser.mjs`, `tests/page-zoom-browser.mjs` y `tests/touch-targets-browser.mjs`. |
| 3. Inicio, Mi semana y ejercicio | Terra | Componer la portada y adaptar agenda, sesión, catálogo, fichas y formularios en `src/views/home.js`, `plan.js`, `workout.js` y `library.js`. Conectar acciones a las sesiones y ejercicios existentes. Añadir nubes animadas selectivamente con el motor del kit y una alternativa estática. | Desde Inicio se llega a la sesión correcta. El ejercicio de la ficha coincide con el de la sesión activa. Temporizador, series, repeticiones, carga, completados y persistencia siguen pasando las pruebas de navegación, planificación y entrenamiento. |
| 4. Comodines y registro corporal | Terra | Aplicar estrella, botones con siluetas y bocadillos del ZIP. Adaptar `src/views/body.js` y los accesos del menú con los mapas visibles y sus opciones textuales. | Frente y espalda, foco, registro, historial, opciones de comodín y sus estados vacíos. Ejecutar `tests/body.test.js` y `tests/body-browser.mjs`. |
| 5. Rueda emocional | Terra | Añadir la vista de Emociones, el acceso desde Inicio y el destino correspondiente. Adaptar el cuarto de círculo con inercia, ajuste al sector y controles de texto. Conectar guardado al ámbito de la cuenta y a las reglas de privacidad existentes. | Una vuelta cruza el límite sin saltos, teclado y toque eligen el mismo matiz, movimiento reducido elimina la inercia y los registros guardados reaparecen únicamente en su cuenta. Cubrir esos cambios con pruebas de navegador y persistencia. |
| 6. Progreso y pantallas restantes | Terra | Adaptar `src/views/progress.js`, `personal.js`, `health.js`, `settings.js`, `imports.js` y `access.js`, más las rutas auxiliares inventariadas en la app. Aplicar formatos del kit a las métricas existentes, con unidades y equivalente textual. | Una serie con huecos conserva sus huecos, un cero registrado se ve como cero y la ausencia de registros tiene un estado propio. Ejecutar las pruebas de estadísticas, acceso y espacio personal. |
| 7. Validación final | Sol | Revisar el árbol completo, contrastar las pantallas representativas con el ZIP y revisar regresiones de integración. | Ejecutar `npm test`, `npm run test:e2e`, `npm run build` y pruebas de acceso y modo sin conexión. Capturar y revisar vistas a 360/390, 768 y 1440 px, incluidos datos parciales, textos largos, navegación fija, temas y movimiento reducido. |

## Modelos y revisión

Luna corresponde a `gpt-6-luna` con razonamiento `medium`. Terra corresponde a `gpt-6.1-terra` con razonamiento `high`. Para este rediseño, Sol corresponde a `gpt-6.2-sol` con razonamiento `medium` en la revisión de cada tarea y en la revisión final, por indicación de Patri. Los tres modelos y sus niveles están disponibles en esta sesión. El agente principal coordina las dependencias y el registro de tareas. Sol comprueba requisitos y calidad después de cada tarea. Los arreglos vuelven al implementador original. Las tareas que comparten archivos se ejecutan en orden y cualquier tarea adicional de inventario se mantiene en archivos distintos.
