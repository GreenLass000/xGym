# XGym

Prototipo PWA de entrenamiento adaptable, pensado para móvil Android y navegador. Interfaz en español, Vite y JavaScript sin framework.

## Ejecutar

Requiere Node.js 24 o superior y npm.

```sh
npm install
npm run dev
```

Vite muestra la dirección local y las direcciones de red disponibles. Para comprobar la versión de producción:

```sh
npm run build
npm run preview
```

```sh
npm run test
npx playwright-core install chromium
npm run test:e2e
npm run test:accounts
npm run test:offline
npm run test:imports
```

## Instalación como aplicación

La compilación incluye manifest, iconos PNG de 192 y 512 píxeles e icono maskable con zona segura. En Android, abre la aplicación publicada por HTTPS y utiliza la opción de instalación del navegador. En desarrollo, `localhost` también es un contexto seguro; acceder desde el teléfono a una IP local por HTTP no basta para registrar el service worker.

El service worker se registra solo en producción. Tras la primera carga con conexión, espera el estado «App preparada sin conexión» antes de volver a abrirla offline. Guarda la interfaz y el índice del catálogo en caché. La disponibilidad de los vídeos depende de su origen. El despliegue previsto es en la raíz del dominio (`/`).

## Cuentas locales y salud

En **Cuentas locales** puedes crear un espacio cifrado con contraseña. Cada cuenta tiene sus propios registros, permisos y preferencias. **Abrir espacio del dispositivo** da acceso explícito a los datos anteriores. Las cuentas necesitan HTTPS o localhost y se desbloquean por pestaña. La contraseña desbloquea la bóveda en este navegador. El bloqueo espera los guardados de la pestaña y permite revisar los cambios que siguen pendientes antes de cerrarla.

Las copias que descargas desde **Mi perfil** son JSON sin cifrar. La restauración de una copia canónica verifica el identificador de la cuenta original. Si se elimina el almacenamiento del navegador, se pierde también la identidad local. Crear otra cuenta con el mismo nombre y contraseña genera una identidad distinta. Guarda la contraseña y las copias en un lugar seguro. El historial de entrenamiento permite recuperar una revisión de la sesión o una sola serie.

En **Salud** puedes registrar sueño, actividad y ciclo manualmente. Permisos locales controla de manera independiente el sueño, los pasos y la distancia, la frecuencia cardíaca y el ciclo. Los datos no informados se muestran como «Sin datos». La descarga de Salud permite elegir categorías. El puente de Health Connect está pendiente de comprobar en un teléfono Android.

## Alcance y límites

- Los datos pertenecen al espacio activo de este navegador. El acceso con Google, las copias remotas, la sincronización entre dispositivos y la asistencia remota por IA quedan pendientes.
- La semana, las adaptaciones y la progresión usan reglas locales orientativas. La revisión profesional de estas reglas queda pendiente.
- El catálogo es ilustrativo. El usuario aportará posteriormente los ejercicios y materiales definitivos.
- Los vídeos futuros se identificarán mediante `id`, `url` y metadatos de etiquetas y músculos (`tags`, `muscles`). No se incluyen URLs inventadas ni vídeos atribuidos a fuentes sin verificar.
- La evolución prevista incluye un backend real, sincronización y un catálogo revisado. Estas funciones no están simuladas en este prototipo.

Las pruebas de interfaz con DOM se incluyen en `npm test`. Para la prueba con navegador ejecuta primero `npm run build`; `npm run test:e2e` inicia la vista previa y prueba móvil y escritorio. Usa Chrome del sistema cuando está disponible, o el Chromium instalado con el comando anterior. Puedes indicar otro ejecutable mediante `CHROME_PATH`. Las capturas se guardan en `test-results/`.
Los escenarios comprobados y los requisitos externos pendientes están en [Aceptación v1](docs/qa/acceptance-v1.md). Las pruebas iniciales de cuentas, Salud y visuales quedan en [Aceptación local](docs/qa/acceptance-local.md).

`npm run test:simulation` ejecuta las simulaciones de cuentas, sincronización, Android e IA, además de los recorridos de vídeo y accesibilidad en Chromium y los 305 estados del prototipo. Requiere Node.js 24, Chromium de Playwright y FFmpeg con `libvpx`. [Evidencias y alcance de la simulación](docs/qa/acceptance-simulation.md)

## Estructura del catálogo

