<script lang="ts" setup>
import { ensureRenderComplete, removeEl } from './@core/utils/dom'
import api from '@/api'
import { useAuthStore, useGlobalSettingsStore, useUserStore } from '@/stores'
import { checkAndEmitUnreadMessages } from '@/utils/badge'
import { globalLoadingStateManager } from '@/utils/loadingStateManager'
import PWAInstallPrompt from '@/components/pwa/PWAInstallPrompt.vue'
import GithubTokenPrompt from '@/components/github/GithubTokenPrompt.vue'
import SharedDialogHost from '@/components/dialog/SharedDialogHost.vue'
import NativeNavigationHost from '@/components/native/NativeNavigationHost.vue'
import { completeLaunchLoading } from '@/composables/useLaunchLoading'
import { usePWA } from '@/composables/usePWA'
import { useSystemColorScheme } from '@/composables/useSystemColorScheme'
import { configureApexChartsTheme } from '@/utils/apexCharts'
import { useGlobalOfflineStatus } from '@/composables/useOfflineStatus'
import { useServerConnectionProbe } from '@/composables/useServerConnectionProbe'
import { useWebPushNotifications, WEB_PUSH_PERMISSION_REQUEST_KEY } from '@/composables/useWebPushNotifications'
import { useSystemRestartStatus } from '@/composables/useSystemRestart'
import { loadMediaSources } from '@/composables/useMediaSources'
import { loadModuleCatalog } from '@/composables/useModuleCatalog'
import { loadStorageCatalog } from '@/composables/useStorageOptions'
import { useAppActivityLifecycle } from '@/composables/useAppActivityLifecycle'
const nativeTransportAvailable = typeof window !== 'undefined' && window.MoviePilotNative?.transportVersion === 1
const LAUNCH_MIN_VISIBLE_MS = 320
const LAUNCH_MAX_WAIT_MS = 1200
const LAUNCH_EXIT_DURATION_MS = 180

function getLaunchNow() {
  return globalThis.performance?.now?.() ?? Date.now()
}

const launchStartedAt = Number.parseFloat(document.documentElement.dataset.launchStartedAt || '') || getLaunchNow()

function getRemainingLaunchBudget() {
  return Math.max(0, LAUNCH_MAX_WAIT_MS - (getLaunchNow() - launchStartedAt))
}

async function waitForLaunchTask(task: Promise<unknown>, timeoutMs: number, label: string) {
  // 即使预算已耗尽，也接住后台任务拒绝，避免降级后产生未处理异常。
  const settledTask = task.catch(error => console.warn(`[Launch] ${label} failed`, error))
  if (timeoutMs <= 0) return
  let timer: number | undefined
  try {
    await Promise.race([
      settledTask,
      new Promise<void>(resolve => {
        timer = window.setTimeout(resolve, timeoutMs)
      }),
    ])
  } finally {
    if (timer !== undefined) window.clearTimeout(timer)
  }
}

async function waitForMinimumLaunchVisibility() {
  const remaining = LAUNCH_MIN_VISIBLE_MS - (getLaunchNow() - launchStartedAt)
  if (remaining > 0) {
    await new Promise<void>(resolve => window.setTimeout(resolve, remaining))
  }
}

// 跟随系统明暗，切换时同步 ApexCharts 的全局外观。
useSystemColorScheme(() => configureApexChartsTheme())

// 检查是否登录
const authStore = useAuthStore()
const userStore = useUserStore()
const isLogin = computed(() => authStore.token)
const { requestPermissionAndSync } = useWebPushNotifications(() =>
  authStore.token && userStore.superUser ? `${userStore.userID}:${authStore.token}` : null,
)
provide(WEB_PUSH_PERMISSION_REQUEST_KEY, requestPermissionAndSync)
const router = useRouter()
const { initializePWA } = usePWA()
const offlineStatus = useGlobalOfflineStatus()
const { isRestarting: isSystemRestarting } = useSystemRestartStatus()
const serverConnectionProbe = useServerConnectionProbe({
  isLoggedIn: isLogin,
  isRestarting: isSystemRestarting,
  offlineStatus,
  request: (path, config) => api.get(path, config),
})

// 全局设置store
const globalSettingsStore = useGlobalSettingsStore()

const { allowsDecorativeMotion, isSuspended: isRenderThrottled, state: appActivityState } = useAppActivityLifecycle()
let authenticatedStateTimer: number | null = null

/** 首路由完成导航后才释放启动屏，异常导航也要解除屏障。 */
const initialRouteReadyPromise = router.isReady().catch(error => {
  console.warn('[Launch] Initial route readiness failed', error)
})

