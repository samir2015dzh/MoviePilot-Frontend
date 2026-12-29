import { dynamicButtonRegistry } from '@/composables/dynamicButtonRegistry'
import { useDynamicButton } from '@/composables/useDynamicButton'
import { mount } from '@vue/test-utils'
import { defineComponent, h, KeepAlive, nextTick, ref, type Ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  route: { path: '/old' },
}))

vi.mock('vue-router', async importOriginal => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => mocks.route,
}))

const wrappers: ReturnType<typeof mount>[] = []

function mountPage(page: ReturnType<typeof defineComponent>) {
  const wrapper = mount(page)
  wrappers.push(wrapper)
  return wrapper
}

function createPage(icon: string | Ref<string>) {
  return defineComponent({
    setup() {
      useDynamicButton({ icon })

      return () => h('div')
    },
  })
}

beforeEach(() => {
  mocks.route.path = '/old'
  dynamicButtonRegistry.unregister()
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  dynamicButtonRegistry.unregister()
})

describe('useDynamicButton', () => {
  it('registers on mount and clears on unmount', () => {
    const wrapper = mountPage(createPage('mdi-old'))

    expect(dynamicButtonRegistry.registration.value).toMatchObject({
      button: { icon: 'mdi-old', routePath: '/old' },
      ownerId: expect.any(String),
    })

    wrapper.unmount()
    expect(dynamicButtonRegistry.registration.value).toBeNull()
  })

  it('keeps the newer page button after the older page is removed', async () => {
    const showOld = ref(true)
    const showNew = ref(false)
    const OldPage = createPage('mdi-old')
    const NewPage = createPage('mdi-new')
    const Host = defineComponent({
      setup() {
        return () => h('div', [showOld.value ? h(OldPage) : null, showNew.value ? h(NewPage) : null])
      },
    })
    const wrapper = mount(Host)
    wrappers.push(wrapper)

    const oldOwner = dynamicButtonRegistry.registration.value?.ownerId
    showNew.value = true
    await nextTick()
    const newOwner = dynamicButtonRegistry.registration.value?.ownerId

    expect(newOwner).not.toBe(oldOwner)
    expect(dynamicButtonRegistry.registration.value?.button.icon).toBe('mdi-new')

    showOld.value = false
    await nextTick()

    expect(dynamicButtonRegistry.registration.value?.button.icon).toBe('mdi-new')
    expect(dynamicButtonRegistry.registration.value?.ownerId).toBe(newOwner)
  })

  it('updates icon without changing the page owner', async () => {
    const icon = ref('mdi-old')
    const wrapper = mountPage(createPage(icon))
    const ownerId = dynamicButtonRegistry.registration.value?.ownerId

    icon.value = 'mdi-new'
    await nextTick()

    expect(dynamicButtonRegistry.registration.value).toMatchObject({
      button: { icon: 'mdi-new' },
      ownerId,
    })

    wrapper.unmount()
  })

  it('withdraws the button while the page is kept alive in the background', async () => {
    const active = ref(true)
    const icon = ref('mdi-old')
    const Page = createPage(icon)
    mountPage(defineComponent({ setup: () => () => h(KeepAlive, () => (active.value ? h(Page) : h('i'))) }))
    expect(dynamicButtonRegistry.registration.value?.button.icon).toBe('mdi-old')

    active.value = false
    await nextTick()
    icon.value = 'mdi-new'
    await nextTick()
    expect(dynamicButtonRegistry.registration.value).toBeNull()

    active.value = true
    await nextTick()
    expect(dynamicButtonRegistry.registration.value?.button.icon).toBe('mdi-new')
  })
})
