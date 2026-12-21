import { translate, type TranslationKey } from '../../../i18n/index.js'

/** 导入导出失败的原因，key 对应界面提示文案。 */
export class BackupError extends Error {
  constructor(readonly key: TranslationKey) {
    super(translate(key))
    this.name = 'BackupError'
  }
}

export const fail = (key: TranslationKey): never => {
  throw new BackupError(key)
}
/** IndexedDB 空间不足在部分 WebView 里是 DOMException，部分会被包装成普通 Error。 */
const isQuotaError = (error: unknown) => {
  if (error instanceof DOMException) {
    return (
      error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      error.name === 'QUOTA_EXCEEDED_ERR'
    )
  }
  return error instanceof Error && /quota/i.test(error.message)
}

/**
 * 导入失败时可展示给用户的原因：备份自身的问题沿用 BackupError 的 key，
 * 空间不足单独归一类；返回 null 表示无法归类，由调用方回落到通用文案。
 */
export const backupErrorReason = (error: unknown): TranslationKey | null => {
  if (error instanceof BackupError) {
    return error.key
  }
  return isQuotaError(error) ? 'historyImportQuotaExceeded' : null
}
