import { frameSeconds } from '../scene/ShowTiming.js';

const BURST_SECONDS = 1.70;
const TEXT_SECONDS = 5.5;
const TEXT_CENTER = 0.34;
const GOLD = '#ffd082';
const IVORY = '#fff7e2';

const unit = (value) => Math.max(0, Math.min(1, value));
const easeOut = (value) => 1 - (1 - unit(value)) ** 3;
const clean = (value, max) => Array.from((value || '').trim().replace(/\s+/g, ' ')).slice(0, max).join('');

function sparkSprite(color) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 48;
  const ctx = sprite.getContext('2d');
  const glow = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.10, IVORY);
  glow.addColorStop(0.23, color);
  glow.addColorStop(0.43, color + '38');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 48, 48);
  return sprite;
}

function paintSpark(ctx, sprite, x, y, radius) {
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
}

export const DEFAULT_FINALE = 'Merry Christmas';
const textFont = (size, script) => script
  ? '400 ' + size + 'px "Great Vibes", "Snell Roundhand", cursive'
  : '400 ' + size
  + 'px "Long Cang", "STKaiti", "Kaiti SC", "KaiTi", "Songti SC", "Noto Serif SC", Georgia, serif';

function wrapText(text, maxWidth, size, widthOf) {
  if (widthOf(text) <= maxWidth * 1.18) return [text];
  const chars = Array.from(text);
  let lines = [text];
  let best = Infinity;
  for (let i = 1; i < chars.length; i++) {
    const left = chars.slice(0, i).join('').trim();
    const right = chars.slice(i).join('').trim();
    if (!left || !right) continue;
    const penalty = /^[，、。！？；：,.!?;:]/.test(right)
      || (/[a-z0-9]$/i.test(chars[i - 1]) && /^[a-z0-9]/i.test(chars[i]));
    const score = Math.max(widthOf(left), widthOf(right)) + (penalty ? size * 1.35 : 0);
    if (score < best) {
      best = score;
      lines = [left, right];
    }
  }
  return lines;
}

// 先将文字绘制到小画布，再从字形内部采样火星的位置。
function sampleText(mask, ctx, lines, size, width, script) {
  const lineHeight = size * 1.18;
  const height = lineHeight * lines.length;
  mask.width = Math.ceil(width + 16 + (script ? size * 0.6 : 0));
  mask.height = Math.ceil(height + size * 0.36 + 16);
  ctx.font = textFont(size, script);
  // 保留一层淡金色连笔，避免细线在粒子之间断开。
  if (script) ctx.fillStyle = ctx.strokeStyle = '#ffdda0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 只加厚用于采样的字形，让较细的笔锋也能留下火星。
  ctx.lineWidth = Math.max(0.65, size * 0.009);
  ctx.lineJoin = 'round';
  lines.forEach((line, i) => {
    const y = mask.height / 2 + (i - (lines.length - 1) / 2) * lineHeight;
    ctx.fillText(line, mask.width / 2, y);
    ctx.strokeText(line, mask.width / 2, y);
  });
  const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data;
  const points = [];
  const step = Math.max(1, Math.sqrt(mask.width * mask.height / 36000));
  for (let y = 0; y < mask.height; y += step) {
    for (let x = 0; x < mask.width; x += step) {
      if (pixels[(Math.floor(y) * mask.width + Math.floor(x)) * 4 + 3] > 120) {
        points.push([
          x - mask.width / 2 + (Math.random() - 0.5) * step,
          y - mask.height / 2 + (Math.random() - 0.5) * step,
          Math.random(),
        ]);
      }
    }
  }
  return { points, height, mask, script };
}

