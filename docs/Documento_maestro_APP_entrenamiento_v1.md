|     |     |     |
|-----|-----|-----|

PRODUCTO DIGITAL · ESPECIFICACIÓN CONSOLIDADA

Tu entrenamiento.  
Tu ritmo.  
Tu espacio.

Documento maestro de requisitos, mapa de pantallas, sistema visual y plan de prototipado móvil y escritorio.

VERSIÓN 1.0 \| 12 DE NOVIEMBRE DE 2026 \| 6 RONDAS DE DECISIONES

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr class="header">
<th><strong>Estado del proyecto<br />
</strong>Definición funcional consolidada. No se ha iniciado la programación ni se ha creado un prototipo navegable. Algunas integraciones y automatismos siguen sujetos a pruebas técnicas.</th>
</tr>
</thead>
<tbody>
</tbody>
</table>

| **DECISIÓN**    | **CRITERIO CERRADO**                                                                          |
|-----------------|-----------------------------------------------------------------------------------------------|
| **ENFOQUE**     | Entrenamiento, movilidad, recuperación y desarrollo personal independientes pero compatibles. |
| **EXPERIENCIA** | App clara, deportiva, con personalidad editorial; azul, morado y acentos cálidos.             |
| **PLATAFORMAS** | Webapp accesible mediante enlace + complemento Android para datos del móvil.                  |
| **RESTRICCIÓN** | Priorizar coste recurrente cero, sin prometer servicios gratuitos ilimitados.                 |

Documento de diseño y producto. Las referencias a otras apps son inspiraciones de patrones de experiencia, nunca instrucciones para copiar sus interfaces.

# 0. Resumen ejecutivo y decisiones maestras

La experiencia se organiza alrededor del entrenamiento de hoy. Lo avanzado queda disponible a un toque o dentro de secciones específicas. El usuario puede entrenar sin Internet, registrar sus datos y corregir su semana ante imprevistos, manteniendo siempre el control de las recomendaciones.

| **DECISIÓN**   | **CRITERIO CERRADO**                                                                                                                                          |
|----------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **NAVEGACIÓN** | Barra inferior persistente con 4–5 destinos configurables por perfil; todos los apartados accesibles.                                                         |
| **INICIO**     | Sesión del día, mini calendario, imprevistos, próximos entrenos, días de descanso, objetivos y widgets reordenables/ocultables/redimensionables.              |
| **PLAN**       | Indicar cuántos días entrenar; la app propone la distribución y ofrece replanificaciones aprobadas por el usuario.                                            |
| **ENTRENADOR** | Híbrido: motor de reglas offline + IA complementaria conectada cuando exista servicio; cambios nunca automáticos.                                             |
| **VIDEOS**     | Cada ejercicio utilizable requiere vídeo válido; original de Harbiz si procede, alternativa autorizada, idioma español preferente y revisión humana si falta. |
| **PERFILES**   | Cuentas individuales con Google o correo y contraseña; datos privados por usuario; biblioteca compartida únicamente si se habilita.                           |
| **SALUD**      | Sueño y ciclo menstrual independientes; sincronización local/nube elegible por tipo de dato; sueño no influye por ahora en el plan.                           |
| **PERSONAL**   | Área independiente para yo ideal, metas, hitos, diario, mini victorias y revisión semanal.                                                                    |

## 0.1 Niveles de decisión

| **ETIQUETA**        | **SIGNIFICADO**                                            | **TRATAMIENTO**                                                  |
|---------------------|------------------------------------------------------------|------------------------------------------------------------------|
| **CONFIRMADO**      | Marcado o elegido expresamente en las seis rondas.         | Requisito para diseño y pruebas.                                 |
| **NO SELECCIONADO** | Se dejó sin marcar, sin contradecir requisitos anteriores. | No se presupone activo; puede recuperarse posteriormente.        |
| **PENDIENTE**       | Hay que decidir un detalle o comprobar viabilidad.         | Diseñar un estado alternativo; anotar responsable/prueba.        |
| **FUTURO**          | Se mencionó para incorporar más adelante.                  | Preparar extensibilidad; no incluir como entrega imprescindible. |

## 0.2 Principios que no se negocian

- Que la pantalla de inicio responda a «¿qué me toca hoy?» y «¿qué pasa si hoy no puedo?».

- Que la profundidad estadística no complique el registro diario de una serie.

- Que el usuario apruebe cambios de entrenamiento y vea claramente lo que se va a modificar.

- Que el descanso nunca se convierta en un fracaso de la gamificación.

- Que salud, ciclo y diario personal sean privados y configurables.

- Que el historial importado conserve su procedencia y no se mezcle silenciosamente con registros nuevos.

- Que una ausencia de datos, vídeo o conexión se muestre honestamente en la interfaz.

# 1. Requisitos funcionales consolidados

## 1.1 Inicio, navegación y estética

- Inicio personalizado con sesión principal, duración, ejercicios, acciones rápidas, mini calendario, días futuros y de descanso, racha y progreso semanal.

- Navegación inferior siempre visible con selección de 4–5 pestañas favoritas; buscador global de ejercicios, rutinas, fechas y comodines.

- Widgets por usuario: ordenar, ocultar, mostrar y ajustar tamaños. Restablecer diseño sin borrar información.

- Modo claro principal; modo oscuro disponible. Identidad azul/morado con toques cálidos y avatar ilustrado con atuendo de casa/gimnasio.

- Tarjetas de ejercicio con imagen o ilustración grande, vídeo, texto breve y controles grandes. Tipografía clara, accesibilidad y densidad compacta.

## 1.2 Entrenamiento diario y planificación

- Calendario semanal y mensual con edición de días pasados, sesiones completadas, omitidas, programadas y descansos.

- Rutinas existentes y rutinas propias; sesiones por zona muscular, casa, gimnasio o exterior; material y duración definidos por usuario, sin menús de 5/10/15 minutos obligatorios.

- Plan semanal y bloques plurise­manales de progresión. Número de días decidido por usuario; distribución sugerida con aprobación.

- Recolocación asistida por imprevistos, propuestas alternativas y registro de cambios; plantillas y reutilización de semanas.

- Sesión con dos visualizaciones: ejercicio protagonista o lista de todos. Botones grandes, registro por serie, peso, repeticiones, series y descanso; notas y esfuerzo final.

- Marcado de serie con un toque, inicio automático de descanso, personalización de tiempo, pausa/reanudación y persistencia aunque se cierre la app.

- Vídeo reproducible sin perder datos; corrección de series antes de terminar; resumen final con récords y estadísticas.

