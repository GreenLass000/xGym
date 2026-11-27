import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4196','--strictPort'],{stdio:['ignore','pipe','pipe']});let browser;
try{
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('server timeout')),15000);server.once('error',reject);server.once('exit',code=>reject(new Error(`server exit ${code}`)));server.stdout.on('data',data=>{if(String(data).includes('http://')){clearTimeout(timer);resolve();}});});
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox']});const page=await browser.newPage();await page.goto('http://127.0.0.1:4196/tests/storage.html');
 const result=await page.evaluate(async()=>{
  const {openDatabase}=await import('/src/data/database.js');const {createAppPersistence}=await import('/src/data/app-persistence.js');const {decodeAttachment}=await import('/src/personal/service.js');
  const name=`personal-test-${crypto.randomUUID()}`,open=()=>openDatabase({name});let app=await createAppPersistence({open,legacyStorage:{getItem:()=>null}}),owner=app.ownerId;
  const vision=await app.personal.saveIdealSelf(owner,{area:'Aprendizaje',horizon:'Años',statement:'Visión sintética'});
  const journal=await app.personal.saveJournalEntry(owner,{date:'2026-11-01',text:'Texto sintético',area:'Aprendizaje'});
  await app.personal.addAttachment(owner,journal.id,{name:'prueba.png',type:'image/png',bytes:new Uint8Array([137,80,78,71,13,10,26,10])});
  const backup=await (await app.exportBackup()).text();await app.personal.setDeleted(owner,vision.id,true);app.close();
  app=await createAppPersistence({open,legacyStorage:{getItem:()=>null}});const reopened=await app.personal.list(owner,{includeDeleted:true}),files=await app.personal.attachments(owner,journal.id);
  const preview=await app.previewRestore(backup);await app.confirmRestore(preview.token);const restored=await app.personal.list(owner),restoredFiles=await app.personal.attachments(owner,journal.id);
  const snap=JSON.parse(await (await app.exportBackup()).text());let rejected=false;try{await app.previewRestore(backup.replaceAll(owner,'otro'));}catch{rejected=true;}
  const out={reopened:reopened.length,deleted:!!reopened.find(r=>r.id===vision.id).deletedAt,bytes:[...decodeAttachment(files[0])],restored:restored.length,restoredFiles:restoredFiles.length,queue:snap.queue.length,rejected};app.close();return out;
 });
 assert.deepEqual(result,{reopened:2,deleted:true,bytes:[137,80,78,71,13,10,26,10],restored:2,restoredFiles:1,queue:0,rejected:true});
 await page.goto('http://127.0.0.1:4196/');await page.locator('[data-save-status="confirmed"]').first().waitFor();
 await page.locator('.sidebar [data-view="personal"]').click();await page.locator('[data-personal-section="vision"]').click();
 await page.locator('[data-personal-form=vision] [name=area]').fill('Aprendizaje');await page.locator('[data-personal-form=vision] [name=horizon]').fill('Años');await page.locator('[data-personal-form=vision] [name=statement]').fill('Visión de prueba');await page.locator('[data-personal-form=vision] button').click();await page.getByText('Guardado en este dispositivo.').waitFor();
 await page.reload();await page.locator('[data-save-status="confirmed"]').first().waitFor();await page.locator('.sidebar [data-view="personal"]').click();await page.getByText('Visión de prueba').waitFor();
 console.log('Personal Chromium UI, persistence, attachment and backup restore passed');
}finally{await browser?.close();server.kill();}