function layoutText(message, width, height) {
  const mask = document.createElement('canvas');
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  const widthOf = text => ctx.measureText(text).width;
  const landscape = width > height;
  const script = message === DEFAULT_FINALE;
  const largeGreeting = landscape && script;
  const preferred = largeGreeting
    ? Math.min(width * 0.155, height * 0.265, 296)
    : Math.min(width * (landscape ? 0.075 : 0.125), height * 0.132, 118);
  const maxWidth = largeGreeting ? width * 0.74 : width * (landscape ? 0.36 : 0.86);
  ctx.font = textFont(preferred, script);
  const lines = script
    ? (landscape ? [message] : message.split(' '))
    : wrapText(message, maxWidth, preferred, widthOf);
  const size = Math.min(preferred, preferred * maxWidth / Math.max(...lines.map(widthOf)));
  ctx.font = textFont(size, script);
  const label = sampleText(mask, ctx, lines, size, Math.max(...lines.map(widthOf)), script);
  const centerY = Math.max(height * (largeGreeting ? 0.43 : TEXT_CENTER), height * 0.12 + label.height / 2);
  // 保持采样数量上限，适当增大火星以免放大后笔画变稀。
  label.sparkScale = largeGreeting ? Math.min(3.2, Math.max(1.2, size / 90)) : 1;
  label.y = centerY;
  return { labels: [label], centerY, centerX: width * (landscape && !largeGreeting ? 0.795 : 0.5), largeGreeting };
}

function makeBurst(x, y, start, color, sprite, scale, outer = 104) {
  const willow = color === '#ffc877' || color === GOLD;
  const inner = Math.round(outer * 0.52);
  const sparks = Array.from({ length: outer + inner }, (_, i) => {
    const core = i >= outer;
    const count = core ? inner : outer;
    const angle = ((i % outer) + Math.random()) * (2 * Math.PI / count);
    const seed = Math.random();
    const speed = core ? 0.27 + seed * 0.44 : 0.75 + seed * 0.35;
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.80 + Math.random() * (BURST_SECONDS - 0.80),
      size: core ? 2.5 + seed * 2.5 : 4 + seed * 3.5,
      seed,
      core,
    };
  });
  return { x, y, start, color, sprite, scale, sparks, willow };
}

function makeSideBursts(palette, compact) {
  const sides = ['left', 'left', 'right', 'left', 'right', 'right', 'right', 'left', 'right', 'left', 'left', 'right', 'left', 'right', 'right', 'left'];
  return sides.slice(0, compact ? 14 : sides.length).map((direction, index) => {
    const offset = (index * 29 % 53) / 53;
    const tier = (index * 19 % 47) / 47;
    const side = compact ? 0.24 + 0.10 * offset : 0.18 + 0.16 * offset;
    const x = direction === 'left' ? side : 1 - side;
    const y = 0.19 + 0.37 * tier;
    const start = 0.48 + 0.5 * index;
    const [color, sprite] = palette[(index * 3 + Math.floor(index / 4)) % palette.length];
    const radius = (compact ? 0.72 : 0.86) + 0.31 * tier;
    return makeBurst(x, y, start, color, sprite, radius, compact ? 52 : 80);
  });
}

const burstRadius = (burst, width, height) => Math.min(width * 0.46, height * 0.34, 325) * burst.scale;
const burstTravel = (radius, age) => (1 - Math.exp(-Math.max(0, age) * 3.1)) * radius;

function drawLaunch(ctx, age, x, y, height, color, sprite) {
  const travel = easeOut(1 + age / 0.56);
  const rise = Math.min(height * 0.38, 285);
  const head = y + (1 - travel) * rise;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.35;
  ctx.globalAlpha = 0.8 * travel;
  ctx.beginPath();
  ctx.moveTo(x - 11 * (1 - travel), head);
  ctx.lineTo(x - 14 * (1 - travel), head + 20 * travel);
  ctx.stroke();
  for (let i = 4; i >= 0; i--) {
    ctx.globalAlpha = (1 - i * 0.18) * travel;
    paintSpark(ctx, sprite, x - 11 * (1 - travel), head + i * 5, 7 - i * 0.8);
  }
}

