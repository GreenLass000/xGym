import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createShell} from '../src/views/shell.js';
import {defaultLayout,validateLayout} from '../src/navigation.js';

function harness({fetcher,searchAll}={}) {
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');
 const state={profile:{name:'Test'},week:[],navigation:{layout:defaultLayout(),theme:'light'}};
 const notices=[];let shell;
 const persistence={ownerId:'owner',navigation:{saveLayout:async(_,l)=>({layout:validateLayout(l),theme:'light'}),searchAll:searchAll??(async()=>[])},library:{load:async()=>{}},workouts:{currentState:()=>state}};
 const render=()=>{root.innerHTML=`<nav>${shell.tabs.map(t=>`<button>${t}</button>`).join('')}</nav>${shell.view(root.dataset.view??'settings')}`};
 shell=createShell({root,persistence,fetcher,now:()=>Date.now(),timeZone:'UTC',getState:()=>state,onState:()=>{},render,navigate:()=>{},notice:m=>notices.push(m)});render();
 return {dom,root,shell,notices,render};
}
const flush=()=>new Promise(r=>setTimeout(r,0));
test('invalid favorite draft and widget reorder do not change live navigation',async()=>{
 const h=harness();const checked=[...h.root.querySelectorAll('[name=tab]:checked')];checked.slice(0,3).forEach(i=>i.checked=false);
 h.root.querySelector('[data-widget-move][data-direction="1"]').click();
 assert.equal(h.root.querySelectorAll('nav button').length,5);
 assert.equal(h.root.querySelectorAll('[name=tab]:checked').length,2);
 h.root.querySelector('[data-layout-form]').requestSubmit();await flush();
 assert.equal(h.root.querySelectorAll('nav button').length,5);assert.equal(h.root.querySelectorAll('[name=tab]:checked').length,2);
 h.shell.destroy();h.dom.window.close();
});
test('catalogue failure replaces previous results with current healthy local results',async()=>{
 let fail=false;const h=harness({fetcher:async()=>({ok:!fail,json:async()=>[]}),searchAll:async(_,q)=>q==='first'?[{kind:'exercise',id:'stale',label:'Stale'}]:[{kind:'history',id:'local',label:'Local record'}]});
 h.root.dataset.view='more';h.render();let input=h.root.querySelector('[name=query]');input.value='first';input.form.requestSubmit();await flush();assert.match(h.root.textContent,/Stale/);
 fail=true;input=h.root.querySelector('[name=query]');input.value='second';input.form.requestSubmit();await flush();
 assert.match(h.root.textContent,/Local record/);assert.doesNotMatch(h.root.textContent,/Stale/);assert.match(h.root.textContent,/biblioteca/i);
 h.shell.destroy();h.dom.window.close();
});

test('failed worker installation preserves an existing active cache',async()=>{
 const {readFile}=await import('node:fs/promises');const vm=await import('node:vm');
 const source=(await readFile(new URL('../public/sw.js',import.meta.url),'utf8')).replace('/* XGYM_PRECACHE */ null',JSON.stringify({version:'same',urls:['/','/favicon.svg']}));
 const handlers={};let deleted=false,install;
 const cache={addAll:async()=>{throw Error('503')}};
 vm.runInNewContext(source,{self:{addEventListener:(name,fn)=>handlers[name]=fn},caches:{open:async()=>cache,delete:async()=>{deleted=true}},Request:class{}});
 handlers.install({waitUntil:p=>install=p});await assert.rejects(install,/503/);assert.equal(deleted,false);
});
test('layout rejects inherited widget names',()=>{const layout=defaultLayout();layout.widgets[0].id='toString';assert.throws(()=>validateLayout(layout));});
test('a pending new search does not display results of the previous query',async()=>{
 let release;const h=harness({fetcher:async()=>({ok:true,json:async()=>[]}),searchAll:async(_,q)=>q==='first'?[{kind:'history',id:'old',label:'Old result'}]:await new Promise(r=>{release=r;})});
 h.root.dataset.view='more';h.render();let input=h.root.querySelector('[name=query]');input.value='first';input.form.requestSubmit();await flush();assert.match(h.root.textContent,/Old result/);
 input=h.root.querySelector('[name=query]');input.value='second';input.form.requestSubmit();await flush();assert.doesNotMatch(h.root.textContent,/Old result/);release([]);await flush();h.shell.destroy();h.dom.window.close();
});
test('layout rejects non-string widget ids that coerce to known names',()=>{const layout=defaultLayout();layout.widgets[0].id=['today'];layout.widgets[1].id='today';assert.throws(()=>validateLayout(layout));});

