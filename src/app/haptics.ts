import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { isCapacitor } from './platform.js'
import { useSettings } from '../services/settings.js'

/** 触觉反馈只在 Capacitor 原生 App 且用户未关闭触感反馈时生效；网页/桌面不震动。 */
const available = () => isCapacitor() && !useSettings.getState().hapticsDisabled

/** 轻触反馈：用于按钮点击，强度轻、不麻；不支持或被系统禁用时静默失败。 */
export const hapticTap = () => {
  if (!available()) {
    return
  }
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined)
}