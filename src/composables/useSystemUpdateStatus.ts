import type { SystemUpdateItemStatus, SystemUpdateStatus } from '@/api/types'
import api from '@/api'

/** 头像菜单向全局站点资源更新提示发送的更新动作事件。 */
export const SYSTEM_UPDATE_MENU_EVENT = 'moviepilot:system-update-menu'

/** 从后台更新快照中取出站点资源条目；主程序在线更新已删除，其他条目一律忽略。 */
export function resourceUpdateItem(status: SystemUpdateStatus | null | undefined): SystemUpdateItemStatus | null {
  return status?.updates?.find(item => item.type === 'resources') ?? null
}

const status = ref<SystemUpdateStatus | null>(null)
const checking = ref(false)
let pollingConsumers = 0
let pollingTimer: ReturnType<typeof setTimeout> | null = null
let checkRequest: Promise<SystemUpdateStatus> | null = null

/** 共享站点资源后台更新状态，避免更新提示和头像菜单各自维护过期快照。 */
export function useSystemUpdateStatus() {
  async function loadStatus() {
    try {
      status.value = await api.get<SystemUpdateStatus>('system/update/status', { feedback: 'silent' })
    } catch (error) {
      console.error('[SystemUpdate] 获取更新状态失败', error)
    }
    schedulePolling()
    return status.value
  }

  /** 写入接口返回的最新状态，并按下载阶段切换轮询频率。 */
  function setStatus(nextStatus: SystemUpdateStatus) {
    status.value = nextStatus
    schedulePolling()
  }

  /** 立即检查站点资源更新并合并并发请求，成功后写入共享状态。 */
  function checkStatus(): Promise<SystemUpdateStatus> {
    if (checkRequest) return checkRequest

    checking.value = true
    checkRequest = api
      .post<SystemUpdateStatus>('system/update/check', undefined, { feedback: 'silent' })
      .then(nextStatus => {
        setStatus(nextStatus)
        return nextStatus
      })
      .finally(() => {
        checking.value = false
        checkRequest = null
      })
    return checkRequest
  }

  function clearPollingTimer() {
    if (pollingTimer) clearTimeout(pollingTimer)
    pollingTimer = null
  }

  function schedulePolling() {
    clearPollingTimer()
    if (pollingConsumers <= 0) return
    const state = resourceUpdateItem(status.value)?.state
    const hasActiveDownload = state === 'downloading' || state === 'installing'
    pollingTimer = setTimeout(
      async () => {
        await loadStatus()
      },
      hasActiveDownload ? 3000 : 60000,
    )
  }

  function startPolling() {
    pollingConsumers += 1
    if (pollingConsumers === 1) {
      void loadStatus()
    }
  }

  function stopPolling() {
    pollingConsumers = Math.max(0, pollingConsumers - 1)
    if (pollingConsumers === 0) clearPollingTimer()
  }

  function requestMenuUpdate() {
    window.dispatchEvent(new CustomEvent(SYSTEM_UPDATE_MENU_EVENT))
  }

  return { status, checking, checkStatus, loadStatus, setStatus, startPolling, stopPolling, requestMenuUpdate }
}
