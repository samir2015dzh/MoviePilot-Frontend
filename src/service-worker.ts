import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute, setCatchHandler } from 'workbox-routing'
import { CacheFirst, NetworkFirst, NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import * as navigationPreload from 'workbox-navigation-preload'
import { corsSafeCachePlugin, shouldCacheStaticResource, usesHttpResourceCache } from '@/utils/serviceWorkerCache'

// Service Worker 类型声明
declare let self: ServiceWorkerGlobalScope & {
  readonly __WB_MANIFEST: Array<{ url: string; revision?: string }>
}

// 缓存版本控制
const RESOURCE_VERSION = 'V2'
// 开发态 dev-sw 可能拿不到 Vite define 注入；仅在开发环境做 dev 兜底
const hasAppVersion = typeof __APP_VERSION__ !== 'undefined'
const hasBuildTime = typeof __BUILD_TIME__ !== 'undefined'
const isDev = import.meta.env.DEV

if (!isDev && (!hasAppVersion || !hasBuildTime)) {
  throw new Error('[SW] Missing __APP_VERSION__ or __BUILD_TIME__ in production build')
}

const appVersion = hasAppVersion ? __APP_VERSION__ : 'dev'
const buildTime = hasBuildTime ? __BUILD_TIME__ : 'dev'
const CACHE_VERSION = `${appVersion}-${buildTime}`

// 启用导航预载
navigationPreload.enable()

// 自动清理旧的预缓存
cleanupOutdatedCaches()

// 预缓存并路由
precacheAndRoute(self.__WB_MANIFEST)

// 监听安装事件
self.addEventListener('install', () => {
  // 强制等待中的 Service Worker 立即激活
  self.skipWaiting()
})

// 监听激活事件
self.addEventListener('activate', event => {
  // 让 Service Worker 立即接管页面
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      // 清理旧版本的运行时缓存
      await cleanupOldRuntimeCaches()
    })(),
  )
})

// 存储未读消息数量的键名
const UNREAD_COUNT_KEY = 'mp_unread_count'

// --- 缓存策略配置 ---

// 插件文件和图片响应自带缓存校验器；保留浏览器的私有 HTTP 缓存，不写入 URL 共享的 Cache Storage。
registerRoute(({ url }) => usesHttpResourceCache(url), new NetworkOnly())

// 业务 API 可能携带会话身份或资源 Cookie，不按 URL 共享离线数据。
// 放在图片、脚本等资源路由之前，防止私有 API 文件被其他缓存策略截获。
registerRoute(({ url }) => url.pathname.includes('/api/v1/'), new NetworkOnly({ fetchOptions: { cache: 'no-store' } }))

// 导航请求与 App Shell - 优先网络
registerRoute(
  ({ request, url }) => request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html',
  new NetworkFirst({
    cacheName: `app-shell-${CACHE_VERSION}`,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 7 * 24 * 60 * 60, // 7天
      }),
    ],
  }),
)

// 静态资源 (JS, CSS, HTML) - 优先缓存
registerRoute(
  ({ request, url }) => shouldCacheStaticResource(request, url),
  new StaleWhileRevalidate({
    cacheName: `static-resources-${CACHE_VERSION}`,
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
)

// 图片资源 - 优先缓存
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: `image-cache-${RESOURCE_VERSION}`,
    plugins: [
      corsSafeCachePlugin,
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30天
      }),
    ],
  }),
)

// 字体资源 - 优先缓存
registerRoute(
  ({ request }) => request.destination === 'font',
  new CacheFirst({
    cacheName: `font-cache-${RESOURCE_VERSION}`,
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 50,
        maxAgeSeconds: 365 * 24 * 60 * 60, // 1年
      }),
    ],
  }),
)

// TMDB 图片 - 优先缓存
registerRoute(
  ({ url }) => url.hostname === 'image.tmdb.org',
  new CacheFirst({
    cacheName: `tmdb-image-cache-${RESOURCE_VERSION}`,
    plugins: [
      corsSafeCachePlugin,
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 300,
        maxAgeSeconds: 7 * 24 * 60 * 60, // 7天
      }),
    ],
  }),
)

