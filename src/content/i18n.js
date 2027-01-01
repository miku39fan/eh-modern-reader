import { BUILTIN_TAGS, EHTAG_DB_KEY, NAMESPACE_MAP, UI_TEXT_MAP } from '../shared/i18n-dict.js';

let mergedTagDb = null;
let searchIndex = null;

export async function loadTagDictionary() {
  if (mergedTagDb) return mergedTagDb;

  // 深拷贝内置词典作为基底
  const db = {};
  for (const [ns, map] of Object.entries(BUILTIN_TAGS)) {
    db[ns] = { ...map };
  }

  try {
    const res = await chrome.storage.local.get(EHTAG_DB_KEY);
    const remote = res[EHTAG_DB_KEY];
    if (remote && typeof remote === 'object') {
      for (const [ns, entries] of Object.entries(remote)) {
        if (!db[ns]) db[ns] = {};
        Object.assign(db[ns], entries);
      }
    }
  } catch {
    // 使用内置词库兜底
  }

  mergedTagDb = db;
  return mergedTagDb;
}

function lookupTag(db, ns, rawTag) {
  const cleanTag = rawTag.replace(/_/g, ' ').trim().toLowerCase();
  const cleanNs = (ns || '').replace(/:$/, '').trim().toLowerCase();

  if (cleanNs && db[cleanNs] && db[cleanNs][cleanTag]) {
    return db[cleanNs][cleanTag];
  }
  // 兜底跨命名空间匹配
  for (const map of Object.values(db)) {
    if (map[cleanTag]) return map[cleanTag];
  }
  return null;
}

export function translateTagSync(db, ns, rawTag, mode = 'zh') {
  const found = lookupTag(db, ns, rawTag);
  if (!found) {
    return { label: rawTag, orig: rawTag, intro: '' };
  }
  const [zhName, intro = ''] = found;
  const label = mode === 'bilingual' ? `${zhName} (${rawTag})` : mode === 'hover' ? rawTag : zhName;
  return { label, orig: rawTag, zh: zhName, intro };
}

function translateExactElementText(el) {
  if (!el || el.dataset.ehmrUiDone) return;
  const raw = el.textContent?.trim();
  if (!raw) return;
  if (UI_TEXT_MAP[raw]) {
    el.dataset.ehmrUiDone = '1';
    el.dataset.ehmrOrig = raw;
    el.textContent = UI_TEXT_MAP[raw];
  }
}

