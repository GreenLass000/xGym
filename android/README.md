# XGym · Contrato propuesto de adquisición Android local

**2026-11-12 · Sin puente nativo implementado ni tecnología elegida.** [Matriz R04–R06](../docs/integrations/validation-matrix.md), [maestro §§5–6](../docs/Documento_maestro_APP_entrenamiento_v1.md), [diseño](../docs/superpowers/specs/2026-11-12-actualizacion-xgym-design.md). Este documento prepara validación; no abre desarrollo nativo ni supera la aprobación humana pendiente del diseño.

La documentación oficial describe Xiaomi → Mi Fitness → Health Connect en Android. No prueba los datos concretos del usuario. No hay teléfono disponible en esta sesión; no se conocen versión Android, disponibilidad de Health Connect, pulsera/configuración, fuente ni permisos reales. R04/R05 son parciales documentales, R06 pendiente. Una web ordinaria no obtiene acceso genérico a Health Connect; el SDK es Android. No elegir framework ni escribir puente basándose solo en esa posibilidad.

## Permisos y comportamiento esperado

Los permisos de **sueño**, **pasos/distancia** y **frecuencia cardíaca** son independientes. Aun dentro de actividad, pedir solo los tipos que se usen y verificar cada permiso antes de leer. El consentimiento del conector no habilita por sí mismo almacenamiento en nube ni las categorías privadas de XGym; la opción local/nube/desactivado se aplica por categoría. La sesión Google de XGym tampoco concede estos permisos.

- Solicitar lectura de un tipo al activar su función, con explicación de uso/intervalo; no pedir escritura o acceso en segundo plano por defecto. Alcance, historial y limitaciones dependen de dispositivo/versión y se verificarán en él.
- Denegación/revocación/cambio de cuenta detienen lectura y envío de esa categoría; el usuario puede seguir entrenando y registrar datos manuales. No reintentar permisos insistentemente ni confundir permiso concedido con datos presentes.
- Comprobar por separado que Mi Fitness recibió la noche/actividad de la pulsera y que Health Connect contiene registros legibles de esa fuente. Fases, REM y FC pueden faltar aunque haya horas de sueño. No inferir FC continua ni fases a partir de una cifra agregada.
- Mostrar última captura, fuente, permisos y cobertura; permitir corregir manualmente sin sobrescribir el dato fuente. Sueño se analiza aparte y no modifica el plan. FC/sensaciones/dolor no disparan adaptaciones automáticas; cambios de plan necesitan aprobación explícita.

## Contrato de intercambio local (propuesto)

Formato XGym propuesto, sin fichero/dispositivo real observado; confirmar con la primera muestra autorizada antes de fijar esquema. JSON UTF-8 versionado y mínimo, sin tokens ni datos de acceso. Nunca adjuntar exportaciones de salud a Git.

| Campo/bloque propuesto | Significado y tratamiento |
|---|---|
| `schemaVersion`, `exportId`, `exportedAt`, `timezone`, `rangeStart`, `rangeEnd` | Versión conocida, lote identificable, fechas ISO y zona explícita. No mover una noche al día equivocado al convertir UTC. |
| `sourceSystem`, `sourceApp`, `sourceRecordId`, `capturedAt` | Identificar Health Connect y aplicación que originó el registro si se conoce; null/motivo si falta. Captura no equivale a hora de medición. Conservar procedencia y evitar fusionar fuentes silenciosamente. |
| `permissionSnapshot` | Estado de cada tipo al capturar, sin credenciales. Diferenciar denegado/revocado/no solicitado/no soportado de sin registros con permiso. |
| `sleep[].start`, `end`, `stages[]` | Intervalos y etapas realmente presentes, con identificador/tipo original y normalizado por separado. Fases ausentes = null y motivo, no cero minutos ni fases sintetizadas. Guardar cobertura/incompletitud. |
| `activity[].start`, `end`, `steps`, `distance`, `unit` | Ventana y agregación declaradas; unidades explícitas. No sumar ciegamente registros solapados de varias fuentes. Cero solo si la fuente lo registra. |
| `heartRate[].time`, `bpm`, `coverage` | Solo muestras disponibles; `heartRate: null` y motivo si no hay. Indicar muestra/intervalo, nunca representar como monitorización continua sin evidencia. |
| `missingFields`, `quality`, `warnings`, `sourceFingerprint` | Ausencias explícitas, intervalos solapados y posibles duplicados a revisar. Clave estable por fuente/registro y huella de contenido para detectar cambios; colisiones sin ID se revisan. |
| `manualCorrections`, `revision` | Corrección separada con fecha/procedencia manual e historial; fuente original inmutable bajo almacenamiento autorizado. |

La identidad destino se obtiene de la sesión local activa de XGym al importar, no se acepta un `ownerId` arbitrario del fichero. Previsualizar cuenta, categorías, fechas y fuente antes de aceptar. Validar versión, tipos/unidades, tamaño y fechas; rechazar entradas inválidas sin ejecutar HTML/URLs ni aplicar datos parcialmente a escondidas. Reimportar el mismo lote o intervalo no añade duplicados; un cambio del registro fuente crea revisión vinculada. Si hay varias fuentes para el mismo intervalo, conservarlas y pedir política explícita de prioridad/normalización.

