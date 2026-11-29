import assert from 'node:assert/strict';
import test from 'node:test';

// Synthetic renderer for the locked-screen privacy criterion.
// It models the decision made before handing a payload to a platform.
const generic = {title:'xGym',body:'Tienes un recordatorio.'};
function notificationFor(event,preferences,{locked,hour}) {
  if (!preferences.categories.includes(event.category)) return null;
  const {from,to} = preferences.quietHours;
  const quiet = from<to ? hour>=from && hour<to : hour>=from || hour<to;
  if (from!==to && quiet) return null;
  if (locked && event.private && preferences.showPrivateWhenLocked!==true) return generic;
  return {title:'xGym',body:event.text};
}

const sleep = {category:'sleep',private:true,text:'Duración sintética de sueño'};
const training = {category:'training',private:false,text:'Recordatorio de entrenamiento'};
const preferences = {categories:['training','sleep'],quietHours:{from:22,to:7}};

test('synthetic lock screen hides health details by default and only includes them after explicit opt-in', () => {
  assert.deepEqual(notificationFor(sleep,preferences,{locked:true,hour:12}),generic);
  assert.equal(notificationFor(sleep,preferences,{locked:false,hour:12}).body,sleep.text);
  assert.equal(notificationFor(sleep,{...preferences,showPrivateWhenLocked:true},{locked:true,hour:12}).body,sleep.text);
  assert.equal(notificationFor(training,preferences,{locked:true,hour:12}).body,training.text);
});

test('synthetic category and quiet hours still suppress locked-screen notifications after opt-in', () => {
  const optedIn = {...preferences,showPrivateWhenLocked:true};
  assert.equal(notificationFor(sleep,optedIn,{locked:true,hour:22}),null);
  assert.equal(notificationFor(sleep,optedIn,{locked:true,hour:6}),null);
  assert.equal(notificationFor(sleep,{...optedIn,categories:['training']},{locked:true,hour:12}),null);
  assert.equal(notificationFor(sleep,optedIn,{locked:true,hour:7}).body,sleep.text);
});
