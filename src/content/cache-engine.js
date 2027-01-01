import {
  enforceCacheLimit,
  getAllCachedPagesForGallery,
  getCachedPage,
  getCachedPageNumbers,
  putCachedPage,
  syncClearSignalIfNeeded,
  upsertGalleryRecord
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
 * 整本智能预缓存与加速引擎
 * - 双队列架构：元数据解析队列（严格节流） + H@H 图片下载队列（独立并发）
 * - 慢节点测速踢出 + 原生 nl 参数自动换源
 * - 抢占式优先级调度（随时响应翻页/跳页）
 * - 本地 IndexedDB Blob 持久化 + LRU 淘汰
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
    this.pages = new Map(); // pageNum -> { page, sUrl, imgUrl, nlToken, status, retries, error, filename }
    this.loadedIndexPages = new Set();
    this.objectUrls = new Map(); // 仅由阅读器虚拟列表托管

    this.currentPage = 1;
    this.targetFullCache = false;
    this.paused = false;
    this.destroyed = false;
    this.limitWarning = '';

    this.activeMetaTasks = 0;
    this.activeImageTasks = 0;
    this.lastMetaRequestAt = 0;
    this.metaBackoffMs = 0;
    this.activeControllers = new Map(); // pageNum -> AbortController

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
        // 忽略单个监听器异常
      }
    }
  }

  async init() {
    await syncClearSignalIfNeeded();
    await upsertGalleryRecord({
      gid: this.gid,
      token: this.token,
      title: this.title,
      url: this.baseUrl,
      totalPages: this.totalPages
    });

    // 读取本地已缓存页码，秒级恢复
    const cachedNums = await getCachedPageNumbers(this.gid);
    for (const p of cachedNums) {
      const entry = this.ensurePageEntry(p);
      entry.status = 'cached';
    }

    // 根据用户缓存策略决定是否自动全本缓存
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
    const record = await getCachedPage(this.gid, pageNum);
    return record || null;
  }

  /**
   * 计算按优先级排序的待缓存页码列表：
   * 1. 当前阅读页 -> 往后 10 页 -> 往前 2 页（抢占最高优先级）
   * 2. 窗口缓冲页（windowAhead）或全本剩余页
   */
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
    // 紧迫视口区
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

    // 1. 优先调度已有 imgUrl 的图片下载任务（不占主站限流）
    while (this.activeImageTasks < maxImgConc) {
      const nextImgPage = candidates.find((p) => {
        const e = this.ensurePageEntry(p);
        return e.status === 'idle' && e.imgUrl;
      });
      if (!nextImgPage) break;
      this.runImageDownload(nextImgPage);
    }

    // 2. 调度元数据解析队列（严格单并发 + 限流间隔）
    if (this.activeMetaTasks < 1) {
      // 提前多解析几页 imgUrl，供图片并发池持续消费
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
    const baseDelay = 360 + Math.floor(Math.random() * 140) + this.metaBackoffMs;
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
        // 兜底：若 perIndexPage 估算有偏差，扫描附近索引页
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
      entry.status = 'idle'; // 交棒给图片下载队列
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
        setTimeout(() => this.schedule(), 40);
      }
    }
  }

  /**
   * 带首字节超时与低速熔断看门狗的图片下载器
   */
  async fetchImageWithWatchdog(imgUrl, pageNum) {
    const controller = new AbortController();
    this.activeControllers.set(pageNum, controller);

    const ttfbMs = Math.max(3, this.settings.ttfbTimeoutSec || 8) * 1000;
    const minBytesPerSec = Math.max(5, this.settings.minSpeedKBps || 25) * 1024;
    let abortedReason = '';

    const ttfbTimer = setTimeout(() => {
      abortedReason = 'SLOW_NODE_TTFB';
      controller.abort();
    }, ttfbMs);

    try {
      const resp = await fetch(imgUrl, { signal: controller.signal });
      clearTimeout(ttfbTimer);

      if (!resp.ok) {
        throw new Error(`图片响应异常 (HTTP ${resp.status})`);
      }

      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      if (contentType.includes('text/html')) {
        throw new Error('节点返回非图片内容');
      }

      // 使用 ReadableStream 实时监控下载速率
      if (!resp.body || !resp.body.getReader) {
        return await resp.blob();
      }

      const reader = resp.body.getReader();
      const chunks = [];
      let receivedSinceCheck = 0;
      let lastCheckAt = Date.now();
      let slowStrikes = 0;

      while (true) {
        // 单块读取超时保护（5秒无数据即判定死节点）
        const readTimer = setTimeout(() => {
          abortedReason = 'SLOW_NODE_STALL';
          controller.abort();
        }, 5000);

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
        const err = new Error('检测到慢节点，准备换源');
        err.code = abortedReason;
        throw err;
      }

      return new Blob(chunks, { type: contentType });
    } catch (err) {
      clearTimeout(ttfbTimer);
      if (abortedReason) {
        const e = new Error('节点响应过慢，正在切换新节点');
        e.code = abortedReason;
        throw e;
      }
      throw err;
    } finally {
      this.activeControllers.delete(pageNum);
    }
  }

  async runImageDownload(pageNum) {
    const entry = this.ensurePageEntry(pageNum);
    entry.status = 'downloading';
    this.activeImageTasks += 1;
    this.emit('page', entry);
    this.emit('stats', this.getStats());

    try {
      const blob = await this.fetchImageWithWatchdog(entry.imgUrl, pageNum);
      if (blob.size < 512) {
        throw new Error('图片数据异常偏小');
      }

      await putCachedPage(this.gid, pageNum, blob, {
        title: this.title,
        totalPages: this.totalPages,
        filename: entry.filename
      });

      entry.status = 'cached';
      entry.error = '';
      this.emit('page', entry);

      // 每缓存 20 页触发一次温和的 LRU 容量检查
      if (pageNum % 20 === 0) {
        enforceCacheLimit(this.settings.maxCacheMB, this.gid).catch(() => {});
      }
    } catch (err) {
      entry.retries += 1;
      const canReloadNode = entry.retries <= 3;

      if (canReloadNode) {
        // 自动携带 nl 参数换源重新解析新 H@H 节点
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
        setTimeout(() => this.schedule(), 30);
      }
    }
  }

  async exportAsCbz() {
    const cachedPages = await getAllCachedPagesForGallery(this.gid);
    if (!cachedPages.length) {
      throw new Error('本地尚无已缓存页面，请先等待缓存完成');
    }
    const files = cachedPages.map((item) => {
      const ext =
        item.mimeType?.includes('png')
          ? 'png'
          : item.mimeType?.includes('webp')
            ? 'webp'
            : item.mimeType?.includes('gif')
              ? 'gif'
              : 'jpg';
      const padded = String(item.page).padStart(4, '0');
      return {
        name: `${padded}.${ext}`,
        blob: item.blob
      };
    });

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
    for (const ctrl of this.activeControllers.values()) {
      try {
        ctrl.abort();
      } catch {
        // 忽略
      }
    }
    this.activeControllers.clear();
  }
}
