import * as THREE from 'three';
import { RNG } from './Random.js';

// 在 900 单位高的画布中构造远景。按实际宽高比布置月亮、林线和湖岸，
// 车机调节渲染分辨率时沿用同一块缓存，避免每帧重绘数万颗光点。
const HEIGHT = 900;
const HORIZON = 638;
const TAU = Math.PI * 2;
const GOLD = '#ffd18a';
const ICE = '#97dcff';

function glow(ctx, x, y, rx, ry, color, strength) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(0.35, color + '88');
  light.addColorStop(1, color + '00');
  ctx.globalAlpha = strength;
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function star(ctx, x, y, radius, color) {
  glow(ctx, x, y, 3 * radius, 3 * radius, color, 0.26);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : 0.16 * radius;
    ctx.lineTo(x + Math.cos(i * TAU / 8) * r * 0.78, y + Math.sin(i * TAU / 8) * r);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

// 月牙由两个相交圆弧围出。金尘沿椭圆轨道聚集，在暗边留出空隙。
function createMoon(rng) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 320;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.translate(160, 160);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 0, 0, 158, 158, '#d49665', 0.19);
  ctx.rotate(-0.59);
  ctx.beginPath();
  const angle = Math.acos(0.26);
  ctx.arc(0, 0, 45, angle, TAU - angle);
  ctx.arc(23.4, 0, 45, Math.PI + angle, Math.PI - angle, true);
  ctx.closePath();
  ctx.shadowColor = '#fbbc5b';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#feb848';
  ctx.fill();
  ctx.shadowBlur = 0;
  for (let i = 0; i < 420; i++) {
    const a = rng.between(angle, TAU - angle);
    const r = rng.normal(44, 4);
    ctx.globalAlpha = rng.between(0.15, 0.88);
    ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.4, 1.4);
  }
  ctx.globalAlpha = 1;
  ctx.rotate(0.12);
  for (let i = 0; i < 670; i++) {
    const a = rng.between(0.5, 3.7);
    const x = 101 * Math.cos(a);
    const y = 39 * Math.sin(a) + rng.normal(0, rng.rand() * 4.2);
    const size = rng.between(0.35, 1.65);
    ctx.globalAlpha = rng.between(0.18, 0.9);
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1;
  ctx.rotate(0.47);
  star(ctx, 11, -4, 9, '#fff1b1');
  star(ctx, 66, -14, 5, GOLD);
  star(ctx, -57, 59, 7, GOLD);
  return textureFrom(canvas);
}

