import {comparableReference} from './planning/progression.js';
import {addDays,emptyDay,validateProfile} from './planning/planner.js';
// Kept as a compatibility export; production never uses the legacy demo index.
export const catalogue=[];
export function createWeek(profile={days:3,minutes:45,place:'gym'},startDate){
 validateProfile(profile);return Array.from({length:7},(_,i)=>emptyDay(addDays(startDate,i)));
}
/** A compatibility call cannot approve a change. Use persistence.planning. */
export function adaptWeek(week){return structuredClone(week);}
export function recommend(exercise, context){
 if(context?.exposures){
  const {reference}=comparableReference(context.exposures,{exerciseId:Object.hasOwn(context,'exerciseId')?context.exerciseId:exercise.id,variant:exercise.variant??exercise.variantId,machine:exercise.machine,equipment:Array.isArray(exercise.statsEvidence?.equipment)?(exercise.statsEvidence.equipment.length?exercise.statsEvidence.equipment:null):Array.isArray(exercise.equipment)?exercise.equipment:typeof exercise.equipment==='string'&&exercise.equipment?[exercise.equipment]:null,unit:exercise.unit??exercise.loadUnit,loadMeaning:exercise.loadMeaning,asOfDate:context.asOfDate});
  return {kg:reference?.kg??null,message:reference ? `Última ejecución comparable: ${reference.date}${reference.kg===null ? "; carga sin referencia única" : ` · ${reference.kg} kg`}. Revisa la propuesta antes de aprobar cambios.` : "Sin ejecución comparable identificada; carga sin asignar."};
 }
 const last=(exercise.sets??[]).findLast(s=>s.done&&Number.isFinite(s.kg)&&s.kg>=0);
 return {kg:last?.kg??null,message:last?'Carga registrada como referencia. Revisa una propuesta de progresión y apruébala antes de cambiar tu plan.':'Registra carga y repeticiones para revisar una propuesta; sin carga inicial prescrita.'};
}
