import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Experience } from '../src/scene/Experience.js';
import { advanceScatter, frameSeconds, treeGrowth } from '../src/scene/ShowTiming.js';
import { TreeParticles } from '../src/scene/TreeParticles.js';
import { THEMES } from '../src/config/themes.js';

test('show time follows slow frames and resets after the tab returns', () => {
  assert.equal(frameSeconds(4100, null), 0);
  assert.equal(frameSeconds(4500, 4100), 0.4);
  assert.equal(frameSeconds(18000, 4500), 0.65);
  assert.equal(frameSeconds(18001, undefined), 0);
  for (const fps of [2, 10, 24, 60, 120]) {
    let elapsed = 0;
    for (let frame = 0; frame < 4 * fps; frame++) {
      elapsed += frameSeconds(1000 * (frame + 1) / fps, 1000 * frame / fps);
    }
    assert.ok(Math.abs(elapsed - 4) < 1e-6);
  }
});

test('a partial galaxy transition can reverse smoothly or skip with reduced motion', () => {
  const half = advanceScatter(0, 1, 0.68, false);
  assert.equal(half, 0.5);
  assert.equal(advanceScatter(half, 0, 0.34, false), 0.25);
  assert.equal(advanceScatter(half, 0, 1, false), 0);
  assert.equal(advanceScatter(half, 1, 0, true), 1);
  assert.equal(advanceScatter(half, 0, 0, true), 0);
});

test('the water reflection and star flare follow the projected tree across screen sizes', () => {
  const uniforms = Object.fromEntries([
    'u_moonVisibility', 'u_waterLevel', 'u_starY', 'u_scatter', 'u_intro', 'u_treeVisibility', 'u_starVisibility',
  ].map(key => [key, {}]));
  for (const [width, height] of [[375, 667], [390, 844], [768, 1024], [1440, 900], [844, 390]]) {
    const camera = new THREE.PerspectiveCamera(47, width / height, 0.1, 180);
    const view = Object.assign(Object.create(Experience.prototype), {
      camera, canvas: { clientWidth: width, clientHeight: height }, mobile: width < 900,
      scatterFactor: 0, introProgress: 1, reducedMotion: true,
      compositeMat: { uniforms }, photoFireworks: { hasPhotos: false },
    });
    view._resetIntro();
    view._updateCamera();
    assert.equal(uniforms.u_moonVisibility.value, 0);
    view.introProgress = 1;
    view._updateCamera();
    camera.updateMatrixWorld();
    assert.equal(uniforms.u_moonVisibility.value, 1);
    const project = y => 0.5 + 0.5 * new THREE.Vector3(0, y, 0).project(camera).y;
    assert.ok(Math.abs(project(9.93) - uniforms.u_starY.value) < 1e-6);
    assert.ok(Math.abs(project(0) - uniforms.u_waterLevel.value) < 1e-6);
    assert.ok(project(9.93) < (width < height ? 0.75 : 0.91));
    assert.ok(project(0) > 0.20);
    view.scatterFactor = 1;
    view._updateCamera();
    assert.equal(uniforms.u_starVisibility.value, 0);
    assert.equal(uniforms.u_moonVisibility.value, 0);
    assert.equal(uniforms.u_treeVisibility.value, 0);
  }
});

test('the new branch tiers and spiral arms have finite coordinates at each quality', () => {
  const tree = new TreeParticles(THEMES.classicEmerald);
  for (const scale of [0.12, 0.30, 0.56]) {
    tree.rebuild(scale);
    for (const attr of Object.values(tree.geometry.attributes)) {
      assert.equal(attr.count + 1, tree.particleCount);
      assert.ok(attr.array.every(Number.isFinite));
    }
  }
  tree.dispose();
});

test('the first two seconds belong to drifting particles on first play and replay', () => {
  for (const time of [0, 0.5, 1.999, 2]) assert.equal(treeGrowth(time, false), 0);
  assert.ok(Math.abs(treeGrowth(3.675, false) - .5) < 1e-6);
  assert.equal(treeGrowth(5.36, false), 1);
  assert.equal(treeGrowth(0, true), 1);
  assert.equal(treeGrowth(0, false), 0);
});
