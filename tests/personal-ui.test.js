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

for(const succeeds of [true,false])test(`settled ${succeeds?'successful':'failed'} save reconciles a replacement personal root`,async()=>{
 const dom=new JSDOM('<main><div id="first"></div></main>',{url:'https://xgym.test'}),doc=dom.window.document;let resolve,reject,view,saved=false;
 const drafts=new Map(),busy=new Map(),versions=new Map();const personal={attachmentLimit:10485760,list:async()=>saved?[{id:'saved',kind:'journal',ownerId:'alex',date:'2026-11-01',text:'Saved',updatedAt:'2026-11-01T00:00:00.000Z'}]:[],saveJournalEntry:()=>new Promise((yes,no)=>{resolve=yes;reject=no;})};
 const options={personal,ownerId:'alex',persistence:{},draftStore:drafts,busyStore:busy,draftVersions:versions,onWriteSettled:result=>view?.settle(result)};
 let root=doc.querySelector('#first');view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();const form=root.querySelector('[data-personal-form=journal]');form.querySelector('[name=date]').value='2026-11-01';form.querySelector('[name=area]').value='A';form.querySelector('[name=text]').value='Saved';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
 view.destroy();const replacement=doc.createElement('div');root.replaceWith(replacement);root=replacement;view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();assert.equal(root.querySelector('[name=text]').disabled,true);
 if(succeeds){saved=true;resolve({id:'saved'});}else reject(new Error('quota'));await tick();await tick();assert.equal(root.querySelector('[name=text]').disabled,false);if(succeeds)assert.match(root.textContent,/Saved/);else{assert.equal(root.querySelector('[name=text]').value,'Saved');assert.match(root.querySelector('[role=status]').textContent,/quota/);}view.destroy();dom.window.close();
});

test('restore from an unmounted personal view refreshes shell favorites, theme and home sessions',async()=>{
 const {mountApp}=await import('../src/app.js');const {legacyFixture}=await import('./fixtures/legacy.js');const {defaultLayout}=await import('../src/navigation.js');
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');dom.window.scrollTo=()=>{};let finish,restored=false,reads=0;const initial=legacyFixture();
 const updated=structuredClone(initial);updated.profile.name='Restored';const layout=defaultLayout();layout.tabs=['personal','home','week','library','progress'];
 const navigation={readSessions:async()=>{reads++;return restored?[{id:'today',date:'2026-11-12',status:'scheduled',title:'Restored session',origin:'local',planRevision:1,setIds:[]}]:[];},load:async()=>({layout:restored?layout:defaultLayout(),theme:restored?'dark':'light'})};
 const persistence={ownerId:'alex',initialState:initial,personal:{attachmentLimit:10485760,list:async()=>[]},navigation,originals:[],save:async()=>{},previewRestore:async()=>({token:'ok',records:1}),confirmRestore:()=>new Promise(resolve=>{finish=()=>{restored=true;resolve(updated);};})};
 const app=mountApp(root,{persistence,now:()=>Date.parse('2026-11-12T12:00:00Z'),timeZone:'UTC'});await tick();root.querySelector('.sidebar [data-view=personal]').click();await tick();root.querySelector('[data-personal-section=backup]').click();root.querySelector('[data-personal-restore]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();root.querySelector('[data-personal-confirm]').click();root.querySelector('.sidebar [data-view=home]').click();const before=reads;finish();await tick();await tick();assert.ok(reads>before);assert.equal(dom.window.document.documentElement.dataset.theme,'dark');assert.ok(root.querySelector('[data-favorite-tabs] [data-view=personal]'));assert.match(root.textContent,/Restored session/);assert.match(root.textContent,/Copia restaurada/);app.destroy();dom.window.close();
});

test('a newer draft remains intact if its replacement view navigates away before save settles',async()=>{
 const dom=new JSDOM('<main><div id="first"></div></main>',{url:'https://xgym.test'}),doc=dom.window.document;let resolve,view;const drafts=new Map(),busy=new Map(),versions=new Map();
 const personal={attachmentLimit:10485760,list:async()=>[],saveJournalEntry:()=>new Promise(yes=>{resolve=yes;})};const options={personal,ownerId:'alex',persistence:{},draftStore:drafts,busyStore:busy,draftVersions:versions,onWriteSettled:result=>view?.settle(result)};
 let root=doc.querySelector('#first');view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();let form=root.querySelector('[data-personal-form=journal]');form.querySelector('[name=date]').value='2026-11-01';form.querySelector('[name=area]').value='A';form.querySelector('[name=text]').value='First';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));view.destroy();const replacement=doc.createElement('div');root.replaceWith(replacement);root=replacement;view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();root.querySelector('[name=text]').value='Newer';root.querySelector('[name=text]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));root.querySelector('[data-personal-section=overview]').click();resolve({id:'saved'});await tick();await tick();root.querySelector('[data-personal-section=journal]').click();assert.equal(root.querySelector('[name=text]').value,'Newer');view.destroy();dom.window.close();
});

