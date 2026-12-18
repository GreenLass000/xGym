import {test} from 'node:test';
import assert from 'node:assert/strict';
import config from '../vite.config.js';

test('offline shell precaches bundled artwork as well as code, but not videos', async () => {
  const plugin = config.plugins.find(item => item.name === 'xgym-offline-shell');
  const bundle = Object.fromEntries(['index.html', 'exercise-library.json', 'assets/app-abc.js', 'assets/app-abc.css', 'assets/art-abc.svg', 'assets/art-def.png', 'assets/art-ghi.webp', 'assets/movie-abc.mp4'].map(name => [name, {source: name}]));
  const emitted = [];
  await plugin.generateBundle.call({emitFile: asset => emitted.push(asset)}, {}, bundle);
  const urls = JSON.parse(emitted.find(asset => asset.fileName === 'precache-manifest.json').source).urls;
  for (const name of ['assets/art-abc.svg', 'assets/art-def.png', 'assets/art-ghi.webp']) assert.ok(urls.includes('/' + name), name);
  assert.ok(!urls.includes('/assets/movie-abc.mp4'));
});
