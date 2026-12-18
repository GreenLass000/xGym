# Plan de implementación del estilo de las plantillas en xGym

> **Para quienes ejecuten el plan**
> Usar `superpowers:subagent-driven-development` al reanudar el trabajo. Las casillas indican tareas pendientes de validar. Este documento no inicia la implementación ni el despliegue.

**Objetivo**
Llevar a xGym el movimiento suave de las nubes, el selector móvil de emociones y las figuras corregidas del panel de pruebas. Al pasar de Inicio a una sesión, al registro emocional o a Comodines debe mantenerse la misma identidad visual y seguir funcionando el registro de datos.

**Arquitectura**
Integrar los componentes en las vistas existentes con módulos JavaScript, SVG locales y CSS acotado a cada vista. La aplicación conserva la navegación, las cuentas, los servicios y la persistencia. El panel de pruebas se mantiene independiente para comparar el resultado lado a lado.

**Tecnologías**
Node.js 24 o superior, Vite 8, módulos ES, SVG, CSS, Pointer Events, `node:test`, JSDOM y Playwright.

**Especificación visual**
Usar la última versión de [la galería](../../../tests/templates/index.html), [la nube](../../../tests/templates/nube.html), [la rueda](../../../tests/templates/emociones.html) y [las figuras](../../../tests/templates/personas/). Para las pantallas sin equivalente directo, seguir el [plan visual de xGym](2026-12-11-rediseno-visual-xgym.md) y el catálogo local `design-refs/xGym-kit/index.html`.

## Punto de partida al detener el trabajo

| Área | Trabajo parcial que ya existe en local | Pendiente de aceptación |
|---|---|---|
| Inicio | Componente `xgym-cloud`, CSS, máscara del avatar y pruebas de movimiento | Revisar el recorte, la pausa, el coste de animación y ambos temas en la app completa |
| Emociones | Selector de tres anillos conectado al diario | Bloque B verificado y publicado el 12 de diciembre de 2026 en `ac7eb169258ddc58`. Pasan 35 pruebas de Emociones y el recorrido en Chromium |
| Figuras y mapas | Cuatro SVG de ejercicios, dos siluetas y áreas interactivas. Hay pruebas específicas que pasaron | Validar su aspecto real en sesión, el foco, las ocho zonas y la carga sin conexión |
| Conjunto | Existen cambios anteriores en el repositorio, incluso en los mismos archivos | Separar los cambios por tarea. No se ha compilado ni publicado esta integración |

## Restricciones generales

- Mantener `tests/templates/` como referencia. Todo recurso necesario en ejecución debe estar disponible en la aplicación compilada y sin conexión.
- Conservar los identificadores de las emociones y la escala de la app de **1 a 5**, valor inicial 3, nota de hasta 280 caracteres e historial de siete días. La demo usa 1 a 7. No convertir registros anteriores.
- Conservar la ilustración original de Patri en Inicio. Las cuatro guías de ejercicios tienen funciones distintas.
- Respetar los temas claro y oscuro, el movimiento reducido, la navegación con teclado y las áreas táctiles de 44 px de los controles convencionales. Ofrecer controles equivalentes de texto para los sectores y las zonas anatómicas.
- Mantener en el laboratorio los controles de tamaño, velocidad, amplitud y catálogo de 38 siluetas. En la app se propone un control discreto de pausa y reanudación. La elección permite conservar el espacio para el entrenamiento en móvil.
- Usar únicamente datos sintéticos en las pruebas y capturas. No alterar cuentas reales ni mezclar otros cambios locales con esta entrega.

## Riesgos prioritarios de revisión

1. Un gesto rápido o cancelado puede mover dos anillos o dejar una selección anterior lista para guardar.
2. Una nota o un registro antiguo puede cambiar de cuenta o de día al volver a abrir la vista.
3. La nube puede temblar, recortar a Patri o seguir consumiendo recursos tras salir de Inicio.
4. Una palabra larga o una extremidad puede quedar fuera de su área táctil en pantallas estrechas.
5. La navegación fija, el tema oscuro o la caché anterior pueden ocultar controles y recursos tras actualizar.

## Orden de trabajo y responsables

```text
0. Inventario y referencias
   ├── A. Inicio y nube
   ├── B. Emociones y diario
   └── C. Guías y mapas corporales
                 ↓
D. Estilo compartido y recorridos completos
                 ↓
E. Validación de la entrega y publicación futura
```

Al reanudar, repartir A, B y C entre tres agentes de Astra 6.3 Persistent en paralelo, según la preferencia del usuario. La sesión principal coordina los archivos y las dependencias. Un revisor independiente comprueba cada bloque y el conjunto. Los arreglos vuelven al responsable original. Cada archivo tiene un único editor a la vez. Si el modelo sigue sin cuota, informar de la limitación antes de plantear un cambio de modelo.

