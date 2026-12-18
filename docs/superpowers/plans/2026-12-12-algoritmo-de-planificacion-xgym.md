# Plan de implementación del algoritmo de ejercicios y semanas de xGym

> **Para quienes ejecuten el plan**  
> Usar `superpowers:subagent-driven-development` por tareas. Las casillas del apartado 8.5 registran el avance.

**Objetivo**  
Proponer una semana que encaje con el calendario de cada persona, el material disponible, sus objetivos y lo que realmente ha entrenado. Explicar por qué se elige cada ejercicio, qué cambia respecto a la última sesión comparable y cuándo faltan datos para decidir.

**Arquitectura**  
Un motor local de reglas transforma el historial de la cuenta en evidencia por ejercicio, filtra candidatos, compara semanas completas y prepara una propuesta revisable. La misma evidencia alimenta la recomendación de la sesión y la planificación semanal. Solo la aprobación modifica el plan vigente. En paralelo, una red neuronal local de uso experimental ordena ejercicios para contrastar sus predicciones con semanas ya registradas. El apartado 7 define el experimento y su porcentaje de acierto.

**Tecnologías**  
JavaScript modular, Node.js 24 o superior, IndexedDB a través de los servicios existentes, Vite, `node:test` y Playwright. La primera versión funciona sin enviar el historial a un servicio externo.

**Referencias**  
[Documento maestro y reglas de producto](2026-11-12-actualizacion-documento-maestro-v1.md) y [plan de integración visual](2026-12-12-integracion-estilo-plantillas-xgym.md). Este documento complementa ambos y se puede ejecutar por separado.

## 0. Reglas de ejecución y reparto obligatorio

**Estado** — P0, P1 y P2 completados y revisados. Los siguientes bloques son R1 y R2. La primera entrega es el motor de reglas y la segunda es el experimento privado. Pueden evaluarse por separado. El éxito de una entrega no autoriza la activación de la otra.

### 0.1. Modelos y permisos

| Función | Modelo exacto | Esfuerzo | Responsabilidad |
|---|---|---|---|
| Coordinación | Modelo actual de la conversación principal | El de la sesión en curso | Mantener el plan, asignar archivos, resolver dependencias, comprobar resultados y decidir el cierre |
| Implementación acotada | `gpt-6-luna` | `medium` | Casos de prueba, transformaciones de formato cerrado, métricas e informes |
| Implementación compleja | `gpt-6.1-terra` | `high` | Historial, reglas, integración, red neuronal, depuración y decisiones de arquitectura |
| Revisión de cada tarea y revisión final | `gpt-6.2-sol` | **`low`** | Revisar requisitos, código y evidencias con independencia del implementador |

Esta distribución sustituye la propuesta anterior de usar Astra en todas las tareas del algoritmo. El coordinador continúa en la conversación actual, sin crear otro coordinador ni imponer un modelo fijo a sesiones futuras.

**Excepción local para la revisión.** Tanto `AGENTS.md` como `.codex/agents/reviewer.toml` indican `high`. Para este plan prevalece la instrucción del usuario de usar Sol en `low`. El rol preconfigurado fija el esfuerzo y no admite sobreescritura. En una herramienta compatible con los parámetros de esta sesión, lanzar la revisión con estos valores explícitos y enviarle las instrucciones de revisión de 0.3.

```json
{
  "agent_type": "default",
  "fork_turns": "none",
  "model": "gpt-6.2-sol",
  "reasoning_effort": "low"
}
```

Para Luna y Terra usar respectivamente los roles `implementer-luna` e `implementer-terra` si sus valores coinciden con la tabla. Si se usan agentes genéricos, asignar explícitamente modelo y esfuerzo con contexto nuevo. Registrar los parámetros efectivos antes de cada tarea. Si un modelo no está disponible, informar del bloqueo, mantener la tarea pendiente y avanzar en los bloques independientes. Queda prohibida la sustitución silenciosa. No se modifica la configuración global ni la de otros planes.

### 0.2. Secuencia, propiedad de archivos y dependencias

Cada fila de implementación corresponde a un agente nuevo y una revisión Sol `low`. Los números remiten a los apartados 6 y 7. Las filas con las dependencias satisfechas se pueden ejecutar en paralelo. Se respetará el límite de sesiones del proyecto y del entorno. Ningún agente puede abrir otros agentes.

| ID | Responsable | Depende de | Archivos de escritura y resultado verificable |
|---|---|---|---|
| P0 | Coordinador | Inicio | Inventario, versiones, copia del estado previo, pruebas de partida y contratos del apartado 8 |
| P1 | Luna | P0 | `tests/fixtures/planning-history.js`. Casos sintéticos fechados con resultados esperados calculados a mano |
| P2 | Luna | P0 | `experiments/planning/baseline.js` y `tests/planning-baseline.test.js`. Congelar el comportamiento previo al cambio y la referencia de frecuencia |
| R1 | Terra | P1 | Historial y pruebas de la tarea 1. Separación por cuenta, origen, revisión y fecha |
| R2 | Terra | P1 | Candidatos y pruebas de la tarea 2. Lista válida por fecha y descartes explicados |
| R3 | Terra | R1 | Progresión y pruebas de la tarea 3. Mismo criterio al planificar y entrenar |
| R4 | Terra | P2, R1, R2, R3 | Planificador y pruebas de la tarea 4. Semana principal y hasta dos alternativas |
| R5a | Terra | R4 | `src/planning/proposals.js`, `src/domain/model.js`, `src/data/backup.js` y pruebas de servicio y modelo de la tarea 5. Cambios atómicos y compatibles con datos anteriores |
| R5b | Terra | R4 | `src/views/plan.js` y `tests/planning-ui.test.js`. Comparación y confirmación con el contrato acordado en P0 |
| R6 | Luna | R4 | `tests/planning-replay.test.js`. Reproducir calendarios y verificar los límites de la tarea 6 |
| N1 | Terra | R1, R2 | `dataset.js` y su prueba en 7.5. Ejemplos con fecha de corte y auditoría de datos futuros |
| N2 | Terra | P1 | `network.js` y su prueba en 7.5. Entrenamiento y predicción reproducibles sobre matrices sintéticas |
| N3 | Luna | P1 | `metrics.js` y su prueba en 7.5. Recuentos, denominadores y porcentajes comprobados a mano |
| N4 | Terra | P2, R4, R6, N1, N2, N3, N5 | `run.mjs` y la prueba de integración de 7.5. Ejecutar los cuatro métodos en idénticas condiciones |
| N5 | Luna | N3 | `experiments/planning/report.js` y `tests/planning-report.test.js`. Informe HTML y JSON con datos simulados y etiqueta de origen |
| V1 | Coordinador | R5a, R5b, R6, N4, N5 | Ejecutar las regresiones, comprobar el aislamiento y cerrar la configuración antes de evaluar datos reales |
| V2 | Terra | V1 y copia local autorizada | Ejecutar el experimento privado sin editar fuentes. Entregar recuentos, comparación y limitaciones |
| V3 | Sol `low` | V2 o bloqueo documentado de datos reales | Auditoría final de ambos bloques y veredicto independiente. Sin historial suficiente, dejar el resultado real pendiente |
| V4 | Coordinador | V3 | Resumen, evidencias, riesgos y decisión sobre cada entrega. Distinguir código verificado de calidad predictiva demostrada |

