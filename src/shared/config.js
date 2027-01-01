export const DEFAULT_SETTINGS = {
  enabled: true,

  // 界面与主题
  enableTheme: true,
  enableModernLayout: true, // 主页与列表页现代卡片化布局重构
  compactGrid: false,
  themeMode: 'dark', // 'dark' | 'light' | 'warm'
  enableInfiniteScroll: true,

  // 中文化与标签翻译
  enableI18n: true,
  tagDisplayMode: 'zh', // 'zh' | 'bilingual' | 'hover'
  enableChineseSearch: true,

  // 阅读器设置
  autoTakeoverReader: true, // 打开 /s/ 阅读页时自动进入现代阅读器
  readingMode: 'scroll', // 'scroll' | 'single' | 'double'
  rtlDoublePage: true, // 双页模式日漫右向左
  coverOffset: true, // 双页模式封面单独成页
  imageFit: 'width', // 'width' | 'height' | 'original' | 'custom'
  customZoom: 100, // 百分比
  pageGap: 12, // 瀑布流间距 px
  autoScrollSpeed: 3, // 1-10
  autoFlipInterval: 5, // 秒（单页/双页定时自动翻页）

  // 整本预缓存引擎设置
  cacheMode: 'smart', // 'smart' | 'full' | 'window'
  smartFullThreshold: 80, // smart 模式下 <=80 页自动缓存整本
  windowAhead: 25, // window/长篇模式向前缓冲页数
  imageConcurrency: 3, // H@H 图片并发数 (1-6)
  ttfbTimeoutSec: 8, // 慢节点首字节超时（秒）
  minSpeedKBps: 25, // 慢节点最低速率阈值（KB/s）
  pauseCacheInBackground: false, // 切后台暂停缓存
  maxCacheMB: 512, // 本地最大缓存容量 MB（默认 512MB 节省 C 盘空间）
  cacheExpireDays: 7 // 超过 N 天未访问的旧画廊自动过期清理
};

const SETTINGS_KEY = 'ehmr_settings';
const HISTORY_KEY = 'ehmr_history';
const PROGRESS_KEY = 'ehmr_progress';
const CACHE_META_KEY = 'ehmr_cache_meta';
const CLEAR_CACHE_TS_KEY = 'ehmr_clear_cache_ts';

export async function getSettings() {
  try {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = { ...current, ...partial };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export function onSettingsChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[SETTINGS_KEY]) {
      callback({ ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue || {}) });
    }
  });
}

export async function getReadingProgress(gid) {
  try {
    const res = await chrome.storage.local.get(PROGRESS_KEY);
    const map = res[PROGRESS_KEY] || {};
    return map[String(gid)] || null;
  } catch {
    return null;
  }
}

export async function saveReadingProgress(gid, page, totalPages) {
  try {
    const res = await chrome.storage.local.get(PROGRESS_KEY);
    const map = res[PROGRESS_KEY] || {};
    map[String(gid)] = { page, totalPages, updatedAt: Date.now() };
    // 只保留最近 500 本阅读进度
    const entries = Object.entries(map);
    if (entries.length > 500) {
      entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
      const trimmed = Object.fromEntries(entries.slice(0, 500));
      await chrome.storage.local.set({ [PROGRESS_KEY]: trimmed });
    } else {
      await chrome.storage.local.set({ [PROGRESS_KEY]: map });
    }
  } catch {
    // 忽略存储写入异常
  }
}

export async function getHistory() {
  try {
    const res = await chrome.storage.local.get(HISTORY_KEY);
    return Array.isArray(res[HISTORY_KEY]) ? res[HISTORY_KEY] : [];
  } catch {
    return [];
  }
}

export async function recordHistory(entry) {
  try {
    const list = await getHistory();
    const filtered = list.filter((item) => String(item.gid) !== String(entry.gid));
    filtered.unshift({
      gid: String(entry.gid),
      token: entry.token || '',
      title: entry.title || `画廊 #${entry.gid}`,
      url: entry.url,
      host: entry.host || '',
      totalPages: entry.totalPages || 0,
      lastPage: entry.lastPage || 1,
      visitedAt: Date.now()
    });
    await chrome.storage.local.set({ [HISTORY_KEY]: filtered.slice(0, 60) });
  } catch {
    // 忽略
  }
}

export async function clearHistory() {
  await chrome.storage.local.set({ [HISTORY_KEY]: [] });
}

export async function getSharedCacheMeta() {
  try {
    const res = await chrome.storage.local.get(CACHE_META_KEY);
    return res[CACHE_META_KEY] || {};
  } catch {
    return {};
  }
}

export async function updateSharedCacheMeta(host, gallerySummaryList) {
  try {
    const all = await getSharedCacheMeta();
    all[host] = {
      updatedAt: Date.now(),
      galleries: gallerySummaryList
    };
    await chrome.storage.local.set({ [CACHE_META_KEY]: all });
  } catch {
    // 忽略
  }
}

export async function requestClearAllCaches() {
  await chrome.storage.local.set({
    [CLEAR_CACHE_TS_KEY]: Date.now(),
    [CACHE_META_KEY]: {}
  });
}

export async function getClearCacheTimestamp() {
  try {
    const res = await chrome.storage.local.get(CLEAR_CACHE_TS_KEY);
    return res[CLEAR_CACHE_TS_KEY] || 0;
  } catch {
    return 0;
  }
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val.toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}