// Unroll twisting strips behind the sparks. Reuse the burst seeds and
// sample short sections of each trajectory instead of simulating cloth.
const SILK = ['#ff5991', '#57eaff', '#ffc348', '#ad84ff', '#29efb3', '#ff7955'];
function drawStreamers(ctx, burst, age, x, y, radius) {
  const t = age - 0.16;
  if (t <= 0) return;
  const count = burst.sparks.length > 350 ? 18 : burst.sparks.length < 80 ? 5 : 8;
  const fade = unit(t * 6) * unit((BURST_SECONDS - age) * 2.2);
  const scale = Math.min(1.5, radius / 180);
  for (let i = 0; i < count; i++) {
    const seed = burst.sparks[i].seed;
    const phase = seed * 6.28;
    const angle = (i + seed * .7) * Math.PI * 2 / count;
    const vx = Math.cos(angle) * radius * (.55 + .42 * seed);
    const vy = Math.sin(angle) * radius * .64;
    const color = SILK[(i + Math.floor(burst.start * 7)) % SILK.length];
    let px, py;
    for (let j = 0; j <= 11; j++) {
      const u = Math.max(0, t - (11 - j) * .041);
      const reach = 1 - Math.exp(-2.6 * u);
      const wave = phase + u * 21 + t * 3;
      const cx = x + vx * reach + scale * (10 * Math.sin(wave) * reach + 16 * u);
      const cy = y + vy * reach + scale * (92 * u * u + 6 * Math.cos(wave) * reach);
      if (j && u > 0) {
        const twist = Math.cos(wave * .55);
        ctx.globalAlpha = fade * (.26 + .65 * j / 11);
        ctx.strokeStyle = twist > .88 ? IVORY : color;
        ctx.lineWidth = scale * (.65 + 3.2 * Math.abs(twist));
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }
      px = cx;
      py = cy;
    }
  }
  ctx.strokeStyle = burst.color;
}

function drawBurst(ctx, burst, time, width, height, radius = burstRadius(burst, width, height)) {
  const age = time - burst.start;
  if (age < -0.56 || age >= BURST_SECONDS) return;
  const x = burst.x * width;
  const y = burst.y * height;
  ctx.strokeStyle = burst.color;
  ctx.lineWidth = 1.35;
  if (age < 0) {
    drawLaunch(ctx, age, x, y, height, burst.color, burst.sprite);
    return;
  }

  drawStreamers(ctx, burst, age, x, y, radius);
  ctx.lineWidth = 1.35;
  const travel = burstTravel(radius, age);
  // 采样此前的飞行轨迹。金色柳条垂落得更快，冷色花火留一圈碎钻。
  const gravity = Math.min(height * 0.095, 76) * (burst.willow ? 1.22 : 0.78);
  const fall = age * age * gravity;
  const trail = [];
  const steps = burst.sparks.length > 350 ? 5 : 8;
  const length = burst.willow ? 0.47 : 0.29;
  for (let j = 1; j <= steps; j++) {
    const t = Math.max(0, age - length * j / steps);
    trail.push({ travel: burstTravel(radius, t), fall: gravity * t * t, fade: 1 - j / (steps + 1) });
    if (t === 0) break;
  }
  const bloom = 1 - unit(age / 0.21);
  if (bloom > 0) {
    ctx.globalAlpha = bloom * 0.9;
    paintSpark(ctx, burst.sprite, x, y, 20 + 42 * (1 - bloom));
  }
  for (const spark of burst.sparks) {
    if (age >= spark.life) continue;
    const px = x + spark.vx * travel;
    const weight = 0.73 + 0.47 * spark.seed;
    const py = y + spark.vy * travel + fall * weight;
    const brightness = unit((spark.life - age) / 0.53)
      * (0.74 + 0.26 * Math.cos(spark.seed * 32 + age * 24));
    ctx.lineWidth = spark.core ? 0.75 : 1.1;
    ctx.globalAlpha = brightness * (burst.willow ? 0.45 : 0.33);
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (const point of trail) {
      const tx = x + spark.vx * point.travel;
      const ty = y + spark.vy * point.travel + point.fall * weight;
      ctx.lineTo(tx, ty);
    }
    ctx.stroke();
    if (!spark.core) {
      for (const point of trail) {
        const glow = point.fade * brightness;
        ctx.globalAlpha = glow * (0.36 + 0.36 * spark.seed);
        paintSpark(ctx, burst.sprite, x + spark.vx * point.travel,
          y + spark.vy * point.travel + point.fall * weight, 1.2 + spark.size * glow * 0.48);
      }
    }
    ctx.globalAlpha = brightness;
    paintSpark(ctx, burst.sprite, px, py, spark.size);
    if (spark.core && spark.seed > 0.65 && age > 0.27) {
      ctx.globalAlpha = brightness * 0.70;
      paintSpark(ctx, burst.sprite, px + spark.vx * 8, py + 9 + age * 10, 2.8);
    }
  }
}

