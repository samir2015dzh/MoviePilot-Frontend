import type { WorkboxPlugin } from 'workbox-core'

/** 已有 HTTP 缓存协议的资源交由浏览器管理，避免通用 API 的 no-store 覆盖响应缓存策略。 */
export function usesHttpResourceCache(url: Pick<URL, 'pathname'>): boolean {
  return /\/api\/v1\/(?:plugin\/file\/[^/]+\/.+|system\/(?:img\/[01]|cache\/image))$/.test(url.pathname)
}

/**
 * 插件静态文件由后端版本参数和 HTTP 缓存策略管理，不能进入应用脚本的 SWR 缓存。
 */
export function shouldCacheStaticResource(request: Pick<Request, 'destination'>, url: Pick<URL, 'pathname'>): boolean {
  return ['style', 'script', 'worker'].includes(request.destination) && !url.pathname.includes('/api/v1/plugin/file/')
}

/**
 * CORS 请求不得采用 opaque 响应，否则浏览器无法读取其内容。
 * 普通 no-cors 请求仍保留 opaque 缓存能力；缓存未命中时继续交给策略决定网络或离线回退。
 */
export function selectCorsSafeCachedResponse(
  request: Request,
  cachedResponse: Response | undefined,
): Response | undefined {
  if (request.mode === 'cors' && cachedResponse?.type === 'opaque') return undefined

  return cachedResponse
}

/** 在 Workbox 采用缓存前执行响应的 CORS 可读性边界。 */
export const corsSafeCachePlugin: WorkboxPlugin = {
  async cachedResponseWillBeUsed({ cachedResponse, request }) {
    return selectCorsSafeCachedResponse(request, cachedResponse)
  },
}
