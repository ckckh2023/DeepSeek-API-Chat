/** 仅需能测量顶部位置的元素（真实 HTMLElement 或测试桩均可） */
type Measurable = { getBoundingClientRect: () => { top: number } }

/**
 * 判断是否已滑过倒数第二条消息（它整体滚到可视区下方），
 * 用于控制输入框上方「回到底部」按钮的显隐。
 *
 * @param items 按 DOM 顺序排列的消息元素（末位为最新消息）
 * @param viewportBottom 滚动容器可视区底部的视口坐标（getBoundingClientRect().bottom）
 */
export const isScrolledAwayFromBottom = (
  items: ArrayLike<Measurable>,
  viewportBottom: number
): boolean => {
  if (items.length < 2) {
    return false
  }
  const secondLast = items[items.length - 2]
  return secondLast.getBoundingClientRect().top >= viewportBottom
}