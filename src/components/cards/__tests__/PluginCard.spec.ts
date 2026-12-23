import type { Plugin } from '@/api/types'
import PluginCard from '@/components/cards/PluginCard.vue'
import { usePluginRuntimeStore } from '@/stores/pluginRuntime'
import { usePluginSidebarNavStore } from '@/stores/pluginSidebarNav'
import { normalizePluginAccentColor } from '@/utils/accentColor'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { defineComponent } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  accentFromImage: vi.fn(),
  apiGet: vi.fn(),
  confirm: vi.fn(),
  dialogCloses: [] as Array<ReturnType<typeof vi.fn>>,
  dialogUpdates: [] as Array<ReturnType<typeof vi.fn>>,
  openSharedDialog: vi.fn(),
  reloadPluginRuntime: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: mocks.apiGet,
  }),
}))

vi.mock('@/composables/useConfirm', () => ({
  useConfirm: () => mocks.confirm,
}))

vi.mock('@/composables/useSharedDialog', () => ({
  openSharedDialog: (...args: unknown[]) => mocks.openSharedDialog(...args),
}))

vi.mock('@/api/pluginCapabilities', () => ({
  reloadPluginRuntime: mocks.reloadPluginRuntime,
}))

vi.mock('@/@core/utils/image', () => ({
  extractDominantColor: mocks.accentFromImage,
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({ error: mocks.toastError, success: mocks.toastSuccess, warning: mocks.toastWarning }),
}))

const plugin: Plugin = {
  id: 'DemoPlugin',
  plugin_name: '演示插件',
  plugin_desc: '用于测试插件生命周期',
  plugin_version: '1.0.0',
  plugin_author: 'MoviePilot',
  installed: true,
  is_enabled: true,
  runtime_status: 'active',
  state: true,
}

const ImageStub = defineComponent({
  name: 'VImg',
  emits: ['error', 'load'],
  template:
    '<button data-testid="plugin-image" @click="$emit(\'load\')" @contextmenu.prevent="$emit(\'error\')"><img /></button>',
})

/** 展开插件卡片一级菜单及其中的高级操作二级菜单。 */
async function openAdvancedActions(container: Element) {
  await fireEvent.click(container.querySelector<HTMLButtonElement>('.plugin-card__menu')!)
  await fireEvent.click(await screen.findByTestId('plugin-advanced-menu'))
}

