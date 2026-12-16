/**
 * 插件：卡通应用图标（app-icon）。
 *
 * 这是一个「只有设置项、没有提示词」的插件：开关与选中的图标存在 pluginSettings 里，
 * 真正切换桌面图标的是宿主（设置页调用原生桥），插件自身不碰 DOM、不碰原生。
 * apply 永远返回 undefined，开启它不会改变任何请求内容。
 */
import type { PromptPlugin } from '../types.js'

export const appIconPlugin: PromptPlugin = {
  name: 'app-icon',
  order: 1000,
  ui: {
    labelKey: 'pluginAppIconLabel',
    descriptionKey: 'pluginAppIconDescription',
    // 图标选择走宿主弹窗，不是正文编辑：不加 editable（那个字段专指 config.text）
    editor: 'icons',
  },
  apply: () => undefined,
}
