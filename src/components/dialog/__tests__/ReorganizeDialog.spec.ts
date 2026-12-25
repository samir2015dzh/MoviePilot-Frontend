import type {
  ApiResponse,
  FileItem,
  ManualTransferPayload,
  ManualTransferPreviewItem,
  ManualTransferTargetPathData,
  ManualTransferTargetPathRequest,
  StorageConf,
  TransferDirectoryConf,
} from '@/api/types'
import ReorganizeDialog from '@/components/dialog/ReorganizeDialog.vue'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { server } from '@tests/support/msw/server'
import { renderWithProviders } from '@tests/support/render'
import { seedMediaSourceCatalog } from '@tests/support/msw/handlers/catalog'
import { HttpResponse, http } from 'msw'
import { defineComponent, h, type PropType } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const API_BASE_URL = 'http://localhost/api/v1/'
let initializationRequestCount = 0

const mocks = vi.hoisted(() => ({
  progressControllers: [] as Array<{
    active: unknown
    handler: (event: MessageEvent) => void
    key: string
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    url: string
  }>,
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
  openSharedDialog: vi.fn(),
}))

// 多账号与远程目录的选择逻辑按类型通用；这里放开类型，后端可用类型的筛选见 storage API 测试。
vi.mock('@/utils/storage', async importOriginal => ({
  ...(await importOriginal<typeof import('@/utils/storage')>()),
  isSupportedStorage: () => true,
}))

vi.mock('@/composables/useSharedDialog', () => ({
  openSharedDialog: (...args: unknown[]) => mocks.openSharedDialog(...args),
}))

vi.mock('@/composables/useBackground', () => ({
  useBackground: () => ({
    useProgressSSE: (url: string, handler: (event: MessageEvent) => void, key: string, active: unknown) => {
      const controller = {
        active,
        handler,
        key,
        start: vi.fn(),
        stop: vi.fn(),
        url,
      }
      mocks.progressControllers.push(controller)
      return controller
    },
  }),
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({
    error: mocks.toastError,
    success: mocks.toastSuccess,
    warning: mocks.toastWarning,
  }),
}))

const DialogStub = defineComponent({
  name: 'VDialog',
  props: {
    modelValue: { type: Boolean, default: true },
  },
  setup(props, { slots }) {
    return () => (props.modelValue ? h('div', { role: 'dialog' }, slots.default?.()) : null)
  },
})

type SelectItem = string | number | { title: string; value: unknown }

const SelectStub = defineComponent({
  name: 'NativeSelectStub',
  props: {
    items: { type: Array as PropType<SelectItem[]>, default: () => [] },
    label: String,
    modelModifiers: { type: Object as PropType<Record<string, boolean>>, default: () => ({}) },
    modelValue: { default: null },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const itemLabel = (item: SelectItem) => (typeof item === 'object' ? item.title : String(item))
    const itemValue = (item: SelectItem) => (typeof item === 'object' ? item.value : item)

    return () => {
      const selectedIndex = props.items.findIndex(item => itemValue(item) === props.modelValue)
      return h('label', [
        props.label,
        h(
          'select',
          {
            'aria-label': props.label,
            'onChange': (event: Event) => {
              const index = Number((event.target as HTMLSelectElement).value)
              const value = itemValue(props.items[index])
              emit('update:modelValue', props.modelModifiers.number ? Number(value) : value)
            },
            'value': selectedIndex >= 0 ? String(selectedIndex) : '',
          },
          props.items.map((item, index) =>
            h('option', { key: `${itemLabel(item)}-${index}`, value: String(index) }, itemLabel(item)),
          ),
        ),
      ])
    }
  },
})

/** 保留选择项协议，同时提供真实 Combobox 的自由路径输入入口。 */
const FreePathComboboxStub = defineComponent({
  props: { items: Array as PropType<SelectItem[]>, label: String, modelValue: { default: null } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h('div', [
        h(SelectStub, { ...props, 'onUpdate:modelValue': value => emit('update:modelValue', value) }),
        h('input', {
          'aria-label': `${props.label}自由输入`,
          value: props.modelValue ?? '',
          onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value),
        }),
      ])
  },
})

const TextFieldStub = defineComponent({
  name: 'NativeTextFieldStub',
  props: {
    appendInnerIcon: String,
    label: String,
    modelModifiers: { type: Object as PropType<Record<string, boolean>>, default: () => ({}) },
    modelValue: { default: '' },
  },
  emits: ['click:append-inner', 'update:modelValue'],
  setup(props, { emit, slots }) {
    return () =>
      h('label', [
        props.label,
        h('input', {
          'aria-label': props.label,
          'onInput': (event: Event) => {
            const value = (event.target as HTMLInputElement).value
            emit('update:modelValue', props.modelModifiers.number ? Number(value) : value)
          },
          'value': props.modelValue ?? '',
        }),
        props.appendInnerIcon
          ? h(
              'button',
              {
                onClick: () => emit('click:append-inner'),
                type: 'button',
              },
              '查询媒体编号',
            )
          : null,
        slots['append-inner']?.(),
      ])
  },
})

const SwitchStub = defineComponent({
  name: 'NativeSwitchStub',
  props: {
    disabled: Boolean,
    label: String,
    modelValue: { type: Boolean, default: false },
  },
  emits: ['update:modelValue'],
  /** 保留开关的可访问名称、禁用状态和用户输入语义。 */
  setup(props, { emit }) {
    return () =>
      h('label', [
        h('input', {
          'aria-label': props.label,
          'checked': props.modelValue,
          'disabled': props.disabled,
          'onChange': (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).checked),
          'type': 'checkbox',
        }),
        props.label,
      ])
  },
})

const IconButtonStub = defineComponent({
  name: 'IconBtn',
  props: {
    disabled: Boolean,
    icon: String,
  },
  emits: ['click'],
  setup(props, { emit }) {
    return () =>
      h(
        'button',
        {
          'aria-label': props.icon,
          disabled: props.disabled,
          onClick: (event: MouseEvent) => emit('click', event),
          type: 'button',
        },
        props.icon,
      )
  },
})

const DialogCloseButtonStub = defineComponent({
  name: 'VDialogCloseBtn',
  emits: ['click'],
  setup(_props, { emit }) {
    return () => h('button', { onClick: () => emit('click'), type: 'button' }, '关闭')
  },
})

const TooltipStub = defineComponent({
  name: 'VTooltip',
  setup(_props, { slots }) {
    return () => h('span', [slots.activator?.({ props: {} }), slots.default?.()])
  },
})

