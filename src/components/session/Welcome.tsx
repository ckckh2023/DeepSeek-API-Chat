import { useState } from 'react'
import { isChristmasSeason } from '../../app/christmas.js'
import { isSpringFestivalSeason } from '../../app/springFestival.js'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useChatMode } from '../../services/chatMode.js'
import { useSettings } from '../../services/settings.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MobileHeader } from './MobileHeader.js'
import { ModeSwitch } from './ModeSwitch.js'
import styles from './Welcome.module.css'

const GREETING_KEYS: TranslationKey[] = [
  'welcomeMessageChat250808',
  'welcomeMessageHelloCanHelp',
  'welcomeMessageWelcomeBackWhere',
  'welcomeMessageHelloAnything',
  'welcomeMessageHiChat',
  'welcomeMessageHelloStart',
  'welcomeMessageWelcomeBackReady',
]

const pickGreeting = (): TranslationKey =>
  GREETING_KEYS[Math.floor(Math.random() * GREETING_KEYS.length)] ?? 'welcomeMessageChat250808'

/** 新对话：问候语 + 输入框。桌面端居中；移动端输入框吸底 */
export const Welcome = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const chatMode = useChatMode((state) => state.mode)
  const defaultThemeOnly = useSettings((state) => state.defaultThemeOnly)
  const [greeting] = useState(pickGreeting)
  // 节日装饰：圣诞期一棵圣诞树，春节期一个倒福字，均与文字同处一行居中；「始终使用默认主题」时关闭
  const christmas = !defaultThemeOnly && isChristmasSeason()
  const springFestival = !defaultThemeOnly && isSpringFestivalSeason()
  return (
    <div className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={styles.welcome}>
        <div className={styles.intro}>
          <div className={styles.greeting}>
            {christmas ? (
              <span className={styles.greetingTree} aria-hidden="true">
                🎄
              </span>
            ) : null}
            {springFestival ? (
              <span className={styles.greetingFu} aria-hidden="true">
                <span className={styles.greetingFuChar}>福</span>
              </span>
            ) : null}
            <span>{t(greeting)}</span>
          </div>
          <ModeSwitch
            hint={t(chatMode === 'pro' ? 'chatModeProHint' : 'chatModeFlashHint')}
          />
        </div>
        <div className={styles.inputSlot}>
          <ChatInput sessionId={null} />
        </div>
        {isMobile ? <div className={styles.caveat}>{t('contentCaveat')}</div> : null}
      </div>
    </div>
  )
}