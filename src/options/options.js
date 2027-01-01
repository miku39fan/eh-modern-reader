import { clearAllCachedPages, getCacheStats } from '../shared/cache-db.js';
import { formatBytes, getSettings, saveSettings } from '../shared/config.js';

const fieldIds = [
  'cacheMode',
  'smartFullThreshold',
  'windowAhead',
  'imageConcurrency',
  'ttfbTimeoutSec',
  'minSpeedKBps',
  'maxCacheMB',
  'cacheExpireDays',
  'pauseCacheInBackground',
  'readingMode',
  'imageFit',
  'autoScrollSpeed',
  'autoFlipInterval',
  'rtlDoublePage',
  'coverOffset',
  'themeMode',
  'tagDisplayMode',
  'enableChineseSearch'
];

async function refreshCacheSummary() {
  const el = document.getElementById('cache-summary');
  const stats = await getCacheStats();
  if (stats?.ok) {
    el.textContent = `当前本地已缓存 ${stats.totalGalleries} 本画廊（共 ${stats.totalPages} 页），占用约 ${formatBytes(stats.totalBytes)}`;
  } else {
    el.textContent = '当前本地暂无缓存图片';
  }
}

function refreshTagStatus() {
  const el = document.getElementById('tag-db-status');
  chrome.runtime.sendMessage({ type: 'GET_EHTAG_STATUS' }, (resp) => {
    if (resp?.ok && resp.meta?.totalTags) {
      const dt = new Date(resp.meta.updatedAt).toLocaleString();
      el.textContent = `已同步完整词库：${resp.meta.totalTags.toLocaleString()} 条标签（更新于 ${dt}）`;
    } else {
      el.textContent = '当前使用内置高频词库（点击右侧按钮同步完整 EhTagTranslation 词库）';
    }
  });
}

async function init() {
  const settings = await getSettings();

  for (const id of fieldIds) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === 'checkbox') {
      el.checked = Boolean(settings[id]);
    } else {
      el.value = String(settings[id]);
    }
  }

  document.getElementById('btn-save').addEventListener('click', async () => {
    const patch = {};
    for (const id of fieldIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (el.type === 'checkbox') {
        patch[id] = el.checked;
      } else if (el.type === 'number') {
        patch[id] = Number(el.value);
      } else {
        patch[id] = el.value;
      }
    }
    await saveSettings(patch);
    const toast = document.getElementById('save-toast');
    toast.textContent = '✓ 设置已保存，已打开的画廊页将自动应用';
    setTimeout(() => {
      toast.textContent = '';
    }, 3000);
  });

  document.getElementById('btn-clear-cache').addEventListener('click', async () => {
    await clearAllCachedPages();
    await refreshCacheSummary();
    const toast = document.getElementById('save-toast');
    toast.textContent = '✓ 已立即清空全部本地图片缓存';
  });

  document.getElementById('btn-sync-ehtag').addEventListener('click', () => {
    const btn = document.getElementById('btn-sync-ehtag');
    const status = document.getElementById('tag-db-status');
    btn.disabled = true;
    status.textContent = '正在下载并索引 EhTagTranslation 最新中文词库，请稍候...';
    chrome.runtime.sendMessage({ type: 'SYNC_EHTAG_DB' }, (resp) => {
      btn.disabled = false;
      if (resp?.ok) {
        refreshTagStatus();
      } else {
        status.textContent = `⚠ 同步失败：${resp?.error || '请检查网络连接'}`;
      }
    });
  });

  await refreshCacheSummary();
  refreshTagStatus();
}

init();
