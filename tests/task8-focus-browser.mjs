import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {legacyFixture} from './fixtures/legacy.js';
const port=4193,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','pipe']});let browser;
try{
 await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('preview timeout')),15000);server.stdout.on('data',d=>{if(String(d).includes('http://')){clearTimeout(t);resolve();}});server.once('error',reject);});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:360,height:800}});await context.addInitScript(raw=>localStorage.setItem('xgym-prototype-v1',raw),JSON.stringify({...legacyFixture(),selectedDay:2}));
 const page=await context.newPage();await page.goto(`http://127.0.0.1:${port}`);await page.locator('.shell-toolbar [data-view=more]').click();await page.locator('[name=query]').fill('*');await page.locator('[data-search-form] button').click();
 const result=page.locator('[data-search-result]').filter({hasText:'legacy-demo'}).first();await result.waitFor();const id=await result.getAttribute('data-search-result');await result.click();await page.locator('dialog[aria-label="Corregir registro histórico"]').waitFor();await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-search-result')),id,'focus returns to initiating search result');
 console.log('Historical search focus restored');await context.close();
}finally{await browser?.close();server.kill();}