function firmament(ctx, rng, width) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  for (const [t, color] of [[0,'#030618'],[0.32,'#08132f'],[0.58,'#143362'],
    [0.705,'#235174'],[0.71,'#0e2848'],[0.85,'#060c20'],[1,'#020510']]) {
    sky.addColorStop(t, color);
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, HEIGHT);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, width * 0.78, 474, width * 0.40, 360, '#454188', 0.44);
  glow(ctx, width * 0.56, 490, width * 0.25, 330, '#066987', 0.42);
  glow(ctx, width * 0.75, 561, width * 0.22, 106, '#ff7855', 0.26);
  glow(ctx, width * 0.13, 548, width * 0.31, 145, '#576579', 0.35);
  for (let i = 0; i < width * 2.05; i++) {
    const x = rng.rand() * width;
    const y = rng.rand() * HORIZON;
    const r = 0.36 + rng.rand() ** 8 * 1.61;
    ctx.fillStyle = rng.rand() < 0.22 ? GOLD : '#e1edff';
    ctx.globalAlpha = rng.between(0.18, 0.9);
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < width / 55; i++) {
    star(ctx, rng.rand() * width, rng.between(0, 476), rng.between(2, 6), rng.rand() < 0.46 ? GOLD : ICE);
  }

  // 悬在松林之上的弧形星河，由数条亮度、宽度各异的粒子流和薄雾组成。
  const arc = (f) => 455 - 509 * f * f + 44 * Math.sin(7 * f);
  for (let i = 0; i < 60; i++) {
    const f = rng.rand();
    glow(ctx, f * width, arc(f), 164, 103, i % 2 ? '#4256ac' : '#0f636f', 0.045 + 0.06 * f);
  }
  for (let i = 0; i < width * 5; i++) {
    const f = rng.rand();
    const r = rng.between(0.32, 1.49);
    const drift = 6 * Math.sin(f * 25 + i % 4) + rng.normal(0, 3 + rng.rand() ** 2 * 70);
    ctx.globalAlpha = rng.between(0.09, 0.53) * (0.24 + f);
    ctx.fillStyle = i % 6 === 0 ? GOLD : '#98baff';
    ctx.fillRect(f * width, arc(f) + drift, r, r);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function fir(ctx, rng, x, y, h, lit) {
  // 每层松枝有独立的枝展和下垂弧度，树尖在离散的冰晶间露出。
  const half = h * rng.between(0.19, 0.28);
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  for (const side of [-1, 1]) {
    for (let i = 1; i <= 10; i++) {
      const p = (side < 0 ? i : 11 - i) / 10;
      const branch = half * p ** 0.84 * rng.between(0.8, 1.14);
      const b = x + side * branch;
      const v = y - h * (1 - p);
      if (side > 0) ctx.lineTo(b, v);
      ctx.lineTo(x + side * branch * 0.49, v - h * 0.055);
      if (side < 0) ctx.lineTo(b, v);
    }
  }
  ctx.closePath();
  ctx.fillStyle = '#071831';
  ctx.fill();
  ctx.fillStyle = ICE;
  for (let i = 0; i < h * 1.09; i++) {
    const p = rng.rand();
    const side = rng.between(-1, 1);
    const size = rng.between(0.45, 1.75);
    ctx.globalAlpha = rng.between(0.24, 0.9) * (1 - 0.42 * p);
    ctx.fillRect(x + half * side * p ** 0.85, y - h * (1 - p + 0.06 * (1 - Math.abs(side))), size, size);
  }
  ctx.globalAlpha = 1;
  if (!lit) return;
  star(ctx, x, y - h, Math.min(6, h * 0.055), GOLD);
  for (let i = 0; i < h * 0.23; i++) {
    const p = rng.rand();
    const sx = x + half * p * Math.sin(p * 29);
    const sy = y - h * (1 - p);
    glow(ctx, sx, sy, 6, 6, '#ffa43c', 0.48);
    ctx.fillStyle = '#ffedb8';
    ctx.fillRect(sx, sy, 1.7, 1.7);
  }
}

function shore(ctx, rng, width, layer) {
  const ridge = (x) => {
    const f = x / width;
    const edge = Math.abs(f - 0.5) * 2;
    const curve = 0.72 + 0.2 * Math.sin(14 * f + layer * 1.4) + 0.1 * Math.cos(23 * f + layer);
    return HORIZON - (2 - layer) * 11 - (183 - layer * 62) * edge ** 0.76 * curve;
  };
  ctx.beginPath();
  ctx.moveTo(0, HORIZON);
  for (let x = 0; x <= width; x += 2) ctx.lineTo(x, ridge(x));
  ctx.lineTo(width, HORIZON);
  ctx.closePath();
  ctx.fillStyle = ['#112651', '#091b39', '#050f26'][layer];
  ctx.fill();

  // 稠密的蓝色霜线、细碎的流金灯火，共用湖岸曲线。
  for (let j = 0; j < 6; j++) {
    ctx.beginPath();
    for (let x = 0; x <= width; x += 4) {
      ctx.lineTo(x, ridge(x) + j * (3.5 + 2.7 * Math.sin(16 * x / width + layer)));
    }
    ctx.strokeStyle = j === 0 ? '#a7dcffbb' : '#6bbdff36';
    ctx.lineWidth = j === 0 ? 1.35 : 0.74;
    ctx.stroke();
  }
  for (let i = 0; i < width * 2.9; i++) {
    const x = rng.rand() * width;
    const y = ridge(x) + rng.normal(0, 1.7 + rng.rand() ** 2 * 11);
    const s = rng.between(0.5, 2.05);
    ctx.fillStyle = layer === 2 && i % 3 ? GOLD : ICE;
    ctx.globalAlpha = rng.between(0.2, 0.95);
    ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;
  if (layer < 2) {
    for (let x = 1; x < width; x += rng.between(6, 18)) {
      const edge = Math.abs(x / width - 0.5) * 2;
      const h = rng.between(10, layer ? 73 : 27) * edge;
      if (h > 6) fir(ctx, rng, x, ridge(x) + 4, h, false);
    }
    return;
  }
  for (const f of [0.009, 0.054, 0.084, 0.174, 0.219, 0.27, 0.72, 0.776, 0.849, 0.91, 0.942, 0.98]) {
    const x = width * f;
    const h = rng.between(78, 205) * Math.abs(2 * f - 1) * Math.min(1, width / 1100);
    fir(ctx, rng, x, ridge(x) + 6, h, h > 54 && rng.rand() < 0.75);
  }

  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < width / 7; i++) {
    const x = rng.rand() * width;
    const y = ridge(x) + rng.normal(10, 4);
    const s = rng.between(1, 3.2);
    glow(ctx, x, y, s * 4.8, s * 4, '#f18f39', 0.41);
    ctx.fillStyle = '#ffe09d';
    ctx.fillRect(x, y, s, s);
    // 湖面把每盏灯拉成不等长的水平光斑。
    for (let j = 0; j < 10; j++) {
      const z = rng.rand() ** 2;
      ctx.globalAlpha = (1 - z) * 0.56;
      ctx.fillRect(x + rng.normal(0, 2 + z * 11), HORIZON + z * 136, s + z * 9, rng.between(0.4, 1.7));
    }
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < width * 1.2; i++) {
    const x = rng.rand() * width;
    const z = rng.rand() ** 1.55;
    ctx.fillStyle = '#7ac4ff';
    ctx.globalAlpha = rng.rand() * (1 - z) * 0.23;
    ctx.fillRect(x, HORIZON + z * 183, rng.rand() * (4 + 32 * z), 0.95);
  }
}

export function createLandscape(aspect) {
  const canvas = document.createElement('canvas');
  const width = Math.min(4096, Math.max(2, Math.round(HEIGHT * aspect / 2) * 2));
  const scale = Math.min(1, 2560 / width);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(HEIGHT * scale);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(scale, scale);
  const rng = new RNG(251225);
  firmament(ctx, rng, width);
  const moon = createMoon(rng);
  for (let layer = 0; layer < 3; layer++) shore(ctx, rng, width, layer);
  const portrait = aspect <= 1;
  const size = 320 * (portrait ? 0.52 : Math.min(1, width / 1350));
  const moonRect = new THREE.Vector4(portrait ? 0.863 : 0.21,
    1 - (portrait ? 287 : 224) / HEIGHT, width / size, HEIGHT / size);
  return { scenery: textureFrom(canvas), moon, moonRect };
}

function textureFrom(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}
