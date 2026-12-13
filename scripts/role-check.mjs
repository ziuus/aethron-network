// Run only against an isolated in-memory simulator. Records a driver issue.
import { chromium } from '../proofs/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const base = 'http://127.0.0.1:' + (process.env.BFF_PORT ?? 4501);
const auth = await (
  await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'super@sc.local', password: 'super' }),
  })
).json();
assert.equal(
  (await (await fetch(base + '/api/observations', { headers: { authorization: 'Bearer ' + auth.token } })).json())
    .store,
  'memory',
);
const dir = process.env.CAPTURE_DIR ?? 'dist/roles';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const errors = [];
try {
  for (const [name, heading, file] of [
    ['Driver', 'My delivery', 'driver'],
    ['Supervisor', 'Command Center', 'supervisor'],
    ['Warehouse Manager', 'Inventory Operations', 'warehouse'],
    ['Dispatcher', 'Fleet Control', 'dispatcher'],
  ]) {
    const driver = file === 'driver';
    const page = await browser.newPage({
      viewport: driver ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => {
      console.error(e);
      errors.push(e.message);
    });
    const requests = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/')) requests.push(new URL(r.url()).pathname);
    });
    page.on('websocket', () => {
      if (driver) errors.push('Driver opened socket');
    });
    const click = (t) => page.getByText(t, { exact: true }).first().click();
    const shot = async (label) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: dir + '/' + label + '.png' });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label);
      console.log(label);
    };
    await page.goto(base, { waitUntil: 'networkidle' });
    if (file === 'supervisor') await shot('login');
    await click(name);
    await click('Open demo');
    await page.getByText(heading, { exact: true }).first().waitFor();
    await page
      .locator(
        driver
          ? '[data-testid=delivery-route]'
          : file === 'supervisor'
            ? '.bento'
            : file === 'warehouse'
              ? '.warehouse-queue'
              : '.fleet-summary',
      )
      .waitFor();
    if (!driver) {
      const nav = await page
        .locator('nav button[aria-label]')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')));
      if (file === 'supervisor') assert(nav.includes('Assurance') && nav.includes('Demo'));
      else
        assert.deepEqual(
          nav,
          file === 'dispatcher'
            ? ['Explore', 'Shipments', 'Alerts', 'Recovery', 'Demand']
            : ['Inventory', 'Alerts', 'Shipments', 'Recovery', 'Demand'],
        );
    } else assert.equal(await page.locator('nav').count(), 0);
    if (file === 'dispatcher') {
      await page
        .getByText(/^(Perspective|Retry tiles)$/)
        .first()
        .waitFor({ timeout: 24000 });
      await page.waitForTimeout(1800);
    }
    await shot(file);
    if (driver) {
      if (process.argv.includes('--expect-hold')) await page.getByText(/Do not hand over/).waitFor();
      await click('Theme');
      await shot('driver-dark');
      await click('Report an issue');
      await click('Delay');
      await click('Send report');
      await page.getByText(/recorded for supervisor review/).waitFor();
      await page.reload();
      await page.locator('[data-testid=delivery-route]').waitFor();
      await page.setViewportSize({ width: 320, height: 700 });
      await shot('driver-small');
      await click('Sign out');
      await page.getByText('Open demo').waitFor();
      assert(
        requests.every((path) => path.startsWith('/api/auth/') || path.startsWith('/api/delivery')),
        requests.join(','),
      );
    } else {
      if (file === 'supervisor') {
        await page.getByLabel('Notifications', { exact: true }).click();
        await page.getByText('Driver reports').waitFor();
        await page.locator('.notice').filter({ hasText: 'Delay' }).first().waitFor();
        await shot('reports');
        await page.keyboard.press('Escape');
      }
      if (file === 'warehouse') {
        await click('Open movements');
        await page.locator('.move-row').first().waitFor();
        await shot('transfers');
        await page.locator('[aria-label="Inventory view"] button').first().click();
      }
      await page.getByLabel('Toggle theme').click();
      await shot(file + '-dark');
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(file + '-mobile');
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
