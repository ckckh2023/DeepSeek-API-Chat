import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import clsx from 'clsx'
import { isWindowsTauri } from '../../app/platform.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './WindowFrameControls.module.css'

/**
 * Windows 无边框窗口：把「最小化 / 最大化(还原) / 关闭」直接叠在界面右上角，
 * 并在界面顶部铺一条透明拖拽带负责拖动窗口（拖动 / 双击最大化 / 贴边吸附都由系统处理）。
 * 挂在 <main> 内，绝对定位到主内容区（即窗口右侧）的顶部与右上角，界面本身不下移。
 * 阴影与最小化、最大化动画仍由 DWM 绘制（窗口配置 decorations:false + shadow:true）。
 * 仅在 Windows 桌面版渲染。
 */

const MinimizeIcon = () => (
  <svg viewBox="0 0 10 10" aria-hidden="true">
    <path d="M0 5h10" stroke="currentColor" strokeWidth={1} />
  </svg>
)

const MaximizeIcon = () => (
  <svg viewBox="0 0 10 10" aria-hidden="true">
    <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth={1} />
  </svg>
)

const RestoreIcon = () => (
  <svg viewBox="0 0 10 10" aria-hidden="true">
    <rect x="0.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth={1} />
    <path d="M2.5 2.5V0.5H9.5V7.5H7.5" fill="none" stroke="currentColor" strokeWidth={1} />
  </svg>
)

const CloseIcon = () => (
  <svg viewBox="0 0 10 10" aria-hidden="true">
    <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" strokeWidth={1} />
  </svg>
)

export const WindowFrameControls = () => {
  const t = useTranslate()
  const appWindow = getCurrentWindow()
  const [maximized, setMaximized] = useState(false)
  // 右键拖拽区弹系统窗口菜单：仅 Windows 有（Linux 走 compositor，无对应实现，返回空操作）
  const showNativeMenu = isWindowsTauri()

  useEffect(() => {
    // 订阅用的是本组件的窗口实例；放在 effect 内，避免把每次渲染的引用当依赖
    const appWindow = getCurrentWindow()
    let active = true
    let unlisten: (() => void) | undefined
    const sync = () => {
      void appWindow.isMaximized().then((value) => {
        if (active) {
          setMaximized(value)
        }
      })
    }
    sync()
    // 最大化 / 还原、拖拽贴边都会触发窗口尺寸变化，据此同步按钮图标
    void appWindow.onResized(sync).then((off) => {
      if (active) {
        unlisten = off
      } else {
        off()
      }
    })
    return () => {
      active = false
      unlisten?.()
    }
  }, [])

  return (
    <>
      {/* 顶部透明拖拽带：覆盖界面最上方一条，负责拖动窗口；交互元素（如模式切换）z-index 更高可正常点击 */}
      <div
        className={styles.dragRegion}
        data-tauri-drag-region
        onContextMenu={
          showNativeMenu
            ? (e) => {
                e.preventDefault()
                void invoke('show_window_menu').catch(() => {})
              }
            : undefined
        }
      />
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.control}
          aria-label={t('windowMinimize')}
          onClick={() => void appWindow.minimize()}
        >
          <MinimizeIcon />
        </button>
        <button
          type="button"
          className={styles.control}
          aria-label={maximized ? t('windowRestore') : t('windowMaximize')}
          onClick={() => void appWindow.toggleMaximize()}
        >
          {maximized ? <RestoreIcon /> : <MaximizeIcon />}
        </button>
        <button
          type="button"
          className={clsx(styles.control, styles.close)}
          aria-label={t('close')}
          onClick={() => void appWindow.close()}
        >
          <CloseIcon />
        </button>
      </div>
    </>
  )
}