import type { Plugin } from '@/api/types'
import PluginDataDialog from '@/components/dialog/PluginDataDialog.vue'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { defineComponent, h, type PropType } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const apiGet = vi.fn()

  return {
    api: { get: apiGet },
    apiGet,
  }
})

vi.mock('@/api', () => ({
  default: mocks.api,
}))

vi.mock('@/composables/usePWA', () => ({
  usePWA: () => ({ appMode: false }),
}))

const plugin: Plugin = {
  id: 'DemoPlugin',
  plugin_name: '演示插件',
}

const DialogStub = defineComponent({
  name: 'VDialog',
  props: {
    maxWidth: String,
  },
  setup:
    (props, { slots }) =>
    () =>
      h(
        'section',
        { class: 'v-overlay--active v-dialog', 'data-max-width': props.maxWidth, role: 'dialog' },
        slots.default?.(),
      ),
})

const LoadingBannerStub = defineComponent({
  name: 'LoadingBanner',
  setup: () => () => h('div', '正在加载'),
})

const CloseButtonStub = defineComponent({
  name: 'VDialogCloseBtn',
  setup:
    (_, { attrs }) =>
    () =>
      h('button', { ...attrs, 'aria-label': '关闭', type: 'button' }),
})

const FabStub = defineComponent({
  name: 'VFab',
  setup:
    (_, { attrs }) =>
    () =>
      h('button', { ...attrs, 'aria-label': '切换配置', type: 'button' }),
})

const PageRenderStub = defineComponent({
  name: 'PageRender',
  props: {
    config: { type: Object as PropType<Record<string, unknown>>, required: true },
  },
  emits: ['action'],
  setup:
    (props, { emit }) =>
    () =>
      h('button', { onClick: () => emit('action'), type: 'button' }, String(props.config.component)),
})

async function renderDialog(showSwitch = true) {
  return renderWithProviders(PluginDataDialog, {
    props: { modelValue: true, plugin, show_switch: showSwitch },
    global: {
      stubs: {
        LoadingBanner: LoadingBannerStub,
        PageRender: PageRenderStub,
        VDialog: DialogStub,
        VDialogCloseBtn: CloseButtonStub,
        VFab: FabStub,
      },
    },
  })
}

describe('PluginDataDialog', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('distinguishes an empty Vuetify page from a failed load and retries in place', async () => {
    mocks.apiGet.mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValueOnce({
      page: [],
      render_mode: 'vuetify',
    })

    await renderDialog()

    expect(await screen.findByText('插件数据加载失败，请稍后重试')).toBeInTheDocument()
    expect(screen.queryByText('此插件没有详情页面')).not.toBeInTheDocument()

    await fireEvent.click(screen.getByRole('button', { name: '重试' }))

    expect(await screen.findByText('此插件没有详情页面')).toBeInTheDocument()
    expect(mocks.apiGet).toHaveBeenCalledTimes(2)
  })

  it('renders Vuetify page definitions and reloads them after an action', async () => {
    mocks.apiGet
      .mockResolvedValueOnce({ page: [{ component: 'VBtn' }], render_mode: 'vuetify' })
      .mockResolvedValueOnce({ page: [{ component: 'VChip' }], render_mode: 'vuetify' })

    const result = await renderDialog()

    await fireEvent.click(await screen.findByRole('button', { name: 'VBtn' }))
    expect(await screen.findByRole('button', { name: 'VChip' })).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '切换配置' }))
    await fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(mocks.apiGet).toHaveBeenCalledTimes(2)
    expect(result.emitted().switch).toHaveLength(1)
    expect(result.emitted().close).toHaveLength(1)
  })

  it('treats an unsupported render mode as a load error instead of a blank dialog', async () => {
    mocks.apiGet.mockResolvedValue({ render_mode: 'legacy' })

    await renderDialog()

    expect(await screen.findByText('插件数据加载失败，请稍后重试')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('此插件没有详情页面')).not.toBeInTheDocument())
  })
})