watch(
  () => offlineStatus.connectionCheckRequestId.value,
  () => {
    if (isLogin.value) void serverConnectionProbe.probeServerConnection(true)
  },
)

watch(
  () => offlineStatus.connectionStatus.value,
  status => {
    if (status !== 'online') return
    serverConnectionProbe.resetAfterServerOnline()
  },
)

watch(
  () => offlineStatus.browserOnline.value,
  browserIsOnline => {
    if (!isLogin.value) return
    offlineStatus.requestConnectionCheck(browserIsOnline ? undefined : 'browser-offline')
  },
)

/** 页面重新可见、从缓存恢复或重新聚焦时，在连接异常时立即重新探测服务。 */
function handlePageVisibleConnectionCheck() {
  if (document.visibilityState === 'visible' && isLogin.value && !offlineStatus.isOnline.value) {
    offlineStatus.requestConnectionCheck()
  }
}

// 原生容器从后台回到前台时立即复核服务连接。
watch(appActivityState, (state, previousState) => {
  if (state !== 'active' || !nativeTransportAvailable || !isLogin.value) return
  if (previousState === 'passive' || previousState === 'suspended') offlineStatus.requestConnectionCheck()
})

// 初始化登录后的全局设置和用户设置状态。
async function initializeAuthenticatedState() {
  if (!isLogin.value) return

  // 登录态已确定时就按本地缓存提前注册并加载上次的助手形象，与下面的设置请求并行，
  // 不必等布局和 Agent 入口挂载。按需导入，未登录页面不加载这部分代码。
  import('@/stores/agentPet')
    .then(({ primeAgentPetFromCache }) => primeAgentPetFromCache())
    .catch(error => console.warn('[agent-pet] 提前加载形象失败', error))

  try {
    globalLoadingStateManager.setLoadingState('global-settings', true)
    await globalSettingsStore.initialize()
    await globalSettingsStore.loadUserSettings()
    await Promise.all([loadMediaSources(), loadModuleCatalog(), loadStorageCatalog()])
  } finally {
    globalLoadingStateManager.setLoadingState('global-settings', false)
  }
}

/** 等待首路由和首屏基础数据完成，再交接给已渲染的应用外壳。 */
async function waitForInitialContentReady() {
  const contentReady = (async () => {
    await initialRouteReadyPromise
    // 设置可在启动屏退场后继续完成，截止时间只约束对外壳交接的等待。
    await initializeAuthenticatedState().catch(error => {
      console.warn('[Launch] Authenticated state initialization failed', error)
    })
    await globalLoadingStateManager.waitForAllComplete(getRemainingLaunchBudget())
    await nextTick()
    await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))
  })()
  await waitForLaunchTask(contentReady, getRemainingLaunchBudget(), 'Initial content')
}

// 延迟初始化登录态数据，避开登录成功后的即时路由跳转窗口。
function scheduleAuthenticatedStateInitialization() {
  if (authenticatedStateTimer) {
    window.clearTimeout(authenticatedStateTimer)
  }

  // 登录后会立刻发生路由切换，稍后再拉取设置可避开导航中止请求。
  authenticatedStateTimer = window.setTimeout(() => {
    authenticatedStateTimer = null
    initializeAuthenticatedState()
  }, 150)
}

// 添加logo动画效果并延迟移除加载界面
async function animateAndRemoveLoader() {
  const loadingBg = document.querySelector('#loading-bg') as HTMLElement
  if (loadingBg) {
    // 只收掉启动内容，背景层保持实色直到节点被移除，避免底部 safe area 先透出页面内容。
    loadingBg.classList.add('loading-complete')
    await new Promise<void>(resolve => {
      window.setTimeout(() => {
        removeEl('#loading-bg')

        // 启动阶段的根节点锁定只在 loader 存在时生效，移除后恢复正常页面与弹窗布局。
        document.documentElement.removeAttribute('data-launch-loading')
        document.documentElement.style.removeProperty('overflow')
        document.body.style.removeProperty('overflow')
        completeLaunchLoading()
        resolve()
      }, LAUNCH_EXIT_DURATION_MS)
    })
  } else {
    completeLaunchLoading()
  }
}

