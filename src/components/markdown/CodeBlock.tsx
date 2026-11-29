import { useTranslate } from '../../i18n/index.js'
import {
  memo,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '../../services/markdown/highlight.js'
import { IconCheckOutline16, IconCopyOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { copyText } from '../../utils/clipboard.js'
import { MermaidDiagram } from './MermaidDiagram.js'
import styles from './CodeBlock.module.css'

/** 代码块标题栏：左侧语言名，右侧复制 */
const CodeInfoRow = ({
  code,
  infostring,
  showDiagram,
  onToggleDiagram,
}: {
  code: string
  infostring: string
  showDiagram: boolean
  onToggleDiagram?: () => void
}) => {
  const t = useTranslate()
  const [copied, setCopied] = useState(false)
  return (
    <div className={styles.container}>
      {onToggleDiagram ? (
        <div className="md-code-block-switch" aria-label={t('mermaidSwitchLabel')}>
          <button
            type="button"
            className={styles.button}
            aria-pressed={showDiagram}
            onClick={() => !showDiagram && onToggleDiagram()}
          >
            {t('mermaidDiagram')}
          </button>
          <button
            type="button"
            className={styles.button}
            aria-pressed={!showDiagram}
            onClick={() => showDiagram && onToggleDiagram()}
          >
            {t('mermaidCode')}
          </button>
        </div>
      ) : (
        <span className={styles.name}>{infostring}</span>
      )}
      <button
        type="button"
        className={styles.button}
        onClick={async () => {
          if (!(await copyText(code))) {
            showToast({ key: 'copyFailed' })
            return
          }
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? <IconCheckOutline16 /> : <IconCopyOutline16 />}
        <span>{t(copied ? 'copied' : 'copy')}</span>
      </button>
    </div>
  )
}

/**
 * 代码块底部的横向滚动条。
 * 原生滚动条在安卓 WebView / iOS 上只会随手势短暂出现，移动端等于没有，
 * 这里按 scrollLeft / scrollWidth 实时反算滑块位置，额外提供一条常显、可拖动的条。
 */
const CodeScrollbar = memo(function CodeScrollbar({
  target,
  revision,
}: {
  target: HTMLPreElement | null
  /** 代码内容变化后重新测量，流式追加时 scrollWidth 会变而盒子尺寸不变 */
  revision: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startX: number; startLeft: number; ratio: number } | null>(null)
  const [metrics, setMetrics] = useState({ scrollLeft: 0, scrollWidth: 0, clientWidth: 0 })

  const sync = useCallback(() => {
    if (!target) {
      return
    }
    const next = {
      scrollLeft: target.scrollLeft,
      scrollWidth: target.scrollWidth,
      clientWidth: target.clientWidth,
    }
    setMetrics((prev) =>
      prev.scrollLeft === next.scrollLeft &&
      prev.scrollWidth === next.scrollWidth &&
      prev.clientWidth === next.clientWidth
        ? prev
        : next
    )
  }, [target])

  useLayoutEffect(() => {
    sync()
  }, [sync, revision])

  useEffect(() => {
    if (!target) {
      return
    }
    target.addEventListener('scroll', sync, { passive: true })
    const observer = new ResizeObserver(sync)
    observer.observe(target)
    return () => {
      target.removeEventListener('scroll', sync)
      observer.disconnect()
    }
  }, [target, sync])

  const maxScroll = metrics.scrollWidth - metrics.clientWidth
  const visible = target !== null && maxScroll > 1
  const [trackWidth, setTrackWidth] = useState(0)

  // 滑块宽度和位置用像素算，不用 CSS 的 max()/calc()，避免旧 WebView 上整条表达式失效
  useLayoutEffect(() => {
    if (!visible) {
      return
    }
    const track = trackRef.current
    if (!track) {
      return
    }
    const update = () => setTrackWidth(track.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(track)
    return () => observer.disconnect()
  }, [visible])

  if (!visible || !target) {
    return null
  }

  const ratio = metrics.clientWidth / metrics.scrollWidth
  const progress = metrics.scrollLeft / maxScroll
  const thumbWidth = Math.max(32, ratio * trackWidth)
  const thumbLeft = progress * Math.max(0, trackWidth - thumbWidth)

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    const max = target.scrollWidth - target.clientWidth
    if (!track || max <= 0) {
      return
    }
    const travel = track.clientWidth - event.currentTarget.offsetWidth
    if (travel <= 0) {
      return
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      startX: event.clientX,
      startLeft: target.scrollLeft,
      ratio: max / travel,
    }
  }

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) {
      return
    }
    event.preventDefault()
    target.scrollLeft = drag.startLeft + (event.clientX - drag.startX) * drag.ratio
  }

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) {
      return
    }
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }


  return (
    <div className={styles.scrollbar} data-swipe-ignore="">
      <div ref={trackRef} className={styles.track}>
        <div
          className={styles.thumb}
          style={{
            width: thumbWidth,
            left: thumbLeft,
          }}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
      </div>
    </div>
  )
})

/** 代码块：语言包按需加载，不支持或尚未加载的语言按纯文本显示 */
export const CodeBlock = memo(function CodeBlock({
  code,
  infostring,
  loading = false,
}: {
  code: string
  infostring: string
  loading?: boolean
}) {
  const isMermaid = infostring.toLowerCase() === 'mermaid'
  const [showDiagram, setShowDiagram] = useState(true)
  // 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
  const rerender = useReducer((n: number) => n + 1, 0)[1]
  const lang = getHighlightLang(infostring)
  const loaded = lang !== null && isHighlightLoaded(lang)
  useEffect(() => {
    if (lang === null || loaded) {
      return
    }
    let unmounted = false
    loadHighlight(lang).then(() => {
      if (!unmounted) {
        rerender()
      }
    })
    return () => {
      unmounted = true
    }
  }, [lang, loaded, rerender])
  const renderedHtml = useMemo(() => {
    const name = lang !== null && loaded ? lang : 'plaintext'
    return Prism.highlight(code, Prism.languages[name], name)
  }, [code, lang, loaded])
  const [pre, setPre] = useState<HTMLPreElement | null>(null)
  return (
    <div className="md-code-block">
      <div className="md-code-block-banner">
        <CodeInfoRow
          code={code}
          infostring={infostring}
          showDiagram={showDiagram}
          onToggleDiagram={isMermaid ? () => setShowDiagram((show) => !show) : undefined}
        />
      </div>
      {isMermaid && showDiagram ? (
        <MermaidDiagram code={code} loading={loading} />
      ) : (
        <>
          <pre ref={setPre} dangerouslySetInnerHTML={{ __html: renderedHtml }}></pre>
          <CodeScrollbar target={pre} revision={code} />
        </>
      )}
    </div>
  )
})
