import { getCachedPageNumbers, triggerCacheCleanup } from '../shared/cache-db.js';
import {
  getReadingProgress,
  getSettings,
  onSettingsChanged,
  recordHistory
} from '../shared/config.js';
import { GalleryCacheEngine } from './cache-engine.js';
import {
  detectPageType,
  fetchHtmlDocument,
  parseGalleryDocument,
  parseReaderUrl,
  parseSinglePageDocument
} from './eh-adapter.js';
import { attachChineseSearchAutocomplete, translateSubtree } from './i18n.js';
import { ListInfiniteScroll } from './list-enhancer.js';
import { ModernListRenderer } from './modern-list.js';
import { ModernReaderUI } from './reader-ui.js';

let currentSettings = null;
let activeEngine = null;
let activeReader = null;
let infiniteScroll = null;

function syncEarlyBootState(settings) {
  try {
    localStorage.setItem(
      'ehmr_boot_state',
      JSON.stringify({
        enabled: Boolean(settings.enabled),
        enableTheme: Boolean(settings.enableTheme),
        themeMode: settings.themeMode || 'dark',
        enableModernLayout: Boolean(settings.enableModernLayout)
      })
    );
  } catch {
    // 忽略
  }
}

function applyTheme(settings) {
  syncEarlyBootState(settings);
  if (settings.enabled && settings.enableTheme) {
    document.documentElement.dataset.ehmrTheme = settings.themeMode || 'dark';
  } else {
    delete document.documentElement.dataset.ehmrTheme;
  }
}

function normalizeGalleryDetailLayout() {
  const gm = document.querySelector('div.gm');
  if (!gm || gm.dataset.ehmrNormalized) return;

  const gleft = gm.querySelector('#gleft');
  const gd2 = gm.querySelector('#gd2');
  const gd3 = gm.querySelector('#gd3');
  const gd4 = gm.querySelector('#gd4');
  const gd5 = gm.querySelector('#gd5');
  if (!gd3 || !gd4) return;

  gm.dataset.ehmrNormalized = '1';

  // 将真实子块统一收拢到清晰的顶部标题 + 四列等高卡片行，彻底消除各站 DOM 嵌套差异导致的错落感
  const bodyRow = document.createElement('div');
  bodyRow.className = 'ehmr-gm-body';

  if (gd2) gm.prepend(gd2);
  if (gleft) bodyRow.appendChild(gleft);
  if (gd3) bodyRow.appendChild(gd3);
  if (gd4) bodyRow.appendChild(gd4);
  if (gd5) bodyRow.appendChild(gd5);

  // 隐藏已经掏空的旧容器 #gmid 与清除浮动占位 div.c
  const oldGmid = gm.querySelector('#gmid');
  if (oldGmid && oldGmid.children.length === 0) {
    oldGmid.style.display = 'none';
  }
  gm.appendChild(bodyRow);
}

