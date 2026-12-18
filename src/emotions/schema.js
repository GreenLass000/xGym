import {families} from './wheel.js';

// Pure validation shared by the persistence boundary and the UI service.
export function validEmotion(value) {
  const family = families.find(item => item.id === value?.mood);
  if (!family || !Number.isInteger(value.branch) || !family.branches[value.branch] ||
      !Number.isInteger(value.nuance) || value.nuance < 0 || value.nuance > 2 ||
      !Number.isInteger(value.intensity) || value.intensity < 1 || value.intensity > 5 ||
      typeof value.note !== 'string' || value.note.length > 280) {
    throw new TypeError('Emoción no válida');
  }
  return value;
}