const ProgressDialogStub = defineComponent({
  name: 'ProgressDialog',
  props: {
    text: String,
    value: Number,
  },
  setup(props) {
    return () => h('div', { 'data-testid': 'transfer-progress' }, `${props.text}:${props.value}`)
  },
})

const MediaIdSelectorStub = defineComponent({
  name: 'MediaIdSelector',
  emits: ['close', 'select', 'update:modelValue'],
  setup(_props, { emit }) {
    return () =>
      h(
        'button',
        {
          onClick: () => {
            emit('update:modelValue', '600')
            emit('select', { type: 'tv' })
            emit('close')
          },
          type: 'button',
        },
        '选择电视剧',
      )
  },
})

/** 构造可由界面提交的源文件。 */
function createFileItem(overrides: Partial<FileItem> = {}): FileItem {
  return {
    name: 'Movie.mkv',
    path: '/downloads/Movie.mkv',
    storage: 'local',
    type: 'file',
    ...overrides,
  }
}

/** 控制网络响应时机以验证重复点击保护。 */
function createDeferred<T>() {
  let reject!: (reason?: unknown) => void
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, reject, resolve }
}

/** 构造后端网络层使用的严格三段式响应。 */
/** 显式构造普通 API 响应信封。 */
function apiEnvelope<T>(data: T | null, success = true, message = ''): ApiResponse<T> {
  return { data, message, success }
}

/** 隔离初始化需要的公共配置请求。 */
function publicSettingHandlers({
  directories = [],
  episodeRules = [],
  historyCount = 0,
  onTargetPathRequest,
  storages = [],
  targetPathMatch = {},
  targetPathStatus = 200,
}: {
  directories?: TransferDirectoryConf[]
  episodeRules?: unknown[]
  historyCount?: number
  onTargetPathRequest?: (payload: ManualTransferTargetPathRequest) => void
  storages?: StorageConf[]
  targetPathMatch?: ManualTransferTargetPathData
  targetPathStatus?: number
} = {}) {
  return [
    http.get(new URL('storage/directories', API_BASE_URL).href, () => {
      initializationRequestCount += 1
      return HttpResponse.json(apiEnvelope(directories))
    }),
    http.get(new URL('storage/options', API_BASE_URL).href, () => {
      initializationRequestCount += 1
      return HttpResponse.json(apiEnvelope(storages))
    }),
    http.get(new URL('system/setting/public/EpisodeFormatRuleTable', API_BASE_URL).href, () => {
      initializationRequestCount += 1
      return HttpResponse.json(apiEnvelope({ value: episodeRules }))
    }),
    http.post(new URL('transfer/manual/history', API_BASE_URL).href, () => {
      initializationRequestCount += 1
      return HttpResponse.json(apiEnvelope({ history_count: historyCount, reorganize: historyCount > 0 }))
    }),
    http.post(new URL('transfer/manual/target-path', API_BASE_URL).href, async ({ request }) => {
      onTargetPathRequest?.((await request.json()) as ManualTransferTargetPathRequest)
      if (targetPathStatus >= 400) {
        return HttpResponse.json({ detail: 'target path unavailable' }, { status: targetPathStatus })
      }
      return HttpResponse.json(apiEnvelope(targetPathMatch))
    }),
  ]
}

/** 挂载整理弹窗并等待初始化请求完成。 */
async function renderDialog({
  freePathInput = false,
  realTargetPath = false,
  directories = [],
  episodeRules = [],
  historyCount = 0,
  items,
  logids,
  onClose = vi.fn(),
  onDone = vi.fn(),
  onTargetPathRequest,
  storages = [],
  targetPath,
  targetPathMatch = {},
  targetPathStatus = 200,
  targetStorage,
}: {
  freePathInput?: boolean
  realTargetPath?: boolean
  directories?: TransferDirectoryConf[]
  episodeRules?: unknown[]
  historyCount?: number
  items?: FileItem[]
  logids?: number[]
  onClose?: ReturnType<typeof vi.fn>
  onDone?: ReturnType<typeof vi.fn>
  onTargetPathRequest?: (payload: ManualTransferTargetPathRequest) => void
  storages?: StorageConf[]
  targetPath?: string
  targetPathMatch?: ManualTransferTargetPathData
  targetPathStatus?: number
  targetStorage?: string
} = {}) {
  const resolvedItems = items ?? (logids?.length ? [] : [createFileItem()])
  seedMediaSourceCatalog()
  server.use(
    ...publicSettingHandlers({
      directories,
      episodeRules,
      historyCount,
      onTargetPathRequest,
      storages,
      targetPathMatch,
      targetPathStatus,
    }),
  )
  const result = await renderWithProviders(ReorganizeDialog, {
    global: {
      stubs: {
        IconBtn: IconButtonStub,
        MediaIdSelector: MediaIdSelectorStub,
        ProgressDialog: ProgressDialogStub,
        VCombobox: realTargetPath ? false : freePathInput ? FreePathComboboxStub : SelectStub,
        VDialog: DialogStub,
        VDialogCloseBtn: DialogCloseButtonStub,
        VSelect: SelectStub,
        VSwitch: SwitchStub,
        VTextField: realTargetPath ? false : TextFieldStub,
        VTooltip: TooltipStub,
      },
    },
    initialState: {
      globalSettings: {
        data: {
          RECOGNIZE_SOURCE: 'themoviedb',
        },
      },
    },
    props: {
      items: resolvedItems,
      logids,
      modelValue: true,
      onClose,
      onDone,
      target_path: targetPath,
      target_storage: targetStorage,
    },
  })

  await waitFor(() => {
    expect(screen.getByRole('button', { name: /立即整理|重新整理/ })).toBeInTheDocument()
  })
  await waitFor(() => {
    expect(initializationRequestCount).toBe(logids?.length || !resolvedItems.length ? 3 : 4)
  })

  return { ...result, onClose, onDone }
}

/** 生成与实际执行响应独立的预览夹具。 */
function previewResponse(items: ManualTransferPreviewItem[], message = '') {
  return {
    data: {
      items,
      message,
      summary: {
        failed: items.filter(item => !item.success).length,
        success: items.filter(item => item.success).length,
        total: items.length,
      },
    },
    message: '',
    success: true,
  }
}

/** 通过可访问标签选择表单选项。 */
async function selectOption(label: string, index: number) {
  await fireEvent.change(screen.getByLabelText(label), { target: { value: String(index) } })
}

