import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

// Run against npm run dev. Browser installation: npx playwright install --only-shell chromium.
const origin = process.env.GLOWFALL_URL ?? 'http://127.0.0.1:5188';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] });
try {
  await mkdir(new URL('../docs/media/', import.meta.url), { recursive: true });
  for (const [name, width, height] of [['portrait', 1050, 1680], ['landscape', 1680, 1050]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const failures = [];
    page.on('pageerror', e => failures.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') failures.push(msg.text()); });
    page.on('requestfailed', req => failures.push(`${req.url()}: ${req.failure()?.errorText}`));
    await page.goto(`${origin}/?test&seed=42`);
    await page.waitForFunction(() => window.glowfall?.stage.renderer.info.render.calls > 0);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.glowfall.core.rules.phase === 'aim');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.glowfall.core.rules.hitOrder.length >= 3 && window.glowfall.core.rules.phase === 'flight');
    const state = await page.evaluate(() => {
      const g = window.glowfall;
      const field = document.querySelector('#viewport').getBoundingClientRect();
      const top = document.querySelector('.hud-top').getBoundingClientRect();
      const bottom = document.querySelector('.hud-bottom').getBoundingClientRect();
      return { layout: document.querySelector('#app').dataset.layout, phase: g.core.rules.phase,
        hits: g.core.rules.hitOrder.length, active: g.core.physics.balls.length, score: g.core.rules.shotScore,
        field: field.toJSON(), top: top.toJSON(), bottom: bottom.toJSON() };
    });
    assert.equal(state.layout, name);
    assert.equal(state.phase, 'flight');
    assert.ok(state.active > 0);
    if (name === 'portrait') assert.ok(state.field.top >= state.top.bottom - 1 && state.field.bottom <= state.bottom.top + 1);
    const file = new URL(`../docs/media/${name}.png`, import.meta.url).pathname;
    await page.screenshot({ path: file });
    assert.deepEqual(failures, []);
    console.log(`${name}: ${width}x${height}; phase=${state.phase}; hits=${state.hits}; balls=${state.active}; shotScore=${state.score}; errors=0; ${file}`);
    await page.close();
  }
} finally { await browser.close(); }
