import AccountSettingSystem from '@/views/setting/AccountSettingSystem.vue'
import { useGlobalSettingsStore } from '@/stores'
import vuetify from '@/plugins/vuetify'
import { fireEvent, screen, waitFor, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@tests/support/render'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateSharedData } from '@/utils/sharedDataCache'
import { flushPromises } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  getApiBusinessErrorMessage: vi.fn(),
  openSharedDialog: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastSuccess: vi.fn(),
  useSilentSettingRefresh: vi.fn(),
}))

vi.mock('colorthief', () => ({
  /** 提供不依赖真实图片的测试颜色。 */
  default: class ColorThief {
    /** 返回稳定测试色，避免设置页子组件加载原生图像依赖。 */
    getColor() {
      return [40, 169, 225]
    }
  },
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: mocks.apiGet,
    post: mocks.apiPost,
  }),
  getApiBusinessErrorMessage: mocks.getApiBusinessErrorMessage,
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({
    error: mocks.toastError,
    info: mocks.toastInfo,
    success: mocks.toastSuccess,
  }),
}))

vi.mock('@/composables/useSilentSettingRefresh', () => ({
  useSilentSettingRefresh: mocks.useSilentSettingRefresh,
}))

vi.mock('@/composables/useSharedDialog', () => ({
  openSharedDialog: mocks.openSharedDialog,
}))

vi.mock('@/components/cards/DownloaderCard.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      name: 'DownloaderCardStub',
      props: {
        downloader: { type: Object, required: true },
        downloaders: { type: Array, required: true },
        allowRefresh: { type: Boolean, default: true },
      },
      emits: ['change', 'close'],
      template: `
        <section :aria-label="'downloader-' + downloader.name">
          <span>{{ downloader.name }} / {{ downloader.type }} / {{ allowRefresh }}</span>
          <button
            :aria-label="'change-' + downloader.name"
            @click="$emit('change', { ...downloader, name: downloader.name + '-edited', enabled: true }, downloader.name)"
          >change</button>
          <button :aria-label="'remove-' + downloader.name" @click="$emit('close')">remove</button>
        </section>
      `,
    }),
  }
})

vi.mock('@/components/cards/MediaServerCard.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      name: 'MediaServerCardStub',
      props: {
        mediaserver: { type: Object, required: true },
        mediaservers: { type: Array, required: true },
        defaultSyncInterval: { type: Number, default: undefined },
      },
      emits: ['change', 'close'],
      template: `
        <section :aria-label="'mediaserver-' + mediaserver.name">
          <span>{{ mediaserver.name }} / {{ mediaserver.type }} / {{ defaultSyncInterval ?? 'none' }}</span>
          <button
            :aria-label="'change-' + mediaserver.name"
            @click="$emit('change', { ...mediaserver, name: mediaserver.name + '-edited', enabled: true }, mediaserver.name)"
          >change</button>
          <button :aria-label="'remove-' + mediaserver.name" @click="$emit('close')">remove</button>
        </section>
      `,
    }),
  }
})

vi.mock('vuedraggable', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'DraggableStub',
      props: { modelValue: { type: Array, default: () => [] } },
      emits: ['update:modelValue'],
      setup(props, { emit, slots }) {
        return () => {
          const items = props.modelValue as Array<{ name?: string }>
          return h('div', [
            h(
              'button',
              {
                'aria-label': `reverse-${items[0]?.name ?? 'empty'}`,
                onClick: () => emit('update:modelValue', [...items].reverse()),
              },
              'reverse',
            ),
            ...items.map(element => slots.item?.({ element })),
          ])
        }
      },
    }),
  }
})

/** 提供可手动完成或拒绝的请求，验证并发返回顺序。 */
function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

/** 提供共享弹窗的控制器替身，隔离弹窗生命周期。 */
function createDialogController() {
  return { close: vi.fn(), id: 1, updateProps: vi.fn() }
}

let systemEnv: Record<string, unknown>
/** 后端对敏感设置只返回掩码；null 表示未设置。 */
let githubTokenValue: string | null

const downloadersFixture = [
  { name: '下载器1', type: 'qbittorrent', default: false, enabled: true, config: { host: 'qb.example' } },
  { name: '下载器3', type: 'qbittorrent', default: false, enabled: false, config: { host: 'qb2.example' } },
]

const mediaServersFixture = [
  { name: '服务器1', type: 'emby', enabled: true, config: { host: 'emby.example' } },
  { name: '服务器3', type: 'emby', enabled: false, config: { host: 'emby2.example' } },
]

let downloadersSetting: Array<Record<string, unknown>>
let mediaServersSetting: Array<Record<string, unknown>>
let scrapingSetting: Record<string, boolean | string>
let artworkSetting: Record<string, unknown> | undefined

const BASIC_SETTING_KEYS = ['API_TOKEN', 'APP_DOMAIN']

/** 用独立配置夹具响应设置页加载请求，阻止访问真实后端。 */
function mockLoadedSettings() {
  mocks.apiGet.mockImplementation((endpoint: string) => {
    if (endpoint === 'system/env') return { success: true, data: systemEnv }
    if (endpoint === 'system/settings') {
      return {
        success: true,
        data: { settings: [{ setting_key: 'GITHUB_TOKEN', redacted: true, value: githubTokenValue }] },
      }
    }
    if (endpoint === 'system/module-settings') {
      return {
        success: true,
        data: {
          modules: [
            {
              id: 'BackendDeclaredModule',
              name: 'backend-module',
              name_i18n: '后端动态模块',
              description_i18n: '测试模块说明',
              description_key: 'system.modules.BackendDeclaredModule.description',
              enabled: true,
            },
          ],
        },
      }
    }
    if (endpoint === 'system/module-catalog') {
      return {
        success: true,
        data: {
          modules: [
            {
              id: 'QbittorrentModule',
              name: 'Qbittorrent',
              name_i18n: 'Qbittorrent',
              type: 'downloader',
              subtype: 'Qbittorrent',
              option_value: 'qbittorrent',
              enabled: true,
              active: true,
            },
            {
              id: 'EmbyModule',
              name: 'Emby',
              name_i18n: 'Emby',
              type: 'mediaserver',
              subtype: 'Emby',
              option_value: 'emby',
              enabled: true,
              active: true,
            },
          ],
        },
      }
    }
    if (endpoint === 'media/source') {
      return { success: true, data: [] }
    }
    if (endpoint === 'system/database/backups') return { success: true, data: [] }
    if (endpoint === 'system/setting/Downloaders')
      return { success: true, data: { value: structuredClone(downloadersSetting) } }
    if (endpoint === 'system/setting/MediaServers')
      return { success: true, data: { value: structuredClone(mediaServersSetting) } }
    if (endpoint === 'system/setting/ScrapingSwitchs')
      return { success: true, data: { value: structuredClone(scrapingSetting) } }
    if (endpoint === 'system/setting/ScrapingArtwork' && artworkSetting !== undefined)
      return { success: true, data: { value: structuredClone(artworkSetting) } }
    throw new Error(`Unexpected GET ${endpoint}`)
  })
}

