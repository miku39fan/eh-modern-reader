import { getClearCacheTimestamp, updateSharedCacheMeta } from './config.js';

const DB_NAME = 'eh_modern_reader_blobs';
const DB_VERSION = 1;
const STORE_GALLERIES = 'galleries';
const STORE_PAGES = 'pages';
const LOCAL_CLEAR_MARK = 'ehmr_local_cleared_at';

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

export async function syncClearSignalIfNeeded() {
  try {
    const remoteTs = await getClearCacheTimestamp();
    const localTs = Number(localStorage.getItem(LOCAL_CLEAR_MARK) || '0');
    if (remoteTs > localTs) {
      await clearAllCachedPages();
      localStorage.setItem(LOCAL_CLEAR_MARK, String(remoteTs));
    }
  } catch {
    // 忽略
  }
}

export async function upsertGalleryRecord(meta) {
  const db = await openDB();
  const tx = db.transaction(STORE_GALLERIES, 'readwrite');
  const store = tx.objectStore(STORE_GALLERIES);
  const existing = (await reqToPromise(store.get(String(meta.gid)))) || {};
  const record = {
    gid: String(meta.gid),
    token: meta.token || existing.token || '',
    title: meta.title || existing.title || `画廊 #${meta.gid}`,
    url: meta.url || existing.url || '',
    totalPages: meta.totalPages || existing.totalPages || 0,
    cachedCount: existing.cachedCount || 0,
    totalBytes: existing.totalBytes || 0,
    lastAccess: Date.now()
  };
  store.put(record);
  await txDone(tx);
  return record;
}

export async function putCachedPage(gid, pageNum, blob, extra = {}) {
  const db = await openDB();
  const gidStr = String(gid);
  const key = `${gidStr}:${pageNum}`;

  const tx = db.transaction([STORE_PAGES, STORE_GALLERIES], 'readwrite');
  const pageStore = tx.objectStore(STORE_PAGES);
  const galleryStore = tx.objectStore(STORE_GALLERIES);

  const prevPage = await reqToPromise(pageStore.get(key));
  const prevSize = prevPage ? prevPage.size || 0 : 0;
  const newSize = blob.size || 0;

  pageStore.put({
    key,
    gid: gidStr,
    page: pageNum,
    blob,
    mimeType: blob.type || extra.mimeType || 'image/jpeg',
    filename: extra.filename || `page_${String(pageNum).padStart(4, '0')}.jpg`,
    size: newSize,
    cachedAt: Date.now()
  });

  const gallery = (await reqToPromise(galleryStore.get(gidStr))) || {
    gid: gidStr,
    title: extra.title || `画廊 #${gidStr}`,
    totalPages: extra.totalPages || 0,
    cachedCount: 0,
    totalBytes: 0,
    lastAccess: Date.now()
  };

  if (!prevPage) {
    gallery.cachedCount = (gallery.cachedCount || 0) + 1;
  }
  gallery.totalBytes = Math.max(0, (gallery.totalBytes || 0) - prevSize + newSize);
  gallery.lastAccess = Date.now();
  if (extra.totalPages) gallery.totalPages = extra.totalPages;
  if (extra.title) gallery.title = extra.title;
  galleryStore.put(gallery);

  await txDone(tx);
  await syncMetaToSharedStorage();
}

export async function getCachedPage(gid, pageNum) {
  const db = await openDB();
  const tx = db.transaction(STORE_PAGES, 'readonly');
  const store = tx.objectStore(STORE_PAGES);
  return await reqToPromise(store.get(`${gid}:${pageNum}`));
}

export async function getCachedPageNumbers(gid) {
  const db = await openDB();
  const tx = db.transaction(STORE_PAGES, 'readonly');
  const index = tx.objectStore(STORE_PAGES).index('by_gid');
  const pages = new Set();

  await new Promise((resolve, reject) => {
    const req = index.openKeyCursor(IDBKeyRange.only(String(gid)));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        const primaryKey = String(cursor.primaryKey);
        const pageStr = primaryKey.split(':')[1];
        if (pageStr) pages.add(Number(pageStr));
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });

  return pages;
}

export async function getAllCachedPagesForGallery(gid) {
  const db = await openDB();
  const tx = db.transaction(STORE_PAGES, 'readonly');
  const index = tx.objectStore(STORE_PAGES).index('by_gid');
  const list = await reqToPromise(index.getAll(IDBKeyRange.only(String(gid))));
  return list.sort((a, b) => a.page - b.page);
}

export async function deleteGalleryCache(gid) {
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
  await syncMetaToSharedStorage();
}

export async function clearAllCachedPages() {
  const db = await openDB();
  const tx = db.transaction([STORE_PAGES, STORE_GALLERIES], 'readwrite');
  tx.objectStore(STORE_PAGES).clear();
  tx.objectStore(STORE_GALLERIES).clear();
  await txDone(tx);
  await syncMetaToSharedStorage();
}

export async function listCachedGalleries() {
  const db = await openDB();
  const tx = db.transaction(STORE_GALLERIES, 'readonly');
  const list = await reqToPromise(tx.objectStore(STORE_GALLERIES).getAll());
  return list.sort((a, b) => (b.lastAccess || 0) - (a.lastAccess || 0));
}

export async function enforceCacheLimit(maxMB, protectGid = null) {
  const maxBytes = Math.max(128, maxMB || 1024) * 1024 * 1024;
  const galleries = await listCachedGalleries();
  let totalBytes = galleries.reduce((sum, g) => sum + (g.totalBytes || 0), 0);

  if (totalBytes <= maxBytes) return;

  // 按最久未访问（LRU）淘汰旧画廊
  const oldestFirst = [...galleries].reverse();
  for (const g of oldestFirst) {
    if (totalBytes <= maxBytes * 0.85) break;
    if (protectGid && String(g.gid) === String(protectGid)) continue;
    await deleteGalleryCache(g.gid);
    totalBytes -= g.totalBytes || 0;
  }
}

export async function syncMetaToSharedStorage() {
  try {
    const list = await listCachedGalleries();
    const summary = list.map((g) => ({
      gid: g.gid,
      title: g.title,
      url: g.url,
      totalPages: g.totalPages,
      cachedCount: g.cachedCount,
      totalBytes: g.totalBytes,
      lastAccess: g.lastAccess
    }));
    await updateSharedCacheMeta(location.hostname, summary);
  } catch {
    // 忽略
  }
}
