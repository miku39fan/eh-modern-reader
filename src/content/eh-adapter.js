// E-Hentai / ExHentai 统一页面与 HTML 解析适配器

export function detectPageType(urlStr = location.href) {
  const url = new URL(urlStr);
  const path = url.pathname;
  if (/^\/g\/\d+\/[a-f0-9]+\/?/.test(path)) return 'gallery';
  if (/^\/s\/[a-f0-9]+\/\d+-\d+/.test(path)) return 'reader';
  if (
    path === '/' ||
    /^\/(doujinshi|manga|artistcg|gamecg|western|non-h|imageset|cosplay|asianporn|misc|watched|popular|favorites\.php|tag\/|uploader\/)/.test(
      path
    )
  ) {
    return 'list';
  }
  return 'other';
}

export function parseGalleryUrl(urlStr) {
  const match = String(urlStr).match(/\/g\/(\d+)\/([a-f0-9]+)/i);
  if (!match) return null;
  const u = new URL(urlStr, location.origin);
  return {
    gid: match[1],
    token: match[2],
    host: u.hostname,
    baseUrl: `${u.origin}/g/${match[1]}/${match[2]}/`
  };
}

export function parseReaderUrl(urlStr) {
  const match = String(urlStr).match(/\/s\/([a-f0-9]+)\/(\d+)-(\d+)/i);
  if (!match) return null;
  const u = new URL(urlStr, location.origin);
  return {
    hash: match[1],
    gid: match[2],
    page: Number(match[3]),
    host: u.hostname,
    url: `${u.origin}/s/${match[1]}/${match[2]}-${match[3]}`
  };
}

