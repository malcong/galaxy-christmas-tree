// 控制像素总量，同时约束极宽屏的长边。文字和触控层始终由浏览器原生绘制。
const LEVELS = [
  { pixels: 305000, maxSide: 1152, particles: 0.25 },
  { pixels: 515000, maxSide: 1472, particles: 0.50 },
  { pixels: 920000, maxSide: 1920, particles: 0.75 },
  { pixels: 1320000, maxSide: 2304, particles: 1 },
];

export function autoPlan(level, gestures) {
  return LEVELS[gestures ? Math.min(1, level) : level];
}

export function fitRenderSize(width, height, dpr, { pixels = Infinity, maxSide }) {
  const scale = Math.min(dpr, maxSide / Math.max(width, height), Math.sqrt(pixels / (width * height)));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

// 以整段帧耗时判断负载，避免首次编译、一帧抖动、标签切换触发降档。
// 升档需要持续余量，反复触及性能上限时延长重试间隔。
export class FrameBudget {
  constructor(touch = false) {
    this.level = touch ? 2 : 3;
    this.recovery = 7;
    this.reset();
  }

  reset() {
    this.seconds = 0;
    this.frames = 0;
    this.slow = 0;
    this.fast = 0;
  }

  sample(dt, gestures) {
    if (dt <= 0) return false;
    this.seconds += dt;
    this.frames++;
    if (this.seconds < 1 || this.frames < 3) return false;
    const fps = this.frames / this.seconds;
    this.slow = fps < 28 ? this.slow + this.seconds : 0;
    this.fast = fps > 47 && !gestures ? this.fast + this.seconds : 0;
    this.seconds = 0;
    this.frames = 0;
    const current = gestures ? Math.min(this.level, 1) : this.level;
    if (current > 0 && (this.slow >= 2 || fps < 18)) {
      this.level = Math.max(0, current - (fps < 18 ? 2 : 1));
      this.recovery = Math.min(30, this.recovery + 5);
    } else if (this.level < LEVELS.length - 1 && this.fast >= this.recovery) {
      this.level++;
    } else {
      return false;
    }
    this.reset();
    return true;
  }
}
