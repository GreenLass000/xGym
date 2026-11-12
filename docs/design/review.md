# Revisión del diseño XGym v1

**Diseño preparado para revisión. Aprobación del usuario PENDIENTE.** No se inicia tarea 3 ni desarrollo de la aplicación.

[Prototipo navegable](prototype.html) · [Especificación y decisiones](../superpowers/specs/2026-11-12-actualizacion-xgym-design.md) · [61 pantallas y estados](screen-state-matrix.md).

Para explorar: abrir `prototype.html` directamente o servir el repositorio por HTTP. El laboratorio del pie permite elegir 61 IDs, cinco estados, claro/oscuro/wireframe y F01–F10. Los botones internos permiten recorrer consentimiento, aprobación de plan, series/descanso, alarma, importación parcial, vídeo pendiente, revocación de permisos, conflicto y cambio de cuenta. El recorrido «siguiente» es una guía de revisión; no ejecuta ni aprueba decisiones en nombre del usuario.

## Evidencia y reproducción

Entorno: Node 24.21.0, Playwright Core 1.60.0, Chromium 148 instalado mediante el CLI ya presente (sin modificar dependencias). Servidor local `python3 -m http.server 4176 --bind 127.0.0.1`. Ejecutar desde la raíz:

```bash
/home/marcos/.nvm/versions/node/v24.21.0/bin/node docs/design/qa/check-design.mjs
```

[Script de QA de diseño](qa/check-design.mjs) · [Resultado detallado](qa/results.json) · [Contrastes calculados](qa/contrast.json). Estos archivos son evidencia del prototipo, adicionales a los cuatro entregables; no amplían los tests de producto.

La pasada final comprueba 61 IDs × 5 estados × 4 tamaños = **1.220 combinaciones en modo claro**, sin scroll horizontal ni controles de formulario/botón visibles menores de 44×44 px. Los checkbox de 22 px se encuentran dentro de etiquetas clicables ≥44 px. Comprueba también navegación real de F01–F10, tres series conservadas al alternar vistas, descanso automático, reapertura simulada, permisos y revocación, alarma que bloquea recomendaciones, validación manual de vídeo, informe parcial, conflicto y recuperación, búsqueda, favoritos 4–5, teclado/Enter, foco y ausencia de storage/workers. **Resultado de la entrega inicial (commit7c6e3f9): 48/48 checks, 0 fallos, 0 errores JavaScript, 0 desbordes y 0 controles por debajo del mínimo. Chromium 148.0.7778.96; ejecución 2026-11-12T21:44:23.923Z.** El resultado JSON registra cada aserción.

El cálculo WCAG de luminancia sobre **21 parejas de texto/fondo** pasa 4,5:1 en todas; mínimo **5,46:1**. Se ajustaron verdes y morados de texto y se mantuvo coral decorativo. Los gráficos usan datos/etiquetas y las ausencias llevan «sin datos». Este control de tokens y foco no equivale a una auditoría WCAG completa con tecnologías de asistencia; esa validación sigue pendiente.

## Capturas revisables

| Referencia | Evidencia |
|---|---|
| Inicio móvil | [390×844](qa/home-390x844.png), [360×800](qa/home-360x800.png) |
| Inicio escritorio | [1280×800](qa/home-1280x800.png), [1440×900](qa/home-1440x900.png) |
| Oscuro | [Móvil](qa/home-dark-390x844.png), [Escritorio](qa/home-dark-1440x900.png) |
| Sesión / propuesta | [T02](qa/T02-390x844.png), [P05](qa/P05-390x844.png) |
| Mapa / importación / privacidad / personal | [C01](qa/C01-390x844.png), [A03](qa/A03-390x844.png), [O06](qa/O06-390x844.png), [D01](qa/D01-390x844.png) |
| Kit visual | [Componentes y tokens](qa/visual-kit-390x844.png) |
| Wireframes seis módulos | Archivos `qa/wireframe-{I01,P01,T02,C05,E01,D01}-{390x844,360x800}.png` |

