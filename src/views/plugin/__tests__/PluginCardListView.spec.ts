import type { Plugin } from '@/api/types'
import PluginCardListView from '@/views/plugin/PluginCardListView.vue'
import { usePluginSidebarNavStore } from '@/stores/pluginSidebarNav'
import { usePluginRuntimeStore } from '@/stores/pluginRuntime'
import { getActiveRequestsCount } from '@/utils/requestOptimizer'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { server } from '@tests/support/msw/server'
import { renderWithProviders } from '@tests/support/render'
import { http, type JsonBodyType } from 'msw'
import { apiFailureJson, apiJson } from '@tests/support/msw/response'
import { computed, defineComponent, h, nextTick, type PropType, type Ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const API_BASE_URL = 'http://localhost/api/v1/'
const apiUrls = {
  enabled: (pluginId: string) => new URL(`plugin/instance/${pluginId}/enabled`, API_BASE_URL).href,
  list: new URL('plugin/', API_BASE_URL).href,
  order: new URL('user/config/PluginOrder', API_BASE_URL).href,
}

const mocks = vi.hoisted(() => ({
  appMode: false,
  keepAliveHandler: undefined as undefined | ((context?: Record<string, unknown>) => Promise<void>),
  openSharedDialog: vi.fn(),
  registerHeaderTab: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
  useDynamicButton: vi.fn(),
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({ error: mocks.toastError, success: mocks.toastSuccess, warning: mocks.toastWarning }),
}))

vi.mock('@/composables/useDynamicButton', () => ({
  useDynamicButton: (options: unknown) => mocks.useDynamicButton(options),
}))

vi.mock('@/composables/useDynamicHeaderTab', () => ({
  useDynamicHeaderTab: () => ({ registerHeaderTab: mocks.registerHeaderTab }),
}))

vi.mock('@/composables/useKeepAliveRefresh', () => ({
  useKeepAliveRefresh: (handler: (context?: Record<string, unknown>) => Promise<void>) => {
    mocks.keepAliveHandler = handler
    return { refresh: handler }
  },
}))

vi.mock('@/@core/utils/image', () => ({
  extractDominantColor: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/composables/usePWA', () => ({
  usePWA: () => ({ appMode: computed(() => mocks.appMode) }),
}))

vi.mock('@/composables/useSharedDialog', () => ({
  openSharedDialog: (...args: unknown[]) => mocks.openSharedDialog(...args),
}))

/** 页头操作按钮在测试中使用的最小契约。 */
interface HeaderButton {
  action?: () => void | Promise<void>
  dataAttr?: string
  icon: string
  permission?: string
}

/** 页头标签和按钮的注册快照。 */
interface HeaderConfig {
  appendButtons: HeaderButton[]
  enableStateRestore?: boolean
  items: Ref<{ tab: string }[]>
  modelValue: Ref<string>
}

/** 由用例控制响应完成时机的异步结果。 */
interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

/** 创建可手动完成的异步结果，用于验证并发请求的写入顺序。 */
function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(nextResolve => {
    resolve = nextResolve
  })
  return { promise, resolve }
}

/** 创建启用中的内置插件，并允许用例覆盖业务字段。 */
function createPlugin(overrides: Partial<Plugin> = {}): Plugin {
  return {
    id: 'DemoPlugin',
    plugin_name: '演示插件',
    plugin_author: 'MoviePilot',
    plugin_desc: '插件列表测试数据',
    plugin_version: '1.0.0',
    installed: true,
    is_enabled: true,
    runtime_status: 'active',
    state: true,
    ...overrides,
  }
}

/** 创建从没启用过的内置插件。 */
function createUnusedPlugin(overrides: Partial<Plugin> = {}): Plugin {
  return createPlugin({
    installed: false,
    is_enabled: false,
    runtime_status: undefined,
    state: false,
    ...overrides,
  })
}

const PassthroughStub = defineComponent({
  name: 'PassthroughStub',
  /** 保留默认插槽内容，省略与业务断言无关的布局。 */
  setup(_props, { slots }) {
    return () => h('div', slots.default?.())
  },
})

