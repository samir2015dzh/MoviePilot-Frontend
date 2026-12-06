import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AppDialog from '../AppDialog'

vi.mock('vuetify', () => ({ useDisplay: () => ({ width: { value: 402 } }) }))
vi.mock('vuetify/components/VDialog', () => ({
  VDialog: { name: 'VuetifyDialog', props: ['transition', 'fullscreen'], template: '<div><slot /></div>' },
}))

describe('AppDialog', () => {
  it('保留业务转场，并按宽度上限收窄 fullscreen', () => {
    const wrapper = mount(AppDialog, { attrs: { transition: 'mp-dialog-transition', fullscreen: true } })
    expect(wrapper.findComponent({ name: 'VuetifyDialog' }).props()).toMatchObject({
      transition: 'mp-dialog-transition',
      fullscreen: true,
    })
    wrapper.unmount()

    const narrow = mount(AppDialog, { attrs: { fullscreen: true, maxWidth: '20rem' } })
    expect(narrow.findComponent({ name: 'VuetifyDialog' }).props('fullscreen')).toBe(false)
    narrow.unmount()
  })
})