- Chequeo contextual según molestias u otra circunstancia relevante; no encuesta obligatoria cada día.

## 1.3 Motor inteligente y recuperación

- Generación de rutinas usando historial y biblioteca, pesos previos, frecuencia por músculo, objetivos, lugar y material disponible.

- Detección orientativa de estancamientos, propuestas de progresión de carga/repeticiones o regresión, y sugerencia de semanas de descarga cuando proceda.

- Limitaciones físicas declaradas por usuario como restricciones de seguridad. Ajuste voluntario de dificultad y dos o tres alternativas.

- Motor local de reglas que funcione offline. IA conectada opcional para propuestas complejas; nunca ejecuta cambios sin consentimiento.

- Registro de esfuerzo, sensaciones, dolor y molestias solo para historial y estadísticas, no como señal automática de aprendizaje que modifique el plan.

- Registro y prevención de recomendaciones inadecuadas ante molestias; señales de alarma se derivan a consejo de evaluación profesional, sin diagnóstico ni tratamiento automatizado.

- Sueño registrado y analizado por separado, pero no utilizado por ahora para adaptar la planificación.

## 1.4 Biblioteca, vídeos y Harbiz

- Biblioteca unificada por ejercicio, músculo principal/secundario, patrón de movimiento, material, dificultad, variantes y progresiones/regresiones.

- Vídeo obligatorio para ejercicio activo: priorizar fuente original legítima; buscar alternativa en español y hacer validación del usuario si hay candidatos.

- Descripción breve, ejecución, errores frecuentes, precauciones, favoritos y colecciones. Sin obligación de permitir que el usuario suba vídeos propios.

- Importar el periodo completo 01/10/2025–31/10/2026, incluidos días sin entrenamientos; distinguir «sin actividad» de «sin datos».

- Preservar secuencia, programas, fechas, series, repeticiones, pesos, descansos, instrucciones y enlaces disponibles; conservar datos fuente por separado.

- Prueba inicial de una semana; informe de cobertura, deduplicación, normalización de nombres, vídeos pendientes, reimportación idempotente.

- Plan técnico de importación mixta: navegación autenticada en móvil/web y ficheros cuando existan; sincronización posterior sujeta a disponibilidad real.

## 1.5 Estadísticas y motivación

- Mapa de calor muscular diario/semanal/mensual, volumen de entrenamiento, series, carga, frecuencia, pesos, marcas y comparativas temporales.

- Evolución de constancia, sesión completada, omitida y descanso planificado; informes semanales/mensuales y exportaciones.

- Relación temporal entre molestias y ejercicios, con advertencia expresa: correlación no equivale a causalidad.

- Panel personalizable con filtros, agrupaciones y widgets; identificación orientativa de grupos menos entrenados, sin diagnóstico de desequilibrio.

- Gamificación equilibrada: puntos, niveles, insignias, retos, marcas, regreso tras pausas, victorias mensuales y descanso reconocido como progreso.

- Rachas, mensajes, puntos y recompensas desactivables individualmente; sin competición obligatoria.

## 1.6 Comodines y situaciones especiales

- Mapa corporal anatómico interactivo, frontal y posterior, con selección de músculo/subzona, intensidad y tipo de sensación.

- Comodines por cuello, espalda, cadera, coche, etc., ampliables; vídeos, tareas marcables y valoración de si ayudaron.

- Modos de vacaciones, viaje, estrés, mucho tiempo sentado, semana complicada, cansancio, poco descanso y vuelta a la rutina.

- Alternativas adaptadas a espacio/material/duración y opción de descanso; historial de molestias y su evolución.

- Situaciones especiales y comodines personalizables, sin confundir recomendaciones de actividad con valoración médica.

## 1.7 Sueño, ciclo, desarrollo personal y perfiles

- Mi Fitness/Health Connect como vía preferida para horas, sueño ligero/profundo/REM/despertares, pasos, distancia y frecuencia cardiaca cuando esté disponible.

- Edición manual de noches incompletas; sincronización por categoría de datos y fecha de última actualización.

- Calendario menstrual privado y opcional, registro manual alternativo e independencia respecto al resto de datos.

- Área personal: «yo ideal» por áreas, visión con imágenes/frases, metas a largo plazo, hitos, microacciones, calendario, mini victorias, diario, aprendizajes y revisiones semanales.

- Versiones históricas del yo ideal, adjuntos, exportación, panel de progreso personal propio e integración en Inicio solo si el usuario la configura.

- Cuentas individuales: inicio con Google y correo/contraseña; perfiles, avatar, colores y preferencias; datos separados y permisos granulares.

- Biblioteca común de ejercicios y asignación voluntaria de rutinas a otro perfil con permisos adecuados. Desarrollo personal y sueño nunca compartidos por defecto.

- Preparación para futuro módulo de hábitos: andar, alimentación saludable y otras rutinas de vida.

# 2. Inventario de pantallas y estados

Convención de IDs: O = acceso/perfil; I = inicio; P = planificación; T = entrenamiento; B = biblioteca; C = cuerpo/acompañamiento; E = estadísticas/salud; D = desarrollo personal; A = administración. Los IDs permiten enlazar prototipos, requisitos y pruebas.

## 2.1 Acceso y perfil

| **ID**  | **PANTALLA / VISTA**        | **CONTENIDO Y ACCIONES CLAVE**                                                            |
|---------|-----------------------------|-------------------------------------------------------------------------------------------|
| **O01** | Bienvenida / acceso         | Entrar con Google o correo y contraseña; explicación mínima de privacidad.                |
| **O02** | Alta / recuperación         | Alta, verificación, recuperación de contraseña, gestión de sesión.                        |
| **O03** | Configuración inicial       | Objetivos físicos, días disponibles, material, lugar, experiencia y preferencias.         |
| **O04** | Cambio de cuenta            | Acceso rápido entre cuentas independientes; no filtrar datos de otra persona.             |
| **O05** | Perfil y avatar             | Avatar con indumentaria casa/gimnasio, paleta personal, tipografía y tamaño de controles. |
| **O06** | Privacidad por tipo de dato | Configurar sincronización local/nube para sueño, ciclo, diario y otros tipos.             |

## 2.2 Inicio y navegación