**Paralelismo práctico.** Iniciar P1 y P2 juntos. Dar prioridad a R1 y R2 para desbloquear R3 y R4. Aprovechar los huecos para N2 y N3, que no necesitan datos personales. R5a y R5b se integran tras sus revisiones y se prueban juntos. Si cambian las interfaces, el coordinador actualiza el contrato antes de reanudar consumidores. Solo un responsable modifica a la vez un archivo, incluidas las pruebas.

### 0.3. Reglas de trabajo y revisión

1. **Preservar la base.** Leer `AGENTS.md` y las guías aplicables. Guardar estado de Git, archivos nuevos y cambios anteriores, incluidos los del trabajo visual interrumpido. Ejecutar la línea base en Node 24. Registrar fallos existentes por separado. Evitar restauraciones globales y commits que arrastren trabajo ajeno.
2. **Asignar.** Entregar a cada agente el ID, objetivo, dependencias aceptadas, archivos exclusivos, firmas, casos y comando de verificación. Trabajar con datos sintéticos durante el desarrollo. Los agentes no reciben historiales personales.
3. **Probar primero.** Por cada cambio de comportamiento, escribir el caso que falla, registrar la causa, implementar lo mínimo, comprobar que pasa y simplificar manteniendo el resultado. Para una referencia de comportamiento existente, empezar por una prueba de caracterización. Documentación y configuración solo requieren validación estática.
4. **Entregar a revisión.** Registrar en `.superpowers/sdd/algoritmo-xgym/progress.md` el modelo, esfuerzo, archivos, decisiones, comandos, resultados y diferencias respecto al inicio de cada tarea. No incluir datos personales ni volcados de cuentas.
5. **Instrucción de Sol.** Leer el plan, el encargo, las reglas del proyecto y el cambio aislado. Verificar primero cumplimiento y después calidad, privacidad, regresiones y pruebas. Informar de gravedad, archivo, línea, reproducción y corrección esperada. No editar ni delegar. Emitir «aprobado», «requiere cambios» o «bloqueado por falta de evidencia».
6. **Corregir.** Devolver los hallazgos al implementador original. Repetir las pruebas afectadas y solicitar a Sol `low` una revisión de las correcciones. Una tarea bloqueada no habilita a sus dependientes. Registrar los hallazgos menores para la revisión final.
7. **Cerrar.** Revisar el conjunto integrado aunque las piezas hayan pasado por separado. No aprobar si hay filtración temporal, mezcla de cuentas, pérdidas de datos, violaciones de restricciones o resultados sin trazabilidad. Cualquier despliegue futuro de la aplicación seguirá el procedimiento de `AGENTS.md` y excluirá los experimentos y sus datos.

## 1. Qué debe cambiar

Hoy `src/planning/planner.js` filtra candidatos y usa `available.slice(0,count)` para repetir la misma lista en los días disponibles. Comprueba conflictos de calendario y frecuencia muscular. En paralelo, `src/planning/progression.js` estudia las últimas tres sesiones con datos suficientes cuando se solicita una progresión. La tarjeta de entrenamiento en `src/engine.js` muestra la última carga anotada en el ejercicio actual.

La mejora central es que **cada día se calcula con el historial acumulado y con el resto de la semana a la vista**. Un ejercicio puede seguir siendo adecuado aunque hoy no convenga repetirlo. La falta de datos puede impedir recomendar un peso sin impedir proponer el movimiento.

### Ejemplo de resultado con información ficticia

Una persona dispone de tres días de 30 minutos. Ya hizo el lunes una sesión con remo. El miércoles solo tiene material de casa y el viernes vuelve al gimnasio.

| Día | Propuesta que vería | Motivo comprobable |
|---|---|---|
| Lunes | Conservar la sesión y sus series | El entrenamiento ya se hizo y ocupa uno de los tres días |
| Miércoles | Elegir entre los movimientos de casa que cubran patrones pendientes | Se excluyen ejercicios que requieren máquinas. El trabajo del lunes ya cuenta |
| Viernes | Volver a considerar el remo si el calendario lo permite | Se recuperan las sesiones equivalentes y se explica si procede repetir o revisar el objetivo |

Si el catálogo no ofrece alternativas válidas, mostrar el hueco y el motivo. Si la persona cambia el miércoles, recalcular solo lo afectado y enseñar la diferencia antes de aplicar nada.

## 2. Información que entra en cada decisión

| Fuente | Uso propuesto | Límite |
|---|---|---|
| Perfil y preferencias | Objetivo, días, minutos, lugar, equipo y restricciones explícitas. Añadir disponibilidad por fecha y ejercicios preferidos o excluidos como opciones | Una preferencia nunca puede anular una exclusión |
| Plan vigente y calendario | Días ocupados, descansos protegidos, rutinas elegidas, sesiones en curso, cambios de lugar y modos especiales | No sustituir sesiones ya realizadas, iniciadas o bloqueadas |
| Series reales | Ejercicio, variante, fecha, series terminadas, kg y repeticiones reales frente al objetivo que regía entonces | Separar realizado, previsto y borrador. Cero es un dato y desconocido sigue siendo desconocido |
| Historial completo | Experiencia, últimas sesiones comparables, marcas verificables, frecuencia por patrón y grupo muscular, duración activa y regularidad | Conservar la trayectoria completa. Los máximos antiguos no fijan la carga de hoy |
| Importaciones de Harbiz | Añadir trabajo confirmado de lotes aceptados, con fecha, procedencia e identidad resueltas | No duplicar registros locales, editar la fuente ni interpretar periodos sin cobertura como inactividad |
| Catálogo y vídeos | Identidad canónica, alias aprobados, material, patrón, músculos y vídeo válido para el contexto | Nunca equiparar dos variantes por similitud de nombre ni inventar un ejercicio |
| Decisiones anteriores | Registrar qué alternativa eligió la persona y las preferencias que indicó expresamente | Rechazar una semana o saltarse un día no equivale a rechazar sus ejercicios |
| Sueño, ciclo, emociones, esfuerzo, dolor, molestias y diario | Mantener el tratamiento privado y las funciones de registro previstas por el maestro | No extraer reglas automáticas de notas o señales subjetivas. Sí respetar restricciones expresas y bloqueos existentes |