describe('PluginCard lifecycle actions', () => {
  beforeEach(() => {
    mocks.accentFromImage.mockReset().mockResolvedValue('#123456')
    mocks.apiGet.mockReset()
    mocks.confirm.mockReset().mockResolvedValue(true)
    mocks.dialogCloses.length = 0
    mocks.dialogUpdates.length = 0
    mocks.openSharedDialog.mockReset().mockImplementation(() => {
      const close = vi.fn()
      const updateProps = vi.fn()
      mocks.dialogCloses.push(close)
      mocks.dialogUpdates.push(updateProps)
      return {
        close,
        id: mocks.dialogCloses.length,
        updateProps,
      }
    })
    mocks.reloadPluginRuntime.mockReset()
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
    mocks.toastWarning.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('resets plugin data only after confirmation and refreshes navigation on success', async () => {
    mocks.apiGet.mockResolvedValue({ success: true })
    const { container, emitted, pinia } = await renderWithProviders(PluginCard, { props: { plugin } })
    const sidebarStore = usePluginSidebarNavStore(pinia)
    vi.mocked(sidebarStore.ensureSidebarNav).mockResolvedValue(undefined)

    await fireEvent.click(container.querySelector<HTMLButtonElement>('.plugin-card__menu')!)
    await fireEvent.click(await screen.findByText('重置'))

    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('plugin/reset/DemoPlugin'))
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('演示插件') }),
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('插件 演示插件 已重置')
    expect(sidebarStore.ensureSidebarNav).toHaveBeenCalledWith(true)
    expect(emitted().save).toHaveLength(1)
  })

  it('reports reset business and HTTP failures without emitting save', async () => {
    mocks.apiGet.mockResolvedValueOnce({ success: false, message: '无法清理数据' })
    const businessFailed = await renderWithProviders(PluginCard, { props: { plugin } })
    await fireEvent.click(businessFailed.container.querySelector<HTMLButtonElement>('.plugin-card__menu')!)
    await fireEvent.click(await screen.findByText('重置'))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('插件 演示插件 重置失败：无法清理数据'))
    expect(businessFailed.emitted()).not.toHaveProperty('save')
    businessFailed.unmount()

    mocks.apiGet.mockRejectedValueOnce(new Error('network unavailable'))
    const httpFailed = await renderWithProviders(PluginCard, { props: { plugin } })
    await fireEvent.click(httpFailed.container.querySelector<HTMLButtonElement>('.plugin-card__menu')!)
    await fireEvent.click(await screen.findByText('重置'))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('插件 演示插件 重置失败：服务器连接失败'))
    expect(httpFailed.emitted()).not.toHaveProperty('save')
  })

  it('opens data and config surfaces with reciprocal switch contracts', async () => {
    const { container, emitted } = await renderWithProviders(PluginCard, {
      props: { plugin: { ...plugin, has_page: true } },
    })

    await fireEvent.click(container.querySelector('.v-card')!)
    expect(mocks.openSharedDialog.mock.calls[0][1]).toMatchObject({
      plugin: expect.objectContaining({ id: 'DemoPlugin' }),
    })
    expect(mocks.openSharedDialog.mock.calls[0][3]).toEqual({ closeOn: ['close', 'switch'] })

    const dataEvents = mocks.openSharedDialog.mock.calls[0][2] as { switch: () => void }
    dataEvents.switch()
    expect(mocks.openSharedDialog.mock.calls[1][3]).toEqual({ closeOn: ['close', 'save', 'switch'] })

    const configEvents = mocks.openSharedDialog.mock.calls[1][2] as { save: () => void; switch: () => void }
    configEvents.save()
    expect(emitted().save).toHaveLength(1)
    configEvents.switch()
    expect(mocks.openSharedDialog).toHaveBeenCalledTimes(3)
  })

  it('handles image lifecycle and ignores card clicks while sorting', async () => {
    mocks.accentFromImage.mockResolvedValueOnce(undefined).mockResolvedValueOnce('#123456')
    const { container } = await renderWithProviders(PluginCard, {
      props: {
        plugin: { ...plugin, plugin_icon: 'https://example.com/plugin.png' },
        sortable: true,
      },
      global: { stubs: { VImg: ImageStub } },
    })
    const [image, authorImage] = screen.getAllByTestId('plugin-image')
    await fireEvent.click(image)
    await waitFor(() => expect(mocks.accentFromImage).toHaveBeenCalled())
    expect(
      container.querySelector<HTMLElement>('.plugin-card')?.style.getPropertyValue('--plugin-card-accent-rgb'),
    ).toBe('')
    await fireEvent.contextMenu(image)
    await fireEvent.click(image)
    await waitFor(() => expect(mocks.accentFromImage).toHaveBeenCalledTimes(2))
    expect(
      container.querySelector<HTMLElement>('.plugin-card')?.style.getPropertyValue('--plugin-card-accent-rgb'),
    ).toBe(normalizePluginAccentColor('#123456')?.rgb)
    await fireEvent.contextMenu(image)
    expect(
      container.querySelector<HTMLElement>('.plugin-card')?.style.getPropertyValue('--plugin-card-accent-rgb'),
    ).toBe('')
    await fireEvent.click(authorImage)
    await fireEvent.click(container.querySelector('.v-card')!)
    expect(mocks.openSharedDialog).not.toHaveBeenCalled()
  })

  it('opens the shared log dialog from the menu', async () => {
    const { container } = await renderWithProviders(PluginCard, { props: { plugin } })
    await fireEvent.click(container.querySelector<HTMLButtonElement>('.plugin-card__menu')!)
    await fireEvent.click(await screen.findByText('查看日志'))

    expect(mocks.openSharedDialog).toHaveBeenCalledWith(
      expect.any(Object),
      { plugin },
      {},
      { closeOn: ['close', 'update:modelValue'] },
    )
  })

  it('opens the shared read-only runtime capabilities dialog from the menu', async () => {
    const { container } = await renderWithProviders(PluginCard, { props: { plugin } })
    await fireEvent.click(container.querySelector<HTMLButtonElement>('.plugin-card__menu')!)
    expect(screen.queryByText('命令和定时服务')).not.toBeInTheDocument()
    await fireEvent.click(await screen.findByTestId('plugin-advanced-menu'))
    await fireEvent.click(await screen.findByText('命令和定时服务'))

    expect(mocks.openSharedDialog).toHaveBeenCalledWith(
      expect.any(Object),
      { plugin },
      {},
      { closeOn: ['close', 'update:modelValue'] },
    )
  })

  it('opens the shared redacted data diagnostics dialog from the menu', async () => {
    const { container } = await renderWithProviders(PluginCard, { props: { plugin } })
    await openAdvancedActions(container)
    await fireEvent.click(await screen.findByText('已保存的数据'))

    expect(mocks.openSharedDialog).toHaveBeenCalledWith(
      expect.any(Object),
      { plugin },
      {},
      { closeOn: ['close', 'update:modelValue'] },
    )
  })

  it('opens the log level dialog from the menu with the card plugin', async () => {
    const { container } = await renderWithProviders(PluginCard, { props: { plugin } })
    await openAdvancedActions(container)
    await fireEvent.click(await screen.findByText('日志等级'))

    expect(mocks.openSharedDialog).toHaveBeenCalledWith(
      expect.any(Object),
      { plugin },
      {},
      { closeOn: ['close', 'update:modelValue'] },
    )
  })

  it('reloads an installed plugin and refreshes runtime, list and dynamic navigation facts', async () => {
    mocks.reloadPluginRuntime.mockResolvedValueOnce(undefined)
    const { container, emitted, pinia } = await renderWithProviders(PluginCard, { props: { plugin } })
    const runtimeStore = usePluginRuntimeStore(pinia)
    const sidebarStore = usePluginSidebarNavStore(pinia)
    vi.spyOn(runtimeStore, 'refreshNow').mockResolvedValue(undefined)
    vi.mocked(sidebarStore.ensureSidebarNav).mockResolvedValue(undefined)

    await openAdvancedActions(container)
    await fireEvent.click(await screen.findByText('重新加载'))

    await waitFor(() => expect(mocks.reloadPluginRuntime).toHaveBeenCalledWith('DemoPlugin'))
    expect(runtimeStore.refreshNow).toHaveBeenCalledOnce()
    expect(sidebarStore.ensureSidebarNav).toHaveBeenCalledWith(true)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('插件 演示插件 已重新加载')
    expect(emitted().save).toHaveLength(1)
  })

  it('prevents a second reload while the first request is still running', async () => {
    let resolveReload!: () => void
    mocks.reloadPluginRuntime.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveReload = resolve
        }),
    )
    const { container, pinia } = await renderWithProviders(PluginCard, { props: { plugin } })
    const runtimeStore = usePluginRuntimeStore(pinia)
    vi.spyOn(runtimeStore, 'refreshNow').mockResolvedValue(undefined)

    const menuButton = container.querySelector<HTMLButtonElement>('.plugin-card__menu')!
    await openAdvancedActions(container)
    await fireEvent.click(await screen.findByText('重新加载'))
    await fireEvent.click(menuButton)
    await fireEvent.click(await screen.findByTestId('plugin-advanced-menu'))
    const pendingReloadItem = (await screen.findByText('重新加载')).closest('.v-list-item')

    expect(pendingReloadItem).toHaveClass('v-list-item--disabled')
    await fireEvent.click(pendingReloadItem!)
    expect(mocks.reloadPluginRuntime).toHaveBeenCalledOnce()

    resolveReload()
    await waitFor(() => expect(runtimeStore.refreshNow).toHaveBeenCalledOnce())
  })

  it('keeps terminal load failures reloadable and reports reload errors without refreshing', async () => {
    mocks.reloadPluginRuntime.mockRejectedValueOnce(new Error('network unavailable'))
    const { container, emitted, pinia } = await renderWithProviders(PluginCard, {
      props: { plugin: { ...plugin, runtime_status: 'load_failed' } },
    })
    const runtimeStore = usePluginRuntimeStore(pinia)
    vi.spyOn(runtimeStore, 'refreshNow').mockResolvedValue(undefined)

    await openAdvancedActions(container)
    await fireEvent.click(await screen.findByText('重新加载'))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('插件 演示插件 重新加载失败：服务器连接失败'))
    expect(runtimeStore.refreshNow).not.toHaveBeenCalled()
    expect(emitted()).not.toHaveProperty('save')
  })

  it('opens plugin detail from an external action exactly once', async () => {
    const { emitted, rerender } = await renderWithProviders(PluginCard, {
      props: { plugin },
    })

    await rerender({ plugin, action: 'detail' })
    await waitFor(() => expect(mocks.openSharedDialog).toHaveBeenCalledOnce())
    expect(emitted().actionDone).toHaveLength(1)
  })

  it('要求打开设置时，带数据页的插件也直接打开设置', async () => {
    const withPage = { ...plugin, has_page: true, state: false }
    const { emitted, rerender } = await renderWithProviders(PluginCard, { props: { plugin: withPage } })

    await rerender({ plugin: withPage, action: 'settings' })
    await waitFor(() => expect(mocks.openSharedDialog).toHaveBeenCalledOnce())
    expect(mocks.openSharedDialog.mock.calls[0][3]).toEqual({ closeOn: ['close', 'save', 'switch'] })
    expect(emitted().actionDone).toHaveLength(1)
  })

  it('在卡片右上角显示版本，联合署名只显示第一位作者和人数', async () => {
    const { container, rerender } = await renderWithProviders(PluginCard, {
      props: {
        plugin: { ...plugin, plugin_version: 'v0.7.11', plugin_author: 'InfinityPacer,Kurisu' },
      },
    })

    expect(container.querySelector('.plugin-card__version-pill')).toHaveTextContent('v0.7.11')
    expect(screen.getByText('InfinityPacer +1')).toHaveAttribute('title', 'InfinityPacer · Kurisu')

    await rerender({ plugin: { ...plugin, plugin_version: undefined } })
    expect(container.querySelector('.plugin-card__version-pill')).toBeNull()
  })

  it('没启用过的内置插件只提供启用按钮，不显示菜单', async () => {
    const { container, emitted } = await renderWithProviders(PluginCard, {
      props: { plugin: { ...plugin, installed: false, is_enabled: false, runtime_status: undefined, state: false } },
    })

    expect(container.querySelector('.plugin-card__menu')).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: '启用' }))

    expect(emitted().toggleEnabled).toEqual([[true]])
    expect(mocks.confirm).not.toHaveBeenCalled()
  })

  it('点击没启用的卡片先询问，取消时不启用也不打开设置', async () => {
    const disabled = { ...plugin, is_enabled: false, runtime_status: undefined, state: false }
    mocks.confirm.mockResolvedValueOnce(false)
    const { container, emitted } = await renderWithProviders(PluginCard, { props: { plugin: disabled } })

    await fireEvent.click(container.querySelector('.v-card')!)
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledOnce())
    expect(emitted()).not.toHaveProperty('toggleEnabled')

    await fireEvent.click(container.querySelector('.v-card')!)
    await waitFor(() => expect(emitted().toggleEnabled).toEqual([[true]]))
    expect(mocks.openSharedDialog).not.toHaveBeenCalled()
  })

  it('停用前要确认，停用后的菜单不再提供数据和设置', async () => {
    mocks.confirm.mockResolvedValueOnce(false)
    const { container, emitted, rerender } = await renderWithProviders(PluginCard, {
      props: { plugin: { ...plugin, has_page: true } },
    })
    const menu = container.querySelector<HTMLButtonElement>('.plugin-card__menu')!
    await fireEvent.click(menu)
    expect(await screen.findByText('查看数据')).toBeInTheDocument()
    await fireEvent.click(screen.getByText('停用'))
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledOnce())
    expect(emitted()).not.toHaveProperty('toggleEnabled')

    await fireEvent.click(menu)
    await fireEvent.click(await screen.findByText('停用'))
    await waitFor(() => expect(emitted().toggleEnabled).toEqual([[false]]))

    await rerender({ plugin: { ...plugin, has_page: true, is_enabled: false, runtime_status: undefined } })
    await waitFor(() => expect(screen.queryByText('查看数据')).not.toBeInTheDocument())
    expect(screen.queryByText('设置')).not.toBeInTheDocument()
    expect(screen.queryByText('停用')).not.toBeInTheDocument()
  })

  it('启停进行中显示进度，不接受点击和重复启用', async () => {
    const disabled = { ...plugin, is_enabled: false, runtime_status: undefined, state: false }
    const { container, emitted, rerender } = await renderWithProviders(PluginCard, {
      props: { plugin: disabled, switching: true },
    })

    expect(screen.getByRole('status')).toHaveTextContent('正在启用')
    expect(screen.getByRole('button', { name: '启用' })).toBeDisabled()
    await fireEvent.click(container.querySelector('.v-card')!)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(emitted()).not.toHaveProperty('toggleEnabled')

    await rerender({ plugin, switching: true })
    expect(screen.getByRole('status')).toHaveTextContent('正在停用')
  })

  it('区分正在加载、需要用户认证和加载失败，三种状态都不打开设置', async () => {
    const { container, pinia, rerender } = await renderWithProviders(PluginCard, {
      props: { plugin: { ...plugin, runtime_status: 'ready' } },
    })
    const runtimeStore = usePluginRuntimeStore(pinia)
    runtimeStore.summary = { failed_count: 0, generation: 1, pending_count: 0, ready: false }
    expect(await screen.findByText('正在加载')).toBeInTheDocument()

    // 启动时还没轮到加载的插件没有状态
    await rerender({ plugin: { ...plugin, runtime_status: undefined } })
    expect(screen.getByText('正在加载')).toBeInTheDocument()

    runtimeStore.summary = { failed_count: 1, generation: 2, pending_count: 0, ready: true }
    expect(await screen.findByText('加载失败，请查看日志')).toBeInTheDocument()

    await rerender({ plugin: { ...plugin, runtime_status: 'blocked_by_policy' } })
    expect(screen.getByText('需要先完成用户认证才能使用')).toBeInTheDocument()
    await fireEvent.click(container.querySelector('.v-card')!)
    expect(mocks.openSharedDialog).not.toHaveBeenCalled()
  })

  it('已启用但还没开始工作时如实标出，不显示成运行中', async () => {
    const { container, rerender } = await renderWithProviders(PluginCard, {
      props: { plugin: { ...plugin, state: false } },
    })
    expect(container.querySelector('.plugin-card')).toHaveClass('plugin-card--inactive')
    expect(screen.getByText('还没开始工作')).toBeInTheDocument()

    await rerender({ plugin })
    expect(container.querySelector('.plugin-card')).not.toHaveClass('plugin-card--inactive')
    expect(screen.getByText('运行中')).toBeInTheDocument()
  })
})
