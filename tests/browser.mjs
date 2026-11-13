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
 for(const width of [390,1440]) {
  const context=await browser.newContext({viewport:{width,height:900}});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}`,{waitUntil:'domcontentloaded'});
  await page.locator('.featured-session').waitFor();
  assert.equal(await page.locator('.day-tile').count(),7);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page overflows horizontally');
  await page.screenshot({path:`test-results/week-${width}.png`,fullPage:true});
  const nav=width<700?'.bottom-nav':'.sidebar';
  await page.locator(`${nav} [data-view="session"]`).click();
  await page.locator('[data-field="kg"]').first().fill('40');
  await page.locator('[data-field="reps"]').first().fill('10');
  await page.locator('[data-action="set-done"]').first().click();
  await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  await page.reload();await page.locator(`${nav} [data-view="session"]`).click();
  assert.equal(await page.locator('[data-field="kg"]').first().inputValue(),'40');
  assert.equal(await page.locator('[data-action="set-done"]').first().getAttribute('aria-pressed'),'true');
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
  assert.equal(history.length,1);assert.equal(history[0].exercises[0].effort,7);
  const manifest=await page.request.get(`http://127.0.0.1:${port}/manifest.webmanifest`);assert.equal(manifest.status(),200);
  assert.equal((await manifest.json()).display,'standalone');
  await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Service worker not ready')),10000))]));
  assert.deepEqual(errors,[]);await context.close();console.log(`Browser flow passed at ${width}px`);
 }
}finally{await browser?.close();server.kill();}
