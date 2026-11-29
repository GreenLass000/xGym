import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';

// This exercises the standalone design prototype and its fictitious in-memory data.
const expected = Object.entries({O:6,I:5,P:7,T:7,B:5,C:7,E:9,D:8,A:7})
  .flatMap(([group, count]) => Array.from({length: count}, (_, i) => `${group}${String(i + 1).padStart(2, '0')}`));
const states = ['content', 'empty', 'loading', 'error', 'offline'];
const samples = ['I01', 'P01', 'T03', 'B05', 'C02', 'E06', 'D02', 'A02'];
const executablePath = process.env.CHROME_PATH || ['/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {}), args: ['--no-sandbox']});
const issues = [];
let selections = 0, layouts = 0;
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  page.on('pageerror', error => issues.push(`page error: ${error.message}`));
  await page.goto(pathToFileURL(resolve('docs/design/prototype.html')).href);
  await page.locator('#lab summary').click();
  const screen = page.locator('#screen-select');
  const state = page.locator('#state-select');
  const appearance = page.locator('#appearance');
  const options = await screen.locator('option').evaluateAll(nodes => nodes.map(node => node.value));
  assert.deepEqual(options, expected, 'exact ordered screen IDs');
  assert.deepEqual(await state.locator('option').evaluateAll(nodes => nodes.map(node => node.value)), states);
  for (const id of expected) {
    // Leaving offline explicitly prevents its intentional persistence across navigation.
    await state.selectOption('content');
    await screen.selectOption(id);
    const name = (await screen.locator(`option[value="${id}"]`).textContent()).split(' · ').slice(1).join(' · ');
    assert.equal(await page.locator('main h1').textContent(), name, `${id} heading`);
    assert.equal(await page.title(), `${id} · ${name} · XGym Diseño`, `${id} title`);
    for (const value of states) {
      await state.selectOption(value);
      assert.equal(await state.inputValue(), value, `${id}/${value} selection`);
      assert.equal(await page.locator('main h1').textContent(), name, `${id}/${value} heading`);
      const main = page.locator('main');
      if (value === 'empty') assert.ok(await main.getByText(/Vacío/).first().isVisible(),`${id}/${value} marker`);
      if (value === 'loading') assert.ok(await main.getByRole('status', {name: 'Carga simulada'}).isVisible(),`${id}/${value} marker`);
      if (value === 'error') assert.ok(await main.getByText(/Error simulado/).first().isVisible(),`${id}/${value} marker`);
      if (value === 'offline') assert.ok(await main.getByText(/Sin Internet · Escenario de diseño/).first().isVisible(),`${id}/${value} marker`);
      if (value === 'content') {
        assert.ok(await main.locator('.card').first().isVisible(), `${id} content card`);
        assert.equal(await main.getByRole('status', {name: 'Carga simulada'}).count(), 0);
      }
      selections++;
    }
  }
  // Screen selection moves focus to the main landmark. Test native keyboard activation too.
  await state.selectOption('content');
  await screen.selectOption('T03');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main', 'navigation focus');
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement !== document.body), 'keyboard reaches a control');
  await page.getByRole('button', {name: 'XGym, Inicio'}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await screen.inputValue(), 'I01', 'keyboard activates named home button');
  assert.match(await page.title(),/^I01 · /);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main', 'focus after keyboard navigation');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({width, height: 900});
    for (const theme of ['light', 'dark']) {
      await appearance.selectOption(theme);
      assert.equal(await page.evaluate(() => document.body.classList.contains('dark')), theme === 'dark');
      for (const id of samples) {
        await screen.selectOption(id);
        const overflow = await page.evaluate(() => ({scroll: document.documentElement.scrollWidth, viewport: innerWidth}));
        if (overflow.scroll > overflow.viewport) issues.push(`${id} ${theme} ${width}px: document width ${overflow.scroll}px`);
        layouts++;
      }
    }
  }
  console.log(`Prototype matrix: ${options.length} IDs, ${selections} screen/state selections, ${layouts} responsive sample layouts, 2 themes, 4 widths.`);
  if (issues.length) throw new Error(issues.join('\n'));
  console.log('All matrix assertions passed. This is not production or assistive-technology acceptance.');
} finally {
  await browser.close();
}
