// Use the existing compatibility browser dependency against a local demo with a recorded cold scenario.
import { chromium } from '../proofs/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const folder = 'dist/visual-check';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const click = async (name) => p.getByText(name, { exact: true }).filter({ visible: true }).first().click();
  const capture = async (name) => {
    await p.waitForTimeout(350);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name);
    await p.screenshot({ path: folder + '/' + name + '.png' });
    console.log(name);
  };
  await p.goto('http://127.0.0.1:' + (process.env.BFF_PORT ?? 4401), { waitUntil: 'networkidle' });
  await capture('login');
  await click('Supervisor');
  await click('Open demo');
  await p.getByText('Deliveries', { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() =>
      performance.getEntriesByType('resource').some((r) => /maplibre-gl-|Analysis-|Graph-/.test(r.name)),
    ),
    false,
  );
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await p.getByLabel('Toggle theme').click();
    await click('Overview');
    await capture(theme + '-overview');
    await p.locator('.delivery').filter({ hasText: 'Vaccine' }).click();
    await p
      .getByText(/R-VAX ·/)
      .first()
      .waitFor();
    await p.locator('.delivery').filter({ hasText: 'Vaccine' }).click();
    await p.keyboard.press('Control+k');
    await p.getByPlaceholder('Go to…').fill('explore');
    await p.keyboard.press('Enter');
    await p.locator('.geo').waitFor();
    await p
      .getByText(/^(Perspective|Retry tiles)$/)
      .first()
      .waitFor({ timeout: 23000 });
    await p.waitForTimeout(1800);
    await capture(theme + '-network');
    if (await p.getByText('Offline', { exact: true }).isVisible()) {
      await click('Offline');
      await p.getByText(/Offline schematic/).waitFor();
    }
    const slider = p.getByRole('slider', { name: 'GPS sample' });
    await slider.press('Home');
    assert.equal(await slider.getAttribute('aria-valuenow'), '0');
    await slider.press('ArrowRight');
    assert.equal(await slider.getAttribute('aria-valuenow'), '1');
    await slider.press('End');
    await click('Replay GPS');
    await p.getByText('Pause', { exact: true }).waitFor();
    await click('Latest');
    await p.keyboard.press('Control+k');
    await p.getByPlaceholder('Go to…').fill('central hub');
    await p.keyboard.press('Enter');
    await p.locator('aside .site').waitFor();
    await click('Central Hub');
    await p.getByText(/kg capacity/).waitFor();
    await click('Pause updates');
    await click('Resume');
    for (const tab of ['Temperature', 'Incidents', 'Graph', 'Flow', 'Compare', 'Stock', 'Timeline']) {
      await p.locator('.views').getByText(tab, { exact: true }).click();
      if (['Temperature', 'Stock', 'Flow'].includes(tab)) await p.locator('section canvas').first().waitFor();
      if (tab === 'Graph') await p.locator('.react-flow__node').first().waitFor();
      await capture(theme + '-' + tab);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await capture(theme + '-compact');
    await p.getByLabel('Navigation', { exact: true }).click();
    await click('Overview');
    await capture(theme + '-phone');
    await p.setViewportSize({ width: 1440, height: 900 });
  }
  for (const name of ['Demand', 'Shipments', 'Inventory', 'Recovery', 'Alerts', 'Demo']) {
    await p.locator('nav').getByTitle(name, { exact: true }).click();
    if (name === 'Demand') {
      const vaccine = p
        .locator('.req-list button')
        .filter({ hasText: /vaccine/i })
        .first();
      await vaccine.click();
      assert.match(await p.locator('.coverage').innerText(), /40%/);
      assert.match(await p.locator('.coverage').innerText(), /120 dose/);
    }
    if (name === 'Inventory') {
      const stats = await p.locator('.stat-row').innerText();
      assert.match(stats, /Stock lines/i);
      assert.doesNotMatch(stats, /830|units/i);
    }
    await capture(name);
  }
  await p.locator('.scenario').filter({ hasText: 'Compound recovery' }).getByRole('button').click();
  await p.locator('.stage-result').waitFor();
  await capture('Original-plan');
  await click('With backup');
  await capture('With-backup');
  await click('Without reserve');
  assert.deepEqual((await p.locator('.stage-nums b').allTextContents()).slice(0, 2), ['400', '100']);
  await capture('Without-reserve');
  await click('Assurance');
  await click('Planner');
  await p.getByText(/ms last cycle/).waitFor();
  await capture('services');
  await click('Light theme');
  await capture('light-services');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
