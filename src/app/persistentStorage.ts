import { showToast } from '../components/base/toastState.js'
import { isCapacitor } from './platform.js'

/** 数据安全提示比普通轻提示多停留一会儿，避免用户没留意到 */
const WARNING_DURATION = 6000

/**
 * 请求把本站存储标记为持久化，并在未获得持久化时提示用户备份。
 * IndexedDB / localStorage 默认属于「尽力而为」存储：磁盘紧张时浏览器 / WebView
 * 可能整体驱逐（清空）站点数据，表现为重启后对话全部丢失。
 *
 * - 先尝试 persist()：成功后本站数据不再参与驱逐；被拒绝也不影响功能，只少一层保护。
 * - 再检查 persisted()：只有真正未持久化时，才在移动端 App 里弹一次提示。
 *   网页版 / 桌面端不打扰（真实事故只发生在原生 App 的 WebView）；
 *   旧 WebView 没有 StorageManager 时静默忽略。
 */
export const setupPersistentStorage = () => {
  const run = async () => {
    try {
      const storage = navigator.storage
      if (!storage) {
        return
      }
      if (storage.persist) {
        try {
          await storage.persist()
        } catch {
          // 请求失败按未持久化处理
        }
      }
      if (!isCapacitor() || !storage.persisted) {
        return
      }
      const persisted = await storage.persisted()
      if (!persisted) {
        showToast({ key: 'storageEvictionWarning' }, WARNING_DURATION)
      }
    } catch {
      // 旧 WebView 没有 StorageManager 或调用异常，忽略。
    }
  }
  void run()
}