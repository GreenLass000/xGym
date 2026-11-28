# Verificación de la etapa local

La rama `codex/maestro-v1-sdd` continúa el plan con cuentas de este navegador. La entrega local queda integrada hasta `5161e63`.

## Resultado

| Parte del plan | Entrega local | Pendiente |
| --- | --- | --- |
| Cuentas y privacidad | Alta con contraseña, datos cifrados por cuenta, bloqueo por pestaña y cambio offline. El espacio anterior sigue disponible desde el selector. El bloqueo manual espera los guardados y permite revisar un conflicto o borrador antes de salir. | Inicio con Google, recuperación remota y transferencia de una bóveda a un navegador nuevo. |
| Versiones y sincronización | Recuperación de una revisión de sesión o de una sola serie. Cada escritura de la bóveda comprueba la revisión frente a otras pestañas y rechaza cambios obsoletos. | Servidor, cola remota y sincronización entre dispositivos. |
| Salud | Sueño, actividad y ciclo por entrada manual. Permisos separados para sueño, pasos y distancia, frecuencia cardíaca y ciclo. Descarga por categorías. | Validación del puente de Health Connect y de los permisos en un Android físico. |
| Adaptación opcional | El motor local sigue generando propuestas en el flujo existente. Ajustes muestra el estado de la asistencia remota. | Proveedor de IA y consentimiento para su uso. |
| Revisión de interfaz | Inspección automatizada y revisión visual en Chromium con datos sintéticos. | Auditoría completa de estados y comprobación con tecnologías de asistencia. |

La bóveda utiliza PBKDF2-SHA-256 y AES-GCM con una clave de sesión que no se guarda. Una transacción que cambia datos cifra de nuevo el contenido de la cuenta y lo sustituye si sigue vigente su revisión. El coste de guardado crece con los datos acumulados. Las cuentas cifradas requieren HTTPS o localhost. Las copias descargadas son JSON sin cifrar y se restauran en la cuenta de origen; volver a crear el mismo nombre no recrea su identidad. Los nombres de cuenta se muestran en el selector del dispositivo.

Los borradores de Salud se conservan al navegar dentro de la misma cuenta abierta. Un cambio de permisos de actividad mantiene los campos con permiso vigente. Los borradores siguen en memoria hasta confirmar el registro, descartarlos o cerrar la cuenta. Recargar la página también los elimina.

El espacio anterior permanece en su almacenamiento original. Una cuenta nueva no importa los datos anteriores de forma automática. En Salud, los permisos delimitan el registro, la vista y la descarga selectiva. Al abrir Salud o solicitar una descarga se consultan los permisos vigentes, incluidos los cambios de otra pestaña. Una pantalla que ya estaba abierta conserva su vista hasta volver a abrirla. La copia completa del propietario incluye sus registros locales.

## Qué se comprobó

- `npm test` completó 316 pruebas. `npm run build` generó la aplicación de producción.
- `npm run test:accounts` en Chromium. Incluye inspección del contenido cifrado, aislamiento de propietarios, contraseña incorrecta, acceso offline, salud persistente, permisos cambiados desde otra pestaña y conservación de formularios al intentar bloquear.
- `npm run test:e2e` cubre IndexedDB, operaciones de entrenamiento, modos especiales y Mi espacio. `npm run test:offline` comprueba recarga, registro y reanudación sin red en producción.
- Barrido en Chromium de 12 destinos a 360×800, 390×844, 1280×800 y 1440×900, en claro y oscuro. El barrido anterior reproducía un ancho de 413 px en Progreso en móviles de 360 y 390 px. Después del ajuste, las 96 combinaciones se recorrieron sin desbordes horizontales ni errores JavaScript.
- Revisiones visuales de Astra en móvil y escritorio. Se ajustaron el foco al navegar desde Más, el saludo de una cuenta nueva, el orden de las métricas en Progreso, los textos de estados y la distribución de favoritos en Ajustes.
- La primera revisión técnica detectó pérdida de cambios al bloquear tras un conflicto y una escritura al volver a abrir una pestaña. El límite de uso de agentes interrumpió la primera revisión. La revisión posterior encontró permisos de Salud obsoletos entre pestañas y pérdida de borradores de Salud al navegar. Sol aprobó la entrega local en `5161e63` después de comprobar las correcciones. Su ejecución independiente pasó 100 pruebas específicas y los dos recorridos de permisos en Chromium.

## Continuación

La verificación anterior es de la aplicación local. Para cerrar la auditoría global todavía faltan los recorridos de cuentas remotas, sincronización, teléfono Android, zoom en el navegador y tecnología de asistencia. El alcance de la auditoría global sigue descrito en [plan de auditoría](interface-audit-plan.md). La evidencia de trabajo y las observaciones por etapa están en [progreso del plan](../superpowers/progress/2026-11-12-actualizacion-documento-maestro-v1.md).
