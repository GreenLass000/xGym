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

test('recursive scanner gives different asset identities to two extensions and retains orphan cards',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'xgym-identity-'));
 try{
  await writeFile(join(dir,'same.mp4'),'synthetic');await writeFile(join(dir,'same.webm'),'synthetic');
  await writeFile(join(dir,'same.json'),JSON.stringify({exerciseId:'explicit',name:'Same'}));
  await writeFile(join(dir,'orphan.json'),JSON.stringify({exerciseId:'without-video',name:'Sin vídeo'}));
  const entries=await scanLibrary(dir);
  assert.equal(entries.length,3);assert.equal(new Set(entries.map(e=>e.sourceKey)).size,3);
  assert.equal(entries.find(e=>e.filename==='orphan.json').url,null);
  assert.match(entries.find(e=>e.filename==='orphan.json').issue,/vídeo/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

import {createLibraryService} from '../src/exercises/collections.js';
import {validateRecord} from '../src/domain/model.js';
test('B05 manual review, private favorites and collections expose honest state and validated playback alternative',async()=>{
 const rows=new Map(),ownerId='local:ui';
 const repository={async list(owner,collection){return [...rows.entries()].filter(([key,value])=>key.startsWith(collection+'/')&&value.ownerId===owner).map(([,value])=>structuredClone(value));},async save(owner,collection,value,{expectedRevision}){const key=collection+'/'+value.id;if((rows.get(key)?.revision??0)!==expectedRevision)throw new Error('Revision conflict');const saved=validateRecord(collection,{...value,revision:expectedRevision+1});rows.set(key,saved);return structuredClone(saved);}};
 const service=createLibraryService({repository,ownerId,now:()=> '2026-11-14T10:00:00.000Z'});
 const entries=[{id:'one',sourceKey:'local:/exercises/one.mp4',filename:'one.mp4',url:'/exercises/one.mp4',metadata:{exerciseId:'squat',name:'Sentadilla',execution:['Baja con control'],precautions:['Sin dolor']}},{id:'two',sourceKey:'local:/exercises/two.webm',filename:'two.webm',url:'/exercises/two.webm',metadata:{exerciseId:'squat',name:'Sentadilla'}}];
 const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
 const mounted=mountLibrary(container,{library:service,fetch:async()=>({ok:true,json:async()=>entries})});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  await tick();assert.match(container.textContent,/Pendiente/);assert.match(container.textContent,/Baja con control/);assert.match(container.textContent,/public\/exercises/);
  const form=container.querySelector('[data-review-video]');assert.ok(form,'manual B05 review is accessible');
  form.elements.decision.value='validated';form.elements.rights.checked=true;form.elements.playback.checked=true;form.elements.notes.value='Fixture sintético revisado';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  await tick();assert.match(container.textContent,/Validado/);
  container.querySelector('[data-library-favorite]').click();await tick();
  assert.equal(container.querySelector('[data-library-favorite]').getAttribute('aria-pressed'),'true');
  const collection=container.querySelector('[data-collection-form]');collection.elements.name.value='Piernas';collection.querySelector('option[value="squat"]').selected=true;
  collection.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
  assert.ok((await service.load(entries)).collections.some(c=>c.name==='Piernas'&&c.exerciseIds.includes('squat')));
  const second=container.querySelectorAll('video')[1];second.dispatchEvent(new dom.window.Event('error'));
  assert.equal(second.nextElementSibling.hidden,false);assert.ok(second.nextElementSibling.querySelector('[data-library-alternative]'));
  second.nextElementSibling.querySelector('button').click();assert.equal(second.getAttribute('src'),'/exercises/two.webm','failed source stays distinct from its validated alternative');assert.equal(dom.window.document.activeElement.getAttribute('src'),'/exercises/one.mp4');
 }finally{mounted.destroy();dom.window.close();}
});

test('library keeps broken/no-video cards and unsafe candidates visible without loading an unauthorized URL',async()=>{
 const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
 const mounted=mountLibrary(container,{fetch:async()=>({ok:true,json:async()=>[
  {id:'broken',filename:'bad.mp4',url:'/exercises/bad.mp4',metadata:null,issue:'Ficha JSON no válida'},
  {id:'unsafe',filename:'unsafe.mp4',url:'javascript:alert(1)',metadata:{name:'Unsafe',exerciseId:'unsafe'}},
  {id:'no-video',filename:'card.json',url:null,metadata:{name:'Solo ficha',exerciseId:'solo'},issue:'Sin vídeo disponible'},
 ]})});
 try{await new Promise(r=>setImmediate(r));assert.equal(container.querySelectorAll('.library-card').length,3);assert.match(container.textContent,/Solo ficha/);assert.match(container.textContent,/URL no autorizada/);assert.equal(container.querySelector('[src^="javascript:"]'),null);}
 finally{mounted.destroy();dom.window.close();}
});

test('Vite build indexes its resolved public directory and never treats JSON review flags as evidence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'xgym-build-'));
 try{
  await mkdir(join(dir,'exercises'));await writeFile(join(dir,'exercises/clip.mp4'),'synthetic');await writeFile(join(dir,'exercises/clip.json'),JSON.stringify({exerciseId:'build-id',reviewStatus:'validated'}));
  const config=(await import('../vite.config.js')).default;const plugin=config.plugins.find(p=>p.name==='xgym-video-library');
  plugin.configResolved?.({publicDir:dir});let asset;
  await plugin.generateBundle.call({emitFile:value=>{asset=value;}});
  const entries=JSON.parse(asset.source);assert.equal(entries.length,1);assert.equal(entries[0].metadata.exerciseId,'build-id');
  assert.equal(entries[0].reviewStatus,undefined);assert.equal(typeof entries[0].contentHash,'string');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('an owner identity without working private storage cannot imply saved reviews or enable collection writes',async()=>{
 const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
 const library=createLibraryService({ownerId:'local:unavailable'});
 const mounted=mountLibrary(container,{library,fetch:async()=>({ok:true,json:async()=>[{id:'a',filename:'a.mp4',url:'/exercises/a.mp4',metadata:{exerciseId:'a'}}]})});
 try{await new Promise(r=>setImmediate(r));assert.equal(container.querySelector('[data-library-favorite]').disabled,true);assert.match(container.querySelector('.library-collections').textContent,/no disponible/);}
 finally{mounted.destroy();dom.window.close();}
});
