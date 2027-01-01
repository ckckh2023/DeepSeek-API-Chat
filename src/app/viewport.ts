import { useEffect, useRef, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { registerPlugin } from '@capacitor/core'
import { isAndroidApp, isIOSApp } from './platform.js'

declare global {
  interface Window {
    /** 安卓原生下发的 IME 键盘高度（CSS px），overlay 方案用它抬起底部输入区 */
    __applyKeyboardHeight?: (keyboardCss: number) => void
  }
}

/** 窄于 768px 按移动端布局 */
const query = window.matchMedia('not all and (min-width: 768px)')

const subscribe = (onChange: () => void) => {
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export const useIsMobile = () => useSyncExternalStore(subscribe, () => query.matches)

/** 视口变矮超过这个高度才算软键盘弹起，排除地址栏伸缩与窗口缩放 */
const KEYBOARD_MIN_INSET = 120

/**
 * 键盘弹起时页面已经贴着键盘顶部，home indicator 那条安全区被键盘整个盖住，
 * 输入框不该再为它留白（安卓由原生下发 0，iOS 的 env() 不会跟着键盘变）。
 * 标记写在 <html> 上，global.css 用它把 --safe-bottom-input 归零。
 */
const markKeyboardOpen = (open: boolean) => {
  const root = document.documentElement
  if (open) {
    root.dataset.keyboardOpen = ''
  } else {
    delete root.dataset.keyboardOpen
  }
}

/**
 * 收起底部主输入框的键盘：键盘弹起时输入框被顶到键盘上方，
 * 主动失焦让它落回屏幕底部。只处理底部主输入框（[data-chat-input]），
 * 搜索框、重命名框、内联编辑框等不受影响。
 */
export const dismissMainInputKeyboard = () => {
  const active = document.activeElement
  if (active instanceof HTMLElement && active.closest('[data-chat-input]') !== null) {
    active.blur()
  }
}

/** Capacitor Keyboard 插件用到的最小接口（只取 iOS 键盘高度事件） */
type KeyboardPlugin = {
  addListener: (
    event: 'keyboardWillShow' | 'keyboardWillHide',
    cb: (info: { keyboardHeight: number }) => void
  ) => Promise<{ remove: () => Promise<void> | void }>
}

/**
 * 键盘未弹出时的整屏 innerHeight（CSS px），初始化为页面加载时的整屏高度。
 * 浏览器在 interactive-widget=resizes-content 生效时，键盘弹起会同时把 innerHeight 缩小；
 * 若再用实时 innerHeight 减键盘高度就会「双扣」——全屏 − 键盘高 − 键盘高，输入框被顶到很高。
 * 所以改用这里记录的「键盘弹出前的整屏高度」做基准，键盘收起时刷新。
 */
let restingInnerHeight = window.innerHeight

/**
 * 统一的键盘高度应用（iOS / 安卓共用）：
 * keyboardCss = 键盘高度（CSS px），0 表示收起。
 * 只有焦点在底部主输入框区域（[data-chat-input]，含深度思考/智能搜索/附件等按钮）时 frame 才收到键盘上方；
 * 其它情况（搜索/重命名/设置/插件编辑框/编辑消息，或焦点暂未稳定）一律锁整屏，只把高度写进
 * --app-keyboard-cover 供浮层避让。默认锁整屏可以避免「键盘下发瞬间 activeElement 还没落到输入框 →
 * 先缩一下再弹回」造成的整页跳动。
 */
const applyKeyboardInset = (frame: HTMLDivElement, keyboardCss: number) => {
  const kb = Math.max(0, Math.round(keyboardCss))
  const active = document.activeElement
  const onMainInput = active instanceof Element && active.closest('[data-chat-input]') !== null

  if (kb <= 0) {
    // 键盘收起动画中 innerHeight 可能还没恢复，取历史最大值，避免基准被记小 → 下次「升很高」
    restingInnerHeight = Math.max(restingInnerHeight, window.innerHeight)
    frame.style.removeProperty('--app-viewport-height')
    frame.style.removeProperty('--app-viewport-top')
    frame.style.removeProperty('--app-keyboard-cover')
    markKeyboardOpen(false)
    return
  }
  if (restingInnerHeight <= 0) {
    restingInnerHeight = window.innerHeight
  }
  markKeyboardOpen(true)
  if (onMainInput) {
    // 底部主输入框（含其功能行按钮）：frame 收到键盘上方；基准用键盘弹出前的整屏高度，避免双扣
    frame.style.setProperty(
      '--app-viewport-height',
      `${Math.max(0, Math.round(restingInnerHeight - kb))}px`
    )
    frame.style.setProperty('--app-viewport-top', '0px')
    frame.style.removeProperty('--app-keyboard-cover')
    return
  }
  // 其它：页面锁整屏，只把键盘高度交给浮层滚动避让
  frame.style.removeProperty('--app-viewport-height')
  frame.style.removeProperty('--app-viewport-top')
  frame.style.setProperty('--app-keyboard-cover', `${kb}px`)
}

/**
 * iOS 键盘（KeyBoard 插件配 resize="none"）：WebView 不缩放，键盘以 overlay 覆盖。
 * 用 keyboardWillShow 的 keyboardHeight 驱动 applyKeyboardInset，配合 CSS 0.24s 过渡
 * 与系统键盘动画同步——既避免 visualViewport 要等动画结束才更新的延迟，也避免 resize=native 的黑边。
 */
const setupIOSKeyboard = (frame: HTMLDivElement) => {
  const Keyboard = registerPlugin<KeyboardPlugin>('Keyboard')
  const root = document.documentElement
  root.dataset.iosKeyboardFrame = ''
  const show = (info: { keyboardHeight: number }) => applyKeyboardInset(frame, info.keyboardHeight)
  const hide = () => applyKeyboardInset(frame, 0)
  let showHandle: { remove: () => Promise<void> | void } | undefined
  let hideHandle: { remove: () => Promise<void> | void } | undefined
  void Keyboard.addListener('keyboardWillShow', show)
    .then((handle) => {
      showHandle = handle
    })
    .catch(() => {})
  void Keyboard.addListener('keyboardWillHide', hide)
    .then((handle) => {
      hideHandle = handle
    })
    .catch(() => {})
  return () => {
    delete root.dataset.iosKeyboardFrame
    void showHandle?.remove()
    void hideHandle?.remove()
    hide()
  }
}

/**
 * 安卓 App（MainActivity 原生 WindowInsets 方案）：
 * 主输入框与平板默认由原生把 content.paddingBottom 逐帧贴合到键盘顶部（WebView 的 100dvh
 * 自然跟随，前端不再自己算 --app-viewport-height / restingInnerHeight，杜绝双重扣减与基准漂移）。
 * 手机端焦点落到非主输入框（搜索/重命名/设置/插件编辑框/编辑消息）时，通知原生保持 WebView 整屏，
 * 只把原生下发的键盘高度写进 --app-keyboard-cover 供浮层滚动避让。
 */
const setupAndroidKeyboard = (frame: HTMLDivElement) => {
  let lastKb = 0
  let resizeForKeyboard = true
  // 确保不会残留任何 JS 算出来的视口高度，始终交给原生 Resize 后的 100dvh
  frame.style.removeProperty('--app-viewport-height')
  frame.style.removeProperty('--app-viewport-top')
  markKeyboardOpen(false)

  const setResize = (enabled: boolean) => {
    if (resizeForKeyboard === enabled) {
      return
    }
    resizeForKeyboard = enabled
    window.SystemBars?.setResizeForKeyboard?.(enabled)
  }
  const syncCover = () => {
    if (lastKb > 0 && !resizeForKeyboard) {
      frame.style.setProperty('--app-keyboard-cover', `${lastKb}px`)
    } else {
      frame.style.removeProperty('--app-keyboard-cover')
    }
  }
  const apply = (keyboardCss: number) => {
    lastKb = Math.max(0, Math.round(keyboardCss))
    if (lastKb <= 0 && !isTextEntry()) {
      setResize(true)
    }
    syncCover()
  }
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : document.activeElement
    if (!(target instanceof Element)) {
      return
    }
    if (target.closest('[data-chat-input]') !== null) {
      setResize(true)
    } else if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('input, textarea, select'))
    ) {
      setResize(false)
    }
    syncCover()
  }
  document.addEventListener('focusin', onFocusIn)
  window.__applyKeyboardHeight = apply
  return () => {
    document.removeEventListener('focusin', onFocusIn)
    if (window.__applyKeyboardHeight === apply) {
      delete window.__applyKeyboardHeight
    }
    frame.style.removeProperty('--app-keyboard-cover')
    setResize(true)
  }
}

