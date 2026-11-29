import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const ffmpeg = promisify(execFile);
const directory = await mkdtemp(join(tmpdir(),'xgym-simulation-media-'));
const exercises = join(directory,'exercises');
const clips = [['a-original','purple'],['b-alternativa','blue']];
let server;
let browser;

async function recordClip(name,color) {
  await ffmpeg('ffmpeg',[
    '-nostdin','-loglevel','error','-f','lavfi','-i',`color=c=${color}:s=96x64:r=10:d=1.2`,
    '-c:v','libvpx','-threads','1',join(exercises,name+'.webm'),
  ]);
  await writeFile(join(exercises,name+'.json'),JSON.stringify({
    exerciseId:'qa-simulation',name:'Ejercicio de prueba sintético',
    description:'Figura de color generada para comprobar la reproducción.',
  }));
}

async function play(page,player) {
  await player.evaluate(async video => {
    video.muted = true;
    await video.play();
  });
  await page.waitForFunction(video => video.currentTime>0.1 && video.videoWidth===96,await player.elementHandle());
}

try {
  await mkdir(exercises);
  for (const [name,color] of clips) await recordClip(name,color);
  server = await createServer({publicDir:directory,server:{host:'127.0.0.1',port:0},logLevel:'error'});
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch({headless:true,args:['--no-sandbox']});

  for (const [width,height] of [[390,844],[1440,900]]) {
    const context = await browser.newContext({viewport:{width,height}});
    const page = await context.newPage();
    await page.goto(url);
    const link = () => page.locator('[data-view="library"]:visible').first();
    await link().click();
    const card = page.locator('[data-exercise-id="qa-simulation"]');
    const video = name => page.locator(`video[src="/exercises/${name}.webm"]`);
    const review = name => card.locator('.library-video').filter({has:video(name)});
    await card.getByText('PENDIENTE · EXCLUIDO DE NUEVOS PLANES',{exact:true}).waitFor();
    for (const [name] of clips) {
      const player = video(name);
      const section = review(name);
      await play(page,player);
      await section.getByText('Revisión manual B05',{exact:true}).click();
      await section.locator('[name="decision"]').selectOption('validated');
      await section.locator('[name="rights"]').check();
      await section.locator('[name="playback"]').check();
      await section.locator('[name="notes"]').fill('Archivo generado para este ensayo. Decodificado en Chromium.');
      await section.getByRole('button',{name:'Guardar revisión privada'}).click();
      await section.locator('[data-review-status="validated"]').waitFor();
    }
    await card.getByText('APTO PARA NUEVOS PLANES',{exact:true}).waitFor();

    await context.route('**/a-original.webm',route=>route.fulfill({status:503,body:'Offline media fixture'}));
    await page.reload();
    await link().click();
    const validated = card.locator('[data-review-status="validated"]');
    await validated.nth(1).waitFor();
    assert.equal(await validated.count(),2);
    await assert.rejects(video('a-original').evaluate(video => video.play()),/not supported|aborted|failed/i);
    await card.getByRole('button',{name:'Ir a alternativa validada'}).click();
    assert.equal(await video('b-alternativa').evaluate(video=>document.activeElement===video),true);
    await play(page,video('b-alternativa'));
    if (width===1440) {
      await copyFile(join(exercises,'b-alternativa.webm'),join(exercises,'a-original.webm'));
      await page.getByRole('button',{name:'Actualizar',exact:true}).click();
      await review('a-original').locator('[data-review-status="pending"]').waitFor();
      await review('b-alternativa').locator('[data-review-status="validated"]').waitFor();
      console.log('Media: replacing clip bytes invalidated only the changed review');
    }
    await context.close();
    console.log(`Media: review, decoding, persistence and 503 fallback passed at ${width}px`);
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(directory,{recursive:true,force:true});
}
