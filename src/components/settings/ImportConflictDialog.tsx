import { useRef } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { resolveImportConflict, useChatStore } from '../../services/chat/store.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { usePresence } from '../base/usePresence.js'
import styles from './Settings.module.css'

/**
 * 追加导入遇到重复会话 ID 时的一次性确认：必须选择「全部覆盖」或「全部跳过」，
 * 复用导入确认弹窗的样式；不提供关闭按钮，点遮罩也不关闭。
 * 用 usePresence 驱动进出场，选择后播放退场动画。
 */
export const ImportConflictDialog = () => {
  const t = useTranslate()
  const conflict = useChatStore((state) => state.importConflict)
  const { mounted, visible } = usePresence(Boolean(conflict))
  // 退场动画期间 store 已清空，缓存最后一次的冲突数量用于渲染。
  const last = useRef(conflict)
  if (conflict) {
    last.current = conflict
  }
  const shown = conflict ?? last.current
  if (!mounted || !shown) {
    return null
  }
  return (
    <Modal
      title={t('historyImportConflictTitle')}
      className={styles.importConfirm}
      state={visible ? 'open' : 'closed'}
      dismissible={false}
      onClose={() => resolveImportConflict('skip')}
      footer={
        <>
          <Button variant="outlined" size="m" onClick={() => resolveImportConflict('skip')}>
            {t('historyImportConflictSkipAll')}
          </Button>
          <Button
            variant="dangerOutlined"
            size="m"
            onClick={() => resolveImportConflict('overwrite')}
          >
            {t('historyImportConflictOverwriteAll')}
          </Button>
        </>
      }
    >
      <div className={styles.importConfirmText}>
        {t('historyImportConflictDescription', { count: shown.count })}
      </div>
    </Modal>
  )
}