/**
 * 正在编辑的消息 id。
 * 编辑已有消息时键盘只服务于内联编辑框，底部输入框不该跟着被顶到键盘上方，
 * useMobileViewport 读到后会锁住键盘弹起前的页面高度。
 */
type MessageEditingState = { ids: ReadonlySet<string> }

export const useMessageEditing = create<MessageEditingState>(() => ({ ids: new Set<string>() }))

export const beginMessageEdit = (id: string) => {
  const { ids } = useMessageEditing.getState()
  if (ids.has(id)) {
    return
  }
  useMessageEditing.setState({ ids: new Set(ids).add(id) })
}

export const endMessageEdit = (id: string) => {
  const { ids } = useMessageEditing.getState()
  if (!ids.has(id)) {
    return
  }
  const next = new Set(ids)
  next.delete(id)
  useMessageEditing.setState({ ids: next })
}

/** 底部输入框接管焦点时退出所有内联编辑，让键盘正常把输入框抬上来 */
export const stopMessageEdits = () => {
  if (useMessageEditing.getState().ids.size === 0) {
    return
  }
  useMessageEditing.setState({ ids: new Set<string>() })
}

/**
 * 手机端页面跟随视觉视口，键盘弹出后顶栏和输入框仍留在可见区域。
 * 安卓 App 里 MainActivity 会把 WebView 容器直接 resize 到键盘顶部
 * （Capacitor Keyboard 插件同款做法），visualViewport 高度和 WebView 高度一致，
 * 这里设置的是同一个值，不会重复扣减；键盘收起后变量回到整屏高度，
 * 底部导航栏（小白条）区域也能完整覆盖。
 *
 * 编辑已有消息、或键盘服务于搜索框/重命名框/设置项等非底部主输入框时，不跟随键盘：
 * 页面锁在键盘弹起前的整屏高度，底部主输入框留在原位被键盘盖住，
 * 只把键盘占掉的高度写进 --app-keyboard-cover，交给编辑框与浮层滚动避让。
 */
