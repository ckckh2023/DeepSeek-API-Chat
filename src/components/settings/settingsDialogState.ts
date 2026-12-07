import { create } from 'zustand'
import { useSettings } from '../../services/settings.js'

/** 设置弹窗的分组：通用设置 / 数据管理 / 插件管理 */
export type SettingsSection = 'general' | 'data' | 'plugins'
export type ShareImportRequest = { link: string }

/** 设置弹窗：侧边栏底部、没有 API Key 时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialog = create(() => ({
  open: false,
  section: 'general' as SettingsSection,
  shareImport: null as ShareImportRequest | null,
}))

export const openSettings = (section: SettingsSection) =>
  useSettingsDialog.setState({ open: true, section, shareImport: null })

export const openShareImport = (shareLink: string) =>
  useSettingsDialog.setState({ open: true, section: 'data', shareImport: { link: shareLink } })

export const closeSettings = () => useSettingsDialog.setState({ open: false, shareImport: null })

/** 没有 API Key 时打开设置并选中 API Key 所在的「数据管理」，返回是否已有 Key */
export const ensureApiKey = () => {
  if (useSettings.getState().apiKey) {
    return true
  }
  openSettings('data')
  return false
}
