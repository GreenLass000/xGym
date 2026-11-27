import {envelope} from '../data/migration.js';

const text=v=>typeof v==='string'&&v.trim().length>0;
export function recordIssue(ownerId,issue){
 if(!text(ownerId)||!text(issue?.id)||!['front','back'].includes(issue.side)||!text(issue.zone)||!text(issue.subzone)||!text(issue.type)||!Number.isInteger(issue.intensity)||issue.intensity<1||issue.intensity>10||typeof issue.alarm!=='boolean')throw new TypeError('Molestia incompleta');
 return {...envelope(ownerId,issue.id),side:issue.side,zone:issue.zone,subzone:issue.subzone,type:issue.type,intensity:issue.intensity,alarm:issue.alarm,context:String(issue.context??'')};
}
export function recordWildcardOutcome(ownerId,executionId,outcome){
 if(!text(ownerId)||!text(executionId)||!['helped','unchanged','worse'].includes(outcome))throw new TypeError('Resultado no válido');
 return {...envelope(ownerId,executionId),executionId,outcome};
}

export function createBodyService({ownerId,transact,newId=()=>crypto.randomUUID()}){
 const check=owner=>{if(owner!==ownerId)throw new Error('Owner mismatch');};
 const write=(collection,record)=>transact(()=>({changes:[{collection,record,expectedRevision:record.revision}],result:r=>r[0]}));
 return {
  recordIssue(owner,issue){check(owner);return write('bodyIssues',recordIssue(owner,{...issue,id:newId()}));},
  recordWildcardOutcome(owner,executionId,outcome,details={}){check(owner);return write('wildcardOutcomes',{...recordWildcardOutcome(owner,executionId,outcome),id:newId(),...(details.issueId?{issueId:details.issueId}:{}),...(details.choice?{choice:details.choice}:{})});},
  list(owner){check(owner);return transact(snapshot=>({changes:[],result:()=>snapshot.entities.filter(r=>['bodyIssues','wildcardOutcomes'].includes(r.collection)&&!r.value.deletedAt).map(r=>r.value)}));},
 };
}
