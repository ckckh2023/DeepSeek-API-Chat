import { isTauri } from './platform.js'

/**
 * 桌面 Tauri：屏蔽 WebView 默认右键菜单（复制、检查、重新加载等），
 * 但聊天类文字——消息正文 / 思考内容（`.ds-markdown`）、代码块、用户消息气泡——
 * 以及输入框与可编辑区域放行，保证正文可正常右键复制、输入框可右键粘贴。
 *
 * 只在桌面客户端生效，浏览器网页版保留系统默认右键。
 */
const ALLOW_CONTEXT_MENU =
  'input, textarea, [contenteditable]:not([contenteditable="false"]), .ds-markdown, .md-code-block, [data-allow-context-menu]'

export const setupDesktopContextMenu = () => {
  if (!isTauri()) {
    return
  }
  document.addEventListener('contextmenu', (event) => {
    const target = event.target
    if (target instanceof Element && target.closest(ALLOW_CONTEXT_MENU)) {
      return
    }
    event.preventDefault()
  })
}