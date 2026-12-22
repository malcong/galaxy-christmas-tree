import { setupParticleGreeting } from './ParticleGreeting.js';
import { offline } from '../LocalAssets.js';
import { THEMES, THEME_ORDER } from '../config/themes.js';
import { normalizeImageFile } from '../storage/PhotoStore.js';
import { MAX_SHARE_PHOTOS, treeShareUrl } from '../storage/TreeShare.js';
import { TreeShareDialog } from './TreeShareDialog.js';
import { BlessingFinale } from './BlessingFinale.js';
import {
  getFullscreenElement,
  enterFullscreen,
  exitFullscreen,
} from './MobileLandscape.js';

const GREETING_STORAGE_KEY = 'galaxy_tree_greeting';
const BLESSING_STORAGE_KEY = 'galaxy_tree_blessing';
const DEFAULT_GREETING = 'Merry Christmas';
const BLESSING_HOLD_MS = 4000;

// 某些车机的无痕模式和 file:// 页面禁用了 localStorage。
function readPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

const DEFAULT_BLESSING = {
  to: '',
  lines: ['愿你岁岁欢喜，年年胜意'],
};

export class Controls {
  constructor({ experience, handController, photoStore, sharedTree, sound = null, onOpeningPlaybackChange }) {
    this.experience = experience;
    this.handController = handController;
    this.photoStore = photoStore;
    this.sound = sound;
    this.shared = Boolean(sharedTree);
    this.openingPlaying = false;
    this.onOpeningPlaybackChange = onOpeningPlaybackChange;

    this.greetingEl = document.getElementById('greeting');
    this.btnRotate = document.getElementById('btn-rotate');
    this.btnReplay = document.getElementById('btn-replay');
    this.btnMode = document.getElementById('btn-mode');
    this.btnPhotoFireworks = document.getElementById('btn-photo-fireworks');
    this.modeLabel = document.getElementById('mode-label');
    this.themeName = document.getElementById('theme-name');
    this.trackName = document.getElementById('track-name');
    this.showLabel = document.getElementById('show-label');
    this.themeGroup = document.getElementById('theme-group');
    this.selectQuality = document.getElementById('select-quality');
    this.btnCam = document.getElementById('btn-cam');
    this.btnPhotos = document.getElementById('btn-photos');
    this.photoBadge = document.getElementById('photo-badge');
    this.btnBlessing = document.getElementById('btn-blessing');
    this.btnReset = document.getElementById('btn-reset');
    this.btnFull = document.getElementById('btn-full');
    this.btnToolbarHide = document.getElementById('btn-toolbar-hide');
    this.btnToolbarShow = document.getElementById('btn-toolbar-show');
    this.btnSound = document.getElementById('btn-sound');
    this.musicDialog = document.getElementById('music-dialog');
    this.toolbarHidden = false;

    this.photoInput = document.getElementById('photo-input');
    this.photoModal = document.getElementById('photo-modal');
    this.photoModalTitle = document.getElementById('photo-modal-title');
    this.photoModalStatus = document.getElementById('photo-modal-status');
    this.btnPhotoClose = document.getElementById('btn-photo-close');
    this.btnPhotoUpload = document.getElementById('btn-photo-upload');
    this.btnPhotoClear = document.getElementById('btn-photo-clear');
    this.photoGrid = document.getElementById('photo-grid');

    this.camHud = document.getElementById('cam-hud');
    this.handReticle = document.getElementById('hand-reticle');
    this.btnCamCollapse = document.getElementById('btn-cam-collapse');
    this.btnCamClose = document.getElementById('btn-cam-close');
    this.camCollapsed = false;
    this._lastReticle = { visible: false, px: -1, py: -1, locked: false, pinching: false };
    this.gestureBadge = document.getElementById('gesture-badge');
    this.camProgress = document.getElementById('cam-progress');
    this.camProgressBar = document.getElementById('cam-progress-bar');
    this.camError = document.getElementById('cam-error');
    this.statusEl = document.getElementById('status');
    this.hintEl = document.getElementById('hint');

    this.introPoetry = document.getElementById('intro-poetry');
    this.poetryLetter = document.getElementById('poetry-letter');
    this.poetryToEl = document.getElementById('poetry-to');
    this.poetryLinesEl = document.getElementById('poetry-lines');
    this.poetryTimers = [];
    this.poetryRunId = 0;
    this.finale = new BlessingFinale(
      document.getElementById('blessing-finale'),
      () => this.experience.targetTheme,
      (type, detail) => this.sound?.playFireworkEvent(type, detail)
    );
    this.plainFireworksActive = false;
    this._fontPreloadKey = '';
    this._fontPreloadPromise = null;

    this.blessingModal = document.getElementById('blessing-modal');
    this.btnBlessingClose = document.getElementById('btn-blessing-close');
    this.inputBlessingTo = document.getElementById('input-blessing-to');
    this.inputBlessingBody = document.getElementById('input-blessing-body');
    this.inputBlessingSender = document.getElementById('input-blessing-sender');
    this.inputBlessingFirework = document.getElementById('input-blessing-firework');
    this.btnBlessingSave = document.getElementById('btn-blessing-save');
    this.btnBlessingReset = document.getElementById('btn-blessing-reset');
    this.btnBlessingCancel = document.getElementById('btn-blessing-cancel');

    this.blessing = sharedTree ? sharedTree.blessing : this._loadBlessing();

    this.themeButtons = new Map();
    this.editingGreeting = false;
    this.savedGreeting = (sharedTree ? sharedTree.greeting : readPreference(GREETING_STORAGE_KEY)) || DEFAULT_GREETING;

    this._initGreeting();
    this.drawGreeting = setupParticleGreeting(this.greetingEl);
    if (this._hasCustomBlessing()) this._preloadBlessingFonts();
    this._initThemeDots();
    this._measureViewport();
    this._bindEvents();
    this.applyThemeUI(this.experience.themeId);
    this.syncRotateUI();
    this.syncModeUI();
    this.syncFullscreenUI();
    this.syncSoundUI();
    this.sound?.setOnChange?.(() => this.syncSoundUI());
    if (sharedTree) {
      document.body.classList.add('shared-mode');
      this.experience.setTheme(sharedTree.themeId);
      this.applyThemeUI(this.experience.themeId);
      this.btnBlessing.classList.add('hidden');
      this.greetingEl.removeAttribute('title');
      this.greetingEl.removeAttribute('aria-label');
      this.poetryLetter.removeAttribute('title');
      document.getElementById('photo-edit-actions').classList.add('hidden');
      const makeTree = document.getElementById('make-own-tree');
      makeTree.href = treeShareUrl();
      makeTree.classList.remove('hidden');
      for (const photo of sharedTree.photos) {
        this.experience.photoWall.addPhoto({ id: photo.id, dataUrl: photo.url });
      }
      this.refreshPhotoUI();
    } else {
      this.storedPhotosReady = this._loadStoredPhotos();
      if (offline) {
        document.getElementById('btn-tree-share').hidden = true;
        document.getElementById('btn-tree-share-manage').hidden = true;
        this.btnPhotos.title = '本机照片 (G)';
        this.btnPhotoUpload.textContent = '添加照片';
      } else {
        new TreeShareDialog(() => ({
          greeting: this.savedGreeting,
          blessing: this.blessing,
          themeId: this.experience.themeId,
          photos: this.experience.photoWall.items.map((photo) => photo.dataUrl),
          captureTree: () => this.experience.captureTreePosterFrame(),
        }));
      }
    }

    this.setToolbarHidden(true);
  }

