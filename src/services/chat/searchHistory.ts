import { create } from 'zustand'

const KEY = 'deepseek-api-chat:search-history'
/** 最多保留的历史条数，越新的越靠前 */
const MAX_TERMS = 10
/** 单条关键词最大长度，超出直接截断，避免个别超长查询撑破标签 */
const MAX_TERM_LENGTH = 50

const sanitize = (value: string) => value.trim().slice(0, MAX_TERM_LENGTH)

const read = (): string[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(value)) {
      return []
    }
    const terms = value
      .filter((term): term is string => typeof term === 'string')
      .map(sanitize)
      .filter(Boolean)
    return [...new Set(terms)].slice(0, MAX_TERMS)
  } catch {
    return []
  }
}

const write = (terms: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(terms))
  } catch {
    // 无法持久化时只保留本次打开期间的历史
  }
}

/** 本机搜索历史，存 localStorage；与置顶、字号等本机偏好同类，顺序即展示顺序 */
export const useSearchHistory = create(() => ({ terms: read() }))

const apply = (terms: string[]) => {
  write(terms)
  useSearchHistory.setState({ terms })
}

/** 记录一次真正用过的搜索词：去重、置顶、截断、限条数 */
export const recordSearchTerm = (term: string) => {
  const value = sanitize(term)
  if (!value) {
    return
  }
  const current = useSearchHistory.getState().terms
  apply([value, ...current.filter((item) => item !== value)].slice(0, MAX_TERMS))
}

/** 清空全部搜索历史 */
export const clearSearchHistory = () => apply([])