import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {registerCloud} from '../src/ui/ambient-motion.js';

// jsdom has no layout or media queries. Drive those browser signals and the
// animation clock explicitly, while rendering the real SVG in its document.
function scene(t, reduced = false) {
  const {window} = new JSDOM('<xgym-cloud></xgym-cloud>', {pretendToBeVisual: true});
  t.after(() => window.close());
  const {document} = window;
  const media = new window.EventTarget();
  media.matches = reduced;
  window.matchMedia = () => media;
  let intersect, nextFrame = 0;
  window.IntersectionObserver = class {
    constructor(callback) { intersect = inView => callback([{isIntersecting: inView}]); }
    observe() {}
    disconnect() { intersect = null; }
  };
  const frames = new Map();
  window.requestAnimationFrame = callback => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  window.cancelAnimationFrame = id => frames.delete(id);
  registerCloud(window);
  const cloud = document.querySelector('xgym-cloud');
  assert.equal(cloud.querySelectorAll('svg path').length, 1, 'one continuous SVG cloud');
  return {
    cloud, frames,
    path: () => cloud.querySelector('path').getAttribute('d'),
    inView: value => intersect(value),
    visible(value) {
      Object.defineProperty(document, 'hidden', {configurable: true, value: !value});
      document.dispatchEvent(new window.Event('visibilitychange'));
    },
    reduce(value) {
      media.matches = value;
      media.dispatchEvent(new window.Event('change'));
    },
    tick(time) {
      const callbacks = Array.from(frames.values());
      frames.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

test('the cloud has a locally resolved gradient and a continuously changing, closed contour', t => {
  const {cloud, path, inView, tick} = scene(t);
  const svg = cloud.querySelector('svg');
  assert.equal(svg.getAttribute('aria-hidden'), 'true');
  const gradient = svg.querySelector('linearGradient');
  assert.equal(svg.querySelector('path').getAttribute('fill'), `url(#${gradient.id})`);
  assert.ok(gradient.querySelectorAll('stop').length > 2);
  const initial = path();
  assert.match(initial, /^M.+C.+Z$/);
  inView(true);
  tick(0);
  tick(50);
  assert.notEqual(path(), initial);
  assert.doesNotMatch(path(), /NaN|Infinity/);
});

test('cloud frames are cancelled offscreen, in a hidden tab and when leaving Inicio', t => {
  const {cloud, frames, path, inView, visible, tick} = scene(t);
  assert.equal(frames.size, 0);
  inView(true);
  tick(100);
  tick(125);
  assert.equal(frames.size, 1);
  inView(false);
  assert.equal(frames.size, 0);
  const frozen = path();
  inView(true);
  tick(100000);
  assert.equal(path(), frozen, 'resuming must not jump ahead by the time spent offscreen');
  visible(false);
  assert.equal(frames.size, 0);
  visible(true);
  assert.equal(frames.size, 1);
  cloud.remove();
  assert.equal(frames.size, 0);
  visible(true);
  assert.equal(frames.size, 0);
});

test('reduced motion is static and a manual pause survives visibility and preference changes', t => {
  const {cloud, frames, path, inView, reduce, visible} = scene(t, true);
  const button = cloud.querySelector('button');
  inView(true);
  assert.ok(path());
  assert.equal(frames.size, 0);
  assert.ok(button.hidden);
  reduce(false);
  assert.equal(frames.size, 1);
  assert.match(button.getAttribute('aria-label'), /Pausar/);
  button.click();
  assert.equal(frames.size, 0);
  visible(false);
  visible(true);
  reduce(true);
  reduce(false);
  assert.equal(frames.size, 0);
  assert.match(button.getAttribute('aria-label'), /Reanudar/);
  button.click();
  assert.equal(frames.size, 1);
  reduce(true);
  assert.equal(frames.size, 0);
});

test('replacing Inicio keeps the user’s pause and creates no stale frame loop', t => {
  const {cloud, frames, inView} = scene(t);
  inView(true);
  cloud.querySelector('button').click();
  const next = cloud.ownerDocument.createElement('xgym-cloud');
  cloud.replaceWith(next);
  inView(true);
  assert.equal(frames.size, 0);
  next.querySelector('button').click();
  assert.equal(frames.size, 1);
});
