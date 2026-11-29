import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {legacyFixture} from '../fixtures/legacy.js';

const server = await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch({headless:true,args:['--no-sandbox']});
  for (const [width,height,theme] of [[390,844,'light'],[1440,900,'dark']]) {
    const context = await browser.newContext({viewport:{width,height}});
    await context.addInitScript(raw=>localStorage.setItem('xgym-prototype-v1',raw),JSON.stringify(legacyFixture()));
    const page = await context.newPage();
    await page.goto(url);
    const settings = page.locator('.shell-toolbar [data-view="settings"]');
    await settings.click();
    await page.locator(`button[data-theme="${theme}"]`).click();
    await page.waitForFunction(expected=>document.documentElement.dataset.theme===expected,theme);
    const navigate = async view => {
      const direct = page.locator(`[data-view="${view}"]:visible`).first();
      if (!await direct.isVisible()) await page.locator('.shell-toolbar [data-view="more"]').click();
      await direct.focus();
      await page.keyboard.press('Enter');
    };

    const skip = page.getByRole('link',{name:'Saltar al contenido'});
    await skip.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'main-content');

    await navigate('session');
    const firstSet = page.locator('[data-action="set-done"]').first();
    await firstSet.focus();
    await page.keyboard.press('Enter');
    const rest = page.getByRole('dialog',{name:'Descanso'});
    await rest.waitFor();
    assert.match(await rest.ariaSnapshot(),/button "Cerrar"/);
    assert.equal(await rest.getByRole('button',{name:'Cerrar',exact:true}).evaluate(e=>document.activeElement===e),true);
    for (const key of ['Shift+Tab','Tab','Tab','Tab','Tab','Tab','Tab','Tab','Tab','Tab']) {
      await page.keyboard.press(key);
      assert.equal(await rest.evaluate(e=>e.contains(document.activeElement)),true);
    }
    await page.keyboard.press('Escape');
    await rest.waitFor({state:'detached'});
    assert.equal(await firstSet.evaluate(e=>document.activeElement===e),true);

    await navigate('progress');
    const progress = page.getByRole('region',{name:'Estadísticas'});
    const table = progress.getByRole('table');
    await table.waitFor();
    const accessibility = await context.newCDPSession(page);
    const {nodes} = await accessibility.send('Accessibility.getFullAXTree');
    assert.ok(nodes.some(node=>!node.ignored&&node.role?.value==='table'),'table in Chromium accessibility tree');
    for (const name of ['Intervalo','Series','Volumen kg','Estado observado','Origen']) {
      assert.ok(nodes.some(node=>!node.ignored&&node.role?.value==='columnheader'&&node.name?.value===name),name);
    }
    assert.ok(nodes.some(node=>!node.ignored&&node.role?.value==='cell'),'data cell in Chromium accessibility tree');
    await accessibility.detach();
    await progress.getByText('Lista accesible de zonas declaradas',{exact:false}).waitFor();
    await progress.getByRole('img',{name:/detalle en la lista/}).first().waitFor();
    const form = progress.locator('[data-stats-form]');
    await form.getByLabel('Desde',{exact:true}).fill('2026-11-02');
    await form.getByLabel('Hasta',{exact:true}).fill('2026-11-01');
    const apply = form.getByRole('button',{name:'Aplicar y guardar preferencias'});
    await apply.focus();
    await page.keyboard.press('Enter');
    await progress.locator('[data-stats-status][role="status"]')
      .filter({hasText:'El inicio debe preceder al final.'}).waitFor();

    await navigate('health');
    const health = page.locator('#health-view');
    await health.getByRole('heading',{name:'Salud',exact:true}).waitFor();
    await health.getByRole('spinbutton',{name:/Sueño REM/}).waitFor();
    const privacy = health.getByRole('button',{name:'Privacidad',exact:true});
    await privacy.focus();
    await page.keyboard.press('Enter');
    await health.getByRole('checkbox',{name:'Frecuencia cardíaca',exact:true}).waitFor();
    assert.equal(await privacy.evaluate(e=>document.activeElement===e),true);
    await context.close();
    console.log(`Assistive tree and keyboard passed at ${width}px (${theme})`);
  }
} finally {
  await browser?.close();
  await server.close();
}
