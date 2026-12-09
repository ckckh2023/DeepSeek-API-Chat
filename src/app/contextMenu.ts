import { isTauri } from './platform.js'

/**
 * 桌面 Tauri：屏蔽 WebView 默认右键菜单（复制、检查、重新加载等）。
 *
 * 只在桌面客户端生效，网页版浏览器保留系统默认右键；输入框与可编辑区域
 * 放行，让右键粘贴、拼写检查等原生能力照常可用。
 */
export const setupDesktopContextMenu = () => {
  if (!isTauri()) {
    return
  }
  document.addEventListener('contextmenu', (event) => {
    const target = event.target
    if (target instanceof Element) {
      if (target.closest('input, textarea')) {
        return
      }
      if (target instanceof HTMLElement && target.isContentEditable) {
        return
      }
    }
    event.preventDefault()
  })
}