describe('ReorganizeDialog submission safety', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    initializationRequestCount = 0
    mocks.progressControllers.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('keeps the dialog open when the backend reports a business failure', async () => {
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
        HttpResponse.json(apiEnvelope(null, false, '整理失败')),
      ),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog()

    await user.click(screen.getByRole('button', { name: '立即整理' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('整理失败'))
    expect(onDone).not.toHaveBeenCalled()
  })

  it('shows a fallback error when a business failure has no message', async () => {
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () => HttpResponse.json(apiEnvelope(null, false))),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog()

    await user.click(screen.getByRole('button', { name: '立即整理' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('整理请求失败'))
    expect(onDone).not.toHaveBeenCalled()
  })

  it('keeps the dialog open when the transfer request fails over HTTP', async () => {
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
        HttpResponse.json({ detail: 'server error' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog()

    await user.click(screen.getByRole('button', { name: '立即整理' }))

    await waitFor(() => expect(screen.queryByTestId('transfer-progress')).not.toBeInTheDocument())
    expect(onDone).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledTimes(1)
  })

  it('coalesces repeated submit clicks while a transfer request is pending', async () => {
    const response = createDeferred<ApiResponse<null>>()
    let requestCount = 0
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async () => {
        requestCount += 1
        return HttpResponse.json(await response.promise)
      }),
    )
    const { onDone } = await renderDialog()
    const submitButton = screen.getByRole('button', { name: '立即整理' })

    await fireEvent.click(submitButton)
    await fireEvent.click(submitButton)

    await waitFor(() => expect(requestCount).toBe(1))
    response.resolve(apiEnvelope(null))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it('does not submit or finish when log ids and file items are both empty', async () => {
    let requestCount = 0
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () => {
        requestCount += 1
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ items: [], logids: [] })

    await user.click(screen.getByRole('button', { name: '立即整理' }))

    expect(requestCount).toBe(0)
    expect(onDone).not.toHaveBeenCalled()
  })
})

describe('ReorganizeDialog successful history selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    initializationRequestCount = 0
    mocks.progressControllers.length = 0
  })

  it('keeps reorganizing successful records as the default when duplicates are detected', async () => {
    const payloads: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        payloads.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({
      historyCount: 903,
      items: [createFileItem({ name: 'Series', path: '/downloads/Series', type: 'dir' })],
    })

    expect(await screen.findByRole('checkbox', { name: '跳过已成功整理记录' })).not.toBeChecked()
    expect(screen.getByText(/检测到 903 条成功整理记录.*清理旧目标和历史记录/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重新整理' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(payloads).toEqual([expect.objectContaining({ reorganize: true, skip_success: false })])
  })

  it.each([
    {
      scenario: 'a directory in the foreground',
      background: false,
      items: [createFileItem({ name: 'Series', path: '/downloads/Series', type: 'dir' })],
    },
    {
      scenario: 'a single file in the background',
      background: true,
      items: [createFileItem()],
    },
    {
      scenario: 'multiple files in the foreground',
      background: false,
      items: [createFileItem(), createFileItem({ name: 'Other.mkv', path: '/downloads/Other.mkv' })],
    },
    {
      scenario: 'multiple files in the background',
      background: true,
      items: [createFileItem(), createFileItem({ name: 'Other.mkv', path: '/downloads/Other.mkv' })],
    },
  ])('skips successful records when submitting $scenario', async ({ background, items }) => {
    const response = createDeferred<ApiResponse<null>>()
    const payloads: unknown[] = []
    const backgrounds: string[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        payloads.push(await request.json())
        backgrounds.push(new URL(request.url).searchParams.get('background') ?? '')
        return HttpResponse.json(await response.promise)
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ historyCount: 2, items })
    const skipSwitch = await screen.findByRole('checkbox', { name: '跳过已成功整理记录' })

    await user.click(skipSwitch)

    expect(skipSwitch).toBeChecked()
    expect(screen.queryByRole('button', { name: '重新整理' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '立即整理' })).toBeInTheDocument()
    expect(screen.getByText(/检测到 2 条成功整理记录.*跳过.*保留其目标文件和历史记录/)).toBeInTheDocument()
    expect(screen.queryByText(/重新整理会清理旧目标和历史记录/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: background ? '加入整理队列' : '立即整理' }))

    await waitFor(() => expect(payloads).toHaveLength(1))
    expect(skipSwitch).toBeDisabled()
    expect(backgrounds).toEqual([String(background)])
    expect(payloads).toEqual([
      expect.objectContaining({
        ...(items[0].type === 'dir' ? { fileitem: items[0] } : { fileitems: items }),
        reorganize: false,
        skip_success: true,
      }),
    ])
    response.resolve(apiEnvelope(null))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it('clears old previews and sends the current selection when skipping is enabled or cancelled', async () => {
    const pendingPreview = createDeferred<ReturnType<typeof previewResponse>>()
    const payloads: unknown[] = []
    const originalPreview = previewResponse([
      { source: '/downloads/Movie.mkv', success: true, target: '/library/Original.mkv' },
    ])
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        payloads.push(await request.json())
        return HttpResponse.json(payloads.length === 2 ? await pendingPreview.promise : originalPreview)
      }),
    )
    const user = userEvent.setup()
    const { container } = await renderDialog({ historyCount: 1 })
    const skipSwitch = await screen.findByRole('checkbox', { name: '跳过已成功整理记录' })
    const previewButton = screen.getByRole('button', { name: '预览' })

    await user.click(previewButton)
    expect(await screen.findByText('总数 1')).toBeInTheDocument()
    expect(screen.getByText('/library/Original.mkv')).toBeVisible()
    await user.click(skipSwitch)

    expect(container.querySelector('.reorganize-preview-pane')).not.toBeVisible()
    expect(screen.queryByText('总数 1')).not.toBeInTheDocument()
    expect(screen.queryByText('/library/Original.mkv')).not.toBeInTheDocument()
    expect(previewButton).not.toHaveClass('reorganize-action-btn--active')
    await user.click(previewButton)

    await waitFor(() => expect(payloads).toHaveLength(2))
    expect(skipSwitch).toBeDisabled()
    pendingPreview.resolve(previewResponse([]))
    expect(await screen.findByText('总数 0')).toBeInTheDocument()
    expect(skipSwitch).toBeEnabled()
    await user.click(skipSwitch)

    expect(skipSwitch).not.toBeChecked()
    expect(screen.getByText(/检测到 1 条成功整理记录.*清理旧目标和历史记录/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重新整理' })).toBeInTheDocument()
    expect(container.querySelector('.reorganize-preview-pane')).not.toBeVisible()
    expect(screen.queryByText('总数 0')).not.toBeInTheDocument()
    await user.click(previewButton)

    expect(await screen.findByText('总数 1')).toBeInTheDocument()
    expect(payloads).toEqual([
      expect.objectContaining({ preview: true, reorganize: true, skip_success: false }),
      expect.objectContaining({ preview: true, reorganize: false, skip_success: true }),
      expect.objectContaining({ preview: true, reorganize: true, skip_success: false }),
    ])
  })

  it('keeps the selected skip option locked after the batch has been accepted', async () => {
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
        HttpResponse.json(apiEnvelope({ items: [{ source: '/downloads/Movie.mkv', state: 'accepted' }] })),
      ),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ historyCount: 1 })
    const skipSwitch = await screen.findByRole('checkbox', { name: '跳过已成功整理记录' })

    await user.click(skipSwitch)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    expect(await screen.findByText('已接收 · 等待后台处理')).toBeInTheDocument()
    expect(skipSwitch).toBeChecked()
    expect(skipSwitch).toBeDisabled()
    expect(screen.getByRole('button', { name: '立即整理' })).toBeDisabled()
    expect(onDone).not.toHaveBeenCalled()
  })
})

