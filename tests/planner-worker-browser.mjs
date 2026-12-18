import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4197','--strictPort'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
 await new Promise((resolve,reject)=>{server.stdout.on('data',d=>{if(String(d).includes('http://'))resolve();});server.once('exit',()=>reject(Error('server exited')));setTimeout(()=>reject(Error('server timeout')),15000).unref();});
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox']});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:4197/tests/storage.html');
 const result=await page.evaluate(async()=>{
  const {calculateBlock}=await import('/src/planning/calculator.js');const {proposeBlock}=await import('/src/planning/planner.js');const {profile,exercises}=await import('/tests/fixtures/planning.js');
  const args=[{...profile,days:2,minutes:10},exercises(),[],'2026-03-23',12,{}];
  let ticks=0;const timer=setInterval(()=>ticks++,10);const output=await calculateBlock(...args);clearInterval(timer);
  return {ticks,equal:JSON.stringify(output)===JSON.stringify(proposeBlock(...args))};
 });
 const lifecycle=await page.evaluate(async()=>{
  const {createAppPersistence}=await import('/src/data/app-persistence.js');const {openDatabase}=await import('/src/data/database.js');const {legacyFixture}=await import('/tests/fixtures/legacy.js');const {profile}=await import('/tests/fixtures/planning.js');
  const name='worker-close-'+crypto.randomUUID();let db=await openDatabase({name});const legacyStorage={getItem:key=>key==='xgym-prototype-v1'?JSON.stringify(legacyFixture()):null};
  let persistence=await createAppPersistence({db,legacyStorage});await persistence.save(persistence.initialState);const owner=persistence.ownerId;
  const pending=persistence.navigation.setTheme(owner,'dark');await persistence.close();await pending;
  db=await openDatabase({name});persistence=await createAppPersistence({db,legacyStorage});const theme=(await persistence.navigation.load()).theme;
  const NativeWorker=window.Worker;let started;const ready=new Promise(resolve=>started=resolve);
  window.Worker=class extends NativeWorker{constructor(...args){super(...args);started();}};
  const proposal=persistence.planning.proposeWeek(profile,'2026-10-26',12);const outcome=proposal.then(()=>false,e=>/closed/i.test(e.message));await ready;await persistence.close();const rejected=await outcome;window.Worker=NativeWorker;
  db=await openDatabase({name});persistence=await createAppPersistence({db,legacyStorage});const proposals=(await persistence.planning.load()).proposals.length;await persistence.close();indexedDB.deleteDatabase(name);
  return {theme,rejected,proposals};
 });
 assert.deepEqual(lifecycle,{theme:'dark',rejected:true,proposals:0},'close drains ordinary writes and prevents pending proposal commit');
 assert.ok(result.ticks>0,'main thread heartbeat ran during calculation');assert.ok(result.equal,'worker result matches synchronous planner');console.log(result);
}finally{await browser?.close();server.kill();}
