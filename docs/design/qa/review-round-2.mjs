import { chromium } from '../../../node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
const browser=await chromium.launch({headless:true,args:['--lang=es-ES','--accept-lang=es-ES'],env:{...process.env,LANG:'es_ES.UTF-8',LANGUAGE:'es_ES:es',LC_ALL:'es_ES.UTF-8'}});
const page=await browser.newPage({viewport:{width:390,height:844},locale:'es-ES',timezoneId:'Europe/Madrid'});
const checks=[],failures=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
const assert=(pass,name,extra='')=>{checks.push({name,pass:!!pass,extra});if(!pass)failures.push(name)};
await page.goto('http://127.0.0.1:4176/docs/design/prototype.html');
const go=async id=>{if(await page.locator('dialog[open]').count())await page.keyboard.press('Escape');await page.locator('#lab').evaluate(el=>el.open=true);await page.locator('#screen-select').selectOption(id)};
const act=async name=>page.locator(`[data-action="${name}"]`).first().click();
const reset=async()=>{if(await page.locator('dialog[open]').count())await page.keyboard.press('Escape');await page.locator('#lab').evaluate(el=>el.open=true);await act('reset')};
const body=()=>page.locator('main').innerText();
const screenshot=async name=>{if(process.argv.includes('--capture')){await page.locator('#lab').evaluate(el=>el.open=false);await page.locator('#toast').evaluate(el=>el.hidden=true);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:new URL(`./round-2-${name}.png`,import.meta.url).pathname,fullPage:true})}};
await reset();await go('P02');await page.locator('.calendar button').nth(13).click();await act('open-session');await page.locator('[data-open-exercise="hinge"]').click();
assert((await body()).includes('Peso muerto rumano')&&(await body()).includes('14 noviembre'),'I1 reproduction starts on hinge14');
await go('E03');await page.locator('main [data-go="T07"]').click();
const historicalMarker=await page.locator('.set-check').first().getAttribute('data-set');assert(historicalMarker==='press:0','I1 editor marker identifies historical press9',historicalMarker);
const historicalIncrease=page.locator('[data-adjust$=":0:kg:1"]').first();await historicalIncrease.click();await page.locator('#revision-note').fill('Corrección del registro histórico 9 noviembre');await act('revision');
assert((await body()).includes('9 noviembre')&&(await body()).includes('Press con mancuernas'),'I1 heading and revision identify historical press9');await screenshot('historical-press9');await act('back');assert(await page.locator('#screen-select').inputValue()==='E03','I1 historical editor arrow restores its source view');await page.goBack();assert((await body()).includes('Peso muerto rumano')&&(await body()).includes('14 noviembre'),'I1 return restores active exercise and date without mixing historical context');
await go('P02');await page.locator('.calendar button').nth(13).click();await act('open-session');assert(await page.locator('[data-exercise="hinge"] output').first().innerText()==='20','I1 historical edit leaves hinge14 unchanged');assert(await page.locator('[data-exercise="squat"] output').first().innerText()==='16','I1 historical edit leaves other exercise14 unchanged');
await go('P01');await page.locator('.day').nth(0).click();await act('open-session');assert(await page.locator('[data-exercise="press"] output').first().innerText()==='13','I1 historical press9 receives the correction');
for(const origin of ['P01','P02'])for(const useArrow of [false,true]){
 await reset();await go(origin);const pick=async day=>origin==='P01'?page.locator('.day').nth(day-9).click():page.locator('.calendar button').nth(day-1).click();await pick(9);await pick(12);if(useArrow)await act('back');else await page.goBack();
 assert((await body()).includes('9 noviembre 2026')&&!(await page.locator('.heading p').innerText()).includes('12 noviembre'),`I2 ${origin} ${useArrow?'arrow':'browser Back'} restores 9 after 9→12`);
 assert(origin==='P01'?await page.locator('.day').nth(0).getAttribute('aria-pressed')==='true':await page.locator('.calendar button').nth(8).getAttribute('aria-pressed')==='true',`I2 ${origin} selection and origin restored with 9`);
 await act('open-session');await page.locator('[data-open-exercise="row"]').click();await act('back');assert(await page.locator('[data-exercise]').count()===3&&(await body()).includes('9 noviembre'),'I2 exercise arrow returns to correct session/date');await act('back');assert((await body()).includes('9 noviembre')&&await page.locator(origin==='P01'?'.week':'.calendar').count()===1,'I2 session arrow retains correct calendar origin/date');
}
for(const [id,label,field]of [['D02','Escribir mi visión','#ideal'],['D03','Definir mi objetivo','#goal'],['D04','Registrar una mini victoria','#victory']]){
 await go(id);await page.locator('#state-select').selectOption('empty');const creation=page.getByRole('button',{name:label,exact:true});assert(await creation.count()===1,`I3 ${id} empty has its own creation CTA`);await screenshot(`empty-${id}`);
 if(await creation.count())await creation.click();else await page.locator('main .primary').first().click();assert(await page.locator('#screen-select').inputValue()===id&&await page.locator(field).count()===1,`I3 ${id} empty opens its own concept form`);
}
for(const theme of ['light','dark']){
 await go('P02');await page.locator('#appearance').selectOption(theme);await page.locator('.calendar button').nth(13).click();const selected=page.locator('.calendar button').nth(13),other=page.locator('.calendar button').nth(8);
 const styles=await Promise.all([selected,other].map(l=>l.evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,color:s.color,border:s.borderColor}})));
 assert(JSON.stringify(styles[0])!==JSON.stringify(styles[1]),`M1 ${theme} selected monthly training day visually differs`,JSON.stringify(styles));assert(await selected.getAttribute('aria-pressed')==='true'&&await other.getAttribute('aria-pressed')==='false',`M1 ${theme} monthly selection has coherent accessible state`);await screenshot(`month-selected-${theme}`);
}
assert(!errors.length,'No runtime errors in round2 regressions',JSON.stringify(errors));
const result={runAt:new Date().toISOString(),browser:await browser.version(),checks,failures,errors};const mode=process.argv.includes('--red')?'red':'green';await fs.writeFile(new URL(`./review-round-2-${mode}.json`,import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify({checks:checks.length,failures,errors},null,2));await browser.close();if(failures.length||errors.length)process.exitCode=1;