## 3. Reglas generales y trazabilidad

- Limitar las consultas a la cuenta activa y a la fecha local de corte. Separar hechos históricos de compromisos futuros. Al simular el pasado, excluir información que aún no se conocía.
- Mantener la versión de reglas y la procedencia de cada dato usado. Guardar identificadores y revisiones necesarios para explicar la decisión, evitando copiar notas privadas a las propuestas.
- Mantener inicialmente los límites de `RULE_LIMITS` como parámetros revisables del software. Actualmente se admiten 1–7 días, bloques de 1–12 semanas, hasta cinco movimientos por sesión, una estimación de diez minutos por movimiento sin historial comparable, separación de dos días y un máximo de cuatro sesiones por grupo en siete días móviles. Son reglas actuales del producto, pendientes de validación profesional para su uso deportivo.
- Presentar siempre un borrador con motivos y alternativas. Permitir rechazarlo sin alterar el calendario. Revalidar la información al confirmar.
- Los valores de ventanas, orden de prioridades y umbrales propuestos a continuación son decisiones iniciales de diseño. Versionarlos y contrastarlos con ejemplos históricos antes de activarlos.

## 4. Cómo se construye una propuesta

### A. Reconstruir lo realizado

1. Leer las sesiones de la cuenta y enlazar únicamente las series vigentes de cada sesión mediante `setIds`. Excluir borrados, revisiones sustituidas, marcadores vacíos y duplicados confirmados. Ante un posible duplicado no resuelto, mostrar la incidencia y evitar que eleve el cálculo de progresión.
2. Resolver el ejercicio por ID canónico o alias confirmado. Separar material, variante, unidades y significado de la carga. No comparar automáticamente una máquina con una barra, kilos por mano con kilos totales ni carga añadida con asistencia.
3. Contar las series terminadas de una sesión parcial para el trabajo ya hecho. Reservar las progresiones para sesiones completas y comparables. Los días omitidos no aportan volumen. Una sesión futura reserva tiempo, pero no genera rendimiento.
4. Mantener tres perspectivas. Todo el historial aporta contexto y referencias. Los últimos 28 días y los 28 anteriores permiten comparar regularidad y cobertura cuando los datos son suficientes. Los últimos siete días móviles sirven para comprobar frecuencia. Para progresión, tomar las últimas tres exposiciones comparables y mostrar sus fechas.
5. Tras una interrupción larga o una laguna de importación, distinguir «no entrenó» de «no tenemos registros». Como política inicial, si no hay exposición comparable reciente en 28 días, mostrar la última referencia con fecha y evitar incrementos automáticos en la propuesta.

### B. Elegir ejercicios y distribuirlos

1. Construir siete fechas desde el inicio elegido. Restar del cupo las sesiones ya comprometidas. Conservar los días que el usuario haya fijado. Consultar también los seis días anteriores y posteriores para evitar conflictos entre semanas.
2. Filtrar por vídeo validado, lugar, equipo, restricciones, exclusiones, tiempo y compatibilidad con los compromisos. Registrar cada motivo de exclusión. Comprobar la disponibilidad sin conexión sin desautorizar la consulta de registros anteriores.
3. Definir los patrones prioritarios del objetivo mediante una tabla versionada y revisada. Hasta disponer de ella, usar las rutinas elegidas y la clasificación verificada del catálogo. Evitar inferir carencias físicas a partir de ausencias en los datos.
4. Comparar combinaciones factibles por este orden. Primero cubrir los patrones prioritarios pendientes. Después favorecer continuidad con ejercicios comparables y preferencias explícitas. A continuación reducir repeticiones redundantes y cambios de material. Resolver empates por ID estable. El orden de carga del catálogo nunca decide.
5. Construir varias distribuciones de la semana y conservar inicialmente hasta ocho alternativas parciales por día. Probar otras fechas permitidas y cambios de ejercicio antes de dejar un hueco. Recalcular frecuencia, cobertura y tiempo tras cada asignación. Comparar con búsqueda exhaustiva en catálogos pequeños para detectar descartes erróneos.
6. **Duración personalizada (reglas v2, 13 de diciembre de 2026).** Usar la mediana del tiempo activo de las sesiones completas comparables de la cuenta anteriores al inicio del plan. Comparar ejercicio, variante, máquina, material, lugar y número de series. Descartar diferencias conocidas de repeticiones objetivo, descanso, unidad o significado de la carga. Excluir sesiones parciales, duplicadas, sin tiempo positivo o con series sin resolver.
   - El cronómetro mide la sesión entera. Cuando hay varios movimientos, repartir los segundos según la proporción de series de cada uno e indicar que es una aproximación. El tiempo ya incluye las pausas de descanso transcurridas con el cronómetro activo.
   - Si un movimiento carece de datos comparables, asignarle diez minutos y mostrar el motivo. Sumar los segundos y redondear hacia arriba una sola vez. Por ejemplo, tres sesiones de un solo movimiento de 6, 7 y 20 minutos dan una estimación de 7 minutos.
   - Respetar el presupuesto efectivo de cada fecha en la propuesta y sus alternativas. Si no cabe una combinación, reducir los elementos opcionales o buscar otra fecha. Para recolocar una sesión existente, exigir que quepa completa. No duplicar el trabajo de un día perdido.
7. Devolver una opción preferente y hasta dos alternativas realmente distintas si existen. En bloques largos, trasladar a la siguiente semana las reservas de calendario, sin tratar los entrenamientos futuros como si estuvieran completados.

### C. Proponer objetivos por ejercicio

| Evidencia | Resultado del motor |
|---|---|
| Ejercicio nuevo, variante distinta o carga desconocida | Proponer el movimiento si es compatible. Dejar los kg sin asignar y explicar qué falta |
| Una o dos sesiones comparables | Mostrar las últimas series reales y sus fechas. Sin inferir una subida |
| Tres sesiones completas comparables | Consultar `suggestProgression` con los datos anteriores a la fecha de corte. Distinguir mantener, progresar, revisar o descargar y mostrar la regla aplicada |
| Series con objetivos distintos, calentamientos o cargas variables | Comparar solo series equivalentes identificadas. Si no se pueden distinguir, mostrar el historial sin calcular una cifra única |
| Peso corporal con cero kg adicionales | Conservar el cero explícito. No generar una carga multiplicando el cero |
| Material sin un incremento compatible con la propuesta | Mantener la referencia y explicar el límite. No redondear a un escalón superior al permitido |

