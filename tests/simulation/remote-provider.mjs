// In-memory test fixture only. This is not an authentication or sync implementation.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {validateRecord} from '../../src/domain/model.js';

export async function startProvider(){
 let now=0, writeFailure=null;
 const states=new Map(), resets=new Map(), sessions=new Map();
 const accounts=new Map([['A',{password:null,consent:false,records:new Map(),receipts:new Map()}],['B',{password:'old',consent:false,records:new Map(),receipts:new Map()}]]);
 const issue=owner=>{const token=randomUUID();sessions.set(token,{owner,expires:now+3600});return token;};
 const respond=(res,status,data={})=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
 const server=createServer(async(req,res)=>{
  try {
   let data=''; for await(const chunk of req) data+=chunk;
   const body=JSON.parse(data||'{}'), path=req.url;
   if(path==='/google/start') {if(body.account!=='A')return respond(res,400);const state=randomUUID();states.set(state,true);return respond(res,200,{state});}
   if(path==='/google/callback') {if(!states.delete(body.state))return respond(res,400);return respond(res,200,{token:issue('A')});}
   if(path==='/email/login') {if(body.email!=='b@example.test'||body.password!==accounts.get('B').password)return respond(res,401);return respond(res,200,{token:issue('B')});}
   if(path==='/email/recover') {if(body.email!=='b@example.test')return respond(res,400);const token=randomUUID();resets.set(token,{expires:now+60});return respond(res,200,{token});}
   if(path==='/email/reset') {const reset=resets.get(body.token);resets.delete(body.token);if(!reset||reset.expires<=now||!body.password)return respond(res,400);accounts.get('B').password=body.password;for(const [key,session] of sessions)if(session.owner==='B')sessions.delete(key);return respond(res,200);}
   const token=req.headers.authorization?.replace(/^Bearer /,'');const session=sessions.get(token);
   if(!session||session.expires<=now)return respond(res,401);
   const owner=session.owner, account=accounts.get(owner);
   if(path==='/session/revoke'){sessions.delete(token);return respond(res,200);}
   if(path==='/consent'){account.consent=body.enabled===true;return respond(res,200);}
   if(Object.hasOwn(body,'ownerId'))return respond(res,400);
   if(!account.consent)return respond(res,403);
   const versions=account.records.get(body.id);
   if(path==='/records/list')return respond(res,200,{records:[...account.records.values()].map(v=>v.at(-1))});
   if(path==='/records/get'||path==='/records/history') {if(!versions)return respond(res,404);return respond(res,200,path.endsWith('get')?{record:versions.at(-1)}:{versions});}
   if(!['/records/write','/records/delete','/records/restore'].includes(path))return respond(res,404);
   if(writeFailure!==null)return respond(res,writeFailure);
   if(!body.id||!body.operationId||!Number.isInteger(body.expectedRevision))return respond(res,400);
   const signature=JSON.stringify({path,body});const receipt=account.receipts.get(body.operationId);
   if(receipt)return receipt.signature===signature?respond(res,200,{record:receipt.record}):respond(res,409);
   const current=versions?.at(-1);if((current?.revision??0)!==body.expectedRevision)return respond(res,409,{current:current??null});
   let payload=body.payload;
   if(path==='/records/delete'){if(!current)return respond(res,404);payload={...current,deletedAt:'2026-01-01T00:00:00Z'};delete payload.ownerId;}
   if(path==='/records/restore'){const prior=versions?.find(v=>v.revision===body.revision);if(!prior)return respond(res,404);payload={...prior};delete payload.deletedAt;delete payload.ownerId;}
   if(!payload||typeof payload!=='object'||Object.hasOwn(payload,'ownerId'))return respond(res,400);
   const record={...payload,schemaVersion:1,id:body.id,ownerId:owner,revision:(current?.revision??0)+1,origin:'local',updatedAt:'2026-01-01T00:00:00Z'};
   try{validateRecord('workoutSets',record);}catch{return respond(res,400);}
   account.records.set(body.id,[...(versions??[]),record]);account.receipts.set(body.operationId,{signature,record});return respond(res,200,{record});
  } catch {return respond(res,400);}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {url:`http://127.0.0.1:${server.address().port}`,failWrites:status=>{if(![null,503,507].includes(status))throw new TypeError('Invalid simulated failure');writeFailure=status;},advance:seconds=>{now+=seconds;},close:()=>new Promise(resolve=>server.close(resolve))};
}
