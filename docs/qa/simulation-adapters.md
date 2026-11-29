# Simulación de Health Connect e IA

Se ejecuta con Node 24 mediante `node --test tests/simulation/health-adapter.test.js tests/simulation/ai-adapter.test.js`. Los datos, identificadores y respuestas son ficticios y se procesan en memoria. La suite completa se ejecuta con `npm run test:simulation`.

## Salud

El modelo de Health Connect simula disponibilidad, permisos de plataforma y detección de duplicados por identificador de origen. Introduce registros en el límite de persistencia del servicio real de Salud y usa el esquema real. La prueba comprueba que se conservan las mediciones ausentes, que los permisos individuales filtran datos mixtos y que una entrega duplicada conserva una corrección manual. La lectura, las revisiones y la exportación pasan por el servicio de xGym. La importación nativa y la deduplicación duradera requieren una implementación y pruebas en otro entorno.

## IA

El modelo simula consentimiento, selección de campos, errores y respuestas que incumplen el contrato. Ante problemas, usa el planificador local. El planificador filtra los ejercicios con vídeo sin revisión y genera una vista previa. Otra prueba usa el servicio de planificación con una transacción en memoria para verificar la aprobación explícita y el rechazo de una vista previa obsoleta. La IA remota, la privacidad del proveedor y el coste se validarán en un entorno autorizado.
