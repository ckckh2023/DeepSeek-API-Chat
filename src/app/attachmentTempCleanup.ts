import { isTauri } from './platform.js'

/** 临时附件副本保留一天，超过后启动时清理；打开过的文档由系统应用持有，删掉不影响阅读 */
const MAX_AGE_MS = 24 * 60 * 60 * 1000
/** 与 openAttachment 写入临时文件的目录保持一致 */
const TEMP_DIR_NAME = 'deepseek-api-chat'

const cleanup = async () => {
  const [{ tempDir, join }, fs] = await Promise.all([
    import('@tauri-apps/api/path'),
    import('@tauri-apps/plugin-fs'),
  ])
  const dir = await join(await tempDir(), TEMP_DIR_NAME)
  if (!(await fs.exists(dir))) {
    return
  }
  const now = Date.now()
  for (const entry of await fs.readDir(dir)) {
    if (!entry.isFile) {
      continue
    }
    const path = await join(dir, entry.name)
    try {
      const info = await fs.stat(path)
      const mtime = info.mtime?.getTime() ?? 0
      if (mtime > 0 && now - mtime >= MAX_AGE_MS) {
        await fs.remove(path)
      }
    } catch {
      // 正被系统应用占用或已被删除，下次启动再清
    }
  }
}

/** 桌面端启动时清掉一天前的附件临时文件；网页与安卓没有这个目录，直接跳过 */
export const setupAttachmentTempCleanup = () => {
  if (!isTauri()) {
    return
  }
  void cleanup().catch(() => undefined)
}