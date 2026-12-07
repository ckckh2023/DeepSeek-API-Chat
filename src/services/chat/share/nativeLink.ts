import capacitorConfig from '../../../../capacitor.config.json' with { type: 'json' }
import { isShareCode } from './snapshotSchema.js'
import { formatSnapshotLink, SHARE_ORIGIN } from './url.js'

const { appId } = capacitorConfig

export const isDesktopImportPlatform = ({
  userAgent,
  platform,
}: Pick<Navigator, 'userAgent' | 'platform'>) =>
  /^(Win|Linux)/i.test(platform) && !/Android|CrOS/i.test(userAgent)

export const getNativeImportLink = (
  origin: string,
  code: string,
  device: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>
) => {
  if (origin !== SHARE_ORIGIN || !isShareCode(code)) {
    return null
  }
  const { userAgent, platform, maxTouchPoints } = device
  const destination = `import/${code}`
  if (/Android/i.test(userAgent) && /Chrome\//i.test(userAgent)) {
    const fallback = encodeURIComponent(`${origin}/?share=${code}`)
    return {
      href: `intent://${destination}#Intent;scheme=${appId};package=${appId};S.browser_fallback_url=${fallback};end`,
      useTimedFallback: false,
    }
  }
  if (
    /Android|iPhone|iPad|iPod/i.test(userAgent) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  ) {
    return { href: `${appId}://${destination}`, useTimedFallback: true }
  }
  if (isDesktopImportPlatform(device)) {
    return { href: `${appId}://${destination}`, useTimedFallback: false }
  }
  return null
}

export const parseNativeImportLink = (input: string): string | null => {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  if (
    url.protocol !== `${appId}:` ||
    url.host !== 'import' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return null
  }
  const code = url.pathname.slice(1)
  return isShareCode(code) ? formatSnapshotLink(code, SHARE_ORIGIN) : null
}

const subscribeToShareLinks = async (
  platform: 'capacitor' | 'tauri',
  receive: (url: string) => void
) => {
  if (platform === 'tauri') {
    const { getCurrent, onOpenUrl } = await import('@tauri-apps/plugin-deep-link')
    const remove = await onOpenUrl((urls) => urls.forEach(receive))
    return { remove, getLaunchUrls: getCurrent }
  }

  const { App } = await import('@capacitor/app')
  const subscription = await App.addListener('appUrlOpen', ({ url }) => receive(url))
  return {
    remove: () => subscription.remove(),
    getLaunchUrls: async () => {
      const launch = await App.getLaunchUrl()
      return launch ? [launch.url] : null
    },
  }
}

export const listenForNativeShareImport = (
  platform: 'capacitor' | 'tauri',
  open: (link: string) => void,
  onNoLaunchLink: () => void
) => {
  let active = true
  let opened = false
  let removeListener: (() => void | Promise<void>) | undefined
  const receive = (url: string) => {
    const link = parseNativeImportLink(url)
    if (active && link) {
      opened = true
      open(link)
    }
  }

  void subscribeToShareLinks(platform, receive)
    .then(async ({ remove, getLaunchUrls }) => {
      if (!active) {
        await remove()
        return
      }
      removeListener = remove
      const urls = await getLaunchUrls()
      if (!opened) {
        urls?.forEach(receive)
      }
    })
    .catch(() => undefined)
    .finally(() => {
      if (active && !opened) {
        onNoLaunchLink()
      }
    })

  return () => {
    active = false
    void Promise.resolve(removeListener?.()).catch(() => undefined)
  }
}
