import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {toLocalDate} from '../src/domain/dates.js';

const digest=value=>createHash('sha256').update(value).digest('hex');
const text=value=>typeof value==='string'&&value.trim()?value.trim():null;
function numeric(value,integer=false){
 if(typeof value==='string'&&/^\d+(?:[.,]\d+)?$/.test(value.trim()))value=Number(value.replace(',','.'));
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&(!integer||Number.isInteger(value))?value:null;
}

/** Export the minimum public exercise history; never copy raw Harbiz records or identifiers. */
export function prepareHistory(archives,{timeZone='Europe/Madrid',weightsKg=false}={}){
 const sessions=new Map();
 for(const archive of archives){
  if(archive?.ok!==true||!Array.isArray(archive.result))throw new Error('Archivo Harbiz no válido');
  for(const row of archive.result){
   if(row?.completed!==true||!row.workout||!Array.isArray(row.workout.exercises))continue;
   if(!text(row._id)||!Number.isFinite(row.date?.$date))throw new Error('Sesión completada sin identidad o fecha');
   const id=digest(row._id),date=toLocalDate(new Date(row.date.$date).toISOString(),timeZone);
   const exercises=row.workout.exercises.map(exercise=>({
    id:text(exercise?.exerciseId)?digest(exercise.exerciseId):null,
    name:text(exercise?.name_provisional)??text(exercise?.name)??'Ejercicio sin nombre',
    sets:(Array.isArray(exercise?.result?.sets)?exercise.result.sets:[]).filter(set=>set&&typeof set==='object').map(set=>({reps:numeric(set.reps,true),kg:weightsKg?numeric(set.weight):null})).filter(set=>set.reps!==null||set.kg!==null),
   })).filter(exercise=>exercise.sets.length);
   const session={id,date,title:'Entrenamiento Harbiz',exercises};
   const previous=sessions.get(id);
   if(previous&&JSON.stringify(previous)!==JSON.stringify(session))throw new Error('Hay versiones diferentes de una sesión; revisa los archivos');
   sessions.set(id,session);
  }
 }
 return {schemaVersion:1,identityScheme:'sha256',sessions:[...sessions.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2),outAt=args.indexOf('--out'),out=args[outAt+1];
 const weightsKg=args.includes('--weights-kg');
 if(outAt<0||!out)throw new Error('Uso: node backend/prepare-history.mjs --out archivo.json [--weights-kg] archivos.json');
 args.splice(outAt,2);if(weightsKg)args.splice(args.indexOf('--weights-kg'),1);
 if(!args.length)throw new Error('Se requieren archivos Harbiz');
 const archives=await Promise.all(args.map(async file=>JSON.parse(await readFile(file,'utf8'))));
 const data=prepareHistory(archives,{weightsKg});
 await writeFile(out,JSON.stringify(data),{mode:0o600,flag:'wx'});
 console.log(`${data.sessions.length} sesiones, ${data.sessions.reduce((n,s)=>n+s.exercises.reduce((total,e)=>total+e.sets.length,0),0)} series`);
}
