import MediaServerLatest from '@/views/dashboard/MediaServerLatest.vue'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor, within } from '@testing-library/vue'
import { defineComponent, ref, type Component } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  mediaGridItemCount: undefined as unknown as { value: number },
  refreshCapacity: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: (...args: unknown[]) => mocks.apiGet(...args),
  }),
}))

vi.mock('@/composables/useDashboardMediaGridCapacity', async () => {
  const { ref } = await import('vue')
  const itemCount = ref(4)
  mocks.mediaGridItemCount = itemCount

  return {
    useDashboardMediaGridCapacity: () => ({
      containerRef: ref(null),
      itemCount,
      refreshCapacity: (...args: unknown[]) => mocks.refreshCapacity(...args),
    }),
  }
})

vi.mock('@/components/misc/ProgressiveCardGrid.vue', async () => {
  const { defineComponent } = await import('vue')

  return {
    default: defineComponent({
      props: { items: { type: Array, default: () => [] } },
      template: '<div><slot v-for="item in items" :key="item.id || item.name" :item="item" /></div>',
    }),
  }
})

vi.mock('@/components/cards/PosterCard.vue', async () => {
  const { defineComponent } = await import('vue')

  return {
    default: defineComponent({
      props: { media: { type: Object, required: true } },
      template: '<span>{{ media.title }}</span>',
    }),
  }
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve
    reject = promiseReject
  })

  return { promise, reject, resolve }
}

function keepAliveHarness(component: Component) {
  return defineComponent({
    components: { TestedCard: component },
    setup() {
      const active = ref(true)

      return { active }
    },
    template: `
      <button type="button" @click="active = false">停用卡片</button>
      <button type="button" @click="active = true">启用卡片</button>
      <KeepAlive><TestedCard v-if="active" /></KeepAlive>
    `,
  })
}

async function reactivateCard() {
  await fireEvent.click(screen.getByRole('button', { name: '停用卡片' }))
  await fireEvent.click(screen.getByRole('button', { name: '启用卡片' }))
}

