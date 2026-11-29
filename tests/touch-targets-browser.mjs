import {legacyFixture} from './fixtures/legacy.js';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';

const port=await new Promise((resolve,reject)=>{const probe=createServer();probe.once('error',reject);probe.listen(0,'127.0.0.1',()=>{const port=probe.address().port;probe.close(()=>resolve(port));});});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','pipe']});
let browser;
try {
 const url=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(new Error('Dev server did not start')),15000);
  server.once('error',reject);server.once('exit',code=>reject(new Error(`Dev server exited: ${code}`)));
  server.stdout.on('data',data=>{const match=String(data).match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timeout);resolve(match[0]);}});
  server.stderr.on('data',data=>process.stderr.write(data));
 });
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox']});
 for(const width of [320,356,359,360,390,1280,1440]) for(const theme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:800}});
  await context.addInitScript(raw=>localStorage.setItem('xgym-prototype-v1',raw),JSON.stringify(legacyFixture()));
  const page=await context.newPage();
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('[data-save-status="confirmed"]').first().waitFor({state:'attached'});
  await page.locator('.shell-toolbar [data-view="settings"]').click();
  await page.locator(`button[data-theme="${theme}"]`).click();
  await page.waitForFunction(expected=>document.documentElement.dataset.theme===expected,theme);
  const checkSize=async locator=>{const box=await locator.boundingBox();assert.ok(box&&box.width>=43.99&&box.height>=43.99,`${width}px ${theme}: ${await locator.evaluate(e=>e.outerHTML)} is ${box?.width}×${box?.height}`);};
  const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${width}px ${theme}: page overflows`);
  const nav=width<=800?'.bottom-nav':'.sidebar';
  await page.locator(`${nav} [data-view="week"]`).click();
  const days=page.locator('.day-tile');await days.first().waitFor();assert.equal(await days.count(),7);
  const calendar=await page.locator('.week-days').boundingBox();
  for(let i=0;i<7;i++) {const day=days.nth(i);await checkSize(day);const box=await day.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=calendar.x+calendar.width+0.1,`${width}px: day ${i} outside calendar`);}
  await days.nth(1).focus();await page.keyboard.press('Enter');assert.equal(await days.nth(1).getAttribute('aria-pressed'),'true');
  await noOverflow();
  // The fixture's selected day has elapsed time, so the timer button says Reanudar.
  await days.nth(2).click();await page.locator(`${nav} [data-view="session"]`).click();
  await checkSize(page.locator('.session-toolbar [data-action="timer"]'));
  await checkSize(page.locator('.session-toolbar [data-action="adapt"]'));
  await noOverflow();
  await page.locator('.shell-toolbar [data-view="more"]').click();
  await checkSize(page.locator('[data-search-form] button'));await noOverflow();
  await context.close();console.log(`Touch targets passed at ${width}px (${theme})`);
 }
} finally {await browser?.close();server.kill();}
