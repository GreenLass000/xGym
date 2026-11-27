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
