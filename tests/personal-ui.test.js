import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountPersonal} from '../src/views/personal.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
test('initial personal read failure shows a retry that can recover',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let attempts=0;
 const personal={attachmentLimit:10485760,list:async()=>{if(!attempts++)throw new Error('offline');return [];}};
 const view=mountPersonal(root,{personal,ownerId:'alex',persistence:{}});await tick();assert.match(root.textContent,/offline/);root.querySelector('[data-personal-retry]').click();await tick();assert.ok(root.querySelector('[data-personal-section=overview]'));view.destroy();dom.window.close();
});
test('a stale asynchronous restore preview cannot show a confirmation',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let finish;
 const personal={attachmentLimit:10485760,list:async()=>[]};const persistence={previewRestore:()=>new Promise(resolve=>{finish=resolve;})};
 const view=mountPersonal(root,{personal,ownerId:'alex',persistence});await tick();root.querySelector('[data-personal-section=backup]').click();const form=root.querySelector('[data-personal-restore]');form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));root.querySelector('[data-personal-restore] input').dispatchEvent(new dom.window.Event('change',{bubbles:true}));finish({token:'old',records:1});await tick();assert.equal(root.querySelector('[data-personal-confirm]'),null);view.destroy();dom.window.close();
});

test('deleting another record preserves the unsaved journal draft',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let removed=false;
 const record={id:'old',kind:'journal',ownerId:'alex',date:'2026-11-01',text:'Saved',updatedAt:'2026-11-01T00:00:00.000Z'};const personal={attachmentLimit:10485760,list:async()=>[{...record,...(removed?{deletedAt:'2026-11-02T00:00:00.000Z'}:{})}],setDeleted:async()=>{removed=true;}};
 const view=mountPersonal(root,{personal,ownerId:'alex',persistence:{}});await tick();root.querySelector('[data-personal-section=journal]').click();root.querySelector('[name=text]').value='Unfinished';root.querySelector('[data-personal-delete]').click();await tick();assert.equal(root.querySelector('[name=text]').value,'Unfinished');view.destroy();dom.window.close();
});
