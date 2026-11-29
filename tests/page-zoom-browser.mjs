import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {legacyFixture} from './fixtures/legacy.js';

const server = await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
const work = await mkdtemp(join(tmpdir(),'xgym-page-zoom-'));
const extension = join(work,'extension');
const views = Object.entries({
 home:'[data-widget="today"]', week:'.week-days .day-tile', session:'[data-exercise-card]',
 progress:'#stats-view table', more:'[data-search-form]', settings:'[data-layout-form]',
 personal:'[data-personal-section]', health:'[data-health-section]',
});
let browser;

try {
 await mkdir(extension);
 // Chromium generates a real layout viewport change with tab zoom.
 await writeFile(join(extension,'manifest.json'),JSON.stringify({
  manifest_version:3,name:'xGym page zoom test',version:'1.0',permissions:['tabs'],
  background:{service_worker:'zoom.js'},
 }));
 await writeFile(join(extension,'zoom.js'),'chrome.runtime.onInstalled.addListener(() => {});');
 await server.listen();
 const address = `http://127.0.0.1:${server.httpServer.address().port}/`;
 browser = await chromium.launchPersistentContext(join(work,'profile'),{
  headless:true,channel:'chromium',viewport:{width:1280,height:800},
  args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],
 });
 const background = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker');
 await browser.addInitScript(raw => {
  if (!localStorage.getItem('xgym-prototype-v1')) localStorage.setItem('xgym-prototype-v1',raw);
 },JSON.stringify(legacyFixture()));
 const page = browser.pages()[0] ?? await browser.newPage();
 await page.goto(address);
 await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();
 const metrics = () => page.evaluate(() => ({
  width:innerWidth,height:innerHeight,ratio:devicePixelRatio,content:document.documentElement.scrollWidth,
 }));

 const setZoom = factor => background.evaluate(async ({address,factor}) => {
  const [tab] = await chrome.tabs.query({url:address+'*'});
  await chrome.tabs.setZoom(tab.id,factor);
  return chrome.tabs.getZoom(tab.id);
 },{address,factor});

 for (const [width,height] of [[1280,800],[1440,900]]) {
  await page.setViewportSize({width,height});
  await setZoom(1);
  await page.waitForFunction(expected => innerWidth===expected,width);
  assert.equal(await setZoom(2),2);
  await page.waitForFunction(expected => innerWidth===expected,width/2);
  const zoomed = await metrics();
  assert.equal(zoomed.height,height/2);
  assert.equal(zoomed.ratio,2);

  for (const theme of ['light','dark']) {
   await page.locator('.shell-toolbar [data-view="settings"]').click();
   await page.locator(`button[data-theme="${theme}"]`).click();
   await page.waitForFunction(expected => document.documentElement.dataset.theme===expected,theme);
   for (const [view,ready] of views) {
    let destination = page.locator(`[data-view="${view}"]:visible`).first();
    if (!await destination.isVisible()) {
     await page.locator('.shell-toolbar [data-view="more"]').click();
     destination = page.locator(`[data-view="${view}"]:visible`).first();
    }
    await destination.click();
    await page.locator(ready).first().waitFor();
    const {content,width:available} = await metrics();
    assert.ok(content<=available,`${width}×${height}/${theme}/${view}: ${content}px > ${available}px at 200%`);
   }
  }
  console.log(`200% Chromium tab zoom ${width}×${height} → ${zoomed.width}×${zoomed.height}, ${views.length} views and both themes`);
 }
} finally {
 await browser?.close();
 await server.close();
 await rm(work,{force:true,recursive:true});
}