/** 为异步表单字段提供可真实回写 v-model 的测试边界。 */
function createModelFieldStub(name: string) {
  return defineComponent({
    name,
    inheritAttrs: false,
    props: {
      label: { type: String, default: '' },
      modelValue: { default: '' },
      placeholder: { type: String, default: '' },
      storage: { type: String, default: undefined },
    },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h('label', [
          h('span', props.label),
          h('input', {
            'aria-label': props.label,
            'data-storage': props.storage,
            placeholder: props.placeholder,
            value: props.modelValue ?? '',
            onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value),
          }),
        ])
    },
  })
}

/** 保留选择值契约，排除 Vuetify 菜单动画和定位对设置业务测试的影响。 */
const SelectFieldStub = defineComponent({
  name: 'VSelectStub',
  props: {
    disabled: { type: Boolean, default: false },
    itemTitle: { type: String, default: 'title' },
    itemValue: { type: String, default: 'value' },
    items: { type: Array, default: () => [] },
    label: { type: String, default: '' },
    modelValue: { default: null },
    multiple: { type: Boolean, default: false },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const itemValue = (item: unknown) => {
      if (!item || typeof item !== 'object') return item
      return (item as Record<string, unknown>)[props.itemValue]
    }
    const itemTitle = (item: unknown) => {
      if (!item || typeof item !== 'object') return String(item ?? '')
      return String((item as Record<string, unknown>)[props.itemTitle] ?? '')
    }
    const findItemValue = (value: string) => props.items.map(itemValue).find(item => String(item) === value)

    return () =>
      h('label', [
        h('span', props.label),
        h(
          'select',
          {
            'aria-label': props.label,
            disabled: props.disabled,
            multiple: props.multiple,
            onChange: (event: Event) => {
              const select = event.target as HTMLSelectElement
              if (props.multiple) {
                const selectedValues = Array.from(select.selectedOptions, option => findItemValue(option.value))
                emit('update:modelValue', selectedValues)
                return
              }
              emit('update:modelValue', findItemValue(select.value))
            },
            ...(props.multiple ? {} : { value: String(props.modelValue ?? '') }),
          },
          props.items.map(item => {
            const value = itemValue(item)
            const selected = props.multiple
              ? (props.modelValue as unknown[] | null)?.some(modelValue => String(modelValue) === String(value))
              : String(props.modelValue ?? '') === String(value)
            return h('option', { selected, value: String(value) }, itemTitle(item))
          }),
        ),
      ])
  },
})

const CronFieldStub = createModelFieldStub('VCronFieldStub')
const PathFieldStub = createModelFieldStub('VPathFieldStub')

/** 用实际系统设置组件验证加载、编辑和保存。 */
async function renderSettings(props: { active?: boolean } = {}) {
  invalidateSharedData()
  const result = await renderWithProviders(AccountSettingSystem, {
    props,
    global: {
      components: { VCronField: CronFieldStub, VPathField: PathFieldStub },
      stubs: { VDialogCloseBtn: true, VSelect: SelectFieldStub },
    },
    stubActions: false,
  })
  await flushPromises()
  return result
}

/** 限定基础设置卡片，避免与高级设置中的控件重名。 */
function getBasicCard() {
  const card = screen.getByText('基础设置').closest('.v-card')
  expect(card).not.toBeNull()
  return within(card as HTMLElement)
}

/** 按标题限定当前要操作的设置卡片。 */
function getSettingsCard(title: string) {
  const card = screen.getByText(title, { selector: '.v-card-title' }).closest('.v-card')
  expect(card).not.toBeNull()
  return within(card as HTMLElement)
}

/** 从正式入口打开高级设置页签。 */
async function openAdvancedTab(tab: string) {
  await fireEvent.click(screen.getByRole('button', { name: /高级设置/ }))
  await fireEvent.click(await screen.findByRole('tab', { name: tab }))
  return within(screen.getByRole('dialog'))
}

/** 兼容原生下拉替身与 Vuetify 菜单的选项操作。 */
async function selectOption(label: string, option: string) {
  const user = userEvent.setup()
  const control = screen.getByLabelText(label)
  if (control instanceof HTMLSelectElement) {
    if (control.multiple) {
      const nextOption = within(control).getByRole('option', { name: option }) as HTMLOptionElement
      await user.selectOptions(control, nextOption.value)
    } else {
      await user.selectOptions(control, option)
    }
    return
  }
  await user.click(control)
  await user.click(await screen.findByRole('option', { name: option }))
}

/** 按接口路径读取首个保存请求，验证持久化载荷。 */
function findPost(path: string) {
  return mocks.apiPost.mock.calls.find(call => call[0] === path)
}

