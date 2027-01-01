// 与 Background Service Worker 统一缓存库通信的轻量代理层

function sendBgMessage(payload) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(payload, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(resp || { ok: false, error: '无响应' });
      });
    } catch (err) {
      resolve({ ok: false, error: err.message || '通信失败' });
    }
  });
}

export async function fetchAndCacheViaWorker(params) {
  return await sendBgMessage({ type: 'FETCH_AND_CACHE_IMAGE', ...params });
}

export async function getCachedImageDataUrl(gid, page) {
  return await sendBgMessage({ type: 'GET_CACHED_IMAGE', gid: String(gid), page: Number(page) });
}

export async function getCachedPageNumbers(gid) {
  const res = await sendBgMessage({ type: 'GET_CACHED_PAGES_LIST', gid: String(gid) });
  return new Set(res?.ok && Array.isArray(res.pages) ? res.pages : []);
}

export async function getCacheStats() {
  return await sendBgMessage({ type: 'GET_CACHE_STATS' });
}

export async function clearAllCachedPages() {
  return await sendBgMessage({ type: 'CLEAR_ALL_CACHE' });
}

export async function triggerCacheCleanup(maxCacheMB, cacheExpireDays, protectGid = null) {
  return await sendBgMessage({
    type: 'CLEANUP_CACHE',
    maxCacheMB,
    cacheExpireDays,
    protectGid
  });
}

export function dataUrlToBlob(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, commaIdx);
  const b64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
