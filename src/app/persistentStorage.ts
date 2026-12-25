import { CommunityDevice } from '@capacitor-community/device'
import { showToast } from '../components/base/toastState.js'
import { isCapacitor } from './platform.js'

/** 数据安全提示比普通轻提示多停留一会儿，避免用户没留意到 */
const WARNING_DURATION = 6000

/** 启动后延迟再检测，避免和首屏渲染抢资源导致卡顿（与检查更新同理） */
const DETECT_DELAY_MS = 3_000

/** 磁盘不足判定：剩余 < 5GB，或剩余占比 < 5%，任一成立即视为不足 */
const LOW_DISK_ABSOLUTE_BYTES = 5 * 1024 * 1024 * 1024
const LOW_DISK_RATIO = 0.05

/**
 * 读取数据分区剩余与总容量（字节）；拿不到时返回 null。
 * 用 realDiskFree / realDiskTotal（正常数据存储），因为 iOS 上 diskFree 不准确。
 */
const readDiskUsage = async (): Promise<{ free: number; total: number } | null> => {
  try {
    const info = await CommunityDevice.getInfo()
    const free = info.realDiskFree
    const total = info.realDiskTotal
    if (typeof free !== 'number' || typeof total !== 'number' || total <= 0) {
      return null
    }
    return { free, total }
  } catch {
    // 读取失败按拿不到处理
    return null
  }
}

/** 磁盘是否紧张：剩余 < 5GB 或剩余占比 < 5% */
const isDiskLow = ({ free, total }: { free: number; total: number }): boolean =>
  free < LOW_DISK_ABSOLUTE_BYTES || free / total < LOW_DISK_RATIO

/**
 * 请求把本站存储标记为持久化，并在磁盘空间不足时提示用户备份。
 * IndexedDB / localStorage 默认属于「尽力而为」存储：磁盘紧张时浏览器 / WebView
 * 可能整体驱逐（清空）站点数据，表现为重启后对话全部丢失。
 *
 * - 先尝试 persist()：成功后本站数据不再参与驱逐；被拒绝也不影响功能，只少一层保护。
 * - 磁盘剩余空间只有原生 App 能读到（@capacitor-community/device 的 realDiskFree / realDiskTotal）：
 *   剩余 < 5GB 或占比 < 5% 时弹一次提示。网页 / 桌面端拿不到，静默跳过。
 * - 启动 3 秒后才检测，避免与首屏渲染争资源导致卡顿。
 */
export const setupPersistentStorage = () => {
  const run = async () => {
    try {
      const storage = navigator.storage
      if (storage?.persist) {
        try {
          await storage.persist()
        } catch {
          // 请求失败按未持久化处理
        }
      }
      if (!isCapacitor()) {
        return
      }
      const usage = await readDiskUsage()
      if (usage && isDiskLow(usage)) {
        showToast({ key: 'storageEvictionWarning' }, WARNING_DURATION)
      }
    } catch {
      // 旧 WebView 缺少所需 API 或调用异常，忽略。
    }
  }
  // 启动 3 秒后再检测，避免与首屏渲染抢资源
  const timer = window.setTimeout(() => {
    void run()
  }, DETECT_DELAY_MS)
  return () => window.clearTimeout(timer)
}