import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {homeView} from '../src/views/home.js';

test('Inicio keeps the real session identity, personalization and working shortcuts',()=>{
 const html=homeView({sessions:[{id:'session:42',date:'2026-12-11',status:'scheduled',title:'Mi sesión'}],now:()=>Date.parse('2026-12-11T12:00:00Z'),timeZone:'UTC',name:'Patri',layout:{widgets:[{id:'today',size:'wide',hidden:false}]}});
 const doc=new JSDOM(html).window.document;
 assert.equal(doc.querySelector('h1').textContent,'Hola, Patri.');
 assert.ok(doc.querySelector('[data-widget="today"] xgym-cloud'), 'the active day shows the cloud');
 assert.match(doc.querySelector('[data-widget="today"] .home-avatar').src,/avatar-patri-inicio-casa\.png$/);
 assert.equal(doc.querySelector('[data-shell-action="open-session"]').dataset.id,'session:42');
 assert.ok(doc.querySelector('[data-shell-action="open-session"]').classList.contains('button-dark'));
 assert.ok(doc.querySelector('[data-action="plan-open"]').classList.contains('button-outline'));
 assert.ok(doc.querySelector('[data-widget="today"]').nextElementSibling.classList.contains('home-shortcuts'));
 assert.equal(doc.querySelector('[data-action="navigate"][data-view="settings"]').textContent,'Personalizar Inicio');
 assert.ok(doc.querySelector('[data-action="navigate"][data-view="week"]'));
 assert.ok(doc.querySelector('[data-action="navigate"][data-view="library"]'));
});

test('shortcuts stay available when the today widget is hidden',()=>{
 const html=homeView({sessions:[],now:()=>Date.parse('2026-12-11T12:00:00Z'),timeZone:'UTC',layout:{widgets:[{id:'today',hidden:true},{id:'history',hidden:false}]}});
 const doc=new JSDOM(html).window.document;
 assert.equal(doc.querySelector('[data-widget="today"]'),null);
 assert.equal(doc.querySelector('xgym-cloud, .home-avatar'),null);
 assert.ok(doc.querySelector('[data-view="week"]'));
 assert.ok(doc.querySelector('[data-view="library"]'));
});
