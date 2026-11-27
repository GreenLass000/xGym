import {validateLocalDate} from '../domain/dates.js';

/** Preserve all evidence: observations and inaccessible portions do not negate
 * an independently confirmed completed session or confirmed rest. */
export function calculateCoverage(records,range){
 const start=validateLocalDate(range.start),end=validateLocalDate(range.end);
 if(start>end)throw new Error('Invalid range');
 const byDate=new Map();
 for(const record of records){
  if(!record.sessionDate)continue;
  const rows=byDate.get(record.sessionDate)??[];rows.push(record);byDate.set(record.sessionDate,rows);
 }
 const result=[];
 for(let ms=Date.parse(start+'T00:00:00Z');ms<=Date.parse(end+'T00:00:00Z');ms+=86400000){
  const date=new Date(ms).toISOString().slice(0,10),matching=byDate.get(date)??[];
  const counts={activity:0,observed:0,rest:0,'no-activity':0,inaccessible:0};
  for(const record of matching){const status=record.coverage??'activity';counts[status]=(counts[status]??0)+1;}
  const contradiction=counts.activity>0&&(counts.rest>0||counts['no-activity']>0);
  const status=contradiction?'conflict':counts.activity?'activity':counts.rest?'rest':counts['no-activity']?'no-activity':counts.observed?'observed':counts.inaccessible?'inaccessible':'unknown';
  result.push({date,status,sourceCount:matching.length,counts});
 }
 return result;
}
