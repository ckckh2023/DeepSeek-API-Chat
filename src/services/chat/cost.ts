import type { ChatModel } from '../api/types.js'
import { isPeakTime } from '../../utils/peakValley.js'
import type { TokenUsageSummary } from './usage.js'

/** 单个计价档：命中输入 / 未命中输入 / 输出的单价（元 / 百万 tokens） */
type PriceTier = { hit: number; miss: number; output: number }

/**
 * 官方价格（元 / 百万 tokens），空闲时段为高峰时段的一半。
 * 来源：api-docs.deepseek.com/zh-cn/quick_start/pricing（官方调价时同步更新此处）。
 */
const PRICING: Record<'flash' | 'pro', { peak: PriceTier; off: PriceTier }> = {
  flash: {
    peak: { hit: 0.04, miss: 2, output: 8 },
    off: { hit: 0.02, miss: 1, output: 4 },
  },
  pro: {
    peak: { hit: 0.3, miss: 9, output: 27 },
    off: { hit: 0.15, miss: 4.5, output: 13.5 },
  },
}

const priceKey = (model: ChatModel | null): 'flash' | 'pro' | null =>
  model === 'deepseek-flash' ? 'flash' : model === 'deepseek-v4-pro' ? 'pro' : null

/**
 * 按官方价格估算一次请求的开销（元）。
 * 模型未知（导入记录 / 自定义端点）时返回 null，由调用方隐藏该行。
 */
export const estimateUsageCost = (
  model: ChatModel | null,
  at: Date,
  usage: Pick<TokenUsageSummary, 'cachedTokens' | 'uncachedTokens' | 'outputTokens'>,
): number | null => {
  const key = priceKey(model)
  if (key === null) {
    return null
  }
  const price = PRICING[key][isPeakTime(at) ? 'peak' : 'off']
  const cost =
    usage.cachedTokens * price.hit +
    usage.uncachedTokens * price.miss +
    usage.outputTokens * price.output
  return cost / 1_000_000
}