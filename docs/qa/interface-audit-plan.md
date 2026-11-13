# Auditoría completa de interfaz — condición de cierre

Solicitada explícitamente por el usuario el 13/11/2026 al aceptar provisionalmente el diseño para continuar. Responsable: revisión de tarea 17, con correcciones verificadas antes de cerrar entrega. Este documento define trabajo pendiente; no es evidencia de auditoría superada.

## Cobertura obligatoria

- Matriz de los 61 IDs O01–A07 definida en `../design/screen-state-matrix.md`; todas las vistas implementadas y todas las variaciones de estado aplicables. Cualquier vista o integración no habilitada se identifica con su alternativa y límite, no se contabiliza como probada con datos reales.
- Móvil 360×800 y 390×844; escritorio 1280×800 y 1440×900; claro y oscuro, zoom200%, textos largos, viewport estrecho y navegación sin controles ocultos.
- Todos los recorridos F01–F10 y variantes: vacío, carga, error, sin conexión, contenido, vídeo pendiente, importación parcial, conflicto, permisos independientes, cambio de cuenta y recuperación.
- Navegación real: calendario visible al seleccionar, fecha/selección/origen al volver por flecha y navegador, lista completa por defecto, registros por sesión/ejercicio y corrección histórica coherente.
- Modal de descanso: foco inicial, trampa de Tab, Escape, cierre/reapertura, recuperación de foco/scroll, pausa/ajustes y contexto de sesión conservado.
- Accesibilidad: teclado, foco visible, nombres/etiquetas, roles/lectura, controles≥44×44, contraste AA medido por componente/estado/tema, tablas y alternativas textuales de gráficos, anuncios de errores/guardado. Registrar aparte validación real con tecnologías de asistencia si no se dispone de ella.
- Morado principal y coherencia del sistema visual; jerarquía, legibilidad, consistencia y diferencias reales de Mi visión/Objetivo/Mini victoria en formularios, datos y vacíos.
- Estados honestos de guardado, offline y sincronización: errores no se anuncian como éxito; no pérdidas silenciosas; categorías privadas configurables; descanso sin castigo.

## Evidencia y salida

En `acceptance-v1.md` y artefactos QA de tarea17, registrar por escenario: vista/estado/tamaño/tema, pasos, resultado esperado/observado, captura, fallo y corrección, comando/prueba y revalidación. Distinguir automático, inspección visual y prueba humana. No contar pruebas pendientes de teléfono/cuenta/lector como aprobadas.

Cerrar cada Critical/Important antes de declarar aceptación. Las observaciones menores conservan resolución explícita y trazable. La auditoría del producto se suma a las revisiones por tarea y a la revisión técnica final de toda la rama. No autoriza desplegar ni usar servicios no validados.
