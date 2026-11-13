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

test('destroyed connected library ignores pending data and releases its controls', async () => {
  const dom = new JSDOM('<section></section>');
  const container=dom.window.document.querySelector('section');
  let resolve, calls=0, signal;
  const mounted=mountLibrary(container,{fetch:(_url,options)=>{
    calls++;signal=options.signal;
    return new Promise(r=>{resolve=r;});
  }});
  try {
    const before=container.innerHTML;
    assert.equal(container.isConnected,true);
    mounted.destroy();mounted.destroy();
    assert.equal(signal.aborted,true);
    container.querySelector('[data-library-refresh]').click();
    const search=container.querySelector('input');search.value='ignored';
    search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    const filter=container.querySelector('select');filter.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    assert.equal(calls,1);
    resolve({ok:true,json:async()=>[{id:'late',url:'/exercises/late.mp4',filename:'late.mp4',metadata:{name:'Late'}}]});
    await new Promise(r=>setImmediate(r));
    assert.equal(container.innerHTML,before);
  } finally {dom.window.close();}
});

test('destroy pauses active playback and releases media capture handlers', async () => {
  const dom=new JSDOM('<section></section>');
  const container=dom.window.document.querySelector('section');
  const mounted=mountLibrary(container,{fetch:async()=>({ok:true,json:async()=>[
    {id:'one',filename:'one.mp4',url:'/exercises/one.mp4',metadata:{}},
    {id:'two',filename:'two.mp4',url:'/exercises/two.mp4',metadata:{}},
  ]})});
  try {
    await new Promise(r=>setImmediate(r));
    const [one,two]=container.querySelectorAll('video');
    let onePaused=false,twoPaused=false,pauses=0;
    Object.defineProperty(one,'paused',{get:()=>onePaused});
    Object.defineProperty(two,'paused',{get:()=>twoPaused});
    one.pause=()=>{onePaused=true;pauses++;};two.pause=()=>{twoPaused=true;};
    one.dispatchEvent(new dom.window.Event('play'));
    assert.equal(twoPaused,true,'only one preview plays at a time');
    one.dispatchEvent(new dom.window.Event('error'));
    assert.equal(one.nextElementSibling.hidden,false);
    mounted.destroy();
    assert.equal(onePaused,true);assert.equal(pauses,1);
    onePaused=false;twoPaused=false;one.nextElementSibling.hidden=true;
    two.dispatchEvent(new dom.window.Event('play'));
    one.dispatchEvent(new dom.window.Event('error'));
    assert.equal(onePaused,false,'destroyed media listeners cannot pause another player');
    assert.equal(one.nextElementSibling.hidden,true,'destroyed error handlers cannot edit the view');
  } finally {mounted.destroy();dom.window.close();}
});
