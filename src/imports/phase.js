export const MASTER_START='2025-10-01';
export const MASTER_END='2026-10-31';
export function validEvidence(evidence){
 return Boolean(evidence&&evidence.ownerConfirmed===true&&evidence.sourceConfirmed===true&&evidence.zoneConfirmed===true&&Number.isSafeInteger(evidence.visibleCount)&&evidence.visibleCount>0&&Number.isSafeInteger(evidence.capturedCount)&&evidence.capturedCount>=0&&evidence.capturedCount<=evidence.visibleCount&&evidence.capturedCount/evidence.visibleCount>=0.95&&typeof evidence.notes==='string'&&evidence.notes.trim());
}
export function eligiblePilot(batch,owner){
 if(!(batch&&batch.ownerId===owner&&batch.metadata?.captureKind==='owner-attested-real'&&batch.sourceRefs?.length>0&&batch.coverage?.length===7&&batch.range?.start>=MASTER_START&&batch.range?.end<=MASTER_END))return false;
 const start=Date.parse(batch.range.start+'T00:00:00Z'),end=Date.parse(batch.range.end+'T00:00:00Z');
 return Number.isFinite(start)&&end-start===6*86400000&&batch.coverage.every((day,i)=>day.date===new Date(start+i*86400000).toISOString().slice(0,10));
}
export function validApproval(approval,batch,owner){
 return Boolean(approval&&approval.ownerId===owner&&approval.status==='accepted'&&approval.batchId===batch?.id&&approval.rangeStart===MASTER_START&&approval.rangeEnd===MASTER_END&&validEvidence(approval.evidence)&&eligiblePilot(batch,owner));
}
/** Source claims are attested, not independently verified. A previously marked
 * synthetic identity cannot be reclassified by importing the same row again. */
export function nonSyntheticPilotSources(batch,entities){
 const sources=entities.filter(r=>r.collection==='sourceRecords').map(r=>r.value);
 const batches=new Map(entities.filter(r=>r.collection==='importBatches').map(r=>[r.id,r.value]));
 return batch.sourceRefs.every(ref=>{
  const source=sources.find(s=>s.id===ref.sourceId);if(!source)return false;
  return !sources.some(s=>s.sourceSystem===source.sourceSystem&&s.identity===source.identity&&batches.get(s.batchId)?.metadata?.captureKind==='synthetic');
 });
}
