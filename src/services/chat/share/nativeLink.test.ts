import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getNativeImportLink,
  listenForNativeShareImport,
  parseNativeImportLink,
} from './nativeLink.js'
import { SHARE_ORIGIN } from './url.js'

const plugin = vi.hoisted(() => ({ addListener: vi.fn(), getLaunchUrl: vi.fn() }))
const desktop = vi.hoisted(() => ({ onOpenUrl: vi.fn(), getCurrent: vi.fn() }))
vi.mock('@capacitor/app', () => ({ App: plugin }))
vi.mock('@tauri-apps/plugin-deep-link', () => desktop)

const code = '0123456789abcdef0123456789abcdef'
const schemeUrl = `com.deepseek.api.chat://import/${code}`
const shareLink = `${SHARE_ORIGIN}/share/${code}`

afterEach(() => vi.resetAllMocks())

describe('native share import links', () => {
  it('includes the installed package and a web fallback in Android Chrome', () => {
    expect(
      getNativeImportLink(SHARE_ORIGIN, code, {
        userAgent: 'Android Chrome/150',
        platform: 'Linux',
        maxTouchPoints: 1,
      })
    ).toEqual({
      href: `intent://import/${code}#Intent;scheme=com.deepseek.api.chat;package=com.deepseek.api.chat;S.browser_fallback_url=${encodeURIComponent(`${SHARE_ORIGIN}/?share=${code}`)};end`,
      useTimedFallback: false,
    })
  })

  it('uses the application scheme on an iPad in desktop mode', () => {
    expect(
      getNativeImportLink(SHARE_ORIGIN, code, {
        userAgent: 'Macintosh Safari/605',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      })
    ).toEqual({ href: schemeUrl, useTimedFallback: true })
  })

  it.each(['Win32', 'Linux x86_64'])('offers the native scheme on %s', (platform) => {
    expect(
      getNativeImportLink(SHARE_ORIGIN, code, {
        userAgent: 'Chrome/150',
        platform,
        maxTouchPoints: 0,
      })
    ).toEqual({ href: schemeUrl, useTimedFallback: false })
  })

  it('keeps import in the browser for preview hostnames and other platforms', () => {
    const iphone = { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 1 }
    expect(getNativeImportLink('https://preview.pages.dev', code, iphone)).toBeNull()
    expect(
      getNativeImportLink(SHARE_ORIGIN, code, {
        userAgent: 'Macintosh Safari/605',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      })
    ).toBeNull()
  })

  it('accepts a share code from the registered scheme only', () => {
    expect(parseNativeImportLink(schemeUrl)).toBe(shareLink)
    expect(parseNativeImportLink(`${schemeUrl}?origin=https://example.com`)).toBeNull()
    expect(parseNativeImportLink(`com.deepseek.api.chat://example.com/${code}`)).toBeNull()
    expect(parseNativeImportLink(`https://example.com/import/${code}`)).toBeNull()
    expect(parseNativeImportLink('com.deepseek.api.chat://import/invalid-code')).toBeNull()
  })

  it('handles cold launch and later links in the same app session', async () => {
    const remove = vi.fn().mockResolvedValue(undefined)
    plugin.addListener.mockResolvedValue({ remove })
    plugin.getLaunchUrl.mockResolvedValue({ url: schemeUrl })
    const open = vi.fn()
    const onNoLaunchLink = vi.fn()
    const cleanup = listenForNativeShareImport('capacitor', open, onNoLaunchLink)
    await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith(shareLink))
    const [, onUrlOpen] = plugin.addListener.mock.calls[0]
    onUrlOpen({ url: schemeUrl })
    expect(open).toHaveBeenCalledTimes(2)
    expect(onNoLaunchLink).not.toHaveBeenCalled()
    cleanup()
    onUrlOpen({ url: schemeUrl })
    expect(open).toHaveBeenCalledTimes(2)
    expect(remove).toHaveBeenCalledOnce()
  })

  it('continues normal startup when the app opens without a supported link', async () => {
    plugin.addListener.mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) })
    plugin.getLaunchUrl.mockResolvedValue(undefined)
    const open = vi.fn()
    const onNoLaunchLink = vi.fn()
    const cleanup = listenForNativeShareImport('capacitor', open, onNoLaunchLink)
    await vi.waitFor(() => expect(onNoLaunchLink).toHaveBeenCalledOnce())
    expect(open).not.toHaveBeenCalled()
    cleanup()
  })

  it('handles the desktop launch URL and subsequent single-instance events', async () => {
    const remove = vi.fn()
    desktop.onOpenUrl.mockResolvedValue(remove)
    desktop.getCurrent.mockResolvedValue([schemeUrl])
    const open = vi.fn()
    const onNoLaunchLink = vi.fn()
    const cleanup = listenForNativeShareImport('tauri', open, onNoLaunchLink)
    await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith(shareLink))

    const [onOpenUrl] = desktop.onOpenUrl.mock.calls[0]
    onOpenUrl(['https://example.com', schemeUrl])
    expect(open).toHaveBeenCalledTimes(2)
    expect(onNoLaunchLink).not.toHaveBeenCalled()
    cleanup()
    onOpenUrl([schemeUrl])
    expect(open).toHaveBeenCalledTimes(2)
    expect(remove).toHaveBeenCalledOnce()
  })
})
