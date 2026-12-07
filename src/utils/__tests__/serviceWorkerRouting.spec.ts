import { afterEach, describe, expect, it, vi } from 'vitest'
import { SW_IDENTITY_MESSAGE, SW_IDENTITY_RESPONSE } from '@/utils/serviceWorkerIdentity'

type RouteContext = { request: Request; url: URL }
type StrategyOptions = { cacheName?: string; fetchOptions?: RequestInit }
type Strategy = { options: StrategyOptions }
type LifecycleEvent = { waitUntil: (promise: Promise<unknown>) => void }
const state = vi.hoisted(() => ({
  routes: [] as Array<{ match: (context: RouteContext) => boolean; strategy: Strategy }>,
  listeners: {} as Record<string, (event: LifecycleEvent) => void>,
}))
vi.mock('workbox-precaching', () => ({ cleanupOutdatedCaches: vi.fn(), precacheAndRoute: vi.fn() }))
vi.mock('workbox-routing', () => ({
  registerRoute: (match: (context: RouteContext) => boolean, strategy: Strategy) =>
    state.routes.push({ match, strategy }),
  setCatchHandler: vi.fn(),
}))
vi.mock('workbox-strategies', () => {
  /** 记录真实路由选择的策略及传输选项，不模拟 HTTP 缓存命中。 */
  class Strategy {
    /** 策略构造时收到的缓存与请求选项。 */
    options: StrategyOptions
    /** 保存调用方显式传入的选项，省略时沿用 Workbox 默认值。 */
    constructor(options: StrategyOptions = {}) {
      this.options = options
    }
  }
  return {
    CacheFirst: class extends Strategy {},
    NetworkFirst: class extends Strategy {},
    NetworkOnly: class extends Strategy {},
    StaleWhileRevalidate: class extends Strategy {},
  }
})
vi.mock('workbox-expiration', () => ({ ExpirationPlugin: class {} }))
vi.mock('workbox-cacheable-response', () => ({ CacheableResponsePlugin: class {} }))
vi.mock('workbox-navigation-preload', () => ({ enable: vi.fn() }))

/** 隔离 Worker 全局状态，加载实际的路由注册代码。 */
async function loadWorker() {
  state.routes = []
  state.listeners = {}
  vi.stubGlobal('self', {
    __WB_MANIFEST: [],
    addEventListener: (event: string, listener: (event: LifecycleEvent) => void) => {
      state.listeners[event] = listener
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    location: { origin: 'https://moviepilot.test' },
  })
  vi.resetModules()
  await import('@/service-worker')
}

afterEach(() => vi.unstubAllGlobals())

describe('Service Worker private API boundary', () => {
  it.each([
    'plugin/file/demo/dist/assets/remoteEntry.js?v=1.2.3',
    'plugin/file/demo/dist/assets/chunk.js',
    'system/img/0?imgurl=https%3A%2F%2Fmedia.test%2Fposter.jpg',
    'system/cache/image?url=https%3A%2F%2Fmedia.test%2Fposter.jpg',
  ])('preserves browser HTTP caching without Cache Storage for %s', async path => {
    await loadWorker()
    const request = new Request(`https://moviepilot.test/api/v1/${path}`)
    const route = state.routes.find(({ match }) => match({ request, url: new URL(request.url) }))
    expect(route?.strategy.constructor.name).toBe('NetworkOnly')
    expect(route?.strategy.options.fetchOptions).toBeUndefined()
    expect(route?.strategy.options.cacheName).toBeUndefined()
  })

  it.each([
    'site/',
    'user/current',
    'media/tmdb:550',
    'storage/avatars/private.png',
    'plugin/Demo/config',
    'system/img/0/other',
  ])('never reads or writes URL-only runtime caches for %s', async path => {
    await loadWorker()
    const request = new Request(`https://moviepilot.test/api/v1/${path}`, {
      headers: { Authorization: 'Bearer account-b' },
    })
    if (path.endsWith('.png')) Object.defineProperty(request, 'destination', { value: 'image' })
    const route = state.routes.find(({ match }) => match({ request, url: new URL(request.url) }))
    expect(route?.strategy.constructor.name).toBe('NetworkOnly')
    expect(route?.strategy.options.fetchOptions?.cache).toBe('no-store')
  })

  it('deletes even a current-version legacy API cache during activation while preserving static caches', async () => {
    await loadWorker()
    const currentApiCache = state.routes
      .find(route => route.strategy.options.cacheName?.startsWith('app-shell-'))!
      .strategy.options.cacheName!.replace('app-shell-', 'api-cache-')
    const deleteCache = vi.fn(async (name: string) => Boolean(name))
    vi.stubGlobal('caches', {
      keys: async () => ['api-cache-old', currentApiCache, 'image-cache-V2', 'unrelated-cache'],
      delete: deleteCache,
    })
    let completed!: Promise<unknown>
    state.listeners.activate({
      waitUntil: (promise: Promise<unknown>) => {
        completed = promise
      },
    })
    await completed
    expect(deleteCache.mock.calls.map(([name]) => name)).toEqual(
      expect.arrayContaining(['api-cache-old', currentApiCache]),
    )
    expect(deleteCache).not.toHaveBeenCalledWith('image-cache-V2')
    expect(deleteCache).not.toHaveBeenCalledWith('unrelated-cache')
  })
})

describe('Service Worker message protocol', () => {
  /** 按页面侧 MessageChannel 的方式投递消息，返回 Worker 回写到端口的应答。 */
  function postToWorker(type: string) {
    const port = { postMessage: vi.fn() }
    const dispatch = state.listeners.message as unknown as (event: { data: unknown; ports: unknown[] }) => void
    dispatch({ data: { type }, ports: [port] })
    return port.postMessage
  }

  it('answers the development cleanup identity probe', async () => {
    await loadWorker()
    expect(postToWorker(SW_IDENTITY_MESSAGE)).toHaveBeenCalledWith(SW_IDENTITY_RESPONSE)
  })

  it('ignores retired unread-badge messages', async () => {
    await loadWorker()
    expect(postToWorker('GET_UNREAD_COUNT')).not.toHaveBeenCalled()
    expect(postToWorker('CLEAR_BADGE')).not.toHaveBeenCalled()
  })
})
