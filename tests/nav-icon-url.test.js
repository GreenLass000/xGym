import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {navIconMarkup} from '../src/app.js';

test('navigation mask URL survives SVG apostrophes and HTML attribute characters', () => {
  const url = `data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg'%3e%3cpath d='M1 2'/%3e%3c/svg%3e&x="value"`;
  const doc = new JSDOM(navIconMarkup(url)).window.document;
  const icon = doc.querySelector('.icon-mask');
  assert.ok(icon);
  assert.equal(icon.getAttribute('style'), `--icon-url:url('${url.replaceAll("'", '%27')}')`);
  assert.equal(icon.getAttribute('aria-hidden'), 'true');
});
