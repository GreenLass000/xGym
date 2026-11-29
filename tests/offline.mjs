import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {legacyFixture} from './fixtures/legacy.js';
const port=4181,origin=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','pipe']});
let browser;
try{
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Preview timeout')),15000);server.stdout.on('data',d=>{if(String(d).includes('http://')){clearTimeout(timeout);resolve();}});server.once('error',reject);server.stderr.on('data',d=>process.stderr.write(d));});
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const results=[['0','9'],['18','8'],['20','7']];
 await context.addInitScript(raw=>{if(!localStorage.getItem('xgym-prototype-v1'))localStorage.setItem('xgym-prototype-v1',raw);},JSON.stringify({...legacyFixture(),selectedDay:2}));
 const page=await context.newPage();await page.goto(origin);
 await page.locator('[data-offline-ready="true"]').waitFor({timeout:15000});
 await context.setOffline(true);await page.reload();
 await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
 assert.match(await page.locator('[data-offline-status]').textContent(),/Sin conexión/);
 await page.locator('.bottom-nav [data-view="session"]').click();
 for (const [index,[kg,reps]] of results.entries()) {
  await page.locator('[data-field="kg"]').nth(index).fill(kg);
  await page.locator('[data-field="reps"]').nth(index).fill(reps);
  await page.locator('[data-action="set-done"]').nth(index).click();
  await page.locator('dialog[aria-label="Descanso"]').waitFor();
  if (index===results.length-1) await page.locator('[data-action="rest-pause"]').click();
  await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
  await page.keyboard.press('Escape');
 }
 async function reloadAndCheckSets() {
  await page.reload();
  await page.locator('.bottom-nav [data-view="session"]').click();
  for (const [index,[kg,reps]] of results.entries()) {
   assert.equal(await page.locator('[data-field="kg"]').nth(index).inputValue(),kg);
   assert.equal(await page.locator('[data-field="reps"]').nth(index).inputValue(),reps);
   assert.equal(await page.locator('[data-action="set-done"]').nth(index).getAttribute('aria-pressed'),'true');
  }
 }
 await reloadAndCheckSets();
 await context.setOffline(false);
 await reloadAndCheckSets();
 await page.locator('[data-action="rest-open"]').click();assert.equal(await page.locator('[data-action="rest-resume"]').count(),1);
 assert.match(await page.locator('[data-save-status]').first().textContent(),/Guardado en este dispositivo/);
 const fresh=await browser.newContext({serviceWorkers:'block'});const first=await fresh.newPage();await first.goto(origin);await first.locator('[data-offline-ready="false"]').waitFor();assert.match(await first.locator('[data-offline-status]').textContent(),/no preparado/i);
 const unprepared=await first.evaluate(async()=>({controlled:!!navigator.serviceWorker.controller,registered:!!(await navigator.serviceWorker.getRegistration())}));assert.deepEqual(unprepared,{controlled:false,registered:false});
 // A visited page may still load from the browser HTTP cache without a SW.
 // A never-visited context has neither HTTP cache nor an installed shell.
 await fresh.close();const cold=await browser.newContext();await cold.setOffline(true);const coldPage=await cold.newPage();
 await assert.rejects(coldPage.goto(origin),/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_FAILED/);await cold.close();
 console.log('Offline production: prepared → offline reload/register/reload → online preserved; unprepared installation honest');await context.close();
}finally{await browser?.close();server.kill();}