const ProgressiveCardGridStub = defineComponent({
  name: 'ProgressiveCardGrid',
  props: {
    getItemKey: { type: Function as PropType<(item: unknown) => string>, default: undefined },
    items: { type: Array as PropType<unknown[]>, required: true },
    scrollToIndex: { type: Number, default: undefined },
  },
  /** 渲染渐进列表条目并保留键和定位属性。 */
  setup(props, { slots }) {
    return () =>
      h(
        'section',
        { 'data-scroll-to-index': props.scrollToIndex ?? '' },
        props.items.flatMap(item => {
          props.getItemKey?.(item)
          return slots.default?.({ item }) ?? []
        }),
      )
  },
})

const PluginCardStub = defineComponent({
  name: 'PluginCard',
  props: {
    action: String,
    plugin: { type: Object as PropType<Plugin>, required: true },
    sortable: Boolean,
    switching: Boolean,
  },
  emits: ['action-done', 'save', 'toggle-enabled'],
  /** 暴露卡片接收的状态及用户操作，供父组件交互测试使用。 */
  setup(props, { emit }) {
    return () => {
      const { id, plugin_name: name, page_open: pageOpen, runtime_status: status } = props.plugin

      return h('article', { 'data-testid': `plugin-${id}` }, [
        h('span', `plugin:${name}`),
        h('output', { 'aria-label': `sortable-${id}` }, String(props.sortable)),
        h('output', { 'aria-label': `runtime-${id}` }, status || ''),
        h('output', { 'aria-label': `page-open-${id}` }, String(pageOpen ?? false)),
        h('output', { 'aria-label': `action-${id}` }, String(props.action)),
        h('output', { 'aria-label': `switching-${id}` }, String(props.switching)),
        h('button', { onClick: () => emit('save'), type: 'button' }, `save-${id}`),
        h('button', { onClick: () => emit('toggle-enabled', true), type: 'button' }, `enable-${id}`),
        h('button', { onClick: () => emit('toggle-enabled', false), type: 'button' }, `disable-${id}`),
      ])
    }
  },
})

const DraggableStub = defineComponent({
  name: 'Draggable',
  props: { modelValue: { type: Array as PropType<unknown[]>, required: true } },
  emits: ['end', 'start', 'update:modelValue'],
  /** 保留拖拽排序的值更新、开始和结束事件。 */
  setup(props, { emit, slots }) {
    /** 模拟用户完成一次反向排序。 */
    async function reverse() {
      emit('update:modelValue', [...props.modelValue].reverse())
      await nextTick()
      emit('end')
    }

    return () =>
      h('section', [
        ...props.modelValue.flatMap(element => slots.item?.({ element }) ?? []),
        h('button', { onClick: reverse, type: 'button' }, 'reverse-plugin-order'),
        ...props.modelValue.map((_item, index) =>
          h(
            'button',
            { onClick: () => emit('start', { oldIndex: index }), type: 'button' },
            `start-plugin-drag-${index}`,
          ),
        ),
        h('button', { onClick: () => emit('end'), type: 'button' }, 'finish-plugin-drag'),
      ])
  },
})

const LoadingBannerStub = defineComponent({
  name: 'LoadingBanner',
  template: '<div role="status">正在加载插件</div>',
})

const NoDataFoundStub = defineComponent({
  name: 'NoDataFound',
  props: { errorDescription: String, errorTitle: String },
  template: '<section aria-label="插件空态">{{ errorTitle }} {{ errorDescription }}<slot name="button" /></section>',
})

const FieldStub = defineComponent({
  name: 'FieldStub',
  inheritAttrs: false,
  props: { label: String, modelValue: [String, Number], placeholder: String },
  emits: ['keyup', 'update:modelValue'],
  /** 用原生输入框保留过滤字段的双向绑定和键盘事件。 */
  setup(props, { emit }) {
    return () =>
      h('input', {
        'aria-label': props.label || props.placeholder,
        value: props.modelValue,
        onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value),
        onKeyup: (event: KeyboardEvent) => emit('keyup', event),
      })
  },
})

/** 每个用例按需覆盖的插件页面 HTTP 响应。 */
interface ListResponses {
  order?: unknown[]
  plugins?: () => Plugin[] | Promise<Plugin[]>
  status?: number
}

/** 在真实 API 客户端的 HTTP 边界注册页面所需的隔离响应。 */
function registerListHandlers(responses: ListResponses = {}) {
  server.use(
    http.get(apiUrls.order, () => apiJson({ value: responses.order ?? [] })),
    http.get(apiUrls.list, async () =>
      apiJson(((await responses.plugins?.()) ?? []) as unknown as JsonBodyType, { status: responses.status ?? 200 }),
    ),
  )
}

