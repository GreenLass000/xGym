import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {legacyFixture} from './fixtures/legacy.js';

const port = 4197;
const url = process.env.XGYM_TEST_URL ?? `http://127.0.0.1:${port}/`;
const server = process.env.XGYM_TEST_URL ? null : spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], {stdio: ['ignore', 'pipe', 'pipe']});
let browser;

try {
  if (server) {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('server timeout')), 15000);
      server.stdout.on('data', data => {
        if (String(data).includes('http://')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      server.once('error', reject);
      server.once('exit', code => reject(new Error(`server exit ${code}`)));
    });
  }

  const executablePath = process.env.CHROME_PATH ||
    ['/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
  browser = await chromium.launch({executablePath, args: ['--no-sandbox']});
  const context = await browser.newContext({
    viewport: {width: 360, height: 800},
    timezoneId: 'Europe/Madrid',
    reducedMotion: 'reduce',
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00+01:00'));
  await context.addInitScript(raw => {
    if (!sessionStorage.getItem('xgym-emotions-fixture')) {
      localStorage.setItem('xgym-prototype-v1', raw);
      sessionStorage.setItem('xgym-emotions-fixture', 'seeded');
    }
  }, JSON.stringify(legacyFixture()));
  await page.goto(url, {timeout: 30000});

  const note = page.locator('[data-emotion-form] textarea');
  async function openEmotions() {
    await page.locator('.bottom-nav [data-view=home]').click();
    await page.locator('.home-shortcuts [data-view=emotions]').click();
    await page.locator('[data-emotion-form] textarea:enabled').waitFor();
  }

  await openEmotions();
  const wheel = page.locator('[data-wheel]');
  const rings = [0, 1, 2].map(index => wheel.locator(`[data-ring="${index}"]`));
  await rings[0].waitFor({state: 'visible', timeout: 2000});
  assert.equal(await wheel.locator('[data-ring]').count(), 3, 'The wheel exposes three independent rings');
  async function labelGeometry(ring, index) {
    return ring.locator(`[data-index="${index}"]`).evaluateAll(items => {
      const item = items.find(candidate => getComputedStyle(candidate).display !== 'none' &&
        candidate.getBoundingClientRect().width > 0);
      if (!item) throw new Error('The requested SVG sector is not visible');
      const text = item.querySelector('text');
      const matrix = text.getScreenCTM();
      const extent = charIndex => {
        const box = text.getExtentOfChar(charIndex);
        const corners = [
          new DOMPoint(box.x, box.y), new DOMPoint(box.x + box.width, box.y),
          new DOMPoint(box.x, box.y + box.height), new DOMPoint(box.x + box.width, box.y + box.height),
        ].map(point => point.matrixTransform(matrix));
        const bounds = {
          left: Math.min(...corners.map(point => point.x)),
          right: Math.max(...corners.map(point => point.x)),
          top: Math.min(...corners.map(point => point.y)),
          bottom: Math.max(...corners.map(point => point.y)),
        };
        const x = (bounds.left + bounds.right) / 2, y = (bounds.top + bounds.bottom) / 2;
        const hit = document.elementFromPoint(x, y)?.closest('[data-index]');
        return {...bounds, x, y, hitIndex: hit?.getAttribute('data-index') ?? null};
      };
      const count = text.getNumberOfChars();
      const bounds = text.getBBox();
      const corners = [new DOMPoint(bounds.x, bounds.y), new DOMPoint(bounds.x + bounds.width, bounds.y),
        new DOMPoint(bounds.x, bounds.y + bounds.height), new DOMPoint(bounds.x + bounds.width, bounds.y + bounds.height)]
        .map(point => point.matrixTransform(matrix));
      const textBox = {
        left: Math.min(...corners.map(point => point.x)), right: Math.max(...corners.map(point => point.x)),
        top: Math.min(...corners.map(point => point.y)), bottom: Math.max(...corners.map(point => point.y)),
      };
      textBox.x = (textBox.left + textBox.right) / 2;
      textBox.y = (textBox.top + textBox.bottom) / 2;
      textBox.hitIndex = document.elementFromPoint(textBox.x, textBox.y)?.closest('[data-index]')?.getAttribute('data-index') ?? null;
      const label = [...text.querySelectorAll('tspan')].map(line => line.textContent).join(' ') || text.textContent;
      return {text: label, count, first: extent(0), last: extent(count - 1), textBox,
        index: item.getAttribute('data-index')};
    });
  }
  const discard = page.locator('[data-reload]');
  assert.equal(await discard.isVisible(), false, 'Discard must be hidden on the current day');

  const familyRing = rings[0];
  const beforeKeyboard = await familyRing.getAttribute('aria-valuetext');
  await familyRing.focus();
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await familyRing.getAttribute('aria-valuetext'), beforeKeyboard,
    'Arrow keys select a family');

  const branchRing = rings[1];
  const mouseBranch = await labelGeometry(branchRing, 2);
  assert.equal(mouseBranch.first.hitIndex, '2');
  assert.equal(mouseBranch.last.hitIndex, '2');
  assert.equal(mouseBranch.textBox.hitIndex, '2');
  await page.mouse.click(mouseBranch.textBox.x, mouseBranch.textBox.y);
  assert.match(await branchRing.getAttribute('aria-valuetext'), /Afecto/,
    'Mouse selects a branch through its ring sector');

  const nuanceRing = rings[2];
  const touchTarget = await labelGeometry(nuanceRing, 2);
  assert.equal(touchTarget.last.hitIndex, '2');
  assert.equal(touchTarget.textBox.hitIndex, '2');
  await page.touchscreen.tap(touchTarget.textBox.x, touchTarget.textBox.y);
  assert.match(await nuanceRing.getAttribute('aria-valuetext'), /complicidad/i,
    'Touch selects a nuance through its ring sector');

  // Calma → Alivio → A salvo. Drag the outer ring one sector toward
  // Con espacio and ensure neither inner ring changes.
  await familyRing.focus();
  await page.keyboard.press('Home');
  await branchRing.focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await nuanceRing.focus();
  await page.keyboard.press('End');
  assert.equal(await familyRing.getAttribute('aria-valuetext'), 'Calma');
  assert.match(await branchRing.getAttribute('aria-valuetext'), /^Alivio/);
  assert.match(await nuanceRing.getAttribute('aria-valuetext'), /^A salvo/);
  const familyBeforeOuterDrag = await familyRing.getAttribute('aria-valuetext');
  const branchBeforeOuterDrag = await branchRing.getAttribute('aria-valuetext');
  const source = await labelGeometry(nuanceRing, 2);
  const sourcePoint = source.last;
  assert.equal(sourcePoint.hitIndex, '2');
  const wheelBox = await wheel.boundingBox();
  const wheelRight = wheelBox.x + wheelBox.width;
  const radius = Math.hypot(wheelRight - sourcePoint.x, sourcePoint.y - wheelBox.y);
  const angle = Math.atan2(sourcePoint.y - wheelBox.y, wheelRight - sourcePoint.x) + .36;
  const dragEnd = {x: wheelRight - radius * Math.cos(angle), y: wheelBox.y + radius * Math.sin(angle)};
  await page.mouse.move(sourcePoint.x, sourcePoint.y);
  await page.mouse.down();
  await page.mouse.move(dragEnd.x, dragEnd.y, {steps: 6});
  await page.mouse.up();
  assert.equal(await familyRing.getAttribute('aria-valuetext'), familyBeforeOuterDrag,
    'Dragging the outer ring leaves the family unchanged');
  assert.equal(await branchRing.getAttribute('aria-valuetext'), branchBeforeOuterDrag,
    'Dragging the outer ring leaves the branch unchanged');
  assert.match(await nuanceRing.getAttribute('aria-valuetext'), /^Con espacio/,
    'Dragging A salvo toward Con espacio changes only the nuance');

  // The longest catalog label stays selectable and fully visible on mobile.
  await familyRing.focus();
  await page.keyboard.press('End');
  await branchRing.focus();
  await page.keyboard.press('Home');
  await nuanceRing.focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  const longLabel = 'Con sentimientos encontrados';
  assert.equal(await nuanceRing.getAttribute('aria-valuetext'), longLabel);
  const longLabelGeometry = await labelGeometry(nuanceRing, 1);
  assert.equal(longLabelGeometry.text.replace(/\s+/g, ' ').trim(), longLabel);
  assert.equal(longLabelGeometry.first.hitIndex, '1');
  assert.equal(longLabelGeometry.last.hitIndex, '1');
  assert.ok(longLabelGeometry.first.left >= wheelBox.x - 1 &&
    longLabelGeometry.last.right <= wheelBox.x + wheelBox.width + 1,
  'The first and last characters of the long nuance are visible within the wheel');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  const branch = branchRing;
  const nuance = nuanceRing;
  const intensity = page.getByRole('slider', {name: 'Intensidad'});
  const sampleNote = 'Nota ficticia de la prueba de Emociones';
  await page.locator('.emotion-options summary').click();
  await intensity.fill('4');
  await note.fill(sampleNote);
  assert.equal(await discard.isVisible(), false, 'A draft from today cannot be discarded with this control');
  await page.getByRole('button', {name: 'Guardar cómo estoy'}).click();
  await page.getByText('Emoción guardada.', {exact: true}).waitFor();

  const family = await familyRing.getAttribute('aria-valuetext');
  const savedBranch = await branch.getAttribute('aria-valuetext');
  const savedNuance = await nuance.getAttribute('aria-valuetext');
  await page.reload();
  await openEmotions();
  const reloadedWheel = page.locator('[data-wheel]');
  assert.equal(await reloadedWheel.locator('[data-ring="0"]').getAttribute('aria-valuetext'), family);
  assert.equal(await reloadedWheel.locator('[data-ring="1"]').getAttribute('aria-valuetext'), savedBranch);
  assert.equal(await reloadedWheel.locator('[data-ring="2"]').getAttribute('aria-valuetext'), savedNuance);
  assert.equal(await intensity.inputValue(), '4');
  assert.equal(await note.inputValue(), sampleNote);
  assert.equal(await discard.isVisible(), false);

  await note.fill('Borrador ficticio de ayer');
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00+01:00'));
  await discard.waitFor({state: 'visible', timeout: 5000});
  await discard.click();
  await discard.waitFor({state: 'hidden'});
  await page.locator('[data-emotion-form] textarea:enabled').waitFor();
  assert.equal(await note.inputValue(), '');
  console.log('Emotions browser checks passed: keyboard, mouse, touch, long label, save, reload, and expired draft.');
} finally {
  await browser?.close();
  server?.kill();
}