| **ID**  | **PANTALLA / VISTA**  | **CONTENIDO Y ACCIONES CLAVE**                                                                                         |
|---------|-----------------------|------------------------------------------------------------------------------------------------------------------------|
| **I01** | Inicio / Hoy          | Tarjeta de sesión, mini calendario, próximos entrenos/descansos, objetivos y accesos «No puedo», «Molestias», «Viaje». |
| **I02** | Editar portada        | Cambiar orden, tamaño, visibilidad y posición de tarjetas; vista previa/restablecer.                                   |
| **I03** | Selector de pestañas  | Elegir 4–5 destinos; resto accesible desde menú «Más» o buscador.                                                      |
| **I04** | Búsqueda global       | Ejercicios, rutinas, fecha, comodín, historial; filtros y coincidencias.                                               |
| **I05** | Estado sincronización | Indicador discreto de conexión/cambios pendientes y última sincronización.                                             |

## 2.3 Plan y calendario

| **ID**  | **PANTALLA / VISTA**           | **CONTENIDO Y ACCIONES CLAVE**                                                               |
|---------|--------------------------------|----------------------------------------------------------------------------------------------|
| **P01** | Calendario semanal             | Días de fuerza, movilidad, descanso, pendientes y omitidos; abrir día.                       |
| **P02** | Calendario mensual             | Navegación histórica y futura; filtro por zona, estado y lugar.                              |
| **P03** | Detalle del día                | Sesión prevista, completada o sustituida; notas, acciones, editar fecha anterior.            |
| **P04** | Planificador semanal           | Número de días, disponibilidad opcional, material y duración; propuesta previa a aprobación. |
| **P05** | Replanificar semana            | Opciones de recolocación con impacto visible; aceptar o cancelar.                            |
| **P06** | Bloques de progresión          | Bloques plurise­manales, objetivos, carga objetivo y revisión de propuesta.                   |
| **P07** | Plantillas / semanas guardadas | Duplicar semana, guardar rutina favorita y modificar copia.                                  |

## 2.4 Entrenar

| **ID**  | **PANTALLA / VISTA**       | **CONTENIDO Y ACCIONES CLAVE**                                                            |
|---------|----------------------------|-------------------------------------------------------------------------------------------|
| **T01** | Ficha de sesión            | Resumen accesible de ejercicios, duración y dificultad, sin obligar a previsualizar todo. |
| **T02** | Ejercicio protagonista     | Vídeo y ficha, series con controles grandes, reposo y navegación entre ejercicios.        |
| **T03** | Lista de sesión            | Todas las series desplegables; cambiar a vista protagonista sin pérdida de datos.         |
| **T04** | Descanso activo            | Cuenta atrás automática, +/− duración y avisos configurables.                             |
| **T05** | Pausa / reanudar           | Estado de sesión persistente, reinicio sin pérdida tras cierre o bloqueo.                 |
| **T06** | Resumen final              | Realizado, récords, esfuerzo/molestias/sensaciones para estadísticas y notas.             |
| **T07** | Editor de sesión histórica | Corregir series o notas en fecha pasada con trazabilidad.                                 |

## 2.5 Biblioteca y vídeos

| **ID**  | **PANTALLA / VISTA**     | **CONTENIDO Y ACCIONES CLAVE**                                              |
|---------|--------------------------|-----------------------------------------------------------------------------|
| **B01** | Catálogo y filtros       | Búsqueda por músculo, patrón, material, variante, dificultad y nombre.      |
| **B02** | Ficha del ejercicio      | Vídeo validado, ejecución, músculos, errores, precauciones, alternativas.   |
| **B03** | Variantes y progresiones | Relaciones entre variantes, regresión/progresión y sus vídeos.              |
| **B04** | Favoritos / colecciones  | Guardar, agrupar y recuperar ejercicios recurrentes.                        |
| **B05** | Revisar vídeo            | Candidatos válidos; aceptar manualmente o mantener ejercicio no disponible. |

## 2.6 Mi cuerpo, comodines y situaciones

| **ID**  | **PANTALLA / VISTA**       | **CONTENIDO Y ACCIONES CLAVE**                                           |
|---------|----------------------------|--------------------------------------------------------------------------|
| **C01** | Mapa corporal              | Frente/espalda, zoom por músculos/subzonas, zonas recientes.             |
| **C02** | Registrar molestia         | Ubicación, intensidad, tipo, fecha y notas; filtro de señales de alarma. |
| **C03** | Recomendaciones de comodín | Vídeos suaves, descansos o adaptaciones con precauciones.                |
| **C04** | Historial de molestias     | Evolución de zonas y respuesta tras ejercicios; sin diagnóstico.         |
| **C05** | Catálogo de comodines      | Cuello/espalda/coche/cadera/propios, elementos completables.             |
| **C06** | Situaciones especiales     | Modos vacaciones/viaje/estrés/sedentarismo/cansancio/vuelta.             |
| **C07** | Configurar modo especial   | Duración, entorno, material y adaptación del plan propuesto.             |

## 2.7 Estadísticas, sueño y ciclo

| **ID**  | **PANTALLA / VISTA**      | **CONTENIDO Y ACCIONES CLAVE**                                       |
|---------|---------------------------|----------------------------------------------------------------------|
| **E01** | Panel configurable        | Widgets deportivos, filtros temporales, exportación e informes.      |
| **E02** | Mapa de calor muscular    | Vista corporal, actividad por periodo, volumen y frecuencia.         |
| **E03** | Evolución por ejercicio   | Gráficas de peso, repeticiones, volumen, marcas y comparativas.      |
| **E04** | Constancia / logros       | Calendario, rachas, niveles, retos e hitos, ajustes independientes.  |
| **E05** | Molestias y entrenamiento | Series temporales de molestias y actividad con aviso de correlación. |
| **E06** | Sueño                     | Horas, ligero/profundo/REM, despertares, edición manual y fuente.    |
| **E07** | Actividad diaria          | Pasos, distancia, FC compatible y última sincronización.             |
| **E08** | Ciclo menstrual           | Calendario privado, entradas manuales, exportación y permisos.       |
| **E09** | Informes / exportación    | Informes semanal y mensual, CSV/JSON u otros formatos por definir.   |

## 2.8 Desarrollo personal

| **ID**  | **PANTALLA / VISTA**    | **CONTENIDO Y ACCIONES CLAVE**                                          |
|---------|-------------------------|-------------------------------------------------------------------------|
| **D01** | Mi espacio              | Inicio independiente: áreas vitales, prioridades y victorias recientes. |
| **D02** | Yo ideal                | Visión escrita/visual por área, versiones históricas y edición.         |
| **D03** | Objetivos e hitos       | Plazos, prioridades, microacciones, hitos y progreso.                   |
| **D04** | Mini victorias          | Registro rápido por fecha/categoría y línea temporal.                   |
| **D05** | Diario personal         | Texto libre, notas, aprendizajes y adjuntos.                            |
| **D06** | Revisión semanal        | Preguntas guiadas y plantillas seleccionables.                          |
| **D07** | Calendario personal     | Eventos e hitos desligados del calendario deportivo.                    |
| **D08** | Estadísticas personales | Evolución por área, filtros, hitos y exportación.                       |

