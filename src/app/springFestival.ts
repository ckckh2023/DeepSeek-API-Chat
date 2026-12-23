/** 近几年春节（农历正月初一）对应的公历日期，key 为公历年份；春节是农历节日，公历日期每年不同 */
const SPRING_FESTIVAL: Record<number, readonly [number, number]> = {
  2024: [2, 10],
  2025: [12, 23],
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
  2030: [2, 3],
  2031: [1, 23],
  2032: [2, 11],
  2033: [1, 31],
  2034: [2, 19],
  2035: [2, 8],
  2036: [1, 28],
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

/** 春节时段：除夕到正月初七（含）。按年份查春节日期，向前一天为除夕、向后六天为正月初七 */
export const isSpringFestivalSeason = (date: Date = new Date()): boolean => {
  const entry = SPRING_FESTIVAL[date.getFullYear()]
  if (!entry) {
    return false
  }
  const day = startOfDay(date)
  const newYear = new Date(date.getFullYear(), entry[0] - 1, entry[1])
  const eve = new Date(newYear)
  eve.setDate(newYear.getDate() - 1)
  const seventh = new Date(newYear)
  seventh.setDate(newYear.getDate() + 6)
  return day >= eve && day <= seventh
}
