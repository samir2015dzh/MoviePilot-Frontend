import { createI18n } from 'vue-i18n'
import zhCN from '@/locales/zh-CN'
import { describe, expect, it } from 'vitest'

describe('语言字典与界面消费契约', () => {
  it('保留帮助中的字面量并提供实际使用的占位文案', () => {
    const i18n = createI18n({ legacy: false, locale: 'zh-CN', fallbackLocale: false, messages: { 'zh-CN': zhCN } })
    expect(i18n.global.t('setting.words.customizationDesc')).toContain('{customization}')
    expect(i18n.global.t('dialog.reorganize.episodeFormatPlaceholder')).toContain('{ep}')
    expect(i18n.global.t('dialog.reorganize.episodeFormatHint')).toContain('{ep}')
    for (const key of [
      'notification.slack.oauthTokenPlaceholder',
      'notification.slack.appTokenPlaceholder',
      'notification.slack.channelPlaceholder',
      'notification.vocechat.channelIdPlaceholder',
    ]) {
      expect(i18n.global.te(key)).toBe(true)
      expect(i18n.global.t(key)).not.toBe(key)
    }
  })
})