## Transferencia hacia navegador sin nube obligatoria

**Ruta candidata a validar, sin elegir tecnología nativa:** exportación local explícita a fichero y selección manual de ese fichero en el navegador del mismo teléfono. Esta ruta debe poder funcionar sin servidor, API de pago ni cuenta cloud; depende de que el teléfono y navegador elegidos permitan el flujo. Si no funciona, evaluar otra transferencia local autorizada y documentarla antes de diseñar el puente. No afirmar que ya exista.

1. Leer únicamente categorías/intervalo consentidos en el dispositivo; preparar lote mínimo y mostrar previsualización.
2. Usuario guarda/comparte el fichero local explícitamente. Evitar carpetas o aplicaciones con sincronización cloud automática si eligió «solo local»; no prometer que el sistema de compartir controla copias de terceros.
3. En XGym, con cuenta destino visible/desbloqueada, seleccionar fichero local, verificar contrato y previsualizar registros/ausencias/duplicados; confirmar importación.
4. Guardar en la partición protegida de esa cuenta, conforme a la decisión de cifrado/bloqueo pendiente del [backend](../backend/README.md). Importación local no encola nube si no hay opt-in de esa categoría. Borrar temporal del puente tras entrega confirmada, ofreciendo al usuario gestionar el fichero guardado y sus copias.

No subir lote al backend como transporte intermedio; si el usuario habilita nube posteriormente, será consentimiento separado y sincronización autenticada. La política de temporales, datos retenidos, exportación y borrado debe ser visible y probarse. Revocar permiso detiene lecturas nuevas; borrar datos ya importados es una acción separada y explícita. El mecanismo de cifrado/bloqueo y cambio de cuenta se decidirá antes de tarea 13; su ausencia impide prometer privacidad offline.

## Validación obligatoria con teléfono antes de código nativo

Requisitos de entrada: teléfono Android autorizado y desbloqueado por su titular; versión/modelo y soporte Health Connect comprobados; Mi Fitness con pulsera sincronizada; noche y día disponibles; consentimiento por tipo. Registrar solo configuración técnica y resultados agregados sin información sanitaria personal. Si falta uno, mantener registro manual/nulls y no abrir subplan ejecutable.

1. Anotar versión Android/Health Connect/Mi Fitness y dispositivo de forma no identificable; comprobar disponibilidad SDK/servicio según documentación actual. Identificar ruta de permisos y la fuente real de cada tipo.
2. Comparar una noche real y un día de pasos entre Mi Fitness y registros accesibles de Health Connect mediante herramienta autorizada en teléfono. Registrar coincidencia/ausencia, zona horaria y cobertura en resultado saneado; no asumir que un total visual sea el mismo agregado exportable. No fabricar un fichero para llamar validada la adquisición.
3. Conceder sueño y denegar actividad/FC; comprobar que solo se lee sueño. Repetir actividad independiente y FC independiente. Revocar cada permiso entre lecturas y comprobar ausencia de lectura/envío nuevo; probar permiso presente sin datos.
4. Verificar si hay etapas/REM, monitorización avanzada activada, FC y muestras. Cuando falten, mostrar null + causa/cobertura y permitir manual; la ausencia es un resultado válido, no aprueba la disponibilidad de REM/FC.
5. Usar datos ficticios de prueba para validar contrato de fichero, rechazo de versión/tipos y previsualización; usar muestra real solo localmente con permiso para comprobar representatividad. Importar dos veces, intervalos solapados, registros corregidos y varias fuentes: cero duplicados y origen visible. La muestra ficticia por sí sola no aprueba R04–R06.
6. Probar transferencia fichero→navegador del teléfono en modo avión, sin paso cloud; capturar únicamente resultado técnico. Importar en A, cambiar a B y verificar invisibilidad; volver a A y comprobar recuperación conforme al bloqueo/cifrado elegido. Borrado/temporales y revocación se verifican por separado.
7. Con resultados, decidir si componente nativo es imprescindible, elegir tecnología por soporte real, mantenimiento, permisos y transferencia local. Solo entonces redactar `docs/superpowers/plans/2026-11-12-puente-android.md` con tecnología, comandos reproducibles, esquema observado/normalizado, pruebas y límites antes de implementar nativo. El subplan no existe todavía.

## Fuentes oficiales y coste

Consultadas por el controlador **2026-11-12**: [Mi Fitness/Health Connect](https://support.google.com/googlehealth/answer/14236613?hl=es), [inicio y disponibilidad del SDK Android](https://developer.android.com/health-and-fitness/health-connect/get-started), [sueño, fases y comprobación de permisos](https://developer.android.com/health-and-fitness/health-connect/experiences/sleep). Reconsultar en el dispositivo objetivo. No son evidencia privada de lectura correcta.

Priorizar transferencia local y registro manual sin servicio remoto obligatorio. No se ha contratado almacenamiento, hardware ni servicio sanitario. Los costes de cuentas/nube y la hipótesis de dimensionamiento se centralizan en la [comparativa de proveedores](../docs/integrations/validation-matrix.md#comparación-documental-de-proveedores-y-costes); sus cuotas no garantizan funcionamiento del puente. Sin teléfono y permisos reales no se promete disponibilidad ni se amplía el alcance.
