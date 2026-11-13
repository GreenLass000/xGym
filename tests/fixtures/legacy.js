import {createWeek} from '../../src/engine.js';
export function legacyFixture() {
 const profile={name:'Synthetic',days:3,minutes:45,place:'gym',goal:'strength'};
 const week=createWeek(profile,'2026-10-26');
 week[0].status='completed';week[0].elapsed=67;
 week[0].exercises[0].sets[0]={reps:10,kg:40,done:true};
 week[2].exercises[0].sets[0]={reps:7,kg:22,done:false};week[2].elapsed=12;
 week[4].timerStarted=true;week[4].elapsed=17;
 return {profile,week,history:[structuredClone(week[0])],selectedDay:2};
}