Se inspeccionaron visualmente Inicio 360 y 1440, Inicio oscuro, T02 final, propuesta P05, mapa C01 y kit visual; las demás capturas complementan la revisión humana. Las capturas de página completa muestran la barra fija a la altura de la primera ventana; durante navegación la página se desplaza por debajo y mantiene margen final para evitar que el último control quede tapado.

## Incidencias encontradas y correcciones

| Hallazgo | Corrección / verificación |
|---|---|
| Navegación inferior con icono al lado de etiqueta, especialmente apretada a 360 | Columna explícita icono/etiqueta, espacio y cinco destinos; capturas móvil y controles ≥44. |
| Días del mini calendario/mes de 35–40 px | Retícula usa ancho móvil disponible y siete objetivos ≥44, sin ocultar columnas. |
| Cabecera offline desbordaba 6 px en 360 | Acceso de sincronización compacto de 44 px, etiqueta visual solo en escritorio; aria-label conservada. |
| Botones flecha de reordenar eran de 41,5 px | Mínimo global de 44 px. |
| Foco de `main` dibujaba borde alrededor de toda la página | Main mantiene foco programático y salto de navegación; controles muestran contorno 3 px. |
| Aviso del vídeo de muestra quedaba recortado por relación 16:9 | Bloque de muestra con altura mínima y ancho adaptable; se verifica `scrollHeight <= clientHeight`. |
| Primera corrección de vídeo con altura + aspect-ratio provocó desborde | Se eliminó aspect-ratio rígido; nueva pasada completa verifica las rutas T02/B02/C05 y tamaños. |
| Asserción QA esperaba en P01 un texto exclusivo de I01 | Se corrigió a «Viernes · Tren superior», comportamiento mostrado al aprobar. |

## Resultado de los recorridos

F01 usa acceso de demostración y consentimiento independiente; ningún correo o Google real. F02 comienza desde Inicio en **una acción**, registra 3 series, descansa, alterna lista/protagonista y conserva marcas en la memoria de esta pestaña. F03/F05 requieren aprobación para cambiar el escenario semanal y conservan el original como referencia. F04 bloquea actividad al marcar alarma y permite resultado cuando no la hay. F06 presenta piloto, datos sin confirmar, vídeo pendiente y aceptación antes del rango completo. F07 revoca permisos sin bloquear entrenar y no deduce REM. F08 conserva el estado offline al registrar y abrir descanso, reconecta de forma simulada, resuelve por serie y ofrece versión anterior. F09 guarda objetivo/victoria/diario de demo por cuenta; la revisión lleva al progreso personal. F10 retira la vista anterior, muestra acceso demo y no enseña series/diario/objetivo de la otra cuenta.

## Límites que requieren validación posterior

- La memoria de esta pestaña conserva series al navegar, pausar y **simular** reapertura. Cerrar o recargar realmente reinicia la demo. No se acredita persistencia, cierre/reinicio real ni almacenamiento offline protegido (R09).
- No existe backend ni conexión real a Google/email, Harbiz, vídeo, IA, Health Connect o nube. No se acredita sincronización, deduplicación real, permisos de fuentes, costes o cifrado. R01–R12 requieren sus pruebas técnicas.
- Vídeos ilustrados, datos, gráficas, cobertura 96%/3 de4 semanas y conflictos son ejemplos ficticios rotulados. Los informes descargables contienen solo esa muestra.
- El mapa es una representación 2D simplificada por regiones; subzonas textuales varían según zona. Detalle anatómico exhaustivo y eventual3D requieren refinamiento/revisión.
- Colecciones, orden/tamaño de portada, algunos ajustes, adjuntos, versiones y revisión semanal muestran controles y confirmaciones de diseño; no construyen un repositorio completo. Las series, objetivo, mini victoria y diario sí comparten memoria de la cuenta demo. No se debe confundir la exploración del prototipo con implementación final.
- No se realizó prueba de lector de pantalla, dispositivos Android reales ni sesión de usabilidad con usuario. El contraste medido, foco, etiquetas, controles táctiles y QA de navegador aportan evidencia parcial de accesibilidad.

