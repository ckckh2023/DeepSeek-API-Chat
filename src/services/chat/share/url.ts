import { isWebApp } from '../../../app/platform.js'
import { isShareCode } from './snapshotSchema.js'

export const SHARE_ORIGIN = 'https://share.btir.online'
const PAGES_HOST = 'deepseek-api-chat-8ln.pages.dev'

// 本地 Pages 和预览部署生成的链接指回各自的环境。
export const getShareOrigin = (): string => {
  if (!isWebApp()) {
    return SHARE_ORIGIN
  }
  const { protocol, hostname, origin } = window.location
  const hostedWithShareService =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === PAGES_HOST ||
    hostname.endsWith(`.${PAGES_HOST}`)
  return (protocol === 'http:' || protocol === 'https:') && hostedWithShareService
    ? origin
    : SHARE_ORIGIN
}

export const formatSnapshotLink = (code: string, origin = getShareOrigin()) =>
  `${origin}/share/${code}`

export const parseSnapshotLink = (input: string): { code: string; origin: string } | null => {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  if (
    url.username ||
    url.password ||
    (url.origin !== SHARE_ORIGIN && url.origin !== getShareOrigin())
  ) {
    return null
  }
  const code = /^\/share\/([a-f0-9]+)\/?$/i.exec(url.pathname)?.[1].toLowerCase()
  return code && isShareCode(code) ? { code, origin: url.origin } : null
}

/** 分享链接只接受 chat.deepseek.com/share/<id>，其余站点不交给网络层。 */
const SHARE_URL =
  /^https?:\/\/(?:www\.)?chat\.deepseek\.com\/share\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/

export const parseShareId = (input: string): string | null => {
  const match = SHARE_URL.exec(input.trim())
  return match ? match[1] : null
}