describe('ReorganizeDialog payloads and lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    initializationRequestCount = 0
    mocks.progressControllers.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('shows automatic defaults when media type and source are unset', async () => {
    await renderDialog()

    expect(screen.getByLabelText<HTMLSelectElement>('类型')).toHaveDisplayValue('自动')
    expect(screen.getByLabelText<HTMLSelectElement>('数据源')).toHaveDisplayValue('自动')
    expect(screen.queryByRole('checkbox', { name: '跳过已成功整理记录' })).not.toBeInTheDocument()
  })

  it('shows the media id input only after choosing an explicit media type', async () => {
    await renderDialog()

    // 类型为自动时隐藏媒体ID输入框
    expect(screen.queryByLabelText('TheMovieDb编号')).not.toBeInTheDocument()

    // 选择电视剧后按自动数据源显示 TheMovieDb 编号输入框
    await selectOption('类型', 2)
    await waitFor(() => expect(screen.getByLabelText('TheMovieDb编号')).toBeInTheDocument())
    expect(screen.getByLabelText<HTMLSelectElement>('数据源')).toHaveDisplayValue('自动')

    // 切回自动类型后重新隐藏
    await selectOption('类型', 0)
    await waitFor(() => expect(screen.queryByLabelText('TheMovieDb编号')).not.toBeInTheDocument())
  })

  it('deduplicates selected files and submits nullable automatic target fields in one background request', async () => {
    const bodies: unknown[] = []
    const backgrounds: string[] = []
    const first = createFileItem({ name: 'Episode 1.mkv', path: '/downloads/Episode 1.mkv' })
    const second = createFileItem({ name: 'Episode 2.mkv', path: '/downloads/Episode 2.mkv' })
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        backgrounds.push(new URL(request.url).searchParams.get('background') ?? '')
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ items: [first, first, second] })

    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(backgrounds).toEqual(['true'])
    expect(bodies).toEqual([
      expect.objectContaining({
        episode_group: null,
        fileitems: [first, second],
        reorganize: false,
        skip_success: false,
        target_path: null,
        target_storage: null,
        transfer_type: null,
      }),
    ])
    expect(bodies[0]).not.toHaveProperty('fileitem')
    expect(bodies[0]).not.toHaveProperty('media_id')
    expect(bodies[0]).not.toHaveProperty('media_source')
    expect(mocks.progressControllers).toHaveLength(0)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('文件 共 2 项 已加入整理队列！')
  })

  it('submits legacy history file items without type as one batch', async () => {
    const bodies: unknown[] = []
    const first = createFileItem({
      extension: 'mkv',
      name: 'Show.S01E01.mkv',
      path: '/downloads/Show/Show.S01E01.mkv',
      type: undefined,
    })
    const second = createFileItem({
      extension: 'mkv',
      name: 'Show.S01E02.mkv',
      path: '/downloads/Show/Show.S01E02.mkv',
      type: undefined,
    })
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ items: [first, second] })

    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(bodies).toEqual([
      expect.objectContaining({
        fileitems: [first, second],
      }),
    ])
    expect(bodies[0]).not.toHaveProperty('fileitem')
  })

  it('submits mixed file and directory items separately and rotates synchronous progress streams', async () => {
    const bodies: unknown[] = []
    const directory = createFileItem({ name: 'Series', path: '/downloads/Series', type: 'dir' })
    const file = createFileItem({ name: 'Movie.mkv', path: '/downloads/Movie.mkv' })
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ items: [directory, file] })

    await user.click(screen.getByRole('button', { name: '立即整理' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(bodies).toEqual([
      expect.objectContaining({ fileitem: directory, logid: 0 }),
      expect.objectContaining({ fileitem: file, logid: 0 }),
    ])
    expect(mocks.progressControllers).toHaveLength(2)
    expect(mocks.progressControllers[0].key).toBe('reorganize-progress-filetransfer')
    expect(mocks.progressControllers[0].start).toHaveBeenCalledTimes(1)
    expect(mocks.progressControllers[0].stop).toHaveBeenCalledTimes(1)
    expect(mocks.progressControllers[1].start).toHaveBeenCalledTimes(1)
    expect(mocks.progressControllers[1].stop).toHaveBeenCalledTimes(1)
  })

  it('submits selected historical records as one batch with reorganize semantics', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ logids: [41, 42] })

    expect(screen.getByRole('button', { name: '重新整理' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: '跳过已成功整理记录' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(bodies).toEqual([
      expect.objectContaining({
        from_history: false,
        logids: [41, 42],
        reorganize: true,
        skip_success: false,
        target_path: null,
        target_storage: null,
      }),
    ])
    expect(bodies[0]).not.toHaveProperty('fileitem')
    expect(bodies[0]).not.toHaveProperty('logid')
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
  })

  it('updates synchronous progress from SSE and always stops it after success', async () => {
    const response = createDeferred<ApiResponse<null>>()
    let payload: unknown
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        payload = await request.json()
        return HttpResponse.json(await response.promise)
      }),
    )
    const { onDone } = await renderDialog()

    await fireEvent.click(screen.getByRole('button', { name: '立即整理' }))
    await waitFor(() => expect(mocks.progressControllers).toHaveLength(1))
    mocks.progressControllers[0].handler(
      new MessageEvent('message', {
        data: JSON.stringify({ text: 'fallback', text_i18n: '正在写入媒体库', value: 65 }),
      }),
    )
    await waitFor(() => expect(screen.getByTestId('transfer-progress')).toHaveTextContent('正在写入媒体库:65'))

    response.resolve(apiEnvelope(null))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(payload).toEqual(
      expect.objectContaining({
        fileitems: [expect.objectContaining({ path: '/downloads/Movie.mkv' })],
        target_path: null,
        target_storage: null,
      }),
    )
    expect(mocks.progressControllers[0].stop).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('transfer-progress')).not.toBeInTheDocument()
  })

  it('stops the active progress stream when unmounted during a request', async () => {
    const response = createDeferred<ApiResponse<null>>()
    const requestCompleted = createDeferred<void>()
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async () => {
        const body = await response.promise
        requestCompleted.resolve()
        return HttpResponse.json(body)
      }),
    )
    const { unmount } = await renderDialog()

    await fireEvent.click(screen.getByRole('button', { name: '立即整理' }))
    await waitFor(() => expect(mocks.progressControllers).toHaveLength(1))
    unmount()

    expect(mocks.progressControllers[0].stop).toHaveBeenCalledTimes(1)
    response.resolve(apiEnvelope(null))
    await requestCompleted.promise
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  it('同路径的两份媒体库分别选择，源旧类型固定首实例且不改写原始文件', async () => {
    const bodies: ManualTransferPayload[] = []
    const source = createFileItem({ storage: 'nas', fileid: 'same-file' })
    const directories: TransferDirectoryConf[] = [
      {
        storage: 'nas',
        name: '工作目录',
        priority: 0,
        library_storage: 'nas',
        library_path: '/same/',
        scraping: true,
        transfer_type: 'copy',
      },
      {
        storage: 'nas',
        name: '家庭目录',
        priority: 1,
        library_storage: 'storage-second',
        library_path: '/same/',
        scraping: false,
        transfer_type: 'copy',
      },
    ]
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push((await request.json()) as ManualTransferPayload)
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      items: [source],
      directories,
      storages: [
        { id: 'storage-first', type: 'nas', name: '工作' },
        { id: 'storage-second', type: 'nas', name: '家庭' },
      ],
    })
    expect(screen.getByRole('option', { name: '/same/ · 工作' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '/same/ · 家庭' })).toBeInTheDocument()
    await selectOption('目的路径', 2)
    expect(screen.getByLabelText('目的存储')).toHaveDisplayValue('家庭')
    expect(screen.queryByRole('option', { name: '硬链接' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({
      fileitems: [{ storage: 'storage-first', fileid: 'same-file' }],
      target_storage: 'storage-second',
      target_path: '/same/',
      scrape: false,
    })
    await selectOption('目的路径', 1)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toMatchObject({ target_storage: 'storage-first', target_path: '/same/', scrape: true })
    expect(source.storage).toBe('nas')
  })

  it('真实 Combobox 展示账号名称，组合选项值不会作为真实目录提交', async () => {
    const bodies: ManualTransferPayload[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push((await request.json()) as ManualTransferPayload)
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      realTargetPath: true,
      directories: ['storage-first', 'storage-second'].map((storage, priority) => ({
        name: storage,
        priority,
        storage: 'local',
        library_storage: storage,
        library_path: '/same/',
        transfer_type: 'copy',
      })),
      storages: [
        { id: 'storage-first', type: 'nas', name: '工作' },
        { id: 'storage-second', type: 'nas', name: '家庭' },
      ],
    })
    await user.click(screen.getByLabelText('目的路径'))
    await user.click(await screen.findByRole('option', { name: '/same/ · 家庭' }))
    expect(screen.getByLabelText('目的路径')).toHaveValue('/same/ · 家庭')
    expect(screen.getByLabelText('目的存储')).toHaveDisplayValue('家庭')
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ target_storage: 'storage-second', target_path: '/same/' })
  })

  it('自由输入的同路径存在账号歧义时阻止请求，明确选中账号后才提交', async () => {
    const bodies: ManualTransferPayload[] = []
    const directories: TransferDirectoryConf[] = ['storage-first', 'storage-second'].map((storage, priority) => ({
      name: storage,
      priority,
      storage: 'local',
      library_storage: storage,
      library_path: '/same/',
      transfer_type: 'copy',
    }))
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push((await request.json()) as ManualTransferPayload)
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      freePathInput: true,
      directories,
      storages: [
        { id: 'storage-first', type: 'nas', name: '工作' },
        { id: 'storage-second', type: 'nas', name: '家庭' },
      ],
    })
    await fireEvent.update(screen.getByRole('textbox', { name: '目的路径自由输入' }), '/same/')
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    expect(bodies).toHaveLength(0)
    expect(mocks.toastError).toHaveBeenCalledWith('请选择存储')
    await selectOption('目的存储', 2)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ target_storage: 'storage-second', target_path: '/same/' })
  })

  it('同账号别名和 ID 去重，但相同路径/fileid 的兄弟账号文件都保留', async () => {
    const bodies: ManualTransferPayload[] = []
    const targetRequests: ManualTransferTargetPathRequest[] = []
    const source = createFileItem({ storage: 'nas', fileid: 'same-file' })
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push((await request.json()) as ManualTransferPayload)
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      items: [source, { ...source, storage: 'storage-first' }, { ...source, storage: 'storage-second' }],
      onTargetPathRequest: body => targetRequests.push(body),
      storages: [
        { id: 'storage-first', type: 'nas', name: '工作' },
        { id: 'storage-second', type: 'nas', name: '家庭' },
      ],
    })
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0].fileitems?.map(item => item.storage)).toEqual(['storage-first', 'storage-second'])
    expect(targetRequests).toEqual([{ fileitems: bodies[0].fileitems, target_storage: null }])
    expect(source.storage).toBe('nas')
  })

  it('applies a configured library target and can reset every derived field back to automatic', async () => {
    const bodies: unknown[] = []
    const directory: TransferDirectoryConf = {
      library_category_folder: true,
      library_path: '/library/tv',
      library_storage: 'remote',
      library_type_folder: true,
      name: '电视剧目录',
      priority: 1,
      scraping: true,
      storage: 'local',
      transfer_type: 'copy',
    }
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      directories: [directory],
      storages: [{ name: '远程存储', type: 'remote' }],
    })

    expect(screen.getByRole('option', { name: '远程存储' })).toBeInTheDocument()
    await selectOption('目的路径', 1)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(1))

    expect(bodies[0]).toEqual(
      expect.objectContaining({
        library_category_folder: true,
        library_type_folder: true,
        scrape: true,
        target_path: '/library/tv',
        target_storage: 'remote',
        transfer_type: 'copy',
      }),
    )

    await selectOption('目的路径', 0)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toEqual(
      expect.objectContaining({
        library_category_folder: null,
        library_type_folder: null,
        scrape: null,
        target_path: null,
        target_storage: null,
        transfer_type: null,
      }),
    )
  })

  it('previews and explicitly applies the backend matched target path', async () => {
    const bodies: unknown[] = []
    const targetRequests: ManualTransferTargetPathRequest[] = []
    const directory: TransferDirectoryConf = {
      library_category_folder: true,
      library_path: '/library/tv',
      library_storage: 'remote',
      library_type_folder: true,
      name: '电视剧目录',
      priority: 1,
      scraping: true,
      storage: 'local',
      transfer_type: 'copy',
    }
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      directories: [directory],
      onTargetPathRequest: payload => targetRequests.push(payload),
      storages: [{ name: '远程存储', type: 'remote' }],
      targetPathMatch: {
        library_category_folder: true,
        library_type_folder: true,
        scrape: true,
        target_path: '/library/tv',
        target_storage: 'remote',
        transfer_type: 'copy',
      },
    })

    expect(await screen.findByText('自动匹配到 远程存储 · /library/tv')).toBeInTheDocument()
    expect(targetRequests).toEqual([
      {
        fileitem: expect.objectContaining({ path: '/downloads/Movie.mkv' }),
        target_storage: null,
      },
    ])
    await user.click(screen.getByRole('button', { name: '使用匹配路径' }))
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual(
      expect.objectContaining({
        library_category_folder: true,
        library_type_folder: true,
        scrape: true,
        target_path: '/library/tv',
        target_storage: 'remote',
        transfer_type: 'copy',
      }),
    )
  })

  it('shows the matched directory scrape setting while keeping automatic payload semantics', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      storages: [{ name: '本机存储', type: 'local' }],
      targetPathMatch: {
        scrape: true,
        target_path: '/library/movies',
        target_storage: 'local',
        transfer_type: 'copy',
      },
    })

    expect(await screen.findByText('自动匹配到 本机存储 · /library/movies')).toBeInTheDocument()
    expect((screen.getByLabelText('刮削元数据') as HTMLInputElement).checked).toBe(true)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual(expect.objectContaining({ scrape: null, target_path: null }))
    expect(mocks.toastWarning).not.toHaveBeenCalledWith(
      '整理已提交，但未开启刮削；文件将保留源标签，可到详情页再次刮削。',
    )
  })

  it('warns after a successful transfer when scraping stays disabled', async () => {
    server.use(http.post(new URL('transfer/manual', API_BASE_URL).href, () => HttpResponse.json(apiEnvelope(null))))
    const user = userEvent.setup()
    await renderDialog({
      storages: [{ name: '本机存储', type: 'local' }],
      targetPathMatch: { scrape: false, target_path: '/library/movies', target_storage: 'local' },
    })

    expect(await screen.findByText('自动匹配到 本机存储 · /library/movies')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() =>
      expect(mocks.toastWarning).toHaveBeenCalledWith(
        '整理已提交，但未开启刮削；文件将保留源标签，可到详情页再次刮削。',
      ),
    )
  })

  it('does not request or overwrite an explicit target path', async () => {
    const bodies: unknown[] = []
    const targetRequest = vi.fn()
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      onTargetPathRequest: targetRequest,
      targetPath: '/custom/library',
      targetStorage: 'local',
    })

    expect(screen.queryByText(/自动匹配到/)).not.toBeInTheDocument()
    expect(targetRequest).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual(
      expect.objectContaining({
        target_path: '/custom/library',
        target_storage: 'local',
      }),
    )
  })

  it('keeps manual organization available when target path matching fails', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({ targetPathStatus: 503 })

    expect(await screen.findByText('无法预览自动目的路径，不影响手动选择或整理')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toEqual(expect.objectContaining({ target_path: null, target_storage: null }))
  })

  it('submits media selection, episode group, episode formatting, and folder options from the form', async () => {
    const bodies: unknown[] = []
    server.use(
      http.get(new URL('media/groups/600', API_BASE_URL).href, () =>
        HttpResponse.json(apiEnvelope([{ episode_count: 12, group_count: 1, id: 'group-1', name: '播出顺序' }])),
      ),
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog()

    // 类型为自动时媒体ID输入框隐藏，先选择类型再查询媒体编号
    await selectOption('类型', 2)
    await user.click(screen.getByRole('button', { name: '查询媒体编号' }))
    await user.click(screen.getByRole('button', { name: '选择电视剧' }))
    await waitFor(() => expect(screen.getByRole('option', { name: '播出顺序' })).toBeInTheDocument())
    await selectOption('类型', 2)
    await selectOption('剧集组', 1)
    await selectOption('季', 2)
    await fireEvent.input(screen.getByLabelText('集'), { target: { value: '1-3' } })
    await fireEvent.input(screen.getByLabelText('集数定位'), { target: { value: '{season_episode}' } })
    await fireEvent.input(screen.getByLabelText('集数偏移'), { target: { value: 'EP+1' } })
    await fireEvent.input(screen.getByLabelText('指定Part'), { target: { value: 'part2' } })
    await fireEvent.input(screen.getByLabelText('最小文件大小（MB）'), { target: { value: '128' } })
    await user.click(screen.getByLabelText('按类型分类'))
    await user.click(screen.getByLabelText('按类别分类'))
    await user.click(screen.getByLabelText('刮削元数据'))
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual(
      expect.objectContaining({
        episode_detail: '1-3',
        episode_format: '{season_episode}',
        episode_group: 'group-1',
        episode_offset: 'EP+1',
        episode_part: 'part2',
        library_category_folder: true,
        library_type_folder: true,
        media_id: '600',
        media_source: 'themoviedb',
        min_filesize: 128,
        scrape: true,
        season: 2,
        type_name: '电视剧',
      }),
    )

    await selectOption('数据源', 2)
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toEqual(
      expect.objectContaining({
        episode_group: null,
      }),
    )
    expect(bodies[1]).not.toHaveProperty('media_id')
    expect(bodies[1]).not.toHaveProperty('media_source')
  })

  it('recommends an episode format and includes it in the next request', async () => {
    const recommendationBodies: unknown[] = []
    const transferBodies: unknown[] = []
    server.use(
      http.post(new URL('transfer/episode-format/recommend', API_BASE_URL).href, async ({ request }) => {
        recommendationBodies.push(await request.json())
        return HttpResponse.json({
          data: {
            episode_format: '{season_episode}',
            message: '已匹配',
            pattern: 'S(\\d+)E(\\d+)',
            rule_name: '标准季集',
            sample_file: 'Movie.mkv',
          },
          message: '',
          success: true,
        })
      }),
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        transferBodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({ episodeRules: [{ name: '标准季集' }] })

    await selectOption('类型', 2)
    await user.click(screen.getByRole('button', { name: 'mdi-text-recognition' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('已生成集数定位模板'))
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    expect(recommendationBodies).toEqual([
      {
        fileitem: expect.objectContaining({ path: '/downloads/Movie.mkv' }),
      },
    ])
    await waitFor(() => expect(transferBodies).toHaveLength(1))
    expect(transferBodies[0]).toEqual(expect.objectContaining({ episode_format: '{season_episode}' }))
  })

  it('emits close and submits the historical recognition preference', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json(apiEnvelope(null))
      }),
    )
    const user = userEvent.setup()
    const { onClose } = await renderDialog({ logids: [41] })

    await user.click(screen.getByLabelText('复用历史识别信息'))
    await user.click(screen.getByRole('button', { name: '关闭' }))
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual(expect.objectContaining({ from_history: true, logids: [41] }))
  })
})