// 设置默认离线页面
setCatchHandler(async ({ request }) => {
  if (request?.destination === 'document') {
    return (await caches.match('/offline.html')) || Response.error()
  }
  return Response.error()
})

// --- 辅助函数 (通知与徽章) ---

// 清理非当前版本的运行时缓存
async function cleanupOldRuntimeCaches() {
  const cacheNames = await caches.keys()
  const runtimeCachePrefixes = [
    'app-shell',
    'static-resources',
    'image-cache',
    'font-cache',
    'api-cache',
    'tmdb-image-cache',
  ]

  // 当前版本的缓存全名
  const currentCacheNames = [
    `app-shell-${CACHE_VERSION}`,
    `static-resources-${CACHE_VERSION}`,
    `image-cache-${RESOURCE_VERSION}`,
    `font-cache-${RESOURCE_VERSION}`,
    `tmdb-image-cache-${RESOURCE_VERSION}`,
  ]

  await Promise.all(
    cacheNames.map(cacheName => {
      const isRuntimeCache = runtimeCachePrefixes.some(prefix => cacheName.startsWith(prefix))
      if (isRuntimeCache) {
        if (!currentCacheNames.includes(cacheName)) {
          console.log('[SW] Deleting runtime cache:', cacheName)
          return caches.delete(cacheName)
        }
      }
      return Promise.resolve()
    }),
  )
}

// 简单的 IndexedDB 包装器 (用于未读计数)
async function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mp_badge_db', 2)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
    request.onupgradeneeded = event => {
      const db = (event.target as IDBOpenDBRequest).result
      if (!db.objectStoreNames.contains('badge')) {
        db.createObjectStore('badge')
      }
    }
  })
}

async function get(key: string, storeName: string = 'badge'): Promise<unknown> {
  try {
    const db = await openDB()
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(storeName)) {
        resolve(null)
        return
      }
      const tx = db.transaction([storeName], 'readonly')
      const store = tx.objectStore(storeName)
      const request = store.get(key)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result)
    })
  } catch (e) {
    console.error(`[SW] Failed to get IndexedDB key "${key}" from store "${storeName}":`, e)
    return null
  }
}

async function set(key: string, value: unknown, storeName: string = 'badge'): Promise<void> {
  try {
    const db = await openDB()
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(storeName)) {
        console.warn(`Store ${storeName} not found`)
        resolve()
        return
      }
      const tx = db.transaction([storeName], 'readwrite')
      const store = tx.objectStore(storeName)
      store.put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.error(`[SW] Failed to set IndexedDB key "${key}" in store "${storeName}":`, e)
  }
}

async function getStoredUnreadCount(): Promise<number> {
  const count = await get(UNREAD_COUNT_KEY)
  return typeof count === 'number' ? count : 0
}

async function setStoredUnreadCount(count: number): Promise<void> {
  await set(UNREAD_COUNT_KEY, count)
}

// 通知已打开的页面同步未读计数，保证前台通知中心能感知 PWA badge 的变化。
async function broadcastUnreadCount(count: number) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
  clients.forEach(client => {
    client.postMessage({
      type: 'UNREAD_COUNT_UPDATE',
      count,
    })
  })
}

// 清除桌面角标和本地未读计数，确保不支持 Badge API 时也能归零。
async function clearBadge() {
  if ('clearAppBadge' in self.navigator) {
    try {
      await self.navigator.clearAppBadge()
    } catch (error) {
      console.error('Failed to clear native app badge:', error)
    }
  }

  try {
    await setStoredUnreadCount(0)
    await broadcastUnreadCount(0)
  } catch (error) {
    console.error('Failed to clear unread count:', error)
  }
}

// --- 事件监听 ---

// 监听消息
self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'CLEAR_BADGE') {
    clearBadge()
      .then(() => {
        event.ports[0]?.postMessage({ success: true })
      })
      .catch(error => {
        event.ports[0]?.postMessage({ success: false, error: error instanceof Error ? error.message : String(error) })
      })
  } else if (event.data && event.data.type === 'GET_UNREAD_COUNT') {
    getStoredUnreadCount()
      .then(count => {
        event.ports[0]?.postMessage({ count })
      })
      .catch(() => {
        event.ports[0]?.postMessage({ count: 0 })
      })
  } else if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})