/** 挂载插件页面，注入管理员身份和轻量 UI 替身。 */
async function renderList(responses: ListResponses = {}, options: { initialRoute?: string; level?: number } = {}) {
  registerListHandlers(responses)
  return renderWithProviders(PluginCardListView, {
    initialRoute: options.initialRoute ?? '/plugins',
    initialState: { user: { level: options.level ?? 2, superUser: true } },
    global: {
      stubs: {
        LoadingBanner: LoadingBannerStub,
        NoDataFound: NoDataFoundStub,
        PluginCard: PluginCardStub,
        ProgressiveCardGrid: ProgressiveCardGridStub,
        VCombobox: FieldStub,
        VMenu: PassthroughStub,
        VPageContentTitle: true,
        draggable: DraggableStub,
      },
    },
  })
}

/** 读取页面最近一次注册的页头契约。 */
function getHeaderConfig() {
  return mocks.registerHeaderTab.mock.calls.at(-1)?.[0] as HeaderConfig
}

/** 按图标定位带操作回调的页头按钮。 */
function getHeaderButton(icon: string) {
  const button = getHeaderConfig().appendButtons.find(candidate => candidate.icon === icon)
  if (!button?.action) throw new Error(`未注册 header 操作 ${icon}`)
  return button
}

/** 按当前 DOM 顺序读取插件名称。 */
function getPluginLabels() {
  return [...document.querySelectorAll('[data-testid^="plugin-"]')].map(node => node.querySelector('span')?.textContent)
}

/** 等待请求及其 Vue 提交完成，防止用例结束时仍有在途写入。 */
async function waitForRequestsToFinish() {
  await new Promise(resolve => setTimeout(resolve, 0))
  await waitFor(() => expect(getActiveRequestsCount()).toBe(0))
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(getActiveRequestsCount()).toBe(0)
}

/** 恢复每个用例开始时的宿主替身状态。 */
function resetHostMocks() {
  mocks.appMode = false
  mocks.keepAliveHandler = undefined
  mocks.openSharedDialog.mockImplementation(() => ({ close: vi.fn(), id: 1, updateProps: vi.fn() }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
}

describe('PluginCardListView 加载', () => {
  beforeEach(resetHostMocks)

  it('列出全部内置插件，只有一个标签，也没有市场和刷新入口', async () => {
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Alpha', plugin_name: 'Alpha' }),
        createUnusedPlugin({ id: 'Beta', plugin_name: 'Beta' }),
      ],
    })

    await screen.findByText('plugin:Alpha')
    expect(getPluginLabels()).toEqual(['plugin:Alpha', 'plugin:Beta'])
    const header = getHeaderConfig()
    expect(header.items.value.map(item => item.tab)).toEqual(['all'])
    expect(header.modelValue.value).toBe('all')
    expect(header.enableStateRestore).toBe(false)
    expect(header.appendButtons.map(button => [button.icon, button.permission])).toEqual([
      ['mdi-filter-multiple-outline', 'admin'],
      ['mdi-sort-variant', 'admin'],
    ])
  })

  it('较早的请求后返回时，保留最新的列表', async () => {
    const older = createDeferred<Plugin[]>()
    const newer = createDeferred<Plugin[]>()
    let requests = 0
    await renderList({ plugins: () => (requests++ === 0 ? older.promise : newer.promise) })
    await waitFor(() => expect(requests).toBe(1))
    void mocks.keepAliveHandler?.({ silent: true })
    await waitFor(() => expect(requests).toBe(2))

    newer.resolve([createPlugin({ id: 'Newest', plugin_name: '最新插件' })])
    expect(await screen.findByText('plugin:最新插件')).toBeInTheDocument()
    older.resolve([createPlugin({ id: 'Stale', plugin_name: '过期插件' })])
    await waitForRequestsToFinish()

    expect(getPluginLabels()).toEqual(['plugin:最新插件'])
  })

  it('首次加载失败时可以重试，不当成空列表', async () => {
    await renderList({ status: 500 })

    const retry = await screen.findByRole('button', { name: '重试' })
    expect(screen.queryByText('正在加载插件')).not.toBeInTheDocument()
    registerListHandlers({ plugins: () => [createPlugin({ id: 'Recovered', plugin_name: '重试恢复插件' })] })
    await fireEvent.click(retry)

    expect(await screen.findByText('plugin:重试恢复插件')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument()
  })

  it('后端运行状态变化时重新读取列表', async () => {
    let requests = 0
    const { pinia } = await renderList({
      plugins: () => {
        requests += 1
        return [createPlugin()]
      },
    })
    await waitForRequestsToFinish()
    const before = requests

    usePluginRuntimeStore(pinia).reconciliation = 1

    await waitFor(() => expect(requests).toBe(before + 1))
    await waitForRequestsToFinish()
  })

  it.each([
    { level: 1, shown: true },
    { level: 2, shown: false },
  ])('用户认证等级为 $level 时，是否提示认证后有更多插件：$shown', async ({ level, shown }) => {
    await renderList({ plugins: () => [createPlugin()] }, { level })
    await screen.findByText('plugin:演示插件')

    expect(Boolean(screen.queryByText(/有些插件要先完成用户认证/))).toBe(shown)
  })
})

