# Revisión y corrección del modelo de planificación · 16 de diciembre de 2026

Plan de referencia: `docs/superpowers/plans/2026-12-12-algoritmo-de-planificacion-xgym.md` (apartados 7 y 8).

## 1. Resumen

- La red experimental apenas entrenaba y el motor de reglas tenía un defecto real de poda. Los dos están corregidos y probados.
- El simulador (§7.5) queda terminado, con la entrada privada por línea de órdenes habilitada. El flujo anual para los archivos de Harbiz se ha rehecho.
- **Entrenado y evaluado con el historial real** mediante el flujo anual (apartado 5.5): la red queda en F1 18,5 %, por debajo de «frecuencia por día de las últimas 4 semanas» (25,0 %) y de «repetir la semana anterior» (23,8 %). Veredicto **«Sin mejora demostrada»: conservar las reglas.**
- El resto de cifras (apartados 5.1 a 5.4) son de datos sintéticos. V2 del plan (simulador `run.mjs` con copia autorizada de la aplicación) sigue abierto.
- Resultado sintético final del simulador: reglas v3 y red empatan en F1 80,0 %; veredicto **«Sin mejora demostrada»**. Antes de los cambios: reglas 0 %, red 33,3 %.
- Resultado sintético final del flujo anual (60 semanas con programa rotatorio): red F1 73,8 % frente a 72,5 % de «repetir la semana anterior»; veredicto **«Inestable»**.
- Nada se ha publicado. Las reglas v3 son un cambio de producto sin desplegar: producción sigue con las reglas v2 (`4e7d1384b157b042`). Los cambios están en el recurso compartido sin confirmar en git.

## 2. Alcance

| Hecho | No hecho |
|---|---|
| Diagnóstico medido de red, reglas, simulador y flujo anual | V2: simulador `run.mjs` con una copia de la aplicación (exige `recordedAt`) |
| Entrenamiento y evaluación del flujo anual con el historial real de Harbiz | Comparación con el motor de reglas sobre datos reales |
| Corrección de los cuatro componentes con TDD | Despliegue a producción |
| Revisión independiente de cada componente, con rondas de corrección | Revisión profesional de las reglas deportivas (§6.6) |
| Regresión completa, compilación y benchmarks sintéticos | `git commit` en el repositorio del recurso |

Ningún agente recibió historiales personales: el flujo real lo ejecutó el coordinador y a los agentes solo se les dio la estructura (nombres de campo y recuentos). Los artefactos del experimento se generaron fuera del repositorio.

## 3. Diagnóstico

Medido sobre el código original, con el caso sintético de semilla 42.

### 3.1. Red (`experiments/planning/network.js`)

- Entrenaba 50 pasos de descenso por gradiente de lote completo con tasa 0,01. La pérdida solo bajaba de 1,2227 a 0,8281.
- La parada temprana elegía la época 4: un pico de F1 de validación debido al azar de los pesos iniciales.
- Tenía dos capas ocultas; el plan fija una (§7.2).
- El simulador forzaba `epochs=50` y no pasaba las etiquetas de validación.

### 3.2. Motor de reglas (`src/planning/ranking.js`)

- F1 0 % en el sintético: proponía press y remo el lunes y sentadilla el jueves, cuando la persona hace sentadilla el lunes y remo el jueves.
- Causas: la cobertura de patrones obliga a incluir press; la continuidad no actuaba (exige variante comparable); el desempate final era alfabético.
- Defecto de poda: se conservaban ocho semanas parciales comparadas de forma miope. En la prueba exhaustiva nueva, el motor anterior difería del óptimo en 103 de 136 configuraciones pequeñas.

### 3.3. Simulador (`experiments/planning/run.mjs`)

- El mapa de puntuaciones ignoraba la variante.
- El modelo dependía de registros anotados después del corte, y las referencias cortaban por `updatedAt`.
- Una ruta UNC permitía escribir dentro del repositorio.
- La entrada privada estaba deshabilitada.

### 3.4. Flujo anual (`experiments/planning/year.mjs`, `archive.js`)

