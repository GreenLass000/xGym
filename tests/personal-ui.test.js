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

test('pending journal save preserves a newer same-owner draft after remount',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let finish;const drafts=new Map(),busy=new Map(),versions=new Map();
 const personal={attachmentLimit:10485760,list:async()=>[],saveJournalEntry:()=>new Promise(resolve=>{finish=resolve;})};const options={personal,ownerId:'alex',persistence:{},draftStore:drafts,busyStore:busy,draftVersions:versions};
 let view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();let form=root.querySelector('[data-personal-form=journal]');form.querySelector('[name=date]').value='2026-11-01';form.querySelector('[name=area]').value='A';form.querySelector('[name=text]').value='First';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));view.destroy();view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();form=root.querySelector('[data-personal-form=journal]');assert.equal(form.querySelector('[name=text]').disabled,true);form.querySelector('[name=text]').value='Newer';form.querySelector('[name=text]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));finish({id:'saved'});await tick();assert.equal(root.querySelector('[name=text]').value,'Newer');view.destroy();dom.window.close();
});

test('committed restore notifies application after personal view is unmounted',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let finish,received;
 const personal={attachmentLimit:10485760,list:async()=>[]};const persistence={previewRestore:async()=>({token:'ok',records:1}),confirmRestore:()=>new Promise(resolve=>{finish=resolve;})};
 const view=mountPersonal(root,{personal,ownerId:'alex',persistence,onRestore:state=>{received=state;}});await tick();root.querySelector('[data-personal-section=backup]').click();root.querySelector('[data-personal-restore]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();root.querySelector('[data-personal-confirm]').click();view.destroy();finish({profile:{name:'Restored'}});await tick();assert.equal(received.profile.name,'Restored');dom.window.close();
});

test('shell shows restored account data after leaving personal view during commit',async()=>{
 const {mountApp}=await import('../src/app.js');const {legacyFixture}=await import('./fixtures/legacy.js');
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');let finish;const initial=legacyFixture(),restored=structuredClone(initial);restored.profile.name='Restored';
 const personal={attachmentLimit:10485760,list:async()=>[]};const persistence={ownerId:'alex',initialState:initial,personal,originals:[],save:async()=>{},previewRestore:async()=>({token:'ok',records:1}),confirmRestore:()=>new Promise(resolve=>{finish=resolve;})};
 dom.window.scrollTo=()=>{};const app=mountApp(root,{persistence});root.querySelector('.sidebar [data-view=personal]').click();await tick();root.querySelector('[data-personal-section=backup]').click();root.querySelector('[data-personal-restore]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();root.querySelector('[data-personal-confirm]').click();root.querySelector('.sidebar [data-view=home]').click();finish(restored);await tick();assert.match(root.querySelector('.account').textContent,/Restored/);app.destroy();dom.window.close();
});
