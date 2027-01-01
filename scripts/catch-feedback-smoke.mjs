import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

const url = pathToFileURL(path.resolve('dist/index.html'));
url.search = '?test=1&seed=42';
const options = process.env.CHROMIUM_EXECUTABLE_PATH ? {
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
} : {};
const browser = await chromium.launch({ headless: true, ...options });
const errors = [];
try {
  for (const viewport of [{ width: 1050, height: 1680 }, { width: 393, height: 852 }]) {
    const mobile = viewport.width === 393;
    const context = await browser.newContext({ viewport, offline: true, deviceScaleFactor: 1,
      hasTouch: mobile, isMobile: mobile, reducedMotion: mobile ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(url.href);
    await page.waitForFunction(() => window.glowfall?.core);
    // Start and launch through the real input interface, not a test-only start.
    const action = async () => mobile ? page.locator('#viewport').tap() : page.keyboard.press('Space');
    await action();
    await page.waitForFunction(() => window.glowfall.core.rules.phase === 'aim');
    await action();
    await page.waitForFunction(() => window.glowfall.core.physics.balls.length === 1);
    const expected = await page.evaluate(() => {
      const { core, stage } = window.glowfall;
      // Observe actual stage popup requests, then put a real launch and a same-shot
      // child at the catcher's right-hand crossing. The subsequent real frame owns
      // collision, scoring, cue drain and rendering. No gameplay rules mocked.
      const seen = [];
      const original = stage.popups.show.bind(stage.popups);
      stage.popups.show = (text, at, style) => { seen.push({ text, x: at.x, y: at.y, style }); original(text, at, style); };
      window.catchPopups = seen;
      core.time = 1.375; // catcher near its right extreme
      const first = core.physics.balls[0];
      const x = core.catcher;
      Object.assign(first, { x: x - .1, y: 12.54, vx: 0, vy: 8 });
      const second = core.physics.spawn(x + .1, 12.54, 0, 8);
      second.shotId = first.shotId;
      return { x, stock: core.rules.balls };
    });
    await page.waitForFunction(() => window.catchPopups.some(x => x.text === 'CATCH +2,000'));
    const result = await page.evaluate(() => ({
      stock: window.glowfall.core.rules.balls,
      labels: window.catchPopups.filter(p => /CATCH|BALL/.test(p.text)),
      hud: document.querySelector('#balls').textContent,
      calm: document.documentElement.dataset.motion,
      zoom: window.glowfall.stage.camera.zoom,
    }));
    assert.equal(result.stock, expected.stock + 1);
    assert.match(result.hud, /10/);
    assert.deepEqual(result.labels.map(l => l.text), ['CATCH +2,000', '+1 BALL']);
    assert.ok(result.labels.every(l => Math.abs(l.x - expected.x) < .2 && l.y < -10));
    if (mobile) { assert.equal(result.calm, 'calm'); assert.equal(result.zoom, 1); assert.ok(result.labels.every(l => l.style.tilt === 0)); }
    if (process.env.SCREENSHOT_DIR) {
      await fs.mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
      await page.waitForTimeout(170); // popup reaches its readable hold
      await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, mobile ? 'catch-mobile.png' : 'catch-portrait.png') });
    }
    console.log(`${viewport.width}x${viewport.height}: real catch at x=${expected.x.toFixed(2)}, two children +2,000 and exactly +1 stock; ${result.calm}`);
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
