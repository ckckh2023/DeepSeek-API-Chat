import clsx from 'clsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'

import { useTranslate } from '../../i18n/index.js'
import type { Session } from '../../services/chat/types.js'
import { IconArrowDownOutline16 } from '../base/icons.js'
import { Tooltip } from '../base/Tooltip.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MessageList } from '../messages/MessageList.js'
import { MobileHeader } from './MobileHeader.js'
import { SessionModeSwitcher } from './SessionModeSwitcher.js'
import styles from './SessionView.module.css'

/** 会话页：标题栏（移动端为顶栏）+ 消息列表，输入框吸底 */
export const SessionView = ({
  session,
  streaming,
  siderCollapsed,
}: {
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const title = session.title || t('untitledChat')
  // 滑过倒数第二条消息后，在输入框上方滑入圆形「回到底部」按钮。
  const [showJump, setShowJump] = useState(false)
  const scrollToBottomRef = useRef<() => void>(() => {})
  const registerScrollToBottom = useCallback((jump: () => void) => {
    scrollToBottomRef.current = jump
  }, [])
  const handleJumpToBottom = useCallback(() => {
    scrollToBottomRef.current()
  }, [])

  // 切换会话时重置按钮显隐，避免沿用上一个会话的状态。
  useEffect(() => {
    setShowJump(false)
  }, [session.id])

  return (
    <div className={styles.view}>
      {isMobile ? (
        <MobileHeader title={title} extra={<SessionModeSwitcher />} />
      ) : (
        <div className={styles.header}>
          <div className={clsx(styles.title, siderCollapsed && styles.withCollapsedSider)}>
            {title}
          </div>
          <SessionModeSwitcher />
        </div>
      )}
      <MessageList
        key={session.id}
        session={session}
        streaming={streaming}
        onAwayChange={setShowJump}
        onScrollToBottomReady={registerScrollToBottom}
        footer={
          <div className={styles.inputContainer}>
            <Tooltip content={t('scrollToBottom')} placement="top">
              <button
                type="button"
                className={clsx(
                  styles.jumpButton,
                  showJump && styles.jumpButtonVisible,
                  streaming && styles.jumpButtonSpinning
                )}
                aria-label={t('scrollToBottom')}
                aria-hidden={!showJump}
                tabIndex={showJump ? 0 : -1}
                onClick={handleJumpToBottom}
              >
                <IconArrowDownOutline16 />
              </button>
            </Tooltip>
            <ChatInput sessionId={session.id} />
            <div className={styles.caveat}>{t('contentCaveat')}</div>
          </div>
        }
      />
    </div>
  )
}
