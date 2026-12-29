import { isMacTauri } from './platform.js'

/**
 * macOS 桌面版 Tauri：窗口以 titleBarStyle Overlay 创建（红绿灯浮在左上、内容铺满窗口），
 * 顶部约 28px 是系统标题栏（可拖动窗口）。给 <html> 打 data-mac-tauri 标记并设
 * --safe-top: 28px，让 Sider / 会话头等顶部组件像平板安全区一样给标题栏让位。
 */
export const setupMacTitlebar = () => {
  if (!isMacTauri()) {
    return
  }
  document.documentElement.setAttribute('data-mac-tauri', '')
  document.documentElement.style.setProperty('--safe-top', '28px')
}