## 2.9 Administración y sistema

| **ID**  | **PANTALLA / VISTA**        | **CONTENIDO Y ACCIONES CLAVE**                                             |
|---------|-----------------------------|----------------------------------------------------------------------------|
| **A01** | Centro de importaciones     | Seleccionar fuente, mostrar cobertura por semana, origen y permisos.       |
| **A02** | Prueba Harbiz               | Importación piloto de una semana, validación y reporte.                    |
| **A03** | Revisión de datos           | Duplicados, fechas desconocidas, vídeos pendientes y conflicto de nombres. |
| **A04** | Configuración de conexión   | Mi Fitness/Health Connect, permisos separados, últimas importaciones.      |
| **A05** | Historial de sincronización | Cola pendiente, errores, últimas escrituras y recuperación de versiones.   |
| **A06** | Backups y exportaciones     | Descargar copia, restaurar, eliminar datos y gestionar retención.          |
| **A07** | Notificaciones y logros     | Horarios y categorías, puntos/rachas/insignias por separado.               |

# 3. Flujos de usuario y excepciones

## F01 · Primera visita

1.  Crear cuenta por Google o correo/contraseña.

2.  Elegir perfil/objetivos, lugar, material, número de días y preferencias de privacidad.

3.  Configurar 4–5 pestañas y acceso opcional a datos del teléfono.

4.  Ver Inicio con ejemplo/estado vacío y propuesta de cargar o crear la primera rutina.

Excepciones: Si no hay historial, el sistema guía a crear un plan sin presentar datos ficticios como reales.

## F02 · Sesión del día

5.  Abrir Inicio y consultar la sesión prevista.

6.  Si hay circunstancia relevante, realizar chequeo contextual; de lo contrario, entrar directamente.

7.  Elegir vista individual o lista, consultar vídeo y registrar series/pesos/repeticiones.

8.  Completar serie; descanso automático editable. Pausar o continuar.

9.  Finalizar; ver sesión, récords y registrar esfuerzo/sensaciones con finalidad estadística.

Excepciones: Si no hay vídeo válido, no se ofrece ese ejercicio como recomendación activa; se plantea alternativa validada.

## F03 · No puedo entrenar hoy

10. Tocar «No puedo hoy».

11. Analizar distribución propuesta, historial reciente, disponibilidad declarada y no solapamiento de sesiones exigentes.

12. Presentar varias alternativas con calendario antes/después.

13. Aprobar una propuesta y guardar revisión recuperable.

Excepciones: Si no cabe recolocar sin sobrecargar, ofrecer omisión o reducción sin culpabilizar.

## F04 · Molestia o comodín

14. Seleccionar zona frontal/posterior y subzona muscular.

15. Indicar tipo, intensidad y contexto; comprobar señales de alarma con reglas conservadoras.

16. Ver opciones de actividad suave, adaptación o descanso con vídeo validado.

17. Marcar lo realizado y registrar si ayudó, no cambió o empeoró.

Excepciones: Si hay síntomas que exigen evaluación, no dar una pauta de tratamiento: recomendar asistencia profesional.

## F05 · Viaje, vacaciones o estrés

18. Elegir modo especial y duración.

19. Indicar restricciones de tiempo, material y entorno.

20. Ver alternativas respecto al plan actual y escoger una.

21. Conservar el plan original y registrar el modo aplicado.

Excepciones: Si se desactiva el modo, proponer vuelta progresiva sin forzar acumulaciones.

## F06 · Importar Harbiz

22. Iniciar prueba de una semana desde la sesión autorizada o archivo.

23. Registrar datos crudos y la procedencia; normalizar identificadores, fechas, nombres y series.

24. Mostrar duplicados, lagunas, vídeos y cobertura de esa semana.

25. Aceptar la prueba e iniciar importación por todo el rango; revisión por lotes.

26. Activar únicamente ejercicios con vídeo validado y generar informe final.

Excepciones: Sin acceso al histórico completo, conservar estado pendiente; nunca inventar actividades o vídeos.

## F07 · Datos de Xiaomi

27. Conectar Mi Fitness con Health Connect donde el teléfono lo permita.

28. Dar permiso granular por tipo de dato y elegir guardado local o sincronizado.

29. Leer datos realmente presentes, anotar fuente y fecha.

30. Mostrar noches, etapas, pasos y FC compatibles; permitir corrección manual cuando falten entradas.

Excepciones: No deducir fases ausentes ni usar sueño para cambiar rutinas; permisos revocables.

## F08 · Entrenar sin Internet

31. Abrir recursos previamente guardados, ejecutar sesión y registrar cada serie localmente.

32. Mostrar cambios pendientes discretamente.

33. Al volver conexión, sincronizar por registro de forma idempotente.

34. Si existe conflicto, aplicar última edición al registro y guardar versión previa recuperable.

Excepciones: Vídeos online no disponibles en offline si el origen no permite almacenamiento; mostrar aviso y texto/ilustración.

## F09 · Objetivos personales

35. Entrar en «Mi espacio» sin depender de la actividad física.

36. Definir el yo ideal por áreas, objetivos, hitos y microacciones.

37. Registrar mini victorias, reflexiones y revisión semanal.

38. Comparar progresos y consultar versiones anteriores.

Excepciones: Integración en Inicio solo bajo configuración del usuario.

## F10 · Cambio de cuenta

39. Cerrar o cambiar de cuenta mediante acceso autenticado.

40. Limpiar de la vista y de la caché accesible todo dato privado del perfil anterior.

41. Abrir nueva cuenta con su navegación, material, objetivos y permisos.

Excepciones: Prohibir fugas por datos offline compartidos entre cuentas, copias y notificaciones.

# 4. Guía de diseño visual y de interacción

## 4.1 Norte creativo

Una herramienta deportiva cotidiana con un punto humano y cálido. Visualmente competente como una app de producto madura: sin sobrecarga de iconos, degradados arbitrarios, estética clínica ni “dashboard de IA”. El diseño debe facilitar entrenar con una mano y consultar información profunda sin saturar.

## 4.2 Referencias de experiencia, no de copia

