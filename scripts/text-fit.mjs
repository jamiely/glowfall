import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

// npm run dev must already be running. Freeze the game, not its real presentation markup.
const origin = process.env.GLOWFALL_URL ?? 'http://127.0.0.1:5188';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] });
let failures = 0;
const shots = new URL('../.shots/', import.meta.url);
await mkdir(shots, { recursive: true });
try {
  for (const [width, height] of [[1050, 1680], [720, 1280], [720, 1680], [1680, 1050]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on('pageerror', error => { console.error(error); failures++; });
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = cb => raf(t => { if (!window.freezeGame) cb(t); });
    });
    await page.goto(`${origin}/?test&seed=42`);
    await page.waitForFunction(() => window.glowfall?.stage.renderer.info.render.calls > 0);
    await page.evaluate(async () => { await document.fonts.ready; window.freezeGame = true; });
    const check = async (name, selector, windowBounds = false, time = 400) => {
      const errors = await page.evaluate(({ selector, windowBounds, time }) => {
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = time; }
        const field = document.querySelector('#viewport').getBoundingClientRect();
        const bounds = windowBounds ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : field;
        const errors = [];
        const test = (rect, label) => {
          if (rect.width && rect.height && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1))
            errors.push(`${label}: [${[rect.left, rect.top, rect.right, rect.bottom].map(n => n.toFixed(1))}] outside [${[bounds.left, bounds.top, bounds.right, bounds.bottom].map(n => n.toFixed(1))}]`);
        };
        for (const el of document.querySelectorAll(selector)) {
          if (!el.checkVisibility()) continue;
          test(el.getBoundingClientRect(), el.tagName + ' ' + el.textContent);
          // Blocks can fit while their glyphs overflow. Include text ranges and descendants too.
          for (const child of [el, ...el.querySelectorAll('*')]) {
            test(child.getBoundingClientRect(), child.tagName);
            for (const node of child.childNodes) if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
              const range = document.createRange(); range.selectNodeContents(node);
              for (const rect of range.getClientRects()) test(rect, node.textContent);
            }
          }
        }
        return errors;
      }, { selector, windowBounds, time });
      if (errors.length) { failures++; console.error(`FAIL ${width}x${height} ${name}\n  ${errors.join('\n  ')}`); }
    };
    const shot = async name => { if (width < height) await page.screenshot({ path: new URL(`${width}x${height}-${name}.png`, shots).pathname }); };
    await check('title', '.overlay h1, .overlay p, .overlay-action'); await shot('title');
    for (const [name, phase, attract, initials] of [
      ['HIGH SCORE', 'game-over', null, true], ['HALL OF GLOW', 'title', 'scores'],
      ['HOW TO PLAY', 'title', 'how'], ['FIELD CLEARED', 'level-clear'],
      ['ALL ACTS COMPLETE', 'complete'], ['BEAUTIFUL FALL', 'game-over'],
    ]) {
      await page.evaluate(({ phase, attract, initials }) => {
        const g = window.glowfall;
        g.core.rules.phase = phase;
        g.hud.update(g.core, g.sound, false, { credits: g.credits, scores: [],
          initials: initials ? { text: 'WWW', index: 1, progress: () => 0 } : null,
          continueSeconds: null, attract: attract ?? null, now: performance.now() / 1000 });
        // The party normally hides FIELD CLEARED; measure its typography as well.
        document.querySelector('.overlay').dataset.kind = 'game-over';
      }, { phase, attract, initials });
      await check(name, '.overlay h1, .overlay p, .overlay-action');
    }
    for (const extra of [
      '<div class="initials"><div class="initial">W</div><div class="initial">W</div><div class="initial">W</div></div>',
      '<ol class="high-scores">' + '<li><span>WWW</span><strong>9999999</strong></li>'.repeat(10) + '</ol>',
      '<div class="instructions">01 · PRESS WHEN THE ARROW POINTS WHERE YOU WANT<br>02 · LIGHT EVERY ORANGE TARGET<br>03 · CATCH THE BALL FOR ANOTHER SHOT</div>',
    ]) {
      await page.evaluate(extra => { document.querySelector('h1').innerHTML = 'HALL OF<span>GLOW</span>'; document.querySelector('h1').style.setProperty('--len', '7'); document.querySelector('#arcade-extra').innerHTML = extra; }, extra);
      await check('arcade extra', '.overlay-card, .initials, .instructions, .high-scores');
    }
    await page.evaluate(() => { document.querySelector('#overlay').hidden = true; });
    for (const text of ['NICE!!', 'WILD!!', 'BONKERS!!', 'UNREAL!!!', 'OVERTIME!!!', 'FREE BALL!', 'SWEET!!', 'SHOCKWAVE', 'MULTIBALL', 'BIG BALL', 'JAWBREAKER!', 'BOUNCY!', 'SPRINKLE!', 'TAFFY!', 'SPLIT!', 'LAST ONE!', 'LAST 2!', 'LAST 3!']) {
      await page.evaluate(text => window.glowfall.stage.shouts.shout(text, 2, performance.now() / 1000, text === 'OVERTIME!!!' ? 'ラストチャンス!' : 'キラキラ!', text === 'SWEET!!' ? 'party' : ''), text);
      await check(text, '.shout b, .shout span');
      if (text === 'UNREAL!!!') await shot('stamp');
    }
    // A power stamp must not be wiped by a hit cheer in the same frame (a green peg as the fifth hit).
    const kept = await page.evaluate(() => { const s = window.glowfall.stage.shouts; s.reset(); s.stamp('FIREBALL!', 2, 100); s.hits(5, 2, 100);
      const held = document.querySelector('.shout b')?.textContent; s.hits(5, 2, 100.7); return [held, document.querySelector('.shout b')?.textContent]; });
    if (kept[0] !== 'FIREBALL!' || kept[1] !== 'NICE!!') { failures++; console.error(`FAIL ${width}x${height} stamp held: ${kept}`); }
    await page.evaluate(() => { const s = window.glowfall.stage.shouts; s.reset(); s.tally(['UNUSED BALLS +100,000', '+3 BALLS']); s.tallyScore(9999999); s.shout('SWEET!!', 2, 0, 'あまーい!', 'party'); });
    await check('clear tally', '.tally strong, .tally li, .shout b, .shout span', false, 1400); await shot('tally');
    await page.evaluate(() => { const s = window.glowfall.stage.shouts; s.reset(); s.levelWipe(); });
    await check('wipe', '.wipe b, .wipe span');
    for (const y of [2, 10]) {
      await page.evaluate(y => { const s = window.glowfall.stage.shouts; s.reset(); document.querySelector('.wipe').hidden = true; s.overtime(y, 0); }, y);
      await check('cutin', '.cutin-words b, .cutin-words span, .shout b, .shout span', false, 650);
    }
    await page.evaluate(() => {
      document.querySelector('#prompt').textContent = 'ALL LEVELS CLEARED · PRESS SPACE';
      document.querySelector('#subtitle').textContent = 'SUGAR SUN · EXTENDED GUIDE · OVERTIME +100,000';
    });
    await check('HUD', '.hud-top, .hud-bottom, #prompt, #subtitle', true);
    await page.evaluate(() => {
      const g = window.glowfall; g.core.rules.phase = 'aim'; g.core.rules.ballQueue = ['comet', 'jawbreaker'];
      g.hud.update(g.core, g.sound, false, { credits: g.credits, scores: [], initials: null, continueSeconds: null, attract: null, now: 0 });
    });
    await check('NEXT · JAWBREAKER', '#subtitle', true);
    await page.evaluate(() => { document.querySelectorAll('.bucket-label').forEach(el => { el.hidden = false; }); });
    await check('bucket labels', '.bucket-label');
    console.log(`${width}x${height}: checked titles, arcade extras, 18 stamps, tally, wipe, both cutins, HUD, buckets`);
    await page.close();
  }
} finally { await browser.close(); }
console.log(`${failures ? 'FAIL' : 'PASS'}: ${failures} overflowing cases`);
process.exitCode = failures ? 1 : 0;
