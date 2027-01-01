import { getCacheStats } from '../shared/cache-db.js';
import { saveSettings } from '../shared/config.js';
import { UI_TEXT_MAP } from '../shared/i18n-dict.js';
import { fetchHtmlDocument, parseGalleryUrl } from './eh-adapter.js';
import { attachChineseSearchAutocomplete, loadTagDictionary, translateTagSync } from './i18n.js';

const CATEGORY_COLORS = {
  Doujinshi: '#ef4444',
  Manga: '#f97316',
  'Artist CG': '#eab308',
  'Game CG': '#22c55e',
  Western: '#84cc16',
  'Non-H': '#38bdf8',
  'Image Set': '#6366f1',
  Cosplay: '#a855f7',
  'Asian Porn': '#ec4899',
  Misc: '#94a3b8'
};

function parseStarRating(irEl) {
  if (!irEl) return '';
  const style = irEl.getAttribute('style') || '';
  const m = style.match(/background-position:\s*(-?\d+)px\s+(-?\d+)px/i);
  if (!m) return '';
  const x = Math.abs(Number(m[1]));
  const y = Number(m[2]);
  const base = 5 - x / 16;
  const half = y <= -20 ? 0.5 : 0;
  const val = Math.max(0, Math.min(5, base - half));
  return val.toFixed(1);
}

