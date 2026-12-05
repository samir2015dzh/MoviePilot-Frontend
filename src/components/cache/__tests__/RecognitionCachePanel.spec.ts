import RecognitionCachePanel from '@/components/cache/RecognitionCachePanel.vue'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: mocks.apiGet,
  }),
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({
    error: mocks.toastError,
    success: mocks.toastSuccess,
  }),
}))

/** 返回统一的 TMDB 识别缓存数据。 */
function mockCacheApis(tmdbData: Record<string, unknown>) {
  mocks.apiGet.mockResolvedValue({ data: tmdbData })
}

async function renderRecognitionCachePanel(recognitionSource = 'themoviedb') {
  return renderWithProviders(RecognitionCachePanel, {
    initialState: {
      globalSettings: {
        data: {
          GLOBAL_IMAGE_CACHE: false,
          RECOGNIZE_SOURCE: recognitionSource,
          TMDB_IMAGE_DOMAIN: 'image.tmdb.org',
        },
      },
    },
  })
}

describe('RecognitionCachePanel shared recognition statistics', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset()
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
  })

  it('shows the persisted shared recognition count when sharing is enabled', async () => {
    mockCacheApis({
      count: 12,
      recognized: 9,
      unrecognized: 3,
      shared_recognized: 27,
      shared_recognize_enabled: true,
      data: [],
    })

    await renderRecognitionCachePanel()

    expect(await screen.findByText('共享识别')).toBeInTheDocument()
    expect(screen.getByText('27')).toBeInTheDocument()
    expect(screen.getByText('未识别')).toBeInTheDocument()
  })

  it('hides shared recognition statistics when sharing is disabled', async () => {
    mockCacheApis({
      count: 12,
      recognized: 9,
      unrecognized: 3,
      shared_recognized: 27,
      shared_recognize_enabled: false,
      data: [],
    })

    await renderRecognitionCachePanel()
    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('tmdb/cache'))

    expect(screen.queryByText('共享识别')).not.toBeInTheDocument()
  })

  it('loads TMDB cache even when Douban is selected as the recognition source', async () => {
    mockCacheApis({
      count: 0,
      recognized: 0,
      unrecognized: 0,
      shared_recognized: 0,
      shared_recognize_enabled: false,
      data: [],
    })

    await renderRecognitionCachePanel('douban')

    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('tmdb/cache'))
  })
})

describe('RecognitionCachePanel filtering', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset()
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
  })

  it('真实清除按钮写入 null 后仍能展示影视列表', async () => {
    mockCacheApis({
      count: 1,
      recognized: 1,
      unrecognized: 0,
      data: [{ key: 'movie-key', title: '影视记录', year: '2026', tmdb_id: '123', type: '电影' }],
    })
    const { container } = await renderRecognitionCachePanel()
    expect(await screen.findByText('影视记录')).toBeInTheDocument()
    const input = container.querySelector<HTMLInputElement>('.cache-panel-filter input')!
    await fireEvent.update(input, 'does-not-match')
    expect(screen.queryByText('影视记录')).not.toBeInTheDocument()
    const clear = container.querySelector<HTMLElement>('.v-field__clearable [role="button"]')!
    expect(clear).not.toBeNull()
    await fireEvent.click(clear)
    expect(await screen.findByText('影视记录')).toBeInTheDocument()
    expect(input.value).toBe('')
  })
})
