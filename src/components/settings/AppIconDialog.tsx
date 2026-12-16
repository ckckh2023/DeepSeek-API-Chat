import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { APP_ICON_PLUGIN, appIconOptions, applyAppIcon, readAppIconId } from '../../app/appIcons.js'
import { useTranslate } from '../../i18n/index.js'
import { setPluginConfig, useSettings } from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { usePresence } from '../base/usePresence.js'
import deepSeekImage from '../../../assets/icons/DeepSeek-icon.webp'
import gptImage from '../../../assets/icons/GPT-icon.webp'
import geminiImage from '../../../assets/icons/Gemini-icon.webp'
import doubaoImage from '../../../assets/icons/Doubao-icon.webp'
import styles from './Settings.module.css'

/** 预览图与图标 id 的对应关系；原生资源由 scripts/prepare-native.mjs 从同一批文件生成 */
const images: Record<string, string> = {
  deepseek: deepSeekImage,
  gpt: gptImage,
  gemini: geminiImage,
  doubao: doubaoImage,
}

/**
 * 卡通应用图标选择弹窗：点选只更新草稿，「确定」才保存并通知原生切换；
 * 「取消」或关闭弹窗不影响当前图标。插件关着时只保存选择，开启后生效。
 */
export const AppIconDialog = ({
  open,
  title,
  onClose,
}: {
  open: boolean
  title: string
  onClose: () => void
}) => {
  const t = useTranslate()
  const { mounted, visible } = usePresence(open)
  const state = useSettings((settings) => settings.pluginSettings[APP_ICON_PLUGIN])
  const selected = readAppIconId(state?.config)
  const [draft, setDraft] = useState(selected)
  useEffect(() => {
    if (open) {
      setDraft(selected)
    }
  }, [open, selected])
  if (!mounted) {
    return null
  }
  return (
    <Modal
      title={title}
      className={styles.pluginDialog}
      mainClassName={styles.pluginDialogMain}
      state={visible ? 'open' : 'closed'}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" size="m" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            size="m"
            onClick={() => {
              setPluginConfig(APP_ICON_PLUGIN, { icon: draft })
              if (state?.enabled === true) {
                applyAppIcon(draft)
              }
              onClose()
            }}
          >
            {t('confirm')}
          </Button>
        </>
      }
    >
      <div className={styles.appIconGrid}>
        {appIconOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            className={clsx(styles.appIconOption, draft === option.id && styles.appIconSelected)}
            aria-pressed={draft === option.id}
            onClick={() => setDraft(option.id)}
          >
            <img className={styles.appIconImage} src={images[option.id]} alt={option.name} />
            <span className={styles.appIconName}>{option.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
