import { useSystemColorScheme } from '@/composables/useSystemColorScheme'
import vuetify from '@/plugins/vuetify'
import { SYSTEM_DARK_SCHEME_QUERY } from '@/utils/themePalette'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface SystemSchemeMock {
  dark: boolean
  listeners: Set<(event: MediaQueryListEvent) => void>
}

const system: SystemSchemeMock = { dark: false, listeners: new Set() }

/** 模拟操作系统切换明暗：更新匹配结果并派发 change 事件。 */
function setSystemDark(dark: boolean) {
  system.dark = dark
  system.listeners.forEach(listener =>
    listener({ matches: dark, media: SYSTEM_DARK_SCHEME_QUERY } as MediaQueryListEvent),
  )
}

function mountHost(onChange?: (colorScheme: 'light' | 'dark') => void) {
  const Host = defineComponent({
    setup() {
      const colorScheme = useSystemColorScheme(onChange)
      return () => h('span', { 'data-testid': 'scheme' }, colorScheme.value)
    },
  })

  return mount(Host, { global: { plugins: [vuetify] } })
}

beforeEach(() => {
  system.dark = false
  system.listeners.clear()
  vi.spyOn(window, 'matchMedia').mockImplementation(
    query =>
      ({
        get matches() {
          return query === SYSTEM_DARK_SCHEME_QUERY && system.dark
        },
        media: query,
        addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
          if (query === SYSTEM_DARK_SCHEME_QUERY) system.listeners.add(listener)
        },
        removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
          system.listeners.delete(listener)
        },
      }) as unknown as MediaQueryList,
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  vuetify.theme.global.name.value = 'light'
  delete document.documentElement.dataset.colorScheme
  document.documentElement.style.colorScheme = ''
})

describe('useSystemColorScheme', () => {
  it('系统为浅色时默认使用浅色主题', () => {
    const wrapper = mountHost()

    expect(wrapper.text()).toBe('light')
    expect(vuetify.theme.global.name.value).toBe('light')
    expect(document.documentElement.dataset.colorScheme).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
    wrapper.unmount()
  })

  it('系统为深色时启动即使用深色主题', () => {
    system.dark = true
    const onChange = vi.fn()
    const wrapper = mountHost(onChange)

    expect(wrapper.text()).toBe('dark')
    expect(vuetify.theme.global.name.value).toBe('dark')
    expect(vuetify.theme.current.value.dark).toBe(true)
    expect(document.documentElement.dataset.colorScheme).toBe('dark')
    expect(onChange).toHaveBeenCalledWith('dark')
    wrapper.unmount()
  })

  it('运行中跟随系统明暗实时切换，卸载后停止监听', async () => {
    const onChange = vi.fn()
    const wrapper = mountHost(onChange)
    expect(vuetify.theme.global.name.value).toBe('light')
    expect(system.listeners.size).toBeGreaterThan(0)

    setSystemDark(true)
    await nextTick()
    expect(vuetify.theme.global.name.value).toBe('dark')
    expect(document.documentElement.dataset.colorScheme).toBe('dark')
    expect(wrapper.text()).toBe('dark')
    expect(onChange).toHaveBeenLastCalledWith('dark')

    setSystemDark(false)
    await nextTick()
    expect(vuetify.theme.global.name.value).toBe('light')
    expect(document.documentElement.dataset.colorScheme).toBe('light')
    expect(onChange).toHaveBeenLastCalledWith('light')

    wrapper.unmount()
    expect(system.listeners.size).toBe(0)
  })
})