function drawBlessing(ctx, { labels, centerY, centerX }, age, alpha, reduced, theme, sprite) {
  const release = reduced ? 0 : unit((age - TEXT_SECONDS + 1.05) / 1.05);
  const flash = reduced ? 0 : Math.exp(-age * 5);
  const expansion = 1 - 0.16 * flash;
  ctx.fillStyle = theme.textColor;
  for (const label of labels) {
    // 连笔底色在火星散开时同步隐去。
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha * (label.script ? .68 * (1 - release) : .42);
    const w = label.mask.width * expansion;
    const h = label.mask.height * expansion;
    ctx.drawImage(label.mask, centerX - w / 2, centerY - h / 2 + (label.script ? 0 : 2), w, h);
    ctx.globalCompositeOperation = reduced ? 'source-over' : 'lighter';
    for (const [x, y, seed] of label.points) {
      const angle = seed * Math.PI * 2;
      const px = centerX + x * expansion + Math.cos(angle) * release * 38;
      const py = centerY + (label.y + y - centerY) * expansion + (16 + Math.sin(angle) * 31) * release;
      const size = (0.90 + seed * 0.80) * label.sparkScale;
      const twinkle = reduced ? 0.94 : 0.72 + 0.27 * Math.cos(age * 5 + seed * 31);
      ctx.globalAlpha = Math.min(1, alpha * twinkle * (1 + 0.26 * flash));
      ctx.fillRect(px - size * 0.5, py - size * 0.5, size, size);
      if (seed > 0.93) paintSpark(ctx, sprite, px, py, 3.8 + flash * 2);
    }
  }
}

function emitBurstSound(burst, elapsed, isCenter, onSound) {
  const age = elapsed - burst.start;
  if (age < -0.56 || age >= BURST_SECONDS) return;
  const pan = Math.max(-0.75, Math.min(0.75, (burst.x - 0.5) * 1.5));
  if (!burst.launched) {
    burst.launched = true;
    onSound('launch', { pan, big: isCenter });
  }
  if (age >= 0 && !burst.bursted) {
    burst.bursted = true;
    onSound('burst', { pan, big: isCenter });
  }
}

export class BlessingFinale {
  constructor(canvas, getTheme, onSound = () => {}) {
    this.canvas = canvas;
    this.getTheme = getTheme;
    this.onSound = onSound;
    this.frame = 0;
  }

