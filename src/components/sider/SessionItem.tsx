import clsx from 'clsx'
import {
  memo,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useIsMobile } from '../../app/viewport.js'
import {
  IconCircleChecked16,
  IconCircleOutline16,
  IconEditOutline16,
  IconEllipsisOutline16,
  IconMultiSelectOutline16,
  IconPinOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { renameSession, selectSession } from '../../services/chat/store.js'
import { togglePinnedSession } from '../../services/chat/pinned.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { IconButton } from '../base/IconButton.js'
import { ContextMenu } from '../base/ContextMenu.js'
import { Menu, type MenuOption } from '../base/Menu.js'
import { closeMobileSider } from './mobileSiderState.js'
import styles from './SessionItem.module.css'

export const SessionItem = memo(function SessionItem({
  session,
  active,
  pinned,
  multi = false,
  selected = false,
  onDelete,
  onToggleSelect,
  onEnterMultiSelect,
}: {
  session: SessionSummary
  active: boolean
  pinned: boolean
  /** 多选模式：左侧显示勾选圈，点整行切换勾选，不再显示三点菜单 */
  multi?: boolean
  selected?: boolean
  onDelete: (session: SessionSummary) => void
  onToggleSelect?: (id: string) => void
  onEnterMultiSelect?: (id: string) => void
}) {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const [editing, setEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const displayTitle = session.title || t('untitledChat')

  // 移动端：单击选中，长按 / 右键弹出操作菜单（小屏电脑用右键映射）
  const itemRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  // 长按 / 右键点相对行左边缘的偏移，让菜单横向落在操作位置上
  const [menuOffset, setMenuOffset] = useState(0)
  const longPressTimer = useRef(0)
  const releaseTimer = useRef(0)
  const longPressStart = useRef({ x: 0, y: 0 })
  const suppressClick = useRef(false)

  useEffect(
    () => () => {
      window.clearTimeout(longPressTimer.current)
      window.clearTimeout(releaseTimer.current)
    },
    []
  )

  const clearLongPress = () => window.clearTimeout(longPressTimer.current)

  /** 松手后短暂抑制补发的 click，避免长按 / 右键同时触发选中 */
  const releaseSuppressSoon = () => {
    window.clearTimeout(releaseTimer.current)
    releaseTimer.current = window.setTimeout(() => {
      suppressClick.current = false
    }, 400)
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isMobile || multi) {
      return
    }
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') {
      return
    }
    longPressStart.current = { x: event.clientX, y: event.clientY }
    clearLongPress()
    longPressTimer.current = window.setTimeout(() => {
      // 抑制窗口在松手时才开始计时，长按再久也不会漏掉补发的那次 click
      suppressClick.current = true
      // 菜单横向落在长按点：记录长按点相对行左边缘的偏移
      const rect = itemRef.current?.getBoundingClientRect()
      setMenuOffset(rect ? longPressStart.current.x - rect.left : 0)
      setMenuOpen(true)
    }, 500)
  }
  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isMobile) {
      return
    }
    if (
      Math.abs(event.clientX - longPressStart.current.x) > 8 ||
      Math.abs(event.clientY - longPressStart.current.y) > 8
    ) {
      clearLongPress()
    }
  }
  const handlePointerEnd = () => {
    if (!isMobile) {
      return
    }
    clearLongPress()
    if (suppressClick.current) {
      releaseSuppressSoon()
    }
  }
  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!isMobile || multi) {
      return
    }
    event.preventDefault()
    clearLongPress()
    // 右键没有后续 click，400ms 后自动解除抑制
    suppressClick.current = true
    releaseSuppressSoon()
    const rect = itemRef.current?.getBoundingClientRect()
    setMenuOffset(rect ? event.clientX - rect.left : 0)
    setMenuOpen(true)
  }

  const options: MenuOption[] = [
    {
      key: 'pin',
      label: t(pinned ? 'sessionItemMenuUnpinOption' : 'sessionItemMenuPinOption'),
      icon: <IconPinOutline16 off={pinned} />,
      onSelect: () => togglePinnedSession(session.id),
    },
    {
      key: 'rename',
      label: t('sessionItemMenuRenameOption'),
      icon: <IconEditOutline16 />,
      onSelect: () => setEditing(true),
    },
    {
      key: 'multi',
      label: t('sessionItemMenuMultiSelectOption'),
      icon: <IconMultiSelectOutline16 />,
      onSelect: () => onEnterMultiSelect?.(session.id),
    },
    {
      key: 'delete',
      label: t('delete'),
      icon: <IconTrashOutline16 />,
      danger: true,
      onSelect: () => onDelete(session),
    },
  ]

  // 改名时侧栏保持整屏高度，键盘一弹就把输入框滚到键盘上方
  useEffect(() => {
    if (!editing) {
      return
    }
    const viewport = window.visualViewport
    let frame = 0
    const reveal = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const input = inputRef.current
        const scroll = input?.closest<HTMLElement>('[data-sider-scroll]')
        if (!input || !scroll) {
          return
        }
        const visibleBottom = viewport
          ? Math.round(viewport.offsetTop + viewport.height)
          : window.innerHeight
        const scrollTopEdge = scroll.getBoundingClientRect().top
        const rect = input.getBoundingClientRect()
        const gap = 8
        if (rect.bottom > visibleBottom - gap) {
          scroll.scrollTop += rect.bottom - visibleBottom + gap
        } else if (rect.top < scrollTopEdge + gap) {
          scroll.scrollTop -= scrollTopEdge + gap - rect.top
        }
      })
    }
    reveal()
    viewport?.addEventListener('resize', reveal)
    viewport?.addEventListener('scroll', reveal)
    window.addEventListener('resize', reveal)
    return () => {
      cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', reveal)
      viewport?.removeEventListener('scroll', reveal)
      window.removeEventListener('resize', reveal)
    }
  }, [editing])

  if (editing && !multi) {
    const finish = (title: string) => {
      setEditing(false)
      if (title.trim() && title.trim() !== displayTitle) {
        renameSession(session.id, title.trim())
      }
    }
    return (
      <input
        ref={inputRef}
        className={styles.renameInput}
        defaultValue={displayTitle}
        autoFocus
        onFocus={(event) => event.target.select()}
        onBlur={(event) => finish(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            finish(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            setEditing(false)
          }
        }}
      />
    )
  }

  return (
    <div
      ref={itemRef}
      className={clsx(
        styles.item,
        !multi && active && styles.active,
        multi && styles.multi,
        selected && styles.selected
      )}
      role={multi ? 'checkbox' : undefined}
      aria-checked={multi ? selected : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onContextMenu={handleContextMenu}
      onClick={() => {
        if (suppressClick.current) {
          suppressClick.current = false
          return
        }
        if (multi) {
          onToggleSelect?.(session.id)
          return
        }
        selectSession(session.id)
        closeMobileSider()
      }}
    >
      <span className={styles.check}>
        {multi && (selected ? <IconCircleChecked16 /> : <IconCircleOutline16 />)}
      </span>
      <div className={styles.title}>{displayTitle}</div>
      {multi ? null : isMobile ? (
        <ContextMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          anchorRef={itemRef}
          options={options}
          alignOffset={menuOffset}
        />
      ) : (
        <div className={styles.action} onClick={(event) => event.stopPropagation()}>
          <Menu options={options}>
            {({ open, toggle }) => (
              <IconButton
                icon={<IconEllipsisOutline16 />}
                aria-label={t('more')}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={toggle}
              />
            )}
          </Menu>
        </div>
      )}
    </div>
  )
})