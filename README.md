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
```

## Instalación como aplicación

La compilación incluye manifest, iconos PNG de 192 y 512 píxeles e icono maskable con zona segura. En Android, abre la aplicación publicada por HTTPS y utiliza la opción de instalación del navegador. En desarrollo, `localhost` también es un contexto seguro; acceder desde el teléfono a una IP local por HTTP no basta para registrar el service worker.

El service worker se registra solo en producción. No intercepta peticiones ni guarda recursos en caché: la aplicación necesita conexión para cargar. Su actualización usa la red y no mantiene versiones antiguas de la aplicación en una caché propia. El despliegue previsto es en la raíz del dominio (`/`).

## Alcance y límites

- Los datos se guardan únicamente en el almacenamiento local de este navegador. No hay cuenta, backend, copias remotas ni sincronización entre dispositivos. Borrar los datos del sitio elimina los registros.
- La semana, las adaptaciones y la progresión usan reglas de demostración. No constituyen una prescripción deportiva validada ni diagnostican molestias. La revisión profesional de estas reglas queda pendiente.
- El catálogo es ilustrativo. El usuario aportará posteriormente los ejercicios y materiales definitivos.
- Los vídeos futuros se identificarán mediante `id`, `url` y metadatos de etiquetas y músculos (`tags`, `muscles`). No se incluyen URLs inventadas ni vídeos atribuidos a fuentes sin verificar.
- La evolución prevista incluye un backend real, sincronización y un catálogo revisado. Estas funciones no están simuladas en este prototipo.

Las pruebas de interfaz con DOM se incluyen en `npm test`. Para la prueba con navegador ejecuta primero `npm run build`; `npm run test:e2e` inicia la vista previa y prueba móvil y escritorio. Usa Chrome del sistema cuando está disponible, o el Chromium instalado con el comando anterior. Puedes indicar otro ejecutable mediante `CHROME_PATH`. Las capturas se guardan en `test-results/`.

## Estructura del catálogo

`src/catalogue.js` contiene los ejemplos sustituibles: `id` estable de ejercicio, `video: { id, url }`, `tags`, `muscles`, `description`, `equipment`, `zones` y `alternativeId`. El historial conserva una copia de los datos y las series de cada sesión; cambiar el vídeo no cambia el identificador del ejercicio. Las URLs de muestra son `null`. El selector de vídeos de producción y la importación del catálogo se añadirán al recibir tus materiales.

El generador inicial usa objetivo, días, tiempo y material. Las sugerencias de carga se muestran al revisar una sesión: todavía no se trasladan automáticamente a la semana siguiente. La planificación de recuperación a largo plazo, las recomendaciones con todas las etiquetas del catálogo y la progresión entre semanas quedan para la siguiente iteración del algoritmo.
