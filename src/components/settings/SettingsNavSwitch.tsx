import clsx from 'clsx'
import type { ReactNode } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import type { SettingsSection } from './settingsDialogState.js'
import styles from './SettingsNavSwitch.module.css'

export type SettingsNavItem = {
  value: SettingsSection
  label: TranslationKey
  icon: ReactNode
}

/**
 * 移动端设置页顶部的分组滑块：通用设置 / 数据管理 / 插件管理。
 * 只响应点击切换，不接管横向拖动手势；指示块由 CSS 的 left 过渡平滑滑到选中档。
 */
export const SettingsNavSwitch = ({
  items,
  value,
  onChange,
}: {
  items: SettingsNavItem[]
  value: SettingsSection
  onChange: (value: SettingsSection) => void
}) => {
  const t = useTranslate()
  const index = Math.max(
    0,
    items.findIndex((item) => item.value === value)
  )
  return (
    <div className={styles.navSwitcher} role="tablist">
      <span className={styles.indicator} data-index={index} aria-hidden="true" />
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          className={clsx(styles.option, value === item.value && styles.selected)}
          onClick={() => {
            if (item.value !== value) {
              onChange(item.value)
            }
          }}
        >
          <span className={styles.icon}>{item.icon}</span>
          <span className={styles.label}>{t(item.label)}</span>
        </button>
      ))}
    </div>
  )
}