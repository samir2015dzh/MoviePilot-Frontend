import DefaultLayout from '@/layouts/default/components/DefaultLayout.vue'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface RuntimeStoreMock {
  reconciliation: number
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
}

interface UserStoreMock {
  permissions: Record<string, unknown>
  superUser: boolean
}

const mocks = vi.hoisted(() => ({
  emptyComponent: { template: '<div><slot /></div>' },
  loadUserSettings: vi.fn(),
  navLink: {
    name: 'VerticalNavLink',
    props: ['item'],
    template: '<span data-testid="vertical-nav-link">{{ item.title }}</span>',
  },
  iconButton: {
    emits: ['click'],
    inheritAttrs: false,
    template: '<button v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>',
  },
  quickAccess: {
    props: { visible: Boolean },
    template: '<div data-testid="quick-access" :data-visible="visible ? \'true\' : \'false\'" />',
  },
  runtimeStore: undefined as RuntimeStoreMock | undefined,
  startPluginRuntime: vi.fn(),
  stopPluginRuntime: vi.fn(),
  userStore: undefined as UserStoreMock | undefined,
  verticalNavLayout: { template: '<div><slot name="navbar" /><slot name="vertical-nav-content" /></div>' },
}))

vi.mock('@layouts/components/VerticalNavLayout.vue', () => ({ default: mocks.verticalNavLayout }))
vi.mock('@layouts/components/VerticalNavLink.vue', () => ({ default: mocks.navLink }))
vi.mock('@layouts/components/VerticalNavSectionTitle.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/components/misc/LogoMark.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/components/system/SystemUpdatePrompt.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/Footer.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/HeaderTab.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/OfflinePage.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/QuickAccess.vue', () => ({ default: mocks.quickAccess }))
vi.mock('@/layouts/default/components/SearchBar.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/ShortcutBar.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/UserNotification.vue', () => ({ default: mocks.emptyComponent }))
vi.mock('@/layouts/default/components/UserProfile.vue', () => ({ default: mocks.emptyComponent }))

vi.mock('@/stores', async () => {
  const { reactive } = await import('vue')
  mocks.runtimeStore = reactive({
    reconciliation: 0,
    start: mocks.startPluginRuntime,
    stop: mocks.stopPluginRuntime,
  })
  mocks.userStore = reactive({
    permissions: {
      admin: false,
      features: {},
      manage: false,
      search: true,
      subscribe: true,
    },
    superUser: false,
  })

  return {
    useGlobalSettingsStore: () => ({
      get: vi.fn(() => false),
      loadUserSettings: mocks.loadUserSettings,
    }),
    usePluginRuntimeStore: () => mocks.runtimeStore,
    useUserStore: () => mocks.userStore,
  }
})

vi.mock('@/router/i18n-menu', () => ({
  getNavMenus: () => [
    { header: 'menu.start', title: 'Built-in dashboard', to: '/dashboard' },
    { header: 'menu.organize', title: 'File manager', to: '/filemanager', permission: 'manage' },
  ],
}))
vi.mock('@/composables/usePWA', () => ({ usePWA: () => ({ appMode: { value: false } }) }))
vi.mock('vue-i18n', async importOriginal => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('vue-router', async importOriginal => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ path: '/' }),
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('vuetify', async importOriginal => ({
  ...(await importOriginal<typeof import('vuetify')>()),
  useDisplay: () => ({ mdAndDown: { value: false } }),
}))

describe('DefaultLayout', () => {
  beforeEach(() => {
    mocks.loadUserSettings.mockReset()
    mocks.loadUserSettings.mockResolvedValue(undefined)
    mocks.startPluginRuntime.mockReset()
    mocks.stopPluginRuntime.mockReset()
    mocks.runtimeStore!.reconciliation = 0
    mocks.userStore!.permissions = {
      admin: false,
      features: {},
      manage: false,
      search: true,
      subscribe: true,
    }
    mocks.userStore!.superUser = false
  })

  it('renders built-in menus and stops the runtime on unmount', async () => {
    const wrapper = shallowMount(DefaultLayout, {
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          IconBtn: mocks.emptyComponent,
          RouterLink: mocks.emptyComponent,
          VerticalNavLayout: mocks.verticalNavLayout,
          VerticalNavLink: mocks.navLink,
        },
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Built-in dashboard')
    mocks.stopPluginRuntime.mockClear()

    wrapper.unmount()

    expect(mocks.stopPluginRuntime).toHaveBeenCalled()
  })

  it('does not poll the superuser runtime endpoint for an ordinary authenticated user', async () => {
    const wrapper = shallowMount(DefaultLayout, {
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          IconBtn: mocks.emptyComponent,
          RouterLink: mocks.emptyComponent,
          VerticalNavLayout: mocks.verticalNavLayout,
          VerticalNavLink: mocks.navLink,
        },
      },
    })
    await flushPromises()

    expect(mocks.startPluginRuntime).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('opens plugin quick access from the desktop navbar', async () => {
    mocks.userStore!.superUser = true
    const wrapper = shallowMount(DefaultLayout, {
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          IconBtn: mocks.iconButton as Component,
          QuickAccess: mocks.quickAccess,
          RouterLink: mocks.emptyComponent as Component,
          VerticalNavLayout: mocks.verticalNavLayout,
          VerticalNavLink: mocks.navLink,
        },
      },
    })
    await flushPromises()

    const launcher = wrapper.find('.plugin-launcher-btn')
    expect(launcher.exists()).toBe(true)
    expect(wrapper.get('[data-testid="quick-access"]').attributes('data-visible')).toBe('false')

    await launcher.trigger('click')

    expect(wrapper.get('[data-testid="quick-access"]').attributes('data-visible')).toBe('true')
    wrapper.unmount()
  })

  it('reloads user settings for the first runtime reconciliation and later generations', async () => {
    mocks.userStore!.superUser = true
    const wrapper = shallowMount(DefaultLayout, {
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          IconBtn: mocks.emptyComponent,
          RouterLink: mocks.emptyComponent,
          VerticalNavLayout: mocks.verticalNavLayout,
          VerticalNavLink: mocks.navLink,
        },
      },
    })
    await flushPromises()

    expect(mocks.startPluginRuntime).toHaveBeenCalled()

    mocks.runtimeStore!.reconciliation = 1
    await nextTick()
    expect(mocks.loadUserSettings).toHaveBeenCalled()
    mocks.loadUserSettings.mockClear()

    mocks.runtimeStore!.reconciliation = 2
    await nextTick()
    expect(mocks.loadUserSettings).toHaveBeenCalled()

    wrapper.unmount()
    expect(mocks.stopPluginRuntime).toHaveBeenCalledTimes(1)
  })

  it('rebuilds the menus when permissions change after mount', async () => {
    const wrapper = shallowMount(DefaultLayout, {
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          IconBtn: mocks.emptyComponent as Component,
          RouterLink: mocks.emptyComponent as Component,
          VerticalNavLayout: mocks.verticalNavLayout,
          VerticalNavLink: mocks.navLink,
        },
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Built-in dashboard')
    expect(wrapper.text()).not.toContain('File manager')

    mocks.userStore!.permissions = {
      ...mocks.userStore!.permissions,
      manage: true,
    }
    await nextTick()

    expect(wrapper.text()).toContain('File manager')
  })
})
