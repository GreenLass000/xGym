import { chromium } from '../../../node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function verifyVisualFeedback(page, assert, { capture = false } = {}) {
  const go = async id => {
    if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape');
    await page.locator('#lab').evaluate(el => el.open = true);
    await page.locator('#screen-select').selectOption(id);
  };
  const act = async name => page.locator(`[data-action="${name}"]`).first().click();
  const text = () => page.locator('main').innerText();
  const reset = async () => { if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); await page.locator('#lab').evaluate(el => el.open = true); await act('reset'); };
  const shot = async name => { if(capture){ await page.locator('#lab').evaluate(el=>el.open=false);await page.locator('#toast').evaluate(el=>el.hidden=true);if(!name.includes('modal'))await page.evaluate(()=>scrollTo(0,0)); await page.screenshot({path:new URL(`./user-${name}.png`,import.meta.url).pathname,fullPage:!name.includes('modal')}); } };
  await reset();
  for(const [width,height] of [[390,844],[360,800],[1280,800],[1440,900]]){
    await page.setViewportSize({width,height});await go('T04');assert(await page.locator('#rest-dialog[open]').count()===1,`V4 laboratory T04 opens modal at ${width}`);assert(await page.locator('#rest-dialog').evaluate(d=>{const r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth}),`V4 modal fits viewport without horizontal clipping at ${width}`);await page.keyboard.press('Escape');assert(await page.locator('#main').evaluate(el=>el===document.activeElement),`V4 laboratory modal closes to a valid focus target at ${width}`);
  }
  await page.setViewportSize({width:390,height:844});await reset();
  for (const theme of ['light','dark']) {
    await page.locator('#lab').evaluate(el=>el.open=true);
    await page.locator('#appearance').selectOption(theme);
    const c = await page.locator('main .primary').first().evaluate(el=>getComputedStyle(el).backgroundColor);
    assert(theme==='light'?c==='rgb(107, 63, 160)':c==='rgb(211, 183, 255)',`V1 purple primary in ${theme}`,c);
  }
  await page.locator('#appearance').selectOption('light');
  await go('P01');
  for(const [index,date,label] of [[0,'2026-11-09','9 noviembre'],[1,'2026-11-10','10 noviembre'],[3,'2026-11-12','12 noviembre']]){
    await go('P01');await page.locator('.day').nth(index).click();
    assert(await page.locator('main .week').count()===1,`V2 week stays visible after selecting ${date}`);
    assert((await text()).toLowerCase().includes(label),`V2 selected date detail is ${date}`);
    if(index===3)assert(await page.locator('[aria-label="Ejercicios previstos"] li').count()===3&&(await text()).includes('Remo con apoyo')&&(await text()).includes('Elevación lateral'),'V2 day detail already lists all upper-body exercise names');
    if(index===1)assert((await text()).includes('Descanso')&&await page.locator('main [data-action="open-session"]').count()===0,'V2 rest day has no fake session');
  }
  await go('P02');await page.locator('.calendar button').nth(13).click();
  assert(await page.locator('main .calendar').count()===1,'V2 month remains visible with day detail');
  assert((await text()).includes('14 noviembre')&&(await text()).includes('Piernas'),'V2 Saturday detail shows correct legs fixture');assert(await page.locator('[aria-label="Ejercicios previstos"] li').count()===3&&(await text()).includes('Peso muerto rumano')&&(await text()).includes('Elevación de talones'),'V2 day detail already lists all legs exercise names');
  await shot('calendar-month-detail');
  await go('P02');await page.locator('.calendar button').nth(1).click();
  assert((await text()).includes('Sin datos de ejemplo'),'V2 unrepresented date shows honest absence');
  await go('P01');await page.locator('.day').nth(3).click();
  if(await page.locator('[data-action="open-session"]').count())await act('open-session');else await go('T03');
  assert(await page.locator('#screen-select').inputValue()==='T03','V3 day opens full session list by default');
  assert(await page.locator('[data-exercise]').count()===3,'V3 all three exercise identities are represented');
  const press=page.locator('[data-exercise="press"]'), row=page.locator('[data-exercise="row"]');
  if(await press.count()&&await row.count()){
    await press.locator('[data-adjust="press:0:kg:1"]').click();
    assert(await press.locator('output').first().innerText()==='13'&&await row.locator('output').first().innerText()==='16','V3 exercise weights are independent');
    await press.locator('[data-set="press:0"]').scrollIntoViewIfNeeded();const seriesScroll=await page.evaluate(()=>scrollY);await press.locator('[data-set="press:0"]').click();
    assert(await page.locator('#screen-select').inputValue()==='T03'&&await page.locator('#rest-dialog[open]').count()===1,'V4 set opens rest modal over existing list');
    if(await page.locator('#rest-dialog[open]').count()){
      const trapped=await page.locator('#rest-dialog').evaluate(d=>d.contains(document.activeElement));assert(trapped,'V4 modal receives keyboard focus');assert(await page.locator('#rest-dialog button').evaluateAll(es=>es.every(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44})), 'V4 modal controls meet 44px targets');
      await act('restpause');await act('restplus');await act('restminus');const paused=await page.locator('#timer').innerText();await page.waitForTimeout(1100);assert(await page.locator('#timer').innerText()===paused,'V4 paused modal remains paused after adjustments');
      await page.locator('#rest-dialog button').last().focus();await page.keyboard.press('Tab');assert(await page.locator('#rest-dialog').evaluate(d=>d.contains(document.activeElement)),'V4 Tab stays trapped in dialog');
      await shot('rest-modal-list');await page.keyboard.press('Escape');
      assert(await press.locator('[data-set="press:0"]').evaluate(el=>el===document.activeElement),'V4 Escape restores series control focus');assert(Math.abs(await page.evaluate(()=>scrollY)-seriesScroll)<2,'V4 modal preserves underlying session scroll');
      assert(await page.locator('[data-action="rest-open"]').count()===1,'V4 closed rest has reopen indicator');
      await act('rest-open');assert(await page.locator('#timer').innerText()===paused,'V4 reopening keeps paused remaining duration');for(let i=0;i<8;i++)await act('restminus');assert(await page.locator('#timer').innerText()==='00:00','V4 rest duration never becomes negative');await act('rest-close');
    }
    assert(await press.locator('.done').count()===1&&await row.locator('.done').count()===0,'V3 series completion belongs only to its exercise');
    await page.locator('[data-open-exercise="row"]').click();assert(await page.locator('#screen-select').inputValue()==='T02'&&(await text()).includes('Remo con apoyo'),'V3 optional individual view keeps exercise identity');
    await page.locator('[data-set="row:0"]').click();assert(await page.locator('#rest-dialog[open]').count()===1&&await page.locator('#screen-select').inputValue()==='T02','V4 modal also overlays individual view');await page.keyboard.press('Escape');await page.waitForTimeout(1100);await act('rest-open');assert(await page.locator('#timer').innerText()!=='01:30','V4 running rest continues while modal is closed');await act('rest-close');
    await act('back');assert(await page.locator('#screen-select').inputValue()==='T03','V3 exercise return arrow restores list');
    await shot('session-list');await act('back');assert(await page.locator('main .week').count()===1&&(await text()).includes('12 noviembre'),'V3 list return restores calendar origin and date');
    await page.locator('.day').nth(0).click();await act('open-session');assert(await page.locator('[data-exercise="press"] .done').count()===0,'V3 different dates have independent series');await act('back');
    await go('P02');await page.locator('.calendar button').nth(13).click();await act('open-session');assert((await text()).includes('Sentadilla goblet')&&!(await text()).includes('Press con mancuernas'),'V3 legs date opens legs fixtures');await act('back');assert(await page.locator('main .calendar').count()===1&&(await text()).includes('14 noviembre'),'V3 month date is restored by arrow');await page.goBack();assert(await page.locator('#screen-select').inputValue()==='P02','V3 browser Back restores previous calendar route');
  }else{assert(false,'V3 exercise independence / contextual arrows require individual nodes');assert(false,'V4 accessible rest modal required');}
  await go('P01');await page.locator('.day').nth(3).click();await act('open-session');
  if(await page.locator('[data-exercise="press"]').count()){
    assert(await page.locator('[data-exercise="press"] .done').count()===1&&await page.locator('[data-exercise="press"] output').first().innerText()==='13','V3 original date retains its own edited series');
    await go('P05');await page.locator('#proposal').selectOption({index:0});await act('approve');await page.locator('.day').nth(4).click();await act('open-session');assert(await page.locator('[data-exercise="press"] .done').count()===1&&await page.locator('[data-exercise="press"] output').first().innerText()==='13','V3 replan preserves the relocated session identity and sets');
  }
  await reset();
  await go('I01');await page.locator('main .hero .primary').click();assert(await page.locator('#screen-select').inputValue()==='T03','V3 Today defaults to all exercises');
  await go('B01');await page.locator('#library-results [data-go="B02"]').click();assert(await page.locator('main [data-action="back"]').count()>=1,'V3 library exercise has contextual arrow');if(await page.locator('main [data-action="back"]').count()){await act('back');assert(await page.locator('#screen-select').inputValue()==='B01','V3 library arrow restores library');}
  await go('D02');await page.locator('#ideal').fill('Visión privada Alex: vivir con curiosidad');await act('ideal');assert(await page.locator('#screen-select').inputValue()==='D02','V5 vision save stays with vision');await go('D02');assert(await page.locator('#ideal').inputValue()==='Visión privada Alex: vivir con curiosidad','V5 vision text is saved independently');assert(await page.locator('#vision-horizon').count()===1,'V5 vision has long-term direction field');await shot('vision');
  await go('D03');await page.locator('#goal').fill('Terminar 12 capítulos');if(await page.locator('#goal-measure').count())await page.locator('#goal-measure').fill('12 capítulos leídos');await act('goal');assert(await page.locator('#screen-select').inputValue()==='D03','V5 goal save stays with measurable goal');assert(await page.locator('#goal-measure').count()===1,'V5 goal has measurable success criterion');await shot('goal');
  await go('D04');const before=await page.locator('#victory').inputValue();assert(before!=='Terminar 12 capítulos'&&await page.locator('[data-victory-entry]').count()===0,'V5 goal does not create a victory');await page.locator('#victory').fill('Hoy he leído el primer capítulo');await act('victory');assert(await page.locator('#screen-select').inputValue()==='D04','V5 victory save stays in timeline');assert(await page.locator('[data-victory-entry]').count()>=1,'V5 completed fact has its own timeline');await shot('victory');
  await go('D02');assert(await page.locator('#ideal').inputValue()==='Visión privada Alex: vivir con curiosidad','V5 victory does not mutate aspiration');
  await go('O04');await act('switch');await go('D02');assert(await page.locator('#ideal').inputValue()!=='Visión privada Alex: vivir con curiosidad','V5 Sam does not see Alex vision');await go('D03');assert(await page.locator('#goal').inputValue()!=='Terminar 12 capítulos','V5 Sam does not see Alex goal');await go('D04');assert(!(await text()).includes('Hoy he leído el primer capítulo'),'V5 Sam does not see Alex victory');
  await go('O04');await act('switch');await go('D02');assert(await page.locator('#ideal').inputValue()==='Visión privada Alex: vivir con curiosidad','V5 returning Alex retains vision');
  await reset();
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const browser=await chromium.launch({headless:true,args:['--lang=es-ES','--accept-lang=es-ES'],env:{...process.env,LANG:'es_ES.UTF-8',LANGUAGE:'es_ES:es',LC_ALL:'es_ES.UTF-8'}});const page=await browser.newPage({viewport:{width:390,height:844},locale:'es-ES',timezoneId:'Europe/Madrid'});const checks=[],failures=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4176/docs/design/prototype.html');
 await verifyVisualFeedback(page,(ok,name,extra='')=>{checks.push({name,pass:!!ok,extra});if(!ok)failures.push(name);},{capture:process.argv.includes('--capture')});
 if(process.argv.includes('--refresh-captures')){
  for(const [width,height]of [[390,844],[360,800],[1280,800],[1440,900]]){
   await page.setViewportSize({width,height});await page.locator('#lab').evaluate(el=>el.open=true);await page.locator('#screen-select').selectOption('P01');await page.locator('.day').nth(3).click();await page.locator('#lab').evaluate(el=>el.open=false);await page.locator('#toast').evaluate(el=>el.hidden=true);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:new URL(`./user-calendar-${width}x${height}.png`,import.meta.url).pathname,fullPage:true});
   for(const id of ['D02','D03','D04']){await page.locator('#lab').evaluate(el=>el.open=true);await page.locator('#screen-select').selectOption(id);await page.locator('#lab').evaluate(el=>el.open=false);await page.locator('#toast').evaluate(el=>el.hidden=true);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:new URL(`./user-${id}-${width}x${height}.png`,import.meta.url).pathname,fullPage:true});}
   await page.locator('#lab').evaluate(el=>el.open=true);await page.locator('#screen-select').selectOption('T03');await page.locator('#lab').evaluate(el=>el.open=false);const marker=page.locator('[data-set="press:0"]');if(await marker.getAttribute('aria-pressed')==='true')await marker.click();await marker.click();await page.screenshot({path:new URL(`./user-modal-${width}x${height}.png`,import.meta.url).pathname,fullPage:false});await page.keyboard.press('Escape');
  }
 }
 const result={runAt:new Date().toISOString(),browser:await browser.version(),focused:true,checks,failures,errors};const mode=process.argv.includes('--red')?'red':'green';await fs.writeFile(new URL(`./user-feedback-${mode}.json`,import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify({checks:checks.length,failures,errors},null,2));await browser.close();if(failures.length||errors.length)process.exitCode=1;
}
