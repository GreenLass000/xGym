# Copia reanudable de Harbiz

Desde la raíz del repositorio ejecuta:

```bash
scripts/harbiz-cliente-token-automatico/harbiz-ws/.venv/bin/python scripts/harbiz-extractor/extract.py
```

Usa la sesión privada existente del cliente Harbiz. Si ha caducado solicitará correo y contraseña por terminal; la contraseña no se muestra. `--login` fuerza el inicio de sesión. También se puede elegir `--token-file RUTA`. No envíes el token a nadie ni lo incluyas en Git.

La copia se guarda por defecto en `scripts/harbiz-extractor/datos-privados/`: `dias/AAAA-MM-DD/ID.json` conserva el evento de agenda y las respuestas disponibles de detalle y ejercicios, y `estado.sqlite3` mantiene el progreso. `origenes-locales/` contiene copias íntegras con SHA-256 y metadatos de procedencia de los históricos locales detectados en el cliente y en Documentos/ChatGPT; no sobrescribe las fuentes ni los resultados nuevos. Los archivos originales se copian con extensión `.original`; el metadato indica su nombre y ruta originales. Las versiones distintas se conservan. La copia de seguridad de xGym puede ocupar más de 80 MB. La carpeta predeterminada está ignorada por Git y se crea con permisos privados. Contiene datos personales: no la publiques ni compartas sin revisarla. `--salida RUTA` cambia el destino; si está dentro del repositorio debe estar ignorada por Git. En un directorio ya existente sus permisos no se modifican; asegúrate de que restringen el acceso.

El programa consulta agenda pasada y futura, con páginas solapadas, y después obtiene el detalle y los ejercicios de cada evento por separado. Muestra el avance y guarda cada respuesta en un archivo individual, mediante escritura atómica. Si una consulta falla, conserva las demás respuestas y deja registrada la consulta pendiente. Al interrumpirlo con Ctrl+C o después de un error, vuelve a ejecutar el mismo comando para continuar. Los fallos individuales quedan pendientes y producen salida distinta de cero. Cuando ya se ha completado el barrido de agenda, la siguiente ejecución vuelve a consultar la agenda aunque haya detalles pendientes. Si una página saturada o con empates impide garantizar la cobertura, se registra y muestra el aviso, se guardan los detalles ya descubiertos y termina con código distinto de cero; al repetir se vuelve a intentar. La base SQLite y los JSON deben conservarse juntos: los JSON que falten o difieran se reconstruyen desde la base. Si cambia la fecha o contenido de un evento, su anterior JSON se mueve a `revisiones/`.

Se utiliza la API de lectura conocida del cliente local: agenda, detalle de evento y ejercicios. No se eliminan ni modifican datos de Harbiz. Solo incluye lo que esos métodos devuelven; no garantiza exportar información fuera de ellos. El chat requiere otra conexión y no se descarga aquí. Se conservan enlaces, pero no se descargan archivos multimedia ni vídeos. Si la red se corta, vuelve a ejecutar el comando. Los días sin eventos no son prueba de descanso ni de que el servicio no oculte registros. La fecha civil usa Europe/Madrid y el instante original se conserva en los datos.

Para entrenamientos se solicita también la consulta de ejercicios. Harbiz rechaza esa consulta para los tipos `videoSession`, `cardio`, `document` y `registerActivity`; en ellos se conserva el evento completo devuelto, se marca `estado_ejercicios: no_aplicable` y se conserva cualquier error anterior en `errores_previos`. Esto no indica que se hayan descargado los archivos o vídeos enlazados. Los errores de consulta del detalle y de ejercicios de entrenamientos siguen pendientes para reintento; los tipos desconocidos se consultan y no se clasifican automáticamente.

Para verificar la lógica sin conectar con Harbiz:

```bash
python3 -m unittest discover -s scripts/harbiz-extractor -p 'test_*.py'
```
