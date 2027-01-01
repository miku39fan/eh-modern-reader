import { saveReadingProgress, saveSettings } from '../shared/config.js';

const READER_STYLES = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
}

* {
  box-sizing: border-box;
}

.ehmr-root {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: #0d0f14;
  color: #f1f5f9;
  display: flex;
  flex-direction: column;
  user-select: none;
}

.ehmr-topbar,
.ehmr-bottombar {
  position: fixed;
  left: 0;
  right: 0;
  z-index: 20;
  background: rgba(15, 18, 26, 0.92);
  backdrop-filter: blur(12px);
  border-color: rgba(255, 255, 255, 0.08);
  transition: transform 0.22s ease, opacity 0.22s ease;
}

.ehmr-topbar {
  top: 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.ehmr-bottombar {
  bottom: 0;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding: 10px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ehmr-root.hud-hidden .ehmr-topbar {
  transform: translateY(-100%);
  opacity: 0;
  pointer-events: none;
}

.ehmr-root.hud-hidden .ehmr-bottombar {
  transform: translateY(100%);
  opacity: 0;
  pointer-events: none;
}

.ehmr-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #f8fafc;
}

.ehmr-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  background: rgba(99, 102, 241, 0.16);
  color: #c7d2fe;
  border: 1px solid rgba(99, 102, 241, 0.3);
  white-space: nowrap;
}

.ehmr-pill.ok {
  background: rgba(34, 197, 94, 0.16);
  color: #bbf7d0;
  border-color: rgba(34, 197, 94, 0.35);
}

.ehmr-pill.warn {
  background: rgba(245, 158, 11, 0.18);
  color: #fde68a;
  border-color: rgba(245, 158, 11, 0.38);
}

.ehmr-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: #f1f5f9;
  font-size: 12px;
  padding: 6px 11px;
  border-radius: 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.ehmr-btn:hover {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.24);
}

.ehmr-btn.primary {
  background: #6366f1;
  border-color: #818cf8;
  color: #fff;
}

.ehmr-btn.primary:hover {
  background: #4f46e5;
}

.ehmr-btn.active {
  background: rgba(99, 102, 241, 0.28);
  border-color: #818cf8;
  color: #fff;
}

.ehmr-btn.danger {
  background: rgba(239, 68, 68, 0.2);
  border-color: rgba(239, 68, 68, 0.4);
  color: #fecaca;
}

.ehmr-viewport {
  flex: 1;
  overflow-y: auto;
  overflow-x: auto;
  scroll-behavior: auto;
  position: relative;
  outline: none;
}

.ehmr-scroll-list {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 58px 16px 110px;
  min-height: 100%;
}

.ehmr-page-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 68vh;
  border-radius: 6px;
  background: #151922;
  overflow: hidden;
}

.ehmr-page-slot.loaded {
  min-height: auto;
  background: transparent;
}

.ehmr-page-slot img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: 4px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
}

.ehmr-fit-width .ehmr-page-slot img {
  width: min(980px, 94vw);
  max-width: 94vw;
  height: auto;
}

.ehmr-fit-height .ehmr-page-slot img {
  max-height: 92vh;
  width: auto;
  max-width: 96vw;
}

.ehmr-fit-original .ehmr-page-slot img {
  width: auto;
  max-width: none;
  height: auto;
}

.ehmr-fit-custom .ehmr-page-slot img {
  width: var(--ehmr-custom-width, 80vw);
  max-width: 180vw;
  height: auto;
}

.ehmr-paged-stage {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 54px 12px 104px;
  gap: 8px;
}

.ehmr-paged-stage.rtl {
  flex-direction: row-reverse;
}

.ehmr-paged-stage .ehmr-page-slot {
  width: auto;
  min-width: 320px;
  min-height: 65vh;
  max-width: 96vw;
}

.ehmr-paged-stage.double .ehmr-page-slot {
  max-width: 48vw;
}

.ehmr-paged-stage.double .ehmr-page-slot img {
  max-height: 88vh;
  max-width: 47vw;
  width: auto;
}

.ehmr-page-badge {
  position: absolute;
  top: 10px;
  left: 10px;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11px;
  background: rgba(0, 0, 0, 0.62);
  color: #cbd5e1;
  pointer-events: none;
}

.ehmr-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 36px 20px;
  text-align: center;
  color: #94a3b8;
  font-size: 13px;
}