export const useMobileViewport = (enabled: boolean) => {
  const frameRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!enabled) {
      return
    }
    const frame = frameRef.current
    if (!frame) {
      return
    }
    // iOS：KeyBoard 插件 resize="none"，WebView 不缩放、键盘以 overlay 覆盖。
    // 用原生 keyboardWillShow 的 keyboardHeight 即时把 frame 收到键盘上方：
    // WebView 背景铺满到屏幕底，键盘圆角外侧是 App 背景色（不再纯黑）；
    // keyboardWillShow 在键盘动画开始时触发，配合 CSS 过渡与键盘同步（不再延迟）。
    if (isIOSApp()) {
      return setupIOSKeyboard(frame)
    }
    if (isAndroidApp()) {
      return setupAndroidKeyboard(frame)
    }
    const viewport = window.visualViewport
    if (!viewport) {
      return
    }

    let animationFrame = 0
    // 键盘弹起只会让视口变矮，保留没弹键盘时的最大高度，非主输入框聚焦时用它锁住页面
    let restingHeight = Math.round(viewport.height)
    // 布局视口初值：键盘用 resizes-content（安卓 Chrome 网页）或原生 resize WebView 时，
    // innerHeight 会随键盘一起变小；用它区分「可见区已被缩到键盘上方」和「键盘只是覆盖在页面上」。
    let restingLayoutHeight = Math.round(window.innerHeight)
    let restingWidth = Math.round(window.innerWidth)

    const reset = () => {
      frame.style.removeProperty('--app-viewport-height')
      frame.style.removeProperty('--app-viewport-top')
      frame.style.removeProperty('--app-keyboard-cover')
      markKeyboardOpen(false)
    }
    const update = () => {
      // iOS 的 scale 会报成 0.9999 / 1.0001，严格比较会把正常状态误判成缩放
      if (Math.abs(viewport.scale - 1) > 0.01) {
        if (restingHeight > 0) {
          frame.style.setProperty('--app-viewport-height', `${restingHeight}px`)
          frame.style.setProperty('--app-viewport-top', '0px')
        }
        return
      }
      const height = Math.round(viewport.height)
      // 切后台返回或键盘动画中间帧会报 0 / 极小高度，写进去会让页面塌陷
      if (height < 50) {
        return
      }
      const width = Math.round(window.innerWidth)
      if (width !== restingWidth) {
        // 横竖屏切换后旧的最大高度失效，按新视口重新记录
        restingWidth = width
        restingHeight = height
        restingLayoutHeight = Math.round(window.innerHeight)
      }
      // 键盘只为底部主输入框弹出时页面才跟随缩小；编辑消息、搜索框、重命名框、设置项
      // 等非主输入框一获得焦点就立即锁在整屏高度，键盘动画全程页面都不缩，
      // 主输入框原地被键盘盖住；键盘占掉的高度写进 --app-keyboard-cover，交给浮层滚动避让。
      const onMainInput =
        document.activeElement instanceof Element &&
        document.activeElement.closest('[data-chat-input]') !== null
      if (isTextEntry() && !onMainInput) {
        markKeyboardOpen(false)
        frame.style.setProperty('--app-viewport-height', `${restingHeight}px`)
        frame.style.setProperty('--app-viewport-top', '0px')
        frame.style.setProperty('--app-keyboard-cover', `${Math.max(0, restingHeight - height)}px`)
        return
      }
      // 判断键盘是否弹起：视觉视口变矮，或布局视口被浏览器（interactive-widget=resizes-content）
      // / 原生 WebView resize 直接缩小，都算键盘弹起。
      const layoutHeight = Math.round(window.innerHeight)
      const layoutShrunk = restingLayoutHeight - layoutHeight > KEYBOARD_MIN_INSET
      const keyboardShrunk = restingHeight - height > KEYBOARD_MIN_INSET || layoutShrunk
      // 键盘是否打开以「视觉视口确实变矮」为准，不依赖 activeElement：
      // ① 点输入框内的功能行按钮（深度思考/智能搜索/附件）时焦点会从 textarea 移到按钮；
      // ② iOS 切后台再回来时原生键盘还在，但 document.activeElement 可能已丢成 <body>。
      // 这两种情况按 isTextEntry()/onMainInput 都会误判成「键盘关闭」，把 .frame 交回整屏、输入框下沉。
      // 上面的「非主输入框文本聚焦」分支已提前 return，所以这里视口变矮即可认定为主输入框键盘。
      const keyboardOpen = keyboardShrunk && !(isTextEntry() && !onMainInput)
      // 页面已经贴到键盘顶部，底部那 34px 的 home indicator 留白要收掉，否则键盘上方会多出一条空白
      markKeyboardOpen(keyboardOpen)
      restingHeight = Math.max(restingHeight, height)
      restingLayoutHeight = Math.max(restingLayoutHeight, layoutHeight)
      frame.style.removeProperty('--app-keyboard-cover')
      if (!keyboardOpen) {
        // 无键盘：交回 100dvh 自然跟随，避免把地址栏伸缩时的瞬时高度固化到 .frame 上
        frame.style.removeProperty('--app-viewport-height')
        frame.style.removeProperty('--app-viewport-top')
      } else if (layoutShrunk) {
        // 布局视口已被浏览器缩到键盘上方（安卓 Chrome 网页 resizes-content，或原生 resize WebView），
        // 此时 100dvh 已经等于可见高度；再用 visualViewport 覆盖反而会让 .frame 变矮，
        // 输入框被抬到键盘上方而中间留出空白。这里直接交给 100dvh。
        frame.style.removeProperty('--app-viewport-height')
        frame.style.removeProperty('--app-viewport-top')
      } else {
        // overlay 键盘（如 iOS Safari）：布局视口不缩，只有视觉视口变矮，手动把 .frame 收到键盘上方
        frame.style.setProperty('--app-viewport-height', `${height}px`)
        frame.style.setProperty('--app-viewport-top', `${Math.round(viewport.offsetTop)}px`)
      }
    }
    const schedule = () => {
      cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(update)
    }


    let recoverTimer = 0
    // 切后台再回来时系统键盘有恢复动画：先重算一次，再延迟校准一次，
    // 避免读到键盘恢复中间的整屏高度而把输入框判成「无键盘」下沉。
    const recover = () => {
      schedule()
      window.clearTimeout(recoverTimer)
      recoverTimer = window.setTimeout(schedule, 150)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        recover()
      }
    }

    update()
    viewport.addEventListener('resize', schedule)
    viewport.addEventListener('scroll', schedule)
    window.addEventListener('resize', schedule)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pageshow', recover)
    return () => {

      window.clearTimeout(recoverTimer)
      cancelAnimationFrame(animationFrame)
      viewport.removeEventListener('resize', schedule)
      viewport.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pageshow', recover)
      reset()
    }
  }, [enabled])

  return frameRef
}

