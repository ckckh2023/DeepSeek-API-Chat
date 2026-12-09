import { isCapacitor } from './platform.js'

/**
 * 原生 App（安卓 / iOS）：给 <html> 打上 data-capacitor 标记，配合 global.css
 * 默认禁止界面文本选择，避免双击 / 长按误触弹出系统复制手柄。仅消息正文、代码块
 * 与输入框放行；网页版与桌面端不加标记，保持浏览器默认行为。
 */
export const setupNativeSelection = () => {
  if (!isCapacitor()) {
    return
  }
  document.documentElement.dataset.capacitor = ''
}