import { describe, expect, it } from 'vitest'
import { chatModeSwitchedKey, nextChatMode } from './SessionModeSwitcher.js'

describe('SessionModeSwitcher 单击切换', () => {
  it('快速模式单击后切到专家模式，并提示专家模式', () => {
    expect(nextChatMode('flash')).toBe('pro')
    expect(chatModeSwitchedKey('pro')).toBe('chatModeSwitchedPro')
  })

  it('专家模式单击后切回快速模式，并提示快速模式', () => {
    expect(nextChatMode('pro')).toBe('flash')
    expect(chatModeSwitchedKey('flash')).toBe('chatModeSwitchedFlash')
  })
})