/** 聚焦后会弹出软键盘的元素 */
const isTextEntry = () => {
  const active = document.activeElement
  return (
    active instanceof HTMLElement &&
    (active.isContentEditable || active.matches('input, textarea, select'))
  )
}

/**
 * 键盘弹起前的整屏高度与当前键盘覆盖高度，供对话列表这类固定在屏幕左右两侧的栏目使用。
 * 键盘弹起时侧栏保持整屏高度，底部设置项留在原位被键盘盖住，列表只按键盘高度留出底部滚动空间；
 * 窗口自身缩放（宽度变化或焦点不在输入框）照常跟随，避免侧栏比窗口还高。
 */
export const useKeyboardInset = () => {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) {
      return
    }
    const root = document.documentElement
    // 只有以触摸为主输入的设备才可能弹软键盘；桌面窗口缩放不能当成键盘
    const coarsePointer = window.matchMedia('(pointer: coarse)')
    let animationFrame = 0
    let blurTimer = 0
    let restHeight = Math.round(viewport.height)
    let restWidth = Math.round(window.innerWidth)
    let keyboardOpen = false

    const update = () => {
      // 双指缩放时会话列表也跟着缩放，不要把缩放后的高度记成整屏高度
      if (Math.abs(viewport.scale - 1) > 0.01) {
        return
      }
      const height = Math.round(viewport.height)
      const width = Math.round(window.innerWidth)
      if (width !== restWidth || height >= restHeight || !coarsePointer.matches) {
        restWidth = width
        restHeight = height
        keyboardOpen = false
      } else if (!keyboardOpen) {
        // 明显变矮且焦点在输入框才当作键盘，手柄缩放窗口不出错
        if (isTextEntry() && restHeight - height > KEYBOARD_MIN_INSET) {
          keyboardOpen = true
        } else {
          restHeight = height
        }
      }
      root.style.setProperty('--app-rest-height', `${restHeight}px`)
      root.style.setProperty('--app-keyboard-inset', `${Math.max(0, restHeight - height)}px`)
    }
    const schedule = () => {
      cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(update)
    }
    // 焦点离开后键盘若一直没收起，说明之前的变矮不是键盘，把记录的高度改回当前视口
    const onFocusOut = () => {
      window.clearTimeout(blurTimer)
      blurTimer = window.setTimeout(() => {
        if (!keyboardOpen || isTextEntry()) {
          return
        }
        const height = Math.round(viewport.height)
        if (height < restHeight) {
          keyboardOpen = false
          restHeight = height
          update()
        }
      }, 500)
    }

    update()
    viewport.addEventListener('resize', schedule)
    window.addEventListener('resize', schedule)
    window.addEventListener('focusin', schedule)
    window.addEventListener('focusout', onFocusOut)
    return () => {
      window.clearTimeout(blurTimer)
      cancelAnimationFrame(animationFrame)
      viewport.removeEventListener('resize', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('focusin', schedule)
      window.removeEventListener('focusout', onFocusOut)
      root.style.removeProperty('--app-rest-height')
      root.style.removeProperty('--app-keyboard-inset')
    }
  }, [])
}