// 检查PWA状态并移除加载界面
async function removeLoadingWithStateCheck() {
  try {
    // 设置各个组件的加载状态
    globalLoadingStateManager.setLoadingState('pwa-state', true)

    // 静默检查PWA状态恢复，但不能让恢复异常或慢请求挡住应用外壳。
    const pwaController = (
      window as Window & {
        /** 宿主可选的状态恢复钩子；启动预算到期后不阻塞外壳。 */
        pwaStateController?: { waitForStateRestore?: () => unknown }
      }
    ).pwaStateController
    if (pwaController?.waitForStateRestore) {
      const restoreState = pwaController.waitForStateRestore.bind(pwaController)
      await waitForLaunchTask(Promise.resolve().then(restoreState), getRemainingLaunchBudget(), 'PWA state restore')
    }
    globalLoadingStateManager.setLoadingState('pwa-state', false)

    // PWA/App 模式会影响布局和底部导航，必须在启动屏退场前稳定下来。
    await waitForLaunchTask(initializePWA(), getRemainingLaunchBudget(), 'PWA detection')

    // 首屏基础数据完成后再交接给应用外壳，避免先露出空白页面。
    await waitForInitialContentReady()

    // 快速缓存命中时至少保留短暂的稳定画面，避免 iOS 只闪过一帧。
    await waitForMinimumLaunchVisibility()

    // 移除加载界面
    await animateAndRemoveLoader()

    // 检查未读消息
    if (isLogin.value) {
      checkAndEmitUnreadMessages()
    }
  } catch (error) {
    console.warn('[Launch] State checks failed; revealing the application shell', error)
    globalLoadingStateManager.reset()
    await animateAndRemoveLoader()
  }
}

onMounted(async () => {
  // 移除URL中的时间戳参数
  const url = new URL(window.location.href)
  if (url.searchParams.has('_t')) {
    url.searchParams.delete('_t')
    const newUrl = url.pathname + url.search + url.hash
    window.history.replaceState(null, '', newUrl)
  }

  // 配置 ApexCharts
  configureApexChartsTheme()

  document.addEventListener('visibilitychange', handlePageVisibleConnectionCheck)
  window.addEventListener('pageshow', handlePageVisibleConnectionCheck)
  window.addEventListener('focus', handlePageVisibleConnectionCheck)

  // 使用优化后的加载界面移除逻辑
  ensureRenderComplete(() => {
    nextTick(removeLoadingWithStateCheck)
  })
  // 启动心跳
  if (isLogin.value) {
    serverConnectionProbe.startHeartbeat()
  }

  // 登录状态可能在当前单页会话中变化，这里按需补齐登录后初始化和心跳。
  watch(isLogin, loggedIn => {
    if (loggedIn) {
      serverConnectionProbe.startHeartbeat()
      scheduleAuthenticatedStateInitialization()
    } else {
      if (authenticatedStateTimer) {
        window.clearTimeout(authenticatedStateTimer)
        authenticatedStateTimer = null
      }
      serverConnectionProbe.stopHeartbeat()
      offlineStatus.markServerOnline()
    }
  })
})

onUnmounted(() => {
  if (authenticatedStateTimer) {
    window.clearTimeout(authenticatedStateTimer)
    authenticatedStateTimer = null
  }
  // 停止心跳
  serverConnectionProbe.stopHeartbeat()
  document.removeEventListener('visibilitychange', handlePageVisibleConnectionCheck)
  window.removeEventListener('pageshow', handlePageVisibleConnectionCheck)
  window.removeEventListener('focus', handlePageVisibleConnectionCheck)
})
</script>

<template>
  <div
    class="app-wrapper"
    :class="{
      'app-wrapper--decorative-motion-paused': !allowsDecorativeMotion,
      'app-wrapper--render-throttled': isRenderThrottled,
    }"
    :data-app-activity-state="appActivityState"
  >
    <!-- 页面内容 -->
    <VApp>
      <RouterView />
      <NativeNavigationHost v-if="nativeTransportAvailable" />
      <!-- 全局共享弹窗入口，列表与卡片按需在这里挂载业务弹窗。 -->
      <SharedDialogHost />
      <!-- 原生容器已安装为 App，无需再提示安装 PWA；桥接降级时也不展示。 -->
      <PWAInstallPrompt v-if="!nativeTransportAvailable" />
      <!-- GitHub Token 一次性设置提示 -->
      <GithubTokenPrompt />
    </VApp>
  </div>
</template>

<style lang="scss">
/* 全局样式 */
.app-wrapper {
  position: relative;
  inline-size: 100%;
  min-block-size: 100vh;
}

.app-wrapper--decorative-motion-paused {
  .login-logo,
  .login-logo-wrapper,
  .login-logo-wrapper::before,
  .login-title,
  .login-subtitle {
    animation-play-state: paused !important;
  }
}
</style>
