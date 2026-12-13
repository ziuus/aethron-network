// Capture the running simulator. No mutations or fixture injection.
import { chromium } from '../proofs/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const folder = 'dist/pass2';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
try {
  const viewport = { width: 1440, height: 900 },
    recording = process.argv.includes('--record');
  const p = await browser.newPage({ viewport, ...(recording ? { recordVideo: { dir: folder, size: viewport } } : {}) });
  const errors = [];
  p.on('pageerror', (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  p.setDefaultTimeout(10000);
  const wait = (n = 550) => p.waitForTimeout(n);
  const nav = async (label) => {
    await p.locator('nav').getByTitle(label, { exact: true }).click();
    await wait();
  };
  const view = async (name) => {
    await p.locator('.views').getByText(name, { exact: true }).click();
    await wait(800);
  };
  const shot = async (name) => {
    await wait(300);
    await p.screenshot({ path: folder + '/' + name + '.png' });
    console.log(name);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await p.goto('http://127.0.0.1:' + (process.env.BFF_PORT ?? 4401), { waitUntil: 'networkidle' });
  await p.getByText('Supervisor', { exact: true }).click();
  await p.getByText('Open demo', { exact: true }).click();
  await p.locator('.bento').waitFor();
  await wait(900);
  const execute = process.argv.includes('--execute');
  if (execute) assert(recording && process.argv.includes('--inject-cold'), 'Execution needs --record --inject-cold');
  if (process.argv.includes('--inject-cold')) {
    // Opt-in only. Never mutate a persistent demo just to get a recording.
    const response = await p.request.get(new URL('/health', p.url()).href);
    const status = await response.json();
    assert(status.cache === 'memory' && status.cdc === 'disabled', 'Use an isolated memory demo');
    await nav('Demo');
    assert(
      await p.locator('.scenario').filter({ hasText: 'Reset demo' }).getByRole('button').isEnabled(),
      'Requires a resettable simulator',
    );
    await p.locator('.scenario').filter({ hasText: 'Temperature rise' }).getByRole('button').click();
    await p.getByText(/Readings received|Already received/).waitFor();
    await nav('Overview');
    await p
      .locator('.cold')
      .getByText(/Quality hold/)
      .waitFor();
    await wait(800);
  }
  if (recording) {
    await p.getByTitle('Collapse sidebar').click();
    await wait();
    await p.getByLabel('Notifications', { exact: true }).click();
    await wait(900);
    await p.keyboard.press('Escape');
    await wait();
    await p.locator('.delivery').first().click();
    await wait();
    await nav('Explore');
    await p
      .getByText(/^(Perspective|Retry tiles)$/)
      .first()
      .waitFor({ timeout: 24000 });
    await wait(1300);
    await p.getByLabel('Zoom in', { exact: true }).first().click();
    await wait(800);
    await p.getByText('Fit network', { exact: true }).click();
    await wait(800);
    assert(
      await p.getByRole('slider', { name: 'GPS sample' }).isVisible(),
      'This shipment has no recorded GPS trail. Run the temperature scenario on a fresh simulator first.',
    );
    await p.getByText('Replay GPS', { exact: true }).click();
    await wait(1900);
    await view('Temperature');
    await p.locator('section canvas').first().hover();
    await wait(850);
    await view('Flow');
    await wait(900);
    await view('Graph');
    await p.locator('.react-flow__node').first().click();
    await wait(800);
    const plans = p.getByLabel('Alternative', { exact: true });
    if ((await plans.locator('option').count()) > 1) {
      await plans.selectOption({ index: 1 });
      await wait(1200);
    }
    if (execute) {
      await nav('Recovery');
      const current = p.locator('.plan-hero.recommended');
      await current.waitFor();
      for (const gate of ['Reserve', 'Authorize', 'Dispatch', 'Execute']) {
        const button = current.getByRole('button', { name: gate, exact: true });
        await button.waitFor();
        await wait(500);
        const [response] = await Promise.all([
          p.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/' + gate.toLowerCase())),
          button.click(),
        ]);
        assert.equal(response.status(), 200, gate);
        console.log(gate, response.status());
      }
      await nav('Overview');
      await p
        .locator('.delivery')
        .filter({ hasText: 'Vaccine' })
        .filter({ hasText: '48 / 120 doses' })
        .filter({ hasText: '72 short' })
        .waitFor();
      console.log('Receipt confirmed in the UI · 48 / 120 doses on time · 72 short');
      await wait(900);
      await p.getByText('Run recovery', { exact: true }).click();
      await p.getByText('Recovery plans updated.').waitFor();
      console.log('Replanned after receipt');
      await wait(800);
    }
    await p.getByLabel('Toggle theme').click();
    await wait();
    await nav('Overview');
    await wait(1100);
  } else {
    for (const mode of ['light', 'dark']) {
      if (mode === 'dark') await p.getByLabel('Toggle theme').click();
      for (const [width, height] of [
        [1920, 1080],
        [1440, 900],
        [820, 1180],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height });
        await wait();
        await shot(mode + width);
        if (width < 745) await p.getByLabel('Navigation', { exact: true }).click();
        await nav('Explore');
        await p.locator('.geo').waitFor();
        await p
          .getByText(/^(Perspective|Retry tiles)$/)
          .first()
          .waitFor({ timeout: 23000 });
        await wait(1100);
        await shot(mode + width + '-map');
        if (width === 1440) {
          for (const name of ['Demand', 'Shipments', 'Inventory', 'Recovery', 'Alerts', 'Demo']) {
            await nav(name);
            await shot(mode + '-' + name);
          }
        }
        if (width < 745) await p.getByLabel('Navigation', { exact: true }).click();
        await nav('Overview');
      }
      await p.setViewportSize(viewport);
    }
  }
  assert.deepEqual(errors, []);
  await p.close();
  if (recording) console.log(await p.video().path());
} finally {
  await browser.close();
}
