import { EHTAG_DB_KEY, EHTAG_META_KEY } from '../shared/i18n-dict.js';

// EhTagTranslation 官方发布镜像源（主源 + CDN 备源）
const EHTAG_SOURCES = [
  'https://cdn.jsdelivr.net/gh/EhTagTranslation/DatabaseReleases@master/db.text.json',
  'https://github.com/EhTagTranslation/DatabaseReleases/releases/latest/download/db.text.json'
];

async function syncEhTagDatabase() {
  let rawJson = null;
  let usedSource = '';
  let lastError = null;

  for (const url of EHTAG_SOURCES) {
    try {
      const resp = await fetch(url, { cache: 'no-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      rawJson = await resp.json();
      usedSource = url;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!rawJson || !Array.isArray(rawJson.data)) {
    throw new Error(`词库拉取失败：${lastError?.message || '网络不可达'}`);
  }

  // 转换为紧凑索引对象：{ [namespace]: { [enTag]: [zhName, shortIntro] } }
  const compact = {};
  let totalTags = 0;

  for (const group of rawJson.data) {
    const ns = group.namespace;
    if (!ns || ns === 'rows' || !group.data) continue;
    compact[ns] = {};
    for (const [enKey, val] of Object.entries(group.data)) {
      if (!val || !val.name) continue;
      // 去除 Markdown 链接和图片语法，保留纯净中文名与简介
      const cleanName = String(val.name)
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .trim();
      const cleanIntro = String(val.intro || '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (cleanName) {
        compact[ns][enKey.toLowerCase()] = cleanIntro ? [cleanName, cleanIntro] : [cleanName];
        totalTags += 1;
      }
    }
  }

  const meta = {
    updatedAt: Date.now(),
    totalTags,
    version: rawJson.head?.sha?.slice(0, 8) || 'latest',
    source: usedSource
  };

  await chrome.storage.local.set({
    [EHTAG_DB_KEY]: compact,
    [EHTAG_META_KEY]: meta
  });

  return meta;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'SYNC_EHTAG_DB') {
    syncEhTagDatabase()
      .then((meta) => sendResponse({ ok: true, meta }))
      .catch((err) => sendResponse({ ok: false, error: err.message || '同步失败' }));
    return true;
  }

  if (msg.type === 'GET_EHTAG_STATUS') {
    chrome.storage.local
      .get(EHTAG_META_KEY)
      .then((res) => sendResponse({ ok: true, meta: res[EHTAG_META_KEY] || null }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  return false;
});
