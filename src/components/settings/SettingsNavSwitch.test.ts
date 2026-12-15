import { describe, expect, it } from 'vitest'
import { velocityOf } from './SettingsNavSwitch.js'

/** 构造相对同一基准时间的采样点，模拟 pointer 事件的时间戳 */
const samplesAt = (base: number, points: [x: number, agoMs: number][]) =>
  points.map(([x, agoMs]) => ({ x, t: base - agoMs }))

describe('SettingsNavSwitch velocityOf', () => {
  it('先慢拖再突然加速甩出：末端瞬时速度不能被窗口平均稀释', () => {
    // 前 75ms 只移动 5px，最后 20ms 突然移动 20px（1px/ms 的快甩）
    // 旧实现只看窗口平均：25px / 95ms ≈ 0.26，低于阈值导致快甩不换档
    const v = velocityOf(samplesAt(performance.now(), [[0, 95], [5, 20], [25, 0]]))
    expect(v).toBeCloseTo(1, 5)
  })

  it('快甩末端减速：保留窗口平均的高速', () => {
    // 前 75ms 移动 240px，最后 20ms 只移动 2px（自然甩动末端减速）
    const v = velocityOf(samplesAt(performance.now(), [[0, 95], [240, 20], [242, 0]]))
    expect(v).toBeCloseTo(242 / 95, 5)
  })

  it('慢速拖动：速度低于甩动阈值', () => {
    const v = velocityOf(samplesAt(performance.now(), [[0, 95], [20, 0]]))
    expect(v).toBeCloseTo(20 / 95, 5)
    expect(Math.abs(v)).toBeLessThan(0.35)
  })

  it('向左快甩：速度为负，方向用于决定切到上一档', () => {
    const v = velocityOf(samplesAt(performance.now(), [[100, 95], [95, 20], [75, 0]]))
    expect(v).toBeCloseTo(-1, 5)
  })

  it('停顿超过采样窗口后松手：不保留惯性，按落点位置落位', () => {
    const v = velocityOf(samplesAt(performance.now(), [[0, 300], [100, 200], [100, 0]]))
    expect(v).toBe(0)
  })

  it('采样点不足两个：返回 0', () => {
    expect(velocityOf([])).toBe(0)
    expect(velocityOf(samplesAt(performance.now(), [[10, 0]]))).toBe(0)
  })
})