export async function translateSubtree(root = document, settings) {
  if (!settings.enableI18n) return;
  const db = await loadTagDictionary();
  const mode = settings.tagDisplayMode || 'zh';

  // 1. 导航栏、分类徽章、按钮与表单标签
  const uiSelectors = [
    '#nb a',
    '.cn',
    '.cs',
    'th',
    '#gdd td.gdt1',
    '#gdd td.gdt2',
    '#gd5 a',
    '#gds a',
    'input[type="submit"]',
    'button',
    '.searchnav a',
    '#searchbox a',
    '.g2 a',
    '#gdo2 div',
    '#gdo4 div'
  ];

  root.querySelectorAll(uiSelectors.join(',')).forEach((el) => {
    if (el.tagName === 'INPUT') {
      const val = el.value?.trim();
      if (val && UI_TEXT_MAP[val] && !el.dataset.ehmrUiDone) {
        el.dataset.ehmrUiDone = '1';
        el.value = UI_TEXT_MAP[val];
      }
      return;
    }
    if (el.children.length === 0) {
      translateExactElementText(el);
    }
  });

  // 汉化详情页总页数单位 (e.g. "120 pages" -> "120 页")
  root.querySelectorAll('#gdd td.gdt2, .gl4t div, .gl3c div').forEach((el) => {
    if (el.dataset.ehmrPagesDone) return;
    const txt = el.textContent?.trim() || '';
    if (/^\d+\s+pages?$/i.test(txt)) {
      el.dataset.ehmrPagesDone = '1';
      el.textContent = txt.replace(/pages?/i, '页');
    } else if (/^\d+\s+times?$/i.test(txt)) {
      el.dataset.ehmrPagesDone = '1';
      el.textContent = txt.replace(/times?/i, '次');
    }
  });

  // 2. 标签命名空间（#taglist td.tc）
  root.querySelectorAll('#taglist td.tc').forEach((td) => {
    if (td.dataset.ehmrNsDone) return;
    const raw = td.textContent.replace(/:$/, '').trim().toLowerCase();
    if (NAMESPACE_MAP[raw]) {
      td.dataset.ehmrNsDone = '1';
      td.title = raw;
      td.textContent = `${NAMESPACE_MAP[raw]}:`;
    }
  });

  // 3. 画廊详情页标签 (#taglist a)
  root.querySelectorAll('#taglist a[id^="ta_"]').forEach((a) => {
    if (a.dataset.ehmrTagDone) return;
    const idBody = a.id.slice(3); // e.g. "female:schoolgirl_uniform" or "full_color"
    let ns = '';
    let tag = idBody;
    const colonIdx = idBody.indexOf(':');
    if (colonIdx !== -1) {
      ns = idBody.slice(0, colonIdx);
      tag = idBody.slice(colonIdx + 1);
    }
    const cleanOrig = tag.replace(/_/g, ' ');
    const found = lookupTag(db, ns, cleanOrig);
    if (!found) return;

    const [zhName, intro] = found;
    a.dataset.ehmrTagDone = '1';
    a.dataset.ehmrOrig = cleanOrig;
    a.title = `${ns ? `${ns}:` : ''}${cleanOrig}${intro ? `\n${intro}` : ''}`;

    if (mode === 'zh') {
      a.textContent = zhName;
    } else if (mode === 'bilingual') {
      a.textContent = `${zhName} (${cleanOrig})`;
    }
    // hover 模式仅保留 title 提示
  });

  // 4. 列表页卡片标签 (.gt / .gtl / .gtw)
  root.querySelectorAll('.gl3c .gt, .gl3c .gtl, .gl3t .gt, .gl2e .gt, .gl2e .gtl').forEach((el) => {
    if (el.dataset.ehmrTagDone) return;
    const titleAttr = el.getAttribute('title') || '';
    let ns = '';
    let rawTag = el.textContent.trim();
    if (titleAttr.includes(':')) {
      const idx = titleAttr.indexOf(':');
      ns = titleAttr.slice(0, idx);
      rawTag = titleAttr.slice(idx + 1);
    }
    const found = lookupTag(db, ns, rawTag);
    if (!found) return;

    const [zhName, intro] = found;
    el.dataset.ehmrTagDone = '1';
    el.title = `${ns ? `${ns}:` : ''}${rawTag}${intro ? ` — ${intro}` : ''}`;
    if (mode === 'zh') {
      el.textContent = zhName;
    } else if (mode === 'bilingual') {
      el.textContent = `${zhName} | ${rawTag}`;
    }
  });
}

function buildSearchIndex(db) {
  if (searchIndex) return searchIndex;
  const list = [];
  for (const [ns, map] of Object.entries(db)) {
    const nsZh = NAMESPACE_MAP[ns] || ns;
    for (const [en, val] of Object.entries(map)) {
      const zh = Array.isArray(val) ? val[0] : String(val);
      const intro = Array.isArray(val) ? val[1] || '' : '';
      list.push({
        ns,
        nsZh,
        en,
        zh,
        intro,
        zhLower: zh.toLowerCase(),
        enLower: en.toLowerCase()
      });
    }
  }
  searchIndex = list;
  return searchIndex;
}

/**
 * 搜索框中文标签联想自动补全
 */