| **REFERENCIA**  | **QUÉ TOMAR COMO INSPIRACIÓN**                                                     | **QUÉ NO REPRODUCIR**                                                |
|-----------------|------------------------------------------------------------------------------------|----------------------------------------------------------------------|
| **Harbiz**      | Jerarquía de rutina, ficha de ejercicio, vídeo y ejecución guiada.                 | Pantallas idénticas, elementos de marca, contenido protegido.        |
| **WeWard**      | Progreso tangible, retos comprensibles y celebración de pequeños hitos.            | Economía de recompensas ajena ni rankings competitivos obligatorios. |
| **How We Feel** | Registro emocional sencillo, categorización cálida y claridad al revisar patrones. | Lenguaje diagnóstico o clasificaciones reductoras de emociones.      |
| **Tribbu**      | Acciones principales visibles, interfaz cotidiana y flujos directos.               | Elementos específicos del carpooling que no aporten al fitness.      |

## 4.3 Sistema cromático sugerido (pendiente de validación visual)

| **TOKEN**         | **HEX**  | **USO PREVISTO**                                   |
|-------------------|----------|----------------------------------------------------|
| **Azul profundo** | \#3552B8 | Acción principal, cabeceras y elementos activos.   |
| **Azul claro**    | \#E8EFFF | Superficies deportivas y estados informativos.     |
| **Morado suave**  | \#8065BA | Mi espacio, reflexiones, descanso y gamificación.  |
| **Lavanda**       | \#F1EDFA | Tarjetas secundarias y contexto emocional.         |
| **Coral cálido**  | \#EA9C81 | Celebración moderada, logros y mensajes humanos.   |
| **Melocotón**     | \#FCE8DF | Acentos suaves y tarjetas de bienvenida.           |
| **Blanco cálido** | \#FAFAFC | Fondo principal (modo claro).                      |
| **Texto carbón**  | \#262B3B | Texto y contraste accesible.                       |
| **Verde azulado** | \#26867C | Confirmaciones, completado y estado satisfactorio. |

El color no debe ser la única señal de estado: acompañar con iconos y texto. Ajustar contraste WCAG AA en diseño final, incluidos badges, botones y gráficos.

## 4.4 Componentes, tipografía y medidas

- Tipografía recomendada: Inter o equivalente sans legible; escala móvil: título 22–28 pt, sección 16–20, cuerpo 14–16, auxiliar 12–13. Texto nunca diminuto en pantallas de ejercicio.

- Espaciado: sistema de 4/8 puntos. Tarjetas compactas con radios moderados (12–18 px), sombras discretas y divisores de baja intensidad.

- Botones táctiles de al menos 44×44 CSS px, con +/− grandes para pesos y repeticiones; confirmación visible al registrar serie.

- Navegación inferior persistente con icono + etiqueta; máximo 4–5 favoritos. Uso de «Más»/buscador para el resto.

- Avatar original propio, ilustraciones específicas para entrenamiento en casa y gimnasio, sin sustituir el vídeo real de cada ejercicio.

- Movilidad y músculos: mapa corporal de frente/espalda con selección por regiones; primero una versión anatómica 2D detallada, y estudiar 3D como mejora si añade utilidad.

- Movimiento: transiciones contenidas; no usar animación decorativa como condición para completar un flujo.

- Modo oscuro disponible, pero el principal se diseñará en claro. Los colores del perfil no deben romper semántica ni contraste.

## 4.5 Voz de la interfaz

| **SITUACIÓN**           | **MICROCOPY PROPUESTO**                                                     |
|-------------------------|-----------------------------------------------------------------------------|
| **Día normal**          | Hoy tienes fuerza de tren superior. Empieza cuando quieras.                 |
| **No puedes entrenar**  | ¿Lo movemos? Te propongo dos maneras de ajustar la semana.                  |
| **Día de descanso**     | Hoy toca recuperar. También forma parte de tu plan.                         |
| **Sin Internet**        | Puedes seguir entrenando. Guardaremos los cambios y los enviaremos después. |
| **Vídeo pendiente**     | Este ejercicio está pendiente de vídeo verificado. Revisa una alternativa.  |
| **Importación parcial** | Hemos recuperado 3 de 4 semanas; la restante sigue sin datos confirmados.   |

## 4.6 Wireframes funcionales para prototipar

### Móvil: pantalla Inicio (390×844 px de referencia)

| **POSICIÓN**          | **BLOQUE / INTERACCIÓN**                                                               |
|-----------------------|----------------------------------------------------------------------------------------|
| **Cabecera**          | Saludo contextual + avatar / cambio de perfil + sincronización discreta.               |
| **Hero**              | HOY: sesión, lugar, duración, ejercicios, botón «Empezar».                             |
| **Bajo hero**         | Mini calendario L–D + próximos días / descanso.                                        |
| **Acciones rápidas**  | «No puedo hoy» · «Tengo molestias» · «Situación especial».                             |
| **Zona configurable** | Progreso semanal, mapa muscular, objetivos, sueño u otros widgets que el perfil elija. |
| **Pie fijo**          | 4–5 destinos personalizables, icono más etiqueta.                                      |

### Escritorio: dashboard adaptable (1440×900 px de referencia)

| **ZONA**           | **BLOQUE / INTERACCIÓN**                                                             |
|--------------------|--------------------------------------------------------------------------------------|
| **Superior**       | Marca + búsqueda + cuenta + sincronización.                                          |
| **Izquierda**      | Navegación completa persistente y favoritos.                                         |
| **Centro ancho**   | Entrenamiento hoy, calendario semanal y editor de plan.                              |
| **Derecha**        | Progreso resumido, mapa muscular y accesos rápidos.                                  |
| **Zonas internas** | Estadísticas con filtros laterales; entrenamiento con vídeos y registro simultáneos. |

En móvil priorizar la acción con una mano; en escritorio aprovechar espacio para comparar datos y editar planes, sin simplemente estirar las tarjetas móviles.

# 5. Arquitectura funcional y modelo de información

## 5.1 Capas propuestas (sin decisión de stack definitivo)

