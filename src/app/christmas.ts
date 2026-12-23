/** 圣诞主题时段：以 12 月 25 日为中心的三天，即 24、25、26 日 */
export const isChristmasSeason = (date: Date = new Date()): boolean => {
  // getMonth 从 0 开始，12 月是 11
  return date.getMonth() === 11 && (date.getDate() === 24 || date.getDate() === 25 || date.getDate() === 26)
}