describe('PluginCardListView 启用与停用', () => {
  beforeEach(resetHostMocks)

  it('启用没启用过的插件后刷新列表和导航，开关没打开时直接打开设置', async () => {
    let enabled = false
    const response = createDeferred<void>()
    const bodies: unknown[] = []
    const { pinia } = await renderList({
      plugins: () => [enabled ? createPlugin({ state: false }) : createUnusedPlugin()],
    })
    await screen.findByText('plugin:演示插件')
    server.use(
      http.post(apiUrls.enabled('DemoPlugin'), async ({ request }) => {
        bodies.push(await request.json())
        await response.promise
        enabled = true
        return apiJson(null)
      }),
    )

    await fireEvent.click(screen.getByRole('button', { name: 'enable-DemoPlugin' }))
    expect(screen.getByLabelText('switching-DemoPlugin')).toHaveTextContent('true')
    // 等待期间重复点击不再发请求
    await fireEvent.click(screen.getByRole('button', { name: 'enable-DemoPlugin' }))
    response.resolve()

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('插件 演示插件 已启用'))
    expect(bodies).toEqual([{ enabled: true }])
    await waitFor(() => expect(screen.getByLabelText('action-DemoPlugin')).toHaveTextContent('settings'))
    expect(screen.getByLabelText('switching-DemoPlugin')).toHaveTextContent('false')
    expect(usePluginRuntimeStore(pinia).refreshNow).toHaveBeenCalled()
    expect(usePluginSidebarNavStore(pinia).ensureSidebarNav).toHaveBeenCalledWith(true)
    await waitForRequestsToFinish()
  })

  it.each(['load_failed', 'blocked_by_policy'] as const)(
    '启用后没能加载（%s）时如实提醒，不报启用成功也不打开设置',
    async runtime_status => {
      let enabled = false
      await renderList({
        plugins: () => [enabled ? createPlugin({ runtime_status, state: false }) : createUnusedPlugin()],
      })
      await screen.findByText('plugin:演示插件')
      server.use(
        http.post(apiUrls.enabled('DemoPlugin'), () => {
          enabled = true
          return apiJson(null)
        }),
      )

      await fireEvent.click(screen.getByRole('button', { name: 'enable-DemoPlugin' }))

      await waitFor(() =>
        expect(mocks.toastWarning).toHaveBeenCalledWith('插件 演示插件 已启用，但没能加载，原因见插件卡片和日志'),
      )
      expect(mocks.toastSuccess).not.toHaveBeenCalled()
      expect(screen.getByLabelText('action-DemoPlugin')).toHaveTextContent('undefined')
      await waitForRequestsToFinish()
    },
  )

  it('停用成功后刷新列表，后端拒绝时显示原因并恢复可操作', async () => {
    let accepted = false
    await renderList({ plugins: () => [accepted ? createUnusedPlugin({ installed: true }) : createPlugin()] })
    await screen.findByText('plugin:演示插件')
    server.use(http.post(apiUrls.enabled('DemoPlugin'), () => apiFailureJson('插件变更正忙，请稍后再试')))

    await fireEvent.click(screen.getByRole('button', { name: 'disable-DemoPlugin' }))
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith('插件 演示插件 停用失败：插件变更正忙，请稍后再试'),
    )
    await waitFor(() => expect(screen.getByLabelText('switching-DemoPlugin')).toHaveTextContent('false'))
    expect(screen.getByLabelText('runtime-DemoPlugin')).toHaveTextContent('active')

    server.use(
      http.post(apiUrls.enabled('DemoPlugin'), () => {
        accepted = true
        return apiJson(null)
      }),
    )
    await fireEvent.click(screen.getByRole('button', { name: 'disable-DemoPlugin' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('插件 演示插件 已停用'))
    expect(screen.getByLabelText('runtime-DemoPlugin')).toBeEmptyDOMElement()
    await waitForRequestsToFinish()
  })
})

