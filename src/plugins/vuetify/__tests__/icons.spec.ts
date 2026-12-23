import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

const bundle = vi.hoisted(() => ({ release: () => {} }))

vi.mock('@/@iconify/icons-bundle', async () => {
  await new Promise<void>(resolve => {
    bundle.release = resolve
  })
  const { addCollection } = await import('@iconify/vue')
  addCollection({ prefix: 'mdi', icons: { cat: { body: '<path d="M1 1"/>' } }, width: 24, height: 24 })
  return {}
})

describe('iconify icon set', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('waits for the local bundle instead of requesting the online icon service', async () => {
    const request = vi.fn(() => Promise.reject(new Error('offline')))
    vi.stubGlobal('fetch', request)
    const { iconify } = await import('../icons')
    const { loadIconBundle } = await import('../iconBundle')
    const wrapper = mount(() => h(iconify.component, { icon: 'mdi-cat' }))
    await nextTick()
    expect(wrapper.find('svg').exists()).toBe(true)
    expect(wrapper.find('path').exists()).toBe(false)

    const loading = loadIconBundle()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(wrapper.find('path').exists()).toBe(false)
    expect(request).not.toHaveBeenCalled()

    bundle.release()
    await loading
    await nextTick()
    expect(wrapper.find('path').exists()).toBe(true)
    expect(request).not.toHaveBeenCalled()
  })
})
