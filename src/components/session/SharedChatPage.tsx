import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { ShareError } from '../../services/chat/share/errors.js'
import { readSharedChat } from '../../services/chat/share/index.js'
import type { Session } from '../../services/chat/types.js'
import { useSettings } from '../../services/settings.js'
import { REPOSITORY } from '../../services/update.js'
import { Button } from '../base/Button.js'
import buttonStyles from '../base/Button.module.css'
import { Toast } from '../base/Toast.js'
import { MessageList } from '../messages/MessageList.js'
import { SearchPanel } from '../search/SearchPanel.js'
import sessionStyles from './SessionView.module.css'
import styles from './SharedChatPage.module.css'

type PageState =
  | { status: 'loading' }
  | { status: 'ready'; chat: Session }
  | { status: 'error'; key: TranslationKey }

/** 用应用内的消息列表阅读共享快照，导入由访问者确认。 */
export const SharedChatPage = ({ origin, code }: { origin: string; code: string }) => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const [state, setState] = useState<PageState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const title =
    state.status === 'ready'
      ? state.chat.title.trim() || t('untitledChat')
      : t('sharedChatPageTitle')

  useEffect(() => {
    document.documentElement.lang = locale
    document.title = `${title} · DeepSeek API Chat`
  }, [locale, title])

  useEffect(() => {
    let cancelled = false
    void readSharedChat(origin, code).then(
      (chat) => {
        if (!cancelled) {
          setState({ status: 'ready', chat })
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            key: error instanceof ShareError ? error.key : 'shareImportNetworkFailed',
          })
        }
      }
    )
    return () => {
      cancelled = true
    }
  }, [origin, code, attempt])

  return (
    <div className={sessionStyles.view}>
      <header className={clsx(sessionStyles.header, styles.header)}>
        <a className={styles.brand} href="/">
          <img src="/favicon.svg" alt="" width="24" height="24" />
          <span>DeepSeek API Chat</span>
        </a>
        <h1 className={styles.title} title={title}>
          {title}
        </h1>
        <div className={styles.actions}>
          {state.status === 'ready' ? (
            <a
              className={clsx(buttonStyles.button, buttonStyles.outlined, buttonStyles.m, styles.action)}
              href={`/?share=${code}`}
            >
              {t('sharedChatImportAction')}
            </a>
          ) : null}
          <a
            className={clsx(buttonStyles.button, buttonStyles.primary, buttonStyles.m, styles.action)}
            href={`https://github.com/${REPOSITORY}/releases`}
            target="_blank"
            rel="noreferrer"
          >
            {t('sharedChatDownloadApp')}
          </a>
        </div>
      </header>
      <main className={styles.main}>
        {state.status === 'loading' ? (
          <p className={styles.status} role="status">
            {t('sharedChatLoading')}
          </p>
        ) : state.status === 'error' ? (
          <div className={styles.status}>
            <p role="alert">{t(state.key)}</p>
            {state.key === 'shareImportNetworkFailed' ? (
              <Button
                variant="outlined"
                size="m"
                onClick={() => {
                  setState({ status: 'loading' })
                  setAttempt((value) => value + 1)
                }}
              >
                {t('retry')}
              </Button>
            ) : null}
          </div>
        ) : (
          <MessageList session={state.chat} streaming={false} readOnly />
        )}
      </main>
      <SearchPanel />
      <Toast />
    </div>
  )
}
