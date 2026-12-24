// Use a temporary browser profile with a mocked preload bridge. No live hooks or CLI.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const base = path.resolve(__dirname, '..');
const assets = fs.existsSync(path.join(base, 'assets')) ? base : path.resolve(base, '../资源');
const file = name => pathToFileURL(path.join(assets, 'assets', name + '.png')).href;
const cfg = {
  useRiggedDefault: true, idleMotion: true, touchFeedback: true, cursorTilt: true,
  modeParts: {
    idle: {
      body: file('parts/body'), tail: file('parts/tail'), ahoge: file('parts/ahoge'),
      earL: file('parts/ear-l'), earR: file('parts/ear-r')
    }
  },
  resolvedIdleImage: file('neko-idle'), fallbackImage: file('neko-idle'),
  resolvedReadingImage: file('neko-reading'), resolvedDrawingImage: file('neko-drawing'),
  resolvedDoneImage: file('neko-done'), resolvedSealImage: file('neko-seal'), size: 160,
  soundEnabled: false, customModes: [{ modeKey: 'sleep', minDurationMs: 0 }], bubbleMode: 'random',
  bubbles: [{ text: '今天也辛苦了。' }, { text: '休息一下吧。' }], side: 'right', vert: 'bottom'
};
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 540, height: 700 } });
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on('pageerror', e => { errors.push(e.message); console.log(e.message); });
    await p.route(/^https?:/, route => route.abort());
    await p.addInitScript(data => {
      window.model = data;
      window.events = {};
      window.nekoAPI = new Proxy({
        getConfig: async () => model,
        saveConfig: async obj => Object.assign(model, obj)
      }, { get: (target, k) => target[k] || ((cb) => { if (k.startsWith('on')) events[k] = cb; }) });
    }, cfg);
    const load = name => p.goto(pathToFileURL(path.join(base, 'renderer', name + '.html')).href);
    await load('settings');
    await p.locator('a[href="#section-2"]').click();
    await p.locator('#cursorTilt').uncheck();
    await p.locator('#snapDistance').fill('0');
    await p.locator('#doneVolume').fill('0.25');
    await p.locator('#bubble-list button[title="下移"]').first().click();
    await p.locator('#btn-save').click();
    assert.deepEqual(await p.evaluate(() => [model.cursorTilt, model.snapDistance, model.doneVolume, model.bubbles[0].text]), [false, 0, .25, cfg.bubbles[1].text]);
    for (const width of [460, 540]) {
      await p.setViewportSize({ width, height: 700 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await p.locator('a[href="#section-2"]').click();
    if (process.env.NEKO_SHOTS) await p.screenshot({ path: path.join(process.env.NEKO_SHOTS, 'settings.png') });
    console.log('PASS settings, save, bubble ordering, narrow and normal layout');
    await load('index');
    await p.waitForFunction(() => document.querySelector('#part-body').naturalWidth > 0);
    await p.evaluate(() => { getSpecialEventPool = () => null; getTimeContextPool = () => null; });
    const wrap = p.locator('#mascot-wrap');
    await wrap.click({ position: { x: 105, y: 42 } });
    assert.ok(await wrap.evaluate(el => el.classList.contains('pet-nuzzle')));
    const line = await p.locator('#bubble-text').textContent();
    await wrap.click({ position: { x: 21, y: 123 } });
    assert.ok(await p.locator('#part-tail').evaluate(el => el.classList.contains('anim-turbo')));
    assert.notEqual(await p.locator('#bubble-text').textContent(), line);
    await p.evaluate(() => events.onOrientationChanged({ side: 'left', vert: 'top' }));
    await p.waitForTimeout(320);
    assert.ok(await p.evaluate(() => { const r = mascotWrap.getBoundingClientRect(); const point = localPoint({ clientX: r.left + 30, clientY: r.bottom - 25 }); return point.x > .7 && point.y < .2; }));
    console.log('PASS separate head/tail reactions, no immediate repeats and inverted coordinates');
    await p.evaluate(() => { events.onOrientationChanged({ side: 'right', vert: 'bottom' }); events.onStateChanged({ mode: 'reading' }); events.onStateChanged({ mode: 'drawing' }); events.onTaskDone({ resume: { mode: 'reading' } }); });
    await p.waitForTimeout(1600);
    assert.equal(await p.evaluate(() => getEffectiveVisualMode()), 'done');
    if (process.env.NEKO_SHOTS) await p.screenshot({ path: path.join(process.env.NEKO_SHOTS, 'pet.png'), omitBackground: true });
    assert.equal(await p.evaluate(() => { hideBubble(); return getEffectiveVisualMode(); }), 'reading');
    await p.evaluate(() => { events.onStateChanged({ mode: 'wait' }); events.onStateChanged({ mode: 'sleep' }); events.onStateChanged({ mode: 'idle' }); });
    assert.equal(await p.evaluate(() => getEffectiveVisualMode()), 'idle');
    console.log('PASS queued animation cancellation, resume and zero-duration transitions');
    await p.evaluate(() => events.onConfigUpdated({ ...model, idleImage: 'new.png', resolvedIdleImage: model.resolvedReadingImage }));
    await p.waitForFunction(() => document.querySelector('.mascot-layer.active')?.src === model.resolvedReadingImage);
    await p.evaluate(() => events.onConfigUpdated({ ...model, idleImage: 'bad.png', resolvedIdleImage: 'data:image/png;base64,AA==' }));
    await p.waitForFunction(() => document.querySelector('.mascot-layer.active')?.src === model.fallbackImage);
    assert.deepEqual(errors, []);
    console.log('PASS custom skin and failed image fallback');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
