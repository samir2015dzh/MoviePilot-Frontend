import { getSystemColorScheme, getThemePalette } from '@/utils/themePalette'
import type { VuetifyOptions } from 'vuetify'

/** 只保留浅色与深色两套主题，首帧直接按系统明暗选择，运行时由 useSystemColorScheme 跟随切换。 */
const theme: VuetifyOptions['theme'] = {
  defaultTheme: getSystemColorScheme(),
  themes: { light: getThemePalette('light'), dark: getThemePalette('dark') },
}

export default theme
