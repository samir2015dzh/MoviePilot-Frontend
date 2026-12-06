import { readonly, ref } from 'vue'

/**
 * PWA 徽章管理工具
 */

// 全局事件类型
interface UnreadMessageEvent extends CustomEvent {
  detail: { count: number }
}

const unreadMessageCount = ref(0)

// 暴露只读未读计数，供通知中心等组件直接判断应用角标状态。
export const appUnreadMessageCount = readonly(unreadMessageCount)

function normalizeUnreadMessageCount(count: unknown) {
  const normalizedCount = Number(count)
  if (!Number.isFinite(normalizedCount) || normalizedCount <= 0) return 0

  return Math.floor(normalizedCount)
}

function setUnreadMessageCount(count: unknown) {
  unreadMessageCount.value = normalizeUnreadMessageCount(count)
  return unreadMessageCount.value
}

// 发送全局未读消息事件
export function emitUnreadMessageEvent(count: number) {
  const normalizedCount = setUnreadMessageCount(count)
  const event = new CustomEvent('unreadMessage', { detail: { count: normalizedCount } }) as UnreadMessageEvent
  window.dispatchEvent(event)
}

// 应用启动时检查未读消息数量
export async function checkUnreadOnStartup(): Promise<number> {
  try {
    // 检查Service Worker是否可用
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
      return 0
    }

    // 获取未读消息数量
    const unreadCount = await getUnreadCount()
    return unreadCount
  } catch (error) {
    console.warn('Failed to check unread count on startup:', error)
    return 0
  }
}

// 应用启动检查并触发事件
export async function checkAndEmitUnreadMessages() {
  try {
    const count = await checkUnreadOnStartup()
    // 启动时同步 0 值，避免组件复用上一轮角标状态。
    emitUnreadMessageEvent(count)
  } catch (error) {
    console.warn('Failed to emit unread messages:', error)
  }
}

// 清除未读消息计数，并通知前端同步隐藏未读红点。
export async function clearUnreadMessages(): Promise<boolean> {
  emitUnreadMessageEvent(0)
  return clearAppBadge()
}

// 清除桌面图标徽章
export async function clearAppBadge(): Promise<boolean> {
  let nativeBadgeCleared = true

  // 如果浏览器支持原生Badge API，直接调用
  if ('clearAppBadge' in navigator) {
    try {
      await navigator.clearAppBadge()
    } catch (error) {
      nativeBadgeCleared = false
      console.error('Failed to clear native app badge:', error)
    }
  }

  try {
    // 向service worker发送清除徽章消息
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const messageChannel = new MessageChannel()

      return new Promise(resolve => {
        messageChannel.port1.onmessage = event => {
          resolve(Boolean(event.data.success) && nativeBadgeCleared)
        }

        navigator.serviceWorker.controller?.postMessage({ type: 'CLEAR_BADGE' }, [messageChannel.port2])
      })
    }

    return nativeBadgeCleared
  } catch (error) {
    console.error('Failed to clear app badge:', error)
    return false
  }
}

// 获取Service Worker中的未读消息数量
export async function getUnreadCount(): Promise<number> {
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const messageChannel = new MessageChannel()

      return new Promise(resolve => {
        messageChannel.port1.onmessage = event => {
          resolve(event.data.count || 0)
        }

        navigator.serviceWorker.controller?.postMessage({ type: 'GET_UNREAD_COUNT' }, [messageChannel.port2])
      })
    }

    return 0
  } catch (error) {
    console.error('Failed to get unread count:', error)
    return 0
  }
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type === 'UNREAD_COUNT_UPDATE') {
      emitUnreadMessageEvent(event.data.count || 0)
    }
  })
}