describe('PluginCardListView 过滤、搜索与定位', () => {
  beforeEach(resetHostMocks)

  it('点击全局入口时打开对应插件并滚动到它', async () => {
    const { router } = await renderList({
      plugins: () => [
        createPlugin({ id: 'Alpha', plugin_name: 'Alpha' }),
        createPlugin({ id: 'Beta', plugin_name: 'Beta' }),
      ],
    })
    await screen.findByText('plugin:Beta')
    await waitForRequestsToFinish()

    await router.push('/plugins?id=Beta')

    await waitFor(() => expect(screen.getByLabelText('page-open-Beta')).toHaveTextContent('true'))
    expect(document.querySelector('[data-scroll-to-index]')).toHaveAttribute('data-scroll-to-index', '1')
  })

  it('带插件参数进入页面时，列表就绪后直接打开', async () => {
    await renderList(
      { plugins: () => [createPlugin({ id: 'Beta', plugin_name: 'Beta' })] },
      { initialRoute: '/plugins?id=Beta' },
    )

    await waitFor(() => expect(screen.getByLabelText('page-open-Beta')).toHaveTextContent('true'))
  })

  it('运行中和名称两个过滤条件同时生效', async () => {
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Alpha', plugin_name: 'Alpha' }),
        createPlugin({ id: 'Beta', plugin_name: 'Beta' }),
        createPlugin({ id: 'BetaOff', plugin_name: 'Beta Off', state: false }),
      ],
    })
    await screen.findByText('plugin:Alpha')
    const filter = getHeaderButton('mdi-filter-multiple-outline')

    filter.action?.()
    await nextTick()
    await fireEvent.click(screen.getByText('运行中'))
    await waitFor(() => expect(getPluginLabels()).toEqual(['plugin:Alpha', 'plugin:Beta']))

    filter.action?.()
    await nextTick()
    const nameInput = screen.getByRole('textbox', { name: '名称' })
    await fireEvent.update(nameInput, 'bet')
    await fireEvent.keyUp(nameInput, { key: 'Enter' })
    await waitFor(() => expect(getPluginLabels()).toEqual(['plugin:Beta']))
  })

  it('按描述搜索并打开结果，过滤条件不会挡住要打开的插件', async () => {
    const controller = { close: vi.fn(), id: 1, updateProps: vi.fn() }
    mocks.openSharedDialog.mockReturnValue(controller)
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Alpha', plugin_name: 'Alpha' }),
        createUnusedPlugin({ id: 'Beta', plugin_desc: 'Needle', plugin_name: 'Beta' }),
      ],
    })
    await screen.findByText('plugin:Alpha')
    getHeaderButton('mdi-filter-multiple-outline').action?.()
    await nextTick()
    await fireEvent.click(screen.getByText('运行中'))
    await waitFor(() => expect(getPluginLabels()).toEqual(['plugin:Alpha']))

    const button = mocks.useDynamicButton.mock.calls.at(-1)?.[0] as { onClick: () => void }
    button.onClick()
    const events = mocks.openSharedDialog.mock.calls.at(-1)?.[2] as Record<string, (value: unknown) => void>
    events['update:keyword']('needle')
    expect(controller.updateProps).toHaveBeenCalledWith({
      keyword: 'needle',
      plugins: [expect.objectContaining({ id: 'Beta' })],
    })
    events['open-plugin'](createUnusedPlugin({ id: 'Beta', plugin_name: 'Beta' }))

    await waitFor(() => expect(screen.getByLabelText('action-Beta')).toHaveTextContent('detail'))
    expect(controller.close).toHaveBeenCalled()
  })
})