### 0. Delimitar la base

- [ ] Registrar `git status --short --untracked-files=all` y conservar una copia de los archivos modificados y nuevos. Comparar además con la copia previa a la integración si sigue disponible. El último commit por sí solo no representa el trabajo local anterior.
- [ ] Capturar el panel y las vistas equivalentes con el mismo navegador y tamaño. Usar 390 × 844 para móvil, 320 × 568 para el caso estrecho y 1366 × 900 para escritorio. Añadir la referencia de la rueda a 941 × 1672.
- [ ] Registrar las pruebas que fallan de partida. En cada bloque, reproducir primero el fallo concreto, completar el cambio mínimo, repetir la prueba y revisar el resultado visual. Separar las entregas por bloque.

### A. Inicio y nube

**Archivos**
`src/views/home.js`, `src/ui/ambient-motion.js`, `src/ui/home-fidelity.css`, `src/ui/home-avatar-mask.svg`, `tests/home-cloud.test.js` y `tests/home-experience.test.js`.

- [ ] Verificar que `homeView(...)` crea una sola nube cuando el widget de hoy es visible. Ocultarlo debe conservar los accesos de Inicio y retirar la animación.
- [ ] Revisar `registerCloud(win)` y el ciclo de vida de `<xgym-cloud>`. Usar el contorno cerrado de 64 puntos de la plantilla, con ondas que recorren el borde y degradado `#d9f0ff → #a8c9fa → #c6b7ed → #a087d9`. Comparar dos fotogramas normalizados para distinguir una deformación real de un simple cambio de escala.
- [ ] Verificar que la máscara conserva pelo, manos y pies de Patri, sin el óvalo duplicado detrás. Comprobar el widget normal y ancho con sesión, descanso y día sin planificar.
- [ ] Probar pausa y reanudación, pestaña oculta, salida de pantalla, navegación de ida y vuelta y movimiento reducido. Debe haber como máximo un ciclo activo por nube visible y ninguno al desmontarla.
- [ ] Ejecutar `node --test tests/home-cloud.test.js tests/home-experience.test.js`. Revisar las capturas móvil y escritorio y el perfil de animación antes de cerrar A.

### B. Rueda y diario de emociones

**Archivos**
`src/emotions/{scene,renderer,picker}.js`, `src/views/emotions.js`, `src/ui/emotions-fidelity.css`, `tests/emotions.test.js` y `tests/emotions-browser.mjs`. Este bloque controla las reglas antiguas de emociones en `src/ui/experience.css` y `src/ui/training-fidelity.css` hasta entregarlas a D.

- [x] Reproducir con `node --test tests/emotions.test.js` los casos de activación sucesiva, tres controles de teclado, 81 combinaciones y borrador parcial. Conservar las pruebas de historial, cambio de día y aislamiento por cuenta.
- [x] Conectar `emotionScene()`, `createWheelRenderer(svg)` y `createEmotionPicker(svg, {canEdit, onChange, onDrag, signal})` a `mountEmotions(root, options)`. Usar `families` de `src/emotions/wheel.js` como fuente única. Desmontar eventos y fotogramas al abandonar la vista.
- [x] Replicar el encuadre final de `tests/templates/emociones.css`. Escena en proporción 941/1672, rueda al 90,5 % del ancho, alineada arriba a la derecha y desplazada un −1,75 % en vertical. Conservar los reflejos fijos, los separadores móviles y los rótulos horizontales. Mantener centradas la pregunta y la barra. En escritorio, colocar el diario junto a la vista móvil cuando haya espacio.
- [x] Verificar la secuencia **Calma → Alivio → A salvo**. Arrastrar «A salvo» hacia «Con espacio» solo mueve el exterior. Elegir «Alegría» cambia las ramas y desactiva el último anillo hasta elegir una. Repetir la misma selección conserva sus descendientes.
- [x] Probar ratón, tacto, flechas, Intro, pérdida de captura y cambios durante la animación. Comprobar el primer y último carácter de «Con sentimientos encontrados». Mantener «Opciones de la rueda» como alternativa accesible.
- [x] Guardar únicamente una selección completa mediante el servicio existente. Probar intensidad 1 y 5, restablecer sin borrar la nota, recargar, cambiar de cuenta y cruzar medianoche con y sin borrador. Preservar el botón de descarte para el borrador caducado.
- [x] Repetir la prueba unitaria y ejecutar `node tests/emotions-browser.mjs`. Aceptar B cuando las 9 familias × 3 ramas × 3 matices produzcan los identificadores esperados, sin recortes ni pérdida de datos.

### C. Guías y mapas corporales

