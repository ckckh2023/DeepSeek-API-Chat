import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyAppIcon, readAppIconId, syncAppIconWithNative } from './appIcons.js'
import { appIconPlugin } from '../plugins/app-icon/index.js'
import { useSettings } from '../services/settings.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('readAppIconId', () => {
  it('未配置或脏数据回退到默认卡通图标 deepseek', () => {
    expect(readAppIconId(undefined)).toBe('deepseek')
    expect(readAppIconId(null)).toBe('deepseek')
    expect(readAppIconId({})).toBe('deepseek')
    expect(readAppIconId({ icon: 'unknown' })).toBe('deepseek')
    expect(readAppIconId({ icon: 123 })).toBe('deepseek')
  })

  it('保留合法选择', () => {
    expect(readAppIconId({ icon: 'deepseek' })).toBe('deepseek')
    expect(readAppIconId({ icon: 'gpt' })).toBe('gpt')
    expect(readAppIconId({ icon: 'gemini' })).toBe('gemini')
    expect(readAppIconId({ icon: 'doubao' })).toBe('doubao')
  })
})

describe('applyAppIcon', () => {
  it('没有原生桥时静默跳过', () => {
    vi.stubGlobal('window', {})
    expect(() => applyAppIcon('gpt')).not.toThrow()
  })

  it('有安卓原生桥时按 id 调用原生', () => {
    const setAppIcon = vi.fn()
    vi.stubGlobal('window', { SystemBars: { setAppIcon } })
    applyAppIcon('doubao')
    expect(setAppIcon).toHaveBeenCalledWith('doubao')
  })

  it('有 iOS 原生桥时通过 WKScriptMessageHandler 发送 id', () => {
    const postMessage = vi.fn()
    vi.stubGlobal('window', { webkit: { messageHandlers: { appIcon: { postMessage } } } })
    applyAppIcon('gemini')
    expect(postMessage).toHaveBeenCalledWith('gemini')
  })
})

describe('syncAppIconWithNative', () => {
  it('插件关闭时恢复默认图标，即使之前选过卡通图标', () => {
    const setAppIcon = vi.fn()
    vi.stubGlobal('window', { SystemBars: { setAppIcon } })
    useSettings.setState({
      pluginSettings: { 'app-icon': { enabled: false, config: { icon: 'gpt' } } },
    })
    syncAppIconWithNative()
    expect(setAppIcon).toHaveBeenCalledWith('default')
  })

  it('插件开启时同步选中的图标；没选过用 deepseek', () => {
    const setAppIcon = vi.fn()
    vi.stubGlobal('window', { SystemBars: { setAppIcon } })
    useSettings.setState({
      pluginSettings: { 'app-icon': { enabled: true, config: { icon: 'gemini' } } },
    })
    syncAppIconWithNative()
    expect(setAppIcon).toHaveBeenLastCalledWith('gemini')
    useSettings.setState({ pluginSettings: { 'app-icon': { enabled: true } } })
    syncAppIconWithNative()
    expect(setAppIcon).toHaveBeenLastCalledWith('deepseek')
  })
})

describe('appIconPlugin', () => {
  it('只提供设置项，不注入任何提示词', () => {
    expect(
      appIconPlugin.apply({ system: 'system', messages: [], config: { icon: 'gpt' } })
    ).toBeUndefined()
  })
})