| **CAPA**              | **RESPONSABILIDAD**                                         | **CONDICIÓN DE DISEÑO**                              |
|-----------------------|-------------------------------------------------------------|------------------------------------------------------|
| **Webapp/PWA**        | Experiencia responsive, agenda, registro y análisis.        | Abrir por enlace; instalable; útil incluso offline.  |
| **Android puente**    | Permisos Health Connect y sincronización local sanitaria.   | Solo cuando un componente nativo sea imprescindible. |
| **Motor local**       | Reglas básicas, planificación y validación de limitaciones. | Sin necesidad de Internet ni IA remota.              |
| **IA complementaria** | Generar alternativas e interpretar solicitudes complejas.   | Aprobación humana; servicio/coste pendientes.        |
| **Datos locales**     | Sesiones en curso, catálogos necesarios y cola de cambios.  | Protección por cuenta, recuperación y migración.     |
| **Servidor/cuentas**  | Autenticación, autorización, respaldo y sincronización.     | Preferencia por opciones gratuitas, vigilar cuotas.  |
| **Integraciones**     | Harbiz, Health Connect, metadatos de vídeo.                 | Adaptadores desacoplados y permisos explícitos.      |

## 5.2 Entidades mínimas del dominio

| **ENTIDAD**                         | **DATOS / RELACIONES PRINCIPALES**                                                   |
|-------------------------------------|--------------------------------------------------------------------------------------|
| **User / Account**                  | Identidad, método de acceso, políticas, sesión y permisos.                           |
| **UserSettings**                    | Tema, pestañas favoritas, widgets, material, duración, notificaciones, gamificación. |
| **Exercise**                        | ID canónico, nombre, patrón, músculos, material, dificultad, indicaciones.           |
| **ExerciseVariant**                 | Variante, progresión/regresión y relación con ejercicio canónico.                    |
| **ExerciseVideo**                   | URL/fuente, idioma, validación, fecha, licencia/estado, ejercicio asociado.          |
| **Plan / PlanWeek**                 | Bloques, semanas, disponibilidad, objetivos, estado de aprobación.                   |
| **WorkoutSession**                  | Fecha, lugar, estado, origen, rutina aplicada, notas, revisión.                      |
| **WorkoutSet**                      | Orden, peso/repeticiones planificadas y reales, descanso, marca temporal.            |
| **ImportBatch / SourceRecord**      | Origen, periodo, fuente inmutable, errores, huella para deduplicar.                  |
| **BodyIssue / Checkin**             | Zona, intensidad, síntoma, periodo, resultado comodín, alertas.                      |
| **SpecialMode / Wildcard**          | Tipo, condiciones, duración, propuesta, tareas completadas.                          |
| **SleepRecord / ActivityRecord**    | Hora, fases, pasos, distancia, FC, fuente, permisos y calidad de dato.               |
| **CycleRecord**                     | Datos del ciclo, consentimiento por categoría, almacenamiento elegido.               |
| **Goal / Milestone / Victory**      | Área personal, meta, prioridad, fecha, hitos y eventos.                              |
| **JournalEntry / IdealSelfVersion** | Texto, adjuntos, visibilidad, fecha y versión.                                       |
| **ChangeEvent / SyncQueue**         | Registro afectado, versión anterior, fecha, dispositivo, envío pendiente.            |

## 5.3 Reglas de integridad y sincronización

- ID estable por ejercicio y sesión; todo dato importado conserva origen, identificador y fecha de captura.

- No confundir prescrito con realizado en la base de datos, aunque no haya una comparación visual obligatoria. Mantener ambos campos si existen.

- Una serie registrada se guarda inmediatamente de forma local; la operación es repetible sin duplicar datos en servidor.

- Conflicto: última modificación prevalece por registro con reloj/versión coherente; historial anterior recuperable. No sobreescribir sesiones enteras por una sola serie.

- El almacenamiento offline se aísla por cuenta y se limpia/bloquea al cambiar de usuario, respetando sesiones pendientes.

- Cambios de plan sugeridos no entran en vigor hasta aprobación explícita; el plan anterior queda versionado.

- Excluir de recomendaciones ejercicios sin vídeo validado; almacenar URL/enlace en vez de descargar medios sin permiso.

- Todo gráfico debe distinguir «sin datos» de «valor cero».

## 5.4 Métricas y definiciones sugeridas

| **MÉTRICA**               | **DEFINICIÓN DE PRODUCTO / PRECAUCIÓN**                                                                 |
|---------------------------|---------------------------------------------------------------------------------------------------------|
| **Volumen registrado**    | Para una serie con carga: peso × repeticiones. Agregado por ejercicio; estimar por músculo con cautela. |
| **Frecuencia muscular**   | Número de sesiones o series asociadas a una zona por semana; mostrar supuestos.                         |
| **Constancia semanal**    | Sesiones realizadas respecto a plan previsto, sin penalizar descansos establecidos.                     |
| **Récord personal**       | Mejor marca de un ejercicio normalizado; distinguir variantes y rangos de repeticiones.                 |
| **Mapa muscular**         | Visualización de la carga registrada; no equivale a medir adaptación o recuperación fisiológica.        |
| **Molestias y actividad** | Patrones temporales; no interpretar correlación como diagnóstico o causalidad.                          |
| **Sueño**                 | Horas/fases desde fuente identificada; no modificar automáticamente el plan.                            |

# 6. Integraciones, riesgos y validación técnica

La siguiente tabla separa el objetivo deseado de una capacidad verificada. Ninguna función pendiente debe anunciarse como disponible hasta superar su prueba con datos y dispositivos reales.

| **ID / SEMÁFORO**   | **CAPACIDAD**                        | **PRUEBA Y CRITERIO DE APROBACIÓN**                                                                                                                  |
|---------------------|--------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------|
| **R01 · PENDIENTE** | Harbiz, historial 2025–2026          | Abrir un mes antiguo en móvil y navegador; comprobar alcance real, cargas, vídeos y permisos de acceso.                                              |
| **R02 · PENDIENTE** | Importación automatizada             | Piloto semana 1: ≥95% de campos visibles capturados, duplicados cero, reporte de ausentes; porcentaje orientativo a validar.                         |
| **R03 · PENDIENTE** | Sincronización periódica Harbiz      | Verificar autorización, estabilidad y límite de fuentes; no depender de ingeniería inversa frágil sin alternativa.                                   |
| **R04 · PARCIAL**   | Xiaomi → Mi Fitness → Health Connect | Probar noche y pasos reales, tipos compartidos y permisos. La posibilidad técnica general está documentada; disponibilidad concreta requiere prueba. |
| **R05 · PARCIAL**   | REM y sueño avanzado                 | Confirmar monitorización avanzada activada y etapas presentes; corregir manualmente ausencias.                                                       |
| **R06 · PENDIENTE** | FC y otros campos                    | Identificar registros existentes en Health Connect, sin prometer frecuencia cardíaca continua.                                                       |
| **R07 · PENDIENTE** | Google + email auth                  | Elegir proveedor, probar alta, recuperación, separación de datos y coste gratuito.                                                                   |
| **R08 · PENDIENTE** | Sincronización gratuita              | Prueba con dos dispositivos, reconexión, colas, restauración, conflicto y límites de proveedor.                                                      |
| **R09 · PARCIAL**   | PWA sin conexión                     | Pruebas offline con sesión iniciada, almacenamiento, reinicio y bloqueo de pantalla; procesos de fondo no garantizados.                              |
| **R10 · PENDIENTE** | Vídeo obligatorio                    | Prueba de permisos de fuente, enlaces rotos, embebido, candidatos de YouTube y revisión por usuario.                                                 |
| **R11 · PENDIENTE** | Mapa corporal 3D                     | Medir beneficio y rendimiento; mantener 2D anatómico interactivo como alternativa.                                                                   |
| **R12 · PENDIENTE** | IA avanzada sin pagos fijos          | Estudiar modo opcional/servicio compatible; motor de reglas sigue siendo funcional sin IA.                                                           |

