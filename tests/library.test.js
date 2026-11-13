import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanLibrary } from '../scripts/library.js';

test('library pairs nested videos with JSON and retains missing or broken records', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'xgym-library-'));
  try {
    await mkdir(join(dir, 'piernas'));
    await writeFile(join(dir, 'piernas/abc.mp4'), 'fixture');
    await writeFile(join(dir, 'piernas/abc.json'), JSON.stringify({nombre:'Sentadilla', etiquetas:['piernas','fuerza']}));
    await writeFile(join(dir, 'solo.webm'), 'fixture');
    await writeFile(join(dir, 'bad.mp4'), 'fixture');
    await writeFile(join(dir, 'bad.json'), '{');
    const entries = await scanLibrary(dir);
    assert.equal(entries.length, 3);
    const ex = entries.find(e => e.id === 'piernas/abc');
    assert.equal(ex.metadata.nombre, 'Sentadilla');
    assert.equal(ex.url, '/exercises/piernas/abc.mp4');
    assert.match(entries.find(e => e.id === 'solo').issue, /ficha/);
    assert.match(entries.find(e => e.id === 'bad').issue, /JSON/);
    assert.deepEqual(await scanLibrary(join(dir, 'absent')), []);
  } finally { await rm(dir, {recursive:true, force:true}); }
});

import { JSDOM } from 'jsdom';
import { mountLibrary, libraryRecords } from '../src/library.js';

test('JSON tag groups are preserved and library searches, filters and shows metadata safely', async () => {
  const entries = [
    {id:'one',filename:'one.mp4',url:'/exercises/one.mp4',metadata:{nombre:'Sentadilla',descripcion:'Movimiento controlado',etiquetas:{objetivo:['fuerza'],zona:['piernas','<img src=x>']}},issue:null},
    {id:'two',filename:'two.webm',url:'/exercises/two.webm',metadata:{name:'Press',tags:['fuerza','brazos']},issue:null},
  ];
  assert.deepEqual(libraryRecords(entries)[0].tags,['fuerza','piernas','<img src=x>']);
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ok:true,json:async()=>entries});
  const dom = new JSDOM('<section id="library"></section>');
  try {
    const container=dom.window.document.querySelector('section');
    mountLibrary(container);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(container.querySelectorAll('video').length,2);
    assert.equal(container.querySelector('video').getAttribute('preload'),'none');
    assert.equal(container.querySelector('img'),null);
    assert.match(container.querySelector('pre').textContent,/Movimiento controlado/);
    const search=container.querySelector('input');
    search.value='sentadilla controlado';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    assert.equal(container.querySelectorAll('video').length,1);
    search.value='';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    container.querySelector('[data-library-tag="piernas"]').click();
    assert.equal(container.querySelectorAll('video').length,1);
    assert.match(container.querySelector('[role="status"]').textContent,/1 de 2/);
    search.value='inexistente';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    assert.equal(container.querySelectorAll('video').length,0);
    container.querySelector('[data-library-clear]').click();
    assert.equal(container.querySelectorAll('video').length,2);
  } finally { globalThis.fetch=previous;dom.window.close(); }
});

test('failed library requests show an error and can be retried to an honest empty state', async () => {
  const previous=globalThis.fetch;
  const dom=new JSDOM('<section></section>');
  let fails=true;
  globalThis.fetch=async()=>{if(fails)throw new Error('offline');return {ok:true,json:async()=>[]};};
  try {
    const container=dom.window.document.querySelector('section');mountLibrary(container);
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(container.querySelector('[role="alert"]'));
    fails=false;container.querySelector('[data-library-refresh]').click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(container.querySelector('[role="alert"]'),null);
    assert.match(container.textContent,/Todavía no hay vídeos/);
    assert.equal(container.querySelectorAll('video').length,0);
  } finally {globalThis.fetch=previous;dom.window.close();}
});
