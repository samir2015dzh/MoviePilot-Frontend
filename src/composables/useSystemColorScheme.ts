import { usePreferredDark } from '@vueuse/core'
import { computed, watch } from 'vue'
import { useTheme } from 'vuetify'
import { applyDocumentColorScheme, type ThemeColorScheme } from '@/utils/themePalette'

/**
 * 让 Vuetify 主题与文档根节点跟随系统明暗：默认浅色，系统切到深色时实时切换，无需刷新。
 * 应用内没有主题选择或持久化，系统外观是唯一来源。
 */
export function useSystemColorScheme(onChange?: (colorScheme: ThemeColorScheme) => void) {
  const theme = useTheme()
  const prefersDark = usePreferredDark()
  const colorScheme = computed<ThemeColorScheme>(() => (prefersDark.value ? 'dark' : 'light'))

  watch(
    colorScheme,
    value => {
      theme.global.name.value = value
      applyDocumentColorScheme(value)
      onChange?.(value)
    },
    { immediate: true, flush: 'sync' },
  )

  return colorScheme
}
