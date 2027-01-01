// Content Script Entry Loader (Manifest V3 ES Module bridge)
(async () => {
  try {
    const entryUrl = chrome.runtime.getURL('src/content/main.js');
    await import(entryUrl);
  } catch (error) {
    console.error('[EH Modern Reader] 启动内容脚本失败:', error);
  }
})();