describe('ReorganizeDialog preview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    initializationRequestCount = 0
    mocks.progressControllers.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  /** 验证小屏操作区脱离内容滚动容器，且预览面板按表单后顺序展示。 */
  it('keeps mobile actions fixed outside the scrollable form and stacks preview below it', async () => {
    const originalInnerWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 })
    window.dispatchEvent(new Event('resize'))

    try {
      server.use(
        http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
          HttpResponse.json(
            previewResponse([
              {
                source: '/downloads/Movie.mkv',
                success: true,
                target: '/library/Movie.mkv',
              },
            ]),
          ),
        ),
      )
      const user = userEvent.setup()
      const { container } = await renderDialog()

      expect(container.querySelector('.reorganize-form-pane__actions')).not.toBeInTheDocument()
      const actions = container.querySelector('.reorganize-dialog-card__actions')
      expect(actions).toBeInTheDocument()
      expect(actions?.closest('.reorganize-dialog-card__body')).toBeNull()

      await user.click(screen.getByRole('button', { name: '预览' }))

      const mainRow = container.querySelector('.reorganize-main-row')
      expect(mainRow?.children[0]).toHaveClass('reorganize-form-pane')
      expect(mainRow?.children[1]).toHaveClass('reorganize-preview-pane')
      expect(container.querySelector('.reorganize-form-pane__actions')).not.toBeInTheDocument()
      expect(container.querySelector('.reorganize-dialog-card__actions')).toBeInTheDocument()
      expect(await screen.findByText('/library/Movie.mkv')).toBeInTheDocument()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth })
      window.dispatchEvent(new Event('resize'))
    }
  })

  it('keeps partial preview failures as successful response data', async () => {
    const payloads: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        payloads.push(await request.json())
        return HttpResponse.json(
          previewResponse(
            [
              {
                source: '/downloads/Episode 1.mkv',
                success: true,
                target: '/library/Series/S01E01.mkv',
                title: 'Series',
                type: '电视剧',
              },
              {
                message: '未识别到集数',
                source: '/downloads/Episode 2.mkv',
                success: false,
                target: '',
                title: 'Series',
                type: '电视剧',
              },
            ],
            '部分文件无法整理',
          ),
        )
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog({
      items: [
        createFileItem({ name: 'Episode 1.mkv', path: '/downloads/Episode 1.mkv' }),
        createFileItem({ name: 'Episode 2.mkv', path: '/downloads/Episode 2.mkv' }),
      ],
    })

    await user.click(screen.getByRole('button', { name: '预览' }))

    expect(await screen.findByText('部分文件无法整理')).toBeInTheDocument()
    expect(screen.getByText('总数 2')).toBeInTheDocument()
    expect(screen.getByText('成功 1')).toBeInTheDocument()
    expect(screen.getByText('失败 1')).toBeInTheDocument()
    expect(screen.getByText('未识别到集数')).toBeInTheDocument()
    expect(payloads).toEqual([
      expect.objectContaining({
        fileitems: expect.arrayContaining([
          expect.objectContaining({ path: '/downloads/Episode 1.mkv' }),
          expect.objectContaining({ path: '/downloads/Episode 2.mkv' }),
        ]),
        preview: true,
      }),
    ])
    expect(mocks.toastWarning).toHaveBeenCalledWith('成功 1，失败 1')
    expect(mocks.toastError).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('previews selected historical records in one batch request', async () => {
    const payloads: unknown[] = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        payloads.push(await request.json())
        return HttpResponse.json(
          previewResponse([
            {
              source: '/downloads/Show/Show.S01E01.mkv',
              target: '/library/电视剧/Show (2004)/Season 1/Show - S01E01.mkv',
              success: true,
              title: 'Show (2004)',
              type: '电视剧',
            },
            {
              source: '/downloads/Show/Show.S01E02.mkv',
              target: '/library/电视剧/Show (2004)/Season 1/Show - S01E02.mkv',
              success: true,
              title: 'Show (2004)',
              type: '电视剧',
            },
          ]),
        )
      }),
    )
    const user = userEvent.setup()
    await renderDialog({ logids: [41, 42] })

    expect(screen.queryByRole('checkbox', { name: '跳过已成功整理记录' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '预览' }))

    expect(await screen.findByText('Show (2004)')).toBeInTheDocument()
    expect(screen.getByText('总数 2')).toBeInTheDocument()
    expect(payloads).toEqual([
      expect.objectContaining({
        logids: [41, 42],
        preview: true,
        reorganize: true,
        skip_success: false,
      }),
    ])
  })

  it('merges and deduplicates preview results from separate source requests', async () => {
    const payloads: Array<Record<string, unknown>> = []
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, async ({ request }) => {
        const payload = (await request.json()) as Record<string, unknown>
        payloads.push(payload)
        const source = (payload.fileitem as FileItem).path
        return HttpResponse.json(
          previewResponse([
            {
              source: '/downloads/shared.nfo',
              success: true,
              target: '/library/shared.nfo',
            },
            {
              source,
              success: true,
              target: `/library/${(payload.fileitem as FileItem).name}`,
            },
          ]),
        )
      }),
    )
    const user = userEvent.setup()
    await renderDialog({
      items: [
        createFileItem({ name: 'Series', path: '/downloads/Series', type: 'dir' }),
        createFileItem({ name: 'Movie.mkv', path: '/downloads/Movie.mkv' }),
      ],
    })

    await user.click(screen.getByRole('button', { name: '预览' }))

    expect(await screen.findByText('总数 3')).toBeInTheDocument()
    expect(screen.getByText('成功 3')).toBeInTheDocument()
    expect(screen.getByText('失败 0')).toBeInTheDocument()
    expect(screen.getAllByText('shared.nfo')).toHaveLength(2)
    expect(payloads).toHaveLength(2)
    expect(payloads).toEqual([
      expect.objectContaining({ fileitem: expect.objectContaining({ type: 'dir' }), preview: true }),
      expect.objectContaining({ fileitem: expect.objectContaining({ type: 'file' }), preview: true }),
    ])
  })

  it('summarizes a business-level preview failure without closing the preview', async () => {
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
        HttpResponse.json(apiEnvelope(null, false, '目标目录不可用')),
      ),
    )
    const user = userEvent.setup()
    await renderDialog()

    await user.click(screen.getByRole('button', { name: '预览' }))

    expect(await screen.findByText('总数 1')).toBeInTheDocument()
    expect(screen.getByText('成功 0')).toBeInTheDocument()
    expect(screen.getByText('失败 1')).toBeInTheDocument()
    expect(screen.getAllByText('目标目录不可用')).toHaveLength(2)
    expect(mocks.toastWarning).toHaveBeenCalledWith('成功 0，失败 1')
  })

  it('does not treat empty log ids and file items as a successful empty preview', async () => {
    let requestCount = 0
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () => {
        requestCount += 1
        return HttpResponse.json(previewResponse([]))
      }),
    )
    const user = userEvent.setup()
    await renderDialog({ items: [], logids: [] })

    await user.click(screen.getByRole('button', { name: '预览' }))

    expect(requestCount).toBe(0)
    expect(screen.queryByText('总数 0')).not.toBeInTheDocument()
    expect(screen.queryByText('成功 0')).not.toBeInTheDocument()
    expect(screen.queryByText('失败 0')).not.toBeInTheDocument()
  })

  it('pages through long preview results and can collapse the preview again', async () => {
    const items = Array.from({ length: 21 }, (_, index) => ({
      source: `/downloads/Episode ${index + 1}.mkv`,
      success: true,
      target: `/library/Episode ${index + 1}.mkv`,
    }))
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () => HttpResponse.json(previewResponse(items))),
    )
    const user = userEvent.setup()
    const { container } = await renderDialog()

    await user.click(screen.getByRole('button', { name: '预览' }))
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    const paginationButtons = container.querySelectorAll('.reorganize-preview-pane__pagination button')
    expect(paginationButtons).toHaveLength(2)

    await fireEvent.click(paginationButtons[1])
    expect(await screen.findByText('2 / 2')).toBeInTheDocument()
    expect(screen.getAllByText('Episode 21.mkv')).toHaveLength(2)

    await fireEvent.click(paginationButtons[0])
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '预览' }))
    expect(screen.getByRole('button', { name: '预览' })).not.toHaveClass('reorganize-action-btn--active')
  })
})

