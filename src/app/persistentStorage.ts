/**
 * 请求把本站存储标记为持久化。IndexedDB 默认属于「尽力而为」存储：
 * 磁盘紧张时浏览器/WebView 可能整体驱逐（清空）站点数据，表现为重启后对话全部丢失。
 * persist() 成功后本站数据不再参与驱逐；请求被拒绝也不影响功能，只少一层保护。
 */
export const setupPersistentStorage = () => {
  try {
    void navigator.storage?.persist?.().catch(() => undefined)
  } catch {
    // 旧 WebView 没有 StorageManager，忽略。
  }
}