import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,

} from 'react'

/** 长按判定时长与允许的抖动距离，和深度思考长按保持一致 */
const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 8

/**
 * 长按（触摸 / 触控笔）或右键触发上下文菜单的共享逻辑，会话列表项与用户消息气泡复用。
 *
 * 返回：
 * - `anchorRef`：被长按的元素，供菜单做锚点定位
 * - `open` / `close`：菜单开关
 * - `offset`：长按点相对锚点左边缘的 x 偏移，让菜单横向落在按下的位置
 * - `pressed`：按下态（从按下到松手 / 开始滚动），供调用方加高亮，让用户看清按到了哪
 * - `triggerProps`：需要展开到触发元素上的指针 / 右键事件
 * - `consumeSuppressedClick`：调用方在 onClick 开头调用，长按 / 右键后吞掉那次补发的 click
 */
export const useLongPressContextMenu = <T extends HTMLElement>(enabled: boolean) => {
  const anchorRef = useRef<T>(null)
  const [open, setOpen] = useState(false)
  const [offset, setOffset] = useState(0)
  const [pressed, setPressed] = useState(false)
  const longPressTimer = useRef(0)
  const releaseTimer = useRef(0)
  const start = useRef({ x: 0, y: 0 })
  const suppressClick = useRef(false)

  useEffect(
    () => () => {
      window.clearTimeout(longPressTimer.current)
      window.clearTimeout(releaseTimer.current)
    },
    []
  )

  const clearLongPress = () => window.clearTimeout(longPressTimer.current)
  const releaseSuppressSoon = () => {
    window.clearTimeout(releaseTimer.current)
    releaseTimer.current = window.setTimeout(() => {
      suppressClick.current = false
    }, 400)
  }
  const openAt = (clientX: number) => {
    const rect = anchorRef.current?.getBoundingClientRect()
    setOffset(rect ? clientX - rect.left : 0)
    setOpen(true)
  }

  const triggerProps = {
    onPointerDown: (event: PointerEvent<T>) => {
      if (!enabled) {
        return
      }
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') {
        return
      }
      start.current = { x: event.clientX, y: event.clientY }
      clearLongPress()
      setPressed(true)
      longPressTimer.current = window.setTimeout(() => {
        // 抑制窗口在松手时才开始计时，长按再久也不会漏掉补发的那次 click
        suppressClick.current = true
        openAt(start.current.x)
      }, LONG_PRESS_MS)
    },
    onPointerMove: (event: PointerEvent<T>) => {
      if (!enabled) {
        return
      }
      if (
        Math.abs(event.clientX - start.current.x) > MOVE_TOLERANCE ||
        Math.abs(event.clientY - start.current.y) > MOVE_TOLERANCE
      ) {
        // 开始滚动就当作取消长按，同时撤掉高亮
        clearLongPress()
        setPressed(false)
      }
    },
    onPointerUp: () => {
      if (!enabled) {
        return
      }
      clearLongPress()
      setPressed(false)
      if (suppressClick.current) {
        releaseSuppressSoon()
      }
    },
    onPointerCancel: () => {
      if (!enabled) {
        return
      }
      clearLongPress()
      setPressed(false)
    },
    onContextMenu: (event: MouseEvent<T>) => {
      if (!enabled) {
        return
      }
      event.preventDefault()
      clearLongPress()
      // 右键没有后续 click，400ms 后自动解除抑制
      suppressClick.current = true
      releaseSuppressSoon()
      openAt(event.clientX)
    },
  }

  const consumeSuppressedClick = () => {
    if (!suppressClick.current) {
      return false
    }
    suppressClick.current = false
    return true
  }

  return {
    anchorRef,
    open,
    close: () => setOpen(false),
    offset,
    pressed,
    triggerProps,
    consumeSuppressedClick,
  }
}