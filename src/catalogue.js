/** Replace these illustrative records with the owner's exercises and video URLs.
 * IDs are stable content references, including when a video has not been supplied.
 * These examples are not a personalised programme or medical alternatives.
 */
export const catalogue = [
  {
    id: 'sample-goblet-squat', name: 'Sentadilla con mancuerna', group: 'Piernas',
    equipment: 'gym', zones: ['rodilla', 'cadera', 'espalda'],
    muscles: ['cuádriceps', 'glúteos'], tags: ['fuerza', 'sentadilla', 'tren inferior'],
    description: 'Ejemplo de patrón de sentadilla con carga elegida por la persona.',
    alternativeId: 'sample-bodyweight-squat',
  },
  {
    id: 'sample-dumbbell-press', name: 'Press con mancuernas', group: 'Empuje',
    equipment: 'gym', zones: ['hombro', 'codo'],
    muscles: ['pectoral', 'tríceps', 'deltoides'], tags: ['fuerza', 'empuje', 'tren superior'],
    description: 'Ejemplo de empuje horizontal con mancuernas.',
    alternativeId: 'sample-wall-pushup',
  },
  {
    id: 'sample-cable-row', name: 'Remo en polea', group: 'Espalda',
    equipment: 'gym', zones: ['espalda', 'hombro', 'codo'],
    muscles: ['dorsal ancho', 'romboides', 'bíceps'], tags: ['fuerza', 'tracción', 'tren superior'],
    description: 'Ejemplo de tracción horizontal en polea.',
    alternativeId: 'sample-prone-arm-raise',
  },
  {
    id: 'sample-dumbbell-hinge', name: 'Peso muerto con mancuernas', group: 'Cadena posterior',
    equipment: 'gym', zones: ['espalda', 'cadera', 'rodilla'],
    muscles: ['isquiotibiales', 'glúteos', 'erectores espinales'], tags: ['fuerza', 'bisagra', 'tren inferior'],
    description: 'Ejemplo de bisagra de cadera con mancuernas.',
    alternativeId: 'sample-glute-bridge',
  },
  {
    id: 'sample-cable-pallof', name: 'Press Pallof en polea', group: 'Core',
    equipment: 'gym', zones: ['espalda', 'hombro'],
    muscles: ['abdominales', 'oblicuos'], tags: ['estabilidad', 'core', 'antirrotación'],
    description: 'Ejemplo de trabajo del tronco frente a una resistencia lateral.',
    alternativeId: 'sample-dead-bug',
  },
  {
    id: 'sample-bodyweight-squat', name: 'Sentadilla sin carga', group: 'Piernas',
    equipment: 'bodyweight', zones: ['rodilla', 'cadera', 'espalda'],
    muscles: ['cuádriceps', 'glúteos'], tags: ['movimiento', 'sentadilla', 'sin material'],
    description: 'Ejemplo de sentadilla usando el peso corporal; adapta el recorrido a tus posibilidades.',
  },
  {
    id: 'sample-wall-pushup', name: 'Flexiones en pared', group: 'Empuje',
    equipment: 'bodyweight', zones: ['hombro', 'codo'],
    muscles: ['pectoral', 'tríceps', 'deltoides'], tags: ['fuerza', 'empuje', 'sin material'],
    description: 'Ejemplo de empuje con las manos apoyadas en una pared estable.',
  },
  {
    id: 'sample-prone-arm-raise', name: 'Elevación de brazos en prono', group: 'Espalda',
    equipment: 'bodyweight', zones: ['espalda', 'hombro'],
    muscles: ['trapecio', 'deltoides posterior'], tags: ['control', 'tren superior', 'sin material'],
    description: 'Ejemplo de movimiento de brazos tumbado boca abajo. No equivale a un remo con carga.',
  },
  {
    id: 'sample-glute-bridge', name: 'Puente de glúteos', group: 'Cadena posterior',
    equipment: 'bodyweight', zones: ['espalda', 'cadera', 'rodilla'],
    muscles: ['glúteos', 'isquiotibiales'], tags: ['fuerza', 'extensión de cadera', 'sin material'],
    description: 'Ejemplo de elevación de cadera desde el suelo con peso corporal.',
  },
  {
    id: 'sample-dead-bug', name: 'Dead bug', group: 'Core',
    equipment: 'bodyweight', zones: ['espalda', 'cadera', 'hombro'],
    muscles: ['abdominales', 'flexores de cadera'], tags: ['control', 'core', 'sin material'],
    description: 'Ejemplo de coordinación de brazos y piernas tumbado boca arriba.',
  },
].map(exercise => ({
  ...exercise, sample: true,
  video: {id: `video-${exercise.id}`, url: null},
}));
