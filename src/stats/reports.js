import {groupActivity} from './metrics.js';
const safe=v=>{if(v===null||v===undefined)return '';let s=typeof v==='object'?JSON.stringify(v):String(v);if(/^[\s\u0000-\u001f]*[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
export function serializeReport(report,format){if(format==='json')return new Blob([JSON.stringify(report,null,2)],{type:'application/json'});if(format!=='csv')throw new Error('Formato no compatible');const rows=report.rows??[];const keys=report.columns??[...new Set(rows.flatMap(Object.keys))];return new Blob([keys.map(safe).join(',')+'\r\n'+rows.map(row=>keys.map(k=>safe(row[k])).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});}
function bucketBounds(interval,group,range){
 const start=group==='month'?interval+'-01':interval;const d=new Date(start+'T00:00:00Z');if(group==='week')d.setUTCDate(d.getUTCDate()+6);else if(group==='month'){d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);}const end=d.toISOString().slice(0,10);return {intervalStart:start<range.start?range.start:start,intervalEnd:end>range.end?range.end:end};
}
export function buildReport(ownerId,range,format,metrics,group='day'){
 if(!ownerId||!metrics)throw new Error('Informe sin datos');
 const publicMetrics={volumeKg:metrics.volumeKg??null,knownVolumeSets:metrics.knownVolumeSets??null,unknownLoadSets:metrics.unknownLoadSets??null,bodyweightSets:metrics.bodyweightSets??null,unknownEquipmentSets:metrics.unknownEquipmentSets??null,attributionUnknownSets:metrics.attributionUnknownSets??null,performedSets:metrics.performedSets??null,completedSessions:metrics.completedSessions??null};
 const metadata={selectionStart:range.start,selectionEnd:range.end,originFilter:range.origin??'all',group,unit:'kg',assumption:metrics.assumption,selectionBodyweightSets:publicMetrics.bodyweightSets,selectionUnknownEquipmentSets:publicMetrics.unknownEquipmentSets,selectionAttributionUnknownSets:publicMetrics.attributionUnknownSets,dataStatus:'observado'};
 let rows=groupActivity(metrics.daily??[],group).map(d=>({bodyweightSets:null,unknownEquipmentSets:null,attributionUnknownSets:null,...d,...bucketBounds(d.interval,group,range),...metadata}));
 if(!rows.length)rows=[{...metadata,dataStatus:'sin registros',intervalStart:null,intervalEnd:null,interval:null,origin:null,sets:null,volumeKg:null,statuses:null}];
 return serializeReport({range,unit:'kg',assumption:metrics.assumption,rows,metrics:publicMetrics,columns:['interval','intervalStart','intervalEnd','origin','sets','volumeKg','statuses','group','unit','selectionStart','selectionEnd','originFilter','bodyweightSets','unknownEquipmentSets','attributionUnknownSets','selectionBodyweightSets','selectionUnknownEquipmentSets','selectionAttributionUnknownSets','dataStatus','assumption']},format);
}
