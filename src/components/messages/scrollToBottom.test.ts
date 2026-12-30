import { describe, expect, it } from 'vitest'
import { isScrolledAwayFromBottom } from './scrollToBottom.js'

const item = (top: number) => ({ getBoundingClientRect: () => ({ top }) })

describe('isScrolledAwayFromBottom', () => {
  it('消息不足两条时不显示', () => {
    expect(isScrolledAwayFromBottom([], 800)).toBe(false)
    expect(isScrolledAwayFromBottom([item(700)], 800)).toBe(false)
  })

  it('倒数第二条仍在可视区内时不显示', () => {
    expect(isScrolledAwayFromBottom([item(100), item(700)], 800)).toBe(false)
  })

  it('倒数第二条滚到可视区下方时显示', () => {
    expect(isScrolledAwayFromBottom([item(900), item(1000)], 800)).toBe(true)
  })

  it('以倒数第二条为准，最后一条更靠下也不影响', () => {
    expect(isScrolledAwayFromBottom([item(100), item(900), item(1000)], 800)).toBe(true)
    expect(isScrolledAwayFromBottom([item(100), item(500), item(1200)], 800)).toBe(false)
  })
})