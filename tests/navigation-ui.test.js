import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountApp} from '../src/app.js';
import {defaultLayout} from '../src/navigation.js';
import {legacyFixture} from './fixtures/legacy.js';

test('T8 desktop and mobile show the same four owner favorites in order, and Explore has no duplicate destination',()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),window=dom.window,root=window.document.querySelector('#app');window.scrollTo=()=>{};
 const layout=defaultLayout();layout.tabs=['profile','home','library','week'];
 window.localStorage.setItem('xgym-prototype-v1',JSON.stringify({...legacyFixture(),navigation:{layout,theme:'light'}}));
 const app=mountApp(root,{now:()=>Date.parse('2026-11-14T12:00:00Z')});
 try{
  const ids=selector=>[...root.querySelectorAll(selector)].map(button=>button.dataset.view);
  assert.deepEqual(ids('.sidebar [data-favorite-tabs] [data-view]'),layout.tabs);
  assert.deepEqual(ids('.bottom-nav [data-view]'),layout.tabs);
  const all=ids('.sidebar [data-view]');assert.equal(new Set(all).size,all.length,'no sidebar duplicates');
  assert.ok(all.includes('session'));assert.ok(all.includes('more'));assert.ok(all.includes('settings'));
  root.querySelector('.sidebar [data-view=profile]').click();assert.ok(root.querySelector('#profile-form'));
  root.querySelector('.sidebar [data-view=more]').click();assert.ok(root.querySelector('[data-search-form]'));
 }finally{app.destroy();window.close();}
});

test('home offers body and special-mode entry even when there is no session today',()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');dom.window.scrollTo=()=>{};
 dom.window.localStorage.setItem('xgym-prototype-v1',JSON.stringify(legacyFixture()));
 const app=mountApp(root,{now:()=>Date.parse('2030-01-01T12:00:00Z')});
 try{root.querySelector('[data-action="home"]').click();root.querySelector('[data-shell-action="unexpected"][data-kind="pain"]').click();assert.ok(root.querySelector('[data-body-form]'));
 root.querySelector('[data-action="home"]').click();root.querySelector('[data-shell-action="unexpected"][data-kind="special"]').click();assert.ok(root.querySelector('[data-mode-form]'));}finally{app.destroy();dom.window.close();}
});

test('Comodines is available in navigation and directly on mobile without changing saved favorites',()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');dom.window.scrollTo=()=>{};
 const layout=defaultLayout();layout.tabs=['profile','home','library','week'];dom.window.localStorage.setItem('xgym-prototype-v1',JSON.stringify({...legacyFixture(),navigation:{layout,theme:'light'}}));
 const app=mountApp(root,{now:()=>Date.parse('2026-11-14T12:00:00Z')});
 try{assert.deepEqual([...root.querySelectorAll('.bottom-nav [data-view]')].map(b=>b.dataset.view),layout.tabs);assert.ok(root.querySelector('.sidebar [data-view="body"] svg path[d^="m12 2.8"]'));assert.ok(root.querySelector('.mobile-header [data-view="body"] svg path[d^="m12 2.8"]'));root.querySelector('.mobile-header [data-view="body"]').click();assert.ok(root.querySelector('[data-body-form]'));root.querySelector('[data-view="settings"]').click();assert.ok(root.querySelector('[name="tab"][value="body"]'));}finally{app.destroy();dom.window.close();}
});

test('default favorites pin Comodines and leave Biblioteca reachable from Inicio',()=>{
 const dom=new JSDOM('<div id="app"></div>',{url:'https://xgym.test'}),root=dom.window.document.querySelector('#app');dom.window.scrollTo=()=>{};dom.window.localStorage.setItem('xgym-prototype-v1',JSON.stringify(legacyFixture()));const app=mountApp(root,{now:()=>Date.parse('2026-11-14T12:00:00Z')});
 try{assert.deepEqual(defaultLayout().tabs,['home','week','session','body','progress']);assert.ok(root.querySelector('.bottom-nav [data-view=body]'));assert.equal(root.querySelector('.mobile-header [data-view=body]'),null);assert.ok(root.querySelector('.sidebar [aria-label="Otros destinos"] [data-view=library]'));root.querySelector('[data-action=home]').click();const shortcuts=[...root.querySelectorAll('.home-shortcuts button')];assert.deepEqual(shortcuts.map(b=>b.dataset.view),['week','emotions','body','progress']);assert.ok(shortcuts[1].querySelector('img[src*="icono-favorito"]'));root.querySelector('.home-library-link').click();assert.ok(root.querySelector('#video-library'));}finally{app.destroy();dom.window.close();}
});

test('training guides show only matching SVG poses, including the unweighted squat in the catalogue',async()=>{
 const {exerciseGuide}=await import('../src/app.js');
 for(const [name,asset] of [
  ['Sentadilla','gimnasio-sentadilla'],
  ['Sentadilla sin carga','gimnasio-sentadilla'],
  ['Bird dog','casa-bird-dog'],
  ['Bird-Dog','casa-bird-dog'],
  ['Respiración sentada','casa-respiracion-sentada'],
  ['De pie','casa-de-pie'],
 ]){
  const img=JSDOM.fragment(exerciseGuide(name)).querySelector('img');
  assert.ok(img?.src.endsWith('/avatar-guia-'+asset+'.svg'),name);
  assert.equal(img.alt,'Ilustración de '+name);
 }
 for(const name of ['Remo','Sentadilla con mancuerna','Bird dog con banda','Respiración de pie','Peso muerto de pie']){
  assert.equal(exerciseGuide(name),'',name);
 }
});
