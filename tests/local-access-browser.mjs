import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {legacyFixture} from './fixtures/legacy.js';

const port = 4187;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [
 'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], {stdio:['ignore','pipe','pipe']});
const legacyRaw = JSON.stringify(legacyFixture());
const passwordA = 'Synthetic-password-A';
const passwordB = 'Synthetic-password-B';
let browser;

async function register(page, name, password) {
 await page.getByLabel('Nombre de cuenta').fill(name);
 await page.getByLabel('Contraseña',{exact:true}).fill(password);
 await page.getByLabel('Repite la contraseña').fill(password);
 await page.getByRole('button',{name:'Crear cuenta',exact:true}).click();
 await page.getByRole('button',{name:'Bloquear cuenta'}).waitFor();
}

async function enter(page, name, password) {
 await page.getByLabel('Nombre de cuenta').selectOption({label:name});
 await page.getByLabel('Contraseña',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
}

async function editProfile(page, name) {
 await page.locator('.shell-toolbar [data-view="more"]').click();
 await page.locator('.destination-grid [data-view="profile"]').click();
 await page.getByLabel('¿Cómo te llamas?').fill(name);
 await page.getByRole('button',{name:'Guardar preferencias'}).click();
}

async function openSleep(page) {
 await page.locator('.shell-toolbar [data-view="more"]').click();
 await page.locator('.destination-grid [data-view="health"]').click();
 const form = page.locator('[data-health-form="sleep"]');
 await form.waitFor();
 return form;
}

try {
 await new Promise((resolve,reject) => {
  const timeout = setTimeout(() => reject(new Error('Preview did not start')),15000);
  server.once('error',reject);
  server.once('exit',code => reject(new Error(`Preview exited with status ${code}`)));
  server.stderr.on('data',chunk => process.stderr.write(chunk));
  server.stdout.on('data',chunk => {
   if (String(chunk).includes('http://')) {
    clearTimeout(timeout);
    resolve();
   }
  });
 });

 const executablePath = process.env.CHROME_PATH || ['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
 browser = await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});
 const context = await browser.newContext({viewport:{width:390,height:844}});
 await context.addInitScript(raw => {
  if (!localStorage.getItem('xgym-prototype-v1')) localStorage.setItem('xgym-prototype-v1',raw);
 },legacyRaw);
 const page = await context.newPage();
 const errors = [];
 page.on('pageerror',error => errors.push(error.message));
 await page.goto(origin);

 await page.getByRole('heading',{name:'Hola, Synthetic.'}).waitFor();
 await page.locator('[data-offline-ready="true"]').waitFor();
 await page.getByRole('button',{name:'Cuentas locales',exact:true}).click();
 await page.getByRole('heading',{name:'Cuentas locales'}).waitFor();
 await register(page,'Cuenta A',passwordA);
 await page.getByRole('heading',{name:'Hola, Cuenta A.'}).waitFor();
 assert.doesNotMatch(await page.locator('#app').textContent(),/Hola, Synthetic\./);
 const sleep = await openSleep(page);
 await sleep.locator('[name="date"]').fill('2026-10-17');
 await sleep.locator('[name="totalMinutes"]').fill('397');
 await sleep.locator('button[type="submit"]').click();
 await page.locator('#health-view article time[datetime="2026-10-17"]').waitFor();
 await editProfile(page,'Perfil privado A');
 const draft = await openSleep(page);
 await draft.locator('[name="date"]').fill('2026-10-18');
 await draft.locator('[name="totalMinutes"]').fill('418');
 await page.locator('.shell-toolbar [data-view="more"]').click();
 await page.locator('.destination-grid [data-view="settings"]').click();
 await page.getByRole('button',{name:'Bloquear cuenta'}).click();
 await page.locator('[data-discard-local-changes]').waitFor();
 const recoveredDraft = await openSleep(page);
 assert.equal(await recoveredDraft.locator('[name="date"]').inputValue(),'2026-10-18');
 assert.equal(await recoveredDraft.locator('[name="totalMinutes"]').inputValue(),'418');
 await page.getByRole('button',{name:'Bloquear sin guardar'}).click();
 await page.getByRole('heading',{name:'Cuentas locales'}).waitFor();
 assert.doesNotMatch(await page.locator('#app').textContent(),/Perfil privado A/);

 await page.getByRole('button',{name:'Crear cuenta local'}).click();
 await register(page,'Cuenta B',passwordB);
 assert.doesNotMatch(await page.locator('#app').textContent(),/Perfil privado A/);
 const otherAccountForm = await openSleep(page);
 assert.equal(await otherAccountForm.locator('[name="totalMinutes"]').inputValue(),'');
 assert.equal(await page.locator('#health-view article time[datetime="2026-10-17"]').count(),0);
 await editProfile(page,'Perfil privado B');
 await page.locator('[data-save-status="confirmed"]:visible').first().waitFor();

 await page.reload();
 await page.getByRole('heading',{name:'Cuentas locales'}).waitFor();
 assert.doesNotMatch(await page.locator('#app').textContent(),/Perfil privado [AB]/);
 assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
 await enter(page,'Cuenta A','incorrecta');
 const alert = page.getByRole('alert');
 await alert.waitFor();
 assert.match(await alert.textContent(),/contraseña incorrectos/);
 assert.equal(await page.getByLabel('Contraseña',{exact:true}).inputValue(),'');

 await context.setOffline(true);
 await page.reload();
 await enter(page,'Cuenta A',passwordA);
 await page.getByRole('heading',{name:'Hola, Perfil privado A.'}).waitFor();
 assert.doesNotMatch(await page.locator('#app').textContent(),/Perfil privado B/);
 await openSleep(page);
 await page.locator('#health-view article time[datetime="2026-10-17"]').waitFor();

 const secondTab=await context.newPage();
 await secondTab.goto(origin);
 await enter(secondTab,'Cuenta A',passwordA);
 await secondTab.getByRole('heading',{name:'Hola, Perfil privado A.'}).waitFor();
 await editProfile(secondTab,'Perfil guardado en segunda pestaña');
 await secondTab.locator('[data-save-status="confirmed"]:visible').first().waitFor();
 await secondTab.close();

 await editProfile(page,'Perfil aún sin guardar');
 await page.getByRole('button',{name:'Bloquear cuenta'}).click();
 await page.locator('[data-discard-local-changes]').waitFor();
 assert.equal(await page.getByLabel('¿Cómo te llamas?').inputValue(),'Perfil aún sin guardar');
 await page.getByRole('button',{name:'Bloquear sin guardar'}).click();
 await enter(page,'Cuenta B',passwordB);
 await page.getByRole('heading',{name:'Hola, Perfil privado B.'}).waitFor();
 assert.doesNotMatch(await page.locator('#app').textContent(),/Perfil privado A/);

 await page.getByRole('button',{name:'Bloquear cuenta'}).click();
 await page.getByRole('button',{name:'Abrir espacio del dispositivo'}).click();
 await page.getByRole('heading',{name:'Hola, Synthetic.'}).waitFor();
 assert.equal(await page.evaluate(() => localStorage.getItem('xgym-prototype-v1')),legacyRaw);
 const webStorage = await page.evaluate(() =>
  [localStorage,sessionStorage].flatMap(storage => Object.values(storage)).join('\n'));
 assert.ok(!webStorage.includes(passwordA) && !webStorage.includes(passwordB),'credentials remain outside Web Storage');
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('Local accounts: device migration, two isolated profiles, lock on reload and offline switching passed.');
} finally {
 await browser?.close();
 server.kill();
}
