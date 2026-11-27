# Piloto local de importación Harbiz

**Periodo:** 27/10/2025–02/11/2025, en Europe/Madrid. La semana 1–7 de octubre del diseño no tiene registros en los archivos disponibles. Este periodo es la primera semana completa con registros en los archivos locales. Las fechas de los 13 registros coinciden al interpretarlos en UTC o en Europe/Madrid.

La agenda conectada y los archivos locales coinciden en los 13 identificadores y en el contenido de fecha, tipo, estado, título, entrenamiento y resultado de cardio. Se contrastó la agenda y el detalle de un entrenamiento. El recuento de detalle conserva 12 filas de ejercicio o bloque en ese entrenamiento. La consulta específica de ejercicios devuelve 10 filas. El piloto conserva los bloques de la agenda para mantener la estructura del entrenamiento.

| Comprobación | Resultado |
| --- | ---: |
| Días con al menos un registro de fuente | 7 de 7 |
| Registros capturados en el lote | 13 |
| Entrenamientos marcados como completados en la fuente | 7 |
| Valores no vacíos en los campos centrales devueltos por la agenda y conservados en el original | 1.787 de 1.787 |
| Filas de ejercicio o bloque | 130 |
| Series realizadas presentes en la fuente | 162 |
| Series con repeticiones informadas | 159 de 162 |
| Series con peso bruto informado | 162 de 162 |
| Filas con ID de ejercicio, descanso, series prescritas u objetivo | 115 de 130 por campo |
| Filas con enlace de vídeo provisional | 115 de 130 |
| Filas con enlace de vídeo no provisional | 0 de 130 |
| Registros nuevos al repetir el lote | 0 |
| Duplicados detectados al repetir el lote | 13 |
| Registros con original y huella SHA-256 en la copia exportada | 13 de 13 |

El contraste de contenido cuenta valores no vacíos, incluidos cero y falso, en fecha, tipo, estado, título y los detalles anidados de entrenamiento y cardio devueltos por la agenda. Es una medida de conservación de la fuente en la copia, no de campos presentados ni de cobertura de las pantallas móvil y web. La fuente expresa los 162 pesos como cadenas numéricas sin unidad. XGym conserva el valor original y deja vacía la cantidad en kg. Los enlaces quedan pendientes de revisión. La fecha civil coincide en esta muestra y exige comprobar la zona al preparar cada lote.

La prueba se ejecutó en una base IndexedDB temporal. La previsualización dejó intacta la base. El primer lote creó 13 registros fuente y proyectó los 7 entrenamientos completados en el historial. El segundo lote conservó los 13 originales y sus huellas. Los seis restantes siguen disponibles por su procedencia. El informe contiene únicamente datos agregados.

## Ampliación local aprobada

El titular aprobó la ampliación al intervalo inclusivo 01/10/2025–31/10/2026, condicionada a superar la revisión técnica. El candidato `b1ba31b` superó la revisión independiente. Se creó un piloto con el formato revisado, se registró su aceptación y se previsualizó el rango completo antes de confirmar la importación. La zona de origen usada para el lote fue Europe/Madrid, con fecha original conservada.

| Resultado | Total |
| --- | ---: |
| Días del intervalo | 396 |
| Días con actividad registrada | 212 |
| Días con observaciones sin actividad confirmada | 79 |
| Días sin evidencia | 105 |
| Registros fuente conservados | 369 |
| Entrenamientos completados consultables | 212 |
| Series con vínculo al historial | 4.764 |
| Nuevos registros fuente tras el piloto | 356 |
| Duplicados del piloto identificados y reutilizados | 13 |
| Vínculos a una revisión de fuente en el lote final | 369 |

Los 369 originales coinciden con las filas de los archivos locales. Quedaron fuera 41 filas fechadas fuera del intervalo aprobado. El informe de cobertura conserva una entrada diaria y los conteos observados por fecha. Los días sin evidencia mantienen estado desconocido.

La prueba verificó la reapertura de IndexedDB y que la copia canónica supera la previsualización de restauración. Los datos reales y la copia permanecen fuera del repositorio, en un perfil local aislado y una carpeta privada. No se verificó en directo la exhaustividad de la fuente para todo el intervalo. Los pesos sin unidad y los enlaces pendientes mantienen su estado de origen.
