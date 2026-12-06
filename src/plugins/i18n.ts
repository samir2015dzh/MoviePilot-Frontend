import { createI18n } from 'vue-i18n'
import zhCN from '@/locales/zh-CN'

/** 界面唯一语言；同时作为请求头、SSE `locale` 参数与插件环境快照的语言值。 */
export const APP_LOCALE = 'zh-CN'

const i18n = createI18n({
  legacy: false, // 使用组合式API
  locale: APP_LOCALE,
  messages: {
    [APP_LOCALE]: zhCN,
  },
  silentTranslationWarn: true,
  silentFallbackWarn: true,
})

export default i18n