## 6.1 Riesgos de privacidad y seguridad

- Datos de salud/ciclo: minimización, consentimiento granular, acceso por cuenta, cifrado en tránsito y reposo donde corresponda, borrado y exportación. Confirmar obligaciones legales aplicables antes de producción.

- Uso de cuenta Google no implica permiso para consultar correo ni archivos del usuario. Autenticación y autorización de datos de salud son flujos independientes.

- Cuentas compartidas no equivalen a perfiles locales sin protección: evitar que una persona vea datos de otra al cambiar de cuenta.

- Las notificaciones en pantalla bloqueada no mostrarán datos de ciclo, molestias ni contenido personal sin opt-in.

- Los algoritmos de molestias deben mostrar límites, evitar recomendaciones durante señales de alarma y no presentarse como consejo médico.

## 6.2 Notas de viabilidad y costes

- Preferencia expresada: evitar pagos recurrentes. Un nivel gratuito de backend puede bastar para un piloto privado, pero puede tener cuotas de uso, suspensión por inactividad y límites de almacenamiento.

- No comprometer una sincronización permanente «gratis e ilimitada» sin dimensionar usuarios, vídeos, adjuntos y copias de seguridad.

- Health Connect requiere integración Android para leer datos mediante su SDK y consentimiento del usuario; una web común no debe asumirse capaz de acceder directamente.

- No almacenar ni redistribuir vídeos Harbiz/YouTube sin permiso. Favoritos y enlaces validados son la vía por defecto; fuera de línea los vídeos pueden no funcionar.

# 7. Plan completo de prototipado móvil y escritorio

Se respetará el orden de trabajo elegido: primero diseño visual completo y validación de flujos; solo después se valorará desarrollar la aplicación. Este plan entrega especificaciones, wireframes, prototipos navegables y criterios de aceptación, no código.

| **FASE**                       | **CONTENIDO**                                                                        | **ENTREGABLE / VALIDACIÓN**                                     |
|--------------------------------|--------------------------------------------------------------------------------------|-----------------------------------------------------------------|
| **P0 · Inventario**            | Cerrar tokens visuales, estructuras, estados de datos y navegación.                  | Arquitectura de información + listado de pantallas y estados.   |
| **P1 · Baja fidelidad móvil**  | Wireframes de Inicio, Plan, Entrenar, Comodines, Progreso, Mi espacio.               | Flujos navegables en 390×844 y 360×800.                         |
| **P2 · Diseño móvil completo** | Componentes, avatar, biblioteca/vídeos, estados vacíos y error, sistema claro.       | Kit visual consistente + pantallas principales y excepcionales. |
| **P3 · Escritorio**            | Dashboard, calendario, biblioteca, estadísticas, edición de objetivos y datos.       | Diseños responsive en 1280×800 y 1440×900.                      |
| **P4 · Prototipo clicable**    | Diez recorridos F01–F10 y variaciones sin conexión, privacidad e importaciones.      | Prototipo con decisiones reales, no pantallas inconexas.        |
| **P5 · Pruebas y revisión**    | Usabilidad, accesibilidad, vídeo ausente, error de Harbiz, retorno offline, cuentas. | Registro de incidencias + versión final aprobada.               |
| **P6 · Entrega predesarrollo** | Especificación de estados, datos, validaciones y contratos de integración.           | Handoff listo para implementar, sujeto a viabilidad R01–R12.    |

## 7.1 Componentes que deben tener diseño propio

- Navegación de pestañas configurables; menú «Más»; buscador global; sistema de tarjetas editables.

- Botones +/- de peso y repeticiones; marcador de serie; estado completada; cronómetro; vídeo/alternativa.

- Calendario semanal, calendario mensual, modal de propuesta de recolocación y comparación antes/después.

- Mapa muscular por región, selector frontal/posterior, escalas de molestia y resultado de comodín.

- Gráficos accesibles de volumen, frecuencia, mapa calor, rachas, sueño y ciclo privado.

- Gestión de permisos por tipo de dato, estados offline/sincronización y recuperación de versiones.

- Yo ideal, ficha objetivo/hito, mini victoria, entrada de diario y revisión semanal.

- Modos vacíos: sin historial, ejercicio sin vídeo, semana parcialmente importada, sin permisos Health Connect, sin Internet.

## 7.2 Matriz mínima de pruebas de prototipo

| **CASO**                   | **EN MÓVIL**                                                   | **EN ESCRITORIO**                                     |
|----------------------------|----------------------------------------------------------------|-------------------------------------------------------|
| **Abrir y empezar sesión** | Inicio → vídeo → registrar 3 series → cerrar app → reanudar.   | Consultar histórico y continuar sesión persistida.    |
| **Mover entrenamiento**    | «No puedo hoy» → comparar propuestas → aprobar.                | Calendario de semana con impacto en zonas musculares. |
| **Consultar dolor**        | Mapa corporal → zona concreta → comodín → registrar resultado. | Ver evolución de molestias en gráfica.                |
| **Buscar ejercicio**       | Nombre/músculo → variantes → vídeo correcto.                   | Biblioteca con filtros y detalles al lado.            |
| **Sin conexión**           | Registrar serie y ver pendiente de sincronizar.                | Revisar estado al reconectar.                         |
| **Dos cuentas**            | Cambiar cuenta sin ver datos ajenos.                           | Abrir cuenta diferente y comprobar separación.        |
| **Mi espacio**             | Meta → hito → mini victoria → revisión semanal.                | Vista de objetivos, calendario y diario.              |
| **Harbiz incompleto**      | Semana sin datos y vídeo pendiente diferenciados.              | Panel de importación y revisión con trazabilidad.     |