Un valor sugerido pertenece a `planned`. Nunca escribirlo como `actual` ni marcar una serie como terminada. Si durante la semana cambia el rendimiento, presentar una revisión de las sesiones pendientes y respetar las realizadas.

### D. Explicar y aprobar

La vista **Mi semana** mostrará el calendario anterior y el propuesto, las fechas preservadas, la duración estimada, los motivos de cada elección y las alternativas. En **Entrenar**, el detalle del ejercicio mostrará su última ejecución comparable y el objetivo aprobado.

Ejemplo de explicación con datos ficticios. «Has completado el remo con 20 kg en dos sesiones comparables. La tercera fue con otra máquina. Mantenemos 20 kg como referencia y todavía no proponemos una subida».

Al confirmar, comprobar de nuevo la cuenta, la revisión del plan, las series, el perfil, las restricciones, la identidad de los ejercicios y los vídeos. Si alguno de los datos utilizados cambió, mostrar una nueva comparación. Una segunda confirmación de la misma propuesta no debe duplicar sesiones.

## 5. Riesgos que deben quedar probados

1. Una corrección del historial o una reimportación no puede contar dos veces una serie.
2. Una carga desconocida, una sesión parcial o un ejercicio homónimo no debe provocar una subida.
3. Una sesión del domingo puede condicionar la semana siguiente aunque cambien el mes o la hora local.
4. Un vídeo retirado o un entrenamiento añadido tras abrir la vista previa debe invalidar la aprobación afectada.
5. Cambiar de cuenta, modificar el diario o registrar sueño no debe exponer datos ni alterar la selección de otra persona.

## 6. Ejecución por entregas

Cada bloque empieza con una prueba que reproduzca la carencia actual. Después se implementa el cambio mínimo, se verifica el caso y se revisa el resultado por separado. La tabla de 0.2 determina el orden, la propiedad de archivos y los modelos de cada entrega. Los apartados siguientes especifican los criterios técnicos.

### 1. Historial objetivo

- [x] Crear `tests/planning-history.test.js`. Cubrir correcciones, dos cuentas, una reimportación, alias ambiguos, series parciales, fechas futuras, kg desconocidos y cero real.
- [x] Crear `src/planning/history.js` con `buildTrainingHistory(snapshot, {ownerId, asOfDate, resolveExerciseId})`. Devolver exposiciones por ejercicio, trabajo por fecha, procedencia y avisos de cobertura. Reutilizar `src/workouts/history.js` y contrastar los totales con `src/stats/metrics.js`.
- [x] Ejecutar `node --test tests/planning-history.test.js tests/imports.test.js tests/stats.test.js`. Cada serie vigente debe aparecer una sola vez.

### 2. Elegibilidad y preferencias

- [x] Ampliar `tests/planning.test.js` y `tests/videos.test.js` con material incompatible, restricción explícita, vídeo retirado, lugar distinto y catálogo vacío.
- [x] Crear `src/planning/candidates.js` con `eligibleExercises(catalogue, profile, day)`. Devolver candidatos y motivos de descarte. Reutilizar `compatible`, `canRecommend` y el control contextual de vídeo. Los campos opcionales ausentes conservan el perfil actual.
- [x] Ejecutar `node --test tests/planning.test.js tests/videos.test.js`. Ninguna preferencia puede recuperar un candidato excluido.

### 3. Progresión explicable

- [x] Extender `tests/progression.test.js` con variantes, objetivos modificados, periodos sin datos y series de carga desigual. Comprobar que editar sueño, emoción o esfuerzo deja intacta la propuesta.
- [x] Adaptar `src/planning/progression.js` para consumir exposiciones comparables, devolver motivos y conservar el contrato `suggestProgression(history, constraints)`. Compartir la referencia con `src/engine.js` y la tarjeta de `src/app.js`.
- [x] Ejecutar `node --test tests/progression.test.js tests/engine.test.js tests/workout.test.js`. Comparar series antes y después para demostrar que no se modificaron.

### 4. Planificador semanal

- [x] Crear `tests/weekly-ranking.test.js` con dos historiales distintos para el mismo perfil, catálogo en orden inverso, días fijos, sesiones omitidas, domingo y lunes, cambio horario y un bloque de doce semanas.
- [x] Crear `src/planning/ranking.js` con `rankWeeks(candidatesByDate, history, constraints)`. Integrarlo en `src/planning/planner.js` y `src/planning/proposals.js`. Mantener la entrada pública `planning.proposeWeek(profile, startDate, weeks = 1)` y reutilizar el motor en rutinas, recolocaciones y modos especiales, respetando las elecciones explícitas.
- [x] Ejecutar `node --test tests/weekly-ranking.test.js tests/planning.test.js tests/planning-service.test.js`. La misma información debe producir la misma semana. Cambiar trabajo reciente relevante debe poder cambiar la selección y su explicación.

### 5. Presentación y persistencia

- [x] Ampliar `tests/planning-ui.test.js` y `tests/planning-service.test.js` para aceptar, rechazar, volver a confirmar, cambiar de cuenta y recibir una propuesta obsoleta. Incluir una sesión en curso con datos parciales.
- [x] Adaptar `src/views/plan.js` y `src/planning/proposals.js`. Mantener `approveProposal(owner, id, expectedRevision)` como vía de aplicación. Si se añaden preferencias persistentes, validar lectura de perfiles antiguos, copia y restauración en `src/domain/model.js` y `src/data/backup.js`.
- [x] Ejecutar `node --test tests/planning-ui.test.js tests/planning-service.test.js tests/model.test.js`. Verificar que rechazar deja intacto el plan y que confirmar dos veces produce una sola revisión efectiva.

### 6. Evaluación retrospectiva del motor de reglas

