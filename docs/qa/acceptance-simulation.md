# XGym v1 · Aceptación en simulación

El entorno usa datos ficticios. Los modelos de servicios quedan en `tests/simulation/`. Las pruebas de navegador abren perfiles aislados con la aplicación local o el prototipo de diseño.

| Área | Evidencia obtenida | Validación real pendiente |
| --- | --- | --- |
| T13 · Cuentas | Dos clientes prueban un callback de Google ficticio de un solo uso, recuperación por correo simulada, caducidad, revocación y aislamiento por identidad contra un servidor en loopback. | Configuración y comportamiento reales de Google, correo y el proveedor elegido. [Contrato de cuentas](simulation-remote.md) |
| T14 · Sincronización | El modelo comprueba reintentos tras perder la confirmación, series independientes, conflicto, recuperación de una versión, borrado lógico, cola por cuenta y revocación de permisos. Ante caída o cuota simuladas, la operación queda pendiente y se aplica una vez al recuperar el servicio. La validación de series usa el esquema de xGym. | Backend desplegado, transacciones y cola duradera entre dispositivos. [Contrato de sincronización](simulation-remote.md) |
| T15 · Health Connect | Los datos ficticios de sueño, pasos y frecuencia cardíaca pasan por el servicio o esquema de Salud. Se comprueban permisos independientes incluso en datos mixtos, duplicados, REM ausente, corrección manual, revisión y exportación. | Lectura, permisos y revocación de Android en un teléfono físico, historial de importación duradero y avisos en pantalla bloqueada. [Pruebas de adaptadores](simulation-adapters.md) |
| T16 · IA opcional | Respuestas ficticias prueban falta de consentimiento, contexto limitado, caída, cuota, respuesta inválida, ejercicios rechazados, vista previa y aprobación explícita. El planificador local aporta la alternativa. | Evaluación de proveedor, privacidad y coste en un entorno autorizado. [Pruebas de adaptadores](simulation-adapters.md) |
| Vídeo | Chromium reproduce dos WebM generados, guarda su revisión privada y abre una alternativa tras un error 503. Cambiar los bytes del primero vuelve a poner su revisión en pendiente. Se comprueba a 390 y 1440 px. | Permisos de uso y reproducción de los vídeos concretos del catálogo. |
| Notificaciones | El modelo de pantalla bloqueada oculta datos sensibles por defecto. Comprueba consentimiento explícito, categorías y horario silencioso. | Entrega y texto efectivos de una notificación en la pantalla bloqueada de un teléfono. |
| T17 · Interfaz | El prototipo recorre sus 61 IDs en los cinco estados, 305 combinaciones. Se prueban 64 disposiciones representativas, navegación, foco y teclado. En la aplicación local se comprueban el diálogo de descanso, la tabla de Progreso, las etiquetas de Salud y un mensaje de error de fecha en una región de estado. | Auditoría completa de estados de la aplicación y lectura de controles con una persona y tecnología de asistencia. [Matriz del prototipo](simulation-interface.md) |
| Harbiz | Las pruebas locales verifican previsualización, idempotencia, rango de 396 fechas, reapertura y copia. El contraste real anterior queda recogido en el informe agregado. | Exhaustividad del histórico en directo y fuente autorizada para sincronización periódica. [Informe Harbiz](../integrations/harbiz-pilot-report.md) |

## Repetir la verificación

Con Node 24, Chromium de Playwright y FFmpeg con `libvpx`:

```sh
npm run test:simulation
```

El comando ejecuta 15 pruebas de contratos, reproduce archivos generados, consulta el árbol de accesibilidad de Chromium y recorre la matriz del prototipo. Los recorridos de la aplicación publicada localmente y los flujos F01–F10 se detallan en [Aceptación v1](acceptance-v1.md).

Pasaron también las 316 pruebas de `npm test`, la compilación, las suites de navegador, cuentas, importación y trabajo sin conexión, y las regresiones de zoom al 200% y tamaño de controles. Sol repitió las pruebas de simulación y aprobó su alcance.
