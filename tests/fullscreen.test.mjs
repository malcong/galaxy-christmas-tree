import assert from 'node:assert/strict';
import test from 'node:test';
import { Controls } from '../src/ui/Controls.js';

function setup(t, native) {
  const classes = new Set();
  const preview = [];
  const element = {
    async requestFullscreen() { document.fullscreenElement = this; },
  };
  globalThis.document = {
    fullscreenEnabled: native,
    documentElement: element,
    async exitFullscreen() { document.fullscreenElement = null; },
    body: { classList: {
      toggle: (key, flag) => flag ? classes.add(key) : classes.delete(key),
      contains: key => classes.has(key),
      remove: key => classes.delete(key),
    } },
  };
  t.after(() => { delete globalThis.document; });
  const controls = Object.assign(Object.create(Controls.prototype), {
    btnFull: { classList: { toggle() {} }, setAttribute() {} },
    experience: { canvas: { focus() {} } },
    handController: { setPreviewVisible: flag => preview.push(flag) },
    setToolbarHidden(hidden) { this.toolbarHidden = hidden; },
  });
  return { controls, classes, preview };
}

for (const native of [true, false]) {
  test('fullscreen keeps taps immersive and exits on nearby double tap, native=' + native, async t => {
    const { controls, classes, preview } = setup(t, native);
    const tap = (timeStamp, clientX) => controls.handleFullscreenTap({ timeStamp, clientX, clientY: 90 });
    assert.equal(tap(0, 120), false);
    await controls._toggleFullscreen();
    assert.equal(Boolean(document.fullscreenElement), native);
    assert.equal(controls.toolbarHidden, true);
    assert.equal(tap(100, 120), true);
    assert.equal(tap(220, 500), true);
    assert.equal(tap(900, 501), true);
    assert.ok(classes.has('scene-fullscreen'));
    assert.equal(tap(1050, 500), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(!classes.has('scene-fullscreen'));
    assert.deepEqual(preview, [false, true]);
  });
}

test('system exit leaves a previously collapsed camera preview closed', async t => {
  const { controls, classes, preview } = setup(t, true);
  controls.camCollapsed = true;
  await controls._toggleFullscreen();
  await document.exitFullscreen();
  controls.syncFullscreenUI();
  assert.equal(classes.has('scene-fullscreen'), false);
  assert.deepEqual(preview, [false, false]);
});
