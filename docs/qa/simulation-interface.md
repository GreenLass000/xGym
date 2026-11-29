# Matriz del prototipo de diseño

Desde la raíz del repositorio, con Node 24, dependencias instaladas y Chromium:

```sh
node tests/simulation/screen-matrix.mjs
```

La prueba abre `docs/design/prototype.html` y acciona los controles del laboratorio con sus datos ficticios en memoria. Puedes indicar un ejecutable de Chromium con `CHROME_PATH`. El prototipo se abre sin servidor.

La prueba comprueba los 61 identificadores exactos, los cinco estados seleccionables y sus títulos, encabezados y marcadores visibles. Verifica además el foco tras navegar, la activación por teclado del botón Inicio, los errores JavaScript y el desbordamiento horizontal del documento. Para el reflujo toma ocho pantallas en claro y oscuro, a 320, 390, 768 y 1440 px, con un total de 64 disposiciones.

El estado sin conexión se reproduce mediante el selector del prototipo. La desconexión real se comprueba en la aplicación local con `npm run test:offline`. La auditoría visual y humana de la aplicación conserva el alcance documentado en [Aceptación v1](acceptance-v1.md).