function extractNextUrl(doc) {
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

/**
 * 通用画廊列表解析器：同时兼容 Compact / Extended / Thumbnail / Minimal 四种原站视图
 */
export function parseGalleryListItems(doc) {
  const items = [];
  const seenGids = new Set();

  // 候选节点：表格行或缩略图卡片
  const tableRows = Array.from(doc.querySelectorAll('table.itg tr'));
  const thumbCards = Array.from(doc.querySelectorAll('div.itg.gld .gl1t'));
  const nodes = thumbCards.length > 0 ? thumbCards : tableRows;

  for (const node of nodes) {
    if (node.tagName === 'TR' && node.querySelector('th')) continue;

    const linkEl = node.querySelector('a[href*="/g/"]');
    if (!linkEl) continue;
    const parsedUrl = parseGalleryUrl(linkEl.getAttribute('href'));
    if (!parsedUrl || seenGids.has(parsedUrl.gid)) continue;
    seenGids.add(parsedUrl.gid);

    // 标题
    const titleEl = node.querySelector('.glink') || linkEl;
    const title = titleEl.textContent?.trim() || `画廊 #${parsedUrl.gid}`;

    // 封面图：优先读取懒加载属性 data-src，避免读到 blank.gif
    const imgEl =
      node.querySelector('.glthumb img') ||
      node.querySelector('.gl1e img') ||
      node.querySelector('.gl3t img') ||
      node.querySelector('img[data-src], img[src]');
    let coverUrl = '';
    if (imgEl) {
      coverUrl = imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '';
      if (/blank\.gif/i.test(coverUrl) && imgEl.getAttribute('data-src')) {
        coverUrl = imgEl.getAttribute('data-src');
      }
    }

    // 分类
    const catEl = node.querySelector('.cn, .cs');
    const rawCat = catEl?.dataset?.ehmrOrig || catEl?.textContent?.trim() || 'Misc';

    // 页数
    let pages = 0;
    const textNodes = node.querySelectorAll('div, td');
    for (const el of textNodes) {
      if (el.children.length > 0) continue;
      const m = el.textContent?.trim().match(/^(\d+)\s*(pages?|页)$/i);
      if (m) {
        pages = Number(m[1]);
        break;
      }
    }

    // 评分
    const rating = parseStarRating(node.querySelector('.ir'));

    // 发布时间
    const postedEl = node.querySelector('div[id^="posted_"]');
    const posted = postedEl?.textContent?.trim()?.slice(0, 10) || '';
    const isFavorited = Boolean(postedEl?.getAttribute('style')?.includes('border-color'));

    // 上传者
    const uploaderEl = node.querySelector('a[href*="/uploader/"]');
    const uploader = uploaderEl?.textContent?.trim() || '';

    // 标签
    const tags = [];
    let isChinese = /\[中国|汉化|中文|漢化|翻譯|翻译\]/i.test(title);
    node.querySelectorAll('.gt, .gtl, .gtw').forEach((tEl) => {
      const titleAttr = tEl.getAttribute('title') || '';
      let ns = '';
      let rawTag = tEl.textContent?.trim() || '';
      if (titleAttr.includes(':')) {
        const idx = titleAttr.indexOf(':');
        ns = titleAttr.slice(0, idx).trim();
        rawTag = titleAttr.slice(idx + 1).trim();
      }
      if (rawTag.toLowerCase() === 'chinese') isChinese = true;
      if (rawTag) tags.push({ ns, rawTag });
    });

    items.push({
      gid: parsedUrl.gid,
      token: parsedUrl.token,
      url: parsedUrl.baseUrl,
      title,
      coverUrl,
      rawCat,
      pages,
      rating,
      posted,
      uploader,
      isFavorited,
      isChinese,
      tags
    });
  }

  return items;
}

/**
 * 现代漫画平台风格主页 & 列表页重构器
 */
export class ModernListRenderer {
  constructor(settings) {
    this.settings = { ...settings };
    this.tagDb = null;
    this.cachedGids = new Set();
    this.renderedGids = new Set();
    this.nextUrl = extractNextUrl(document);
    this.pageNum = 1;
    this.loadingNext = false;
    this.stopped = false;
    this.lastFetchAt = 0;
    this.observer = null;
    this.shell = null;
    this.grid = null;
    this.statusEl = null;
    this.compactDensity = Boolean(settings.compactGrid);
  }

  async mount() {
    const initialItems = parseGalleryListItems(document);
    if (!initialItems.length) return false;

    this.tagDb = await loadTagDictionary();
    const cacheStats = await getCacheStats();
    if (cacheStats?.ok && Array.isArray(cacheStats.galleries)) {
      for (const g of cacheStats.galleries) {
        if (g.cachedCount > 0) this.cachedGids.add(String(g.gid));
      }
    }

    document.documentElement.classList.add('ehmr-modern-list-active');

    this.shell = document.createElement('div');
    this.shell.id = 'ehmr-modern-shell';
    this.shell.className = this.compactDensity ? 'ehmr-shell compact' : 'ehmr-shell';
    this.shell.innerHTML = this.buildShellHtml();
    document.body.prepend(this.shell);

    this.grid = this.shell.querySelector('#ehmr-card-grid');
    this.statusEl = this.shell.querySelector('#ehmr-list-status');

    // 将原站 #searchbox 收入可折叠的高级筛选抽屉中（不破坏原表单功能）
    const origSearchbox = document.querySelector('#searchbox');
    const drawer = this.shell.querySelector('#ehmr-adv-drawer');
    if (origSearchbox && drawer) {
      drawer.appendChild(origSearchbox);
    }

    this.bindHeaderEvents();
    this.appendCards(initialItems);
    this.setupInfiniteScroll();

    // 为新搜索框挂载中文标签自动补全
    await attachChineseSearchAutocomplete(this.settings);
    return true;
  }

  buildShellHtml() {
    const urlObj = new URL(location.href);
    const currentSearch = urlObj.searchParams.get('f_search') || '';
    const isEx = location.hostname.includes('exhentai');
    const path = location.pathname;

    const navItems = [
      { label: '首页', href: '/', active: path === '/' },
      { label: '热门', href: '/popular', active: path.startsWith('/popular') },
      { label: '关注', href: '/watched', active: path.startsWith('/watched') },
      { label: '收藏夹', href: '/favorites.php', active: path.startsWith('/favorites') },
      { label: '种子', href: '/torrents.php', active: path.startsWith('/torrents') },
      {
        label: '排行榜',
        href: 'https://e-hentai.org/toplist.php',
        active: path.startsWith('/toplist'),
        external: isEx
      },
      { label: '原站设置', href: '/uconfig.php', active: path.startsWith('/uconfig') }
    ];

    const quickChips = [
      { label: '🇨🇳 只看中文', query: 'language:chinese$' },
      { label: '🎨 全彩', query: 'other:"full color"$' },
      { label: '✨ 无修正', query: 'other:uncensored$' },
      { label: '📚 同人志', href: '/doujinshi' },
      { label: '📖 漫画', href: '/manga' },
      { label: '🖼 画师CG', href: '/artistcg' },
      { label: '🎮 游戏CG', href: '/gamecg' }
    ];

    return `
      <header class="ehmr-navbar">
        <div class="ehmr-navbar-inner">
          <a class="ehmr-brand" href="/">
            <span class="ehmr-brand-dot"></span>
            <span>${isEx ? 'ExHentai' : 'E-Hentai'} <small>Modern</small></span>
          </a>

          <nav class="ehmr-nav-links">
            ${navItems
              .map(
                (n) =>
                  `<a class="ehmr-nav-link ${n.active ? 'active' : ''}" href="${n.href}">${n.label}</a>`
              )
              .join('')}
          </nav>

          <div class="ehmr-nav-actions">
            <button class="ehmr-chip-btn" id="ehmr-btn-density" title="切换卡片密度">
              ${this.compactDensity ? '⊞ 大卡片' : '▦ 紧凑视图'}
            </button>
            <button class="ehmr-chip-btn" id="ehmr-btn-theme-cycle" title="切换主题配色">
              🎨 主题
            </button>
            <button class="ehmr-chip-btn" id="ehmr-btn-classic" title="临时切回原站古老布局">
              原版布局
            </button>
          </div>
        </div>
      </header>

      <section class="ehmr-hero-search">
        <form class="ehmr-search-form" action="/" method="get" id="ehmr-modern-search-form">
          <input
            type="text"
            name="f_search"
            class="ehmr-search-input"
            placeholder="输入关键词或直接输入中文标签（如：中文、全彩、纯爱、东方）自动补全..."
            autocomplete="off"
          />
          <button type="submit" class="ehmr-search-submit">🔍 搜索</button>
          <button type="button" class="ehmr-adv-toggle" id="ehmr-btn-adv">⚙ 高级筛选</button>
        </form>

        <div class="ehmr-quick-chips">
          ${quickChips
            .map((c) => {
              if (c.href) {
                const active = path.startsWith(c.href) ? 'active' : '';
                return `<a class="ehmr-quick-chip ${active}" href="${c.href}">${c.label}</a>`;
              }
              const active = currentSearch.toLowerCase().includes(c.query.toLowerCase()) ? 'active' : '';
              return `<button type="button" class="ehmr-quick-chip ${active}" data-query='${c.query}'>${c.label}</button>`;
            })
            .join('')}
          ${
            currentSearch
              ? '<a class="ehmr-quick-chip clear" href="/">✕ 清除筛选</a>'
              : ''
          }
        </div>

        <div class="ehmr-adv-drawer" id="ehmr-adv-drawer" style="display:none;"></div>
      </section>

      <main class="ehmr-main">
        <div class="ehmr-card-grid" id="ehmr-card-grid"></div>
        <div class="ehmr-list-status" id="ehmr-list-status">
          <span>📜 下滑自动加载下一页</span>
        </div>
      </main>
    `;
  }

  bindHeaderEvents() {
    const searchInput = this.shell.querySelector('.ehmr-search-input');
    const urlObj = new URL(location.href);
    searchInput.value = urlObj.searchParams.get('f_search') || '';

    // 快捷筛选芯片：追加或移除查询标签
    this.shell.querySelectorAll('.ehmr-quick-chip[data-query]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.query;
        let cur = searchInput.value.trim();
        if (cur.toLowerCase().includes(q.toLowerCase())) {
          cur = cur.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '').trim();
        } else {
          cur = `${cur} ${q}`.trim();
        }
        const nextUrl = new URL(location.origin + '/');
        if (cur) nextUrl.searchParams.set('f_search', cur);
        location.href = nextUrl.toString();
      });
    });

    // 高级筛选抽屉开关
    const advDrawer = this.shell.querySelector('#ehmr-adv-drawer');
    this.shell.querySelector('#ehmr-btn-adv')?.addEventListener('click', () => {
      const open = advDrawer.style.display === 'none';
      advDrawer.style.display = open ? 'block' : 'none';
    });

    // 卡片密度切换
    const densityBtn = this.shell.querySelector('#ehmr-btn-density');
    densityBtn?.addEventListener('click', () => {
      this.compactDensity = !this.compactDensity;
      this.shell.classList.toggle('compact', this.compactDensity);
      densityBtn.textContent = this.compactDensity ? '⊞ 大卡片' : '▦ 紧凑视图';
      saveSettings({ compactGrid: this.compactDensity });
    });

    // 主题循环切换（dark -> light -> warm）
    this.shell.querySelector('#ehmr-btn-theme-cycle')?.addEventListener('click', () => {
      const order = ['dark', 'light', 'warm'];
      const cur = document.documentElement.dataset.ehmrTheme || 'dark';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      document.documentElement.dataset.ehmrTheme = next;
      saveSettings({ themeMode: next });
    });

    // 切回原版布局
    this.shell.querySelector('#ehmr-btn-classic')?.addEventListener('click', () => {
      document.documentElement.classList.remove('ehmr-modern-list-active');
      this.shell.style.display = 'none';
      const restoreBtn = document.createElement('button');
      restoreBtn.className = 'ehmr-float-launch';
      restoreBtn.textContent = '✨ 回到现代布局';
      restoreBtn.addEventListener('click', () => {
        restoreBtn.remove();
        document.documentElement.classList.add('ehmr-modern-list-active');
        this.shell.style.display = '';
      });
      document.body.appendChild(restoreBtn);
    });
  }

  createCardElement(item) {
    const card = document.createElement('article');
    card.className = 'ehmr-card';

    const catZh = this.settings.enableI18n ? UI_TEXT_MAP[item.rawCat] || item.rawCat : item.rawCat;
    const catColor = CATEGORY_COLORS[item.rawCat] || '#6366f1';
    const isCached = this.cachedGids.has(item.gid);

    const tagMode = this.settings.tagDisplayMode || 'zh';
    const renderedTags = item.tags.slice(0, 5).map((t) => {
      const tr = this.settings.enableI18n
        ? translateTagSync(this.tagDb, t.ns, t.rawTag, tagMode)
        : { label: t.rawTag, orig: t.rawTag, intro: '' };
      const query = t.rawTag.includes(' ')
        ? `${t.ns ? `${t.ns}:` : ''}"${t.rawTag}$"`
        : `${t.ns ? `${t.ns}:` : ''}${t.rawTag}$`;
      return {
        label: tr.label,
        title: `${t.ns ? `${t.ns}:` : ''}${t.rawTag}${tr.intro ? ` — ${tr.intro}` : ''}`,
        href: `/?f_search=${encodeURIComponent(query)}`
      };
    });

    card.innerHTML = `
      <div class="ehmr-card-cover-wrap">
        <a class="ehmr-card-cover-link" href="${item.url}">
          <img class="ehmr-card-cover" loading="lazy" alt="" />
          <div class="ehmr-card-scrim"></div>
        </a>
        <span class="ehmr-badge-cat" style="--cat-color:${catColor}">${catZh}</span>
        <div class="ehmr-badge-right">
          ${item.isChinese ? '<span class="ehmr-badge-zh">中文</span>' : ''}
          ${isCached ? '<span class="ehmr-badge-cached">已缓存</span>' : ''}
          ${item.pages ? `<span class="ehmr-badge-pages">${item.pages}P</span>` : ''}
        </div>
        ${item.rating ? `<span class="ehmr-badge-rating">★ ${item.rating}</span>` : ''}
        <a class="ehmr-card-quick-read" href="${item.url}#ehmr-read" title="直接启动现代阅读器阅读">
          📖 立即阅读
        </a>
      </div>
      <div class="ehmr-card-body">
        <a class="ehmr-card-title" href="${item.url}"></a>
        <div class="ehmr-card-tags"></div>
        <div class="ehmr-card-footer">
          <span>${item.posted || ''}</span>
          <span class="ehmr-card-uploader"></span>
        </div>
      </div>
    `;

    const img = card.querySelector('.ehmr-card-cover');
    if (item.coverUrl) {
      img.src = item.coverUrl;
    }
    const titleLink = card.querySelector('.ehmr-card-title');
    titleLink.textContent = item.title;
    titleLink.title = item.title;

    const uploaderSpan = card.querySelector('.ehmr-card-uploader');
    uploaderSpan.textContent = item.uploader || (item.isFavorited ? '♥ 已收藏' : '');

    const tagsWrap = card.querySelector('.ehmr-card-tags');
    for (const t of renderedTags) {
      const a = document.createElement('a');
      a.className = 'ehmr-tag-pill';
      a.href = t.href;
      a.textContent = t.label;
      a.title = t.title;
      tagsWrap.appendChild(a);
    }

    return card;
  }

  appendCards(items) {
    const frag = document.createDocumentFragment();
    let added = 0;
    for (const item of items) {
      if (this.renderedGids.has(item.gid)) continue;
      this.renderedGids.add(item.gid);
      frag.appendChild(this.createCardElement(item));
      added += 1;
    }
    this.grid.appendChild(frag);
    return added;
  }

  setupInfiniteScroll() {
    if (!this.settings.enableInfiniteScroll || !this.nextUrl) {
      if (!this.nextUrl) {
        this.statusEl.innerHTML = '<span>已到达列表末尾</span>';
      }
      return;
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          this.loadNextPage();
        }
      },
      { rootMargin: '700px 0px' }
    );
    this.observer.observe(this.statusEl);
  }

  async loadNextPage() {
    if (this.loadingNext || this.stopped || !this.nextUrl) return;

    const elapsed = Date.now() - this.lastFetchAt;
    if (elapsed < 1200) {
      setTimeout(() => this.loadNextPage(), 1200 - elapsed);
      return;
    }

    this.loadingNext = true;
    this.lastFetchAt = Date.now();
    this.statusEl.innerHTML = `<span>⏳ 正在加载第 ${this.pageNum + 1} 页画廊...</span>`;

    try {
      const nextDoc = await fetchHtmlDocument(this.nextUrl);
      const nextItems = parseGalleryListItems(nextDoc);
      if (!nextItems.length) {
        this.stopped = true;
        this.statusEl.innerHTML = '<span>✓ 已加载全部画廊</span>';
        return;
      }

      this.pageNum += 1;
      this.appendCards(nextItems);
      this.nextUrl = extractNextUrl(nextDoc);

      if (!this.nextUrl) {
        this.stopped = true;
        this.statusEl.innerHTML = `<span>✓ 已全部加载（共 ${this.pageNum} 页 · ${this.renderedGids.size} 本）</span>`;
      } else {
        this.statusEl.innerHTML = `<span>✓ 已加载至第 ${this.pageNum} 页（共 ${this.renderedGids.size} 本）· 继续下滑加载更多</span>`;
      }
    } catch (err) {
      this.statusEl.innerHTML = `<span>⚠ 加载失败（${err.message}）</span> <button class="ehmr-inline-btn" id="ehmr-inf-retry">点击重试</button>`;
      this.statusEl.querySelector('#ehmr-inf-retry')?.addEventListener('click', () => {
        this.loadingNext = false;
        this.loadNextPage();
      });
    } finally {
      this.loadingNext = false;
    }
  }
}