**Archivos**
`src/assets/xgym/avatar-guia/`, `src/assets/xgym/mapas-corporales/`, `src/app.js` en `exerciseGuide(name)`, `src/views/body.js`, `src/ui/remaining-views.css`, `tests/navigation-ui.test.js`, `tests/body.test.js` y `tests/body-browser.mjs`.

- [ ] Comparar de pie, respiración sentada, bird dog y sentadilla con los SVG de la galería. Probar «Sentadilla sin carga» y «Sentadilla con mancuerna». Solo la primera debe utilizar la guía sin peso.
- [ ] Validar frente y espalda en el `viewBox` de 114 × 210. La aplicación distingue cuello, espalda, cadera, hombro, brazo, pierna, rodilla y pie. Mantener las ocho zonas aunque la muestra tenga siete.
- [ ] Tocar ambos lados de cada extremidad y repetir con teclado, atajos y desplegables. Debe quedar una sola zona seleccionada y el registro guardado debe coincidir con la vista y zona visibles.
- [ ] Ejecutar `node --test tests/body.test.js tests/navigation-ui.test.js` y `node tests/body-browser.mjs`. Revisar una sesión activa y ambos mapas en el navegador antes de cerrar C.

### D. Coherencia del resto de la aplicación

**Archivos**
Auditar `src/ui/tokens.css`, `components.css`, `access.css`, `experience.css`, `home-fidelity.css`, `training-fidelity.css` y `remaining-views.css` una vez entregados A, B y C.

| Superficie | Tratamiento previsto | Cómo comprobarlo |
|---|---|---|
| Navegación y cabecera | Recuperar el estado activo lila del panel, el contraste ciruela y los iconos de línea del kit | Con cuatro y cinco favoritos se distingue la pestaña activa sin ocultar la última acción |
| Mi semana y planificación | Usar los mismos bordes suaves y estados de selección que en los controles de silueta | El día seleccionado sigue siendo reconocible junto a un descanso y una sesión completada |
| Entrenar y Biblioteca | Dar a las ilustraciones el espacio y el fondo de las previsualizaciones de personas | Se ve la postura entera y siguen visibles el tiempo, las series y las acciones de vídeo |
| Progreso, Salud y Espacio personal | Aplicar los mismos niveles de título, texto secundario y espaciado de la galería a secciones y registros | Los datos ausentes se distinguen de un cero y las unidades permanecen legibles |
| Ajustes y cuentas | Unificar los paneles, etiquetas, campos y estados de foco con «Personalizar» | El teclado recorre todos los campos y los mensajes de error se leen en ambos temas |

- [ ] Contrastar fondos, tinta, estados activos, radios y sombras con `tests/templates/index.html` y `nube-controles.css`. Reutilizar los valores existentes cuando coincidan, como el fondo `#FCF8F3`, la tinta `#2A2032` y el iris `#70529E`. El cristal rosa y lila es propio del selector.
- [ ] Revisar Inicio, Mi semana, Entrenar, Comodines, Progreso, Biblioteca, Ajustes y acceso a cuentas. Corregir diferencias concretas en controles compartidos y retirar estilos de las capas antiguas que ya carezcan de consumidores. Conservar el contenido, la jerarquía y los estados de cada pantalla.
- [ ] Comprobar ratón, teclado, foco, zoom, textos largos, navegación fija y modo oscuro en 320, 390, 768 y 1440 px. La última acción debe poder desplazarse por encima de la barra inferior. Ejecutar `node tests/page-zoom-browser.mjs` y `node tests/touch-targets-browser.mjs`.

### E. Verificación y publicación futura

- [ ] Ejecutar, en orden, `npm test`, `npm run build`, `npm run test:e2e`, `node tests/navigation-browser.mjs`, `npm run test:accounts` y `npm run test:offline`. Comparar fallos con el inventario inicial y resolver cada regresión.
- [ ] Probar el recorrido Inicio → Emociones → guardar → recargar → Comodines → Entrenar con la compilación real. Repetir sin red tras preparar la caché. Verificar los SVG, la máscara y los estilos en el paquete compilado y la ausencia de solicitudes a `/tests/`.
- [ ] Realizar revisión independiente del conjunto. Adjuntar capturas comparables, resultados de pruebas y cualquier diferencia pendiente. Cerrar solo cuando cada bloque tenga una decisión explícita de aceptación.
- [ ] Al ejecutar en el futuro la entrega aprobada, seguir `AGENTS.md`. Publicar solo `dist/` bajo `/var/www/xgym/releases/<precache-version>`, cambiar `current` de forma atómica, conservar la versión anterior y verificar por HTTPS el manifiesto y los recursos. Si falla la comprobación, restablecer el enlace anterior. Este paso queda fuera de la preparación del plan.
