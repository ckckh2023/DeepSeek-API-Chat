import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { pushBackHandler } from '../../app/backStack.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { ShareError } from '../../services/chat/share/errors.js'
import { publishSharedChat } from '../../services/chat/share/index.js'
import { loadSessionForShare, useChatStore } from '../../services/chat/store.js'
import type { Session } from '../../services/chat/types.js'
import { copyText } from '../../utils/clipboard.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { usePresence } from '../base/usePresence.js'
import styles from './ShareChatDialog.module.css'

type ShareTarget = { sessionId: string; messageId?: string }

const useShareDialog = create<{ target: ShareTarget | null; open: boolean }>(() => ({
  target: null,
  open: false,
}))

export const openShareChat = (sessionId: string, messageId?: string) => {
  useShareDialog.setState({ target: { sessionId, messageId }, open: true })
}

type ShareState =
  | { status: 'idle' }
  | { status: 'busy' }
  | { status: 'error'; key: TranslationKey }
  | { status: 'ready'; link: string; session: Session }

export const ShareChatDialog = () => {
  const { target, open } = useShareDialog()
  return target ? (
    <ShareChatContent
      key={JSON.stringify([target.sessionId, target.messageId])}
      target={target}
      open={open}
    />
  ) : null
}

const ShareChatContent = ({ target, open }: { target: ShareTarget; open: boolean }) => {
  const t = useTranslate()
  const { sessionId, messageId } = target
  const [state, setState] = useState<ShareState>({ status: 'idle' })
  const [copied, setCopied] = useState(false)
  const { mounted, visible } = usePresence(open)
  const busy = state.status === 'busy'
  const disabled = useChatStore(
    (chat) =>
      chat.importingHistory || (messageId === undefined && Object.hasOwn(chat.streaming, sessionId))
  )
  const close = () => {
    if (!busy) {
      useShareDialog.setState({ open: false })
    }
  }
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    if (!mounted) {
      return
    }
    return pushBackHandler(() => closeRef.current())
  }, [mounted])

  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = setTimeout(() => setCopied(false), 1000)
    return () => clearTimeout(timer)
  }, [copied])

  useEffect(() => {
    if (open) {
      const session = useChatStore.getState().sessionCache[sessionId]
      setState((prior) =>
        prior.status === 'ready' && prior.session === session ? prior : { status: 'idle' }
      )
      setCopied(false)
    }
  }, [open, sessionId])

  const publish = async () => {
    if (disabled || busy) {
      return
    }
    setState({ status: 'busy' })
    try {
      const session = await loadSessionForShare(sessionId)
      if (!session) {
        setState({ status: 'error', key: 'sharePublishLoadFailed' })
        return
      }
      setState({ status: 'ready', link: await publishSharedChat(session, messageId), session })
    } catch (cause) {
      setState({
        status: 'error',
        key: cause instanceof ShareError ? cause.key : 'sharePublishFailed',
      })
    }
  }

  const copyLink = async () => {
    if (state.status !== 'ready' || copied) {
      return
    }
    const ok = await copyText(state.link)
    if (ok) {
      setCopied(true)
    }
    showToast(ok ? { key: 'copied' } : { key: 'copyFailed', type: 'error' })
  }

  const ready = state.status === 'ready'
  const actionLabel = ready ? 'sharePublishCopy' : busy ? 'sharePublishBusy' : 'sharePublishAction'
  return mounted ? (
    <Modal
      title={t('sharePublishTitle')}
      state={visible ? 'open' : 'closed'}
      dismissible={!busy}
      onClose={close}
      footer={
        <>
          <Button variant="outlined" size="m" disabled={busy} onClick={close}>
            {t('close')}
          </Button>
          <Button
            size="m"
            disabled={busy || (!ready && disabled)}
            onClick={ready ? copyLink : publish}
          >
            {t(ready && copied ? 'copied' : actionLabel)}
          </Button>
        </>
      }
    >
      <p className={styles.description}>
        {t(
          ready
            ? 'sharePublishReady'
            : messageId === undefined
              ? 'sharePublishDescription'
              : 'sharePublishPartialDescription'
        )}
      </p>
      {ready ? <output className={styles.link}>{state.link}</output> : null}
      {state.status === 'error' ? (
        <p className={styles.error} role="alert">
          {t(state.key)}
        </p>
      ) : null}
    </Modal>
  ) : null
}
