import { Capacitor } from '@capacitor/core'

/** 桌面端 Tauri：WebView 里注入 __TAURI_INTERNALS__，<a download> 会被静默写进下载目录且没有下载栏 */
export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/**
 * Windows 桌面版 Tauri：窗口以无边框方式创建（decorations:false），
 * 由前端在界面右上角渲染最小化 / 最大化 / 关闭按钮（WindowFrameControls）。
 */
export const isWindowsTauri = () =>
  isTauri() && typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)

/**
 * Linux 桌面版 Tauri（GNOME / KDE）：同样以无边框方式创建窗口，复用右上角三按钮与顶部拖拽带。
 * 注意排除 Android —— 安卓 WebView 的 UA 里也带 "Linux"。
 */
export const isLinuxTauri = () =>
  isTauri() &&
  typeof navigator !== 'undefined' &&
  /Linux/i.test(navigator.userAgent) &&
  !/Android/i.test(navigator.userAgent)

/**
 * macOS 桌面版 Tauri：窗口用 titleBarStyle Overlay 创建（红绿灯浮在左上、内容铺满），
 * 顶部约 28px 是系统标题栏拖拽区，由 setupMacTitlebar 打 data-mac-tauri 标记让内容让位。
 */
export const isMacTauri = () =>
  isTauri() && typeof navigator !== 'undefined' && /Macintosh/i.test(navigator.userAgent)

/**
 * Capacitor 原生 App（安卓 / iOS）。
 * 注意：@capacitor/core 的 web runtime 也会注入 window.Capacitor，
 * 只判断 'Capacitor' in window 会把 pnpm dev 的网页版误判成 App，
 * 进而走进原生导出/分享分支（navigator.share 在异步回调里会因缺少用户手势失败）。
 */
export const isCapacitor = () =>
  typeof window !== 'undefined' &&
  'Capacitor' in window &&
  Capacitor.getPlatform() !== 'web'

/**
 * 安卓 App。只有这一端需要自定义的「拍照 / 相册 / 文件」面板：
 * iOS 的 <input type="file"> 本身就会弹系统三菜单，网页版和桌面端直接选文件。
 */
export const isAndroidApp = () => isCapacitor() && Capacitor.getPlatform() === 'android'

/**
 * 移动设备（会弹软键盘的端）：手机 / 平板 UA 或安卓 / iOS 原生 App。
 * 桌面浏览器与 Tauri 桌面（Windows / Linux / macOS）返回 false。
 * 消息列表等按端分档的懒加载用它选窗口大小：移动端小窗口控键盘重排与 WebView 内存，
 * 桌面端性能强且无输入法场景，用大窗口保阅读体验。
 */
export const isMobileDevice = () =>
  isAndroidApp() ||
  isIOSApp() ||
  (typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))

/** iOS App：备选桌面图标通过 WKScriptMessageHandler 切到原生 setAlternateIconName */
export const isIOSApp = () => isCapacitor() && Capacitor.getPlatform() === 'ios'

/**
 * 普通浏览器（网页版）。
 * 原生 WebView 打开 blob: 链接会白屏甚至卡死（Tauri 新建窗口失败、安卓把主页面导航过去回不来），
 * 这类能力只对网页版开放。
 */
export const isWebApp = () => !isTauri() && !isCapacitor()