- Periodos fijos en el código (2025 entrenamiento, enero de 2026 prueba); el resto se descartaba sin aviso.
- Sin validación. La métrica se inflaba al predecir solo en días con sesión conocida.
- Fuga dentro de la semana, referencias débiles, superseries contadas pero no leídas, identificadores sin normalizar y cobertura dependiente de sesiones posteriores a la prueba.

## 4. Cambios

### 4.1. Red · `planning-network-3`

- Una capa oculta de 16 unidades ReLU y salida sigmoide.
- Adam de lote completo: tasa 0,01, β₁ 0,9, β₂ 0,999, ε 1e-8, L2 0,0001 sin sesgos.
- Límite de 400 épocas por defecto (máximo admitido 2000), paciencia 30 y mínimo de 50 épocas antes de aceptar una «mejor».
- Selección de época por F1 de validación; en empate, menor pérdida de validación ponderada sin L2.
- Columnas de entrada que nunca se activan en entrenamiento puestas a cero.
- Error de pérdida no finita con conjunto y época. Configuración validada antes de declarar datos insuficientes.
- `NETWORK_CONFIG` exportado y congelado; `model.config`, `bestEpoch` y `lossCurve` en el modelo.

### 4.2. Simulador

- Sin límite de 50 épocas; pasa `validation.y`.
- Puntuaciones por clave completa (fecha, ejercicio y variante); una clave ausente detiene la ejecución (`MISSING_SCORE`).
- Corte único por `recordedAt` para los cuatro métodos. Entrenamiento y validación solo con lo registrado antes del primer lunes de prueba.
- Misma ocupación muscular y misma evidencia de historial para las referencias que para reglas y red.
- `InvalidRunError` con método, semana y código estable.
- Veredicto (`decide`) contra la mejor referencia, con detección de ventaja inestable.
- Huella del código por importaciones recursivas (26 archivos).
- Entrada privada: `--input <snapshot.json> --config <config.json> --out <dir>`. Configuración y snapshot con claves cerradas, una sola cuenta, filas sin `recordedAt` rechazadas con recuentos, rutas UNC rechazadas, pertenencia al repositorio comprobada por identidad de directorio, sin identificadores en los mensajes.
- Cambios menores en `baseline.js` (corte por `recordedAt`, ocupación y exposiciones opcionales) y `report.js` (panel «Decisión»).

### 4.3. Flujo anual · `planning-year-3`

```
node experiments/planning/year.mjs prepare  --archive <a.json> [--archive <b.json> ...] --out <dir-privado> [--on-conflict latest] [--owner <alias>]
node experiments/planning/year.mjs fit      --rows <rows.json> --model <model.json> [--issues <i.json>] [--seed 42] [--max-epochs N] [--end AAAA-MM-DD]
node experiments/planning/year.mjs evaluate --rows <rows.json> --model <model.json> --out <results.json> [--issues <i.json>]
```

- Partición por los datos: últimas 4 semanas de prueba, 4 anteriores de validación, resto de entrenamiento. Sin fechas fijas.
- Cinco métodos con la misma política de días por semana (D) y ejercicios por día (K): `network`, `weekday-frequency`, `weekday-frequency-4w`, `last-week`, `global-frequency`.
- Predicción sobre todos los días evaluables. Los tramos de más de 14 días sin sesión se dan por no registrados. Métricas secundarias `allDaysEvaluable` y `conditionalOnKnownDays`.
- `prepare` acepta varios archivos, deduplica, resuelve conflictos y normaliza identificadores (`{$oid}`, números, texto).
- Acepta dos formatos de archivo: `{events, workoutSnapshots}` y el mensual real de Harbiz `{ok, result: [eventos con `workout` incrustado]}`. En este último la sesión se identifica por el `_id` del evento, las entradas `block` sin hijos se cuentan como cabeceras y un `partiallyCompleted` cuenta si tiene al menos una serie válida.
- Entradas no `simple` (superseries, circuitos): despliegue conservador. Solo baja por `exercises`, `children`, `items` y `subExercises`; ante cualquier duda deja el día sin evaluar (`NOT_SIMPLE`) y lo cuenta por motivo.
- Veredicto contra la mejor de todas las referencias, recalculada al quitar cada semana.
- Salidas con permisos restringidos, rechazadas dentro del repositorio. `names.json` (seudónimo → nombre) no debe salir de la máquina.

### 4.4. Motor de reglas · reglas v3

