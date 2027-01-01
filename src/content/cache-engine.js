import {
  dataUrlToBlob,
  fetchAndCacheViaWorker,
  getCachedImageDataUrl,
  getCachedPageNumbers
} from '../shared/cache-db.js';
import { buildZipBlob, sanitizeFilename } from '../shared/zip-builder.js';
import {
  appendNlParam,
  fetchHtmlDocument,
  parseGalleryDocument,
  parseSinglePageDocument
} from './eh-adapter.js';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * 整本智能预缓存与加速引擎 (v0.2.0 - Service Worker 无 CORS 下载架构)
 * - 主站 HTML 解析在内容脚本同源执行（自动复用登录 Cookie）
 * - H@H 节点图片下载由 Background Service Worker 执行（完全绕过 CORS 限制）
 * - 慢节点测速踢出 + 原生 nl 参数自动换源
 * - 抢占式优先级调度 + IndexedDB 持久化
 */
export class GalleryCacheEngine {
  constructor(galleryMeta, settings) {
    this.gid = String(galleryMeta.gid);
    this.token = galleryMeta.token;
    this.baseUrl = galleryMeta.baseUrl;
    this.title = galleryMeta.title || `画廊 #${this.gid}`;
    this.totalPages = galleryMeta.totalPages || 0;
    this.maxIndexPage = galleryMeta.maxIndexPage || 0;
    this.perIndexPage = galleryMeta.perIndexPage || 20;
    this.settings = settings;

    this.listeners = new Set();
    this.pages = new Map();
    this.loadedIndexPages = new Set();

    this.currentPage = 1;
    this.targetFullCache = false;
    this.paused = false;
    this.destroyed = false;
    this.limitWarning = '';

    this.activeMetaTasks = 0;
    this.activeImageTasks = 0;
    this.lastMetaRequestAt = 0;
    this.metaBackoffMs = 0;

    if (galleryMeta.pageLinks) {
      for (const [p, sUrl] of galleryMeta.pageLinks.entries()) {
        this.ensurePageEntry(p).sUrl = sUrl;
      }
      if (galleryMeta.initialIndexPage !== undefined) {
        this.loadedIndexPages.add(galleryMeta.initialIndexPage);
      }
    }

    this._onVisibilityChange = () => {
      if (!this.settings.pauseCacheInBackground) return;
      if (document.hidden) {
        this.pause();
      } else if (!this.limitWarning) {
        this.resume();
      }
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  ensurePageEntry(pageNum) {
    if (!this.pages.has(pageNum)) {
      this.pages.set(pageNum, {
        page: pageNum,
        sUrl: '',
        imgUrl: '',
        nlToken: '',
        filename: '',
        status: 'idle', // 'idle' | 'meta' | 'downloading' | 'cached' | 'error'
        retries: 0,
        error: ''
      });
    }
    return this.pages.get(pageNum);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners) {
      try {
        fn(event, payload);
      } catch {
        // 忽略监听器异常
      }
    }
  }

  async init() {
    const cachedNums = await getCachedPageNumbers(this.gid);
    for (const p of cachedNums) {
      const entry = this.ensurePageEntry(p);
      entry.status = 'cached';
    }

    if (this.settings.cacheMode === 'full') {
      this.targetFullCache = true;
    } else if (
      this.settings.cacheMode === 'smart' &&
      this.totalPages > 0 &&
      this.totalPages <= this.settings.smartFullThreshold
    ) {
      this.targetFullCache = true;
    }

    this.emit('stats', this.getStats());
    this.schedule();
  }

  updateSettings(nextSettings) {
    this.settings = nextSettings;
    this.schedule();
  }

  setCurrentPage(pageNum) {
    this.currentPage = Math.max(1, Math.min(this.totalPages || pageNum, pageNum));
    this.schedule();
  }

  startFullCache() {
    this.targetFullCache = true;
    this.paused = false;
    this.limitWarning = '';
    this.emit('stats', this.getStats());
    this.schedule();
  }

  pause() {
    this.paused = true;
    this.emit('stats', this.getStats());
  }

  resume() {
    this.paused = false;
    this.limitWarning = '';
    this.emit('stats', this.getStats());
    this.schedule();
  }

  retryPage(pageNum, forceReloadNode = true) {
    const entry = this.ensurePageEntry(pageNum);
    if (forceReloadNode && entry.nlToken && entry.sUrl) {
      entry.sUrl = appendNlParam(entry.sUrl, entry.nlToken);
      entry.imgUrl = '';
    }
    entry.status = 'idle';
    entry.error = '';
    entry.retries = 0;
    this.emit('page', entry);
    this.schedule();
  }

  getStats() {
    let cached = 0;
    let loading = 0;
    let failed = 0;
    const cachedSet = new Set();

    for (let p = 1; p <= this.totalPages; p++) {
      const e = this.pages.get(p);
      if (!e) continue;
      if (e.status === 'cached') {
        cached += 1;
        cachedSet.add(p);
      } else if (e.status === 'meta' || e.status === 'downloading') {
        loading += 1;
      } else if (e.status === 'error') {
        failed += 1;
      }
    }

    return {
      gid: this.gid,
      totalPages: this.totalPages,
      cached,
      loading,
      failed,
      cachedSet,
      complete: this.totalPages > 0 && cached >= this.totalPages,
      targetFullCache: this.targetFullCache,
      paused: this.paused,
      limitWarning: this.limitWarning
    };
  }

  async getPageBlob(pageNum) {
    const res = await getCachedImageDataUrl(this.gid, pageNum);
    if (!res?.ok || !res.dataUrl) return null;
    return {
      blob: dataUrlToBlob(res.dataUrl),
      mimeType: res.mimeType,
      filename: res.filename
    };
  }

  getPrioritizedCandidatePages() {
    if (!this.totalPages) return [];
    const order = [];
    const seen = new Set();
    const push = (p) => {
      if (p >= 1 && p <= this.totalPages && !seen.has(p)) {
        seen.add(p);
        order.push(p);
      }
    };

    const cur = this.currentPage;
    push(cur);
    for (let offset = 1; offset <= 10; offset++) push(cur + offset);
    push(cur - 1);
    push(cur - 2);

    const ahead = Math.max(5, this.settings.windowAhead || 25);
    if (this.targetFullCache) {
      for (let p = cur + 11; p <= this.totalPages; p++) push(p);
      for (let p = 1; p < cur - 2; p++) push(p);
    } else {
      for (let offset = 11; offset <= ahead; offset++) push(cur + offset);
    }

    return order;
  }

  schedule() {
    if (this.destroyed || this.paused || this.limitWarning) return;

    const candidates = this.getPrioritizedCandidatePages();
    const maxImgConc = Math.max(1, Math.min(6, this.settings.imageConcurrency || 3));

    // 1. 调度已有 imgUrl 的图片下载任务（由 Service Worker 执行，无 CORS 限制）
    while (this.activeImageTasks < maxImgConc) {
      const nextImgPage = candidates.find((p) => {
        const e = this.ensurePageEntry(p);
        return e.status === 'idle' && e.imgUrl;
      });
      if (!nextImgPage) break;
      this.runImageDownload(nextImgPage);
    }

    // 2. 调度主站元数据解析队列（单并发 + 温和节流）
    if (this.activeMetaTasks < 1) {
      const readyUrlCount = candidates.filter((p) => {
        const e = this.pages.get(p);
        return e && e.status === 'idle' && e.imgUrl;
      }).length;

      if (readyUrlCount < maxImgConc + 3) {
        const nextMetaPage = candidates.find((p) => {
          const e = this.ensurePageEntry(p);
          return e.status === 'idle' && !e.imgUrl;
        });
        if (nextMetaPage) {
          this.runMetaResolve(nextMetaPage);
        }
      }
    }
  }

  async waitMetaThrottle() {
    const baseDelay = 300 + Math.floor(Math.random() * 120) + this.metaBackoffMs;
    const elapsed = Date.now() - this.lastMetaRequestAt;
    if (elapsed < baseDelay) {
      await sleep(baseDelay - elapsed);
    }
    this.lastMetaRequestAt = Date.now();
  }

  async ensureIndexPageLoaded(pageNum) {
    const entry = this.ensurePageEntry(pageNum);
    if (entry.sUrl) return;

    const targetIndexPage = Math.floor((pageNum - 1) / Math.max(1, this.perIndexPage));
    if (this.loadedIndexPages.has(targetIndexPage)) return;

    await this.waitMetaThrottle();
    const indexUrl = `${this.baseUrl}?p=${targetIndexPage}`;
    const doc = await fetchHtmlDocument(indexUrl);
    const parsed = parseGalleryDocument(doc, indexUrl);
    if (parsed) {
      if (parsed.totalPages > this.totalPages) {
        this.totalPages = parsed.totalPages;
      }
      for (const [p, sUrl] of parsed.pageLinks.entries()) {
        this.ensurePageEntry(p).sUrl = sUrl;
      }
      this.loadedIndexPages.add(targetIndexPage);
    }
  }

  async runMetaResolve(pageNum) {
    const entry = this.ensurePageEntry(pageNum);
    entry.status = 'meta';
    this.activeMetaTasks += 1;
    this.emit('page', entry);
    this.emit('stats', this.getStats());

    try {
      await this.ensureIndexPageLoaded(pageNum);
      if (!entry.sUrl) {
        for (let idx = 0; idx <= this.maxIndexPage && !entry.sUrl; idx++) {
          if (this.loadedIndexPages.has(idx)) continue;
          await this.waitMetaThrottle();
          const doc = await fetchHtmlDocument(`${this.baseUrl}?p=${idx}`);
          const parsed = parseGalleryDocument(doc, `${this.baseUrl}?p=${idx}`);
          if (parsed) {
            for (const [p, sUrl] of parsed.pageLinks.entries()) {
              this.ensurePageEntry(p).sUrl = sUrl;
            }
            this.loadedIndexPages.add(idx);
          }
        }
      }

      if (!entry.sUrl) {
        throw new Error('未能定位该页地址');
      }

      await this.waitMetaThrottle();
      const sDoc = await fetchHtmlDocument(entry.sUrl);
      const info = parseSinglePageDocument(sDoc, entry.sUrl);

      if (info.isLimitReached) {
        this.limitWarning = '站点提示图片配额 (509) 已达上限，预缓存已自动暂停保护账号';
        entry.status = 'error';
        entry.error = '图片配额上限 (509)';
        this.emit('warning', this.limitWarning);
        this.emit('page', entry);
        this.emit('stats', this.getStats());
        return;
      }

      if (!info.imgUrl) {
        throw new Error('未能解析图片地址');
      }

      this.metaBackoffMs = 0;
      entry.imgUrl = info.imgUrl;
      entry.nlToken = info.nlToken || entry.nlToken;
      entry.filename = info.filename || `page_${String(pageNum).padStart(4, '0')}.jpg`;
      entry.status = 'idle';
      this.emit('page', entry);
    } catch (err) {
      if (err.code === 'RATE_LIMIT') {
        this.metaBackoffMs = Math.min(8000, (this.metaBackoffMs || 1000) * 2);
        entry.status = 'idle';
        this.emit('warning', `${err.message}，已放慢速度重试`);
      } else {
        entry.retries += 1;
        if (entry.retries <= 2) {
          entry.status = 'idle';
        } else {
          entry.status = 'error';
          entry.error = err.message || '解析失败';
        }
      }
      this.emit('page', entry);
    } finally {
      this.activeMetaTasks -= 1;
      this.emit('stats', this.getStats());
      if (!this.destroyed) {
        setTimeout(() => this.schedule(), 30);
      }
    }
  }

  async runImageDownload(pageNum) {
    const entry = this.ensurePageEntry(pageNum);
    entry.status = 'downloading';
    this.activeImageTasks += 1;
    this.emit('page', entry);
    this.emit('stats', this.getStats());

    try {
      const res = await fetchAndCacheViaWorker({
        gid: this.gid,
        page: pageNum,
        imgUrl: entry.imgUrl,
        title: this.title,
        url: this.baseUrl,
        totalPages: this.totalPages,
        filename: entry.filename,
        ttfbTimeoutSec: this.settings.ttfbTimeoutSec,
        minSpeedKBps: this.settings.minSpeedKBps,
        maxCacheMB: this.settings.maxCacheMB
      });

      if (!res?.ok) {
        throw new Error(res?.error || '图片下载失败');
      }

      entry.status = 'cached';
      entry.error = '';
      this.emit('page', entry);
    } catch (err) {
      entry.retries += 1;
      if (entry.retries <= 3) {
        if (entry.nlToken && entry.sUrl) {
          entry.sUrl = appendNlParam(entry.sUrl, entry.nlToken);
          entry.imgUrl = '';
        }
        entry.status = 'idle';
        entry.error = err.message || '准备换源重试';
      } else {
        entry.status = 'error';
        entry.error = err.message || '加载失败（点击重试）';
      }
      this.emit('page', entry);
    } finally {
      this.activeImageTasks -= 1;
      this.emit('stats', this.getStats());
      if (!this.destroyed) {
        setTimeout(() => this.schedule(), 25);
      }
    }
  }

  async exportAsCbz() {
    const cachedNums = Array.from(await getCachedPageNumbers(this.gid)).sort((a, b) => a - b);
    if (!cachedNums.length) {
      throw new Error('本地尚无已缓存页面，请先等待缓存完成');
    }

    const files = [];
    for (const p of cachedNums) {
      const rec = await this.getPageBlob(p);
      if (!rec || !rec.blob) continue;
      const ext =
        rec.mimeType?.includes('png')
          ? 'png'
          : rec.mimeType?.includes('webp')
            ? 'webp'
            : rec.mimeType?.includes('gif')
              ? 'gif'
              : 'jpg';
      files.push({
        name: `${String(p).padStart(4, '0')}.${ext}`,
        blob: rec.blob
      });
    }

    if (!files.length) {
      throw new Error('未能读取本地缓存数据');
    }

    const zipBlob = await buildZipBlob(files);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(this.title)}_${this.gid}.cbz`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return files.length;
  }

  destroy() {
    this.destroyed = true;
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }
}
