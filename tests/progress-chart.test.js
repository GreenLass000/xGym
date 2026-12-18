import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {activityChart} from '../src/views/progress.js';

test('activity chart distinguishes recorded zero from missing data and escapes source labels',()=>{
 const html=activityChart([{interval:'2026-01-01',origin:'local',volumeKg:0},{interval:'2026-01-02',origin:'<manual>',volumeKg:null},{interval:'2026-01-03',origin:'harbiz',volumeKg:40}]);
 const doc=new JSDOM(html).window.document;
 assert.equal(doc.querySelectorAll('[data-chart-value]').length,3);
 assert.equal(doc.querySelector('.activity-chart').getAttribute('role'),'region');
 assert.equal(doc.querySelector('.activity-chart').getAttribute('tabindex'),'0');
 assert.equal(doc.querySelector('[data-chart-value="zero"]').textContent.includes('0 kg'),true);
 assert.equal(doc.querySelector('[data-chart-value="missing"]').textContent.includes('Sin datos'),true);
 assert.equal(doc.querySelector('[data-chart-value="known"]').textContent.includes('40 kg'),true);
 assert.equal(doc.querySelector('manual'),null);
 assert.match(doc.body.textContent,/<manual>/);
});
test('activity chart explains empty data',()=>assert.match(activityChart([]),/Sin actividad registrada/));

test('progress marks internal gaps for each origin in the selected range and grouping',async()=>{
 const {computeMetrics}=await import('../src/stats/metrics.js');
 const {progressMarkup}=await import('../src/views/progress.js');
 const sessions=[['a','2025-12-01','local'],['b','2026-01-01','local'],['c','2026-01-02','harbiz'],['d','2026-01-03','local'],['e','2026-01-04','harbiz'],['f','2026-01-19','local'],['g','2026-03-01','local']].map(([id,date,origin])=>({id,date,origin,status:'completed',setIds:[]}));
 const metrics=computeMetrics(sessions,[],{start:'2026-01-01',end:'2026-03-31'});
 const doc=group=>new JSDOM(progressMarkup({metrics,group,settings:{widgets:['activity']}})).window.document;
 const day=doc('day'),gaps=[...day.querySelectorAll('[data-chart-gap]')];
 assert.ok(gaps.some(el=>el.textContent.includes('Este dispositivo')&&el.textContent.includes('2026-01-02')));
 assert.ok(gaps.some(el=>el.textContent.includes('Harbiz')&&el.textContent.includes('2026-01-03')));
 assert.doesNotMatch(day.querySelector('.activity-chart').textContent,/2025-12/);
 const week=doc('week');assert.ok([...week.querySelectorAll('[data-chart-gap]')].some(el=>el.textContent.includes('2026-01-05')));
 const month=doc('month');assert.ok([...month.querySelectorAll('[data-chart-gap]')].some(el=>el.textContent.includes('2026-02')));
 assert.ok(month.querySelectorAll('[data-chart-gap]').length<=sessions.length);
});

test('activity columns scale their organic silhouettes from actual known volumes',()=>{
 const doc=new JSDOM(activityChart([{interval:'2026-01-01',origin:'local',volumeKg:20},{interval:'2026-01-02',origin:'local',volumeKg:40}])).window.document;
 const columns=[...doc.querySelectorAll('[data-chart-value="known"] svg path')];
 assert.equal(columns.length,2);
 assert.notEqual(columns[0].getAttribute('d'),columns[1].getAttribute('d'));
 assert.match(doc.body.textContent,/20 kg/);
 assert.match(doc.body.textContent,/40 kg/);
});
test('empty activity uses the reference empty illustration with an accessible explanation',()=>{
 const doc=new JSDOM(activityChart([])).window.document;
 assert.ok(doc.querySelector('.activity-empty img'));
 assert.match(doc.body.textContent,/Sin actividad registrada/);
});
