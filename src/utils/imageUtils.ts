/**
 * 静态资源导入工具函数
 * 用于在生产环境中正确引用静态资源
 */

// 导入所有 logo 图标
import qbittorrentLogo from '@/assets/images/logos/qbittorrent.png'
import embyLogo from '@/assets/images/logos/emby.png'
import wechatLogo from '@/assets/images/logos/wechat.png'
import clawbotLogo from '@/assets/images/logos/clawbot.png'
import telegramLogo from '@/assets/images/logos/telegram.webp'
import downloaderLogo from '@/assets/images/logos/downloader.png'
import mediaserverLogo from '@/assets/images/logos/mediaserver.png'
import notificationLogo from '@/assets/images/logos/notification.png'
import doubanLogo from '@/assets/images/logos/douban.png'
import githubLogo from '@/assets/images/logos/github.png'
import traceMoeLogo from '@/assets/images/logos/tracemoe.png'
import tmdbLogo from '@/assets/images/logos/tmdb.png'
import fanartLogo from '@/assets/images/logos/fanart.webp'
import pythonLogo from '@/assets/images/logos/python.png'
import pluginLogo from '@/assets/images/logos/plugin.png'
import siteLogo from '@/assets/images/logos/site.webp'
import doubanBlackLogo from '@/assets/images/logos/douban-black.png'

// 图标映射表
const logoMap: Record<string, string> = {
  qbittorrent: qbittorrentLogo,
  emby: embyLogo,
  wechat: wechatLogo,
  wechatclawbot: clawbotLogo,
  telegram: telegramLogo,
  downloader: downloaderLogo,
  mediaserver: mediaserverLogo,
  notification: notificationLogo,
  douban: doubanLogo,
  github: githubLogo,
  tracemoe: traceMoeLogo,
  tmdb: tmdbLogo,
  fanart: fanartLogo,
  python: pythonLogo,
  plugin: pluginLogo,
  site: siteLogo,
  'douban-black': doubanBlackLogo,
}

const DEFAULT_TMDB_IMAGE_DOMAIN = 'image.tmdb.org'

/**
 * 拼接 TMDB 图片地址，在全局设置尚未加载或域名为空时回退默认域名，避免生成 `https://undefined/...`。
 * @param path TMDB 图片相对路径（如 `/abc.jpg`）
 * @param size TMDB 图片尺寸段（如 `w500`、`w600_and_h900_bestv2`）
 * @param domain 配置的 TMDB 图片域名
 * @returns 完整的 TMDB 图片 URL
 */
export function getTmdbImageUrl(path: string, size: string, domain?: string | null): string {
  if (!path) return ''
  const normalizedDomain = String(domain || '').trim() || DEFAULT_TMDB_IMAGE_DOMAIN
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `https://${normalizedDomain}/t/p/${size}${normalizedPath}`
}

/**
 * 获取图标 URL
 * @param logoName 图标名称
 * @returns 图标的 URL
 */
export function getLogoUrl(logoName: string): string {
  return logoMap[logoName] || ''
}

/** 后端图片代理参数。 */
export interface ImageProxyOptions {
  proxy?: boolean
  useCache?: boolean
  useCookies?: boolean
  /** 请求媒体服务器缩略图的最大宽度，单位为像素。 */
  maxWidth?: number
  /** 媒体服务器图片编码质量，0 至 100。 */
  quality?: number
}

/**
 * 生成后端图片代理地址，供必须代理的跨域或鉴权图片统一传递全局缓存开关。
 * @param url 原始图片地址
 * @param options 代理、磁盘缓存和媒体服务器 Cookie 选项
 * @returns 后端图片代理地址
 */
export function getProxyImageUrl(url: string, options: ImageProxyOptions = {}): string {
  if (!url || !/^https?:\/\//i.test(url)) return url
  const encodedUrl = encodeURIComponent(url)
  const proxy = options.proxy ? 1 : 0
  const cacheParam = options.useCache ? '&cache=true' : ''
  const cookiesParam = options.useCookies ? '&use_cookies=true' : ''
  const sizeParam = options.maxWidth === undefined ? '' : `&maxWidth=${options.maxWidth}`
  const qualityParam = options.quality === undefined ? '' : `&quality=${options.quality}`
  return `${import.meta.env.VITE_API_BASE_URL}system/img/${proxy}?imgurl=${encodedUrl}${cacheParam}${cookiesParam}${sizeParam}${qualityParam}`
}

/**
 * 判断图片地址是否与当前前端页面同源（如 Vite `base: './'` 构建产物生成的静态资源绝对 URL）。
 * 同源资源可由浏览器直接加载，不应再转发到后端远程图片缓存接口。
 * @param url 原始图片地址
 * @returns 是否与当前页面同源
 */
function isSameOriginUrl(url: string): boolean {
  if (typeof window === 'undefined' || !window.location?.origin || window.location.origin === 'null') {
    return false
  }
  try {
    return new URL(url).origin === window.location.origin
  } catch {
    return false
  }
}

/**
 * 将远程图片地址转换为前端可直接展示的地址。
 * @param url 原始图片地址
 * @param useCache 是否使用后端图片缓存
 * @returns 转换后的图片地址
 */
export function getDisplayImageUrl(url: string, useCache = false): string {
  if (!url || !/^https?:\/\//i.test(url) || isSameOriginUrl(url)) return url
  const encodedUrl = encodeURIComponent(url)
  if (useCache) return `${import.meta.env.VITE_API_BASE_URL}system/cache/image?url=${encodedUrl}`
  if (url.includes('doubanio.com')) return getProxyImageUrl(url)
  return url
}

/**
 * 检查图标是否存在
 * @param logoName 图标名称
 * @returns 是否存在
 */
export function hasLogo(logoName: string): boolean {
  return logoName in logoMap
}