describe('ReorganizeDialog submission results', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    initializationRequestCount = 0
    mocks.progressControllers.length = 0
  })

  it('retains per-item execution results when only part of a batch succeeds', async () => {
    initializationRequestCount = 0
    const user = userEvent.setup()
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
        HttpResponse.json(
          apiEnvelope(
            {
              items: [
                { source: '/downloads/first.mkv', success: true, state: 'accepted' },
                {
                  source: '/downloads/second.mkv',
                  success: false,
                  state: 'failed',
                  failure_stage: 'destination_access',
                  message: '目标目录不可写',
                  recovery_action: '检查权限后重试',
                },
              ],
            },
            false,
            '批次未全部成功',
          ),
        ),
      ),
    )
    const onDone = vi.fn()
    await renderDialog({ logids: [11, 12], onDone })
    await user.click(screen.getByRole('button', { name: '重新整理' }))
    expect(await screen.findByText('本次提交结果')).toBeInTheDocument()
    expect(screen.getByText('已接收 · 等待后台处理')).toBeInTheDocument()
    expect(screen.getByText(/\/downloads\/second.mkv/)).toBeInTheDocument()
    expect(screen.getByText('目标目录不可写')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重新整理' })).toBeDisabled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it.each([
    ['accepted', '已接收 · 等待后台处理'],
    ['retry_wait', '后台重试中'],
    ['manual_review', '等待人工复核'],
    ['completed', '已完成'],
  ])('keeps %s visible and prevents resubmitting the same request', async (state, label) => {
    let requestCount = 0
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () => {
        requestCount += 1
        return HttpResponse.json(apiEnvelope({ items: [{ source: '/downloads/movie.mkv', state }] }))
      }),
    )
    const user = userEvent.setup()
    const { onDone } = await renderDialog()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    expect(await screen.findByText(label)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '加入整理队列' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '立即整理' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '立即整理' }))
    expect(requestCount).toBe(1)
    expect(onDone).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '查看整理队列' }))
    expect(mocks.openSharedDialog).toHaveBeenCalledWith(expect.any(Object), {}, {}, { closeOn: ['close'] })
  })

  it.each([
    ['failed', '失败'],
    ['skipped', '已跳过'],
  ])('allows another attempt after all items were %s', async (state, label) => {
    let requestCount = 0
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () => {
        requestCount += 1
        return HttpResponse.json(
          apiEnvelope(
            { items: [{ source: '/downloads/movie.mkv', state, failure_stage: 'new_stage' }] },
            false,
            '未完成',
          ),
        )
      }),
    )
    const user = userEvent.setup()
    await renderDialog()
    await user.click(screen.getByRole('button', { name: '立即整理' }))
    expect(await screen.findByText(label)).toBeInTheDocument()
    expect(screen.getByText(/new_stage/)).not.toHaveTextContent('transferHistory.failureStages')
    expect(screen.getByRole('button', { name: '立即整理' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: '立即整理' }))
    await waitFor(() => expect(requestCount).toBe(2))
    expect(screen.getAllByText(label)).toHaveLength(1)
  })

  it('does not announce queue acceptance when the backend only skipped existing history', async () => {
    server.use(
      http.post(new URL('transfer/manual', API_BASE_URL).href, () =>
        HttpResponse.json(apiEnvelope({ items: [{ state: 'skipped', message: '此文件已有成功整理记录' }] })),
      ),
    )
    const user = userEvent.setup()
    await renderDialog()
    await user.click(screen.getByRole('button', { name: '加入整理队列' }))
    expect(await screen.findByText('已跳过')).toBeInTheDocument()
    expect(screen.getByText('此文件已有成功整理记录')).toBeInTheDocument()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '加入整理队列' })).toBeEnabled()
  })
})
