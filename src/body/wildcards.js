import {canRecommend} from '../exercises/videos.js';
import {compatible} from '../planning/planner.js';

/** The user marks alarms; no diagnosis is inferred from symptoms. */
export function suggestWildcards(issue,constraints,exercises){
 if(issue?.alarm||!constraints||!Array.isArray(exercises)||!(constraints.minutes>=10)||(typeof constraints.place!=='string'||!constraints.place.trim()))return [];
 return exercises.filter(ex=>Array.isArray(ex.wildcardZones)&&ex.wildcardZones.includes(issue.zone)&&canRecommend(ex,ex.videos??[])&&compatible(ex,constraints)&&(Array.isArray(ex.places)&&ex.places.includes(constraints.place))).slice(0,3).map(exercise=>({exercise:structuredClone(exercise),video:structuredClone(exercise.videos.find(video=>canRecommend(exercise,[video])))}));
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
