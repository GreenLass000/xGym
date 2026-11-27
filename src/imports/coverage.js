import {validateLocalDate} from '../domain/dates.js';
export function calculateCoverage(records,range){
 const start=validateLocalDate(range.start),end=validateLocalDate(range.end);if(start>end)throw new Error('Invalid range');
 const result=[];for(let ms=Date.parse(start+'T00:00:00Z');ms<=Date.parse(end+'T00:00:00Z');ms+=86400000){
  const date=new Date(ms).toISOString().slice(0,10),matching=records.filter(r=>r.sessionDate===date),states=[...new Set(matching.map(r=>r.coverage??'activity'))];
  result.push({date,status:states.length===0?'unknown':states.length===1?states[0]:'conflict',sourceCount:matching.length});
 }return result;
}
