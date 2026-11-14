import {addDays,emptyDay,validateProfile} from './planning/planner.js';
// Kept as a compatibility export; production never uses the legacy demo index.
export const catalogue=[];
export function createWeek(profile={days:3,minutes:45,place:'gym'},startDate){
 validateProfile(profile);return Array.from({length:7},(_,i)=>emptyDay(addDays(startDate,i)));
}
/** A compatibility call cannot approve a change. Use persistence.planning. */
export function adaptWeek(week){return structuredClone(week);}
export function recommend(exercise){
 const last=(exercise.sets??[]).findLast(s=>s.done&&Number.isFinite(s.kg)&&s.kg>=0);
 return {kg:last?.kg??null,message:last?'Carga registrada como referencia. Revisa una propuesta de progresión y apruébala antes de cambiar tu plan.':'Registra carga y repeticiones para revisar una propuesta; sin carga inicial prescrita.'};
}