describe('AccountSettingSystem', () => {
  beforeEach(() => {
    vuetify.theme.global.name.value = 'dark'
    vi.spyOn(console, 'log').mockImplementation(() => {})
    mocks.apiGet.mockReset()
    mocks.apiPost.mockReset()
    mocks.openSharedDialog.mockReset()
    mocks.toastError.mockReset()
    mocks.toastInfo.mockReset()
    mocks.toastSuccess.mockReset()
    mocks.useSilentSettingRefresh.mockReset()
    systemEnv = {
      APP_DOMAIN: 'https://moviepilot.example',
      API_TOKEN: '1234567890abcdef',
      // 旧配置可能仍带着已删除的数据库类型选择，加载后不展示也不回写。
      DB_TYPE: 'sqlite',
      RUST_ACCEL_AVAILABLE: false,
    }
    githubTokenValue = null
    downloadersSetting = structuredClone(downloadersFixture)
    mediaServersSetting = structuredClone(mediaServersFixture)
    scrapingSetting = {}
    artworkSetting = undefined
    mocks.openSharedDialog.mockImplementation(() => createDialogController())
    mocks.apiPost.mockResolvedValue({ success: true })
    mockLoadedSettings()
  })

  it('loads declared basic values, preserves defaults, and follows active refresh state', async () => {
    const { rerender } = await renderSettings()

    expect(await screen.findByLabelText('访问域名')).toHaveValue('https://moviepilot.example')
    expect(screen.getByLabelText('API令牌')).toHaveValue('1234567890abcdef')

    const refreshOptions = mocks.useSilentSettingRefresh.mock.calls[0]?.[1]
    expect(refreshOptions.active.value).toBe(true)
    await rerender({ active: false })
    expect(refreshOptions.active.value).toBe(false)
  })

  it('saves basic settings and queues success before updating the global settings store', async () => {
    const { pinia } = await renderSettings()
    const globalSettings = useGlobalSettingsStore(pinia)
    const setGlobalSettings = vi.spyOn(globalSettings, 'setData')
    await screen.findByDisplayValue('https://moviepilot.example')
    await fireEvent.update(screen.getByLabelText('访问域名'), 'https://new.example')
    mocks.toastSuccess.mockClear()

    await fireEvent.click(getBasicCard().getByRole('button', { name: '保存' }))

    await waitFor(() => expect(mocks.apiPost).toHaveBeenCalledWith('system/env', expect.any(Object)))
    const payload = mocks.apiPost.mock.calls.find(call => call[0] === 'system/env')?.[1]
    expect(Object.keys(payload).sort()).toEqual([...BASIC_SETTING_KEYS].sort())
    expect(payload).toEqual(
      expect.objectContaining({
        APP_DOMAIN: 'https://new.example',
        API_TOKEN: '1234567890abcdef',
      }),
    )
    expect(payload).not.toHaveProperty('DB_TYPE')
    expect(globalSettings.getData).toEqual(expect.objectContaining({ APP_DOMAIN: 'https://new.example' }))
    expect(mocks.toastSuccess).toHaveBeenCalledWith('基础设置保存成功')
    expect(mocks.toastSuccess.mock.invocationCallOrder[0]).toBeLessThan(setGlobalSettings.mock.invocationCallOrder[0])
  })

  it('recovers after business and HTTP failures while preserving the edited value', async () => {
    mocks.apiPost
      .mockResolvedValueOnce({ success: false, message: 'save denied' })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true })
    await renderSettings()
    await screen.findByDisplayValue('https://moviepilot.example')
    const domain = screen.getByLabelText('访问域名')
    const save = getBasicCard().getByRole('button', { name: '保存' })
    await fireEvent.update(domain, 'https://kept.example')

    await fireEvent.click(save)
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('设置保存失败：请求失败！'))
    expect(domain).toHaveValue('https://kept.example')
    expect(save).toBeEnabled()

    await fireEvent.click(save)
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(2))
    expect(domain).toHaveValue('https://kept.example')
    expect(mocks.toastSuccess).not.toHaveBeenCalled()

    await fireEvent.click(save)
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('基础设置保存成功'))
  })

  it('suppresses silent refresh while basic settings are being saved', async () => {
    const pendingSave = createDeferred<{ success: boolean }>()
    mocks.apiPost.mockImplementationOnce(() => pendingSave.promise)
    await renderSettings()
    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('system/env'))
    const refresh = mocks.useSilentSettingRefresh.mock.calls[0]?.[0] as () => Promise<void>
    mocks.apiGet.mockClear()

    await fireEvent.click(getBasicCard().getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.apiPost).toHaveBeenCalledWith('system/env', expect.any(Object)))
    await refresh()
    expect(mocks.apiGet).not.toHaveBeenCalled()

    pendingSave.resolve({ success: true })
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('基础设置保存成功'))
    await refresh()
    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('system/env'))
  })

  it('saves a new GitHub Token with the basic settings without echoing it back', async () => {
    const { pinia } = await renderSettings()
    await screen.findByDisplayValue('https://moviepilot.example')
    const input = screen.getByLabelText('GitHub Token')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAttribute('placeholder', 'ghp_**** 或 github_pat_****')
    expect(screen.queryByRole('button', { name: '清除' })).not.toBeInTheDocument()

    await fireEvent.update(input, ' github-token ')
    await fireEvent.click(getBasicCard().getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('基础设置保存成功'))

    expect(findPost('system/env')?.[1]).toEqual({
      APP_DOMAIN: 'https://moviepilot.example',
      API_TOKEN: '1234567890abcdef',
      GITHUB_TOKEN: 'github-token',
    })
    expect(input).toHaveValue('')
    expect(screen.getByText('已设置 Token')).toBeInTheDocument()
    expect(useGlobalSettingsStore(pinia).getData).not.toHaveProperty('GITHUB_TOKEN')
  })

  it('clears a configured GitHub Token only after the explicit clear action is saved', async () => {
    githubTokenValue = '***'
    await renderSettings()
    await screen.findByDisplayValue('https://moviepilot.example')
    const input = screen.getByLabelText('GitHub Token')
    const save = getBasicCard().getByRole('button', { name: '保存' })
    expect(input).toHaveValue('')
    expect(screen.getByText('已设置 Token')).toBeInTheDocument()

    await fireEvent.click(screen.getByRole('button', { name: '清除' }))
    expect(input).toBeDisabled()
    await fireEvent.click(screen.getByRole('button', { name: '撤销清除' }))
    await fireEvent.click(save)
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledTimes(1))
    expect(mocks.apiPost.mock.lastCall?.[1]).not.toHaveProperty('GITHUB_TOKEN')

    await fireEvent.click(screen.getByRole('button', { name: '清除' }))
    await fireEvent.click(save)
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledTimes(2))
    expect(mocks.apiPost.mock.lastCall?.[1]).toHaveProperty('GITHUB_TOKEN', null)
    expect(input).toBeEnabled()
    expect(input).toHaveAttribute('placeholder', 'ghp_**** 或 github_pat_****')
    expect(screen.queryByRole('button', { name: '清除' })).not.toBeInTheDocument()
  })

  it('shows the backend reason and keeps the draft when the GitHub Token is rejected', async () => {
    const message = "配置项 'GITHUB_TOKEN' 已在环境变量中设置，请手动更新以保持一致性"
    await renderSettings()
    await screen.findByDisplayValue('https://moviepilot.example')
    mocks.apiPost.mockResolvedValueOnce({ success: false, message })
    mocks.getApiBusinessErrorMessage.mockReturnValueOnce(message)
    await fireEvent.update(screen.getByLabelText('GitHub Token'), 'github-token')
    await fireEvent.click(getBasicCard().getByRole('button', { name: '保存' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(`设置保存失败：${message}！`))
    expect(screen.getByLabelText('GitHub Token')).toHaveValue('github-token')
  })

  it('publishes the saved basic settings only after the save succeeds', async () => {
    await renderSettings()
    await screen.findByDisplayValue('https://moviepilot.example')
    const store = useGlobalSettingsStore()
    store.setData({ APP_DOMAIN: 'https://old.example' })
    await fireEvent.update(screen.getByLabelText('访问域名'), 'https://new.example')
    expect(store.get('APP_DOMAIN')).toBe('https://old.example')
    mocks.apiPost.mockRejectedValueOnce(new Error('Synthetic save failure'))
    await fireEvent.click(getBasicCard().getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled())
    expect(store.get('APP_DOMAIN')).toBe('https://old.example')

    await fireEvent.click(getBasicCard().getByRole('button', { name: '保存' }))
    await waitFor(() => expect(store.get('APP_DOMAIN')).toBe('https://new.example'))
  })

  it('owns downloader creation, card changes, removal, ordering, default correction, and reload', async () => {
    const user = userEvent.setup()
    await renderSettings()
    expect(await screen.findByText('下载器1 / qbittorrent / true')).toBeInTheDocument()
    const card = getSettingsCard('下载器')

    await user.click(card.getAllByRole('button').at(-1)!)
    await user.click(await screen.findByText('Qbittorrent', { selector: '.v-list-item-title' }))
    expect(screen.getByText('下载器4 / qbittorrent / true')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'reverse-下载器1' }))
    await user.click(screen.getByRole('button', { name: 'change-下载器3' }))
    await user.click(screen.getByRole('button', { name: 'remove-下载器1' }))
    expect(screen.getByText('下载器3-edited / qbittorrent / true')).toBeInTheDocument()
    expect(screen.queryByLabelText('downloader-下载器1')).not.toBeInTheDocument()

    await user.click(card.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('下载器设置保存成功'))
    expect(findPost('system/setting/Downloaders')?.[1]).toEqual([
      expect.objectContaining({ default: false, enabled: false, name: '下载器4', type: 'qbittorrent' }),
      expect.objectContaining({ default: true, enabled: true, name: '下载器3-edited', type: 'qbittorrent' }),
    ])
    expect(mocks.toastInfo).toHaveBeenCalledWith('未设置默认下载器，已将【下载器3-edited】作为默认下载器')
    await waitFor(() => expect(screen.getByText('下载器1 / qbittorrent / true')).toBeInTheDocument())
    expect(screen.queryByText('下载器3-edited / qbittorrent / true')).not.toBeInTheDocument()
  })

  it('owns media server creation, card changes, removal, ordering, legacy interval, and reload', async () => {
    const user = userEvent.setup()
    systemEnv.MEDIASERVER_SYNC_INTERVAL = 12
    await renderSettings()
    expect(await screen.findByText('服务器1 / emby / 12')).toBeInTheDocument()
    const card = getSettingsCard('媒体服务器')

    await user.click(card.getAllByRole('button').at(-1)!)
    const embyOption = await screen.findByText('Emby', { selector: '.v-list-item-title' })
    // 媒体服务器只支持模块目录里的类型，不提供自定义类型入口
    expect(embyOption.closest('.v-list')!.querySelectorAll('.v-list-item-title')).toHaveLength(1)
    await user.click(embyOption)
    expect(screen.getByText('服务器4 / emby / 12')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'reverse-服务器1' }))
    await user.click(screen.getByRole('button', { name: 'change-服务器3' }))
    await user.click(screen.getByRole('button', { name: 'remove-服务器1' }))
    expect(screen.getByText('服务器3-edited / emby / 12')).toBeInTheDocument()

    await user.click(card.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('媒体服务器设置保存成功'))
    expect(findPost('system/setting/MediaServers')?.[1]).toEqual([
      expect.objectContaining({ enabled: false, name: '服务器4', type: 'emby' }),
      expect.objectContaining({ enabled: true, name: '服务器3-edited', type: 'emby' }),
    ])
    await waitFor(() => expect(screen.getByText('服务器1 / emby / 12')).toBeInTheDocument())
    expect(screen.queryByText('服务器3-edited / emby / 12')).not.toBeInTheDocument()
  })

  it('keeps disabled and newly added service types available for another configuration', async () => {
    const user = userEvent.setup()
    systemEnv.MEDIASERVER_SYNC_INTERVAL = 12
    await renderSettings()
    await screen.findByText('服务器1 / emby / 12')

    const downloaderCard = getSettingsCard('下载器')
    await user.click(downloaderCard.getAllByRole('button').at(-1)!)
    await user.click(await screen.findByText('Qbittorrent', { selector: '.v-list-item-title' }))
    expect(screen.getByText('下载器4 / qbittorrent / true')).toBeInTheDocument()
    await user.click(downloaderCard.getAllByRole('button').at(-1)!)
    expect(await screen.findByText('Qbittorrent', { selector: '.v-list-item-title' })).toBeInTheDocument()

    const mediaCard = getSettingsCard('媒体服务器')
    await user.click(mediaCard.getAllByRole('button').at(-1)!)
    await user.click(await screen.findByText('Emby', { selector: '.v-list-item-title' }))
    expect(screen.getByText('服务器4 / emby / 12')).toBeInTheDocument()
    await user.click(mediaCard.getAllByRole('button').at(-1)!)
    await user.click(await screen.findByText('Emby', { selector: '.v-list-item-title' }))
    expect(screen.getByText('服务器5 / emby / 12')).toBeInTheDocument()
  })

  it('prevents duplicate media server saves while the request is pending', async () => {
    const pendingPost = createDeferred<{ success: boolean }>()
    mocks.apiPost.mockReturnValue(pendingPost.promise)
    await renderSettings()

    const saveButton = getSettingsCard('媒体服务器').getByRole('button', { name: '保存' })
    await fireEvent.click(saveButton)

    await waitFor(() => expect(findPost('system/setting/MediaServers')).toBeDefined())
    expect(saveButton).toBeDisabled()
    expect(saveButton).toHaveAttribute('aria-busy', 'true')

    await fireEvent.click(saveButton)
    expect(mocks.apiPost.mock.calls.filter(call => call[0] === 'system/setting/MediaServers')).toHaveLength(1)

    pendingPost.resolve({ success: true })
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('媒体服务器设置保存成功'))
    await waitFor(() => expect(saveButton).toBeEnabled())
  })

  it('round-trips representative advanced tabs and normalizes scraping and empty log values', async () => {
    systemEnv = {
      ...systemEnv,
      AUXILIARY_AUTH_ENABLE: true,
      TMDB_API_KEY: 'old-tmdb-key',
      LOG_FILE_FORMAT: '',
      RUST_ACCEL_AVAILABLE: true,
      RUST_ACCEL: true,
    }
    scrapingSetting = { movie_nfo: true, movie_poster: false, movie_backdrop: 'overwrite' }
    await renderSettings()

    const dialog = await openAdvancedTab('系统')
    expect(dialog.getByLabelText('用户辅助认证')).toBeChecked()
    await fireEvent.click(dialog.getByLabelText('用户辅助认证'))

    await fireEvent.click(dialog.getByRole('tab', { name: '媒体' }))
    expect(dialog.getByLabelText('TMDB API Key')).toHaveValue('old-tmdb-key')
    await fireEvent.update(dialog.getByLabelText('TMDB API Key'), 'new-tmdb-key')

    await fireEvent.click(dialog.getByRole('tab', { name: '日志' }))
    expect(dialog.getByLabelText('日志文件格式')).toHaveValue('')

    await fireEvent.click(dialog.getByRole('tab', { name: '实验室' }))
    expect(dialog.getByLabelText('Rust 加速')).toBeChecked()
    expect(dialog.getByLabelText('Rust 加速')).toHaveAttribute('aria-disabled', 'false')

    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        AUXILIARY_AUTH_ENABLE: false,
        LOG_FILE_FORMAT: null,
        RUST_ACCEL: true,
        TMDB_API_KEY: 'new-tmdb-key',
      }),
    )
    expect(findPost('system/setting/ScrapingSwitchs')?.[1]).toEqual(
      expect.objectContaining({
        movie_backdrop: 'overwrite',
        movie_nfo: 'missingOnly',
        movie_poster: 'skip',
      }),
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('高级设置保存成功')
  })

  // 通过可见开关验证旧配置默认值、显式状态和独立的环境配置保存边界。
  it.each([undefined, false, true])('loads season image root setting %s and saves the toggled value', async enabled => {
    if (enabled !== undefined) systemEnv.SCRAP_SEASON_IMAGE_TO_ROOT = enabled
    scrapingSetting = { season_poster: 'missingOnly', season_banner: 'skip' }
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')
    await fireEvent.click(dialog.getByRole('button', { name: /刮削开关设置/ }))
    const rootSwitch = await dialog.findByLabelText('季图片同时写入剧集根目录')

    expect(rootSwitch).toHaveProperty('checked', enabled ?? true)
    await fireEvent.click(rootSwitch)
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({ SCRAP_SEASON_IMAGE_TO_ROOT: !(enabled ?? true) }),
    )
    expect(findPost('system/setting/ScrapingSwitchs')?.[1]).toEqual(
      expect.objectContaining({ season_poster: 'missingOnly', season_banner: 'skip' }),
    )
    expect(findPost('system/setting/ScrapingSwitchs')?.[1]).not.toHaveProperty('SCRAP_SEASON_IMAGE_TO_ROOT')
  })

  // 图片写入设置属于部署配置，不能混入按媒体类型存储的刮削策略。
  it.each([
    ['SCRAP_IMAGE_ALIAS', '写入图片兼容别名'],
    ['SCRAP_4K_BACKGROUND', '获取 Fanart 4K 背景图'],
  ])('loads and saves %s independently of scraping policies', async (key, label) => {
    systemEnv.FANART_ENABLE = true
    systemEnv[key] = false
    scrapingSetting = { movie_backdrop: 'missingOnly', movie_thumb: 'skip' }
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')
    await fireEvent.click(dialog.getByRole('button', { name: /刮削开关设置/ }))
    const imageSwitch = await dialog.findByLabelText(label)

    expect(imageSwitch).not.toBeChecked()
    await fireEvent.click(imageSwitch)
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(expect.objectContaining({ [key]: true }))
    expect(findPost('system/setting/ScrapingSwitchs')?.[1]).toEqual(
      expect.objectContaining({ movie_backdrop: 'missingOnly', movie_thumb: 'skip' }),
    )
    expect(findPost('system/setting/ScrapingSwitchs')?.[1]).not.toHaveProperty(key)
  })

  it('saves only the artwork preferences that were changed', async () => {
    artworkSetting = { sources: { movie_poster: 'fanart' }, names: { movie_logo: ['source'] } }
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')
    await fireEvent.click(dialog.getByRole('button', { name: '图片偏好' }))
    await fireEvent.click(await dialog.findByLabelText('背景图优先选没有文字的'))
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/setting/ScrapingArtwork')?.[1]).toEqual({
      sources: { movie_poster: 'fanart' },
      names: { movie_logo: ['source'] },
      preferences: { textless_backdrop: true },
    })
  })

  it('hides the artwork preferences on backends without them', async () => {
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')
    expect(dialog.queryByRole('button', { name: '图片偏好' })).not.toBeInTheDocument()
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/setting/ScrapingArtwork')).toBeUndefined()
  })

  it('keeps compatible defaults for new image settings on older backends', async () => {
    systemEnv.FANART_ENABLE = true
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')
    await fireEvent.click(dialog.getByRole('button', { name: /刮削开关设置/ }))

    expect(await dialog.findByLabelText('写入图片兼容别名')).toBeChecked()
    expect(await dialog.findByLabelText('获取 Fanart 4K 背景图')).toBeChecked()
  })

  it('renders module switches from the backend catalog and saves their states', async () => {
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')

    const moduleSwitch = dialog.getByLabelText('后端动态模块')
    expect(moduleSwitch).toBeChecked()
    await fireEvent.click(moduleSwitch)
    expect(moduleSwitch).not.toBeChecked()

    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        MODULE_ENABLE: { BackendDeclaredModule: false },
      }),
    )
  })

  it('round-trips all advanced system switches', async () => {
    // 旧配置可能仍带着已删除的统计上报开关，加载后不展示也不回写。
    systemEnv.PLUGIN_STATISTIC_SHARE = true
    systemEnv.USAGE_STATISTIC_SHARE = true
    // 只支持 PostgreSQL 后，SQLite WAL 开关不再展示也不回写。
    systemEnv.DB_WAL_ENABLE = true
    await renderSettings()
    const dialog = await openAdvancedTab('系统')
    expect(dialog.queryByLabelText('上报插件安装数据')).not.toBeInTheDocument()
    expect(dialog.queryByLabelText('上报安装版本统计')).not.toBeInTheDocument()
    expect(dialog.queryByLabelText('数据库WAL模式')).not.toBeInTheDocument()
    for (const label of ['用户辅助认证', '全局图片缓存', '大内存模式', '自动更新站点资源']) {
      await fireEvent.click(dialog.getByLabelText(label))
    }
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        AUXILIARY_AUTH_ENABLE: true,
        AUTO_UPDATE_RESOURCE: false,
        BIG_MEMORY_MODE: true,
        GLOBAL_IMAGE_CACHE: true,
      }),
    )
    expect(findPost('system/env')?.[1]).not.toHaveProperty('DB_WAL_ENABLE')
    expect(findPost('system/env')?.[1]).not.toHaveProperty('PLUGIN_STATISTIC_SHARE')
    expect(findPost('system/env')?.[1]).not.toHaveProperty('USAGE_STATISTIC_SHARE')
    // 主程序在线更新已删除，保存时不再回写自动检查和 Dev 跟踪开关。
    expect(findPost('system/env')?.[1]).not.toHaveProperty('MOVIEPILOT_AUTO_UPDATE')
    expect(findPost('system/env')?.[1]).not.toHaveProperty('MOVIEPILOT_UPDATE_DEV')
  })

  it('round-trips advanced media metadata, recognition, and Fanart settings', async () => {
    const user = userEvent.setup()
    // 旧配置可能仍带着已删除的 Bangumi 代理设置，加载后不展示也不回写。
    systemEnv.BANGUMI_PROXY_ENABLE = true
    systemEnv.BANGUMI_API_DOMAIN = 'https://bangumi-api.example/base'
    systemEnv.BANGUMI_IMAGE_DOMAIN = 'https://bangumi-image.example/?url='
    await renderSettings()
    const dialog = await openAdvancedTab('媒体')
    expect(dialog.queryByLabelText(/Bangumi/)).not.toBeInTheDocument()
    await fireEvent.update(dialog.getByLabelText('TMDB API服务地址'), 'api.tmdb.org')
    await fireEvent.update(dialog.getByLabelText('TMDB API Key'), 'tmdb-key')
    await fireEvent.update(dialog.getByLabelText('TMDB 图片服务地址'), 'image.tmdb.org')
    await selectOption('TMDB 元数据语言', '繁体中文')
    await fireEvent.update(dialog.getByLabelText('单条媒体元数据缓存有效期'), '48')
    for (const label of ['跟随TMDB识别整理', 'TMDB 刮削原语种图片', '共享使用媒体识别数据', 'Fanart图片数据源']) {
      await fireEvent.click(dialog.getByLabelText(label))
    }
    const fanartLanguages = dialog.getByLabelText('Fanart语言')
    expect(fanartLanguages).toHaveValue(['zh', 'en'])
    await selectOption('Fanart语言', '日文')
    await waitFor(() => expect(fanartLanguages).toHaveValue(['zh', 'en', 'ja']))
    await user.deselectOptions(fanartLanguages, 'en')
    await waitFor(() => expect(fanartLanguages).toHaveValue(['zh', 'ja']))
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        FANART_ENABLE: true,
        FANART_LANG: 'zh,ja',
        MEDIA_RECOGNIZE_SHARE: false,
        META_CACHE_EXPIRE: '48',
        SCRAP_FOLLOW_TMDB: false,
        TMDB_API_DOMAIN: 'api.tmdb.org',
        TMDB_API_KEY: 'tmdb-key',
        TMDB_IMAGE_DOMAIN: 'image.tmdb.org',
        TMDB_LOCALE: 'zh-TW',
        TMDB_SCRAP_ORIGINAL_IMAGE: true,
      }),
    )
    for (const key of ['BANGUMI_PROXY_ENABLE', 'BANGUMI_API_DOMAIN', 'BANGUMI_IMAGE_DOMAIN']) {
      expect(findPost('system/env')?.[1]).not.toHaveProperty(key)
    }
  })

  it('round-trips advanced network fields and extends both image access lists', async () => {
    const user = userEvent.setup()
    // 旧配置可能仍带着已删除的 DoH 设置，加载后不展示也不回写。
    systemEnv.DOH_ENABLE = true
    systemEnv.DOH_RESOLVERS = 'https://dns.example/dns-query'
    systemEnv.DOH_DOMAINS = 'example.com'
    await renderSettings()
    const dialog = await openAdvancedTab('网络')
    expect(dialog.queryByLabelText('DNS Over HTTPS')).not.toBeInTheDocument()
    await fireEvent.update(dialog.getByLabelText('代理服务器'), 'socks5://proxy.example:1080')
    await fireEvent.update(dialog.getByLabelText('Github加速代理'), 'https://github-proxy.example')
    await user.click(dialog.getByText('安全图片域名'))

    const domainInput = dialog.getByPlaceholderText('添加域名，如：image.tmdb.org')
    await fireEvent.update(domainInput, 'cdn.example.com')
    await user.click(domainInput.closest('.v-input')!.querySelector('button')!)
    const rangeInput = dialog.getByPlaceholderText('添加 CIDR，如：198.18.0.0/15')
    await fireEvent.update(rangeInput, '10.0.0.0/8')
    await user.click(rangeInput.closest('.v-input')!.querySelector('button')!)
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        GITHUB_PROXY: 'https://github-proxy.example',
        IMAGE_PROXY_ALLOWED_PRIVATE_RANGES: ['10.0.0.0/8'],
        PROXY_HOST: 'socks5://proxy.example:1080',
        SECURITY_IMAGE_DOMAINS: ['cdn.example.com'],
      }),
    )
    for (const key of ['DOH_ENABLE', 'DOH_RESOLVERS', 'DOH_DOMAINS']) {
      expect(findPost('system/env')?.[1]).not.toHaveProperty(key)
    }
  })

  it('round-trips data cleanup boundaries and every advanced log field', async () => {
    const user = userEvent.setup()
    await renderSettings()
    const dialog = await openAdvancedTab('数据')
    await fireEvent.click(dialog.getByLabelText('启用数据清理'))
    await fireEvent.update(dialog.getByLabelText('消息表保留天数'), '0')
    await fireEvent.update(dialog.getByLabelText('下载历史表保留天数'), '30')
    await fireEvent.update(dialog.getByLabelText('站点数据表保留天数'), '60')
    await fireEvent.update(dialog.getByLabelText('整理历史表保留天数'), '90')
    await fireEvent.update(dialog.getByLabelText('下载失败记录保留天数'), '7')
    await fireEvent.update(dialog.getByLabelText('订阅历史表保留天数'), '365')
    await fireEvent.update(dialog.getByLabelText('Outbox 已完成记录保留天数'), '14')
    await fireEvent.update(dialog.getByLabelText('Outbox 死信记录保留天数'), '45')

    await user.click(dialog.getByRole('tab', { name: '日志' }))
    await selectOption('日志等级', 'ERROR - 错误')
    await fireEvent.update(dialog.getByLabelText('日志文件最大容量(MB)'), '20')
    await fireEvent.update(dialog.getByLabelText('日志文件最大备份数量'), '7')
    await fireEvent.update(dialog.getByLabelText('日志文件格式'), '')
    await fireEvent.click(dialog.getByLabelText('调试模式'))
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        DATA_CLEANUP_DOWNLOAD_HISTORY_DAYS: 30,
        DATA_CLEANUP_DOWNLOAD_FAILURE_DAYS: 7,
        DATA_CLEANUP_SUBSCRIBE_HISTORY_DAYS: 365,
        DATA_CLEANUP_ENABLE: true,
        DATA_CLEANUP_MESSAGE_DAYS: 0,
        DATA_CLEANUP_OUTBOX_COMPLETED_DAYS: 14,
        DATA_CLEANUP_OUTBOX_DEAD_DAYS: 45,
        DATA_CLEANUP_SITE_USERDATA_DAYS: 60,
        DATA_CLEANUP_TRANSFER_HISTORY_DAYS: 90,
        DEBUG: true,
        LOG_BACKUP_COUNT: '7',
        LOG_FILE_FORMAT: null,
        LOG_LEVEL: 'ERROR',
        LOG_MAX_FILE_SIZE: '20',
      }),
    )
  })

  it('shows database backup defaults', async () => {
    await renderSettings()
    const dialog = await openAdvancedTab('数据')

    expect(dialog.getByLabelText('启用数据备份')).not.toBeChecked()
    expect(dialog.queryByLabelText('备份周期')).not.toBeInTheDocument()

    await fireEvent.click(dialog.getByLabelText('启用数据备份'))

    expect(dialog.getByLabelText('备份周期')).toHaveValue('0 3 * * *')
    expect(dialog.getByLabelText('备份目录')).toHaveValue('')
    expect(dialog.getByLabelText('备份目录')).toHaveAttribute('placeholder', '/config/database_backup')
    expect(dialog.getByLabelText('备份目录')).toHaveAttribute('data-storage', 'local')
    expect(dialog.getByLabelText('备份过期天数')).toHaveValue(30)
    expect(dialog.getByLabelText('最大保留份数')).toHaveValue(30)
    expect(dialog.getByLabelText('升级前自动备份')).toBeChecked()
  })

  it('loads, edits, and saves the database backup policy', async () => {
    systemEnv = {
      ...systemEnv,
      DB_BACKUP_CRON: '15 2 * * 1',
      DB_BACKUP_ENABLE: true,
      DB_BACKUP_MAX_COUNT: 12,
      DB_BACKUP_ON_UPGRADE: false,
      DB_BACKUP_PATH: '/data/backup',
      DB_BACKUP_RETENTION_DAYS: 45,
    }
    await renderSettings()
    const dialog = await openAdvancedTab('数据')

    expect(dialog.getByLabelText('备份周期')).toHaveValue('15 2 * * 1')
    expect(dialog.getByLabelText('备份目录')).toHaveValue('/data/backup')
    expect(dialog.getByLabelText('升级前自动备份')).not.toBeChecked()
    await fireEvent.update(dialog.getByLabelText('备份周期'), '30 4 * * *')
    await fireEvent.update(dialog.getByLabelText('备份目录'), '  relative/backup  ')
    await fireEvent.update(dialog.getByLabelText('备份过期天数'), '60')
    await fireEvent.update(dialog.getByLabelText('最大保留份数'), '20')
    await fireEvent.click(dialog.getByLabelText('升级前自动备份'))
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        DB_BACKUP_CRON: '30 4 * * *',
        DB_BACKUP_ENABLE: true,
        DB_BACKUP_MAX_COUNT: 20,
        DB_BACKUP_ON_UPGRADE: true,
        DB_BACKUP_PATH: 'relative/backup',
        DB_BACKUP_RETENTION_DAYS: 60,
      }),
    )
  })

  it('hides disabled backup fields while preserving their values', async () => {
    systemEnv = {
      ...systemEnv,
      DB_BACKUP_CRON: ' 15 2 * * 1 ',
      DB_BACKUP_ENABLE: true,
      DB_BACKUP_MAX_COUNT: '12',
      DB_BACKUP_ON_UPGRADE: false,
      DB_BACKUP_PATH: ' /data/backup ',
      DB_BACKUP_RETENTION_DAYS: '45',
    }
    await renderSettings()
    const dialog = await openAdvancedTab('数据')

    await fireEvent.click(dialog.getByLabelText('启用数据备份'))
    expect(dialog.queryByLabelText('备份周期')).not.toBeInTheDocument()
    expect(dialog.queryByLabelText('升级前自动备份')).not.toBeInTheDocument()
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        DB_BACKUP_CRON: '15 2 * * 1',
        DB_BACKUP_ENABLE: false,
        DB_BACKUP_MAX_COUNT: 12,
        DB_BACKUP_ON_UPGRADE: false,
        DB_BACKUP_PATH: '/data/backup',
        DB_BACKUP_RETENTION_DAYS: 45,
      }),
    )
  })

  it('rejects invalid hidden values while backup is disabled', async () => {
    systemEnv = { ...systemEnv, DB_BACKUP_ENABLE: true, DB_BACKUP_PATH: '/data/backup' }
    await renderSettings()
    const dialog = await openAdvancedTab('数据')

    await fireEvent.update(dialog.getByLabelText('备份周期'), '* * * *')
    await fireEvent.update(dialog.getByLabelText('备份目录'), '   ')
    await fireEvent.update(dialog.getByLabelText('备份过期天数'), '-1')
    await fireEvent.update(dialog.getByLabelText('最大保留份数'), '1.5')
    await fireEvent.click(dialog.getByLabelText('启用数据备份'))
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    expect(mocks.apiPost).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledWith('备份周期必须留空或使用有效的 Cron 表达式')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('accepts zero backup limits and normalizes a blank path to the backend default', async () => {
    systemEnv = { ...systemEnv, DB_BACKUP_ENABLE: true, DB_BACKUP_PATH: null }
    await renderSettings()
    const dialog = await openAdvancedTab('数据')

    expect(dialog.getByLabelText('备份目录')).toHaveValue('')
    await fireEvent.update(dialog.getByLabelText('备份周期'), '')
    await fireEvent.update(dialog.getByLabelText('备份目录'), '   ')
    await fireEvent.update(dialog.getByLabelText('备份过期天数'), '0')
    await fireEvent.update(dialog.getByLabelText('最大保留份数'), '0')
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        DB_BACKUP_CRON: '',
        DB_BACKUP_MAX_COUNT: 0,
        DB_BACKUP_ON_UPGRADE: true,
        DB_BACKUP_PATH: null,
        DB_BACKUP_RETENTION_DAYS: 0,
      }),
    )
  })

  it.each([
    ['备份周期', '* * * *', '备份周期必须留空或使用有效的 Cron 表达式'],
    ['备份过期天数', '-1', '备份过期天数必须是大于等于 0 的整数'],
    ['最大保留份数', '1.5', '最大保留份数必须是大于等于 0 的整数'],
  ])('rejects invalid database backup field %s before posting', async (label, value, message) => {
    systemEnv.DB_BACKUP_ENABLE = true
    await renderSettings()
    const dialog = await openAdvancedTab('数据')

    await fireEvent.update(dialog.getByLabelText(label), value)
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    expect(mocks.apiPost).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledWith(message)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('round-trips every advanced laboratory control when Rust is available', async () => {
    Object.assign(systemEnv, {
      RUST_ACCEL_AVAILABLE: true,
      TRANSFER_FAILURE_NOTIFICATION_AGGREGATION: true,
      TRANSFER_SUCCESS_NOTIFICATION_AGGREGATION: true,
    })
    await renderSettings()
    const dialog = await openAdvancedTab('实验室')
    await fireEvent.update(dialog.getByLabelText('文件整理线程数'), '4')
    await fireEvent.update(dialog.getByLabelText('整理失败重试次数'), '6')
    await fireEvent.update(dialog.getByLabelText('文件操作超时（秒）'), '45')
    await fireEvent.update(dialog.getByLabelText('文件复制停滞超时（秒）'), '180')
    for (const label of [
      '开放 API 文档',
      '按媒体聚合整理失败通知',
      '按批次聚合整理成功通知',
      '本地文件操作隔离',
      '编码探测性能模式',
      'Rust 加速',
      '网络存储快速监控',
      '复制优先写时复制 (Reflink)',
    ]) {
      await fireEvent.click(dialog.getByLabelText(label))
    }
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        ENCODING_DETECTION_PERFORMANCE_MODE: false,
        FS_PROXY_ENABLED: false,
        FS_PROXY_STALL_TIMEOUT: 180,
        FS_PROXY_TIMEOUT: 45,
        MONITOR_NETWORK_FAST_MODE: true,
        API_DOCS_ENABLE: true,
        RUST_ACCEL: true,
        TRANSFER_FAILURE_NOTIFICATION_AGGREGATION: false,
        TRANSFER_SUCCESS_NOTIFICATION_AGGREGATION: false,
        TRANSFER_COPY_TRY_REFLINK: false,
        TRANSFER_MAX_FAILED_RETRIES: 6,
        TRANSFER_THREADS: 4,
      }),
    )
  })

  it('loads and saves the AI queue switch and webhook destination with a masked secret', async () => {
    Object.assign(systemEnv, {
      TRANSFER_AI_QUEUE_ENABLE: false,
      TRANSFER_WEBHOOK_URL: 'https://hook.example.invalid/old',
      TRANSFER_WEBHOOK_SECRET: 'old-secret',
    })
    await renderSettings()
    const dialog = await openAdvancedTab('实验室')
    const secretInput = dialog.getByLabelText('Webhook 签名密钥') as HTMLInputElement
    expect(secretInput.type).toBe('password')
    expect(secretInput.value).toBe('old-secret')
    expect((dialog.getByLabelText('整理事件 Webhook 地址') as HTMLInputElement).value).toBe(
      'https://hook.example.invalid/old',
    )

    await fireEvent.click(dialog.getByLabelText('整理失败进入 AI 队列'))
    await fireEvent.update(dialog.getByLabelText('整理事件 Webhook 地址'), 'https://hook.example.invalid/new')
    await fireEvent.update(secretInput, '   ')
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(
      expect.objectContaining({
        TRANSFER_AI_QUEUE_ENABLE: true,
        TRANSFER_WEBHOOK_URL: 'https://hook.example.invalid/new',
        TRANSFER_WEBHOOK_SECRET: null,
      }),
    )
  })

  it.each([true, false])('loads and saves copy try reflink switch (%s)', async copyTryReflink => {
    systemEnv.TRANSFER_COPY_TRY_REFLINK = copyTryReflink
    await renderSettings()
    const dialog = await openAdvancedTab('实验室')
    const reflinkSwitch = dialog.getByLabelText('复制优先写时复制 (Reflink)')
    expect((reflinkSwitch as HTMLInputElement).checked).toBe(copyTryReflink)
    await fireEvent.click(reflinkSwitch)
    expect((reflinkSwitch as HTMLInputElement).checked).toBe(!copyTryReflink)
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(findPost('system/env')?.[1]).toEqual(expect.objectContaining({ TRANSFER_COPY_TRY_REFLINK: !copyTryReflink }))
  })

  it.each([{ RUST_ACCEL_AVAILABLE: true, RUST_ACCEL_ENABLED: false }, { RUST_ACCEL_ENABLED: true }])(
    'derives Rust availability from the supported capability fields %#',
    async capability => {
      delete systemEnv.RUST_ACCEL_AVAILABLE
      Object.assign(systemEnv, capability, { RUST_ACCEL: true })
      await renderSettings()

      const dialog = await openAdvancedTab('实验室')
      expect(dialog.getByLabelText('Rust 加速')).toHaveAttribute('aria-disabled', 'false')
      expect(dialog.getByLabelText('Rust 加速')).toBeChecked()
    },
  )

  it('disables unavailable Rust acceleration and forces its advanced payload off', async () => {
    systemEnv.RUST_ACCEL_AVAILABLE = false
    systemEnv.RUST_ACCEL_ENABLED = true
    systemEnv.RUST_ACCEL = true
    await renderSettings()

    const dialog = await openAdvancedTab('实验室')
    const rust = dialog.getByLabelText('Rust 加速')
    expect(rust).toBeDisabled()
    expect(rust).not.toBeChecked()
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(findPost('system/env')).toBeDefined())
    expect(findPost('system/env')?.[1]).toEqual(expect.objectContaining({ RUST_ACCEL: false }))
  })

  it('keeps Rust acceleration enabled and read-only when required by the runtime', async () => {
    systemEnv.RUST_ACCEL_AVAILABLE = true
    systemEnv.RUST_ACCEL_REQUIRED = true
    systemEnv.RUST_ACCEL = false
    await renderSettings()

    const dialog = await openAdvancedTab('实验室')
    const rust = dialog.getByLabelText('Rust 加速')
    expect(rust).toHaveAttribute('aria-disabled', 'false')
    expect(rust).toBeChecked()
    await fireEvent.click(rust)
    expect(rust).toBeChecked()
    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(findPost('system/env')).toBeDefined())
    expect(findPost('system/env')?.[1]).toEqual(expect.objectContaining({ RUST_ACCEL: true }))
  })

  it('suppresses silent refresh while the advanced dialog is open and resumes after save', async () => {
    await renderSettings()
    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('system/env'))
    const refresh = mocks.useSilentSettingRefresh.mock.calls[0]?.[0] as () => Promise<void>
    const dialog = await openAdvancedTab('系统')
    mocks.apiGet.mockClear()

    await refresh()
    expect(mocks.apiGet).not.toHaveBeenCalled()

    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await refresh()
    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('system/env'))
  })

  it.each([
    ['下载器', 'system/setting/Downloaders', '下载器设置保存失败！'],
    ['媒体服务器', 'system/setting/MediaServers', '媒体服务器设置保存失败！'],
  ])('reports an HTTP failure while saving %s settings', async (cardTitle, endpoint, message) => {
    let attempts = 0
    mocks.apiPost.mockImplementation((path: string) => {
      if (path === endpoint && attempts++ === 0) return Promise.reject(new Error('offline'))
      return Promise.resolve({ success: true })
    })
    await renderSettings()

    await fireEvent.click(getSettingsCard(cardTitle).getByRole('button', { name: '保存' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(message))
    expect(mocks.toastSuccess).not.toHaveBeenCalled()

    await fireEvent.click(getSettingsCard(cardTitle).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledOnce())
    expect(mocks.apiPost.mock.calls.filter(call => call[0] === endpoint)).toHaveLength(2)
  })

  it('reports an advanced environment save failure while keeping the dialog open', async () => {
    mocks.apiPost.mockImplementation((path: string) => {
      if (path === 'system/env') return Promise.reject(new Error('offline'))
      return Promise.resolve({ success: true })
    })
    await renderSettings()
    await fireEvent.click(screen.getByRole('button', { name: /高级设置/ }))
    const dialog = within(screen.getByRole('dialog'))

    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('设置保存失败：请求失败！'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(mocks.apiPost).toHaveBeenCalledWith('system/setting/ScrapingSwitchs', expect.any(Object))
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })

  it('keeps the advanced dialog open when scraping save fails after the environment succeeds', async () => {
    mocks.apiPost.mockImplementation((path: string) => {
      if (path === 'system/setting/ScrapingSwitchs') return Promise.reject(new Error('offline'))
      return Promise.resolve({ success: true })
    })
    await renderSettings()
    const dialog = await openAdvancedTab('系统')

    await fireEvent.click(dialog.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('刮削开关设置保存失败'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(findPost('system/env')).toBeDefined()
    expect(mocks.toastSuccess).not.toHaveBeenCalledWith('高级设置保存成功')
  })
})
