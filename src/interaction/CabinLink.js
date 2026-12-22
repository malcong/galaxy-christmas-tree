import { HandController } from './HandController.js';

// 电脑端只发送镜头、光标和离散动作。原始画面、关键点和照片都留在各自设备。
export async function startController() {
  document.title = '车机连接 · 星河圣诞树';
  document.body.className = 'controller';
  document.body.innerHTML = `
    <main class="controller-card">
      <section>
        <div class="controller-sign">Merry Christmas</div>
        <h1>在车机上打开星河圣诞树</h1>
        <p>驻车后，把电脑和车机连到同一 Wi-Fi。用车机浏览器打开下方地址，保持电脑上的启动窗口开启。</p>
        <div id="addresses"></div>
        <a href="/?display" target="_blank" rel="noopener">在这台电脑预览车机画面 ↗</a>
      </section>
      <section>
        <h2>用电脑摄像头控制车机</h2>
        <p>在车机点「手势」输入配对码，再在这里开启摄像头。只发送手势指令，无需上传画面。请保持本页在前台。</p>
        <div id="pin"></div>
        <div class="cam-preview-wrap" hidden>
          <video id="webcam-video" playsinline muted></video>
          <canvas id="webcam-canvas" width="320" height="240"></canvas>
        </div>
        <button class="tool-btn" disabled>开启电脑摄像头</button>
        <p role="status">不启用摄像头也可以在车机直接触控。</p>
      </section>
    </main>`;
  const $ = query => document.querySelector(query);
  const button = $('button');
  const status = $('[role=status]');
  const pair = await fetch('/pair', { cache: 'no-store' }).then(r => r.json());
  $('#addresses').textContent = pair.addresses.join('\n') || '请查看电脑的 Wi-Fi IPv4 地址，端口为 ' + location.port;
  $('#pin').textContent = pair.code;
  button.disabled = false;

  let command = null;
  let sending = false;
  let lastSent = 0;
  async function send(state) {
    const now = performance.now();
    if (sending || (!command && now - lastSent < (state.detected ? 64 : 500))) return;
    const { detected, x, y, pointerX, pointerY, zoomFactor, pinching, aimFrozen } = state;
    const body = JSON.stringify({ command, detected, x, y, pointerX, pointerY, zoomFactor, pinching, aimFrozen });
    command = null;
    sending = true;
    lastSent = now;
    try {
      const response = await fetch('/sample', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      if (!response.ok) throw new Error();
    } catch {
      controller.stop();
      status.textContent = '连接已断开，请检查启动窗口并重新打开本页。';
    } finally {
      sending = false;
    }
  }

  const controller = new HandController({
    video: $('video'),
    previewCanvas: $('canvas'),
    onStateChange({ active, loading, message, error }) {
      status.textContent = error || message;
      button.disabled = loading;
      button.textContent = active ? '关闭电脑摄像头' : '开启电脑摄像头';
      $('.cam-preview-wrap').hidden = !active;
    },
    onGestureLabel(text) { status.textContent = text.startsWith('捏合') ? '捏合 · 照片或星光' : text; },
    onModeCommand(mode) { command = mode; },
    onFireworksGesture() { command = 'FIRE'; },
    onSample: send,
  });
  button.onclick = () => controller.toggle();
  window.addEventListener('pagehide', () => controller.stop());
}

// 局域网 HTTP 页面通常没有摄像头权限。车机只在用户配对后订阅控制消息。
export class CabinReceiver {
  constructor(options) {
    this.options = options;
    this.remote = true;
    this.link = null;
    this.lastTime = 0;
    this.lastSpark = -Infinity;
    this.pinching = false;
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'music-dialog pairing';
    this.dialog.innerHTML = `
      <form method="dialog">
        <strong>连接电脑手势</strong>
        <p>输入电脑启动页的六位配对码，并在电脑上开启摄像头。</p>
        <input inputmode="numeric" pattern="[0-9]{6}" required maxlength="6" placeholder="配对码" aria-label="六位配对码" />
        <p>也可直接触控，拖动旋转，双指缩放，上划放烟花，下划聚回圣诞树。</p>
        <footer><button class="tool-btn" type="button">取消</button><button class="tool-btn active">连接</button></footer>
      </form>`;
    document.body.appendChild(this.dialog);
    this.dialog.querySelector('button').onclick = () => this.dialog.close();
    this.dialog.querySelector('form').onsubmit = () => this.connect(this.dialog.querySelector('input').value);
    document.getElementById('cam-hud').classList.add('linked-hud');
    document.querySelector('.cam-hud-title').textContent = '电脑手势';
  }

  setPreviewVisible() {}

  toggle() {
    if (this.link) return this.stop();
    this.dialog.querySelector('input').value = '';
    this.dialog.showModal();
  }

  connect(code) {
    if (!/^\d{6}$/.test(code) || this.link) return;
    const link = new EventSource('/events/' + code);
    this.link = link;
    link.onopen = () => this.options.onStateChange({ active: true, message: '请开启电脑摄像头' });
    link.onerror = () => this.stop('请检查配对码和局域网连接后重试。');
    link.onmessage = event => {
      const sample = JSON.parse(event.data);
      this.apply(sample, performance.now());
      clearTimeout(this.watchdog);
      this.watchdog = setTimeout(() => {
        this.apply({ detected: false }, performance.now());
        this.options.onGestureLabel('请开启电脑摄像头', false);
      }, 2200);
    };
  }

  apply(sample, now) {
    const { detected, pointerX, pointerY, command } = sample;
    const o = this.options;
    const dt = Math.max(0, Math.min(0.1, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    if (detected) {
      if (command === 'FIRE') o.onFireworksGesture();
      if (command === 'TREE' || command === 'SCATTER') o.onModeCommand(command);
      if (sample.pinching) {
        const x = pointerX * 2 - 1;
        const y = 1 - pointerY * 2;
        if (o.hasPhotos()) {
          if (!this.pinching) o.onPinchGrab(x, y);
        } else if (now - this.lastSpark > 650) {
          o.onPinchSpark(x, y);
          this.lastSpark = now;
        }
      }
    }
    const pinching = Boolean(detected && sample.pinching);
    if (this.pinching && !pinching) o.onPinchRelease();
    this.pinching = pinching;
    o.onGestureLabel(!detected ? '等待手掌' : pinching ? '捏合' : '已识别手掌', detected);
    o.onFrame(sample, dt);
  }

  stop(error) {
    clearTimeout(this.watchdog);
    this.link?.close();
    this.link = null;
    this.apply({ detected: false }, performance.now());
    this.options.onStateChange({ active: false, error });
  }
}