- Poda por cubetas: las semanas parciales compiten solo con las que tienen las mismas sesiones generadas, patrones cubiertos y sesiones que aún condicionan fechas futuras (víspera y límite de 4 sesiones por músculo en 7 días).
- Presupuesto de 2048 combinaciones por fecha, con un mínimo de ocho semanas parciales. Topes de 32 candidatos y 256 combinaciones sin cambios.
- Criterio nuevo de hábito: movimientos hechos ese día de la semana al menos 2 veces en los 28 días anteriores. Es el último desempate antes de la identidad; no se aplica con la red.
- Desempates por unidades de código, sin depender del idioma del navegador.
- Tiempo sumado en millonésimas enteras, para que el orden de la suma no decida.
- Orden de criterios: días, patrones, preferencias, continuidad (o media de la red), duplicados, cambios de material, tiempo, movimientos, fechas preferidas, hábito, identidad.
- `RULE_LIMITS.version` pasa de 2 a 3. Los límites de seguridad no cambian.

## 5. Benchmarks (sintéticos)

### 5.1. Simulador, semilla 42, 28 días de prueba

Aciertos / propuestas / realizados y F1.

| Método | Antes | Después |
|---|---|---|
| catalogue-order | 4/16/8 · 33,3 % | 4/16/8 · 33,3 % |
| weekday-frequency | 8/16/8 · 66,7 % | 8/16/8 · 66,7 % |
| rules | 0/12/8 · 0 % | 8/12/8 · 80,0 % |
| network | 4/16/8 · 33,3 % | 8/12/8 · 80,0 % |

- Red: mejor época 308 de 338 ejecutadas; antes, época 4. Pérdida de entrenamiento de 1,1459 a 0,1156 en 400 épocas; AUC de entrenamiento 0,9967 (antes 0,912).
- Red frente a `weekday-frequency`: +13,3 puntos de F1, 4 semanas ganadas de 4. Frente a `rules`: 0 puntos, 4 empates.
- Veredicto: «Sin mejora demostrada» (mejor referencia: `rules`). Cero incumplimientos. La red propone los mismos ejercicios que las reglas en todos los días (`networkChanged: false`); solo cambia el orden dentro del día.
- Dos ejecuciones dan `informe.html` y `resultados.json` idénticos byte a byte, en unos 9 segundos cada una.
- Techo estructural del caso: F1 80 %, porque la cobertura de patrones añade un tercer ejercicio que la persona no hace.
- El 80 % de `rules` se debe solo al criterio de hábito: sin él, todas las semanas válidas empatan y el desempate por identidad devuelve el 0 %.

### 5.2. Flujo anual, 60 semanas sintéticas

Conjunto: 169 sesiones, 1210 filas, 87 ejercicios, programa que rota cada 5 o 6 semanas, 82 entradas no simples y un hueco de 23 días. Entrenamiento del 6 de octubre de 2025 al 4 de octubre de 2026 (52 semanas), validación hasta el 1 de noviembre, prueba del 2 al 29 de noviembre de 2026.

| Método | Coinciden | Acierto | Cobertura | F1 |
|---|---|---|---|---|
| network | 59 | 67,0 % | 81,9 % | 73,8 % |
| last-week | 58 | 65,9 % | 80,6 % | 72,5 % |
| weekday-frequency-4w | 57 | 64,8 % | 79,2 % | 71,3 % |
| weekday-frequency | 44 | 50,0 % | 61,1 % | 55,0 % |
| global-frequency | 23 | 26,1 % | 31,9 % | 28,7 % |

88 propuestas y 72 realizados por método; 27 de 28 días evaluables.

- Entrenamiento: 20.797 ejemplos (857 positivos), mejor época 91 de 121, F1 de validación 74,1 %, D = 3, K = 8, 62 segundos.
- Red frente a `last-week`: +1,3 puntos; 1 semana ganada, 1 empatada, 2 perdidas. Veredicto «Inestable».
- Con todos los días como evaluables, `last-week` (75,0 %) supera a la red (73,9 %).
- En 11 conjuntos del revisor (8 con rotación, 3 con ruido): red 38,6 % de F1 medio, `last-week` 37,5 %, `weekday-frequency-4w` 28,1 %. «Mejora» en 1 de 11.

