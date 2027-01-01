import { clearAllCachedPages, getCacheStats } from '../shared/cache-db.js';
import {
  clearHistory,
  formatBytes,
  getHistory,
  getSettings,
  saveSettings
} from '../shared/config.js';

const els = {
  enabled: document.getElementById('toggle-enabled'),
  modernLayout: document.getElementById('toggle-modern-layout'),
  theme: document.getElementById('toggle-theme'),
  i18n: document.getElementById('toggle-i18n'),
  reader: document.getElementById('toggle-reader'),
  infscroll: document.getElementById('toggle-infscroll'),
  cacheSize: document.getElementById('stat-cache-size'),
  cacheCount: document.getElementById('stat-cache-count'),
  tagCount: document.getElementById('stat-tag-count'),
  syncBtn: document.getElementById('btn-sync-tags'),
  clearCacheBtn: document.getElementById('btn-clear-cache'),
  optionsBtn: document.getElementById('btn-open-options'),
  tip: document.getElementById('popup-tip'),
  historyList: document.getElementById('history-list'),
  clearHistoryBtn: document.getElementById('btn-clear-history')
};

async function renderStats() {
  const stats = await getCacheStats();
  if (stats?.ok) {
    els.cacheSize.textContent = formatBytes(stats.totalBytes || 0);
    els.cacheCount.textContent = `已缓存 ${stats.totalGalleries || 0} 本 (${stats.totalPages || 0} 页)`;
  } else {
    els.cacheSize.textContent = '0 B';
    els.cacheCount.textContent = '已缓存 0 本画廊';
  }

  chrome.runtime.sendMessage({ type: 'GET_EHTAG_STATUS' }, (resp) => {
    if (resp?.ok && resp.meta?.totalTags) {
      els.tagCount.textContent = `${resp.meta.totalTags.toLocaleString()} 条`;
    } else {
      els.tagCount.textContent = '内置基础词库';
    }
  });
}

async function renderHistory() {
  const list = await getHistory();
  if (!list.length) {
    els.historyList.innerHTML = '<div class="empty">暂无浏览记录</div>';
    return;
  }
  els.historyList.innerHTML = '';
  for (const item of list.slice(0, 12)) {
    const a = document.createElement('a');
    a.className = 'history-item';
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.innerHTML = `
      <div class="history-title"></div>
      <div class="history-meta">读至第 ${item.lastPage || 1} / ${item.totalPages || '?'} 页 · ${item.host || ''}</div>
    `;
    a.querySelector('.history-title').textContent = item.title;
    els.historyList.appendChild(a);
  }
}

async function init() {
  const settings = await getSettings();
  els.enabled.checked = settings.enabled;
  els.modernLayout.checked = settings.enableModernLayout;
  els.theme.checked = settings.enableTheme;
  els.i18n.checked = settings.enableI18n;
  els.reader.checked = settings.autoTakeoverReader;
  els.infscroll.checked = settings.enableInfiniteScroll;

  els.enabled.addEventListener('change', () => {
    saveSettings({ enabled: els.enabled.checked });
    els.tip.textContent = '刷新页面后生效';
  });
  els.modernLayout.addEventListener('change', () => {
    saveSettings({ enableModernLayout: els.modernLayout.checked });
    els.tip.textContent = '刷新列表页后切换布局';
  });
  els.theme.addEventListener('change', () => saveSettings({ enableTheme: els.theme.checked }));
  els.i18n.addEventListener('change', () => {
    saveSettings({ enableI18n: els.i18n.checked });
    els.tip.textContent = '刷新画廊页面后生效';
  });
  els.reader.addEventListener('change', () => saveSettings({ autoTakeoverReader: els.reader.checked }));
  els.infscroll.addEventListener('change', () => {
    saveSettings({ enableInfiniteScroll: els.infscroll.checked });
    els.tip.textContent = '刷新列表页后生效';
  });

  els.syncBtn.addEventListener('click', () => {
    els.syncBtn.disabled = true;
    els.tip.textContent = '正在从 EhTagTranslation 拉取最新中文词库...';
    chrome.runtime.sendMessage({ type: 'SYNC_EHTAG_DB' }, (resp) => {
      els.syncBtn.disabled = false;
      if (resp?.ok) {
        els.tip.textContent = `✓ 同步成功！共导入 ${resp.meta.totalTags.toLocaleString()} 条中文标签`;
        renderStats();
      } else {
        els.tip.textContent = `⚠ ${resp?.error || '同步失败，请检查网络连接'}`;
      }
    });
  });

  els.clearCacheBtn.addEventListener('click', async () => {
    els.clearCacheBtn.disabled = true;
    await clearAllCachedPages();
    els.clearCacheBtn.disabled = false;
    els.tip.textContent = '✓ 已清空全部本地图片缓存，空间已释放';
    await renderStats();
  });

  els.optionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  els.clearHistoryBtn.addEventListener('click', async () => {
    await clearHistory();
    renderHistory();
  });

  await Promise.all([renderStats(), renderHistory()]);
}

init();
