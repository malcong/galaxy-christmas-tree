import assert from 'node:assert/strict';
import test from 'node:test';
import { autoPlan, fitRenderSize, FrameBudget } from '../src/scene/AdaptiveQuality.js';
import { TreeParticles } from '../src/scene/TreeParticles.js';
import { THEMES } from '../src/config/themes.js';
import { HandController } from '../src/interaction/HandController.js';
import { CabinReceiver } from '../src/interaction/CabinLink.js';

test('frame budget waits through a short hitch, reduces persistent load and recovers slowly', () => {
  const budget = new FrameBudget(true);
  const feed = (seconds, fps, gestures = false) => {
    for (let i = 0; i < seconds * fps; i++) budget.sample(1 / fps, gestures);
  };
  assert.equal(budget.level, 2);
  budget.sample(0.25, false);
  feed(2, 60);
  assert.equal(budget.level, 2);
  feed(4, 23);
  assert.equal(budget.level, 1);
  feed(2, 12);
  assert.equal(budget.level, 0);
  feed(5, 60);
  assert.equal(budget.level, 0);
  feed(16, 60);
  assert.equal(budget.level, 1);
  feed(42, 60, true);
  assert.equal(budget.level, 1);
  budget.reset();
  assert.equal(budget.fast, 0);
  assert.equal(budget.slow, 0);
});

test('high-DPI wide screens hold the intended aspect and pixel budget with or without gestures', () => {
  for (const [width, height] of [[2560,720],[2880,1620],[1920,720],[1280,720],[1024,600],[375,812]]) {
    for (const level of [0,1,2,3]) {
      for (const gestures of [true,false]) {
        const plan = autoPlan(level, gestures);
        if (gestures) assert.ok(plan.particles <= 0.5);
        const [w,h] = fitRenderSize(width, height, 2.5, plan);
        assert.ok(Math.abs((w/h) / (width/height) - 1) < 0.003);
        assert.ok(w * h <= plan.pixels * 1.003);
        assert.ok(Math.max(w, h) <= plan.maxSide);
      }
    }
  }
});

test('changing the particle fraction preserves all groups, indices and GPU buffers', () => {
  const tree = new TreeParticles(THEMES.classicEmerald);
  const count = tree.rebuild(0.20);
  const { index, attributes } = tree.geometry;
  const kinds = attributes.aKind.array;
  assert.equal(new Set(index.array).size, count - 1);
  for (const level of [2,0,1,3]) {
    tree.setDrawFraction(autoPlan(level, false).particles);
    assert.equal(tree.geometry.index, index);
    assert.equal(tree.geometry.attributes.position, attributes.position);
    assert.equal(tree.particleCount - 1, tree.geometry.drawRange.count);
    const ids = index.array.subarray(0, tree.geometry.drawRange.count);
    const active = new Set(Array.from(ids, id => kinds[id]));
    for (const kind of [0,1,2,4,5,8,14]) assert.ok(active.has(kind));
  }
  assert.equal(tree.particleCount, count);
  tree.dispose();
});

test('paired display follows the same camera actions and releases a pinch on signal loss', () => {
  const commands = [];
  let photos = true;
  const receiver = Object.assign(Object.create(CabinReceiver.prototype), {
    lastTime: 0, lastSpark: -Infinity, pinching: false,
    options: {
      hasPhotos: () => photos, onGestureLabel() {}, onFrame() {},
      onPinchGrab: (x,y) => commands.push(['grab', x, y]),
      onPinchSpark: () => commands.push('spark'),
      onPinchRelease: () => commands.push('release'),
      onModeCommand: mode => commands.push(mode),
      onFireworksGesture: () => commands.push('FIRE'),
    },
  });
  const hand = { detected: true, pointerX: 0.25, pointerY: 0.125 };
  receiver.apply({ ...hand, command: 'SCATTER' }, 100);
  receiver.apply({ ...hand, pinching: true }, 200);
  receiver.apply({ ...hand, pinching: true }, 300);
  receiver.apply({ detected: false }, 400);
  photos = false;
  receiver.apply({ ...hand, pinching: true }, 500);
  receiver.apply({ ...hand, pinching: true }, 550);
  receiver.apply({ ...hand, command: 'TREE' }, 800);
  receiver.apply({ ...hand, command: 'FIRE' }, 1700);
  assert.deepEqual(commands, ['SCATTER', ['grab', -0.5, 0.75], 'release', 'spark', 'TREE', 'release', 'FIRE']);
});

test('closing the camera while permission is pending stops a late stream', async () => {
  const oldMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  let grant, stopped = false;
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: () => new Promise(resolve => { grant = resolve; }),
  } });
  const cancel = globalThis.cancelAnimationFrame;
  globalThis.cancelAnimationFrame = () => {};
  try {
    const controller = Object.assign(Object.create(HandController.prototype), {
      onStateChange() {}, onFrame() {}, video: {}, handState: {},
    });
    const pending = controller.start();
    controller.stop();
    grant({ getTracks: () => [{ stop: () => { stopped = true; } }] });
    await pending;
    assert.equal(stopped, true);
    assert.equal(controller.enabled, false);
    assert.equal(controller.loading, false);
    assert.equal(controller.video.srcObject, null);
  } finally {
    if (oldMedia) Object.defineProperty(navigator, 'mediaDevices', oldMedia);
    else delete navigator.mediaDevices;
    if (cancel) globalThis.cancelAnimationFrame = cancel;
    else delete globalThis.cancelAnimationFrame;
  }
});