async function initGalleryPage(settings) {
  const meta = parseGalleryDocument(document, location.href);
  if (!meta) return;

  if (settings.enableTheme) {
    normalizeGalleryDetailLayout();
  }

  const urlObj = new URL(location.href);
  meta.initialIndexPage = Number(urlObj.searchParams.get('p') || '0');

  const progress = await getReadingProgress(meta.gid);
  await recordHistory({
    gid: meta.gid,
    token: meta.token,
    title: meta.title,
    url: meta.baseUrl,
    host: meta.host,
    totalPages: meta.totalPages,
    lastPage: progress?.page || 1
  });

  const engine = new GalleryCacheEngine(meta, settings);
  activeEngine = engine;

  const bar = document.createElement('div');
  bar.className = 'ehmr-gallery-bar';
  const resumePage = progress?.page && progress.page > 1 ? progress.page : 1;
  bar.innerHTML = `
    <div class="ehmr-gallery-bar-left">
      <button class="ehmr-action-btn primary" id="ehmr-open-reader">
        📖 ${resumePage > 1 ? `继续阅读（第 ${resumePage} 页）` : '现代阅读器打开'}
      </button>
      ${
        resumePage > 1
          ? '<button class="ehmr-action-btn" id="ehmr-open-first">从第 1 页开始</button>'
          : ''
      }
      <button class="ehmr-action-btn" id="ehmr-precache-all">⚡ 后台缓存整本</button>
      <button class="ehmr-action-btn" id="ehmr-export-cbz">📦 导出已缓存 CBZ</button>
    </div>
    <div class="ehmr-gallery-bar-right">
      <div class="ehmr-mini-progress">
        <div class="ehmr-mini-track"><div class="ehmr-mini-fill" id="ehmr-bar-fill"></div></div>
        <span id="ehmr-bar-status">共 ${meta.totalPages} 页 · 检查本地缓存中...</span>
      </div>
    </div>
  `;

  const gdt = document.querySelector('#gdt');
  if (gdt) {
    gdt.insertAdjacentElement('beforebegin', bar);
  } else {
    document.body.prepend(bar);
  }

  let engineInitialized = false;
  const ensureEngineRunning = async (forceFull = false) => {
    if (!engineInitialized) {
      engineInitialized = true;
      await engine.init();
    }
    if (forceFull) {
      engine.startFullCache();
    } else if (engine.paused) {
      engine.resume();
    }
  };

  const openReaderAt = async (startPage) => {
    await ensureEngineRunning(false);
    if (activeReader) activeReader.destroy();
    activeReader = new ModernReaderUI(engine, currentSettings, {
      initialPage: startPage,
      onClose: () => {
        activeReader = null;
      }
    });
    activeReader.mount();
  };

  const updateBarUI = (stats) => {
    const fill = bar.querySelector('#ehmr-bar-fill');
    const statusText = bar.querySelector('#ehmr-bar-status');
    const cacheBtn = bar.querySelector('#ehmr-precache-all');
    const pct = stats.totalPages ? Math.round((stats.cached / stats.totalPages) * 100) : 0;
    fill.style.width = `${pct}%`;

    if (stats.limitWarning) {
      statusText.textContent = `⚠ ${stats.limitWarning}`;
      cacheBtn.textContent = '▶ 继续缓存';
    } else if (stats.complete) {
      statusText.textContent = `✓ 全本已缓存 (${stats.cached}/${stats.totalPages} 页)，点击秒开！`;
      cacheBtn.textContent = '✓ 已缓存全本';
      cacheBtn.classList.add('success');
    } else if (engineInitialized && !stats.paused && (stats.targetFullCache || stats.loading > 0)) {
      statusText.textContent = `⚡ 后台缓存中 ${stats.cached}/${stats.totalPages} 页 (${pct}%)`;
      cacheBtn.textContent = '⏸ 暂停缓存';
    } else {
      statusText.textContent = `本地已缓存 ${stats.cached}/${stats.totalPages} 页`;
      cacheBtn.textContent = '⚡ 后台缓存整本';
    }
  };

  engine.subscribe((event, payload) => {
    if (event === 'stats') updateBarUI(payload);
  });

  if (settings.cacheMode === 'full') {
    ensureEngineRunning(true);
  } else {
    const cachedNums = await getCachedPageNumbers(meta.gid);
    for (const p of cachedNums) {
      engine.ensurePageEntry(p).status = 'cached';
    }
    updateBarUI(engine.getStats());
  }

  bar.querySelector('#ehmr-open-reader')?.addEventListener('click', () => openReaderAt(resumePage));
  bar.querySelector('#ehmr-open-first')?.addEventListener('click', () => openReaderAt(1));

  bar.querySelector('#ehmr-precache-all')?.addEventListener('click', async () => {
    const stats = engine.getStats();
    if (stats.complete) return;
    if (engineInitialized && stats.targetFullCache && !stats.paused) {
      engine.pause();
    } else {
      await ensureEngineRunning(true);
    }
  });

  bar.querySelector('#ehmr-export-cbz')?.addEventListener('click', async () => {
    const statusText = bar.querySelector('#ehmr-bar-status');
    try {
      statusText.textContent = '📦 正在打包本地已缓存页面...';
      const count = await engine.exportAsCbz();
      statusText.textContent = `✓ 已成功导出 ${count} 页为 .cbz`;
    } catch (err) {
      statusText.textContent = `⚠ ${err.message}`;
    }
  });

  if (gdt) {
    gdt.addEventListener('click', (e) => {
      if (!currentSettings.autoTakeoverReader) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      const a = e.target.closest('a[href*="/s/"]');
      if (!a) return;
      const parsed = parseReaderUrl(a.href);
      if (!parsed || parsed.gid !== meta.gid) return;
      e.preventDefault();
      openReaderAt(parsed.page);
    });
  }

  // 支持从现代列表卡片点击「📖 立即阅读」直接弹出阅读器
  if (location.hash === '#ehmr-read') {
    history.replaceState(null, '', location.pathname + location.search);
    openReaderAt(resumePage);
  }
}

