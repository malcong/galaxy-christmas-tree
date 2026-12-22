import { RNG } from '../scene/Random.js';

// Small type needs more continuous strokes. A shared alpha tile also works for
// multi-line dedications while the browser is laying out each new character.
function makeGrain() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d');
  if (!ctx) return;
  const rng = new RNG(1225);
  ctx.fillStyle = 'rgba(255,255,255,.52)';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 1750; i++) {
    ctx.globalAlpha = rng.between(.4, 1);
    ctx.beginPath();
    ctx.arc(rng.rand() * 128, rng.rand() * 128, rng.between(.6, 2.1), 0, Math.PI * 2);
    ctx.fill();
  }
  return 'url(' + tile.toDataURL() + ')';
}

function paint(canvas, heading, width, height) {
  const style = getComputedStyle(heading);
  const em = parseFloat(style.fontSize);
  const line = parseFloat(style.lineHeight);
  const rows = height > line * 1.5 ? heading.textContent.split(' ') : [heading.textContent];
  const scale = Math.min(2, 1440 / width);
  const pad = em * .34;
  const mask = document.createElement('canvas');
  canvas.width = mask.width = Math.ceil((width + pad * 2) * scale);
  canvas.height = mask.height = Math.ceil((height + pad * 2) * scale);
  canvas.style.inset = -pad + 'px';
  canvas.style.width = (width + pad * 2) + 'px';
  canvas.style.height = (height + pad * 2) + 'px';
  const text = mask.getContext('2d', { willReadFrequently: true });
  const dots = canvas.getContext('2d');
  if (!text || !dots) return false;
  text.scale(scale, scale);
  text.textAlign = 'center';
  text.font = em + 'px ' + style.fontFamily;
  const metrics = text.measureText('Mg');
  const baseline = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 || em * .34;
  rows.forEach((row, i) => text.fillText(row, pad + width / 2, pad + line * (i + .5) + baseline));

  const pixels = text.getImageData(0, 0, mask.width, mask.height).data;
  const rng = new RNG(2412);
  const accent = style.getPropertyValue('--accent').trim();
  const colors = ['#fffdf3', '#ffffff', accent, '#fff6e0'];
  const unit = Math.max(.68, Math.min(1.7, em / 87));
  const step = unit * 1.28 * scale;
  dots.scale(scale, scale);
  // Jitter within each stratum, then shed a few sparks beyond the pen stroke.
  for (let y = 0; y < mask.height; y += step) {
    for (let x = 0; x < mask.width; x += step) {
      const px = Math.floor(x + rng.rand() * step);
      const py = Math.floor(y + rng.rand() * step);
      if (px >= mask.width || py >= mask.height || pixels[(py * mask.width + px) * 4 + 3] < 64) continue;
      const dust = rng.rand() < .16;
      const dx = px / scale + (dust ? rng.normal(0, unit * 4.8) : 0);
      const dy = py / scale + (dust ? rng.normal(0, unit * 4.8) : 0);
      const r = unit * rng.between(.32, dust ? .8 : 1.08);
      dots.fillStyle = rng.pick(colors);
      dots.globalAlpha = dust ? rng.between(.32, .88) : rng.between(.69, 1);
      dots.beginPath();
      dots.arc(dx, dy, r, 0, Math.PI * 2);
      dots.fill();
      if (rng.rand() > .987) {
        dots.globalAlpha = .88;
        dots.fillRect(dx - .45, dy - r * 4, .9, r * 8);
        dots.fillRect(dx - r * 3, dy - .45, r * 6, .9);
        const halo = dots.createRadialGradient(dx, dy, 0, dx, dy, 9 * unit);
        halo.addColorStop(0, accent);
        halo.addColorStop(1, 'transparent');
        dots.globalAlpha = .48;
        dots.fillStyle = halo;
        dots.fillRect(dx - 9 * unit, dy - 9 * unit, 18 * unit, 18 * unit);
      }
    }
  }
  return true;
}

export function setupParticleGreeting(heading) {
  const grain = makeGrain();
  if (grain) heading.closest('.dedication').style.setProperty('--grain', grain);
  const layer = document.createElement('canvas');
  layer.className = 'letter-dust';
  layer.setAttribute('aria-hidden', 'true');
  heading.parentElement.append(layer);
  let ready = false;
  let last = '';
  const draw = () => {
    const width = heading.clientWidth;
    const height = heading.clientHeight;
    if (!ready || !width || !height || heading.isContentEditable || heading.classList.contains('custom')) return;
    const style = getComputedStyle(heading);
    const key = [width, height, style.fontSize, style.getPropertyValue('--accent')].join('/');
    if (key === last) return;
    if (paint(layer, heading, width, height)) {
      last = key;
      heading.classList.add('dusted');
    }
  };
  // Cache the canvas between resizes. Shimmer is a compositor opacity change.
  document.fonts?.load('400 64px "Great Vibes"', 'Merry Christmas').then(() => {
    ready = true;
    draw();
    new ResizeObserver(draw).observe(heading);
  }).catch(() => {}); // Keep the editable HTML heading if font loading fails.
  return draw;
}