test('settled edit on a replacement root can reopen the saved journal values',async()=>{
 const dom=new JSDOM('<main><div id="first"></div></main>',{url:'https://xgym.test'}),doc=dom.window.document;dom.window.HTMLElement.prototype.scrollIntoView=()=>{};let resolve,view;const drafts=new Map(),busy=new Map(),versions=new Map();let saved='Before';
 const personal={attachmentLimit:10485760,list:async()=>[{id:'entry',kind:'journal',ownerId:'alex',date:'2026-11-01',text:saved,area:'A',learning:'Learned',updatedAt:'2026-11-01T00:00:00.000Z'}],saveJournalEntry:()=>new Promise(yes=>{resolve=()=>{saved='After';yes({id:'entry'});};})};const options={personal,ownerId:'alex',persistence:{},draftStore:drafts,busyStore:busy,draftVersions:versions,onWriteSettled:result=>view?.settle(result)};
 let root=doc.querySelector('#first');view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();root.querySelector('[data-personal-edit]').click();root.querySelector('[name=text]').value='After';root.querySelector('[name=text]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));root.querySelector('[data-personal-form=journal]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
 view.destroy();const replacement=doc.createElement('div');root.replaceWith(replacement);root=replacement;view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();root.querySelector('[data-personal-edit]').click();assert.equal(root.querySelector('[name=text]').disabled,true);resolve();await tick();await tick();root.querySelector('[data-personal-edit]').click();assert.equal(root.querySelector('[name=text]').value,'After');assert.equal(root.querySelector('[name=learning]').value,'Learned');view.destroy();dom.window.close();
});

test('committed personal restore without a projection blocks saving and reports recovery',async()=>{
 const {mountApp}=await import('../src/app.js');const {legacyFixture}=await import('./fixtures/legacy.js');const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#root');dom.window.scrollTo=()=>{};let saves=0;
 const persistence={ownerId:'alex',initialState:legacyFixture(),personal:{attachmentLimit:10485760,list:async()=>[]},originals:[],save:async()=>{saves++;},previewRestore:async()=>({token:'ok',records:0}),confirmRestore:async()=>null};
 const app=mountApp(root,{persistence});await tick();root.querySelector('.sidebar [data-view=personal]').click();await tick();root.querySelector('[data-personal-section=backup]').click();root.querySelector('[data-personal-restore]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();root.querySelector('[data-personal-confirm]').click();await tick();await tick();const before=saves;assert.match(root.textContent,/restauró, pero no se pudo mostrar/i);assert.equal(root.querySelector('[data-save-status=error]')!==null,true);root.querySelector('#profile-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();assert.equal(saves,before);app.destroy();dom.window.close();
});

test('a delayed save refresh preserves an unrelated goal edited on the replacement root',async()=>{
 const dom=new JSDOM('<main><div id="first"></div></main>',{url:'https://xgym.test'}),doc=dom.window.document;let resolveSave,resolveList,delay=false,view;const drafts=new Map(),busy=new Map(),versions=new Map();
 const personal={attachmentLimit:10485760,list:()=>delay?new Promise(resolve=>{resolveList=resolve;}):Promise.resolve([]),saveJournalEntry:()=>new Promise(resolve=>{resolveSave=resolve;})};const options={personal,ownerId:'alex',persistence:{},draftStore:drafts,busyStore:busy,draftVersions:versions,onWriteSettled:result=>view?.settle(result)};
 let root=doc.querySelector('#first');view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();const form=root.querySelector('[data-personal-form=journal]');form.querySelector('[name=date]').value='2026-11-01';form.querySelector('[name=area]').value='A';form.querySelector('[name=text]').value='Saved';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));view.destroy();const replacement=doc.createElement('div');root.replaceWith(replacement);root=replacement;view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=goal]').click();delay=true;resolveSave({id:'saved'});await tick();assert.ok(resolveList);const detachedRefresh=resolveList;detachedRefresh([]);await tick();assert.notEqual(resolveList,detachedRefresh);root.querySelector('[name=result]').value='New goal while loading';root.querySelector('[name=result]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));resolveList([]);await tick();assert.equal(root.querySelector('[name=result]').value,'New goal while loading');view.destroy();dom.window.close();
});

