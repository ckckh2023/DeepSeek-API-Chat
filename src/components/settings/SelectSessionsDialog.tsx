import { useEffect, useMemo, useRef, useState } from 'react'
import { pushBackHandler } from '../../app/backStack.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { SessionItem } from '../sider/SessionItem.js'
import styles from './SelectSessionsDialog.module.css'

type Mode = 'import' | 'export'

/** 导入与导出共用的选择弹窗，仅标题、说明、确认按钮文案与样式不同。 */
const COPY: Record<
  Mode,
  {
    title: TranslationKey
    hint: TranslationKey
    action: TranslationKey
    empty: TranslationKey
    variant: 'dangerOutlined' | 'outlined'
  }
> = {
  import: {
    title: 'historyImportSelectTitle',
    hint: 'historyImportSelectHint',
    action: 'historyImportSelectedAction',
    empty: 'historyImportSelectEmpty',
    variant: 'dangerOutlined',
  },
  export: {
    title: 'historyExportSelectTitle',
    hint: 'historyExportSelectHint',
    action: 'historyExportSelectedAction',
    empty: 'historyExportSelectEmpty',
    variant: 'outlined',
  },
}

const noop = () => {}

/**
 * 勾选要处理的对话：复用侧栏的多选列表项（带选择圈），默认全选。
 * 导入时勾选要恢复的会话（覆盖现有），导出时勾选要打包的会话。
 */
export const SelectSessionsDialog = ({
  sessions,
  mode,
  onCancel,
  onConfirm,
  onAppend,
}: {
  sessions: SessionSummary[]
  mode: Mode
  onCancel: () => void
  onConfirm: (selectedIds: ReadonlySet<string>) => void
  /** 仅导入模式：把选中会话追加进现有对话（不覆盖），传入后显示「追加选中」。 */
  onAppend?: (selectedIds: ReadonlySet<string>) => void
}) => {
  const t = useTranslate()
  const copy = COPY[mode]
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(sessions.map((session) => session.id))
  )
  // 移动端返回键先关闭这个选择弹窗，而不是关掉下面的设置页。
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  useEffect(() => pushBackHandler(() => cancelRef.current()), [])
  // 与侧栏一致，按最近更新排序，用户更容易认出要处理的对话。
  const sorted = useMemo(
    () => [...sessions].sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions]
  )
  const allSelected = sessions.length > 0 && selectedIds.size === sessions.length
  const toggle = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  const toggleAll = () =>
    setSelectedIds(allSelected ? new Set() : new Set(sessions.map((session) => session.id)))

  return (
    <Modal
      title={t(copy.title)}
      className={styles.dialog}
      onClose={onCancel}
      footer={
        <>
          <Button
            variant={copy.variant}
            size="m"
            disabled={selectedIds.size === 0}
            onClick={() => onConfirm(selectedIds)}
          >
            {t(copy.action, { count: selectedIds.size })}
          </Button>
          {mode === 'import' && onAppend ? (
            <Button
              variant="outlined"
              size="m"
              disabled={selectedIds.size === 0}
              onClick={() => onAppend(selectedIds)}
            >
              {t('historyAppendSelectedAction', { count: selectedIds.size })}
            </Button>
          ) : null}
          <Button variant="outlined" size="m" onClick={onCancel}>
            {t('close')}
          </Button>
        </>
      }
    >
      <p className={styles.hint}>{t(copy.hint)}</p>
      <div className={styles.toolbar}>
        <span className={styles.count}>
          {t('historyImportSelectCount', { count: selectedIds.size, total: sessions.length })}
        </span>
        <button type="button" className={styles.toggleAll} onClick={toggleAll}>
          {t(allSelected ? 'historyImportSelectNone' : 'historyImportSelectAll')}
        </button>
      </div>
      {sorted.length === 0 ? (
        <p className={styles.empty}>{t(copy.empty)}</p>
      ) : (
        <div className={styles.list}>
          {sorted.map((session) => (
            <SessionItem
              key={session.id}
              session={session}
              active={false}
              pinned={false}
              multi
              selected={selectedIds.has(session.id)}
              onDelete={noop}
              onToggleSelect={toggle}
            />
          ))}
        </div>
      )}
    </Modal>
  )
}