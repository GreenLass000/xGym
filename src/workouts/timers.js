// Epoch milliseconds are injected. Intervals only repaint; deadlines survive
// suspension/reload. Wall-clock discontinuities cannot promise elapsed accuracy.
const MAX_GAP=6*60*60*1000;
const instant=n=>{if(!Number.isFinite(n)||n<0)throw new TypeError('Invalid timer clock');return n;};
const seconds=n=>{if(!Number.isFinite(n)||n<0)throw new TypeError('Invalid rest duration');return n;};
export function startRest(sessionId,setId,durationSeconds,now){
 instant(now);seconds(durationSeconds);
 return {version:1,sessionId,setId,durationSeconds,startedAt:now,deadline:now+durationSeconds*1000,paused:false,remainingSeconds:durationSeconds,observedAt:now,needsReview:false};
}
export function remainingRest(timer,now){
 instant(now);if(!timer)return 0;
 return Math.max(0,timer.paused?timer.remainingSeconds:Math.ceil((timer.deadline-Math.max(now,timer.observedAt))/1000));
}
export function reviewRest(timer,now){
 instant(now);if(!timer)return null;
 if(timer.paused)return {...timer};
 if(now<timer.observedAt||now-timer.observedAt>MAX_GAP)return {...timer,paused:true,remainingSeconds:remainingRest(timer,now<timer.observedAt?timer.observedAt:now),needsReview:true};
 return {...timer,observedAt:now};
}
export function pauseRest(timer,now){const checked=reviewRest(timer,now);return {...checked,paused:true,remainingSeconds:remainingRest(checked,now),observedAt:now};}
export function resumeRest(timer,now){instant(now);return {...timer,paused:false,needsReview:false,observedAt:now,deadline:now+timer.remainingSeconds*1000};}
export function adjustRest(timer,delta,now){
 if(!Number.isFinite(delta))throw new TypeError('Invalid rest adjustment');
 const checked=reviewRest(timer,now),remainingSeconds=Math.max(0,remainingRest(checked,now)+delta);
 return {...checked,durationSeconds:Math.max(0,checked.durationSeconds+delta),remainingSeconds,deadline:now+remainingSeconds*1000,observedAt:now};
}