### 5.3. Selección de época con ruido (60 semillas, revisor de la red)

| Regla | F1 de prueba medio |
|---|---|
| Original (primer pico de F1) | 0,232 |
| Nueva (mínimo de 50 épocas) | 0,296 |
| 400 épocas fijas | 0,321 |

Queda una brecha frente a 400 épocas fijas. No se ajustó más para no sobreajustar la regla a datos sintéticos.

### 5.4. Motor de reglas

| Medida | Antes | Después |
|---|---|---|
| Configuraciones pequeñas distintas del óptimo | 103 de 136 | 0 de 200, más 0 de 120 aleatorias |
| Oráculo del revisor (1.838 configuraciones) | — | 0,38 % no óptimas, todas por presupuesto agotado |
| Incumplimientos de seguridad (1.840 configuraciones y 250 bloques) | — | 0 |
| `rankWeeks`, 120 ejercicios y 7 días, peor caso | 7.845 ms | 223 a 613 ms |
| Bloque de 12 semanas | 20 a 312 s | 10 a 13 s |

### 5.5. Flujo anual con el historial real

Entrada: 13 archivos mensuales de Harbiz (octubre de 2025 a noviembre de 2026; falta abril de 2026), una sola cuenta. La exportación es del 15 o 16 de noviembre de 2026.

Formato real, distinto del previsto: cada archivo es `{ok, result: [eventos]}` con el entrenamiento incrustado en el evento, y la lista de ejercicios es plana, con entradas `block` que son cabeceras de sección. `prepare` se adaptó para aceptarlo (apartado 4.3).

| Preparación | Recuento |
|---|---|
| Eventos | 410 (357 entrenamientos, 53 de otro tipo) |
| Entrenamientos no completados | 134 |
| Sesiones | 223, del 22 de octubre de 2025 al 16 de noviembre de 2026 |
| Filas de ejercicio hecho | 2.000 |
| Entradas no hechas (`missed`) | 123 |
| Parciales sin serie válida, descartadas | 14 |
| Cabeceras de bloque ignoradas | 458 |
| Días sin evaluar por estructura dudosa | 0 |

Partición (55 semanas completas): entrenamiento del 27 de octubre de 2025 al 20 de septiembre de 2026 (47 semanas), validación hasta el 18 de octubre, prueba del 19 de octubre al 15 de noviembre de 2026.

Entrenamiento: 22.469 ejemplos (1.431 positivos), 43 características, mejor época 87 de 117, F1 de validación 38,0 %, D = 5 días por semana, K = 9 ejercicios por día, 52 segundos. Hay un tramo de 48 días sin cobertura (el mes que falta).

Prueba: 28 de 28 días evaluables, 180 propuestas y 156 realizados por método.

| Método | Coinciden | Acierto | Cobertura | F1 |
|---|---|---|---|---|
| weekday-frequency-4w | 42 | 23,3 % | 26,9 % | 25,0 % |
| last-week | 40 | 22,2 % | 25,6 % | 23,8 % |
| network | 31 | 17,2 % | 19,9 % | 18,5 % |
| weekday-frequency | 27 | 15,0 % | 17,3 % | 16,1 % |
| global-frequency | 14 | 7,8 % | 9,0 % | 8,3 % |

- Red frente a la mejor referencia (`weekday-frequency-4w`): −6,5 puntos de F1; 0 semanas ganadas, 2 empatadas, 2 perdidas. Frente a `last-week`: −5,4 puntos; 1 ganada, 1 empatada, 2 perdidas.
- **Veredicto: «Sin mejora demostrada». Conservar las reglas.**
- Suponiendo conocidos los días con sesión, el orden no cambia: `last-week` 34,7 %, `weekday-frequency-4w` 34,0 %, red 26,0 %.
- Techo de cualquier método basado en el historial: 61 de las 159 filas de la prueba (38 %) son de ejercicios que no se habían hecho nunca antes del periodo de prueba; 43 ejercicios distintos. El programa cambia y lo decide el profesional, no el historial.
- Solo 91 de las 159 filas son de ejercicios hechos en las cuatro semanas anteriores.
- Cuatro semanas de prueba son muy pocas: las diferencias entre métodos son de unos 10 aciertos.

