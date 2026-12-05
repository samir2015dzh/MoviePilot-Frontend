import type { DashboardSystemInfo as DashboardSystemInfoData, SystemUpdateState, SystemUpdateStatus } from '@/api/types'
import DashboardSystemInfo from '@/views/dashboard/DashboardSystemInfo.vue'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  checkStatus: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

const checking = ref(false)

vi.mock('@/api', () => ({
  default: {
    get: (...args: unknown[]) => mocks.apiGet(...args),
  },
}))

vi.mock('@/composables/useBackground', () => ({
  useBackground: () => ({
    useDataRefresh: (_id: string, callback: () => Promise<void>) => {
      void callback()
      return { loading: ref(false) }
    },
  }),
}))

vi.mock('@/composables/useSystemUpdateStatus', async importOriginal => ({
  resourceUpdateItem: (await importOriginal<typeof import('@/composables/useSystemUpdateStatus')>()).resourceUpdateItem,
  useSystemUpdateStatus: () => ({ checking, checkStatus: mocks.checkStatus }),
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({ error: mocks.toastError, success: mocks.toastSuccess }),
}))

const systemInfo: DashboardSystemInfoData = {
  hostname: 'moviepilot',
  operating_system: 'Linux',
  runtime: 3600,
  version: 'v3.0.0',
}

/** 构造主动检查接口返回的最小站点资源状态。 */
function updateStatus(state: SystemUpdateState): SystemUpdateStatus {
  return {
    auto_update_resource: true,
    updates: [
      {
        type: 'resources',
        state,
        auth_version: state === 'available' ? '3.0.3' : null,
        downloaded_bytes: 0,
        total_bytes: 0,
        progress: 0,
        can_update: state === 'available',
        can_install: false,
      },
    ],
  }
}

describe('DashboardSystemInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    checking.value = false
    mocks.apiGet.mockResolvedValue(systemInfo)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('checks site resource updates and reports an available resource package', async () => {
    mocks.checkStatus.mockResolvedValue(updateStatus('available'))
    await renderWithProviders(DashboardSystemInfo)

    await fireEvent.click(await screen.findByRole('button', { name: '检查站点资源更新' }))

    await waitFor(() => expect(mocks.checkStatus).toHaveBeenCalledOnce())
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已发现站点资源更新')
  })

  it('reports the up-to-date state without opening a second update surface', async () => {
    mocks.checkStatus.mockResolvedValue(updateStatus('idle'))
    await renderWithProviders(DashboardSystemInfo)

    await fireEvent.click(await screen.findByRole('button', { name: '检查站点资源更新' }))

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('站点资源已是最新'))
  })

  it('reports a failed check and remains retryable', async () => {
    mocks.checkStatus.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(updateStatus('idle'))
    await renderWithProviders(DashboardSystemInfo)
    const button = await screen.findByRole('button', { name: '检查站点资源更新' })

    await fireEvent.click(button)
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('检查站点资源更新失败，请稍后重试'))
    await fireEvent.click(button)

    await waitFor(() => expect(mocks.checkStatus).toHaveBeenCalledTimes(2))
  })
})
