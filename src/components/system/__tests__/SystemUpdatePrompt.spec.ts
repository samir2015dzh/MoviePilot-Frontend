import SystemUpdatePrompt from '@/components/system/SystemUpdatePrompt.vue'
import type { SystemUpdateItemStatus, SystemUpdateState, SystemUpdateStatus } from '@/api/types'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  finishRestart: vi.fn(),
  footerDockHeight: null as { value: number | null } | null,
  get: vi.fn(),
  post: vi.fn(),
  startRestart: vi.fn(),
  toastError: vi.fn(),
  updateStatus: null as { value: SystemUpdateStatus | null } | null,
}))

vi.mock('@/api', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
  },
}))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ createConfirm: mocks.confirm }) }))
vi.mock('@/composables/useFooterDockHeight', async () => {
  const { ref } = await import('vue')
  const footerDockHeight = ref<number | null>(null)
  mocks.footerDockHeight = footerDockHeight
  return { useFooterDockHeight: () => ({ footerDockHeight }) }
})
vi.mock('@/composables/useSystemRestart', () => ({
  useSystemRestartStatus: () => ({
    finishSystemRestart: mocks.finishRestart,
    startSystemRestart: mocks.startRestart,
  }),
}))
vi.mock('@/composables/useSystemUpdateStatus', async importOriginal => {
  const { ref } = await import('vue')
  const status = ref<SystemUpdateStatus | null>(null)
  mocks.updateStatus = status
  const original = await importOriginal<typeof import('@/composables/useSystemUpdateStatus')>()
  return {
    SYSTEM_UPDATE_MENU_EVENT: original.SYSTEM_UPDATE_MENU_EVENT,
    resourceUpdateItem: original.resourceUpdateItem,
    useSystemUpdateStatus: () => ({
      status,
      setStatus: (nextStatus: SystemUpdateStatus) => {
        status.value = nextStatus
      },
      startPolling: vi.fn(),
      stopPolling: vi.fn(),
    }),
  }
})
vi.mock('vue-toastification', () => ({ useToast: () => ({ error: mocks.toastError }) }))
vi.mock('vue-i18n', async importOriginal => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

const resourceUpdate: SystemUpdateItemStatus = {
  type: 'resources',
  state: 'available',
  version: '10',
  current_auth_version: '3.0.2',
  auth_version: '3.0.3',
  current_indexer_version: '3.0.7',
  indexer_version: '3.0.8',
  downloaded_bytes: 0,
  total_bytes: 0,
  progress: 0,
  can_update: true,
  can_install: false,
}

/** 构造只含站点资源条目的状态快照，可覆盖单个字段。 */
function resourceStatus(changes: Partial<SystemUpdateItemStatus> = {}, autoUpdateResource = true): SystemUpdateStatus {
  return { auto_update_resource: autoUpdateResource, updates: [{ ...resourceUpdate, ...changes }] }
}

function savedReminders() {
  return JSON.parse(localStorage.getItem('moviepilot.system-update-reminders') || '{}')
}

describe('SystemUpdatePrompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mocks.confirm.mockResolvedValue(true)
    mocks.updateStatus!.value = resourceStatus()
    mocks.footerDockHeight!.value = null
  })

  it('shows a failure title while keeping the resource retry available', async () => {
    mocks.updateStatus!.value = resourceStatus({ state: 'failed', error: '下载更新包失败：HTTP 503' })
    mocks.post.mockResolvedValue(resourceStatus({ state: 'downloading' }))

    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    expect(screen.getByText('systemUpdate.failedTitle')).toBeInTheDocument()
    expect(screen.queryByText('systemUpdate.resourcesAvailableTitle')).not.toBeInTheDocument()
    expect(screen.getByText('下载更新包失败：HTTP 503')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'common.retry' }))
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledExactlyOnceWith('system/update/download', { target: 'resources' }),
    )
  })

  it('renders resource versions and starts the background download', async () => {
    mocks.post.mockResolvedValue(
      resourceStatus({
        state: 'downloading',
        downloaded_bytes: 5 * 1024 * 1024,
        total_bytes: 20 * 1024 * 1024,
        progress: 25,
      }),
    )
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    expect(await screen.findByText('systemUpdate.resourcesAvailableTitle')).toBeInTheDocument()
    expect(screen.getByText('systemUpdate.authResourceLabel: 3.0.2 → 3.0.3')).toBeInTheDocument()
    expect(screen.getByText('systemUpdate.indexerResourceLabel: 3.0.7 → 3.0.8')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'systemUpdate.updateNow' }))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledExactlyOnceWith('system/update/download', { target: 'resources' }),
    )
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByText('5.0 MB / 20.0 MB')).toBeInTheDocument()
    expect(mocks.startRestart).not.toHaveBeenCalled()
  })

  it('ignores entries other than site resources from the update snapshot', async () => {
    mocks.updateStatus!.value = {
      auto_update_resource: true,
      updates: [{ ...resourceUpdate, type: 'application' as never, version: 'v9.9.9' }],
    }
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })
    await nextTick()

    expect(document.querySelector('.system-update-prompt')).not.toBeInTheDocument()
  })

  it.each([
    { state: 'downloading' as const, action: 'systemUpdate.updateNow' },
    { state: 'installing' as const, action: 'systemUpdate.restartNow' },
  ])(
    'shows $state details only in the body while the disabled button retains its action',
    async ({ state, action }) => {
      mocks.updateStatus!.value = resourceStatus({ state })

      await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

      const button = screen.getByRole('button', { name: action })
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('aria-busy', 'true')
      expect(button).toBeVisible()
      expect(screen.getAllByText(`systemUpdate.${state}`)).toHaveLength(1)
      await fireEvent.click(button)
      expect(mocks.post).not.toHaveBeenCalled()
      expect(mocks.confirm).not.toHaveBeenCalled()
    },
  )

  it('requires confirmation before restarting with prepared resources', async () => {
    mocks.updateStatus!.value = resourceStatus({ state: 'ready', progress: 100, can_update: false, can_install: true })
    mocks.post.mockResolvedValue(null)
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.restartNow' }))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledExactlyOnceWith('system/update/install', { target: 'resources' }),
    )
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'systemUpdate.resourcesRestartDescription' }),
    )
    expect(mocks.startRestart).toHaveBeenCalledOnce()
    expect(screen.getByText('systemUpdate.installing')).toBeInTheDocument()
  })

  it('hides available reminders when automatic resource checks are disabled', async () => {
    mocks.updateStatus!.value = resourceStatus({}, false)
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })
    expect(document.querySelector('.system-update-prompt')).not.toBeInTheDocument()

    mocks.updateStatus!.value = resourceStatus({}, true)
    expect(await screen.findByText('systemUpdate.resourcesAvailableTitle')).toBeInTheDocument()
  })

  it('keeps prepared resources and manual download progress visible with automatic checks disabled', async () => {
    mocks.updateStatus!.value = resourceStatus({ state: 'ready', can_update: false, can_install: true }, false)
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })
    expect(await screen.findByText('systemUpdate.resourcesReadyTitle')).toBeInTheDocument()

    mocks.updateStatus!.value = resourceStatus({ state: 'downloading', progress: 25 }, false)
    expect(await screen.findByText('25%')).toBeInTheDocument()
  })

  it('does not query update state without administrator permission', async () => {
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: false } })
    await Promise.resolve()
    expect(mocks.get).not.toHaveBeenCalled()
    expect(document.querySelector('.system-update-prompt')).not.toBeInTheDocument()
  })

  it('moves above the Agent assistant when both prompts are enabled', async () => {
    await renderWithProviders(SystemUpdatePrompt, {
      props: { avoidAgentAssistant: true, enabled: true },
    })

    const title = await screen.findByText('systemUpdate.resourcesAvailableTitle')
    expect(title.closest('.system-update-prompt')).toHaveClass('system-update-prompt--avoid-agent')
  })

  it('binds the measured Footer height to the floating prompt', async () => {
    mocks.footerDockHeight!.value = 104
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    const title = await screen.findByText('systemUpdate.resourcesAvailableTitle')
    expect(title.closest('.system-update-prompt')).toHaveStyle('--system-update-footer-height: 104px')
  })

  it('snoozes the current resource version for 24 hours', async () => {
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.later' }))

    await waitFor(() => expect(screen.queryByText('systemUpdate.resourcesAvailableTitle')).not.toBeInTheDocument())
    const saved = savedReminders()
    expect(saved.resources.available.version).toBe('10|3.0.3|3.0.8')
    expect(saved.resources.available.snoozedUntil).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000)
  })

  it('does not carry an available snooze into the prepared phase', async () => {
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.later' }))
    mocks.updateStatus!.value = resourceStatus({ state: 'ready', can_update: false, can_install: true })
    expect(await screen.findByText('systemUpdate.resourcesReadyTitle')).toBeInTheDocument()

    await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.restartLater' }))
    const saved = savedReminders()
    expect(saved.resources.available).toEqual(expect.objectContaining({ version: '10|3.0.3|3.0.8' }))
    expect(saved.resources.ready).toEqual(expect.objectContaining({ version: '10|3.0.3|3.0.8' }))
  })

  it('does not carry a prepared snooze back into the available phase', async () => {
    mocks.updateStatus!.value = resourceStatus({ state: 'ready', can_update: false, can_install: true })
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.restartLater' }))
    mocks.updateStatus!.value = resourceStatus()

    expect(await screen.findByText('systemUpdate.resourcesAvailableTitle')).toBeInTheDocument()
  })

  it('confirms and starts the download from the avatar menu, clearing the available snooze', async () => {
    localStorage.setItem(
      'moviepilot.system-update-reminders',
      JSON.stringify({
        application: { ignored: { version: 'v3.1.0' } },
        resources: { available: { version: '10|3.0.3|3.0.8', snoozedUntil: Date.now() + 60_000 } },
      }),
    )
    mocks.post.mockResolvedValue(resourceStatus({ state: 'downloading', progress: 25 }))
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    window.dispatchEvent(new CustomEvent('moviepilot:system-update-menu'))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledExactlyOnceWith('system/update/download', { target: 'resources' }),
    )
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'systemUpdate.resourcesDownloadDescription' }),
    )
    // 已删除的主程序提醒记录在下一次保存时一并丢弃。
    expect(savedReminders()).toEqual({ resources: {} })
  })

  it('installs prepared resources from the avatar menu without a separate download confirmation', async () => {
    mocks.updateStatus!.value = resourceStatus({ state: 'ready', can_update: false, can_install: true })
    mocks.post.mockResolvedValue(null)
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    window.dispatchEvent(new CustomEvent('moviepilot:system-update-menu'))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledExactlyOnceWith('system/update/install', { target: 'resources' }),
    )
    expect(mocks.confirm).toHaveBeenCalledOnce()
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'systemUpdate.resourcesRestartDescription' }),
    )
  })

  it('ignores only the selected resource version', async () => {
    const view = await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })
    await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.ignoreVersion' }))
    await waitFor(() => expect(screen.queryByText('systemUpdate.resourcesAvailableTitle')).not.toBeInTheDocument())

    view.unmount()
    mocks.updateStatus!.value = resourceStatus({ indexer_version: '3.0.9' })
    await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

    expect(await screen.findByText('systemUpdate.resourcesAvailableTitle')).toBeInTheDocument()
    expect(screen.getByText('systemUpdate.indexerResourceLabel: 3.0.7 → 3.0.9')).toBeInTheDocument()
  })

  it.each<SystemUpdateState>(['available', 'downloading', 'ready', 'installing', 'failed'])(
    'keeps an ignored version hidden after reload and subsequent %s snapshots',
    async state => {
      mocks.updateStatus!.value = resourceStatus({ state })
      const view = await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })

      await fireEvent.click(await screen.findByRole('button', { name: 'systemUpdate.ignoreVersion' }))
      await waitFor(() => expect(document.querySelector('.system-update-prompt')).not.toBeInTheDocument())
      expect(mocks.post).not.toHaveBeenCalled()

      view.unmount()
      await renderWithProviders(SystemUpdatePrompt, { props: { enabled: true } })
      for (const nextState of ['available', 'downloading', 'ready', 'installing', 'failed'] as const) {
        mocks.updateStatus!.value = resourceStatus({ state: nextState })
        await nextTick()
        await waitFor(() => expect(document.querySelector('.system-update-prompt')).not.toBeInTheDocument())
      }
    },
  )
})