## 7.3 Criterios de aceptación de la experiencia

- Desde Inicio se puede comenzar el entrenamiento del día en un máximo de dos acciones, salvo chequeo contextual relevante.

- Ninguna serie completada desaparece al cambiar de vista, cerrar la app o perder conexión en una prueba controlada.

- Un vídeo sin validar no se confunde con vídeo disponible ni se convierte en requisito invisible al usuario.

- La reorganización muestra explícitamente qué se mueve y exige aprobación.

- El panel de salud permite revocar un permiso sin romper el resto de la aplicación.

- Todas las pantallas principales tienen diseños móvil y escritorio, con estados vacío, carga, sin Internet, error y contenido real.

- Las estadísticas indican unidad, intervalo, origen y tratamiento de datos faltantes.

- La guía visual permite mantener la misma identidad en todos los apartados sin bloquear la personalización.

# 8. Registro de decisiones, exclusiones y pendientes

## 8.1 Consolidación de las seis rondas

| **RONDA**              | **CONTRIBUCIONES PRINCIPALES**                                                                                                                             |
|------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **1 · Propósito**      | Historial Harbiz, planes automáticos, registro, molestias, estadísticas, comodines, perfiles, offline, avatar, gamificación, yo ideal y hábitos futuros.   |
| **2 · Comportamiento** | Pantallas, importación etiquetada, recuperación, motor basado en historial, sesiones diarias, mapa corporal, sueño/ciclo, autoría de rutinas.              |
| **3 · Experiencia**    | Diseño claro deportivo, estadísticas personalizables, situaciones especiales, cuentas y privacidad, espacio personal independiente, vídeos obligatorios.   |
| **4 · Inteligencia**   | Motor híbrido, progresión sugerida, reglas offline, aprobación explícita, vídeos revisados, logros equilibrados, desarrollo personal profundo.             |
| **5 · Técnica**        | Navegación configurable, dos modos de entrenar, reanudación, importación mixta, puente Android, sincronización, prototipado visual primero.                |
| **6 · Cierre**         | Chequeo contextual; portada con orden/visibilidad/tamaño; móvil+web Harbiz; evitar recurrencias; privacidad elegible; Google + email; azul/morado/cálidos. |

## 8.2 Elementos explícitamente no seleccionados (no son eliminaciones retroactivas)

- No es prioritario un selector fijo de sesiones 5/10/15 minutos: se mantiene duración libre personalizada.

- No se confirma elegir ejercicios sueltos sin plan ni cambiar cualquier ejercicio durante la sesión (sí crear rutinas propias y aceptar alternativas).

- No se confirma una lista de restricciones estéticas («ejercicios que no me gustan»), distinta de las limitaciones físicas de seguridad confirmadas.

- No se activa una lógica de IA que cambie rutinas por valoraciones subjetivas: las sensaciones finales solo informan estadísticas.

- No se habilita por defecto que el sueño modifique el entrenamiento ni que el yo ideal se vincule automáticamente al deporte.

- No hay obligación de almacenar vídeos offline ni de subir vídeos propios.

- No se confirmaron redes sociales, ranking competitivo, control remoto de entrenos de otros usuarios ni diagnóstico de enfermedades.

## 8.3 Decisiones con tratamiento especial

| **ASUNTO**                 | **RESOLUCIÓN DE DISEÑO**                                                                                             |
|----------------------------|----------------------------------------------------------------------------------------------------------------------|
| **Chequeo**                | Contextual (ronda 6), sustituye cualquier propuesta anterior de encuesta diaria obligatoria.                         |
| **Tarjetas Inicio**        | Orden, visibilidad y tamaño personalizados (ronda 6), prevalece sobre falta de selección de ronda 5.                 |
| **Privacidad perfiles**    | Cuentas separadas prevalecen; biblioteca compartible y asignaciones requieren consentimiento y autorización.         |
| **Prescrito vs realizado** | Separar datos internamente si existen, pero no imponer comparación visual que no fue seleccionada.                   |
| **Planificación**          | Número de días por semana definido por usuario; distribución propuesta; aprobación; días preferentes opcionales.     |
| **3D corporal**            | Mapa muscular detallado obligatorio; tecnología 3D por validar, alternativa 2D cuidada.                              |
| **Plan + recuperación**    | No imponer fuerza, movilidad y descanso mezclados en cada plan: módulos separados, combinables cuando tenga sentido. |
| **Sincronización**         | Última modificación por registro + versión anterior; validar relojes, conflictos y consistencia.                     |

## 8.4 Funciones en horizonte futuro

- Módulo completo de hábitos de vida saludable (caminar, alimentación, otras prácticas).

- Mejora 3D completa del mapa corporal si un prototipo demuestra valor real.

- Más fuentes de importación/exportación fuera de Harbiz y sincronización automática cuando sea factible.

- IA conversacional conectada más avanzada, siempre opcional y sin bloquear experiencia offline.

# 9. Fuentes públicas de comprobación

Fuentes consultadas el 12 de noviembre de 2026; describen capacidades públicas, no acceso al historial privado del usuario.

**Harbiz, funciones para profesionales:** https://www.harbiz.io/funcionalidades

**Harbiz, clientes con acceso web:** https://www.harbiz.io/blog/gestionar-clientes-harbiz

**Xiaomi Smart Band 10, producto:** https://www.mi.com/es/product/xiaomi-smart-band-10/

**Xiaomi Smart Band 10, FAQ:** https://www.mi.com/ph/support/faq/details/KA-579104/

**Google: Mi Fitness y Google Health / Health Connect:** https://support.google.com/googlehealth/answer/14236613?hl=es

**Android: Health Connect y sueño:** https://developer.android.com/health-and-fitness/health-connect/experiences/sleep

**Android: inicio con Health Connect:** https://developer.android.com/health-and-fitness/health-connect/get-started

**MDN: PWA offline y operación en segundo plano:** https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation

**WeWard, producto:** https://www.wewardapp.com/

**How We Feel, producto:** https://howwefeel.org/

**TRIBBU, producto:** https://www.tribbuapp.com/

**Supabase, referencia de plan gratuito (no proveedor elegido):** https://supabase.com/docs/guides/platform/billing-on-supabase

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr class="header">
<th><strong>Siguiente paso recomendado<br />
</strong>Crear sistema visual y wireframes completos de móvil/escritorio basados en este documento, con todos los estados principales y críticos. Validar después las integraciones R01–R12 antes de comprometer automatismos o costes.</th>
</tr>
</thead>
<tbody>
</tbody>
</table>
