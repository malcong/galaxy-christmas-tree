import assert from 'node:assert/strict';
import test from 'node:test';
import { Experience } from '../src/scene/Experience.js';

function scene(rotated = false) {
  globalThis.document = { addEventListener() {}, body: { classList: { contains: () => rotated } } };
  globalThis.window = { addEventListener() {} };
  const view = Object.assign(Object.create(Experience.prototype), {
    mode: 'TREE', introCompleted: true, dragging: new Map(),
    canvas: { clientHeight: 720, addEventListener() {}, setPointerCapture() {} },
    targetYaw: 0, targetPitch: 0.36, targetDistance: 23,
    photoFireworks: { playing: false, stop() { this.playing = false; } },
    onSwipeUp() { this.photoFireworks.playing = true; },
    triggerSparkAtClient() {}, onFocusChange() {}, onReticleUpdate() {}, _emitStatus() {},
  });
  view._bindEvents();
  return view;
}

function point(x, y, timeStamp, pointerType = 'touch', pointerId = 1) {
  return { clientX: x, clientY: y, pointerType, pointerId, timeStamp, button: 0 };
}

function swipe(view, end, type = 'pointerup') {
  view._onPointerDown(point(250, 300, 0, end.pointerType));
  view._onPointerMove(end);
  view._onPointerUp({ ...end, type });
}

test('mouse lift launches and touch down returns without tilting the camera', () => {
  const view = scene();
  swipe(view, point(260, 150, 210, 'mouse'));
  assert.ok(view.photoFireworks.playing);
  swipe(view, point(250, 450, 180));
  assert.equal(view.photoFireworks.playing, false);
  assert.equal(view.targetPitch, 0.36);
  assert.equal(view.targetYaw, 0);
});

test('landscape keeps the nebula during rotation and gathers on a downward swipe', () => {
  const view = scene(true);
  swipe(view, point(350, 300, 170));
  assert.ok(view.photoFireworks.playing);
  view.setMode('SCATTER');
  swipe(view, point(250, 450, 200));
  assert.equal(view.mode, 'SCATTER');
  assert.notEqual(view.targetYaw, 0);
  swipe(view, point(120, 300, 140));
  assert.equal(view.mode, 'TREE');
});

test('slow, diagonal, cancelled and multi-touch gestures do not launch', () => {
  const view = scene();
  swipe(view, point(250, 160, 800));
  assert.notEqual(view.targetPitch, 0.36);
  swipe(view, point(390, 160, 120));
  assert.notEqual(view.targetYaw, 0);
  swipe(view, point(250, 150, 200), 'pointercancel');
  view._onPointerDown(point(250, 300, 0));
  view._onPointerDown(point(270, 300, 10, 'touch', 2));
  view._onPointerMove(point(250, 100, 100));
  view._onPointerUp({ ...point(250, 100, 125), type: 'pointerup' });
  assert.notEqual(view.targetDistance, 23);
  assert.equal(view.photoFireworks.playing, false);
});

test('only a downward swipe gathers the nebula from portrait touch or desktop mouse', () => {
  for (const pointer of ['touch', 'mouse']) {
    const view = scene();
    view.setMode('SCATTER');
    swipe(view, point(250, 150, 160, pointer));
    assert.equal(view.mode, 'SCATTER');
    assert.equal(view.photoFireworks.playing, false);
    swipe(view, point(250, 450, 160, pointer));
    assert.equal(view.mode, 'TREE');
  }
});
