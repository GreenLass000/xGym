const flatten = value => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(flatten) : value && typeof value === 'object' ? Object.values(value).flatMap(flatten) : [];
const text = (...values) => values.find(v => typeof v === 'string' && v.trim()) || '';

export function libraryRecords(entries) {
  return entries.map(entry => {
    const m = entry.metadata || {};
    return {...entry, name:text(m.name,m.nombre,m.title,m.titulo,entry.filename), description:text(m.description,m.descripcion), tags:[...new Set([...flatten(m.tags),...flatten(m.etiquetas),...flatten(m.muscles),...flatten(m.musculos)])]};
  });
}

export {mountLibrary} from './views/library.js';
