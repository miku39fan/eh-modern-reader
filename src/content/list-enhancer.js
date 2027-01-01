import { fetchHtmlDocument } from './eh-adapter.js';

/**
 * 列表页无缝自动翻页（Infinite Scroll）
 * 兼容 E-Hentai 2023+ 游标分页 (#unext) 与传统页码分页 (.ptt)
 */
export class ListInfiniteScroll {
  constructor(onNewNodes) {
    this.onNewNodes = onNewNodes || (() => {});
    this.nextUrl = this.extractNextUrl(document);
    this.pageCount = 1;
    this.loading = false;
    this.stopped = false;
    this.lastFetchAt = 0;
    this.observer = null;
    this.statusBar = null;
  }

  extractNextUrl(doc) {
    const unext = doc.querySelector('#unext');
    if (unext && unext.getAttribute('href')) {
      return new URL(unext.getAttribute('href'), location.origin).toString();
    }
    const pttLinks = doc.querySelectorAll('.ptt td a[href]');
    for (const a of pttLinks) {
      if (a.textContent.trim() === '>') {
        return new URL(a.getAttribute('href'), location.origin).toString();
      }
    }
    return '';
  }

  getListContainer(doc = document) {
    return doc.querySelector('table.itg tbody') || doc.querySelector('div.itg.gld');
  }

  start() {
    const container = this.getListContainer(document);
    if (!container || !this.nextUrl) return;

    this.statusBar = document.createElement('div');
    this.statusBar.className = 'ehmr-inf-status';
    this.statusBar.innerHTML = '<span>📜 下滑自动加载下一页</span>';

    const anchor = container.tagName === 'TBODY' ? container.parentElement : container;
    anchor.insertAdjacentElement('afterend', this.statusBar);

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          this.loadNextPage();
        }
      },
      { rootMargin: '600px 0px' }
    );
    this.observer.observe(this.statusBar);
  }

  async loadNextPage() {
    if (this.loading || this.stopped || !this.nextUrl) return;

    // 节流保护：至少间隔 1200ms 才抓取下一页
    const elapsed = Date.now() - this.lastFetchAt;
    if (elapsed < 1200) {
      setTimeout(() => this.loadNextPage(), 1200 - elapsed);
      return;
    }

    this.loading = true;
    this.lastFetchAt = Date.now();
    this.statusBar.innerHTML = `<span>⏳ 正在加载第 ${this.pageCount + 1} 页...</span>`;

    try {
      const nextDoc = await fetchHtmlDocument(this.nextUrl);
      const targetContainer = this.getListContainer(document);
      const sourceContainer = this.getListContainer(nextDoc);

      if (!targetContainer || !sourceContainer) {
        this.stopped = true;
        this.statusBar.innerHTML = '<span>已到达列表末尾</span>';
        return;
      }

      this.pageCount += 1;
      const inserted = [];

      if (targetContainer.tagName === 'TBODY') {
        const divider = document.createElement('tr');
        divider.className = 'ehmr-page-divider';
        divider.innerHTML = `<td colspan="10">—— 第 ${this.pageCount} 页 ——</td>`;
        targetContainer.appendChild(divider);

        const rows = Array.from(sourceContainer.children);
        for (const row of rows) {
          // 跳过重复的表头行
          if (row.querySelector('th')) continue;
          const imported = document.importNode(row, true);
          targetContainer.appendChild(imported);
          inserted.push(imported);
        }
      } else {
        const divider = document.createElement('div');
        divider.className = 'ehmr-grid-divider';
        divider.textContent = `—— 第 ${this.pageCount} 页 ——`;
        targetContainer.appendChild(divider);

        const cards = Array.from(sourceContainer.children);
        for (const card of cards) {
          const imported = document.importNode(card, true);
          targetContainer.appendChild(imported);
          inserted.push(imported);
        }
      }

      this.onNewNodes(inserted);
      this.nextUrl = this.extractNextUrl(nextDoc);

      if (!this.nextUrl) {
        this.stopped = true;
        this.statusBar.innerHTML = `<span>✓ 已加载全部页面（共 ${this.pageCount} 页）</span>`;
      } else {
        this.statusBar.innerHTML = `<span>✓ 已加载至第 ${this.pageCount} 页 · 继续下滑加载更多</span>`;
      }
    } catch (err) {
      this.statusBar.innerHTML = `<span>⚠ 加载失败（${err.message}）</span> <button class="ehmr-inline-btn" id="ehmr-inf-retry">点击重试</button>`;
      this.statusBar.querySelector('#ehmr-inf-retry')?.addEventListener('click', () => {
        this.loading = false;
        this.loadNextPage();
      });
    } finally {
      this.loading = false;
    }
  }

  destroy() {
    if (this.observer) this.observer.disconnect();
    if (this.statusBar) this.statusBar.remove();
  }
}
