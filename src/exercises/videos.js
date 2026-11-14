import {validateInstant} from '../domain/dates.js';
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
const requireField=(ok,field)=>{if(!ok)throw new TypeError(`Invalid video review: ${field}`);};
export function authorizedMediaUrl(url) {
 if(typeof url!=='string'||/[\\\s]/.test(url))return false;
 if(url.startsWith('/exercises/')){
  try{return url.slice(11).split('/').every(part=>{const decoded=decodeURIComponent(part);return decoded!=='.'&&decoded!=='..'&&decoded.length>0&&!/[/%\\?#]/.test(decoded);});}catch{return false;}
 }
 try {const parsed=new URL(url);return parsed.protocol==='https:'&&!!parsed.hostname&&!parsed.username&&!parsed.password;}catch{return false;}
}
// Local content digest invalidates a review when bytes change at the same path.
// Remote links cannot be probed/downloaded automatically; their review is manual.
export const videoIdentity=video=>JSON.stringify([video.id,video.exerciseId,video.sourceKey,video.url,video.contentHash??null]);
export function validateReviewedVideo(video) {
 requireField(video&&nonempty(video.id)&&nonempty(video.exerciseId)&&nonempty(video.sourceKey),'identity');
 requireField(video.schemaVersion===1,'schemaVersion');
 requireField(nonempty(video.source),'source');
 requireField(video.url===null||nonempty(video.url),'url');
 requireField(video.language===null||nonempty(video.language),'language');
 requireField(['unknown','authorized'].includes(video.rightsStatus),'rightsStatus');
 requireField(['pending','validated','rejected','unavailable'].includes(video.reviewStatus),'decision');
 const evidence=video.evidence;
 requireField(evidence&&nonempty(evidence.reviewerId)&&nonempty(evidence.notes),'evidence');
 try {validateInstant(video.reviewedAt);requireField(video.reviewedAt.endsWith('Z'),'reviewedAt');}catch{throw new TypeError('Invalid video review: reviewedAt');}
 requireField(evidence.assetIdentity===videoIdentity(video),'asset identity');
 if(video.reviewStatus==='validated'){
  requireField(authorizedMediaUrl(video.url)&&evidence.authorizedUrl===video.url,'authorized URL');
  requireField(evidence.rightsConfirmed===true&&video.rightsStatus==='authorized','rights');
  requireField(evidence.playbackConfirmed===true,'playback');
 }
 return video;
}
/** Pure manual decision: the caller supplies the exact candidate and a UTC
 * review instant. Persist through createVideoService for owner/revision checks. */
export function reviewVideo(videoId,decision,evidence) {
 const video=evidence?.video;
 requireField(video?.id===videoId,'video identity');
 requireField(['validated','rejected','unavailable','pending'].includes(decision),'decision');
 const {video:ignored,...reviewEvidence}=evidence;
 const reviewed={...structuredClone(video),reviewStatus:decision,rightsStatus:decision==='validated'?'authorized':'unknown',reviewedAt:evidence.reviewedAt,evidence:{...structuredClone(reviewEvidence),assetIdentity:videoIdentity(video)}};
 validateReviewedVideo(reviewed);return reviewed;
}
export function canRecommend(exercise,videos) {
 return Boolean(exercise?.canonical&&videos.some(video=>{
  if(video.exerciseId!==exercise.id||video.reviewStatus!=='validated')return false;
  if(Array.isArray(exercise.videos)&&!exercise.videos.some(candidate=>videoIdentity(candidate)===videoIdentity(video)))return false;
  try{validateReviewedVideo(video);return true;}catch{return false;}
 }));
}
export function validatedAlternative(failedId,exerciseId,videos) {
 return videos.find(video=>video.id!==failedId&&canRecommend({id:exerciseId,canonical:true},[video]))??null;
}
