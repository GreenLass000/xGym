import {legacyFixture} from './fixtures/legacy.js';
import {chromium} from 'playwright-core';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try {
 await server.listen();
 const url=`http://127.0.0.1:${server.httpServer.address().port}/`;
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox'],ignoreDefaultArgs:['--hide-scrollbars']});
 for(const width of [320,356,359,360,390,1280,1440]) for(const theme of ['light','dark']) for(const classic of ([360,390].includes(width)?[false,true]:[false])) {
  const context=await browser.newContext({viewport:{width,height:800}});
  await context.addInitScript(raw=>localStorage.setItem('xgym-prototype-v1',raw),JSON.stringify(legacyFixture()));
  const page=await context.newPage();
  await page.goto(url,{waitUntil:'domcontentloaded'});
  if(classic) await page.addStyleTag({content:'::-webkit-scrollbar { width: 15px; }'});
  await page.locator('[data-save-status="confirmed"]').first().waitFor({state:'attached'});
  await page.locator('.shell-toolbar [data-view="settings"]').click();
  await page.locator(`button[data-theme="${theme}"]`).click();
  await page.waitForFunction(expected=>document.documentElement.dataset.theme===expected,theme);
  const checkSize=async (locator,label)=>{
   const box=await locator.boundingBox();
   assert.ok(box&&box.width>=43.99&&box.height>=43.99,`${width}px ${theme}: ${label} mide ${box?.width}×${box?.height}`);
   return box;
  };
  const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),`${width}px ${theme}: page overflows`);
  const nav=width<=800?'.bottom-nav':'.sidebar';
  await page.locator(`${nav} [data-view="week"]`).click();
  const days=page.locator('.day-tile');await days.first().waitFor();assert.equal(await days.count(),7);
  if(classic) assert.ok(await page.evaluate(()=>innerWidth-document.documentElement.clientWidth>=15),'classic scrollbar must reduce available width');
  const calendar=await page.locator('.week-days').boundingBox();
  for(let i=0;i<7;i++) {
   const box=await checkSize(days.nth(i),`día ${i+1}`);
   assert.ok(box.x>=calendar.x-0.1&&box.x+box.width<=calendar.x+calendar.width+0.1,`${width}px: day ${i+1} outside calendar`);
  }
  await days.nth(1).focus();await page.keyboard.press('Enter');assert.equal(await days.nth(1).getAttribute('aria-pressed'),'true');
  await noOverflow();
  // The fixture's selected day has elapsed time, so the timer button says Reanudar.
  await days.nth(2).click();await page.locator(`${nav} [data-view="session"]`).click();
  await checkSize(page.getByRole('button',{name:'Reanudar',exact:true}),'Reanudar');
  await checkSize(page.locator('.session-toolbar [data-action="adapt"]'),'Adaptar');
  await noOverflow();
  await page.locator('.shell-toolbar [data-view="more"]').click();
  await checkSize(page.locator('[data-search-form] button'),'Buscar');await noOverflow();
  await context.close();console.log(`Touch targets passed at ${width}px (${theme}, ${classic?'classic':'default'} scrollbar)`);
 }
} finally {await browser?.close();await server.close();}
