import {canRecommend} from '../exercises/videos.js';
import {compatible} from '../planning/planner.js';
import {flatten} from '../exercises/catalogue.js';

/** Context belongs to the exact source and reviewed media asset, not to a merged exercise. */
export function contextualVideo(ex,place,zone=null,videoId=null,constraints={}){
 return (ex.videos??[]).find(video=>{
  if(videoId&&video.id!==videoId)return false;
  if(!canRecommend(ex,[video]))return false;
  return (ex.sources??[]).some(source=>{const metadata=source.metadata??{};const equipment=metadata.equipment??metadata.material;if(!Array.isArray(equipment))return false;const markers=[ex.id,...flatten([metadata.pattern,metadata.patron,metadata.primaryMuscles,metadata.secondaryMuscles,metadata.muscles,metadata.musculos])];return source.sourceKey===video.sourceKey&&source.url===video.url&&(source.contentHash??null)===(video.contentHash??null)&&Array.isArray(metadata.places)&&metadata.places.includes(place)&&(!zone||(Array.isArray(metadata.wildcardZones)&&metadata.wildcardZones.includes(zone)))&&equipment.every(item=>item==='bodyweight'||(constraints.equipment??[]).includes(item))&&!(constraints.restrictions??[]).some(item=>markers.includes(item));});
 })??null;
}
/** The user marks alarms; no diagnosis is inferred from symptoms. */
export function suggestWildcards(issue,constraints,exercises){
 if(issue?.alarm||!constraints||!Array.isArray(exercises)||!(constraints.minutes>=10)||(typeof constraints.place!=='string'||!constraints.place.trim()))return [];
 return exercises.filter(ex=>compatible(ex,constraints)&&contextualVideo(ex,constraints.place,issue.zone,null,constraints)).slice(0,3).map(exercise=>({exercise:structuredClone(exercise),video:structuredClone(contextualVideo(exercise,constraints.place,issue.zone,null,constraints))}));
}

import {proposal} from '../planning/planner.js';
import {validateLocalDate} from '../domain/dates.js';
export const specialModes=['viaje','vacaciones','estrés','sedentarismo','semana complicada','cansancio','poco descanso','vuelta a la rutina'];
export function proposeSpecialMode(plan,mode){
 if(!specialModes.includes(mode?.name))throw new TypeError('Modo desconocido');
 validateLocalDate(mode.start);validateLocalDate(mode.end);
 if(mode.end<mode.start||(typeof mode.place!=='string'||!mode.place.trim())||!Array.isArray(mode.equipment)||!Number.isFinite(mode.minutes)||mode.minutes<=0)throw new TypeError('Contexto no válido');
 const changes=plan.sessions.filter(s=>s.status==='scheduled'&&s.date>=mode.start&&s.date<=mode.end).map(s=>({type:'status',sessionId:s.id,status:'rest'}));
 return proposal(changes,['Descanso propuesto para el periodo elegido; no se acumulan sesiones. El plan original se conserva hasta aprobación.'],{ownerId:plan.ownerId,baseRevision:plan.revision,mode:structuredClone(mode)});
}
