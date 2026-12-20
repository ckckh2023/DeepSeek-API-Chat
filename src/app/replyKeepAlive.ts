import { isAndroidApp, isIOSApp } from './platform.js'

/**
 * 回复保活引用计数：多会话并发流式时，最后一个结束才真正停掉保活。
 * 网页版与桌面端整体 no-op。
 *
 * 触发时机：streamReply 开始/结束时调用。Android 起 dataSync 前台服务让进程保持前台，
 * 退后台不会被 Cached Apps Freezer 冻结；iOS 由原生在进后台时申请 background task，
 * 争取系统允许的约 30 秒执行时间（到时挂起）。iOS 桥见 appIcons.ts 的 Window.webkit 声明。
 */
let activeReplies = 0

const postReplyKeepAlive = (action: 'start' | 'finish') => {
  if (isAndroidApp()) {
    try {
      if (action === 'start') {
        window.SystemBars?.startReply?.()
      } else {
        window.SystemBars?.finishReply?.()
      }
    } catch {
      // 桥接异常不影响聊天主流程
    }
    return
  }
  try {
    window.webkit?.messageHandlers?.replyKeepAlive?.postMessage(action)
  } catch {
    // iOS 桥接异常不影响聊天主流程
  }
}

/** 回复开始：首条流式回复启动保活，之后并发进入的回复只计数 */
export const startReplyKeepAlive = () => {
  if (!isAndroidApp() && !isIOSApp()) {
    return
  }
  activeReplies += 1
  if (activeReplies === 1) {
    postReplyKeepAlive('start')
  }
}

/** 回复结束/出错/中止：最后一条流式回复结束后停止保活 */
export const finishReplyKeepAlive = () => {
  if (!isAndroidApp() && !isIOSApp()) {
    return
  }
  if (activeReplies === 0) {
    return
  }
  activeReplies -= 1
  if (activeReplies === 0) {
    postReplyKeepAlive('finish')
  }
}