test('update activation checks drafts and flush failures before activating',async()=>{
 const dom=new JSDOM('<div id="app"><button data-shell-action="activate-update">Update</button></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');
 let dirty=true,fail=false,activated=0,flushed=0;const notices=[];
 const shell=createShell({root,persistence:{navigation:{readSessions:async()=>[]},flush:async()=>{flushed++;if(fail)throw Error('disk');}},now:()=>Date.now(),timeZone:'UTC',getState:()=>({week:[],navigation:{layout:defaultLayout(),theme:'light'}}),render:()=>{},notice:m=>notices.push(m),hasUnsavedChanges:()=>dirty,offline:{subscribe:()=>()=>{},activateUpdate:async()=>{activated++;}}});
 const click=async()=>{root.querySelector('button').click();await flush();};
 await click();assert.equal(activated,0);
 dirty=false;fail=true;await click();assert.equal(activated,0);assert.ok(flushed);
 fail=false;await click();assert.equal(activated,1);
 shell.destroy();dom.window.close();
});

test('controller change checks late changes synchronously and destroy suppresses callbacks',async()=>{
 const {createOfflineCache}=await import('../src/offline/cache.js');
 const sw=new EventTarget(),registration=new EventTarget();let reloads=0,blocked=0,dirty=false,release;
 class Channel{constructor(){this.port1={close(){}};this.port2={channel:this};}}
 const win={MessageChannel:Channel,setTimeout,clearTimeout,addEventListener(){},removeEventListener(){},location:{reload(){reloads++;}}};
 registration.waiting={postMessage(_msg,ports){queueMicrotask(()=>ports[0].channel.port1.onmessage({data:{accepted:true}}));}};
 sw.register=async()=>registration;sw.ready=new Promise(()=>{});sw.controller=null;
 const cache=createOfflineCache({navigator:{serviceWorker:sw},window:win});await cache.start();
 await cache.activateUpdate({safe:true,prepareReload:()=>new Promise(r=>{release=r;}),validateReload:()=>{if(dirty)throw Error('dirty');},onReloadBlocked:()=>blocked++});
 sw.dispatchEvent(new Event('controllerchange'));dirty=true;release();await flush();assert.equal(reloads,0);assert.equal(blocked,1);
 dirty=false;await cache.activateUpdate({safe:true,prepareReload:()=>new Promise(r=>{release=r;}),onReloadBlocked:()=>blocked++});sw.dispatchEvent(new Event('controllerchange'));cache.destroy();release();await flush();assert.equal(reloads,0);assert.equal(blocked,1);
});

test('update flushes writes queued while sessions are loading and ignores a destroyed shell',async()=>{
 const dom=new JSDOM('<div id="app"><button data-shell-action="activate-update">Update</button></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');let release,queued=false,flushed=false,activated=0;const notices=[];
 const shell=createShell({root,persistence:{navigation:{readSessions:()=>new Promise(r=>{release=r;})},flush:async()=>{if(queued)flushed=true;}},now:()=>Date.now(),timeZone:'UTC',getState:()=>({week:[],navigation:{layout:defaultLayout(),theme:'light'}}),render:()=>{},notice:m=>notices.push(m),offline:{subscribe:()=>()=>{},activateUpdate:async()=>{activated++;}}});
 root.querySelector('button').click();await Promise.resolve();queued=true;release([]);await flush();assert.equal(flushed,true);assert.equal(activated,1);
 root.querySelector('button').click();await Promise.resolve();shell.destroy();release([]);await flush();assert.equal(activated,1);assert.deepEqual(notices,[]);dom.window.close();
});

test('update does not lose a failed queued write when reading sessions recovers the queue',async()=>{
 const dom=new JSDOM('<div id="app"><button data-shell-action="activate-update">Update</button></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');let pending=Promise.reject(Error('write failed')),activated=0;pending.catch(()=>{});const notices=[];
 const shell=createShell({root,persistence:{navigation:{readSessions:()=>{pending=pending.catch(()=>{}).then(()=>[]);return pending;}},flush:async()=>{await pending;}},now:()=>Date.now(),timeZone:'UTC',getState:()=>({week:[],navigation:{layout:defaultLayout(),theme:'light'}}),render:()=>{},notice:m=>notices.push(m),offline:{subscribe:()=>()=>{},activateUpdate:async()=>{activated++;}}});
 root.querySelector('button').click();await flush();assert.equal(activated,0);assert.match(notices.join(' '),/write failed/);shell.destroy();dom.window.close();
});
