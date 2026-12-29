import { DOMWrapper, shallowMount } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import Footer from '../Footer.vue'
import { dynamicButtonRegistry } from '@/composables/dynamicButtonRegistry'

const mocks = vi.hoisted(() => ({ route: { path: '/dashboard' } }))
vi.mock('vue-router', async original => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => reactive(mocks.route),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('vuetify', async original => ({
  ...(await original<typeof import('vuetify')>()),
  useDisplay: () => ({ smAndDown: ref(false) }),
}))
vi.mock('@/composables/usePWA', () => ({ usePWA: () => ({ appMode: ref(true) }) }))
vi.mock('@/composables/useLaunchLoading', () => ({ useLaunchLoading: () => ({ isLaunchLoading: ref(false) }) }))
vi.mock('@/stores', () => ({ useUserStore: () => ({ userID: 1, superUser: true, permissions: {} }) }))
vi.mock('@/router/i18n-menu', () => ({ getNavMenus: () => [] }))

const wrappers: ReturnType<typeof shallowMount>[] = []
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  dynamicButtonRegistry.unregister()
  vi.useRealTimers()
})

describe('Footer shared registration integration', () => {
  function accessory() {
    const element = document.querySelector<HTMLElement>('[data-footer-nav-role="accessory"]')
    if (!element) throw new Error('Dock accessory must remain mounted')
    return new DOMWrapper(element)
  }

  function mountFooter() {
    const wrapper = shallowMount(Footer, {
      global: {
        plugins: [createVuetify()],
        renderStubDefaultSlot: true,
        stubs: { Teleport: false, VCard: false },
      },
    })
    wrappers.push(wrapper)
    return wrapper
  }

  it('loads the real registry and keeps its accessory element across replacements and absence', async () => {
    vi.useFakeTimers()
    mountFooter()
    const element = accessory().element
    const action = vi.fn()
    expect(accessory().classes()).toContain('footer-nav-card--collapsed')

    dynamicButtonRegistry.register({ icon: 'mdi-plus', action, show: true }, 'first')
    await nextTick()
    expect(accessory().element).toBe(element)
    expect(accessory().classes()).not.toContain('footer-nav-card--collapsed')

    dynamicButtonRegistry.register({ icon: 'mdi-cog', action, show: true }, 'second')
    dynamicButtonRegistry.unregister('first')
    await nextTick()
    expect(dynamicButtonRegistry.registration.value?.ownerId).toBe('second')
    expect(accessory().element).toBe(element)

    dynamicButtonRegistry.unregister('second')
    await nextTick()
    expect(accessory().attributes('aria-hidden')).toBe('true')
    expect(accessory().classes()).not.toContain('footer-nav-card--collapsed')
    await vi.advanceTimersByTimeAsync(120)
    expect(accessory().element).toBe(element)
    expect(accessory().classes()).toContain('footer-nav-card--collapsed')
  })

  it('hands off the visual shell without re-entry while stale commands are disabled immediately', async () => {
    vi.useFakeTimers()
    mountFooter()
    dynamicButtonRegistry.register({ icon: 'mdi-plus', action: vi.fn(), show: true }, 'first')
    await nextTick()
    dynamicButtonRegistry.unregister('first')
    await nextTick()
    expect(accessory().attributes('aria-hidden')).toBe('true')
    await vi.advanceTimersByTimeAsync(60)
    dynamicButtonRegistry.register({ icon: 'mdi-cog', action: vi.fn(), show: true }, 'second')
    await vi.advanceTimersByTimeAsync(200)
    expect(accessory().classes()).not.toContain('footer-nav-card--collapsed')
    expect(accessory().attributes('aria-hidden')).toBeUndefined()
  })
})
