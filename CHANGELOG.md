# Changelog

All notable changes to this project will be documented in this file.

## [0.2.0] - 2027-01-02

### Fixed
- **彻底修复阅读器无法加载图片的 CORS 问题**：将 H@H 节点图片下载与 IndexedDB 持久化缓存迁移至具备 `host_permissions` 的 Background Service Worker 执行，完全绕过内容脚本跨域限制；同时增加原生 `<img>` 直连兜底机制，确保阅读绝不白屏。
- **彻底修复画廊详情页 (`/g/...`) UI 错位**：使用标准 CSS Grid (`grid-template-areas`) 重排 `div.gm`（封面、标题、元数据、标签区、操作栏），彻底清除原站脆弱的 `float` 与固定 `height` 溢出问题，并完整保留 `#gdt` 缩略图精灵图尺寸。

### Added
- **全新现代化主页与列表页布局重构 (`modern-list.js`)**：不再仅修改配色字体，而是将 Compact / Extended / Thumbnail / Minimal 全视图重构为现代响应式 3:4 漫画卡片墙，内置毛玻璃吸顶导航、大号中文联想搜索栏、快捷筛选芯片（只看中文/全彩/无修正/分类）、悬停「立即阅读」按钮、中文/已缓存角标、卡片密度切换与一键切回原版布局。
- **统一后台缓存统计与即时清理**：Popup 与 Options 直接读写 Service Worker 统一缓存库，默认缓存上限调优为 512MB 节省系统盘空间。

## [0.1.0] - 2027-01-01

### Added
- **Manifest V3 架构**：原生 ES Modules 零编译结构，支持 Edge 直接加载。
- **整本智能预缓存引擎**：双队列限流调度、慢节点 TTFB/低速熔断 + 原生 `nl` 自动换源、IndexedDB 本地持久化、LRU 容量淘汰、抢占式跳页优先调度、双层缓冲进度条。
- **沉浸式现代阅读器**：Shadow DOM 样式隔离、瀑布流连续滚动、单页与双页日漫 RTL 模式、匀速自动滚动与定时自动翻页、虚拟窗口内存回收与 `img.decode()` 预解码、一键导出 `.cbz`。
- **全面中文化**：界面静态汉化、内置高频标签词库、一键同步 EhTagTranslation 完整词库、搜索框中文联想补全。
- **现代 UI 与效率增强**：暗黑/浅色/暖纸三套主题、列表页无缝无限滚动、画廊详情页操作栏、本地阅读进度与历史记录、Popup 与 Options 设置中心。