  cancel() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.canvas.hidden = true;
  }

  play(blessing, complete) {
    this.cancel();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      complete();
      return;
    }
    const message = clean(blessing.fireworkText, 24) || DEFAULT_FINALE;
    this.canvas.setAttribute('aria-label', message);
    this.canvas.hidden = false;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const amber = sparkSprite('#ffb54b');
    const rose = sparkSprite('#ff826f');
    const blue = sparkSprite('#a2bbff');
    const pearl = sparkSprite('#e9a9ff');
    const bursts = reduced ? [] : makeSideBursts(
      [['#ffc877', amber], ['#ffad92', rose], ['#b9caff', blue], ['#f2bdff', pearl]],
      (this.canvas.clientWidth || window.innerWidth) <= 820
    );
    const centerBurst = reduced ? null : makeBurst(
      0.5, TEXT_CENTER, bursts.at(-1).start + 0.95, GOLD, amber, 1, 304
    );
    const textStart = centerBurst ? centerBurst.start + 0.30 : 0;
    const centered = message === DEFAULT_FINALE;
    // Keep the echoes clear of the final lettering.
    if (centerBurst && (this.canvas.clientWidth || window.innerWidth) >
        (this.canvas.clientHeight || window.innerHeight)) {
      bursts.push(
        makeBurst(centered ? .12 : .24, .39, textStart + .42, '#ffad92', rose, .91, 62),
        makeBurst(centered ? .88 : .12, .24, textStart + 1.08, '#b9caff', blue, .66, 48),
        makeBurst(centered ? .17 : .29, centered ? .18 : .28, textStart + 2.25, GOLD, amber, 1.08, 84)
      );
    }
    let width = 0;
    let height = 0;
    let layout, previous, theme, letterSpark;
    let elapsed = 0;
    let textChimed = false;
    const render = (now) => {
      elapsed += frameSeconds(now, previous);
      previous = now;
      if (elapsed >= textStart + TEXT_SECONDS) {
        this.cancel();
        complete();
        return;
      }
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      if (w !== width || h !== height) {
        width = w;
        height = h;
        // 文字烟花使用独立画布，不能让高 DPI 车屏绕开像素预算。
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1350000 / (w * h)));
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        layout = layoutText(message, w, h);
        if (layout.largeGreeting) {
          const { centerX: x, centerY: y } = layout;
          const shade = ctx.createRadialGradient(x, y, 0, x, y, h * 0.53);
          shade.addColorStop(0, 'rgba(2,5,19,.77)');
          shade.addColorStop(0.45, 'rgba(2,5,19,.48)');
          shade.addColorStop(1, 'rgba(2,5,19,0)');
          layout.shade = shade;
        }
        if (centerBurst) {
          centerBurst.x = layout.centerX / w;
          centerBurst.y = layout.centerY / h;
        }
      }
      const selected = this.getTheme();
      if (selected !== theme) {
        theme = selected;
        letterSpark = sparkSprite(theme.accent);
        if (centerBurst) {
          centerBurst.color = theme.accent;
          centerBurst.sprite = letterSpark;
        }
      }
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      const age = elapsed - textStart;
      ctx.globalCompositeOperation = reduced ? 'source-over' : 'lighter';
      if (centerBurst) {
        for (const burst of bursts) {
          emitBurstSound(burst, elapsed, false, this.onSound);
          drawBurst(ctx, burst, elapsed, width, height);
        }
        const radius = Math.min(width * 0.47, height * 0.59, 460);
        emitBurstSound(centerBurst, elapsed, true, this.onSound);
        drawBurst(ctx, centerBurst, elapsed, width, height, radius);
      }
      if (age >= 0) {
        if (!textChimed) {
          textChimed = true;
          this.onSound('chime');
        }
        const ignition = reduced ? 1 : 0.48 + 0.52 * unit(age / 0.22);
        const alpha = ignition * unit((TEXT_SECONDS - age) / 1.05);
        // 只在落字时柔化树心和烟花，保留两侧夜空。
        if (layout.shade) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = alpha;
          ctx.fillStyle = layout.shade;
          ctx.fillRect(0, 0, width, height);
        }
        drawBlessing(ctx, layout, age, alpha, reduced, theme, letterSpark);
      }
      this.frame = requestAnimationFrame(render);
    };
    this.frame = requestAnimationFrame(render);
  }
}
