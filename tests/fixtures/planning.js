import {normalizeLibrary} from '../../src/exercises/catalogue.js';
import {reviewVideo} from '../../src/exercises/videos.js';
export const profile={ownerId:'local:test',days:3,minutes:45,place:'gym',goal:'strength',equipment:['rack'],restrictions:[]};
export const entries=['squat','press','row'].map(id=>({id,sourceKey:`local:/exercises/${id}.mp4`,url:`/exercises/${id}.mp4`,contentHash:'test-only',metadata:{exerciseId:id,name:id,pattern:id,primaryMuscles:[id],equipment:['rack'],places:['home','gym','outdoor'],wildcardZones:['espalda','cuello']}}));
export const evidence=(video,ownerId='local:test')=>({video,reviewerId:ownerId,reviewedAt:'2026-11-14T00:00:00.000Z',notes:'Synthetic fixture only',authorizedUrl:video.url,rightsConfirmed:true,playbackConfirmed:true,expectedRevision:0});
export function exercises(){return normalizeLibrary(entries).map(ex=>({...ex,videos:ex.videos.map(v=>reviewVideo(v.id,'validated',evidence(v)))}));}