.ehmr-spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.14);
  border-top-color: #818cf8;
  animation: ehmr-spin 0.8s linear infinite;
}

@keyframes ehmr-spin {
  to { transform: rotate(360deg); }
}

.ehmr-progress-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.ehmr-buffer-bar {
  position: relative;
  flex: 1;
  height: 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
  cursor: pointer;
}

.ehmr-buffer-canvas {
  width: 100%;
  height: 100%;
  display: block;
}

.ehmr-controls-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.ehmr-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ehmr-label {
  font-size: 12px;
  color: #94a3b8;
}

.ehmr-range {
  width: 82px;
  accent-color: #6366f1;
  cursor: pointer;
}

.ehmr-toast {
  position: fixed;
  top: 66px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  padding: 8px 16px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.94);
  border: 1px solid rgba(129, 140, 248, 0.45);
  color: #f8fafc;
  font-size: 13px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}

.ehmr-toast.show {
  opacity: 1;
}

.ehmr-floating-indicator {
  position: fixed;
  right: 16px;
  bottom: 14px;
  z-index: 15;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 12px;
  background: rgba(15, 18, 26, 0.72);
  color: #cbd5e1;
  border: 1px solid rgba(255, 255, 255, 0.08);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.ehmr-root.hud-hidden .ehmr-floating-indicator {
  opacity: 1;
}
`;

/**
 * 沉浸式现代漫画阅读器（Shadow DOM 隔离 + 虚拟窗口内存回收 + 双层缓冲进度条）
 */
export class ModernReaderUI {
  constructor(engine, settings, options = {}) {
    this.engine = engine;
    this.settings = { ...settings };
    this.onClose = options.onClose || (() => {});
    this.initialPage = Math.max(1, options.initialPage || 1);

    this.currentPage = this.initialPage;
    this.hudHidden = false;
    this.autoPlaying = false;
    this.rafId = null;
    this.autoFlipTimer = null;
    this.lastFrameTime = 0;

    this.host = null;
    this.shadow = null;
    this.root = null;
    this.viewport = null;
    this.stage = null;
    this.bufferCanvas = null;

    this.slotMap = new Map(); // pageNum -> HTMLElement
    this.activeObjectUrls = new Map(); // pageNum -> objectURL（虚拟窗口托管）
    this.decodingSet = new Set();
    this.unsubEngine = null;
    this.toastTimer = null;
    this.scrollSyncRaf = null;
    this.prevBodyOverflow = '';
  }

  mount() {
    this.prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    this.host = document.createElement('div');
    this.host.id = 'ehmr-reader-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = READER_STYLES;
    this.shadow.appendChild(style);

    this.root = document.createElement('div');
    this.root.className = 'ehmr-root';
    this.root.innerHTML = this.buildShellHtml();
    this.shadow.appendChild(this.root);
    document.documentElement.appendChild(this.host);

    this.viewport = this.shadow.getElementById('ehmr-viewport');
    this.stage = this.shadow.getElementById('ehmr-stage');
    this.bufferCanvas = this.shadow.getElementById('ehmr-buffer-canvas');

    this.bindEvents();
    this.applyFitClass();
    this.rebuildStage();
    this.updateToolbarState();

    this.unsubEngine = this.engine.subscribe((event, payload) => {
      if (event === 'page') {
        this.onPageStateChanged(payload);
      } else if (event === 'stats') {
        this.updateCacheStatsUI(payload);
      } else if (event === 'warning') {
        this.showToast(payload, 5000);
      }
    });

    this.engine.setCurrentPage(this.currentPage);
    this.updateCacheStatsUI(this.engine.getStats());

    // 跳转到起始页
    requestAnimationFrame(() => {
      this.goToPage(this.initialPage, true);
      this.viewport.focus();
    });
  }

  buildShellHtml() {
    const s = this.settings;
    return `
      <div class="ehmr-topbar">
        <button class="ehmr-btn" id="btn-close" title="退出阅读器 (Esc)">← 退出</button>
        <div class="ehmr-title" id="ehmr-title"></div>
        <span class="ehmr-pill" id="ehmr-cache-pill">缓存检测中...</span>
        <button class="ehmr-btn primary" id="btn-full-cache" title="在后台提前缓存整本漫画 (C)">⚡ 缓存整本</button>
        <button class="ehmr-btn" id="btn-export-cbz" title="将已缓存到本地的图片直接打包导出为 CBZ">📦 导出CBZ</button>
        <button class="ehmr-btn" id="btn-fullscreen" title="切换全屏 (F)">⛶ 全屏</button>
      </div>

      <div class="ehmr-toast" id="ehmr-toast"></div>
      <div class="ehmr-floating-indicator" id="ehmr-floating-indicator">1 / 1</div>

      <div class="ehmr-viewport" id="ehmr-viewport" tabindex="0">
        <div id="ehmr-stage"></div>
      </div>

      <div class="ehmr-bottombar">
        <div class="ehmr-progress-wrap">
          <span class="ehmr-label" id="ehmr-page-text" style="min-width:74px;">1 / 1</span>
          <div class="ehmr-buffer-bar" id="ehmr-buffer-bar" title="点击或拖动跳转页面（绿色=已缓存到本地）">
            <canvas class="ehmr-buffer-canvas" id="ehmr-buffer-canvas" width="600" height="14"></canvas>
          </div>
          <span class="ehmr-label" id="ehmr-percent-text" style="min-width:40px;text-align:right;">0%</span>
        </div>

        <div class="ehmr-controls-row">
          <div class="ehmr-group">
            <button class="ehmr-btn" data-mode="scroll">瀑布流</button>
            <button class="ehmr-btn" data-mode="single">单页</button>
            <button class="ehmr-btn" data-mode="double">双页</button>
            <button class="ehmr-btn" id="btn-rtl" style="display:none;" title="日漫从右向左排布">RTL</button>
            <button class="ehmr-btn" id="btn-cover-offset" style="display:none;" title="封面单独成页">封面错位</button>
          </div>

          <div class="ehmr-group">
            <button class="ehmr-btn" data-fit="width">适宽</button>
            <button class="ehmr-btn" data-fit="height">适高</button>
            <button class="ehmr-btn" data-fit="original">原图</button>
            <span class="ehmr-label">缩放</span>
            <input class="ehmr-range" type="range" id="input-zoom" min="45" max="150" value="${s.customZoom}" />
          </div>

          <div class="ehmr-group">
            <button class="ehmr-btn" id="btn-autoplay" title="开启或停止自动滚动/定时翻页 (G)">▶ 自动翻页</button>
            <span class="ehmr-label" id="label-speed">速度 ${s.autoScrollSpeed}</span>
            <input class="ehmr-range" type="range" id="input-speed" min="1" max="10" value="${s.autoScrollSpeed}" />
            <button class="ehmr-btn" id="btn-help" title="快捷键说明">?</button>
          </div>
        </div>
      </div>
    `;
  }

  bindEvents() {
    this.shadow.getElementById('ehmr-title').textContent = this.engine.title;

    this.shadow.getElementById('btn-close').addEventListener('click', () => this.destroy());
    this.shadow.getElementById('btn-fullscreen').addEventListener('click', () => this.toggleFullscreen());

    this.shadow.getElementById('btn-full-cache').addEventListener('click', () => {
      const stats = this.engine.getStats();
      if (stats.complete) {
        this.showToast('整本已全部缓存到本地，可直接流畅阅读！');
      } else if (stats.targetFullCache && !stats.paused) {
        this.engine.pause();
        this.showToast('已暂停后台缓存');
      } else {
        this.engine.startFullCache();
        this.showToast('已开启整本后台预缓存，正在多节点加速拉取...');
      }
    });

    this.shadow.getElementById('btn-export-cbz').addEventListener('click', async () => {
      try {
        this.showToast('正在将本地已缓存页面打包为 CBZ...');
        const count = await this.engine.exportAsCbz();
        this.showToast(`导出成功！已打包 ${count} 页为 .cbz 文件`);
      } catch (err) {
        this.showToast(err.message || '导出失败', 3500);
      }
    });

    // 阅读模式切换
    this.shadow.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stopAutoPlay();
        this.settings.readingMode = btn.dataset.mode;
        saveSettings({ readingMode: this.settings.readingMode });
        this.rebuildStage();
        this.updateToolbarState();
        this.goToPage(this.currentPage, true);
      });
    });

    this.shadow.getElementById('btn-rtl').addEventListener('click', () => {
      this.settings.rtlDoublePage = !this.settings.rtlDoublePage;
      saveSettings({ rtlDoublePage: this.settings.rtlDoublePage });
      this.rebuildStage();
      this.updateToolbarState();
      this.goToPage(this.currentPage, true);
    });

    this.shadow.getElementById('btn-cover-offset').addEventListener('click', () => {
      this.settings.coverOffset = !this.settings.coverOffset;
      saveSettings({ coverOffset: this.settings.coverOffset });
      this.rebuildStage();
      this.updateToolbarState();
      this.goToPage(this.currentPage, true);
    });

    // 缩放模式
    this.shadow.querySelectorAll('[data-fit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.imageFit = btn.dataset.fit;
        saveSettings({ imageFit: this.settings.imageFit });
        this.applyFitClass();
        this.updateToolbarState();
      });
    });

    this.shadow.getElementById('input-zoom').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      this.settings.imageFit = 'custom';
      this.settings.customZoom = val;
      this.root.style.setProperty('--ehmr-custom-width', `${val}vw`);
      this.applyFitClass();
      this.updateToolbarState();
      saveSettings({ imageFit: 'custom', customZoom: val });
    });

    // 自动滚动 / 自动翻页
    this.shadow.getElementById('btn-autoplay').addEventListener('click', () => this.toggleAutoPlay());

    this.shadow.getElementById('input-speed').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      if (this.settings.readingMode === 'scroll') {
        this.settings.autoScrollSpeed = val;
        saveSettings({ autoScrollSpeed: val });
      } else {
        this.settings.autoFlipInterval = Math.max(2, 13 - val);
        saveSettings({ autoFlipInterval: this.settings.autoFlipInterval });
        if (this.autoPlaying) {
          this.stopAutoPlay();
          this.startAutoPlay();
        }
      }
      this.updateToolbarState();
    });

    this.shadow.getElementById('btn-help').addEventListener('click', () => {
      this.showToast('快捷键：←/→ 或 A/D 翻页 · Space 翻屏 · G 自动翻页 · C 缓存整本 · F 全屏 · Esc 退出', 5500);
    });

    // 缓冲进度条点击跳转
    const bar = this.shadow.getElementById('ehmr-buffer-bar');
    const jumpByClientX = (clientX) => {
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetPage = Math.max(1, Math.min(this.engine.totalPages, Math.round(ratio * (this.engine.totalPages - 1)) + 1));
      this.goToPage(targetPage, true);
    };
    bar.addEventListener('click', (e) => jumpByClientX(e.clientX));

    // 视口点击交互（左/右翻页，中间切换顶底栏）
    this.viewport.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const rect = this.viewport.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;

      if (this.settings.readingMode !== 'scroll') {
        const isRtl = this.settings.readingMode === 'double' && this.settings.rtlDoublePage;
        if (ratio < 0.28) {
          isRtl ? this.nextPage() : this.prevPage();
          return;
        }
        if (ratio > 0.72) {
          isRtl ? this.prevPage() : this.nextPage();
          return;
        }
      }
      this.toggleHud();
    });

    // 瀑布流滚动时同步当前页码与虚拟窗口
    this.viewport.addEventListener(
      'scroll',
      () => {
        if (this.settings.readingMode !== 'scroll') return;
        if (this.scrollSyncRaf) return;
        this.scrollSyncRaf = requestAnimationFrame(() => {
          this.scrollSyncRaf = null;
          this.syncCurrentPageFromScroll();
        });
      },
      { passive: true }
    );

    // 键盘快捷键
    this._onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.destroy();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'PageDown') {
        e.preventDefault();
        this.nextPage();
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'PageUp') {
        e.preventDefault();
        this.prevPage();
      } else if (e.key === ' ') {
        e.preventDefault();
        if (this.settings.readingMode === 'scroll') {
          this.viewport.scrollBy({ top: this.viewport.clientHeight * 0.85, behavior: 'smooth' });
        } else {
          this.nextPage();
        }
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        this.toggleAutoPlay();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        this.toggleFullscreen();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        this.shadow.getElementById('btn-full-cache').click();
      }
    };
    window.addEventListener('keydown', this._onKeyDown, true);
  }

  applyFitClass() {
    this.root.classList.remove('ehmr-fit-width', 'ehmr-fit-height', 'ehmr-fit-original', 'ehmr-fit-custom');
    this.root.classList.add(`ehmr-fit-${this.settings.imageFit || 'width'}`);
    if (this.settings.imageFit === 'custom') {
      this.root.style.setProperty('--ehmr-custom-width', `${this.settings.customZoom || 85}vw`);
    }
  }

  updateToolbarState() {
    this.shadow.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.settings.readingMode);
    });
    this.shadow.querySelectorAll('[data-fit]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.fit === this.settings.imageFit);
    });

    const isDouble = this.settings.readingMode === 'double';
    const rtlBtn = this.shadow.getElementById('btn-rtl');
    const coverBtn = this.shadow.getElementById('btn-cover-offset');
    rtlBtn.style.display = isDouble ? '' : 'none';
    coverBtn.style.display = isDouble ? '' : 'none';
    rtlBtn.classList.toggle('active', this.settings.rtlDoublePage);
    coverBtn.classList.toggle('active', this.settings.coverOffset);

    const autoBtn = this.shadow.getElementById('btn-autoplay');
    autoBtn.classList.toggle('active', this.autoPlaying);
    autoBtn.textContent = this.autoPlaying
      ? this.settings.readingMode === 'scroll'
        ? '⏸ 停止滚动'
        : '⏸ 停止翻页'
      : this.settings.readingMode === 'scroll'
        ? '▶ 自动滚动'
        : '▶ 定时翻页';

    const speedLabel = this.shadow.getElementById('label-speed');
    const speedInput = this.shadow.getElementById('input-speed');
    if (this.settings.readingMode === 'scroll') {
      speedLabel.textContent = `速度 ${this.settings.autoScrollSpeed}`;
      speedInput.value = String(this.settings.autoScrollSpeed);
    } else {
      speedLabel.textContent = `${this.settings.autoFlipInterval}秒/页`;
      speedInput.value = String(Math.max(1, Math.min(10, 13 - this.settings.autoFlipInterval)));
    }
  }

  rebuildStage() {
    this.releaseAllObjectUrls();
    this.slotMap.clear();
    this.stage.innerHTML = '';

    const total = this.engine.totalPages;
    if (this.settings.readingMode === 'scroll') {
      this.stage.className = 'ehmr-scroll-list';
      this.stage.style.gap = `${this.settings.pageGap || 12}px`;
      for (let p = 1; p <= total; p++) {
        const slot = this.createPageSlot(p);
        this.slotMap.set(p, slot);
        this.stage.appendChild(slot);
      }
    } else {
      this.stage.className = `ehmr-paged-stage ${this.settings.readingMode === 'double' ? 'double' : ''} ${
        this.settings.readingMode === 'double' && this.settings.rtlDoublePage ? 'rtl' : ''
      }`;
      this.stage.style.gap = '10px';
    }
  }

  createPageSlot(pageNum) {
    const slot = document.createElement('div');
    slot.className = 'ehmr-page-slot';
    slot.dataset.page = String(pageNum);
    this.renderPlaceholder(slot, pageNum);
    return slot;
  }

  renderPlaceholder(slot, pageNum) {
    const entry = this.engine.pages.get(pageNum);
    const status = entry?.status || 'idle';

    // 若后台缓存最终失败但我们仍持有有效 imgUrl，直接兜底用原生 <img> 渲染，绝不空白！
    if (status === 'error' && entry?.imgUrl) {
      this.renderDirectFallbackImage(slot, pageNum, entry.imgUrl);
      return;
    }

    if (status === 'error') {
      slot.classList.remove('loaded');
      slot.innerHTML = `
        <span class="ehmr-page-badge">第 ${pageNum} 页</span>
        <div class="ehmr-placeholder">
          <div>第 ${pageNum} 页加载失败：${entry.error || '节点异常'}</div>
          <button class="ehmr-btn primary" data-retry="${pageNum}">🔄 切换新节点重试</button>
        </div>
      `;
      slot.querySelector('[data-retry]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.engine.retryPage(pageNum, true);
      });
      return;
    }

    const msg =
      status === 'downloading'
        ? `正在高速下载第 ${pageNum} 页...`
        : status === 'meta'
          ? `正在解析第 ${pageNum} 页节点地址...`
          : status === 'cached'
            ? `正在从本地缓存解码第 ${pageNum} 页...`
            : `等待缓存队列加载第 ${pageNum} 页...`;

    slot.classList.remove('loaded');
    slot.innerHTML = `
      <span class="ehmr-page-badge">第 ${pageNum} 页</span>
      <div class="ehmr-placeholder">
        <div class="ehmr-spinner"></div>
        <div>${msg}</div>
      </div>
    `;
  }

  renderDirectFallbackImage(slot, pageNum, imgUrl) {
    slot.style.minHeight = '';
    slot.classList.add('loaded');
    slot.innerHTML = '';
    const badge = document.createElement('span');
    badge.className = 'ehmr-page-badge';
    badge.textContent = `${pageNum} / ${this.engine.totalPages} · 直连`;
    const img = document.createElement('img');
    img.alt = `第 ${pageNum} 页`;
    img.src = imgUrl;
    img.onerror = () => {
      slot.classList.remove('loaded');
      slot.innerHTML = `
        <span class="ehmr-page-badge">第 ${pageNum} 页</span>
        <div class="ehmr-placeholder">
          <div>第 ${pageNum} 页直连加载失败</div>
          <button class="ehmr-btn primary" data-retry="${pageNum}">🔄 切换新节点重试</button>
        </div>
      `;
      slot.querySelector('[data-retry]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.engine.retryPage(pageNum, true);
      });
    };
    slot.appendChild(badge);
    slot.appendChild(img);
  }

  getVisiblePageSpread(pageNum) {
    const total = this.engine.totalPages;
    const p = Math.max(1, Math.min(total, pageNum));
    if (this.settings.readingMode === 'single') return [p];
    if (this.settings.readingMode === 'double') {
      if (this.settings.coverOffset) {
        if (p === 1) return [1];
        const first = p % 2 === 0 ? p : p - 1;
        return first + 1 <= total ? [first, first + 1] : [first];
      } else {
        const first = p % 2 === 1 ? p : p - 1;
        return first + 1 <= total ? [first, first + 1] : [first];
      }
    }
    return [p];
  }

  goToPage(pageNum, scrollToIt = false) {
    const total = Math.max(1, this.engine.totalPages);
    this.currentPage = Math.max(1, Math.min(total, pageNum));
    this.engine.setCurrentPage(this.currentPage);
    saveReadingProgress(this.engine.gid, this.currentPage, total);

    if (this.settings.readingMode === 'scroll') {
      if (scrollToIt) {
        const slot = this.slotMap.get(this.currentPage);
        if (slot) {
          slot.scrollIntoView({ behavior: 'instant', block: 'start' });
        }
      }
      this.refreshVirtualWindow();
    } else {
      this.renderPagedView();
    }

    this.updatePageCounters();
    this.drawBufferBar(this.engine.getStats());
  }

  nextPage() {
    if (this.settings.readingMode === 'scroll') {
      this.goToPage(this.currentPage + 1, true);
      return;
    }
    const spread = this.getVisiblePageSpread(this.currentPage);
    const next = spread[spread.length - 1] + 1;
    if (next <= this.engine.totalPages) {
      this.goToPage(next, true);
    } else {
      this.stopAutoPlay();
      this.showToast('已经是最后一页了');
    }
  }

  prevPage() {
    if (this.settings.readingMode === 'scroll') {
      this.goToPage(this.currentPage - 1, true);
      return;
    }
    const spread = this.getVisiblePageSpread(this.currentPage);
    const prev = spread[0] - 1;
    if (prev >= 1) {
      this.goToPage(prev, true);
    } else {
      this.showToast('已经是第一页了');
    }
  }

  renderPagedView() {
    this.releaseAllObjectUrls();
    this.slotMap.clear();
    this.stage.innerHTML = '';

    const spread = this.getVisiblePageSpread(this.currentPage);
    for (const p of spread) {
      const slot = this.createPageSlot(p);
      this.slotMap.set(p, slot);
      this.stage.appendChild(slot);
      this.hydrateSlotFromCache(p);
    }
    this.viewport.scrollTop = 0;
  }

  syncCurrentPageFromScroll() {
    const vpRect = this.viewport.getBoundingClientRect();
    const anchorY = vpRect.top + vpRect.height * 0.35;
    let bestPage = this.currentPage;
    let bestDist = Infinity;

    // 仅检测当前页附近范围，避免遍历所有 DOM
    const start = Math.max(1, this.currentPage - 15);
    const end = Math.min(this.engine.totalPages, this.currentPage + 15);
    for (let p = start; p <= end; p++) {
      const slot = this.slotMap.get(p);
      if (!slot) continue;
      const rect = slot.getBoundingClientRect();
      if (rect.top <= anchorY && rect.bottom >= anchorY) {
        bestPage = p;
        break;
      }
      const dist = Math.abs(rect.top - anchorY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = p;
      }
    }

    if (bestPage !== this.currentPage) {
      this.currentPage = bestPage;
      this.engine.setCurrentPage(bestPage);
      saveReadingProgress(this.engine.gid, bestPage, this.engine.totalPages);
      this.updatePageCounters();
      this.drawBufferBar(this.engine.getStats());
      this.refreshVirtualWindow();
    }
  }

  /**
   * 虚拟窗口内存管理：
   * 只将 currentPage ± 8 范围内的本地缓存图解码挂载为 ObjectURL，
   * 远离视口的页面自动释放 ObjectURL 并保持原高度，避免 300+ 页导致内存爆炸！
   */
  refreshVirtualWindow() {
    const radius = 8;
    const minP = Math.max(1, this.currentPage - radius);
    const maxP = Math.min(this.engine.totalPages, this.currentPage + radius);

    // 回收窗口外 ObjectURL
    for (const [p, url] of this.activeObjectUrls.entries()) {
      if (p < minP || p > maxP) {
        const slot = this.slotMap.get(p);
        if (slot) {
          const h = slot.offsetHeight;
          if (h > 200) slot.style.minHeight = `${h}px`;
          this.renderPlaceholder(slot, p);
        }
        URL.revokeObjectURL(url);
        this.activeObjectUrls.delete(p);
      }
    }

    // 挂载窗口内已缓存页面
    for (let p = minP; p <= maxP; p++) {
      if (!this.activeObjectUrls.has(p)) {
        this.hydrateSlotFromCache(p);
      }
    }
  }

  async hydrateSlotFromCache(pageNum) {
    if (this.activeObjectUrls.has(pageNum) || this.decodingSet.has(pageNum)) return;
    const entry = this.engine.pages.get(pageNum);
    if (!entry || entry.status !== 'cached') return;

    this.decodingSet.add(pageNum);
    try {
      const record = await this.engine.getPageBlob(pageNum);
      if (!record || !record.blob) return;

      const slot = this.slotMap.get(pageNum);
      if (!slot) return;

      const url = URL.createObjectURL(record.blob);
      const img = document.createElement('img');
      img.alt = `第 ${pageNum} 页`;
      img.src = url;

      // 异步预解码，避免滚动掉帧
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => {});
      }

      // 若解码期间用户已切走模式或超出窗口，及时释放
      if (!this.slotMap.has(pageNum)) {
        URL.revokeObjectURL(url);
        return;
      }

      this.activeObjectUrls.set(pageNum, url);
      slot.style.minHeight = '';
      slot.classList.add('loaded');
      slot.innerHTML = '';
      const badge = document.createElement('span');
      badge.className = 'ehmr-page-badge';
      badge.textContent = `${pageNum} / ${this.engine.totalPages}`;
      slot.appendChild(badge);
      slot.appendChild(img);
    } finally {
      this.decodingSet.delete(pageNum);
    }
  }

  onPageStateChanged(entry) {
    const slot = this.slotMap.get(entry.page);
    if (!slot) return;

    if (entry.status === 'cached') {
      if (this.settings.readingMode === 'scroll') {
        if (Math.abs(entry.page - this.currentPage) <= 8) {
          this.hydrateSlotFromCache(entry.page);
        }
      } else {
        this.hydrateSlotFromCache(entry.page);
      }
    } else if (!this.activeObjectUrls.has(entry.page)) {
      this.renderPlaceholder(slot, entry.page);
    }
  }

  updatePageCounters() {
    const total = Math.max(1, this.engine.totalPages);
    const pct = Math.round((this.currentPage / total) * 100);
    const text = `${this.currentPage} / ${total}`;
    this.shadow.getElementById('ehmr-page-text').textContent = text;
    this.shadow.getElementById('ehmr-percent-text').textContent = `${pct}%`;
    this.shadow.getElementById('ehmr-floating-indicator').textContent = text;
  }

  updateCacheStatsUI(stats) {
    const pill = this.shadow.getElementById('ehmr-cache-pill');
    const btn = this.shadow.getElementById('btn-full-cache');

    if (stats.limitWarning) {
      pill.className = 'ehmr-pill warn';
      pill.textContent = `⚠ 已暂停 (${stats.cached}/${stats.totalPages})`;
      btn.textContent = '▶ 继续缓存';
    } else if (stats.complete) {
      pill.className = 'ehmr-pill ok';
      pill.textContent = `✓ 全本已缓存 (${stats.cached}/${stats.totalPages})`;
      btn.textContent = '✓ 已缓存全本';
    } else if (stats.paused) {
      pill.className = 'ehmr-pill warn';
      pill.textContent = `⏸ 缓存暂停 (${stats.cached}/${stats.totalPages})`;
      btn.textContent = '▶ 恢复缓存';
    } else if (stats.targetFullCache) {
      pill.className = 'ehmr-pill';
      pill.textContent = `⚡ 全本加速中 ${stats.cached}/${stats.totalPages}`;
      btn.textContent = '⏸ 暂停缓存';
    } else {
      pill.className = 'ehmr-pill';
      pill.textContent = `缓冲 ${stats.cached}/${stats.totalPages}`;
      btn.textContent = '⚡ 缓存整本';
    }

    this.drawBufferBar(stats);
  }

  drawBufferBar(stats) {
    const canvas = this.bufferCanvas;
    if (!canvas || !stats.totalPages) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 底层轨道
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, 0, w, h);

    // 逐页绘制绿色本地缓存段（清晰展示任意跳转后的缓冲分布）
    const total = stats.totalPages;
    const segW = w / total;
    ctx.fillStyle = 'rgba(34, 197, 94, 0.72)';
    for (const p of stats.cachedSet) {
      const x = (p - 1) * segW;
      ctx.fillRect(x, 0, Math.max(1.5, segW), h);
    }

    // 已读进度高亮
    const readW = (this.currentPage / total) * w;
    ctx.fillStyle = 'rgba(99, 102, 241, 0.85)';
    ctx.fillRect(0, h - 4, readW, 4);

    // 当前页游标
    const cursorX = Math.max(0, Math.min(w - 6, ((this.currentPage - 0.5) / total) * w - 3));
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(cursorX, 0, 6, h);
  }

  toggleAutoPlay() {
    if (this.autoPlaying) {
      this.stopAutoPlay();
    } else {
      this.startAutoPlay();
    }
  }

  startAutoPlay() {
    this.autoPlaying = true;
    this.updateToolbarState();

    if (this.settings.readingMode === 'scroll') {
      this.lastFrameTime = performance.now();
      const step = (now) => {
        if (!this.autoPlaying) return;
        const dt = Math.min(64, now - this.lastFrameTime);
        this.lastFrameTime = now;
        const pxPerSec = 45 + this.settings.autoScrollSpeed * 42;
        this.viewport.scrollTop += (pxPerSec * dt) / 1000;

        if (this.viewport.scrollTop + this.viewport.clientHeight >= this.viewport.scrollHeight - 4) {
          this.stopAutoPlay();
          this.showToast('已自动滚动到底部');
          return;
        }
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
      this.showToast('已开启自动滚动（按 G 随时暂停）');
    } else {
      const intervalMs = Math.max(2, this.settings.autoFlipInterval || 5) * 1000;
      this.autoFlipTimer = setInterval(() => {
        this.nextPage();
      }, intervalMs);
      this.showToast(`已开启定时翻页（每 ${this.settings.autoFlipInterval} 秒）`);
    }
  }

  stopAutoPlay() {
    this.autoPlaying = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.autoFlipTimer) {
      clearInterval(this.autoFlipTimer);
      this.autoFlipTimer = null;
    }
    this.updateToolbarState();
  }

  toggleHud() {
    this.hudHidden = !this.hudHidden;
    this.root.classList.toggle('hud-hidden', this.hudHidden);
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      this.host.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  showToast(msg, duration = 2600) {
    const el = this.shadow.getElementById('ehmr-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), duration);
  }

  releaseAllObjectUrls() {
    for (const url of this.activeObjectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.activeObjectUrls.clear();
  }

  destroy() {
    this.stopAutoPlay();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    window.removeEventListener('keydown', this._onKeyDown, true);
    if (this.unsubEngine) this.unsubEngine();
    this.releaseAllObjectUrls();
    if (this.host) this.host.remove();
    document.body.style.overflow = this.prevBodyOverflow;
    this.onClose();
  }
}
