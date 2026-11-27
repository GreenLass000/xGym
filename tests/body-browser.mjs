import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4192','--strictPort'],{stdio:['ignore','pipe','pipe']});let browser;
try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('server timeout')),15000);server.once('error',reject);server.once('exit',code=>reject(new Error(`server exit ${code}`)));server.stdout.on('data',data=>{if(String(data).includes('http://')){clearTimeout(timer);resolve();}});});
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox']});const page=await browser.newPage();await page.goto('http://127.0.0.1:4192/tests/storage.html');console.log(await page.evaluate(async()=>{const {bodyStorageScenario,contextualPlaybackScenario,disjointModeScenario,shortModeScenario,placeholderBeforePlanScenario}=await import('/tests/body-storage-scenarios.js');return [await bodyStorageScenario(),await contextualPlaybackScenario(),await disjointModeScenario(),await shortModeScenario(),await placeholderBeforePlanScenario()];}));
}finally{await browser?.close();server.kill();}