## Aprobación humana

| Campo | Estado |
|---|---|
| Persona que aprueba | Usuario; todavía sin respuesta explícita |
| Fecha / mensaje | Pendiente |
| Alcance a revisar | Identidad visual, navegación, 61 pantallas/estados, móvil/escritorio, F01–F10 y límites |
| Cambios solicitados | Pendientes de revisión |
| Desarrollo autorizado por esta revisión | **No. Tarea3 bloqueada hasta aprobación explícita** |

Para registrar aprobación deberá citarse el mensaje del usuario, fecha y alcance, junto con cambios solicitados o exclusiones. Solicitar el plan o producir este diseño no equivale a aprobarlo.


## Corrección de revisión · ronda1

Los cuatro Important y los dos Minor de la revisión técnica se reprodujeron mediante regresiones UI. Evidencia [RED](qa/red-results.json):40checks y28fallos, sin errores de navegador, antes de modificar el prototipo. Evidencia [GREEN focalizado](qa/fix-results.json):40/40checks,0fallos. Son ejecuciones focalizadas, sin barrido de1.220 renders; algunas etiquetas heredadas del encabezado de esos snapshots no representan un barrido. El script actual solo registra esas aserciones geométricas cuando realmente ejecuta el barrido.

| Hallazgo | Corrección concreta |
|---|---|
| Important1 · elección/calendario | A mueve superior a viernes y piernas a domingo; B deja dos sesiones y retira jueves; C marca jueves omitida y conserva sábado/domingo. Cambiar selector cambia antes/después. Aprobar actualiza un único plan de la cuenta usado por Inicio, mini semana, semana y detalle del jueves; cancelar no cambia ese plan. Se conserva la versión anterior explícita. |
| Important2 · consentimiento | Sueño, pasos/distancia y FC tienen tres estados independientes por cuenta. La vista de cada dato respeta su permiso; FC concedida sin lecturas no inventa valores. Privacidad «desactivado» oculta contenido y controles de registro de sueño/ciclo/diario y los handlers impiden guardar. |
| Important3 · región | Solo hombro dispone de comodín en esta muestra. Rodilla, cadera, espalda y pantorrilla muestran «Sin opción validada para esta zona», sin vídeos de hombros; descanso sigue disponible y la alarma bloquea la recomendación. |
| Important4 · cuentas | Zona, frente/espalda, alarma, registro/valoración, modo, plan/propuesta, permisos, importación y decisión de vídeo pertenecen al objeto de su cuenta en memoria. Sam no hereda decisiones de Alex; volver a Alex recupera su contexto. El cambio también detiene el reloj de la vista anterior. |
| Minor1 · reloj | Estado explícito de pausa; editar +/-15 no reinicia el intervalo. Regresión verifica el valor después de1,2s. |
| Minor2 · historial | Registro conserva zona/subzona, tipo, intensidad, fecha, nota y valoración elegida. C04 muestra los valores exactos de esa cuenta; sin registro muestra ausencia honesta. |

La aprobación humana sigue pendiente. Las correcciones solo afectan al prototipo en memoria: no crean app, backend, servicios ni almacenamiento real.

**Verificación final de la ronda:** 85/85 checks;1.220 renders;0 fallos,0 errores JavaScript,0 desbordes y0 controles por debajo del mínimo. Chromium148.0.7778.96;2026-11-12T21:57:25.276Z. Se ejecutó una sola vez el barrido completo tras el refactor; incluye las regresiones de las seis observaciones además de los recorridos anteriores. Los21 pares de contraste no cambiaron y conservan su medición previa; no se amplía la afirmación a WCAG integral.
