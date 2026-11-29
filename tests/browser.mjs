import {legacyFixture} from './fixtures/legacy.js';
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

// Run against a production build to exercise the manifest/service worker too.
const port = 4179;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {stdio:['ignore','pipe','pipe']});
let browser;
try {
 await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(new Error('Preview server did not start')),15000);
  const done=fn=>value=>{clearTimeout(timeout);fn(value);};
  server.once('error',done(reject));server.once('exit',done(code=>reject(new Error(`Preview server exited: ${code}`))));
  server.stderr.on('data',d=>process.stderr.write(d));
  server.stdout.on('data',d=>{if(String(d).includes('http://'))done(resolve)();});
 });
 const systemChrome=process.env.CHROME_PATH || ['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,...(systemChrome?{executablePath:systemChrome}:{}),args:['--no-sandbox']});
 mkdirSync('test-results',{recursive:true});
 const emptyContext=await browser.newContext();const emptyPage=await emptyContext.newPage();
 await emptyPage.goto(`http://127.0.0.1:${port}`,{waitUntil:'domcontentloaded'});
 await emptyPage.locator('[data-save-status="confirmed"]').first().waitFor();
 await emptyPage.locator('.sidebar [data-view="session"]').click();
 assert.equal(await emptyPage.locator('[data-action="set-done"]').count(),0,'fresh installation has no active demo workout');
 await emptyPage.locator('.sidebar [data-view="week"]').click();await emptyPage.locator('[data-action="plan-open"]').click();
 await emptyPage.waitForFunction(()=>{const b=document.querySelector('[data-plan-form] button');return b&&!b.disabled;});
 await emptyPage.locator('[data-plan-form] button').click();
 await emptyPage.locator('.planning-preview').waitFor();
 assert.match(await emptyPage.locator('.planning-preview').textContent(),/No hay ejercicios compatibles con vídeo validado/);
 assert.equal(await emptyPage.locator('[data-plan-action="approve"]').isDisabled(),true);
 await emptyContext.close();
 for(const width of [390,1440]) {
  const context=await browser.newContext({viewport:{width,height:900},timezoneId:'Europe/Madrid'});
  // Explicit v1 migration fixture for the existing durable training flow.
  await context.addInitScript(raw=>{if(!localStorage.getItem('xgym-prototype-v1'))localStorage.setItem('xgym-prototype-v1',raw);},JSON.stringify({...legacyFixture(),selectedDay:2}));
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-10-28T12:00:00Z'));
  await page.goto(`http://127.0.0.1:${port}`,{waitUntil:'domcontentloaded'});
  const initialNav=width<800?'.bottom-nav':'.sidebar';
  await page.locator(`${initialNav} [data-view="week"]`).click();
  await page.locator('.featured-session').waitFor();
  assert.equal(await page.locator('.day-tile').count(),7);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page overflows horizontally');
  await page.screenshot({path:`test-results/week-${width}.png`,fullPage:true});
  const nav=width<800?'.bottom-nav':'.sidebar';
  await page.locator(`${nav} [data-view="home"]`).click();
  await page.locator('[data-widget="today"]').getByRole('button',{name:'Abrir 2026-10-28'}).click();
  await page.locator('[data-field="kg"]').first().fill('40');
  await page.locator('[data-field="reps"]').first().fill('10');
  await page.locator('[data-action="set-done"]').first().click();
  await page.locator('dialog[aria-label="Descanso"]').waitFor();
  await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  assert.ok(await page.locator('dialog').evaluate(dialog=>dialog.contains(document.activeElement)),'rest receives focus');
  await page.locator('[data-action="rest-pause"]').click();await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  const paused=await page.locator('[data-rest-remaining]').textContent();
  await page.locator('[data-action="rest-adjust"][data-seconds="30"]').click();await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  assert.notEqual(await page.locator('[data-rest-remaining]').textContent(),paused,'adjusted rest renders');
  await page.screenshot({path:`test-results/rest-${width}.png`,fullPage:true});
  await page.keyboard.press('Escape');assert.equal(await page.locator('dialog').count(),0);
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'set-done','Escape returns to originating set');
  await page.locator('[data-action="rest-open"]').click();await page.getByRole('button',{name:'Cerrar',exact:true}).click();
  for (const [index, kg, reps] of [[1,'42','9'],[2,'44','8']]) {
   await page.locator('[data-field="kg"]').nth(index).fill(kg);
   await page.locator('[data-field="reps"]').nth(index).fill(reps);
   await page.locator('[data-action="set-done"]').nth(index).click();
   await page.locator('dialog[aria-label="Descanso"]').waitFor();
   await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
   await page.keyboard.press('Escape');
  }
  await page.locator('[data-action="workout-view"][data-mode="focus"]').click();await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  assert.equal(await page.locator('[data-exercise-card]').count(),1);
  await page.locator('[data-action="workout-view"][data-mode="list"]').click();await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  assert.ok(await page.locator('[data-exercise-card]').count()>1);
  await page.reload();await page.locator(`${nav} [data-view="session"]`).click();
  for (const [index, kg, reps] of [[0,'40','10'],[1,'42','9'],[2,'44','8']]) {
   assert.equal(await page.locator('[data-field="kg"]').nth(index).inputValue(),kg);
   assert.equal(await page.locator('[data-field="reps"]').nth(index).inputValue(),reps);
   assert.equal(await page.locator('[data-action="set-done"]').nth(index).getAttribute('aria-pressed'),'true');
  }
  await page.locator('[data-action="detail"]').first().click();
  assert.ok((await page.locator('dialog').textContent()).includes('Vídeo pendiente'));
  await page.getByRole('button',{name:'Cerrar',exact:true}).click();
  await page.locator('[data-action="finish"]').click();
  await page.locator('[name="effort-0"]').selectOption('7');
  await page.locator('#finish-form button[type="submit"]').click();
  await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  const history=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('xgym-local-v2');open.onerror=()=>reject(open.error);open.onsuccess=()=>{
    const db=open.result;const tx=db.transaction('entities','readonly');const read=tx.objectStore('entities').getAll();
    read.onerror=()=>reject(read.error);read.onsuccess=()=>{const rows=read.result;const view=rows.find(r=>r.collection==='appStates'&&r.id==='current').value;resolve(view.historyIds.map(id=>rows.find(r=>r.collection==='workoutSessions'&&r.id===id).value.legacyDay));};tx.oncomplete=()=>db.close();
   };
  }));
  assert.equal(history.length,2);assert.equal(history[0].exercises[0].sets[0].kg,40,'legacy history retained');
  const finished=history.at(-1).exercises[0];
  assert.equal(finished.effort,7);
  assert.deepEqual(finished.sets.slice(0,3).map(({kg,reps,done})=>[kg,reps,done]),[[40,10,true],[42,9,true],[44,8,true]]);
  const manifest=await page.request.get(`http://127.0.0.1:${port}/manifest.webmanifest`);assert.equal(manifest.status(),200);
  assert.equal((await manifest.json()).display,'standalone');
  await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Service worker not ready')),10000))]));
  assert.deepEqual(errors,[]);await context.close();console.log(`Browser flow passed at ${width}px`);
 }
}finally{await browser?.close();server.kill();}