test('a newer submitted-form draft typed during delayed refresh is not cleared',async()=>{
 const dom=new JSDOM('<main><div id="first"></div></main>',{url:'https://xgym.test'}),doc=dom.window.document;let resolveSave,resolveList,delay=false,view;const drafts=new Map(),busy=new Map(),versions=new Map();
 const personal={attachmentLimit:10485760,list:()=>delay?new Promise(resolve=>{resolveList=resolve;}):Promise.resolve([]),saveJournalEntry:()=>new Promise(resolve=>{resolveSave=resolve;})};const options={personal,ownerId:'alex',persistence:{},draftStore:drafts,busyStore:busy,draftVersions:versions,onWriteSettled:result=>view?.settle(result)};
 let root=doc.querySelector('#first');view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();const form=root.querySelector('[data-personal-form=journal]');form.querySelector('[name=date]').value='2026-11-01';form.querySelector('[name=area]').value='A';form.querySelector('[name=text]').value='Saved';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));view.destroy();const replacement=doc.createElement('div');root.replaceWith(replacement);root=replacement;view=mountPersonal(root,options);await tick();root.querySelector('[data-personal-section=journal]').click();delay=true;resolveSave({id:'saved'});await tick();const detachedRefresh=resolveList;detachedRefresh([]);await tick();assert.notEqual(resolveList,detachedRefresh);root.querySelector('[name=text]').value='Newer during refresh';root.querySelector('[name=text]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));resolveList([]);await tick();assert.equal(root.querySelector('[name=text]').value,'Newer during refresh');view.destroy();dom.window.close();
});

test('locking a workspace cancels a pending personal backup download',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://xgym.test'});
 const {window}=dom;
 let finish,downloads=0;
 window.URL.createObjectURL=()=>{downloads++;return 'blob:xgym-test';};
 window.URL.revokeObjectURL=()=>{};
 window.HTMLAnchorElement.prototype.click=()=>{};
 const root=window.document.querySelector('#root');
 const view=mountPersonal(root,{
  personal:{list:async()=>[],attachmentLimit:10485760},
  ownerId:'account',
  persistence:{exportBackup:()=>new Promise(resolve=>{finish=resolve;})},
 });
 await tick();
 root.querySelector('[data-personal-section=backup]').click();
 root.querySelector('[data-personal-export]').click();
 view.destroy();
 finish(new window.Blob(['datos privados']));
 await tick();
 assert.equal(downloads,0);
 window.close();
});