describe('PluginCardListView 排序', () => {
  beforeEach(resetHostMocks)

  it('drops folder entries left in a legacy mixed PluginOrder and lists every plugin flat', async () => {
    // 插件文件夹已删除：原文件夹内的插件按各自保存的顺序平铺，页面不再请求文件夹接口。
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Installed-A', installed: true, plugin_name: '插件 A' }),
        createPlugin({ id: 'Installed-B', installed: true, plugin_name: '插件 B' }),
        createPlugin({ id: 'Installed-C', installed: true, plugin_name: '插件 C' }),
      ],
      order: [
        { id: 'Modern', order: 0, type: 'folder' },
        { id: 'Installed-B', order: 0.1, type: 'plugin' },
        { id: 'Installed-C', order: 1, type: 'plugin' },
        { id: 'Legacy', order: 2, type: 'folder' },
        { id: 'Installed-A', order: 2.1, type: 'plugin' },
      ],
    })

    await screen.findByText('plugin:插件 A')
    expect(getPluginLabels()).toEqual(['plugin:插件 B', 'plugin:插件 C', 'plugin:插件 A'])
    expect(screen.queryByText(/^folder:/)).not.toBeInTheDocument()
    expect(getHeaderConfig().appendButtons.some(button => button.icon === 'mdi-arrow-left')).toBe(false)
    await waitForRequestsToFinish()
  })

  it('normalizes the legacy PluginOrder string array', async () => {
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Plugin-A', installed: true, plugin_name: '插件 A' }),
        createPlugin({ id: 'Plugin-B', installed: true, plugin_name: '插件 B' }),
      ],
      order: ['Plugin-B', 'Plugin-A'],
    })

    await screen.findByText('plugin:插件 B')
    expect(getPluginLabels().slice(0, 2)).toEqual(['plugin:插件 B', 'plugin:插件 A'])
    await waitForRequestsToFinish()
  })

  it('rolls back order failures and persists a later successful order without folder entries', async () => {
    let orderSucceeds = false
    let savedOrder: unknown
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Plugin-A', installed: true, plugin_name: '插件 A' }),
        createPlugin({ id: 'Plugin-B', installed: true, plugin_name: '插件 B' }),
      ],
      order: [
        { id: 'Plugin-A', order: 0, type: 'plugin' },
        { id: 'Tools', order: 1, type: 'folder' },
        { id: 'Plugin-B', order: 2, type: 'plugin' },
      ],
    })
    await screen.findByText('plugin:插件 B')
    await waitForRequestsToFinish()
    server.use(
      http.post(apiUrls.order, async ({ request }) => {
        savedOrder = await request.json()
        return orderSucceeds ? apiJson(null) : apiFailureJson('Rejected')
      }),
    )

    getHeaderButton('mdi-sort-variant').action?.()
    await nextTick()
    expect(getPluginLabels()).toEqual(['plugin:插件 A', 'plugin:插件 B'])
    expect(screen.getByLabelText('sortable-Plugin-A')).toHaveTextContent('true')
    await fireEvent.click(screen.getByRole('button', { name: 'reverse-plugin-order' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledOnce())
    expect(getPluginLabels()).toEqual(['plugin:插件 A', 'plugin:插件 B'])

    orderSucceeds = true
    await fireEvent.click(screen.getByRole('button', { name: 'reverse-plugin-order' }))
    await waitFor(() => expect(getPluginLabels()).toEqual(['plugin:插件 B', 'plugin:插件 A']))
    expect(savedOrder).toEqual([
      { id: 'Plugin-B', order: 0, type: 'plugin' },
      { id: 'Plugin-A', order: 1, type: 'plugin' },
    ])
    await waitForRequestsToFinish()
  })

  it('过滤后排序，保存时不丢掉被过滤掉的插件', async () => {
    let savedOrder: { id: string }[] = []
    await renderList({
      plugins: () => [
        createPlugin({ id: 'Hidden', plugin_name: '停着的插件', state: false }),
        createPlugin({ id: 'Plugin-A', plugin_name: '插件 A' }),
        createPlugin({ id: 'Plugin-B', plugin_name: '插件 B' }),
      ],
    })
    await screen.findByText('plugin:插件 B')
    server.use(
      http.post(apiUrls.order, async ({ request }) => {
        savedOrder = (await request.json()) as { id: string }[]
        return apiJson(null)
      }),
    )
    getHeaderButton('mdi-filter-multiple-outline').action?.()
    await nextTick()
    await fireEvent.click(screen.getByText('运行中'))
    getHeaderButton('mdi-sort-variant').action?.()
    await nextTick()

    await fireEvent.click(await screen.findByRole('button', { name: 'reverse-plugin-order' }))

    await waitFor(() => expect(savedOrder.map(item => item.id)).toEqual(['Plugin-B', 'Plugin-A', 'Hidden']))
    await waitForRequestsToFinish()
  })
})
