import { create } from 'zustand'
import type { TranslationKey, TranslationMessage } from '../../i18n/index.js'

/** parsing：读取并校验 ZIP 中央目录；importing：已开始解压写入，percent 为 0–100。 */
export type HistoryImportProgress =
  | { phase: 'parsing' }
  | { phase: 'importing'; percent: number }

/**
 * 设置页单元格下方的状态文案：成功为普通文本，失败标红；
 * `reason` 是失败原因的文案 key，展示时翻译后填入 `message` 参数。
 */
export type SettingStatus =
  | (TranslationMessage & { error?: boolean; reason?: TranslationKey })
  | null

type HistoryImportState = {
  progress: HistoryImportProgress | null
  status: SettingStatus
}

/**
 * 导入进度与结果放进全局 store，而不是设置页的组件 state：
 * 关闭设置弹窗后任务仍在跑，重新打开时进度和成功/失败结果都还在。
 */
export const useHistoryImportState = create<HistoryImportState>(() => ({
  progress: null,
  status: null,
}))

export const setHistoryImportProgress = (progress: HistoryImportProgress | null) =>
  useHistoryImportState.setState({ progress })

export const setHistoryImportStatus = (status: SettingStatus) =>
  useHistoryImportState.setState({ status })

/** 兼容原有只读进度的调用方（含 `useHistoryImportProgress.getState()`） */
export const useHistoryImportProgress = useHistoryImportState