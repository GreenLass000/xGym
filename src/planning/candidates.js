import {compatible, RULE_LIMITS} from './planner.js';
import {canRecommend} from '../exercises/videos.js';
import {contextualVideo} from '../body/wildcards.js';
import {normalizeLibrary} from '../exercises/catalogue.js';

/**
 * Pure eligibility for one date. `day` may contain date, place, equipment,
 * minutes and additional restrictions; missing values use the profile. Explicit
 * profile.excludedExerciseIds are hard exclusions; preferredExerciseIds do not
 * change eligibility or order. profile and day (or their availability objects) may contain
 * availableDates/blockedDates. A missing list imposes no date rule.
 * For an offline decision, pass offline:true and offlineVideoIds: an array of
 * video IDs known to be cached; unknown availability is not assumed cached.
 * Eligible exercises contain only the selected, validated contextual video.
 */
export function eligibleExercises(catalogue, profile, day = {}, {deferDuration=false} = {}) {
 const context = {...profile, ...day,
  restrictions:[...new Set([...(profile.restrictions??[]), ...(day.restrictions??[])])],
  equipment:day.equipment??profile.equipment??[],
 };
 const availability=[profile,day,profile.availability,day.availability].filter(Boolean);
 const dateUnavailable=day.date && availability.some(a=>
  (Array.isArray(a.blockedDates)&&a.blockedDates.includes(day.date))||
  (Array.isArray(a.availableDates)&&!a.availableDates.includes(day.date)));
 const eligible=[],excluded=[];
 for(const exercise of catalogue){
  const reasons=[];
  const videos=exercise.videos??[];
  const valid=canRecommend(exercise,videos);
  if(!valid)reasons.push('VIDEO_UNAVAILABLE');
  // Reconstruct metadata from each source: catalogue-level fields may come
  // from a different source of the same canonical exercise.
  const sources=(exercise.sources??[]).map(source=>{
   const [candidate]=normalizeLibrary([source],[{sourceKey:source.sourceKey,exerciseId:exercise.id}]);
   candidate.canonical=exercise.canonical;
   candidate.videos=videos.filter(v=>v.sourceKey===source.sourceKey&&v.url===source.url&&(v.contentHash??null)===(source.contentHash??null));
   return candidate;
  });
  const atPlace=sources.filter(candidate=>candidate.places?.includes(context.place));
  const relevant=atPlace.length?atPlace:sources;
  const equipmentCompatible=candidate=>compatible(candidate,{equipment:context.equipment,restrictions:[]});
  const restrictionCompatible=candidate=>compatible(candidate,{equipment:candidate.equipment,restrictions:context.restrictions});
  if(relevant.length&&!relevant.some(equipmentCompatible))reasons.push('EQUIPMENT');
  if(relevant.length&&!relevant.some(restrictionCompatible))reasons.push('RESTRICTION');
  if((profile.excludedExerciseIds??[]).includes(exercise.id))reasons.push('EXCLUDED');
  if(!deferDuration&&context.minutes<RULE_LIMITS.minutesPerMovement)reasons.push('TIME');
  if(dateUnavailable)reasons.push('DATE_UNAVAILABLE');
  const online=atPlace.flatMap(candidate=>{
   if(!compatible(candidate,context))return [];
   const video=contextualVideo(candidate,context.place,null,null,context);
   return video?[{candidate,video}]:[];
  });
  if(valid&&!online.length){
   if(!atPlace.length)reasons.push('PLACE');
   else if(!reasons.includes('EQUIPMENT')&&!reasons.includes('RESTRICTION')){
    // No single source satisfies both constraints, or no reviewed video is
    // associated with a source that does.
    if(atPlace.some(candidate=>!equipmentCompatible(candidate)))reasons.push('EQUIPMENT');
    if(atPlace.some(candidate=>!restrictionCompatible(candidate)))reasons.push('RESTRICTION');
    if(!reasons.includes('EQUIPMENT')&&!reasons.includes('RESTRICTION'))reasons.push('VIDEO_UNAVAILABLE');
   }
  }
  const selected=day.offline===true?online.find(({video})=>(day.offlineVideoIds??[]).includes(video.id)):online[0];
  if(online.length&&!selected)reasons.push('VIDEO_UNAVAILABLE');
  if(reasons.length)excluded.push({id:exercise.id,reasons:[...new Set(reasons)]});
  else if(selected)eligible.push({...selected.candidate,videos:[selected.video]});
  else excluded.push({id:exercise.id,reasons:['VIDEO_UNAVAILABLE']});
 }
 return {eligible,excluded};
}