  _savePreference(key, value) {
    try { localStorage.setItem(key, value); }
    catch { this._showToast('本机存储受限，修改仅在本次打开时有效'); }
  }

  _loadBlessing() {
    try {
      const raw = readPreference(BLESSING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const to = typeof parsed?.to === 'string' ? parsed.to : DEFAULT_BLESSING.to;
        const lines = Array.isArray(parsed?.lines)
          ? parsed.lines.filter((s) => typeof s === 'string')
          : DEFAULT_BLESSING.lines;
        if (to || lines.length) {
          return {
            to,
            lines,
            sender: typeof parsed.sender === 'string' ? parsed.sender : '',
            fireworkText: typeof parsed.fireworkText === 'string' ? parsed.fireworkText : '',
          };
        }
      }
    } catch {
      // 忽略损坏的本地缓存
    }
    return { to: DEFAULT_BLESSING.to, lines: [...DEFAULT_BLESSING.lines] };
  }

  _hasCustomBlessing() {
    const greeting = this.savedGreeting?.trim();
    const { to, lines, sender, fireworkText } = this.blessing;
    const recipient = to.trim();
    const message = lines.map(line => line.trim()).filter(Boolean).join('\n');
    return Boolean(
      sender?.trim() || fireworkText?.trim() ||
      (greeting && greeting !== DEFAULT_GREETING) ||
      (recipient && recipient !== DEFAULT_BLESSING.to) ||
      (message && message !== DEFAULT_BLESSING.lines.join('\n'))
    );
  }

  get hasPersonalContent() {
    return this._hasCustomBlessing() || this.experience.photoWall.items.some(photo => photo.dataUrl);
  }

  openBlessingModal() {
    if (this.shared) return;
    this.cancelIntroPoetry();
    this.inputBlessingTo.value = this.blessing.to;
    this.inputBlessingBody.value = this.blessing.lines.join('\n');
    this.inputBlessingSender.value = this.blessing.sender || '';
    this.inputBlessingFirework.value = this.blessing.fireworkText || '';
    this.blessingModal.classList.remove('hidden');
    this.inputBlessingBody.focus();
  }

  closeBlessingModal() {
    this.blessingModal.classList.add('hidden');
    this._syncGreetingVisibility();
  }

  _getBlessingChars(blessing = this.blessing) {
    const text = [blessing?.to, ...(blessing?.lines || []), blessing?.sender, blessing?.fireworkText || '圣诞快乐']
      .join('').replace(/\s+/g, '');
    return Array.from(new Set(text));
  }

  _preloadBlessingFonts(blessing = this.blessing) {
    // Default poetry uses the system serif. Only personal messages need Long Cang.
    if (!this._hasCustomBlessing()) return Promise.resolve(true);
    const chars = this._getBlessingChars(blessing);
    const key = chars.join('');
    if (!key || !document.fonts?.load) {
      return Promise.resolve(false);
    }
    if (this._fontPreloadKey === key && this._fontPreloadPromise) {
      return this._fontPreloadPromise;
    }

    const promise = Promise.all(chars.map((ch) => document.fonts.load('400 24px "Long Cang"', ch)))
      .then((results) => {
        const faces = new Set();
        for (const list of results) {
          for (const face of list || []) {
            faces.add(face);
          }
        }
        const allLoaded = faces.size > 0 && Array.from(faces).every((face) => face.status === 'loaded');
        if (!allLoaded && this._fontPreloadPromise === promise) {
          this._fontPreloadKey = '';
          this._fontPreloadPromise = null;
        }
        return allLoaded;
      })
      .catch(() => {
        if (this._fontPreloadPromise === promise) {
          this._fontPreloadKey = '';
          this._fontPreloadPromise = null;
        }
        return false;
      });

    this._fontPreloadKey = key;
    this._fontPreloadPromise = promise;
    return promise;
  }

