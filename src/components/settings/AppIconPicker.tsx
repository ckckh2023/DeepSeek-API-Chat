import clsx from 'clsx'
import { APP_ICON_PLUGIN, appIconOptions, applyAppIcon, readAppIconId } from '../../app/appIcons.js'
import { setPluginConfig, useSettings } from '../../services/settings.js'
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
 * 卡通应用图标的行内选择器：点选即写入插件 config 并通知原生切换，
 * 不需要「保存」按钮——和插件开关一样即时生效。
 */
export const AppIconPicker = () => {
  const state = useSettings((settings) => settings.pluginSettings[APP_ICON_PLUGIN])
  const selected = readAppIconId(state?.config)
  return (
    <div className={styles.appIconGrid}>
      {appIconOptions.map((option) => (
        <button
          key={option.id}
          type="button"
          className={clsx(styles.appIconOption, selected === option.id && styles.appIconSelected)}
          aria-pressed={selected === option.id}
          onClick={() => {
            setPluginConfig(APP_ICON_PLUGIN, { icon: option.id })
            applyAppIcon(option.id)
          }}
        >
          <img className={styles.appIconImage} src={images[option.id]} alt={option.name} />
          <span className={styles.appIconName}>{option.name}</span>
        </button>
      ))}
    </div>
  )
}
