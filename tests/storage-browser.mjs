import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const port=4181;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','pipe']});
let browser;
try {
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Storage server timeout')),15000);
  server.once('error',e=>{clearTimeout(timer);reject(e);});server.once('exit',code=>{clearTimeout(timer);reject(new Error(`Server exit ${code}`));});
  server.stdout.on('data',d=>{if(String(d).includes('http://')){clearTimeout(timer);resolve();}});server.stderr.on('data',d=>process.stderr.write(d));
 });
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox']});
 const context=await browser.newContext();let page=await context.newPage();
 await page.goto(`http://127.0.0.1:${port}/tests/storage.html`);
 const result=await page.evaluate(async()=>{const {storageScenarios}=await import('/tests/storage-scenarios.js');return storageScenarios();});
 // Reload a real document against the production bootstrap and canonical DB.
 await page.evaluate(async()=>{const {legacyFixture}=await import('/tests/fixtures/legacy.js');localStorage.setItem('xgym-prototype-v1',JSON.stringify(legacyFixture()));localStorage.setItem('xgym-prototype-v1-recovery',' {synthetic invalid');});
 await page.goto(`http://127.0.0.1:${port}/`);
 await page.locator('[data-save-status="confirmed"]').first().waitFor();
 await page.locator('.sidebar [data-view="session"]').click();
 await page.locator('[data-field="kg"]').first().fill('43');
 await page.locator('[data-field="reps"]').first().fill('11');
 await page.locator('[data-action="set-done"]').first().click();
 await page.locator('[data-save-status="confirmed"]').first().waitFor();
 await page.reload();
 await page.locator('[data-save-status="confirmed"]').first().waitFor();
 await page.locator('.sidebar [data-view="session"]').click();
 if(await page.locator('[data-field="kg"]').first().inputValue()!=='43')throw new Error('Reload lost canonical set');
 if(await page.locator('[data-action="set-done"]').first().getAttribute('aria-pressed')!=='true')throw new Error('Reload lost completion');
 await page.locator('.sidebar [data-view="profile"]').click();
 const downloaded=page.waitForEvent('download');await page.locator('[data-action="export"]').click();const download=await downloaded;
 const {readFile}=await import('node:fs/promises');const savedBackup=await readFile(await download.path());
 // Change a preference, then explicitly restore the previous preview via UI.
 await page.locator('[name="name"]').fill('Changed after backup');await page.locator('#profile-form button[type="submit"]').click();
 await page.locator('[data-save-status="confirmed"]').first().waitFor();
 await page.locator('[data-restore-file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:savedBackup});
 await page.locator('[data-action="confirm-restore"]').waitFor();
 if(await page.locator('[name="name"]').inputValue()!=='Changed after backup')throw new Error('Preview mutated current data');
 await page.locator('[data-action="confirm-restore"]').click();
 await page.waitForFunction(()=>document.querySelector('[name="name"]')?.value==='Synthetic');
 await page.reload();await page.locator('[data-save-status="confirmed"]').first().waitFor();
 await page.locator('.sidebar [data-view="profile"]').click();
 if(await page.locator('[name="name"]').inputValue()!=='Synthetic')throw new Error('Restore did not survive reload');
 const originals=await page.evaluate(()=>[localStorage.getItem('xgym-prototype-v1'),localStorage.getItem('xgym-prototype-v1-recovery')]);
 if(!originals[0].includes('Synthetic')||originals[1]!==' {synthetic invalid')throw new Error('UI replaced legacy keys');
 await page.close();page=await context.newPage();await page.goto(`http://127.0.0.1:${port}/`);await page.locator('[data-save-status="confirmed"]').first().waitFor();await page.locator('.sidebar [data-view="session"]').click();if(await page.locator('[data-field="kg"]').first().inputValue()!=='43')throw new Error('Real page close/reopen lost canonical value');
 result.passed.push('production actual page close/new page reopen / original record retained');
 result.passed.push('production async bootstrap / immediate series / page reload / backup download / explicit restore UI / reload / legacy keys intact');
 console.log(JSON.stringify({browser:await browser.version(),...result},null,2));
 await context.close();
}finally{await browser?.close();server.kill();}
