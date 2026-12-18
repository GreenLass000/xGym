# Novedad: token automático

Ejecuta `python harbiz_ws.py agenda 2026-11-16` desde la carpeta harbiz-ws.
La primera vez pide correo y contraseña y crea `.harbiz-token` en esa carpeta.
Las siguientes veces no pide credenciales mientras el token siga siendo válido.
Si ejecutas el script desde otra carpeta, allí buscará o creará el token.
Consulta el README del cliente para todos los detalles.

# Direcciones y consultas de Harbiz

## Conexión

Web: https://app.harbiz.io
WebSocket: wss://app.harbiz.io/websocket
Origin: https://app.harbiz.io
Protocolo: Meteor DDP v1 sobre WebSocket; los datos no se consultan mediante una URL REST distinta para cada ejercicio.

## Inicio rápido

Descomprime y entra en la carpeta harbiz-ws. Requiere Python 3.11 o superior.

```bash
python -m pip install -r requirements.txt
python harbiz_ws.py --login repl
```

Introduce correo y contraseña cuando el cliente los solicite. La contraseña no se muestra. Después envía una orden JSON por línea:

```json
{"id":"agenda","op":"agenda","date":"2025-10-01","direction":1}
{"id":"detalle","op":"event","event_id":"ID_REAL_DEL_EVENTO"}
{"id":"videos","op":"call","method":"getClientExerciseByCalEvent","params":["ID_REAL_DEL_EVENTO"]}
{"op":"quit"}
```

Usa los IDs devueltos por la agenda. Cada respuesta de la consola lleva los campos id, ok y result. La operación event hace dos consultas y devuelve event y exercises.

## Métodos exactos enviados por WebSocket

Después del mensaje de conexión y de autenticarte, la estructura DDP es:

```json
{"msg":"connect","version":"1","support":["1"]}
```

| Datos | Método DDP | Parámetros |
|---|---|---|
| Agenda hacia delante | getAllCalEventsClient | [1, {"$date":MILISEGUNDOS_UTC}, null] |
| Agenda hacia atrás | getAllCalEventsClient | [-1, {"$date":MILISEGUNDOS_UTC}, null] |
| Detalle de sesión | calevents.getById | ["ID_REAL_DEL_EVENTO"] |
| Fichas de ejercicios y vídeos | getClientExerciseByCalEvent | ["ID_REAL_DEL_EVENTO"] |

Ejemplo de mensaje de consulta de detalle (requiere autenticación previa):

```json
{"msg":"method","method":"calevents.getById","params":["ID_REAL_DEL_EVENTO"],"id":"consulta-1"}
```

El cliente convierte la fecha YYYY-MM-DD a EJSON automáticamente. Normaliza a medianoche UTC. Filtra las fechas devueltas en Europe/Madrid: las fechas de sesión pueden corresponder a la noche anterior en UTC. Para asegurar el día inicial, consulta desde el día anterior y filtra después.

## Consultas por terminal

```bash
python harbiz_ws.py --login agenda 2025-10-01
python harbiz_ws.py --login agenda 2026-11-16 --past
python harbiz_ws.py --login event ID_REAL_DEL_EVENTO
python harbiz_ws.py --login call getClientExerciseByCalEvent --params '["ID_REAL_DEL_EVENTO"]'
```

El cliente ahora crea `.harbiz-token` automáticamente en la carpeta desde la que se ejecuta y lo reutiliza. También puedes elegir un archivo de token explícito:

```bash
python harbiz_ws.py --token-file /ruta/privada/token.txt agenda 2025-10-01 > agenda.json
python harbiz_ws.py --token-file /ruta/privada/token.txt event ID_REAL_DEL_EVENTO > sesion.json
python harbiz_ws.py --token-file /ruta/privada/token.txt call getClientExerciseByCalEvent --params '["ID_REAL_DEL_EVENTO"]' > ejercicios.json
```

Estas respuestas también llevan el envoltorio ok/result. No se incluyen credenciales en este paquete.

## Un día, una semana y todo el historial

La agenda no recibe fecha final ni número de días. En seis consultas consecutivas de la integración de ChatGPT se observaron 70 eventos por respuesta. Es un límite observado, no un contrato publicado de la API.

Para un día o una semana: consulta antes del inicio y selecciona los eventos por su fecha local. Si el intervalo no queda cubierto, continúa consultando hacia delante.

Para todo el historial: conserva los IDs, consulta otra vez desde el día anterior a la última fecha recibida y elimina duplicados por _id. Termina cuando cubras el periodo solicitado o no aparezcan registros nuevos. El cliente incluido permite esas consultas, pero no ejecuta automáticamente este recorrido.

## Datos y vídeos

La agenda puede incluir rutina, ejercicios, series, repeticiones, descansos, notas de la entrenadora, comentarios, estado y pesos registrados. La disponibilidad depende del evento.
El detalle de sesión puede añadir workout.resultGeneral, con RPE general, duración y cumplimiento.

Los enlaces de vídeo aparecen en:
- Agenda o detalle: workout.exercises[].url o url_provisional.
- Fichas de ejercicios: url.
- Miniaturas: thumbnailUrl.

No hay una URL única para todos los vídeos. Son los enlaces devueltos en cada ejercicio, normalmente de YouTube. El cliente obtiene sus enlaces; no descarga archivos de vídeo.

## Estado de verificación

Este paquete conserva el cliente original, que ya incluía pruebas de protocolo local. Su README original documenta las comprobaciones realizadas al crearlo.
Posteriormente se consultaron datos reales autenticados mediante la integración de Harbiz de ChatGPT, confirmando la agenda, el detalle, comentarios, resultados, RPE general y enlaces de vídeo. Esto no equivale a haber probado en este turno el login del cliente Python con tus credenciales. En este turno no se ha extraído historial nuevo ni descargado vídeos.
