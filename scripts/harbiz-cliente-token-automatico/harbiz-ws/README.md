# Cliente WebSocket de Harbiz — sesión automática

Cliente DDP para probar las consultas de agenda y ejercicios encontradas en el
JavaScript de Harbiz. Se puede importar desde Python o usar como consola JSONL
persistente desde el entorno del asistente. No necesita servidor ni API de IA.


## Uso con token automático

Desde la carpeta en la que quieras guardar el token, ejecuta:

```bash
python /ruta/al/harbiz_ws.py agenda 2026-11-16
```

La primera vez pide correo y contraseña. Después crea `.harbiz-token` en el
**directorio de trabajo actual**, desde el que lanzas el comando; puede ser
distinto de la carpeta donde está el script. En Linux y macOS es un archivo oculto.
Las siguientes ejecuciones desde esa misma carpeta reutilizan el token.
No guarda la contraseña. Si la sesión caduca o se revoca y Harbiz responde con
401/403, pide las credenciales otra vez y reemplaza el token.
Los errores de conexión no provocan un nuevo login.

Puedes guardar la salida sin mezclarla con las preguntas del login:

```bash
python /ruta/al/harbiz_ws.py agenda 2026-11-16 > agenda.json
python /ruta/al/harbiz_ws.py event ID_REAL_DEL_EVENTO > sesion.json
```

Para forzar la renovación:

```bash
python /ruta/al/harbiz_ws.py --login agenda 2026-11-16
```

También puedes elegir otra ruta con `--token-file`. Su carpeta debe existir.
Si defines `HARBIZ_TOKEN`, tiene prioridad sobre el archivo salvo con `--login`.
`status` sin opciones solo comprueba la conexión; no pide credenciales.
El archivo se guarda atómicamente con permisos 600 en POSIX. Es una credencial:
no lo compartas ni lo añadas a Git. Se incluye `.gitignore` para excluirlo.

Comprobación de esta versión: nueve pruebas locales correctas, incluyendo
reutilización, renovación tras rechazo y guardado privado. No se ha probado
un nuevo login real con tus credenciales en este turno.

## Estado verificado del cliente original

Prueba real del 16 de noviembre de 2026, hora de Madrid:

- Conexión TLS a `wss://app.harbiz.io/websocket`: correcta.
- Negociación DDP versión 1: respuesta `connected`.
- Llamada `getAllCalEventsClient` sin autenticar: respuesta DDP `unauthorized`,
  con motivo `No userId found for a getAllCalEventsClient endpoint!`.
- Seis pruebas de protocolo con servidor local: correctas.
- Las consultas autenticadas y el contenido de sus resultados quedan pendientes.

La sesión iniciada en el navegador no autentica automáticamente esta conexión
independiente. No se han extraído credenciales del navegador ni se incluyen en
este paquete.

## Instalación

Python 3.11 o superior:

```bash
python -m pip install -r requirements.txt
python harbiz_ws.py status
```

## Autenticación

Opción interactiva, contraseña sin eco:

```bash
python harbiz_ws.py --login repl
```

También acepta un token Meteor de tu cuenta, mediante un archivo privado o la
variable `HARBIZ_TOKEN`. No pegues el token como argumento de línea de comandos.

```bash
python harbiz_ws.py --token-file /ruta/privada/harbiz-token.txt repl
```

El token se usa en la llamada DDP `login` con `{ "resume": "..." }`. La opción
de contraseña utiliza el mecanismo de Meteor de digest SHA-256 sobre TLS.
La compatibilidad concreta del login de Harbiz debe comprobarse con tu cuenta;
un flujo de segundo factor o un proveedor externo pueden requerir otro proceso.
El cliente guarda el token emitido, pero no la contraseña. Las respuestas se escriben en stdout.

## Consola persistente para el asistente

```bash
python -u harbiz_ws.py --trace repl
```

Cada orden es una línea JSON. El campo `id` de entrada se devuelve en la respuesta.
La conexión permanece abierta entre órdenes, sin repetir el login.

```json
{"id":"estado","op":"status"}
{"id":"autenticar","op":"auth","token_file":"/ruta/privada/harbiz-token.txt"}
{"id":"agenda","op":"agenda","date":"2026-11-16","direction":1}
{"id":"pasados","op":"agenda","date":"2026-11-16","direction":-1}
{"id":"evento","op":"event","event_id":"ID_REAL_DEL_EVENTO"}
{"id":"ejercicios","op":"call","method":"getClientExerciseByCalEvent","params":["ID_REAL_DEL_EVENTO"]}
{"op":"quit"}
```

Las respuestas van por stdout y las trazas por stderr. Las trazas solo incluyen
tipo de mensaje, identificador de llamada, nombre de método y código de error;
no incluyen parámetros, respuestas ni credenciales. Las consultas de datos sí
devuelven su resultado completo por stdout.

## Consultas individuales

```bash
python harbiz_ws.py --login agenda 2026-11-16
python harbiz_ws.py --login agenda 2026-11-16 --past
python harbiz_ws.py --login event ID_REAL_DEL_EVENTO
python harbiz_ws.py --login call calevents.getById --params '["ID_REAL_DEL_EVENTO"]'
```

La agenda replica la forma de llamada encontrada en el frontend:
`getAllCalEventsClient(direction, fecha_EJSON, null)`.
La fecha se codifica como `{"$date": milisegundos_UTC}` a medianoche del día
solicitado. El frontend normaliza las fechas de calendario; hay que comprobar
los límites de día contra resultados autenticados antes de automatizar descargas.
`1` solicita próximos y `-1` pasados respecto a la referencia. No se ha verificado
que el servidor limite esa consulta a un único día: puede devolver varios eventos.

`event` combina `calevents.getById` y `getClientExerciseByCalEvent` para conservar
el detalle de la sesión y sus ejercicios. La estructura final, las respuestas
personales y el progreso deben verificarse con resultados autenticados.

## Integración Python

```python
from harbiz_ws import HarbizClient

async def consultar(token, event_id):
    async with HarbizClient() as client:
        await client.login_token(token)
        return await client.event(event_id)
```

Solo están habilitados los tres métodos de consulta documentados. Para ampliar
las pruebas, revisa primero el método deseado y añádelo a `READ_METHODS`.
No hay reintentos automáticos de llamadas. Si se pierde la conexión, se debe
crear otra y autenticarse de nuevo. Los errores de autorización no se evitan.

## Pruebas

```bash
python -m unittest -v test_harbiz_ws.py
```

Verifican heartbeat DDP, fechas EJSON, correlación de resultados fuera de orden,
errores del servidor, tiempos de espera, desconexiones, protección de credenciales
en las trazas y bloqueo de métodos no habilitados. La autenticación se simula en
estas pruebas; no equivalen a un login real en Harbiz.

Referencia de protocolo: https://github.com/meteor/meteor/blob/devel/packages/ddp/DDP.md
