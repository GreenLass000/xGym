import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {legacyFixture} from './fixtures/legacy.js';
const port=4183,origin=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','pipe']});
let browser;
try{
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Preview timeout')),15000);server.stdout.on('data',d=>{if(String(d).includes('http://')){clearTimeout(timeout);resolve();}});server.once('error',reject);});
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});mkdirSync('test-results/task8',{recursive:true});
 const selectedWidths=process.env.XGYM_QA_WIDTHS?.split(',').map(Number);
 for(const [width,height] of [[360,800],[390,844],[1280,800],[1440,900]].filter(([width])=>!selectedWidths||selectedWidths.includes(width))){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',colorScheme:'dark'});
  await context.addInitScript(raw=>{if(!localStorage.getItem('xgym-prototype-v1'))localStorage.setItem('xgym-prototype-v1',raw);},JSON.stringify({...legacyFixture(),selectedDay:2}));
  // A test-only metadata response. This fixture is never copied to public/.
  await context.route('**/exercise-library.json',route=>route.fulfill({json:[{id:'qa-only',url:'/exercises/qa-only.mp4',metadata:{exerciseId:'qa-only',name:'Ejercicio sintético QA',tags:['fuerza']}}]}));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);await page.locator('[data-widget=today]').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light','explicit default light overrides OS');
  const nav=width<=800?'.bottom-nav':'.sidebar';
  const check=async label=>{await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('main')).opacity)>=.99);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${label} overflow ${width}`);await page.screenshot({path:`test-results/task8/${label}-${width}.png`,fullPage:true,animations:'disabled'});};
  for(const theme of ['light','dark']){
   await page.locator('.shell-toolbar [data-view=settings]').click();await page.locator(`button[data-theme=${theme}]`).click();await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);
   await page.locator(`${nav} [data-view=home]`).click();await check(`home-${theme}`);
   await page.locator(`${nav} [data-view=session]`).click();await check(`workout-${theme}`);
   await page.locator(`${nav} [data-view=home]`).click();await page.locator('.home-library-link[data-view=library]').click();await page.locator('[data-library-tag=fuerza]').click();if(await page.locator('[data-library-favorite]').getAttribute('aria-pressed')!=='true')await page.locator('[data-library-favorite]').click();await page.locator('[data-library-favorite][aria-pressed=true]').waitFor();
   const colors=await page.locator('[data-library-tag][aria-pressed=true]').evaluate(el=>({text:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}));
   const luminance=color=>{const channels=color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
   const values=[luminance(colors.text),luminance(colors.bg)].sort((a,b)=>a-b);assert.ok((values[1]+.05)/(values[0]+.05)>=4.5,`selected library tag contrast ${theme}`);await check(`library-${theme}`);
   await page.locator(`${nav} [data-view=week]`).click();await page.locator('[data-action=plan-open]').click();await page.locator('[data-plan-action=month]').click();await check(`calendar-${theme}`);await page.locator('[data-plan-action=back]').click();
  }
  await page.locator(`${nav} [data-view=session]`).click();await page.locator('[data-action=set-done]').first().click();await page.locator('dialog').waitFor();await page.locator('[data-action=rest-pause]').click();await page.locator('[data-action=rest-resume]').waitFor();await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'set-done');
  await page.locator('.shell-toolbar [data-view=settings]').click();await page.locator('button[data-theme=light]').click();await page.locator(`${nav} [data-view=session]`).click();await page.locator('[data-action=rest-open]').click();await page.locator('[data-action=rest-resume]').waitFor();await page.keyboard.press('Escape');
  await page.locator('.skip-link').focus();await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'main-content');
  const boxes=await page.locator(`${nav} button`).evaluateAll(elements=>elements.map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})));assert.ok(boxes.every(b=>b.width>=44&&b.height>=44),'navigation 44px touch targets');
  assert.deepEqual(errors,[]);await context.close();console.log(`T8 QA ${width}px: light/dark home/workout/library/calendar, contrast, focus, paused timer`);
 }
}finally{await browser?.close();server.kill();}
