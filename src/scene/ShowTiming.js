// rAF 使用毫秒，动画时间轴使用秒。低帧率时保留真实节拍，只截断异常的长间隔。
export function frameSeconds(now, previous) {
  if (previous == null) return 0;
  return Math.min(0.65, Math.max(0, now - previous) / 1000);
}

// 保持线性进度，镜头和顶点着色器各自应用相同的 smoothstep 曲线。
// 手势在过渡途中反向时，直接从当前进度出发。
export function advanceScatter(current, target, dt, reducedMotion) {
  const step = reducedMotion ? 1 : dt / 1.36;
  return current + Math.max(-step, Math.min(step, target - current));
}

export const PRELUDE_SECONDS = 2;
export function treeGrowth(elapsed, reducedMotion) {
  if (reducedMotion) return 1;
  return Math.min(1, Math.max(0, (elapsed - PRELUDE_SECONDS) / 3.35));
}
