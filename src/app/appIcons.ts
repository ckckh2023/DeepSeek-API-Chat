/**
 * 卡通应用图标：插件开关与选中项存 pluginSettings['app-icon']（config.icon）。
 * 安卓由 scripts/prepare-native.mjs 生成 activity-alias，iOS 由 prepare-ios.mjs
 * 生成 App Icon Set；两端共用这里的图标 id，新增图标时同步更新两份构建脚本。
 */
import { useSettings } from '../services/settings.js'

declare global {
  interface Window {
    /** iOS WKWebView 原生消息入口，由 AppDelegate 注册 appIcon / replyKeepAlive handler */
    webkit?: {
      messageHandlers?: {
        appIcon?: { postMessage: (icon: string) => void }
        /** 回复保活：start / finish */
        replyKeepAlive?: { postMessage: (body: string) => void }
      }
    }
  }
}

export const APP_ICON_PLUGIN = 'app-icon'

/** 关闭插件时恢复的默认图标（原生 manifest 里默认启用的 alias） */
export const DEFAULT_APP_ICON = 'default'

/** 可选图标；id 与原生 alias、assets/icons 文件名一一对应，新增图标要三处一起加 */
export const appIconOptions = [
  { id: 'deepseek', name: 'DeepSeek' },
  { id: 'gpt', name: 'ChatGPT' },
  { id: 'gemini', name: 'Gemini' },
  { id: 'doubao', name: '豆包' },
] as const

/** 开启插件但没选过图标时的默认项 */
const FALLBACK_ICON = 'deepseek'

/** 从插件 config 里读出合法图标 id；缺省或脏数据都回退到默认卡通图标 */
export const readAppIconId = (config: unknown): string => {
  const icon =
    config && typeof config === 'object' ? (config as { icon?: unknown }).icon : undefined
  return appIconOptions.some((option) => option.id === icon) ? (icon as string) : FALLBACK_ICON
}

/** 当前生效的选择：开关切换时用，避免开启瞬间和上次选中项不一致 */
export const readSelectedAppIcon = (): string =>
  readAppIconId(useSettings.getState().pluginSettings[APP_ICON_PLUGIN]?.config)

/** 通知安卓 / iOS 原生切换桌面图标；网页和桌面端没有原生桥，静默跳过 */
export const applyAppIcon = (icon: string) => {
  window.SystemBars?.setAppIcon?.(icon)
  window.webkit?.messageHandlers?.appIcon?.postMessage(icon)
}

/**
 * 启动时按本机插件设置校准一次桌面图标。
 * alias 的启用状态由系统持久化，正常不用管；这里兜底纠正
 * 「开关状态与系统组件状态不一致」的异常（例如切换过程中进程被杀）。
 */
export const syncAppIconWithNative = () => {
  const state = useSettings.getState().pluginSettings[APP_ICON_PLUGIN]
  applyAppIcon(state?.enabled === true ? readAppIconId(state.config) : DEFAULT_APP_ICON)
}
