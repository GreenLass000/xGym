/** Optional, deterministic milestones; only the latest revision of each session counts. */
export function computeAchievements(sessions,settings={}){
 const byId=new Map();for(const s of sessions){const id=s.id??s.date,old=byId.get(id);if(!old||(s.revision??0)>(old.revision??0))byId.set(id,s);}
 const current=[...byId.values()].filter(s=>!s.deletedAt).sort((a,b)=>a.date.localeCompare(b.date)),completed=current.filter(s=>s.status==='completed');if(!completed.length)return [];
 const result=[];if(settings.points)result.push({kind:'points',value:completed.length,label:'Un punto por sesión completada'});
 if(settings.messages&&completed.some((s,i)=>i>0&&Date.parse(s.date)-Date.parse(completed[i-1].date)>7*86400000))result.push({kind:'messages',label:'Cada regreso cuenta. Descansar también forma parte del plan.'});
 if(settings.badges)result.push({kind:'badges',value:completed.length,achieved:true,label:'Primera sesión completada'});
 if(settings.rewards)result.push({kind:'rewards',value:completed.length,target:3,achieved:completed.length>=3,label:'Recompensa: celebra tres sesiones completadas'});
 if(settings.streaks){let run=0;for(const s of current){if(s.status==='completed')run++;else if(s.status==='skipped')run=0;}result.push({kind:'streaks',value:run,label:'Sesiones completadas consecutivas entre sesiones omitidas; descansos y pausas no interrumpen'});}
 if(settings.challenges)result.push({kind:'challenges',value:completed.length,target:3,achieved:completed.length>=3,label:'Reto opcional: completar tres sesiones, sin plazo'});
 return result;
}
