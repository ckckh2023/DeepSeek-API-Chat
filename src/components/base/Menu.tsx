import clsx from 'clsx'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { useAnchoredPosition, useDismiss, type Side } from './anchored.js'
import { usePresence } from './usePresence.js'
import styles from './Menu.module.css'

export type MenuOption = {
  key: string
  label: string
  icon: ReactNode
  danger?: boolean
  onSelect: () => void
}

/**
 * 把选项渲染成挂在 body 上的浮层。可见性与位置由外层算好后传入，
 * 自我触发菜单（Menu）与受控菜单（ContextMenu）共用同一套渲染与动画。
 */
export const MenuPanel = ({
  floatingRef,
  options,
  visible,
  side,
  style,
  onSelect,
}: {
  floatingRef: Ref<HTMLDivElement>
  options: MenuOption[]
  visible: boolean
  side: Side
  style: CSSProperties
  onSelect: (option: MenuOption) => void
}) =>
  createPortal(
    <div
      ref={floatingRef}
      className={styles.menu}
      data-state={visible ? 'open' : 'closed'}
      data-side={side}
      style={style}
      role="menu"
      // 长按 / 右键菜单渲染在列表项内部，阻止交互冒泡到列表项，避免误触发选中或长按
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      {options.map((option) => (
        <div
          key={option.key}
          role="menuitem"
          className={clsx(styles.option, option.danger && styles.danger)}
          onClick={() => onSelect(option)}
        >
          <span className={styles.icon}>{option.icon}</span>
          {option.label}
        </div>
      ))}
    </div>,
    document.body
  )

/** 点击触发，向下展开；点外部或 Esc 关闭 */
export const Menu = ({
  options,
  children,
  onOpenChange,
}: {
  options: MenuOption[]
  children: (props: { open: boolean; toggle: () => void }) => ReactNode
  /** 菜单开合变化通知，供触发元素在菜单打开期间保持高亮 */
  onOpenChange?: (open: boolean) => void
}) => {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    onOpenChange?.(open)
  }, [open, onOpenChange])
  const close = () => setOpen(false)
  // 左侧对齐并再左移 5px，让菜单文字与触发元素图标对齐
  const { anchorRef, floatingRef, position, side } = useAnchoredPosition<
    HTMLSpanElement,
    HTMLDivElement
  >(open, { align: 'start', alignOffset: -5, offset: 4 })
  useDismiss(open, [anchorRef, floatingRef], close)
  const { mounted, visible } = usePresence(open)
  // 收起动画期间沿用最后的位置，避免菜单一边淡出一边跑回视口左上角
  const lastPosition = useRef(position)
  if (position) {
    lastPosition.current = position
  }

  return (
    <>
      <span ref={anchorRef} className={styles.anchor}>
        {children({ open, toggle: () => setOpen((value) => !value) })}
      </span>
      {mounted ? (
        <MenuPanel
          floatingRef={floatingRef}
          options={options}
          visible={visible}
          side={side}
          style={lastPosition.current ?? { top: 0, left: 0, visibility: 'hidden' }}
          onSelect={(option) => {
            setOpen(false)
            option.onSelect()
          }}
        />
      ) : null}
    </>
  )
}