- [x] Crear `tests/planning-replay.test.js` con semanas sintéticas reproducibles. Para cada lunes reconstruir únicamente la información conocida entonces. Cuando falten versiones históricas, marcar la comparación como parcial. Comparar contra el planificador actual sin escribir planes reales.
- [x] Medir incumplimientos de restricciones, sesiones protegidas alteradas, sugerencias de carga sin evidencia, estabilidad al reordenar el catálogo, cobertura de objetivos, minutos y tiempo de cálculo. Exigir cero incumplimientos, cero alteraciones protegidas y cero incrementos sin evidencia. No presentar la coincidencia con el pasado como prueba de eficacia deportiva.
- [x] Ejecutar `node --test tests/planning-replay.test.js`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run test:imports`, `npm run test:accounts` y `npm run test:offline`. Revisar el resultado con y sin conexión y con dos cuentas independientes.
- [ ] Revisar con un profesional las reglas deportivas y documentar sus límites antes de activar la nueva versión. Conservar la versión previa para reversión. La publicación queda fuera de este plan. La red del apartado 7 permanece aislada del producto.

## 7. Experimento local de predicción con red neuronal

**Pregunta que debe contestar la prueba**  
Si xGym solo conociera los entrenamientos hasta el domingo, ¿qué ejercicios habría recomendado para cada día de la semana siguiente y cuántos coinciden con los que la persona realizó?

**Alcance**  
La red se dedica exclusivamente a ordenar ejercicios candidatos en una simulación local. El planificador conserva el control del calendario, capacidad, descansos, material, restricciones, vídeos y progresión. La red no decide kilos, no escribe planes, no cambia la cuenta y no se incluye en el paquete público de la app. La coincidencia mide capacidad de anticipar elecciones registradas. Para medir si una recomendación mejora el rendimiento haría falta una evaluación distinta.

### 7.1. Dividir el historial por tiempo

Usar semanas completas de lunes a domingo según la fecha local de la cuenta. Las duraciones siguientes son valores de partida configurables. Fijarlos y guardarlos antes de mirar los resultados finales.

| Periodo de ejemplo | Uso | Qué se permite conocer |
|---|---|---|
| Días 1–56, ocho semanas | Entrenar los pesos iniciales | Para cada semana de entrenamiento, generar sus entradas con lo conocido al empezar esa semana y usar lo realizado después como etiqueta |
| Días 57–84, cuatro semanas | Validar y elegir la configuración | Predecir en bloques de siete días, comparar y ajustar solo con esta fase y el entrenamiento |
| Días 85–112, cuatro semanas | Prueba final reservada | Cerrar la configuración, reentrenar con los días 1–84 y guardar las siete predicciones de cada semana antes de consultar sus resultados |

- Si hay más de 112 días, reservar las cuatro últimas semanas para la prueba y las cuatro anteriores para validación. Incorporar el historial anterior al entrenamiento, con un mínimo inicial de ocho semanas.
- En la prueba final congelar los pesos, el normalizador y las reglas. Para pronosticar los días 92–98 se puede actualizar el historial de entrada con lo ocurrido hasta el día 91. Ningún día de la misma semana puede corregir su predicción original. Guardar además el resultado de cada semana por separado.
- No barajar días ni separar series de una sesión entre conjuntos. No usar máximos, medias, alias, disponibilidad, revisiones o correcciones conocidos después del corte. Si no se puede reconstruir el catálogo o el perfil de entonces, separar esa simulación como exploratoria.
- Con menos historial, ofrecer una simulación corta separada si caben entrenamiento, validación y prueba en orden temporal. Si no hay ejemplos positivos y negativos suficientes para entrenar o no hay actividad verificable en la prueba, devolver «Datos insuficientes» y los recuentos. Nunca completar el historial real con muestras ficticias.

### 7.2. Qué aprende la red

**Ejemplo de entrenamiento**  
Una fila por combinación de fecha y ejercicio elegible al inicio de la semana. La etiqueta vale 1 si se terminó al menos una serie real identificada de ese ejercicio ese día. Tres series cuentan como una elección. Vale 0 si existe cobertura completa del día y no se ejecutó. Un día desconocido, inaccesible, contradictorio o con importación incompleta queda sin etiqueta. Mantener los descansos confirmados para evaluar recomendaciones indebidas, sin premiar miles de ausencias.

**Entradas disponibles antes del corte**

- Día de la semana, disponibilidad prevista, minutos, objetivo, lugar y material conocidos en ese momento.
- Identidad canónica y variante mediante categorías aprendidas solo en entrenamiento, con una categoría para ejercicios nuevos. Patrón, músculos y equipo proceden del catálogo vigente en el corte.
- Días desde la última ejecución, sesiones y series realizadas en 7 y 28 días, frecuencia histórica, regularidad por día de la semana y exposición reciente de los grupos implicados.
- Repeticiones y carga de las últimas sesiones comparables, cumplimiento del objetivo anterior y tendencia. Añadir indicadores de dato ausente para distinguir un peso desconocido de cero kilos. Aplicar las exclusiones de privacidad del apartado 2.

**Modelo mínimo propuesto**  
Una red por cuenta con una capa oculta de 16 unidades ReLU y una salida sigmoide por candidato. Entrenar en CPU con JavaScript local, entropía cruzada binaria ponderada por frecuencia de clase, regularización L2, semilla fija y un máximo inicial de 400 épocas con Adam de lote completo. Elegir la época mediante validación cronológica, con parada tras 30 épocas sin mejora y sin aceptar una época anterior a la 50 (revisado el 16 de diciembre de 2026; con 50 épocas de descenso por gradiente la red no llegaba a aprender). Al reentrenar, usar el número de épocas elegido. Ajustar el escalado y las ponderaciones solo con los datos de entrenamiento de cada ejecución.

Usar la salida para ordenar candidatos, sin presentarla como probabilidad de éxito personal. Pasar la clasificación al mismo constructor semanal que usan las reglas. Registrar la lista anterior y posterior a las restricciones para distinguir un error de clasificación de un hueco de calendario. Una recomendación incompatible invalida la ejecución.

### 7.3. Resultado y porcentaje de éxito

La **métrica principal** es el porcentaje de recomendaciones de ejercicio que se hicieron en el día propuesto. Comparar conjuntos de pares únicos `(fecha local, ejercicio canónico y variante)` en días verificables. Una sustitución solo coincide si ya existía una equivalencia aprobada al corte.

| Indicador | Cálculo |
|---|---|
| Acierto de recomendaciones | 100 × coincidencias exactas / ejercicios propuestos en días evaluables |
| Cobertura de lo realizado | 100 × coincidencias exactas / ejercicios realmente realizados e identificados en días evaluables |
| F1 | Media armónica del acierto y la cobertura. Usarla para comparar modelos y evitar que gane el que apenas propone ejercicios |
| Coincidencia semanal | Comparar por ejercicio y semana, ignorando el día. Para cada ejercicio contar como máximo el menor número de apariciones entre predicción y realidad |
| Cobertura de datos | Días evaluables / días reservados, con desglose de ausencias, conflictos y ejercicios sin identificar |
| Incumplimientos | Número de propuestas incompatibles, cambios en sesiones protegidas y usos de datos posteriores al corte. El objetivo es cero |

Sumar primero los recuentos de todas las semanas reservadas y después calcular el porcentaje global. No promediar porcentajes semanales con denominadores distintos. Si no hay recomendaciones, el acierto queda sin calcular. Si hubo ejercicios reales y el algoritmo no propuso ninguno, cobertura y F1 valen cero. Excluir las sesiones ya fijadas y conocidas antes de pronosticar de ambos lados de la comparación. Incluir en la cobertura global los ejercicios reales identificados que el catálogo no podía ofrecer y mostrar cuántos fueron.

**Ejemplo ficticio de informe**  
En 28 días reservados, 25 evaluables, el modelo propuso 40 ejercicios y la persona realizó 36. Coincidieron 30 pares de día y ejercicio. El acierto sería **75 %** (30/40), la cobertura **83,3 %** (30/36) y el F1 **78,9 %** (60/76). Los tres días sin datos quedan fuera del cálculo. Estas cifras solo ilustran la fórmula.

### 7.4. Contra qué se compara

Evaluar los mismos cortes, días, candidatos y límites con cuatro métodos. Mantener igual el presupuesto de ejercicios en los métodos que comparten el constructor semanal.

1. Planificador actual, que prioriza el orden del catálogo.
2. Referencia sencilla que repite los ejercicios compatibles más frecuentes del mismo día de la semana.
3. Motor de reglas personalizado del apartado 4, sin red neuronal.
4. Mismo motor con los candidatos ordenados por la red local.

Mostrar acierto, cobertura, F1 y diferencias en puntos porcentuales frente a cada referencia. Desglosar por semana y por ejercicio conocido o nuevo. Registrar cuántas semanas gana, empata y pierde. Si la mejora depende de una única semana, indicar que es inestable. Si no supera en F1 a la mejor referencia en la prueba reservada o vulnera una restricción, conservar las reglas. Una mejora solo justifica estudiar el modelo, nunca activarlo automáticamente. Cualquier ajuste posterior requiere otro periodo reservado para volver a afirmar que el resultado es independiente.

### 7.5. Trabajo de implementación futura

La preparación del historial depende de las tareas 1 y 2. El modelo y las métricas pueden desarrollarse en paralelo con datos sintéticos. La comparación completa depende también del constructor de la tarea 4.

- [x] **Datos.** Crear `experiments/planning/dataset.js` y `tests/planning-dataset.test.js`. Probar que modificar el futuro no cambia ninguna entrada ni predicción anterior, que tres series generan un positivo y que un día desconocido no genera negativos.
- [x] **Modelo.** Crear `experiments/planning/network.js` y `tests/planning-network.test.js`. Verificar gradientes con diferencias finitas, resultados reproducibles con la misma semilla, reconocimiento de un patrón sintético y respuesta ante datos insuficientes.
- [x] **Evaluador.** Crear `experiments/planning/metrics.js` y `tests/planning-metrics.test.js`. Reproducir el ejemplo de 30/40, comprobar denominadores vacíos y verificar que mover un ejercicio de lunes a martes pierde el acierto diario pero conserva la coincidencia semanal.
- [x] **Simulador.** Crear `experiments/planning/run.mjs` y `tests/planning-experiment.test.js`. Leer una copia local autorizada de una sola cuenta en modo de solo lectura, separar los periodos, ejecutar las cuatro estrategias y producir un informe local sin enviar datos a Internet. Comprobar que la fuente permanece intacta y que ningún artefacto llega a `public/` o `dist/`.
- [ ] **Verificación.** Ejecutar `node --test tests/planning-dataset.test.js tests/planning-network.test.js tests/planning-metrics.test.js tests/planning-experiment.test.js`. Después ejecutar el simulador con datos reales autorizados. Separar siempre los resultados sintéticos de los reales.
- [x] **Entrega del experimento.** Generar `informe.html` y `resultados.json` en una carpeta local privada fuera del repositorio. Incluir periodos, cobertura, semilla, versión de las reglas, número de ejemplos, porcentajes y una tabla por día con recomendación, ejecución real, coincidencias, omisiones y motivos de exclusión. No presentar un porcentaje real antes de ejecutar la prueba reservada.

## 8. Contratos técnicos y decisiones fijadas antes de ejecutar

Estos contratos son la primera versión propuesta. El coordinador comprobará en P0 que se pueden representar con el esquema existente. Cuando un campo no exista, documentará su ausencia y el comportamiento alternativo. Ninguna ausencia se resolverá inventando datos.

### 8.1. Entradas y salidas por módulo

| Componente | Contrato y responsabilidad |
|---|---|
| P1 | `makePlanningFixture(caseId)` devuelve una copia nueva de perfil, catálogo, sesiones, series, revisiones y calendario esperado. Las fechas y los IDs de prueba son estables |
| P2 | `baselineWeek(input, method)` admite `catalogue-order` y `weekday-frequency`. Verificar el primero contra la versión anterior de `proposeWeek` antes de editar R4. Para empates del segundo, usar el ID canónico. N1 y N4 deben proporcionar un snapshot limitado a hechos conocidos y el instante ISO `cutoffAt` de la medianoche local. El valor predeterminado usa UTC para simulaciones. No importar en la referencia la función de selección que se va a reemplazar |
| R1 | `buildTrainingHistory` entrega `exposures`, `dailyWork`, `coverage` y `warnings`. Cada exposición incluye fecha local, sesión, variante, IDs de serie, valores previstos y reales, estado, músculos, origen y revisión |
| R2 | `eligibleExercises` devuelve `eligible` y `excluded`. Cada descarte tiene ID y uno o más motivos estables, por ejemplo `VIDEO_UNAVAILABLE`, `EQUIPMENT`, `RESTRICTION`, `PLACE` o `TIME` |
| R3 | `suggestProgression` conserva la estructura de propuesta vigente. Registrar acción, valor anterior, candidato, objetivos y referencias a las sesiones comparadas. Sin evidencia, no escribir una carga nueva |
| R4 | `rankWeeks` entrega `primary`, `alternatives`, `unfilled` y `reasons`. El servicio adapta ese resultado a la propuesta existente. Cada día conserva fecha, minutos estimados, ejercicios, justificación y marca de preservación |
| R5a y R5b | Acordar en P0 el formato de la comparación. Mostrar antes, después, motivo y procedencia por fecha. Guardar la revisión de base y una huella de las entradas decisivas. Revalidar dentro de la transacción y rechazar la aprobación si cambió el contexto |
| N1 | `buildExamples(snapshot, cutoff, horizonDays)` separa la matriz de características del conjunto de resultados. La predicción recibe únicamente la matriz y las claves de candidatos |
| N2 | `fitNetwork(X, y, config)` devuelve pesos, normalizador, categorías, versión y curva de pérdidas. `scoreCandidates(model, X)` devuelve una puntuación finita por fila en el orden de entrada |
| N3 | `evaluateWeek(predictions, actuals, coverage, fixed)` devuelve recuentos, acierto, cobertura, F1, coincidencia semanal y exclusiones. Conservar numeradores y denominadores sin redondear |
| N4 y N5 | `run.mjs` prepara cortes y genera predicciones. `renderReport(results)` presenta resultados ya calculados y escapa los textos. El informe no vuelve a calcular ni a seleccionar métricas |

### 8.2. Selección de una semana reproducible

1. **Definir el intervalo.** Usar fechas locales, inicio incluido y fin excluido. Para cada semana, descontar del cupo las sesiones fijas de entrenamiento. Si el cupo ya se ha agotado, conservarlas y explicar el exceso. Un descanso protegido bloquea su fecha sin consumir una sesión.
2. **Ordenar opciones factibles.** Aplicar primero los filtros estrictos de R2 y después `fits` con las fechas vecinas y el plan parcial. Si faltan días concretos, usar la distribución actual como preferencia inicial. No asumir disponibilidad en una fecha explícitamente bloqueada.
3. **Comparar por prioridad.** Entre semanas válidas, maximizar primero los días solicitados cubiertos, después los patrones prioritarios distintos cubiertos, luego las elecciones preferidas y las exposiciones comparables recientes. Minimizar a continuación duplicaciones de patrón dentro de la sesión, cambios de material y minutos estimados. Desde las reglas v3, entre semanas igualadas en todo lo anterior, preferir la que mantiene más movimientos en su día habitual de la semana (hechos ese día al menos 2 veces en los 28 días anteriores); este criterio no se aplica en el cuarto método. Para el último empate ordenar por fecha e IDs, comparados por unidades de código y nunca por el alfabeto regional. No sumar puntos por añadir ejercicios redundantes.
4. **Limitar la búsqueda.** Evaluar también dejar un hueco. Conservar las ocho mejores semanas parciales distintas después de cada fecha. Desde las reglas v3, las semanas parciales compiten solo dentro de su cubeta (sesiones generadas, patrones cubiertos y sesiones que aún condicionan fechas futuras), con un presupuesto de 2048 combinaciones por fecha y un mínimo de ocho semanas parciales. En casos pequeños, comparar contra todas las combinaciones y documentar cuándo la poda elimina una opción mejor. Una búsqueda limitada no permite afirmar que existe una única solución óptima.
5. **Construir alternativas.** Eliminar repeticiones por fecha, variante y ejercicio. Una alternativa debe cambiar al menos una fecha o un ejercicio, además de superar los mismos filtros. Si solo existe una opción válida, mostrarla sola.
6. **Incorporar la red en la simulación.** En el cuarto método, conservar los límites, los dos primeros objetivos y las preferencias explícitas. Sustituir solo el criterio de continuidad histórica por la media de puntuaciones de los candidatos elegidos, con cero para una selección vacía. Mantener el resto de desempates. Registrar si la red realmente cambió la propuesta.

### 8.3. Configuración inicial del experimento

| Parámetro | Valor inicial y comprobación |
|---|---|
| Periodo y unidad | Una cuenta por ejecución, siete días por pronóstico. Reservar cuatro semanas finales y cuatro de validación. En el régimen ordinario exigir al menos ocho semanas previas de entrenamiento |
| Historial corto | De 4 a 15 semanas completas, reservar la última para prueba, la anterior para validación y las demás para entrenamiento. Marcar todo el informe como exploratorio. Con menos de cuatro semanas no entrenar |
| Suficiencia | Como umbral técnico inicial, exigir 10 positivos y 10 negativos de entrenamiento y al menos un positivo evaluable en validación y prueba. Si faltan, informar de recuentos y detener la comparación neuronal. Estos mínimos no acreditan validez estadística |
| Disponibilidad temporal | Corte a las 00:00 locales del lunes. Usar hechos conocidos antes del corte. Los días futuros solo aportan compromisos que ya se conocían. Si una corrección carece de fecha de registro, separar el caso de la evaluación estricta |
| Transformación | Calcular media y desviación en entrenamiento. En columnas constantes usar divisor 1. Para un valor ausente usar la media de entrenamiento y un indicador de ausencia. Reservar categoría desconocida. No ajustar nada al conjunto final |
| Red | Capa de entrada según categorías, 16 unidades ReLU y una salida sigmoide. Inicialización He para la capa oculta, sesgos en cero, cálculos en doble precisión y semilla 42 |
| Optimización | Adam de lote completo (β₁ 0,9, β₂ 0,999, ε 1e-8; antes descenso por gradiente), tasa inicial 0,01, L2 de 0,0001 sin penalizar sesgos. Peso de positivos igual a negativos dividido por positivos, calculado exclusivamente sobre entrenamiento. Limitar probabilidades a [0,0000001, 0,9999999] para calcular logaritmos |
| Selección | Evaluar el F1 global de validación al acabar cada época. Guardar la mejor a partir de la época 50, preferir en empate la de menor pérdida de validación y detener tras 30 épocas sin mejora o al llegar a 400 (antes: primera en empate, cinco épocas y 50). Al reentrenar con entrenamiento y validación, reajustar transformaciones solo en ese conjunto y usar la época elegida |
| Resultado final | Congelar parámetros antes de revelar etiquetas de prueba. Registrar por semana predicciones, fecha de corte y huella de entradas. Redondear a un decimal solo en pantalla. El objetivo es medir el acierto real, sin prometer un porcentaje |
| Reproducibilidad | Registrar versión del código, motor, semilla, fechas, zona horaria, política de exclusión y huella del conjunto local. Las mismas entradas deben dar las mismas recomendaciones y recuentos. Ante una pérdida no finita, detener y emitir diagnóstico |

### 8.4. Pruebas mínimas con resultados esperados

| ID | Caso | Resultado que debe verificar Sol |
|---|---|---|
| P1–R1 | Una serie corregida, la original y una reimportación de la misma sesión | Una serie vigente, una sesión y un origen trazable |
| R1–R3 | Misma denominación, distinta máquina, dos ejecuciones comparables y una tercera no equivalente | Dos exposiciones comparables. Sin incremento de carga |
| R2–R4 | Tres días pedidos, uno realizado, uno bloqueado y dos huecos compatibles en otras fechas | Una sesión preservada y como máximo dos nuevas. Cero asignaciones en la fecha bloqueada |
| R4 | Entrenamiento el domingo y propuesta del mismo grupo el lunes siguiente | No situarlo el lunes si infringe la separación vigente. Buscar otro grupo o fecha |
| R5a | Confirmar dos veces y después intentar aprobar una versión anterior | Una sola aplicación efectiva. La propuesta obsoleta no sustituye datos |
| R5b | Rechazo desde móvil y navegación posterior | Se conserva el plan, se recupera el foco y no se pierde ninguna serie |
| R6–N1 | Cambiar un resultado del viernes después de generar la semana | Predicciones de esa semana idénticas. Pueden variar las métricas y las entradas de la siguiente |
| N2 | Comparar el gradiente de una red diminuta con diferencias finitas en puntos alejados de la discontinuidad de ReLU | Error relativo máximo de 0,0001, valores finitos y repetición con la misma semilla |
| N3 | 30 coincidencias, 40 recomendaciones y 36 ejecuciones | Acierto 75,0 %, cobertura 83,3 % y F1 78,9 %. Un día de descanso sin propuesta no añade un acierto |
| N3 | Un ejercicio propuesto dos días, realizado una vez otro día | Cero aciertos exactos y una coincidencia semanal. Nunca dos |
| N4–N5 | Conjunto incompleto o exclusivamente sintético | Mostrar el origen y los límites. No publicar una cifra de éxito real |
| V1–V3 | Cambiar la cuenta, desconectar la red y revisar la compilación | Sin mezcla de datos, escrituras de planes ni artefactos del experimento en la app pública |

### 8.5. Protocolo de ejecución y decisión

- [x] **P0.** Registrar `node --version`, `git status --short --untracked-files=all` y la salida de `npm test`. Separar regresiones previas, especialmente las del trabajo visual, de los resultados del algoritmo.
- [x] **P1 y P2.** Ejecutar `node --test tests/planning-baseline.test.js` con las muestras de P1. Conservar resultados del planificador anterior para evitar que una modificación posterior altere la referencia.
- [x] **R1 a R6.** Usar las órdenes de la sección 6. Revisar cada bloque con el caso correspondiente de 8.4 y todos los casos adicionales de su tarea.
- [x] **N1 a N5.** Ejecutar las órdenes de 7.5 y `node --test tests/planning-report.test.js`. Probar primero la interfaz prevista `node experiments/planning/run.mjs --fixture synthetic --seed 42 --out <directorio-privado>`. El resultado debe indicar «Simulación con datos sintéticos».
- [x] **V1.** Realizar la regresión completa del apartado 6. Verificar los cuatro métodos, idéntico universo de evaluación y ausencia de acceso a etiquetas futuras. Conservar los parámetros elegidos antes de abrir la reserva final.
- [ ] **V2.** Ejecutar localmente la interfaz prevista `node experiments/planning/run.mjs --input <copia-autorizada> --config <configuracion-cerrada> --out <directorio-privado>`. Resolver las rutas fuera del repositorio. Validar formato, cuenta y cobertura antes de entrenar. Si no existe copia autorizada, entregar solo la verificación sintética y registrar el bloqueo.
- [x] **V3.** Sol revisa los recuentos agregados sin acceder a notas o registros personales. Contrasta al menos una semana completa con datos de prueba, comprueba los cuatro métodos y revisa el cambio completo respecto a P0.
- [x] **V4.** Entregar dos conclusiones separadas. Para la aplicación, indicar qué pruebas pasaron y si es apta para una entrega posterior. Para la red, indicar aciertos sobre propuestas, cobertura, F1, diferencia en puntos porcentuales frente a la mejor referencia y semanas ganadas, empatadas y perdidas. Si hay empate o evidencia insuficiente, declarar «Sin mejora demostrada» y conservar las reglas. El modelo experimental no se activa en producción.

### Cierre de la verificación local del 12 de diciembre de 2026

- La aplicación superó 522 pruebas, la compilación, los recorridos de navegador, importaciones, aislamiento de cuentas, uso sin conexión y emociones. La revisión de código quedó cerrada. Vite avisó del tamaño del paquete principal. La búsqueda semanal es limitada y la duración todavía se estima a diez minutos por movimiento. Quedan pendientes la estimación por duración activa comparable y la revisión profesional previa a cualquier activación.
- La simulación sintética se ejecutó dos veces con semilla 42 y produjo informes idénticos. En 28 días de prueba, el F1 fue 33,3 % por orden del catálogo, 66,7 % por frecuencia semanal, 0 % por reglas y 33,3 % con la red. La red acertó 4 de 16 propuestas, cubrió 4 de 8 ejecuciones y quedó 33,3 puntos por debajo de la mejor referencia. Ganó 0 semanas, empató 0 y perdió 4. **Sin mejora demostrada.** Estas cifras miden coincidencia en la simulación.
- El cierre solicitado se limita a la revisión, comparación sintética y regresión local. V2 quedó bloqueado sin una copia autorizada. La CLI privada sigue deshabilitada hasta disponer de reconstrucción histórica de las versiones del contexto. No se usaron datos personales ni se publicó la aplicación.

### 13 de diciembre de 2026 · Duración personalizada (§4.B.6)

Publicadas las reglas v2 del planificador en xGym, versión `4e7d1384b157b042`. Se verificaron los 54 archivos por HTTPS y se conservó la versión `ac7eb169258ddc58` para reversión. Con datos sintéticos, tres sesiones comparables de 6, 7 y 20 minutos dieron una estimación de 7 minutos para un día de 8 disponibles. La revisión profesional sigue pendiente. La red experimental y los datos de entrenamiento quedan fuera de esta publicación.

### 16 de diciembre de 2026 · Corrección del modelo y del motor de reglas

- Registro completo en `docs/superpowers/progress/2026-12-16-modelo-planificacion.md`. Por instrucción del usuario, en esta sesión todos los agentes usaron Opus o Fable en lugar del reparto del apartado 0.1.
- Red `planning-network-3` (una capa, Adam, selección de época revisada), simulador terminado con entrada privada habilitada, flujo anual `planning-year-3` y reglas v3 (poda por cubetas, hábito como último desempate, desempates sin idioma).
- Sintético de semilla 42: F1 33,3 % por orden del catálogo, 66,7 % por frecuencia semanal, 80,0 % por reglas y 80,0 % con la red. **Sin mejora demostrada.** Flujo anual sintético de 60 semanas: red 73,8 % frente a 72,5 % de repetir la semana anterior. **Inestable.**
- Con el historial real de Harbiz (13 archivos mensuales, una cuenta, prueba del 19 de octubre al 15 de noviembre de 2026) el flujo anual da F1 18,5 % con la red, 25,0 % por frecuencia de las últimas 4 semanas y 23,8 % repitiendo la semana anterior. **Sin mejora demostrada: conservar las reglas.** El 38 % de lo realizado en la prueba eran ejercicios nunca hechos antes.
- V2 (simulador `run.mjs` con copia de la aplicación) sigue abierto. Las reglas v3 no están publicadas ni revisadas por un profesional; producción sigue con las reglas v2.