export async function fetchHtmlDocument(url, signal) {
  const resp = await fetch(url, {
    credentials: 'include',
    signal
  });
  if (resp.status === 429 || resp.status === 509) {
    const err = new Error(`站点限流 (HTTP ${resp.status})`);
    err.code = 'RATE_LIMIT';
    err.status = resp.status;
    throw err;
  }
  if (!resp.ok) {
    const err = new Error(`请求失败 (HTTP ${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  const html = await resp.text();
  if (/Your IP address has been temporarily banned/i.test(html)) {
    const err = new Error('检测到 IP 临时限流提示，已自动暂停请求');
    err.code = 'RATE_LIMIT';
    throw err;
  }
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

export function parseGalleryDocument(doc, pageUrl = location.href) {
  const parsed = parseGalleryUrl(pageUrl);
  if (!parsed) return null;

  const title = doc.querySelector('#gn')?.textContent?.trim() || `画廊 #${parsed.gid}`;
  const jpTitle = doc.querySelector('#gj')?.textContent?.trim() || '';

  // 从 #gdd 提取总页数（兼容英文 "142 pages" 及本插件/第三方汉化插件的 "142 页" / "142 頁"）
  let totalPages = 0;
  const gddCells = doc.querySelectorAll('#gdd td.gdt2');
  for (const cell of gddCells) {
    const m = cell.textContent.match(/(\d+)\s*(?:pages?|页|頁)/i);
    if (m) {
      totalPages = Number(m[1]);
      break;
    }
  }

  // 二重兜底：从 .gpc（如 "Showing 1 - 20 of 142 images" 或汉化后 "共 142 张"）提取总页数
  if (!totalPages) {
    const gpcText = doc.querySelector('.gpc')?.textContent || '';
    const mOf = gpcText.match(/(?:of|共|\/)\s*(\d+)/i);
    if (mOf) {
      totalPages = Number(mOf[1]);
    }
  }

  // 解析当前缩略图页中所有 /s/ 链接（兼容新旧布局）
  const pageLinks = new Map();
  const anchors = doc.querySelectorAll('#gdt a[href*="/s/"]');
  for (const a of anchors) {
    const href = a.getAttribute('href');
    const info = parseReaderUrl(href);
    if (info && info.gid === parsed.gid) {
      pageLinks.set(info.page, info.url);
    }
  }

  // 解析分页器最大索引页号 (?p=n)
  let maxIndexPage = 0;
  const pttLinks = doc.querySelectorAll('.ptt a[href]');
  for (const a of pttLinks) {
    const m = a.getAttribute('href').match(/[?&]p=(\d+)/);
    if (m) {
      maxIndexPage = Math.max(maxIndexPage, Number(m[1]));
    }
  }

  // 计算每页缩略图数量
  // 若当前页是最后一页（缩略图可能不足 20），优先按页码规律或标准 20/40 推算
  let perIndexPage = pageLinks.size || 20;
  const currentIndexMatch = String(pageUrl).match(/[?&]p=(\d+)/);
  const currentIndexPage = currentIndexMatch ? Number(currentIndexMatch[1]) : 0;
  if (currentIndexPage > 0 && pageLinks.size > 0) {
    const minPageOnCurrent = Math.min(...pageLinks.keys());
    const inferredPer = Math.round((minPageOnCurrent - 1) / currentIndexPage);
    if (inferredPer >= 10 && inferredPer <= 100) {
      perIndexPage = inferredPer;
    }
  }

  // 三重兜底：若仍未读到 totalPages，结合分页器最大页推算，避免被截断在 20 页
  if (!totalPages) {
    const maxKnown = pageLinks.size > 0 ? Math.max(...pageLinks.keys()) : 0;
    totalPages = Math.max(maxKnown, maxIndexPage > 0 ? (maxIndexPage + 1) * perIndexPage : 0);
  }
  if (maxIndexPage === 0 && totalPages > perIndexPage) {
    maxIndexPage = Math.ceil(totalPages / perIndexPage) - 1;
  }

  return {
    ...parsed,
    title,
    jpTitle,
    totalPages,
    maxIndexPage,
    perIndexPage,
    pageLinks
  };
}

export function parseSinglePageDocument(doc, pageUrl) {
  const imgEl = doc.querySelector('#img');
  const imgUrl = imgEl?.getAttribute('src') || '';

  // 检测 509 配额耗尽图
  const isLimitReached =
    /509\.gif/i.test(imgUrl) ||
    /You have exceeded your image viewing limits/i.test(doc.body?.textContent || '');

  // 提取换源参数 nl('xxxx-yyyy')
  let nlToken = '';
  const loadfailEl = doc.querySelector('#loadfail');
  if (loadfailEl) {
    const onclickAttr = loadfailEl.getAttribute('onclick') || '';
    const m = onclickAttr.match(/nl\(['"]([^'"]+)['"]\)/);
    if (m) nlToken = m[1];
  }

  const nextUrl = doc.querySelector('#next')?.getAttribute('href') || '';
  const prevUrl = doc.querySelector('#prev')?.getAttribute('href') || '';
  const galleryAnchor =
    doc.querySelector('.sb a[href*="/g/"]') || doc.querySelector('#i5 a[href*="/g/"]');
  const galleryUrl = galleryAnchor?.getAttribute('href') || '';

  // 页码信息
  const snSpans = doc.querySelectorAll('#i2 .sn div span');
  const currentPage = snSpans[0] ? Number(snSpans[0].textContent.trim()) : 1;
  const totalPages = snSpans[1] ? Number(snSpans[1].textContent.trim()) : 0;

  // 文件名与尺寸
  const infoText = doc.querySelector('#i2 > div:nth-child(2)')?.textContent?.trim() || '';
  const filename = infoText.split('::')[0]?.trim() || '';
  const title = doc.querySelector('#i1 h1')?.textContent?.trim() || '';

  return {
    pageUrl,
    imgUrl,
    nlToken,
    isLimitReached,
    nextUrl,
    prevUrl,
    galleryUrl,
    currentPage,
    totalPages,
    filename,
    title
  };
}

export function appendNlParam(sUrl, nlToken) {
  if (!nlToken) return sUrl;
  const u = new URL(sUrl, location.origin);
  const existing = u.searchParams.get('nl');
  u.searchParams.set('nl', existing ? `${existing}-${nlToken}` : nlToken);
  return u.toString();
}