async function initSingleReaderPage(settings) {
  const singleInfo = parseSinglePageDocument(document, location.href);
  const urlInfo = parseReaderUrl(location.href);
  if (!urlInfo || !singleInfo.galleryUrl) return;

  const launchReader = async () => {
    try {
      const gDoc = await fetchHtmlDocument(singleInfo.galleryUrl);
      const galleryMeta = parseGalleryDocument(gDoc, singleInfo.galleryUrl);
      if (!galleryMeta) return;
      if (!galleryMeta.totalPages && singleInfo.totalPages) {
        galleryMeta.totalPages = singleInfo.totalPages;
      }
      galleryMeta.initialIndexPage = 0;
      galleryMeta.pageLinks.set(urlInfo.page, urlInfo.url);

      await recordHistory({
        gid: galleryMeta.gid,
        token: galleryMeta.token,
        title: galleryMeta.title,
        url: galleryMeta.baseUrl,
        host: galleryMeta.host,
        totalPages: galleryMeta.totalPages,
        lastPage: urlInfo.page
      });

      const engine = new GalleryCacheEngine(galleryMeta, currentSettings);
      const curEntry = engine.ensurePageEntry(urlInfo.page);
      curEntry.sUrl = urlInfo.url;
      if (singleInfo.imgUrl && !singleInfo.isLimitReached) {
        curEntry.imgUrl = singleInfo.imgUrl;
        curEntry.nlToken = singleInfo.nlToken;
        curEntry.filename = singleInfo.filename;
      }

      activeEngine = engine;
      await engine.init();

      activeReader = new ModernReaderUI(engine, currentSettings, {
        initialPage: urlInfo.page,
        onClose: () => {
          activeReader = null;
        }
      });
      activeReader.mount();
    } catch (err) {
      console.error('[EH Modern Reader] 启动阅读器失败:', err);
    }
  };

  if (settings.autoTakeoverReader) {
    launchReader();
  }

  const floatBtn = document.createElement('button');
  floatBtn.className = 'ehmr-float-launch';
  floatBtn.textContent = '📖 现代阅读器';
  floatBtn.addEventListener('click', () => {
    if (activeReader) return;
    if (activeEngine) {
      activeReader = new ModernReaderUI(activeEngine, currentSettings, {
        initialPage: urlInfo.page,
        onClose: () => {
          activeReader = null;
        }
      });
      activeReader.mount();
    } else {
      launchReader();
    }
  });
  document.body.appendChild(floatBtn);
}

async function bootstrap() {
  currentSettings = await getSettings();
  applyTheme(currentSettings);
  if (!currentSettings.enabled) {
    document.documentElement.classList.remove('ehmr-modern-list-active', 'ehmr-booting');
    return;
  }

  // 静默触发一次过期与容量上限巡检，确保长期使用不占满 C 盘
  triggerCacheCleanup(currentSettings.maxCacheMB, currentSettings.cacheExpireDays).catch(() => {});

  const pageType = detectPageType(location.href);

  if (pageType === 'list') {
    let mountedModern = false;
    if (currentSettings.enableModernLayout) {
      const renderer = new ModernListRenderer(currentSettings);
      mountedModern = await renderer.mount();
    }
    // 渲染完成，解除防闪烁启动锁
    document.documentElement.classList.remove('ehmr-booting');
    if (!mountedModern) {
      document.documentElement.classList.remove('ehmr-modern-list-active');
      await translateSubtree(document, currentSettings);
      await attachChineseSearchAutocomplete(currentSettings);
      if (currentSettings.enableInfiniteScroll) {
        infiniteScroll = new ListInfiniteScroll((newNodes) => {
          for (const node of newNodes) {
            translateSubtree(node, currentSettings);
          }
        });
        infiniteScroll.start();
      }
    }
  } else if (pageType === 'gallery') {
    document.documentElement.classList.remove('ehmr-modern-list-active', 'ehmr-booting');
    // 先初始化画廊元数据解析，再执行文本汉化，双保险杜绝总页数解析被干扰
    await initGalleryPage(currentSettings);
    await translateSubtree(document, currentSettings);
    await attachChineseSearchAutocomplete(currentSettings);
  } else if (pageType === 'reader') {
    document.documentElement.classList.remove('ehmr-modern-list-active', 'ehmr-booting');
    await initSingleReaderPage(currentSettings);
    await translateSubtree(document, currentSettings);
  } else {
    document.documentElement.classList.remove('ehmr-modern-list-active', 'ehmr-booting');
    await translateSubtree(document, currentSettings);
    await attachChineseSearchAutocomplete(currentSettings);
  }

  onSettingsChanged((next) => {
    currentSettings = next;
    applyTheme(next);
    if (activeEngine) {
      activeEngine.updateSettings(next);
    }
  });
}

bootstrap().catch((err) => console.error('[EH Modern Reader] 初始化异常:', err));
