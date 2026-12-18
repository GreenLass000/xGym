import {proposeBlock} from './planner.js';

// A fresh worker per calculation isolates failures and always releases resources.
export function calculateBlock(profile,exercises,history,startDate,weeks,evidence,{WorkerClass=globalThis.Worker}={}){
 const args=[profile,exercises,history,startDate,weeks,evidence];
 if(!WorkerClass){
  if(typeof window!=='undefined')return Promise.reject(new Error('Web Workers no disponibles'));
  return Promise.resolve().then(()=>proposeBlock(...args));
 }
 return new Promise((resolve,reject)=>{
  let worker;
  try{
   worker=WorkerClass===globalThis.Worker
    ? new Worker(new URL('./planner-worker.js',import.meta.url),{type:'module'})
    : new WorkerClass(new URL('./planner-worker.js',import.meta.url),{type:'module'});
   const timer=setTimeout(()=>finish(reject,new Error('El planificador tardó demasiado; vuelve a intentarlo')),120000);
   const finish=(fn,value)=>{clearTimeout(timer);worker.terminate();fn(value);};
   worker.onmessage=({data})=>data.error?finish(reject,new Error(data.error)):finish(resolve,data.result);
   worker.onerror=event=>{event.preventDefault?.();finish(reject,new Error(event.message||'Error del planificador'));};
   worker.onmessageerror=()=>finish(reject,new Error('Error al recibir el plan'));
   try{worker.postMessage(args);}catch(error){finish(reject,error);}
  }catch(error){worker?.terminate();reject(error);}
 });
}
