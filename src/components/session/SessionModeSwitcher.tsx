import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { setChatMode, useChatMode, type ChatMode } from '../../services/chatMode.js'
import { IconDiamondOutline16, IconLightningOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import styles from './SessionModeSwitcher.module.css'

/** 单击切换的目标模式 */
export const nextChatMode = (mode: ChatMode): ChatMode => (mode === 'pro' ? 'flash' : 'pro')

/** 切换结果对应的提示文案 */
export const chatModeSwitchedKey = (mode: ChatMode): TranslationKey =>
  mode === 'pro' ? 'chatModeSwitchedPro' : 'chatModeSwitchedFlash'

/** 对话标题右侧的模式按钮：单击在快速 / 专家之间直接切换，并提示切换结果。 */
export const SessionModeSwitcher = () => {
  const t = useTranslate()
  const mode = useChatMode((state) => state.mode)
  const isPro = mode === 'pro'

  const toggle = () => {
    const next = nextChatMode(mode)
    setChatMode(next)
    showToast({ key: chatModeSwitchedKey(next) })
  }

  return (
    <div className={styles.anchor}>
      <button
        type="button"
        className={styles.pill}
        title={t(isPro ? 'chatModePro' : 'chatModeFlash')}
        onClick={toggle}
      >
        {isPro ? <IconDiamondOutline16 filled /> : <IconLightningOutline16 filled />}
        {t(isPro ? 'chatModePro' : 'chatModeFlash')}
      </button>
    </div>
  )
}