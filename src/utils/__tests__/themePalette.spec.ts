import {
  applyDocumentColorScheme,
  getAppliedColorScheme,
  getSystemColorScheme,
  getThemePalette,
  SYSTEM_DARK_SCHEME_QUERY,
} from '@/utils/themePalette'
import vuetify from '@/plugins/vuetify'
import { afterEach, describe, expect, it, vi } from 'vitest'

/** 用指定的系统明暗替换 matchMedia，其余查询保持不匹配。 */
function mockSystemDark(dark: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    query =>
      ({
        matches: query === SYSTEM_DARK_SCHEME_QUERY && dark,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  delete document.documentElement.dataset.colorScheme
  document.documentElement.style.colorScheme = ''
})

describe('单一浅色/深色配色', () => {
  it('Vuetify 只注册浅色与深色两套主题，主色固定为品牌紫', () => {
    expect(Object.keys(vuetify.theme.themes.value).sort()).toEqual(['dark', 'light'])
    expect(vuetify.theme.themes.value.light.dark).toBe(false)
    expect(vuetify.theme.themes.value.dark.dark).toBe(true)
    expect(vuetify.theme.themes.value.light.colors.primary).toBe('#8D51F9')
    expect(vuetify.theme.themes.value.dark.colors.primary).toBe('#8D51F9')
  })

  it('浅色与深色使用各自的不透明画布和表面', () => {
    const light = getThemePalette('light')
    const dark = getThemePalette('dark')

    expect(light).toMatchObject({ dark: false, colors: { background: '#F2F2F7', surface: '#FFFFFF' } })
    expect(dark).toMatchObject({ dark: true, colors: { background: '#0B1322', surface: '#182235' } })
    expect(light.colors['on-surface']).toBe('#18181B')
    expect(dark.colors['on-surface']).toBe('#F2F5FA')
  })

  it('返回的主题定义是副本，修改不会污染后续读取', () => {
    const palette = getThemePalette('light')
    palette.colors.primary = '#000000'
    palette.variables['border-color'] = '#000000'

    expect(getThemePalette('light').colors.primary).toBe('#8D51F9')
    expect(getThemePalette('light').variables['border-color']).toBe('#3C3C43')
  })

  it.each([
    [false, 'light'],
    [true, 'dark'],
  ] as const)('系统深色为 %s 时读取为 %s', (dark, expected) => {
    mockSystemDark(dark)

    expect(getSystemColorScheme()).toBe(expected)
    expect(getAppliedColorScheme()).toBe(expected)
  })

  it('同步根节点明暗属性与浏览器原生控件配色，已应用的明暗优先于系统回落', () => {
    mockSystemDark(false)
    applyDocumentColorScheme('dark')

    expect(document.documentElement.dataset.colorScheme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(getAppliedColorScheme()).toBe('dark')

    applyDocumentColorScheme('light')
    expect(document.documentElement.dataset.colorScheme).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })
})