describe('dashboard media server cards', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.apiGet.mockReset()
    mocks.mediaGridItemCount.value = 4
    mocks.refreshCapacity.mockReset()
  })

  it.each([[MediaServerLatest, 'mediaserver/latest', '暂无最近入库记录']])(
    'shows the explicit empty state for %s',
    async (component, endpoint, emptyText) => {
      mocks.apiGet.mockImplementation((url: string) => {
        if (url === 'mediaserver/clients') return [{ name: 'home', type: 'emby' }]
        if (url === endpoint) return []
        throw new Error(`Unexpected GET ${url}`)
      })

      await renderWithProviders(keepAliveHarness(component))

      expect(await screen.findByText(emptyText)).toBeInTheDocument()
    },
  )

  it.each([[MediaServerLatest, 'mediaserver/latest', '暂无最近入库记录']])(
    'keeps the successful empty snapshot when %s later fails',
    async (component, endpoint, emptyText) => {
      const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
      let endpointReads = 0
      mocks.apiGet.mockImplementation((url: string) => {
        if (url === 'mediaserver/clients') return [{ name: 'home', type: 'emby' }]
        if (url === endpoint) {
          endpointReads += 1
          if (endpointReads === 1) return []
          throw new Error('remote unavailable')
        }
        throw new Error(`Unexpected GET ${url}`)
      })

      await renderWithProviders(keepAliveHarness(component))
      expect(await screen.findByText(emptyText)).toBeInTheDocument()

      await reactivateCard()

      await waitFor(() => expect(endpointReads).toBe(2))
      expect(screen.getByText(emptyText)).toBeInTheDocument()
      expect(screen.queryByText('媒体服务器数据加载失败')).not.toBeInTheDocument()
      expect(await screen.findByRole('button', { name: '刷新失败，当前显示上次数据' })).toBeInTheDocument()
      expect(consoleLog).toHaveBeenCalledOnce()
    },
  )

  it.each([[MediaServerLatest, 'mediaserver/latest', '恢复的最近入库']])(
    'shows a retry state when %s fails without a snapshot',
    async (component, endpoint, recoveredText) => {
      const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
      let endpointReads = 0
      let shouldFail = true
      mocks.apiGet.mockImplementation((url: string) => {
        if (url === 'mediaserver/clients') return [{ name: 'home', type: 'emby' }]
        if (url === endpoint) {
          endpointReads += 1
          if (shouldFail) throw new Error('remote unavailable')
          return [{ id: 'media', title: recoveredText }]
        }
        throw new Error(`Unexpected GET ${url}`)
      })

      await renderWithProviders(keepAliveHarness(component))

      const failureAlert = await screen.findByRole('alert')
      expect(within(failureAlert).getByText('媒体服务器数据加载失败')).toBeInTheDocument()
      const failedReads = endpointReads
      shouldFail = false
      await fireEvent.click(screen.getByRole('button', { name: '媒体服务器数据加载失败' }))
      expect(await screen.findByText(recoveredText)).toBeInTheDocument()
      expect(endpointReads).toBe(failedReads + 1)
      expect(consoleLog).toHaveBeenCalledOnce()
    },
  )

  it('restores the last successful snapshot before F5 revalidation completes', async () => {
    const pendingSettings = deferred<Array<{ name: string; type: string }>>()
    let reload = false
    mocks.apiGet.mockImplementation((url: string) => {
      if (url === 'mediaserver/clients') {
        return reload ? pendingSettings.promise : [{ name: 'home', type: 'emby' }]
      }
      if (url === 'mediaserver/latest') return [{ id: 'movies', title: '已缓存入库' }]
      throw new Error(`Unexpected GET ${url}`)
    })

    const renderOptions = { initialState: { user: { userID: 7 } } }
    const firstRender = await renderWithProviders(keepAliveHarness(MediaServerLatest), renderOptions)
    await screen.findByText('已缓存入库')
    firstRender.unmount()

    reload = true
    await renderWithProviders(keepAliveHarness(MediaServerLatest), renderOptions)

    expect(screen.getByText('已缓存入库')).toBeInTheDocument()
  })

  it('does not duplicate the settings request when reactivation changes media capacity', async () => {
    let settingReads = 0
    let latestReads = 0
    mocks.apiGet.mockImplementation((url: string) => {
      if (url === 'mediaserver/clients') {
        settingReads += 1
        return [{ name: 'home', type: 'emby' }]
      }
      if (url === 'mediaserver/latest') {
        latestReads += 1
        return [{ id: `latest-${latestReads}`, title: `最近入库 ${latestReads}` }]
      }
      throw new Error(`Unexpected GET ${url}`)
    })

    await renderWithProviders(keepAliveHarness(MediaServerLatest))
    await screen.findByText('最近入库 1')

    mocks.mediaGridItemCount.value = 0
    mocks.refreshCapacity.mockImplementationOnce(() => {
      mocks.mediaGridItemCount.value = 6
    })
    await reactivateCard()

    await screen.findByText('最近入库 2')
    expect(settingReads).toBe(2)
    expect(latestReads).toBe(2)
  })

  it('keeps recent-library content when a warm refresh fails', async () => {
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
    const refresh = deferred<Array<{ id: string; title: string }>>()
    let latestReads = 0
    mocks.apiGet.mockImplementation((url: string) => {
      if (url === 'mediaserver/clients') return [{ name: 'home', type: 'emby' }]
      if (url === 'mediaserver/latest') {
        latestReads += 1
        return latestReads === 1 ? [{ id: 'old', title: '旧最近入库' }] : refresh.promise
      }
      throw new Error(`Unexpected GET ${url}`)
    })

    await renderWithProviders(keepAliveHarness(MediaServerLatest))
    await screen.findByText('旧最近入库')
    expect(mocks.apiGet).toHaveBeenCalledWith('mediaserver/latest', {
      params: { count: 4, server: 'home' },
    })

    await reactivateCard()
    refresh.reject(new Error('remote unavailable'))
    await waitFor(() => expect(latestReads).toBe(2))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.getByText('旧最近入库')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '刷新失败，当前显示上次数据' })).toBeInTheDocument()
    expect(consoleLog).toHaveBeenCalledOnce()
  })
})