export async function attachChineseSearchAutocomplete(settings) {
  if (!settings.enableChineseSearch) return;
  const input = document.querySelector('input[name="f_search"]');
  if (!input || input.dataset.ehmrSearchBound) return;
  input.dataset.ehmrSearchBound = '1';

  if (settings.enableI18n && (!input.placeholder || input.placeholder === 'Search Keywords')) {
    input.placeholder = '支持直接输入中文标签（如：全彩、中文、纯爱）自动补全...';
  }

  const db = await loadTagDictionary();
  const dropdown = document.createElement('div');
  dropdown.className = 'ehmr-search-suggest';
  dropdown.style.display = 'none';
  document.body.appendChild(dropdown);

  let activeIdx = -1;
  let currentMatches = [];

  const positionDropdown = () => {
    const rect = input.getBoundingClientRect();
    dropdown.style.left = `${rect.left + window.scrollX}px`;
    dropdown.style.top = `${rect.bottom + window.scrollY + 4}px`;
    dropdown.style.width = `${Math.max(320, rect.width)}px`;
  };

  const getCurrentToken = () => {
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const m = before.match(/([^\s"]+)$/);
    return m ? { token: m[1], start: pos - m[1].length, end: pos } : null;
  };

  const applySuggestion = (item) => {
    const tok = getCurrentToken();
    const formatted = item.en.includes(' ')
      ? `${item.ns}:"${item.en}$"`
      : `${item.ns}:${item.en}$`;
    if (tok) {
      const prefix = input.value.slice(0, tok.start);
      const suffix = input.value.slice(tok.end);
      input.value = `${prefix}${formatted} ${suffix.trimStart()}`;
      const nextPos = prefix.length + formatted.length + 1;
      input.setSelectionRange(nextPos, nextPos);
    } else {
      input.value = `${input.value.trim()} ${formatted} `.trimStart();
    }
    dropdown.style.display = 'none';
    input.focus();
  };

  const renderMatches = (matches) => {
    currentMatches = matches;
    activeIdx = -1;
    if (!matches.length) {
      dropdown.style.display = 'none';
      return;
    }
    positionDropdown();
    dropdown.innerHTML = '';
    matches.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'ehmr-suggest-item';
      row.innerHTML = `
        <span class="ehmr-suggest-ns">${item.nsZh}</span>
        <span class="ehmr-suggest-zh">${item.zh}</span>
        <span class="ehmr-suggest-en">${item.ns}:${item.en}</span>
      `;
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        applySuggestion(item);
      });
      row.addEventListener('mouseenter', () => {
        activeIdx = idx;
        updateActiveHighlight();
      });
      dropdown.appendChild(row);
    });
    dropdown.style.display = 'block';
  };

  const updateActiveHighlight = () => {
    const rows = dropdown.querySelectorAll('.ehmr-suggest-item');
    rows.forEach((r, i) => r.classList.toggle('active', i === activeIdx));
  };

  input.addEventListener('input', () => {
    const tok = getCurrentToken();
    if (!tok || tok.token.length < 1) {
      dropdown.style.display = 'none';
      return;
    }
    const q = tok.token.toLowerCase();
    // 若已包含冒号且较短，也允许检索
    const cleanQ = q.includes(':') ? q.split(':').pop() : q;
    if (!cleanQ) {
      dropdown.style.display = 'none';
      return;
    }

    const index = buildSearchIndex(db);
    const exact = [];
    const partial = [];
    for (const item of index) {
      if (item.zhLower === cleanQ || item.enLower === cleanQ) {
        exact.push(item);
      } else if (item.zhLower.includes(cleanQ) || item.enLower.startsWith(cleanQ)) {
        partial.push(item);
      }
      if (exact.length + partial.length >= 40) break;
    }
    renderMatches([...exact, ...partial].slice(0, 10));
  });

  input.addEventListener('keydown', (e) => {
    if (dropdown.style.display === 'none' || !currentMatches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % currentMatches.length;
      updateActiveHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + currentMatches.length) % currentMatches.length;
      updateActiveHighlight();
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      applySuggestion(currentMatches[activeIdx]);
    } else if (e.key === 'Escape') {
      dropdown.style.display = 'none';
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      dropdown.style.display = 'none';
    }, 150);
  });
}
