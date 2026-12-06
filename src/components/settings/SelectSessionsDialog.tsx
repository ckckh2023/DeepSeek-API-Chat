import { useEffect, useMemo, useRef, useState } from 'react'
import { pushBackHandler } from '../../app/backStack.js'
import { useTranslate } from '../../i18n/index.js'
import type { SessionIndexEntry } from '../../services/chat/history/format.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { SessionItem } from '../sider/SessionItem.js'
import styles from './SelectSessionsDialog.module.css'

/** 归档 index 条目转成勾选列表需要的摘要；缺失标题按「新对话」显示。 */
const toSummary = (entry: SessionIndexEntry): SessionSummary => ({
  id: entry.id,
  title: entry.title ?? '',
  createdAt: Date.parse(entry.inserted_at),
  updatedAt: Date.parse(entry.updated_at),
})

const noop = () => {}

/**
 * 解析归档后勾选要恢复的对话：复用侧栏的多选列表项（带选择圈），
 * 默认全选，确认后只覆盖导入勾选的会话。
 */
export const SelectSessionsDialog = ({
  entries,
  onCancel,
  onConfirm,
}: {
  entries: SessionIndexEntry[]
  onCancel: () => void
  onConfirm: (selectedIds: ReadonlySet<string>) => void
}) => {
  const t = useTranslate()
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(entries.map((entry) => entry.id))
  )
  // 移动端返回键先关闭这个选择弹窗，而不是关掉下面的设置页。
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  useEffect(() => pushBackHandler(() => cancelRef.current()), [])
  // 与侧栏一致，按最近更新排序，用户更容易认出要恢复的对话。
  const summaries = useMemo(
    () => entries.map(toSummary).sort((a, b) => b.updatedAt - a.updatedAt),
    [entries]
  )
  const allSelected = selectedIds.size === entries.length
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
    setSelectedIds(allSelected ? new Set() : new Set(entries.map((entry) => entry.id)))

  return (
    <Modal
      title={t('historyImportSelectTitle')}
      className={styles.dialog}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outlined" size="m" onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button
            variant="dangerOutlined"
            size="m"
            disabled={selectedIds.size === 0}
            onClick={() => onConfirm(selectedIds)}
          >
            {t('historyImportSelectedAction', { count: selectedIds.size })}
          </Button>
        </>
      }
    >
      <p className={styles.hint}>{t('historyImportSelectHint')}</p>
      <div className={styles.toolbar}>
        <span className={styles.count}>
          {t('historyImportSelectCount', { count: selectedIds.size, total: entries.length })}
        </span>
        <button type="button" className={styles.toggleAll} onClick={toggleAll}>
          {t(allSelected ? 'historyImportSelectNone' : 'historyImportSelectAll')}
        </button>
      </div>
      {summaries.length === 0 ? (
        <p className={styles.empty}>{t('historyImportSelectEmpty')}</p>
      ) : (
        <div className={styles.list}>
          {summaries.map((session) => (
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