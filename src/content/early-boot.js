// 在 document_start（首帧绘制前）同步注入主题与防闪烁标记，彻底消除原始老旧页面一闪而过的现象
(() => {
  try {
    const raw = localStorage.getItem('ehmr_boot_state');
    const state = raw
      ? JSON.parse(raw)
      : { enabled: true, enableTheme: true, themeMode: 'dark', enableModernLayout: true };

    if (!state.enabled) return;

    const root = document.documentElement;
    if (state.enableTheme) {
      root.dataset.ehmrTheme = state.themeMode || 'dark';
    }

    const path = location.pathname;
    const isList =
      path === '/' ||
      /^\/(doujinshi|manga|artistcg|gamecg|western|non-h|imageset|cosplay|asianporn|misc|watched|popular|favorites\.php|tag\/|uploader\/)/.test(
        path
      );

    if (isList && state.enableModernLayout) {
      root.classList.add('ehmr-modern-list-active', 'ehmr-booting');
      // 兜底保护：若页面为空列表或脚本异常，1.8 秒后自动解除遮罩，绝不白屏
      setTimeout(() => {
        if (!document.getElementById('ehmr-modern-shell')) {
          root.classList.remove('ehmr-modern-list-active', 'ehmr-booting');
        } else {
          root.classList.remove('ehmr-booting');
        }
      }, 1800);
    }
  } catch {
    // 忽略异常
  }
})();