/** 从触摸目标向上找是否存在可滚动的容器；只在 touchstart 时判断一次 */
const isScrollableTarget = (target: EventTarget | null) => {
  for (
    let element = target instanceof Element ? target : null;
    element && element !== document.body;
    element = element.parentElement
  ) {
    const style = getComputedStyle(element)
    const scrollsY =
      /auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight
    const scrollsX =
      /auto|scroll/.test(style.overflowX) && element.scrollWidth > element.clientWidth
    if (scrollsY || scrollsX) {
      return true
    }
  }
  return false
}

/** 阻止移动端整页滚动，保留内部可滚动区域的滚动。 */
export const usePreventPageScroll = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return
    }
    // 每次 touchmove 都遍历祖先并读计算样式会拖慢长列表滚动，这里缓存起手时的判断结果
    let scrollable = false
    const start = (event: TouchEvent) => {
      scrollable = isScrollableTarget(event.target)
    }
    const move = (event: TouchEvent) => {
      if (event.touches.length === 1 && !scrollable) {
        event.preventDefault()
      }
    }
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchmove', move, { passive: false })
    return () => {
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
    }
  }, [enabled])
}

/**
 * 禁用 App 内页面缩放。iOS 的 gesture 事件能拦住捏合缩放，
 * 双指 touchmove 作为兜底；网页版不调用，保留浏览器自带缩放。
 */
export const usePreventZoom = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return
    }
    const prevent = (event: Event) => {
      event.preventDefault()
    }
    const preventPinch = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        event.preventDefault()
      }
    }
    // iOS 专有的 gesture 事件不在标准 DOM 类型里，只能按字符串注册
    const gestureEvents = ['gesturestart', 'gesturechange', 'gestureend']
    for (const name of gestureEvents) {
      document.addEventListener(name, prevent, { passive: false })
    }
    document.addEventListener('touchmove', preventPinch, { passive: false })
    return () => {
      for (const name of gestureEvents) {
        document.removeEventListener(name, prevent)
      }
      document.removeEventListener('touchmove', preventPinch)
    }
  }, [enabled])
}
