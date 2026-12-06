/**
 * 通用APP深度链接工具类
 * 支持豆瓣的APP跳转和网页跳转；不提供跳转到媒体服务器的入口
 *
 * 深度链接格式参考：
 * - 豆瓣: 官方搜索格式
 */

import { isMobileDevice, isIOSDevice } from '@/@core/utils'

// APP类型
export type AppType = 'douban'

// 深度链接配置
interface DeepLinkConfig {
  appScheme: string
  webUrl: string
  timeout: number
}

// 各APP的深度链接配置
const DEEP_LINK_CONFIGS: Record<AppType, DeepLinkConfig> = {
  douban: {
    appScheme: 'douban://',
    webUrl: 'https://movie.douban.com',
    timeout: 2000,
  },
}

// 豆瓣APP跳转参数
interface DoubanAppParams {
  doubanId: string
  mediaType?: string
  title?: string
  year?: string
  fallbackUrl?: string
}

/**
 * 尝试跳转到APP，如果失败则跳转到网页
 * @param appType APP类型
 * @param params 跳转参数
 */
export async function openApp(appType: AppType, params: string | DoubanAppParams, fallbackUrl?: string): Promise<void> {
  // 如果不是移动设备，直接使用网页链接
  if (!isMobileDevice()) {
    const webUrl = getWebUrl(appType, params, fallbackUrl)
    window.open(webUrl, '_blank')
    return
  }

  const config = DEEP_LINK_CONFIGS[appType]
  if (!config) {
    console.warn(`不支持的APP类型: ${appType}`)
    const webUrl = getWebUrl(appType, params, fallbackUrl)
    window.open(webUrl, '_blank')
    return
  }

  // 构建APP深度链接
  const appUrl = buildDeepLinkUrl(appType, params)

  console.log(`构建${appType}深度链接:`, {
    params,
    deepLinkUrl: appUrl,
  })

  // 尝试跳转到APP
  try {
    await attemptAppLaunch(appUrl, config.timeout)
  } catch (error) {
    console.log(`${appType} APP跳转失败，使用网页链接: ${error}`)
    // APP跳转失败，使用网页链接
    const webUrl = getWebUrl(appType, params, fallbackUrl)
    window.open(webUrl, '_blank')
  }
}

/**
 * 获取网页链接
 * @param appType APP类型
 * @param params 参数
 * @param fallbackUrl 备用链接
 */
function getWebUrl(appType: AppType, params: string | DoubanAppParams, fallbackUrl?: string): string {
  if (fallbackUrl) return fallbackUrl

  const config = DEEP_LINK_CONFIGS[appType]

  switch (appType) {
    case 'douban': {
      const doubanParams = params as DoubanAppParams
      return `${config.webUrl}/subject/${doubanParams.doubanId}`
    }
    default:
      return typeof params === 'string' ? params : config.webUrl
  }
}

/**
 * 构建深度链接URL
 * @param appType APP类型
 * @param params 参数
 */
function buildDeepLinkUrl(appType: AppType, params: string | DoubanAppParams): string {
  switch (appType) {
    case 'douban':
      return buildDoubanDeepLink(params as DoubanAppParams)

    default:
      return typeof params === 'string' ? params : ''
  }
}

/**
 * 构建豆瓣深度链接
 * 使用豆瓣App官方支持的搜索格式
 * @param params 豆瓣参数
 */
function buildDoubanDeepLink(params: DoubanAppParams): string {
  const { title, year } = params

  // 使用豆瓣App官方支持的搜索格式
  // 格式：douban:///search?q={query}
  const searchQuery = `${title || ''} ${year || ''}`.trim()
  const deepLink = `douban:///search?q=${encodeURIComponent(searchQuery)}`

  console.log('豆瓣深度链接构建成功:', {
    params,
    searchQuery,
    deepLink,
  })

  return deepLink
}

/**
 * 尝试启动APP
 * @param appUrl APP深度链接
 * @param timeout 超时时间
 */
async function attemptAppLaunch(appUrl: string, timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    // 创建一个隐藏的iframe来尝试启动APP
    const iframe = document.createElement('iframe')
    iframe.style.display = 'none'
    iframe.src = appUrl

    // 设置超时
    const timeoutId = setTimeout(() => {
      document.body.removeChild(iframe)
      reject(new Error('APP启动超时'))
    }, timeout)

    // 监听页面可见性变化，如果用户切换到APP，说明启动成功
    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimeout(timeoutId)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        document.body.removeChild(iframe)
        resolve()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    // 添加到页面并尝试启动
    document.body.appendChild(iframe)

    // 对于iOS，还需要尝试window.location
    if (isIOSDevice()) {
      try {
        window.location.href = appUrl
      } catch (error) {
        console.log('iOS window.location跳转失败:', error)
      }
    }
  })
}

/**
 * 打开豆瓣APP
 * @param doubanId 豆瓣ID
 * @param mediaType 媒体类型（电影/电视剧）
 * @param title 媒体标题
 * @param year 媒体年份
 * @param fallbackUrl 备用网页链接
 */
export async function openDoubanApp(
  doubanId: string,
  mediaType?: string,
  title?: string,
  year?: string,
  fallbackUrl?: string,
): Promise<void> {
  const params: DoubanAppParams = {
    doubanId,
    mediaType,
    title,
    year,
    fallbackUrl,
  }

  await openApp('douban', params, fallbackUrl)
}

/**
 * 获取APP的下载链接
 * @param appType APP类型
 */
export function getAppDownloadUrl(appType: AppType): string {
  switch (appType) {
    case 'douban':
      return 'https://www.douban.com/doubanapp/'
    default:
      return ''
  }
}