Lectura: con este historial, las referencias simples de memoria reciente superan a la red, y todos los métodos aciertan poco porque el programa rota con ejercicios nuevos. No hay base para sustituir las reglas por la red.

Artefactos: `model.json`, `results.json` y `counts.json` quedan en `scripts/harbiz-extractor/datos-privados/modelo-anual-2026-12-16/` del recurso (carpeta ignorada por git). `rows.json` y `names.json` no se conservan; se regeneran con `prepare`.

## 6. Pruebas

Ejecutado sobre el árbol final con `node --test --test-isolation=none --test-force-exit tests/*.test.js` (Node 24, Windows).

| Momento | Pruebas | Pasan | Fallan |
|---|---|---|---|
| Antes de los cambios | 574 | 570 | 4 |
| Después | 674 | 674 | 0 |

- Los 4 fallos iniciales eran del entorno de trabajo, no del código: faltaban `scripts/library.js` y `public/` en la copia, una prueba de caché dependía de ellos y otra comprobaba permisos POSIX en Windows. Con los recursos presentes y esa prueba adaptada a Windows, no queda ninguno.
- La regresión completa (674) se ejecutó antes del último arreglo de una línea en `ranking.js`, que añade una prueba. Tras él se repitieron los cinco archivos del planificador (132 de 132) y el benchmark sintético, sin cambios.
- La adaptación al formato real añadió después 8 pruebas (total esperado 683); tras ella se ejecutaron `planning-archive`, `planning-year`, `planning-network` y `planning-metrics` (81 de 81), no la regresión completa.
- Unas 110 pruebas nuevas. Por archivo: `planning-network` 25, `planning-experiment` 40, `planning-year` 24, `planning-archive` 26, `weekly-ranking` 44, `planning-baseline` 15, `planning-report` 4.
- `npx vite build`: correcto. El paquete público no contiene código del experimento y lleva las reglas v3. Sigue el aviso de Vite por el tamaño del paquete principal (525 kB).
- No se ejecutaron los recorridos de navegador (`npm run test:e2e`) ni las pruebas de importación.

## 7. Agentes y revisiones

Por instrucción del usuario para esta sesión, todos los agentes usaron Opus o Fable, en lugar del reparto Luna/Terra/Sol del apartado 0.1 del plan. Cada componente lo revisó el otro modelo.

| Componente | Autor | Revisor | Rondas | Estado |
|---|---|---|---|---|
| Red (N2) | Fable | Opus | 2 | Aprobado |
| Simulador (N4) | Opus | Fable | 3 | Correcciones de la segunda revisión aplicadas; sin tercera revisión |
| Flujo anual (Y1) | Fable | Opus | 3, más la adaptación al formato real | Correcciones de la segunda revisión aplicadas; sin tercera revisión |
| Motor de reglas (R4) | Fable | Opus | 3 | Segunda revisión: seguridad y poda correctas; su único hallazgo menor está aplicado |

Además, una auditoría de solo lectura (Opus) de reglas y flujo anual antes de empezar.

Hallazgos principales de las revisiones, todos corregidos:

- Red: pico temprano de F1 elegido como mejor época; entradas muertas con peso aleatorio; pruebas que no detectaban 17 mutaciones (ahora 30 de 31; la restante es equivalente).
- Simulador: escritura en el repositorio por ruta UNC; dependencia de registros tardíos; variante ignorada; ocupación contada dos veces en las referencias.
- Flujo anual: referencias débiles (el veredicto decía «Mejora» en 11 de 11 conjuntos; ahora en 1); superseries; identidad; cobertura dependiente del futuro; despliegue que creaba ejercicios no realizados.
- Motor de reglas: desempate dependiente del idioma; hábito que premiaba un movimiento redundante (contra §8.2.3); mutación de la víspera sin prueba.

## 8. Desviaciones del plan y riesgos

Desviaciones:

- §7.2 y §8.3 fijaban descenso por gradiente, 50 épocas, paciencia 5 y «preferir la primera en empate». Con eso la red no aprendía. Se sustituye por la configuración del apartado 4.1; el plan queda actualizado.
- El criterio de hábito no estaba en §8.2.3. Se añade como último desempate y queda documentado en el plan. Introduce en las reglas una señal parecida a la de la referencia `weekday-frequency`.
- El flujo anual no figuraba en el plan; ya existía en el repositorio y se ha rehecho.

