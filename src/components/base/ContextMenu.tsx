import { useEffect, useRef, type RefObject } from 'react'
import { pushBackHandler } from '../../app/backStack.js'
import { useAnchoredPosition, useDismiss } from './anchored.js'
import { usePresence } from './usePresence.js'
import { MenuPanel, type MenuOption } from './Menu.js'

/**
 * 受控浮动菜单：由外部事件（长按 / 右键）打开，锚定到传入的元素。
 *
 * 上下方向沿用 useAnchoredPosition 的翻面逻辑：屏幕下方放不下时自动向上展开。
 * 长按本身有数百毫秒的等待，菜单在判定通过后才挂载；挂载首帧先隐藏、用
 * offsetWidth / offsetHeight 测尺寸定位（不受入场 scale 影响），再用
 * usePresence 的双 rAF 播放入场动画，因此看不到测量过程、不会回弹。
 */
export const ContextMenu = ({
  open,
  onClose,
  anchorRef,
  options,
  alignOffset = 0,
}: {
  open: boolean
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
  options: MenuOption[]
  /** 相对锚点左边缘的水平偏移（长按 / 右键点相对行的 x），让菜单横向落在长按位置 */
  alignOffset?: number
}) => {
  const { floatingRef, position, side } = useAnchoredPosition<HTMLElement, HTMLDivElement>(open, {
    anchorRef,
    align: 'start',
    alignOffset,
    offset: 4,
  })
  // 点浮层以外关闭（锚点即列表项本身，点它会顺带关闭再走正常的点击选中）
  useDismiss(open, [floatingRef], onClose)
  const { mounted, visible } = usePresence(open)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!mounted) {
      return
    }
    // 安卓返回键先关菜单；退出动画期间继续拦截，避免把下面的抽屉 / 设置一起关掉
    return pushBackHandler(() => onCloseRef.current())
  }, [mounted])
  // 收起动画期间沿用最后的位置，避免菜单一边淡出一边跑回视口左上角
  const lastPosition = useRef(position)
  if (position) {
    lastPosition.current = position
  }

  return mounted ? (
    <MenuPanel
      floatingRef={floatingRef}
      options={options}
      visible={visible}
      side={side}
      style={lastPosition.current ?? { top: 0, left: 0, visibility: 'hidden' }}
      onSelect={(option) => {
        onClose()
        option.onSelect()
      }}
    />
  ) : null
}