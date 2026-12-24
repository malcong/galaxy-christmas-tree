import assert from 'node:assert/strict';
import test from 'node:test';
import { BlessingFinale } from '../src/ui/BlessingFinale.js';
import { Controls } from '../src/ui/Controls.js';
import { sanitizeManifest } from '../supabase/functions/tree-share/validation.mjs';

test('keeps optional firework text in shared blessings and bounds both fields', () => {
  const shareId = '12345678-1234-4123-8123-123456789abc';
  const blessing = { to: '给你', lines: ['圣诞快乐'] };
  const manifest = { photos: [], files: [], blessing };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, blessing);

  manifest.blessing = {
    ...blessing,
    sender: '  小雪  ',
    fireworkText: '  愿你 天天开心' + '！'.repeat(24),
  };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, {
    ...blessing,
    sender: '小雪',
    fireworkText: ('愿你 天天开心' + '！'.repeat(24)).slice(0, 24),
  });

  manifest.blessing = { ...blessing, sender: '雪'.repeat(20), fireworkText: ' ' };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, {
    ...blessing,
    sender: '雪'.repeat(16),
  });
});

test('the show without photos mixes single and consecutive bursts half a second apart', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const noop = () => {};
  let frame;
  globalThis.requestAnimationFrame = (render) => { frame = render; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  for (const [width, height, count, minRadius] of [[390, 844, 14, 90], [1280, 720, 16, 155]]) {
    let now = 0;
    let radius = 0;
    const greetingSizes = [];
    const flashes = new Map();
    const ctx = {
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 30 }),
      getImageData: () => ({ data: [] }),
      setTransform: noop, clearRect: noop, fillRect: noop, fillText(text) {
        assert.match(this.font, /"Great Vibes"/);
        greetingSizes.push([text, parseFloat(this.font.split(' ')[1])]);
      }, strokeText: noop,
      beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
      drawImage(_sprite, left, top, diameter) {
        const x = Math.round(left + diameter / 2);
        const y = Math.round(top + diameter / 2);
        if (_sprite.width === 48 && diameter >= 40 && !flashes.has(`${x},${y}`)) flashes.set(`${x},${y}`, { x, y, now });
        if (now === 1080 && this.strokeStyle === '#ffc877') {
          const first = flashes.values().next().value;
          radius = Math.max(radius, Math.hypot(x - first.x, y - first.y));
        }
      },
    };
    const canvas = { getContext: () => ctx, setAttribute: noop };
    globalThis.window = { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: false }) };
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    const finale = new BlessingFinale(canvas, () => ({ accent: '#ffd082', textColor: '#fff7e2' }));
    const complete = t.mock.fn();
    Controls.prototype.playFireworksWithoutPhotos.call({ finale, blessing: {} }, complete);

    for (; frame && now <= 16000; now += 40) frame(now);

    const sideBursts = [...flashes.values()];
    const [mainBurst, ...echoes] = sideBursts.splice(count);
    assert.deepEqual(greetingSizes, width > height
      ? [["Merry Christmas", Math.min(width * .155, height * .265, 296)]]
      : [["Merry", width * .125], ["Christmas", width * .125]]);
    assert.equal(echoes.length, width > height ? 3 : 0);
    assert.ok(echoes.every(flash => Math.abs(flash.x - width / 2) > width * .32));
    assert.equal(mainBurst.x, Math.round(width * .5));
    assert.equal(mainBurst.y, Math.round(height * (width > height ? .43 : .34)));
    // Text appears 300 ms after the central flash, then lasts 5.5 seconds.
    assert.ok(Math.abs(now - 40 - mainBurst.now - 5800) <= 40);
    assert.equal(sideBursts.length, count);
    assert.ok(radius > minRadius, `Burst radius ${radius} should exceed ${minRadius}`);
    for (let index = 1; index < sideBursts.length; index++) {
      const gap = sideBursts[index].now - sideBursts[index - 1].now;
      assert.ok(gap >= 460 && gap <= 540, `Unexpected gap of ${gap} ms`);
    }
    const sides = sideBursts.map(({ x }) => x < width / 2 ? 'L' : 'R').join('');
    for (const pattern of ['LL', 'RR', 'LRL', 'RLR']) {
      assert.ok(sides.includes(pattern), `Missing ${pattern} in ${sides}`);
    }
    assert.equal(complete.mock.callCount(), 1);
  }
});

function mockOpening(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const element = () => ({
    children: [],
    textContent: '',
    classList: { add: t.mock.fn(), remove() {}, toggle() {}, contains: () => true },
    appendChild(child) { this.children.push(child); },
    remove() {},
  });
  globalThis.document = { createElement: element };
  globalThis.localStorage = { getItem: () => null };
  globalThis.requestAnimationFrame = () => {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.requestAnimationFrame;
  });

  return Object.assign(Object.create(Controls.prototype), {
    blessing: { to: '雪', lines: ['祝福', ''] },
    blessingModal: element(), photoModal: element(),
    introPoetry: element(),
    poetryToEl: element(),
    poetryLinesEl: element(),
    poetryRunId: 0,
    poetryTimers: [],
    experience: {
      mode: 'TREE', photoFireworks: { playing: false },
      photoWall: { items: [] },
      startPhotoFireworks: t.mock.fn(() => true),
    },
    finale: { cancel() {}, play: t.mock.fn() },
    _preloadBlessingFonts: async () => true,

  });
}

for (const sample of [0, .5, 1199 / 1200]) {
  test('holds rotation and launches one uninterrupted show at ' + (1800 + 1200 * sample) + ' ms', async t => {
    const controls = mockOpening(t);
    if (sample === .5) controls.blessing = controls._loadBlessing();
    t.mock.method(Math, 'random', () => sample);
    await controls.playIntroPoetry();
    t.mock.timers.tick(1799 + 1200 * sample);
    assert.ok(controls.poetryLinesEl.children[0].textContent.length);
    assert.equal(controls.experience.holdTree, true);
    assert.equal(controls.experience.startPhotoFireworks.mock.callCount(), 0);
    t.mock.timers.tick(1);
    assert.equal(controls.experience.holdTree, false);
    t.mock.timers.tick(10000);
    assert.equal(controls.experience.startPhotoFireworks.mock.callCount(), 1);
  });
}

test('cancelling the opening stops its playback and pending fireworks', async (t) => {
  const controls = mockOpening(t);
  const playback = [];
  controls.onOpeningPlaybackChange = () => playback.push(controls.openingPlaying);
  await controls.playIntroPoetry();
  t.mock.timers.tick(1000);
  controls.cancelIntroPoetry();
  t.mock.timers.tick(10000);
  assert.deepEqual(playback, [true, false]);
  assert.equal(controls.experience.startPhotoFireworks.mock.callCount(), 0);
});