Riesgos y límites conocidos:

- **Datos reales solo en el flujo anual**, con una cuenta y cuatro semanas de prueba. El simulador con reglas y red (`run.mjs`) no se ha ejecutado con datos reales.
- La adaptación de `prepare` al formato real no pasó por revisión independiente (sí por pruebas: 26 en `planning-archive`, 24 en `planning-year`, y 17 mutaciones detectadas según su autor).
- En el formato real no hay instante de finalización: la fecha de la sesión es la programada del evento.
- **Reglas v3 sin publicar ni revisar por un profesional.** Si se despliega el código del recurso, v3 queda activa: no hay bandera. Las propuestas guardadas con v2 siguen siendo aprobables (los límites son idénticos); `approveProposal` no lee la versión.
- El motor calcula en el hilo principal. Un bloque de 12 semanas tarda 10 a 13 s en escritorio; en un móvil puede congelar la interfaz.
- El presupuesto de 2048 evaluaciones hace heurísticos los casos grandes. Las alternativas no son necesariamente la segunda y tercera mejores.
- El orden de los ejercicios dentro del día cambia respecto a v2.
- `src/planning/history.js` (línea 39) todavía ordena sesiones con `localeCompare`; ese orden decide cuál de dos duplicados se conserva y depende del idioma. No se ha tocado.
- La explicación de hábito aparece solo si el hábito decidió; puede faltar en algún caso en que sí decidió.
- Con duraciones distintas por ejercicio, el hábito decidirá menos veces que en el sintético.
- En el historial real no apareció ninguna superserie con miembros (`supersetExercises` siempre vacía). Si aparecen, `prepare` las cuenta sin desplegarlas.
- La entrada privada de `run.mjs` exige `recordedAt`, que la aplicación no guarda (solo `updatedAt`). Para el historial de Harbiz se usa el flujo anual.
- Un `rows.json` preparado con una versión anterior del despliegue sería aceptado por `fit`: hay que repetir `prepare`.
- El gradiente es 0 fuera del recorte de probabilidades. La versión de la red sigue en `planning-network-3` aunque la puesta a cero de entradas muertas cambia los pesos para una misma semilla.
- La comprobación de permisos 0600 no se puede verificar en Windows.

## 9. Repetir el entrenamiento con los datos reales

Desde la raíz del repositorio, con los archivos mensuales de Harbiz en una carpeta privada fuera del repositorio:

```powershell
$priv = 'C:\ruta\privada\fuera\del\repo'
$archivos = Get-ChildItem "$priv\history_*.json" | Sort-Object Name | ForEach-Object { '--archive'; $_.FullName }
node experiments/planning/year.mjs prepare @archivos --out "$priv\year"
node experiments/planning/year.mjs fit --rows "$priv\year\rows.json" --model "$priv\year\model.json"
node experiments/planning/year.mjs evaluate --rows "$priv\year\rows.json" --model "$priv\year\model.json" --out "$priv\year\results.json"
```

- Si `prepare` informa de conflictos, repetir en una carpeta nueva con `--on-conflict latest`.
- Revisar `counts.json` antes de `fit`.
- `fit` usa solo semanas completas. `--end AAAA-MM-DD` alarga la última semana si hace falta; no puede ser anterior a la última sesión.
- Falta el archivo de abril de 2026 en la carpeta de datos; el hueco se trata como tramo sin cobertura.

## 10. Entrega

Archivos cambiados (15) respecto al estado del recurso al empezar:

- `experiments/planning/`: `network.js`, `run.mjs`, `baseline.js`, `report.js`, `archive.js`, `year.mjs`.
- `src/planning/`: `ranking.js`, `planner.js`.
- `tests/`: `planning-network`, `planning-experiment`, `planning-baseline`, `planning-report`, `planning-year`, `planning-archive`, `weekly-ranking` (`.test.js`).

Más este documento, el plan actualizado y `.superpowers/sdd/algoritmo-xgym/progress.md`.

Sin `git commit` en el recurso y sin despliegue. Las copias de trabajo locales se borraron al terminar.