`src/catalogue.js` contiene los ejemplos sustituibles: `id` estable de ejercicio, `video: { id, url }`, `tags`, `muscles`, `description`, `equipment`, `zones` y `alternativeId`. El historial conserva una copia de los datos y las series de cada sesión. Cambiar el vídeo conserva el identificador del ejercicio y sus instantáneas históricas. Las URLs de muestra son `null`. La biblioteca enlaza los ejercicios por ID explícito o por una correspondencia privada revisada.

El planificador usa objetivo, días, tiempo y material para crear propuestas locales de semana o bloque. La aplicación muestra las sugerencias de carga y aplica cambios de plan tras la aprobación del usuario.

## Biblioteca visual

La sección **Biblioteca** muestra los vídeos de `public/exercises/`, incluidas subcarpetas. Cada vídeo (`.mp4`, `.webm`, `.mov`, `.m4v` o `.ogv`) se asocia al JSON con el mismo nombre: `abc.mp4` y `abc.json`. Los originales no se modifican. La reproducción depende de los códecs soportados por el navegador.

Las fichas pueden usar `name`/`nombre`, `description`/`descripcion`, `tags`/`etiquetas` y `muscles`/`musculos`. Las etiquetas pueden ser listas o grupos anidados; se muestran sus valores y se conserva la ficha completa para consultarla. La búsqueda abarca nombre, descripción, archivo y etiquetas. Se puede filtrar por etiqueta o pulsar una etiqueta de una tarjeta.

Vite genera el índice `exercise-library.json` en cada compilación. En desarrollo se relee la carpeta al pulsar **Actualizar**. En producción, añadir o cambiar archivos requiere volver a compilar y desplegar. Los vídeos se sirven como archivos estáticos y no se descargan todos al abrir la biblioteca. Las fichas ausentes o incorrectas se indican en su tarjeta.

Esta copia no contiene un vídeo real autorizado para verificar reproducción. Los fixtures de pruebas son sintéticos y no se incorporan al catálogo publicado. La reproducción real queda pendiente de recibir un archivo autorizado.


### Identidad, ficha y revisión manual

Incluye `exerciseId` en cada ficha JSON para fijar el ID canónico. Un nombre igual no demuestra identidad. Dos extensiones con el mismo nombre base se conservan como vídeos distintos; solo comparten ejercicio cuando la ficha declara el mismo `exerciseId` o se conservan correspondencias explícitas en **Correspondencia de identidad**. Para mover un archivo, conserva una correspondencia de la ruta nueva al mismo ID; las rutas/alias anteriores no se eliminan. El cambio de ruta o de bytes exige revisar de nuevo ese vídeo. Un conflicto entre ID de ficha y correspondencia queda pendiente hasta corregir la fuente o la correspondencia, sin unión silenciosa.

La ficha admite `primaryMuscles`, `secondaryMuscles`, `pattern`, `equipment`, `difficulty`, `execution`, `errors`, `precautions`, `variants`, `progressions` y `regressions`, con sus equivalentes en español. También admite `muscles: {primary: [], secondary: []}`. Los campos ausentes se muestran como «Sin informar»; el JSON completo se conserva aunque use otras claves. Una ficha JSON sin vídeo permanece visible.

En **Revisión manual B05**, comprueba que el vídeo corresponde al ejercicio, los derechos de uso y la reproducción. Después registra notas y la decisión. Los candidatos pendientes, rechazados o retirados siguen visibles y se excluyen de las propuestas nuevas. El planificador aplica `canRecommend` junto con las reglas de compatibilidad del perfil. Ante un fallo de reproducción, la ficha ofrece otra URL del mismo ejercicio si ya está validada. Cuando falta una alternativa, la ficha lo indica.

Los vídeos locales viven en `public/exercises/` y se publican con la aplicación; no pongas datos privados en esa carpeta ni en sus JSON. El índice conserva URL y huella del archivo local. No se descargan medios externos: una URL HTTPS solo puede validarse mediante revisión y autorización manual exactas. Un enlace externo puede cambiar de contenido sin que la aplicación lo detecte automáticamente.

Las decisiones de revisión, correspondencias de identidad, favoritos y colecciones se guardan en IndexedDB con propietario local y revisión, fuera de los JSON públicos. Se incluyen en **Mi perfil → Descargar mis datos** y en la restauración versionada de ese mismo propietario. Una cuenta cifrada conserva sus propias decisiones en este navegador. Borrar el almacenamiento del navegador las elimina junto con la identidad local. En producción hay que recompilar y desplegar para incorporar archivos o fichas nuevos. **Actualizar** relee el índice publicado.