  _waitForBlessingFonts(blessing, timeoutMs = 2200) {
    const preload = this._preloadBlessingFonts(blessing);
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }, timeoutMs);

      preload.then((ready) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(ready);
        }
      });
    });
  }

  cancelIntroPoetry() {
    if (!this.plainFireworksActive) this.finale.cancel();
    if (!this.experience.fireworkCountdown) this.experience.cancelCountdown();
    this._clearIntroPoetry();
    this._setOpeningPlaying(false);
  }

  _clearIntroPoetry() {
    this.poetryRunId += 1;
    for (const id of this.poetryTimers) {
      clearTimeout(id);
    }
    this.poetryTimers = [];
    if (!this.introPoetry) return;
    this.introPoetry.classList.add('hidden');
    this.introPoetry.classList.remove('is-visible', 'is-fading');
    this.poetryToEl.textContent = '';
    this.poetryLinesEl.innerHTML = '';
  }

  _setOpeningPlaying(playing) {
    if (Boolean(this.openingPlaying) === playing) return;
    this.openingPlaying = playing;
    this.onOpeningPlaybackChange?.();
  }

  async playIntroPoetry() {
    if (
      !this.introPoetry || this.experience.mode !== 'TREE' || this.experience.photoFireworks.playing ||
      !this.blessingModal.classList.contains('hidden')
    ) return;
    this.cancelIntroPoetry();
    this._setOpeningPlaying(true);
    const runId = this.poetryRunId;

    const preloadPromise = this._preloadBlessingFonts(this.blessing);
    const fontReady = await this._waitForBlessingFonts(this.blessing, 2200);
    if (runId !== this.poetryRunId || !this.introPoetry) return;

    this.introPoetry.classList.toggle('poetry-font-ready', fontReady);
    if (!fontReady) {
      preloadPromise.then((ready) => {
        if (
          ready &&
          runId === this.poetryRunId &&
          this.introPoetry &&
          !this.introPoetry.classList.contains('hidden') &&
          !this.introPoetry.classList.contains('is-fading')
        ) {
          this.introPoetry.classList.add('poetry-font-ready');
        }
      });
    }

    const schedule = (fn, delay) => {
      const id = setTimeout(fn, delay);
      this.poetryTimers.push(id);
      return id;
    };

    this.introPoetry.classList.toggle('personal', this._hasCustomBlessing());
    this.introPoetry.classList.remove('hidden', 'is-fading');
    requestAnimationFrame(() => {
      if (runId === this.poetryRunId) this.introPoetry.classList.add('is-visible');
    });

    // 先写称呼，再逐字写下寄语；键入期间固定排版宽度。
    const cursor = document.createElement('span');
    cursor.className = 'typing-cursor';

    const pace = this.experience.reducedMotion ? 0 : 1;
    let t = 80;
    let lastCharacterAt = t;
    const toChars = Array.from(this.blessing.to || '');
    if (toChars.length) {
      toChars.forEach((_, i) => {
        schedule(() => {
          this.poetryToEl.textContent = toChars.slice(0, i + 1).join('');
          this.poetryToEl.appendChild(cursor);
        }, t);
        t += 36 * pace;
      });
      lastCharacterAt = t - 36 * pace;
      t += 160;
    }

    (this.blessing.lines || []).forEach((lineText) => {
      const lineDiv = document.createElement('div');
      lineDiv.className = 'poetry-line';
      this.poetryLinesEl.appendChild(lineDiv);

      const chars = Array.from(lineText);
      if (!chars.length) {
        t += 90;
        return;
      }
      chars.forEach((_, ci) => {
        schedule(() => {
          lineDiv.textContent = chars.slice(0, ci + 1).join('');
          lineDiv.appendChild(cursor);
        }, t);
        t += 38 * pace;
      });
      lastCharacterAt = t - 38 * pace;
      t += 120;
    });

    // 全文打完就移除光标，留出阅读时间后再淡出。
    schedule(() => cursor.remove(), lastCharacterAt);
    schedule(() => {
      if (this.hasPersonalContent) {
        this.introPoetry.classList.add('is-fading');
        this.introPoetry.classList.remove('is-visible');
      }
      schedule(async () => {
        if (!this._hasCustomBlessing()) {
          const finaleRunId = this.poetryRunId;
          await this.storedPhotosReady;
          if (finaleRunId !== this.poetryRunId) return;
          if (this.experience.mode !== 'TREE' || !this.experience.photoWall.items.some(photo => photo.dataUrl)) {
            this._setOpeningPlaying(false);
            return;
          }
        }
        this._clearIntroPoetry();
        this.finale.play(this.blessing, () => {
          if (this.experience.mode === 'TREE') this.experience.startPhotoFireworks({ afterBlessing: true });
          this._setOpeningPlaying(false);
        });
      }, 3000);
    }, lastCharacterAt + BLESSING_HOLD_MS);
  }

  _initGreeting() {
    this.greetingEl.textContent = this.savedGreeting;
    this.greetingEl.classList.toggle('custom', this.savedGreeting !== DEFAULT_GREETING);
    if (this.shared) this.greetingEl.removeAttribute('tabindex');
  }

  _initThemeDots() {
    this.themeGroup.innerHTML = '';
    for (const id of THEME_ORDER) {
      const theme = THEMES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-dot';
      btn.style.background = theme.swatch;
      btn.title = theme.name;
      btn.setAttribute('aria-label', `切换${theme.name}主题`);
      btn.dataset.themeId = id;
      btn.addEventListener('click', () => {
        this.experience.setTheme(id);
        this.applyThemeUI(id);
        this.sound?.playSfx('theme');
      });
      this.themeGroup.appendChild(btn);
      this.themeButtons.set(id, btn);
    }
  }

  _measureViewport() {
    const resize = () => {
      this.viewportW = this.experience.canvas.clientWidth || window.innerWidth;
      this.viewportH = this.experience.canvas.clientHeight || window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);
  }

  _showToast(message, durationMs = 2600) {
    if (!this.hintEl || !message) return;
    clearTimeout(this._hintTipTimer);
    this.hintEl.textContent = message;
    this.hintEl.classList.add('is-toast');
    this._hintTipTimer = setTimeout(() => this.hintEl.classList.remove('is-toast'), durationMs);
  }

  applyThemeUI(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;
    const root = document.documentElement.style;
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-soft', theme.accentSoft);
    root.setProperty('--greeting-color', theme.textColor);
    root.setProperty('--greeting-shadow', theme.textShadow);
    this.drawGreeting?.();

    this.themeName.textContent = theme.name;
    for (const [id, btn] of this.themeButtons) {
      btn.setAttribute('aria-pressed', String(id === themeId));
      btn.classList.toggle('active', id === themeId);
    }
  }

  syncRotateUI() {
    const auto = this.experience.autoRotate;
    this.btnRotate.classList.toggle('paused', !auto);
    this.btnRotate.setAttribute('aria-label', auto ? '暂停自动旋转' : '继续自动旋转');
  }

  syncModeUI() {
    const isScatter = this.experience.mode === 'SCATTER';
    const isFocus = this.experience.mode === 'FOCUS';
    const hideGreeting = isScatter || isFocus;
    this._syncGreetingVisibility();
    if (hideGreeting && this.openingPlaying) {
      this.cancelIntroPoetry();
    }
    this.modeLabel.textContent = hideGreeting ? '聚合成树' : '星云散开';
    this.btnMode.classList.toggle('active', hideGreeting);
  }

  _syncGreetingVisibility() {
    const hidden = this.experience.mode !== 'TREE' || this.experience.photoFireworks.playing;
    if (hidden && this.editingGreeting) this._finishEditGreeting(true);
    this.greetingEl.inert = hidden;
    this.greetingEl.closest('.dedication').classList.toggle('greeting-hidden', hidden);
    // 聚回树形或取消编辑时补回静态寄语，避免重启祝福烟花。
    if (!hidden && this.experience.introCompleted && !this.openingPlaying &&
        this.introPoetry.classList.contains('hidden') && !this._hasCustomBlessing()) {
      this.poetryLinesEl.textContent = DEFAULT_BLESSING.lines[0];
      this.introPoetry.classList.remove('hidden', 'personal');
      this.introPoetry.classList.add('is-visible');
    }
  }

  updateStatus({ count, ms, mode, theme, fps, resolution }) {
    const modeText =
      mode === 'SCATTER' ? '星云态' : mode === 'FOCUS' ? '照片聚焦' : '圣诞树';
    const fpsPart = fps ? ` · ${fps} FPS` : '';
    const timePart = resolution ? ` · ${resolution}` : ms !== undefined ? ` · ${ms} ms` : '';
    this.statusEl.textContent = `${count.toLocaleString()} 粒子 · ${theme} · ${modeText}${fpsPart}${timePart}`;
  }

  syncPhotoFireworksUI(playing, failed) {
    if (!playing && this.experience.mode === 'SCATTER') this._showToast('向下快划，回到圣诞树', 2400);
    this.btnPhotoFireworks.classList.toggle('active', playing);
    this.btnPhotoFireworks.setAttribute('aria-pressed', String(playing));
    this.showLabel.textContent = playing ? '停止烟花' : '烟花秀';
    this._syncGreetingVisibility();
    if (!playing && this.plainFireworksActive) {
      this.plainFireworksActive = false;
      this.finale.cancel();
    }
    if (failed) {
      this.openPhotoModal();
      this._setPhotoModalStatus('这些照片暂时无法读取，烟花秀没有播放。');
    }
  }

  playFireworksWithoutPhotos(complete) {
    this.plainFireworksActive = true;
    this.finale.play(this.blessing, complete, { standalone: true });
  }

  async _loadStoredPhotos() {
    if (!this.photoStore) return;
    await this.photoStore.init();
    const list = await this.photoStore.getAll();
    for (const item of list) {
      this.experience.photoWall.addPhoto(item);
    }
    this.refreshPhotoUI();
  }

  _setPhotoModalStatus(message) {
    if (!this.photoModalStatus) return;
    this.photoModalStatus.textContent = message || '';
    this.photoModalStatus.classList.toggle('hidden', !message);
  }

  refreshPhotoUI() {
    const items = this.experience.photoWall.items;
    const count = items.length;
    this.photoBadge.textContent = String(count);
    this.photoBadge.classList.toggle('hidden', count === 0);

    if (this.photoModalTitle) {
      this.photoModalTitle.textContent = this.shared
        ? '星河照片挂件'
        : `星河照片挂件（${count} / ${MAX_SHARE_PHOTOS}）`;
    }
    if (!this.shared) {
      if (this.btnPhotoUpload) {
        this.btnPhotoUpload.disabled = count >= MAX_SHARE_PHOTOS;
      }
      if (count >= MAX_SHARE_PHOTOS && !this.photoModalStatus?.textContent) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，如需更换请先删除已有照片。`
        );
      } else if (
        count < MAX_SHARE_PHOTOS &&
        this.photoModalStatus?.textContent?.includes('如需更换请先删除')
      ) {
        this._setPhotoModalStatus('');
      }
    }

    this.photoGrid.innerHTML = '';
    if (!count) {
      const empty = document.createElement('div');
      empty.className = 'photo-empty';
      empty.textContent = '暂无挂件照片，点击「上传照片」即可添加到圣诞树。';
      this.photoGrid.appendChild(empty);
      return;
    }

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'photo-thumb-card';
      card.title = '点击在 3D 场景中聚焦观赏';

      const img = document.createElement('img');
      img.src = item.dataUrl;
      img.alt = '照片挂件';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'photo-thumb-del';
      del.textContent = '×';
      del.title = '删除照片';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.photoStore?.remove(item.id);
        this.experience.photoWall.removePhoto(item.id);
        if (this.experience.focusedPhotoId === item.id) {
          this.experience.exitFocus();
        }
        this.refreshPhotoUI();
      });

      card.addEventListener('click', () => {
        if (!this.experience.photoWall.visible) {
          this.experience.photoWall.setVisible(true);
        }
        this.closePhotoModal();
        this.experience.focusPhoto(item.id);
        this.syncModeUI();
      });

      card.appendChild(img);
      if (!this.shared) card.appendChild(del);
      this.photoGrid.appendChild(card);
    }
  }

  openPhotoModal() {
    this._setPhotoModalStatus('');
    this.refreshPhotoUI();
    this.photoModal.classList.remove('hidden');
  }

  closePhotoModal() {
    this.photoModal.classList.add('hidden');
  }

  _syncCamPreview() {
    const fullscreen = document.body.classList.contains('scene-fullscreen');
    this.handController?.setPreviewVisible(!fullscreen && !this.camCollapsed);
  }

  setCamCollapsed(collapsed) {
    this.camCollapsed = Boolean(collapsed);
    this.camHud?.classList.toggle('is-collapsed', this.camCollapsed);
    this._syncCamPreview();
    if (this.btnCamCollapse) {
      this.btnCamCollapse.textContent = this.camCollapsed ? '展开' : '收起';
      this.btnCamCollapse.setAttribute('aria-label', this.camCollapsed ? '展开摄像头画面' : '收起摄像头画面');
    }
  }

  handleCamState({ active, loading, message, error, progress }) {
    const isActive = Boolean(active);
    this.btnCam.classList.toggle('active', isActive);
    document.body.classList.toggle('gesture-active', isActive);
    this.experience.setGesturePerformanceMode(isActive && !this.handController?.remote);
    if (isActive) {
      this._syncCamPreview();
    } else {
      this.updateReticle({ visible: false });
    }
    if (active || loading || error) {
      this.camHud.classList.remove('hidden');
    } else {
      this.camHud.classList.add('hidden');
    }
    if (this.camProgress && this.camProgressBar) {
      if (loading && typeof progress === 'number') {
        this.camProgress.classList.remove('hidden');
        this.camProgressBar.style.width = `${Math.max(4, Math.min(100, progress))}%`;
      } else {
        this.camProgress.classList.add('hidden');
        this.camProgressBar.style.width = '0%';
      }
    }
    if (error) {
      this.setCamCollapsed(false);
      this.camError.textContent = error;
      this.camError.classList.remove('hidden');
      this.gestureBadge.textContent = '手势不可用';
      this.gestureBadge.classList.remove('active');
    } else {
      this.camError.classList.add('hidden');
      if (message) {
        this.gestureBadge.textContent = message;
      }
    }
  }

  handleGestureLabel(text, detected) {
    this.gestureBadge.textContent = text;
    this.gestureBadge.classList.toggle('active', Boolean(detected));
    if (!detected) {
      this.updateReticle({ visible: false });
    }
  }

  updateReticle({ visible, x = 0.5, y = 0.5, locked = false, pinching = false }) {
    if (!this.handReticle) return;
    const prev = this._lastReticle;
    if (!visible) {
      if (!prev.visible) return;
      prev.visible = false;
      prev.locked = false;
      prev.pinching = false;
      this.handReticle.classList.add('hidden');
      this.handReticle.classList.remove('is-locked', 'is-pinching');
      return;
    }

    if (!prev.visible) {
      this.handReticle.classList.remove('hidden');
    }
    const nextLocked = Boolean(locked);
    if (nextLocked !== prev.locked) {
      this.handReticle.classList.toggle('is-locked', nextLocked);
      prev.locked = nextLocked;
    }
    const nextPinching = Boolean(pinching);
    if (nextPinching !== prev.pinching) {
      this.handReticle.classList.toggle('is-pinching', nextPinching);
      prev.pinching = nextPinching;
    }
    const px = (x * this.viewportW).toFixed(1);
    const py = (y * this.viewportH).toFixed(1);
    if (!prev.visible || px !== prev.px || py !== prev.py) {
      this.handReticle.style.translate = `calc(${px}px - 50%) calc(${py}px - 50%)`;
      prev.px = px;
      prev.py = py;
    }
    prev.visible = true;
  }

  _beginEditGreeting() {
    if (this.shared || this.editingGreeting) return;
    this.editingGreeting = true;
    this.savedGreeting = this.greetingEl.textContent.trim() || DEFAULT_GREETING;
    this.greetingEl.contentEditable = 'true';
    this.greetingEl.focus();

    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(this.greetingEl);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  _finishEditGreeting(save) {
    if (!this.editingGreeting) return;
    this.editingGreeting = false;
    this.greetingEl.contentEditable = 'false';

    if (save) {
      const next = this.greetingEl.textContent.replace(/\s+/g, ' ').trim();
      this.savedGreeting = next || DEFAULT_GREETING;
      this._initGreeting();
      this._savePreference(GREETING_STORAGE_KEY, this.savedGreeting);
    } else {
      this.greetingEl.textContent = this.savedGreeting;
    }
  }

  syncFullscreenUI() {
    if (getFullscreenElement()) this.viewportOnly = false;
    const active = Boolean(getFullscreenElement() || this.viewportOnly);
    this.lastFullscreenTap = null;
    document.body.classList.toggle('scene-fullscreen', active);
    this._syncCamPreview();
    if (active) {
      document.body.classList.remove('immersive');
      this.setToolbarHidden(true);
      this.experience.canvas.focus({ preventScroll: true });
    }
    this.btnFull.classList.toggle('active', active);
    this.btnFull.title = active ? '退出全屏 (F)' : '全屏 (F)，双击画面退出';
    this.btnFull.setAttribute('aria-label', this.btnFull.title);
  }

  handleFullscreenTap({ timeStamp, clientX, clientY }) {
    if (!document.body.classList.contains('scene-fullscreen')) return false;
    const last = this.lastFullscreenTap;
    if (last && timeStamp - last.timeStamp < 400 &&
        Math.hypot(clientX - last.clientX, clientY - last.clientY) < 44) {
      this.lastFullscreenTap = null;
      this._toggleFullscreen();
    } else {
      this.lastFullscreenTap = { timeStamp, clientX, clientY };
    }
    return true;
  }

  syncSoundUI() {
    const playing = Boolean(this.sound?.isPlaying);
    const pending = Boolean(this.sound?.isPendingUnlock);
    const on = playing || pending;
    const trackName = this.sound?.currentTrack?.name || '';
    if (this.btnSound) {
      this.btnSound.classList.toggle('active', playing);
      this.btnSound.classList.toggle('pending', pending);
      this.btnSound.setAttribute('aria-pressed', String(on));
      this.btnSound.setAttribute(
        'aria-label',
        playing ? '关闭音乐与音效' : pending ? '音乐已默认开启，点击开始播放' : '开启音乐与音效'
      );
      this.btnSound.title = pending
        ? `音乐已默认开启，点击开始播放${trackName ? ` · ${trackName}` : ''} (M)`
        : `${playing ? '关闭' : '开启'}音乐与音效${trackName ? ` · ${trackName}` : ''} (M)`;
    }
    if (this.trackName) this.trackName.textContent = trackName || '圣诞歌单';
    if (!this.musicDialog || !this.sound) return;
    const list = this.musicDialog.querySelector('#music-list');
    if (this.renderedTracks !== this.sound.tracks) {
      this.renderedTracks = this.sound.tracks;
      list.replaceChildren(...this.renderedTracks.map((track, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'music-track';
        const number = document.createElement('span');
        number.textContent = String(index + 1).padStart(2, '0');
        const title = document.createElement('span');
        title.textContent = track.name;
        const style = document.createElement('small');
        style.textContent = track.style || '备用合成曲';
        title.append(style);
        const time = document.createElement('span');
        time.textContent = track.duration || '∞';
        button.append(number, title, time);
        button.addEventListener('click', () => this.sound.selectTrack(index));
        return button;
      }));
    }
    Array.from(list.children).forEach((row, index) => {
      const selected = index === this.sound.currentTrackIdx;
      row.setAttribute('aria-current', String(selected));
      row.firstElementChild.textContent = selected && playing ? '▶' : String(index + 1).padStart(2, '0');
    });
    this.musicDialog.querySelector('#music-toggle').textContent = playing ? '暂停' : '播放';
    const repeat = this.musicDialog.querySelector('#music-repeat');
    repeat.setAttribute('aria-pressed', String(this.sound.repeatOne));
    repeat.classList.toggle('active', this.sound.repeatOne);
    repeat.hidden = !this.sound.currentTrack.duration;
    const volume = Math.round(100 * this.sound.musicVolume);
    this.musicDialog.querySelector('#music-volume').value = volume;
    this.musicDialog.querySelector('output').textContent = volume + '%';
  }

  async _switchTrack() {
    const track = await this.sound?.nextTrack();
    if (track?.name) this._showToast(`正在播放：${track.name}`);
  }

  async _toggleFullscreen() {
    if (this.viewportOnly) {
      this.viewportOnly = false;
    } else if (getFullscreenElement()) {
      await exitFullscreen();
    } else {
      // Some embedded browsers deny native fullscreen. Still hide our own UI.
      this.viewportOnly = !await enterFullscreen();
    }
    this.syncFullscreenUI();
  }

  setToolbarHidden(hidden) {
    const toolbar = this.btnToolbarHide.closest('.toolbar');
    const moveFocus = hidden ? toolbar.contains(document.activeElement) : document.activeElement === this.btnToolbarShow;
    this.toolbarHidden = Boolean(hidden);
    toolbar.inert = this.toolbarHidden;
    document.body.classList.toggle('toolbar-hidden', this.toolbarHidden);
    this.btnToolbarShow.setAttribute('aria-expanded', String(!this.toolbarHidden));
    this.btnToolbarShow.setAttribute('aria-label', hidden ? '展开设置' : '收起设置');
    if (moveFocus) (hidden ? this.btnToolbarShow : this.btnToolbarHide).focus({ preventScroll: true });
  }

  startFireworks() {
    if (this.experience.photoFireworks.playing || !this.experience.startPhotoFireworks()) return;
    this.cancelIntroPoetry();
    if (this.experience.mobile || this.viewportW <= 820) this.setToolbarHidden(true);
  }

  _bindEvents() {
    this.btnRotate.addEventListener('click', () => {
      this.experience.setAutoRotate(!this.experience.autoRotate);
      this.syncRotateUI();
    });

    this.btnReplay?.addEventListener('click', () => {
      this.experience.replayIntro();
      this.syncModeUI();
    });

    this.btnMode.addEventListener('click', () => {
      const nextMode = this.experience.mode === 'TREE' ? 'SCATTER' : 'TREE';
      this.experience.setMode(nextMode);
      this.syncModeUI();
      this.sound?.playSfx(nextMode === 'SCATTER' ? 'explode' : 'gather');
    });
    this.btnPhotoFireworks.addEventListener('click', () => {
      if (this.experience.photoFireworks.playing) {
        this.experience.photoFireworks.stop();
        return;
      }
      this.startFireworks();
    });

    this.selectQuality.addEventListener('change', (e) => {
      this.experience.setQuality(e.target.value);
    });

    this.btnCam.addEventListener('click', () => {
      this.handController.toggle();
    });

    this.btnCamCollapse?.addEventListener('click', () => {
      this.setCamCollapsed(!this.camCollapsed);
    });

    this.btnCamClose.addEventListener('click', () => {
      this.handController.stop();
    });

    this.btnPhotos?.addEventListener('click', () => this.openPhotoModal());
    this.btnBlessing?.addEventListener('click', () => this.openBlessingModal());
    this.poetryLetter?.addEventListener('click', () => this.openBlessingModal());
    this.btnBlessingClose?.addEventListener('click', () => this.closeBlessingModal());
    this.btnBlessingCancel?.addEventListener('click', () => this.closeBlessingModal());
    this.blessingModal?.addEventListener('click', (e) => {
      if (e.target === this.blessingModal) this.closeBlessingModal();
    });
    this.btnBlessingReset?.addEventListener('click', () => {
      this.inputBlessingTo.value = DEFAULT_BLESSING.to;
      this.inputBlessingBody.value = DEFAULT_BLESSING.lines.join('\n');
      this.inputBlessingSender.value = '';
      this.inputBlessingFirework.value = '';
    });
    this.btnBlessingSave?.addEventListener('click', () => {
      const to = this.inputBlessingTo.value.trim();
      const lines = this.inputBlessingBody.value
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      this.blessing = {
        ...(to || lines.length ? { to, lines } : DEFAULT_BLESSING),
        sender: this.inputBlessingSender.value.trim(),
        fireworkText: this.inputBlessingFirework.value.trim(),
      };
      this._savePreference(BLESSING_STORAGE_KEY, JSON.stringify(this.blessing));
      this.closeBlessingModal();
      if (this.experience.mode !== 'TREE') this.experience.setMode('TREE');
      if (this.experience.introCompleted) this.playIntroPoetry();
    });
    this.btnPhotoClose?.addEventListener('click', () => this.closePhotoModal());
    this.photoModal?.addEventListener('click', (e) => {
      if (e.target === this.photoModal) this.closePhotoModal();
    });

    this.btnPhotoUpload?.addEventListener('click', () => this.photoInput.click());
    this.photoInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      const remaining = Math.max(0, MAX_SHARE_PHOTOS - this.experience.photoWall.items.length);
      if (remaining <= 0) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，请先删除部分照片后再上传。`
        );
        this.refreshPhotoUI();
        return;
      }
      const accepted = files.slice(0, remaining);
      const skipped = files.length - accepted.length;
      let added = 0;
      for (const file of accepted) {
        if (this.experience.photoWall.items.length >= MAX_SHARE_PHOTOS) break;
        try {
          const normalized = await normalizeImageFile(file);
          const item = {
            id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ...normalized,
          };
          await this.photoStore?.add(item);
          this.experience.photoWall.addPhoto(item);
          added++;
        } catch (err) {
          console.warn('Upload photo skipped:', err);
        }
      }
      if (skipped > 0) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，已添加前 ${added} 张（超出 ${skipped} 张未导入）。`
        );
      } else {
        this._setPhotoModalStatus('');
      }
      if (!this.experience.photoWall.visible) {
        this.experience.photoWall.setVisible(true);
      }
      this.refreshPhotoUI();
    });

    this.btnPhotoClear?.addEventListener('click', async () => {
      await this.photoStore?.clear();
      this.experience.photoWall.clear();
      if (this.experience.mode === 'FOCUS') {
        this.experience.exitFocus();
      }
      this._setPhotoModalStatus('');
      this.refreshPhotoUI();
    });

    this.btnReset.addEventListener('click', () => {
      const prevMode = this.experience.mode;
      this.experience.resetView();
      this.syncModeUI();
      if (prevMode !== 'TREE') this.sound?.playSfx('gather');
    });

    this.btnFull.addEventListener('click', () => this._toggleFullscreen());
    document.addEventListener('fullscreenchange', () => this.syncFullscreenUI());
    document.addEventListener('webkitfullscreenchange', () => this.syncFullscreenUI());
    this.btnToolbarHide?.addEventListener('click', () => this.setToolbarHidden(true));
    this.btnToolbarShow.addEventListener('click', () => this.setToolbarHidden(!this.toolbarHidden));
    document.addEventListener('pointerdown', (e) => {
      if (!this.toolbarHidden && !e.target.closest('.toolbar, #btn-toolbar-show')) this.setToolbarHidden(true);
    });
    document.getElementById('btn-immersive').addEventListener('click', () => {
      this.setToolbarHidden(true);
      document.body.classList.add('immersive');
      this.experience.canvas.focus();
      this._showToast('轻点画面或按 Esc 恢复界面');
    });
    this.btnSound?.addEventListener('click', () => this.sound?.toggle());
    document.getElementById('btn-music-list')?.addEventListener('click', () => this.musicDialog.showModal());
    document.getElementById('music-toggle')?.addEventListener('click', () => this.sound.toggle());
    document.getElementById('btn-music-next')?.addEventListener('click', () => this.sound.nextTrack());
    document.getElementById('music-repeat')?.addEventListener('click', () => this.sound.setRepeatOne(!this.sound.repeatOne));
    document.getElementById('music-volume')?.addEventListener('input', e => this.sound.setMusicVolume(e.target.valueAsNumber / 100));

    this.greetingEl.addEventListener('click', () => this._beginEditGreeting());
    this.greetingEl.addEventListener('blur', () => this._finishEditGreeting(true));
    this.greetingEl.addEventListener('keydown', (e) => {
      if (!this.editingGreeting && e.key === 'Enter') {
        e.preventDefault();
        this._beginEditGreeting();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        this._finishEditGreeting(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._finishEditGreeting(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (document.querySelector('.pairing[open]')) return;
      if (this.editingGreeting || document.getElementById('tree-share-dialog').open) return;
      if (this.musicDialog?.open) {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          if (e.key.toLowerCase() === 'n') this.sound.nextTrack();
          if (e.key.toLowerCase() === 'm') this.sound.toggle();
        }
        return;
      }
      if (document.body.classList.contains('scene-fullscreen')) {
        if (e.key === 'Escape') {
          this._toggleFullscreen();
          return;
        }
        if (['h', 'g'].includes(e.key.toLowerCase())) return;
      }
      if (e.key === 'Escape') {
        if (document.body.classList.contains('immersive')) {
          document.body.classList.remove('immersive');
          return;
        }
        if (!this.toolbarHidden) {
          this.setToolbarHidden(true);
          return;
        }
        if (this.blessingModal && !this.blessingModal.classList.contains('hidden')) {
          this.closeBlessingModal();
          return;
        }
        if (!this.photoModal.classList.contains('hidden')) {
          this.closePhotoModal();
          return;
        }
        if (this.experience.photoFireworks.playing) {
          this.experience.photoFireworks.stop();
          return;
        }
        if (this.experience.mode === 'FOCUS') {
          this.experience.exitFocus();
          this.syncModeUI();
        }
        return;
      }
      if (!this.blessingModal.classList.contains('hidden') || !this.photoModal.classList.contains('hidden')) return;
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      const k = e.key.toLowerCase();
      if (k === 'h') document.body.classList.remove('immersive');
      if (e.code === 'Space') {
        if (tag === 'BUTTON' && document.activeElement.matches(':focus-visible')) return;
        e.preventDefault();
        this.experience.setAutoRotate(!this.experience.autoRotate);
        this.syncRotateUI();
      } else if (k === 'x' || k === '2') {
        const nextMode = this.experience.mode === 'TREE' ? 'SCATTER' : 'TREE';
        this.experience.setMode(nextMode);
        this.syncModeUI();
        this.sound?.playSfx(nextMode === 'SCATTER' ? 'explode' : 'gather');
      } else if (k === 't' || k === '1') {
        const prevMode = this.experience.mode;
        this.experience.setMode('TREE');
        this.syncModeUI();
        if (prevMode !== 'TREE') this.sound?.playSfx('gather');
      } else if (k === 'r') {
        const prevMode = this.experience.mode;
        this.experience.resetView();
        this.syncModeUI();
        if (prevMode !== 'TREE') this.sound?.playSfx('gather');
      } else if (k === 'i') {
        this.experience.replayIntro();
        this.syncModeUI();
      } else if (k === 'g') {
        if (this.experience.photoWall.hasVisiblePhotos()) {
          this.experience.grabNearestPhoto(0, 0);
          this.syncModeUI();
        } else {
          this.openPhotoModal();
        }
      } else if (k === 'f') {
        this._toggleFullscreen();
      } else if (k === 'h') {
        this.setToolbarHidden(!this.toolbarHidden);
      } else if (k === 'm') {
        this.sound?.toggle();
      } else if (k === 'n') {
        this._switchTrack();
      }
    });
  }
}
