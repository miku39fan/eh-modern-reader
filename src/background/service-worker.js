import { EHTAG_DB_KEY, EHTAG_META_KEY } from '../shared/i18n-dict.js';

// ============================================================================
// 1. 统一 IndexedDB 图片缓存库（位于扩展后台源，跨 e-hentai / exhentai / popup 共享）
// ============================================================================

const DB_NAME = 'eh_modern_reader_sw_blobs';
const DB_VERSION = 1;
const STORE_GALLERIES = 'galleries';
const STORE_PAGES = 'pages';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_GALLERIES)) {
        const gs = db.createObjectStore(STORE_GALLERIES, { keyPath: 'gid' });
        gs.createIndex('by_lastAccess', 'lastAccess', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PAGES)) {
        const ps = db.createObjectStore(STORE_PAGES, { keyPath: 'key' });
        ps.createIndex('by_gid', 'gid', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function putCachedPage(meta, blob) {
  const db = await openDB();
  const gidStr = String(meta.gid);
  const key = `${gidStr}:${meta.page}`;

  const tx = db.transaction([STORE_PAGES, STORE_GALLERIES], 'readwrite');
  const pageStore = tx.objectStore(STORE_PAGES);
  const galleryStore = tx.objectStore(STORE_GALLERIES);

  const prev = await reqToPromise(pageStore.get(key));
  const prevSize = prev ? prev.size || 0 : 0;
  const newSize = blob.size || 0;

  pageStore.put({
    key,
    gid: gidStr,
    page: Number(meta.page),
    blob,
    mimeType: blob.type || 'image/jpeg',
    filename: meta.filename || `page_${String(meta.page).padStart(4, '0')}.jpg`,
    size: newSize,
    cachedAt: Date.now()
  });

  const gallery = (await reqToPromise(galleryStore.get(gidStr))) || {
    gid: gidStr,
    title: meta.title || `画廊 #${gidStr}`,
    url: meta.url || '',
    totalPages: meta.totalPages || 0,
    cachedCount: 0,
    totalBytes: 0,
    lastAccess: Date.now()
  };

  if (!prev) {
    gallery.cachedCount = (gallery.cachedCount || 0) + 1;
  }
  gallery.totalBytes = Math.max(0, (gallery.totalBytes || 0) - prevSize + newSize);
  gallery.lastAccess = Date.now();
  if (meta.totalPages) gallery.totalPages = meta.totalPages;
  if (meta.title) gallery.title = meta.title;
  if (meta.url) gallery.url = meta.url;
  galleryStore.put(gallery);

  await txDone(tx);
}

async function getCachedPage(gid, page) {
  const db = await openDB();
  const tx = db.transaction(STORE_PAGES, 'readonly');
  return await reqToPromise(tx.objectStore(STORE_PAGES).get(`${gid}:${page}`));
}

async function getCachedPageNumbers(gid) {
  const db = await openDB();
  const tx = db.transaction(STORE_PAGES, 'readonly');
  const index = tx.objectStore(STORE_PAGES).index('by_gid');
  const pages = [];

  await new Promise((resolve, reject) => {
    const req = index.openKeyCursor(IDBKeyRange.only(String(gid)));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        const pageStr = String(cursor.primaryKey).split(':')[1];
        if (pageStr) pages.push(Number(pageStr));
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
  return pages.sort((a, b) => a - b);
}

async function listCachedGalleries() {
  const db = await openDB();
  const tx = db.transaction(STORE_GALLERIES, 'readonly');
  const list = await reqToPromise(tx.objectStore(STORE_GALLERIES).getAll());
  return list.sort((a, b) => (b.lastAccess || 0) - (a.lastAccess || 0));
}

async function deleteGalleryCache(gid) {
  const db = await openDB();
  const gidStr = String(gid);
  const tx = db.transaction([STORE_PAGES, STORE_GALLERIES], 'readwrite');
  const pageStore = tx.objectStore(STORE_PAGES);
  const index = pageStore.index('by_gid');

  await new Promise((resolve, reject) => {
    const req = index.openKeyCursor(IDBKeyRange.only(gidStr));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        pageStore.delete(cursor.primaryKey);
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });

  tx.objectStore(STORE_GALLERIES).delete(gidStr);
  await txDone(tx);
}

async function clearAllCache() {
  const db = await openDB();
  const tx = db.transaction([STORE_PAGES, STORE_GALLERIES], 'readwrite');
  tx.objectStore(STORE_PAGES).clear();
  tx.objectStore(STORE_GALLERIES).clear();
  await txDone(tx);
}

async function enforceCacheLimit(maxMB, protectGid = null) {
  const maxBytes = Math.max(64, maxMB || 512) * 1024 * 1024;
  const galleries = await listCachedGalleries();
  let totalBytes = galleries.reduce((sum, g) => sum + (g.totalBytes || 0), 0);
  if (totalBytes <= maxBytes) return;

  const oldestFirst = [...galleries].reverse();
  for (const g of oldestFirst) {
    if (totalBytes <= maxBytes * 0.8) break;
    if (protectGid && String(g.gid) === String(protectGid)) continue;
    await deleteGalleryCache(g.gid);
    totalBytes -= g.totalBytes || 0;
  }
}

async function purgeExpiredCache(expireDays = 7, protectGid = null) {
  const days = Number(expireDays || 0);
  if (days <= 0) return 0;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const galleries = await listCachedGalleries();
  let removed = 0;
  for (const g of galleries) {
    if (protectGid && String(g.gid) === String(protectGid)) continue;
    if ((g.lastAccess || 0) < cutoff) {
      await deleteGalleryCache(g.gid);
      removed += 1;
    }
  }
  return removed;
}

let bytesWrittenSinceCheck = 0;
let pagesWrittenSinceCheck = 0;

async function blobToDataUrl(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  const mime = blob.type || 'image/jpeg';
  return `data:${mime};base64,${btoa(parts.join(''))}`;
}

// ============================================================================
// 2. 无 CORS 限制的 H@H 图片高速下载 + 慢节点看门狗
// ============================================================================

async function fetchAndCacheImage(msg) {
  const {
    gid,
    page,
    imgUrl,
    title,
    url,
    totalPages,
    filename,
    ttfbTimeoutSec = 8,
    minSpeedKBps = 25,
    maxCacheMB = 512
  } = msg;

  const controller = new AbortController();
  const ttfbMs = Math.max(3, ttfbTimeoutSec) * 1000;
  const minBytesPerSec = Math.max(5, minSpeedKBps) * 1024;
  let abortedReason = '';

  const ttfbTimer = setTimeout(() => {
    abortedReason = 'SLOW_NODE_TTFB';
    controller.abort();
  }, ttfbMs);

  try {
    // 后台 Service Worker 具备 host_permissions，可绕过 H@H 节点跨域限制
    const resp = await fetch(imgUrl, {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'default'
    });
    clearTimeout(ttfbTimer);

    if (!resp.ok) {
      throw new Error(`节点 HTTP ${resp.status}`);
    }

    const contentType = resp.headers.get('content-type') || 'image/jpeg';
    if (contentType.includes('text/html')) {
      throw new Error('节点返回非图片内容');
    }

    let blob;
    if (resp.body && resp.body.getReader) {
      const reader = resp.body.getReader();
      const chunks = [];
      let receivedSinceCheck = 0;
      let lastCheckAt = Date.now();
      let slowStrikes = 0;

      while (true) {
        const readTimer = setTimeout(() => {
          abortedReason = 'SLOW_NODE_STALL';
          controller.abort();
        }, 6000);

        let result;
        try {
          result = await reader.read();
        } finally {
          clearTimeout(readTimer);
        }

        if (result.done) break;
        const chunk = result.value;
        chunks.push(chunk);
        receivedSinceCheck += chunk.byteLength;

        const now = Date.now();
        const elapsed = now - lastCheckAt;
        if (elapsed >= 2500) {
          const speed = (receivedSinceCheck * 1000) / elapsed;
          if (speed < minBytesPerSec) {
            slowStrikes += 1;
            if (slowStrikes >= 2) {
              abortedReason = 'SLOW_NODE_SPEED';
              controller.abort();
              break;
            }
          } else {
            slowStrikes = 0;
          }
          receivedSinceCheck = 0;
          lastCheckAt = now;
        }
      }

      if (abortedReason) {
        const err = new Error('节点响应过慢，切换新节点');
        err.code = abortedReason;
        throw err;
      }
      blob = new Blob(chunks, { type: contentType });
    } else {
      blob = await resp.blob();
    }

    if (!blob || blob.size < 512) {
      throw new Error('图片数据异常偏小');
    }

    await putCachedPage({ gid, page, title, url, totalPages, filename }, blob);

    // 实时写入监控：每累计写入 20MB 或 8 页立即检查容量上限，杜绝 C 盘膨胀
    bytesWrittenSinceCheck += blob.size || 0;
    pagesWrittenSinceCheck += 1;
    if (bytesWrittenSinceCheck >= 20 * 1024 * 1024 || pagesWrittenSinceCheck >= 8) {
      bytesWrittenSinceCheck = 0;
      pagesWrittenSinceCheck = 0;
      enforceCacheLimit(maxCacheMB, gid).catch(() => {});
    }

    return {
      ok: true,
      size: blob.size,
      mimeType: blob.type || contentType
    };
  } catch (err) {
    clearTimeout(ttfbTimer);
    return {
      ok: false,
      code: abortedReason || err.code || 'FETCH_ERROR',
      error: abortedReason ? '节点响应过慢，正在换源' : err.message || '图片下载失败'
    };
  }
}

// ============================================================================
// 3. EhTagTranslation 完整中文标签词库同步
// ============================================================================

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

  const compact = {};
  let totalTags = 0;

  for (const group of rawJson.data) {
    const ns = group.namespace;
    if (!ns || ns === 'rows' || !group.data) continue;
    compact[ns] = {};
    for (const [enKey, val] of Object.entries(group.data)) {
      if (!val || !val.name) continue;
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

// ============================================================================
// 4. 统一消息路由
// ============================================================================

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  const handle = async () => {
    switch (msg.type) {
      case 'FETCH_AND_CACHE_IMAGE':
        return await fetchAndCacheImage(msg);

      case 'GET_CACHED_IMAGE': {
        const rec = await getCachedPage(msg.gid, msg.page);
        if (!rec || !rec.blob) return { ok: false };
        const dataUrl = await blobToDataUrl(rec.blob);
        return {
          ok: true,
          dataUrl,
          mimeType: rec.mimeType,
          size: rec.size,
          filename: rec.filename
        };
      }

      case 'GET_CACHED_PAGES_LIST': {
        const pages = await getCachedPageNumbers(msg.gid);
        return { ok: true, pages };
      }

      case 'GET_CACHE_STATS': {
        const galleries = await listCachedGalleries();
        const totalBytes = galleries.reduce((s, g) => s + (g.totalBytes || 0), 0);
        const totalPages = galleries.reduce((s, g) => s + (g.cachedCount || 0), 0);
        return {
          ok: true,
          galleries,
          totalGalleries: galleries.length,
          totalPages,
          totalBytes
        };
      }

      case 'CLEAR_ALL_CACHE': {
        await clearAllCache();
        return { ok: true };
      }

      case 'CLEANUP_CACHE': {
        const expiredCount = await purgeExpiredCache(msg.cacheExpireDays ?? 7, msg.protectGid || null);
        await enforceCacheLimit(msg.maxCacheMB ?? 512, msg.protectGid || null);
        return { ok: true, expiredCount };
      }

      case 'SYNC_EHTAG_DB': {
        const meta = await syncEhTagDatabase();
        return { ok: true, meta };
      }

      case 'GET_EHTAG_STATUS': {
        const res = await chrome.storage.local.get(EHTAG_META_KEY);
        return { ok: true, meta: res[EHTAG_META_KEY] || null };
      }

      default:
        return { ok: false, error: 'Unknown message type' };
    }
  };

  handle()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err.message || '后台任务异常' }));

  return true;
});
