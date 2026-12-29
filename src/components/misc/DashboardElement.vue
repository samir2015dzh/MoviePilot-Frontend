<script setup lang="ts">
import { h, resolveComponent, type Component } from 'vue'
import { DashboardItem } from '@/api/types'
import DashboardRender from '@/components/render/DashboardRender.vue'
import { isNullOrEmptyObject } from '@/@core/utils'

// 内置仪表盘组件按需加载的单文件组件模块。
type DashboardComponentModule = { default: Component }
type DashboardComponentLoader = () => Promise<DashboardComponentModule>

const DashboardSkeleton = {
  // 创建无需模板编译的仪表板加载骨架。
  setup() {
    const SkeletonLoader = resolveComponent('VSkeletonLoader')

    // 用 render 函数避免 runtime-only Vue 为异步 loadingComponent 解析模板。
    return () => h(SkeletonLoader, { type: 'card' })
  },
}

const asyncDashboardOptions = {
  loadingComponent: DashboardSkeleton,
}

const builtInDashboardComponentLoaders: Record<string, DashboardComponentLoader> = {
  storage: () => import('@/views/dashboard/AnalyticsStorage.vue'),
  mediaStatistic: () => import('@/views/dashboard/AnalyticsMediaStatistic.vue'),
  weeklyOverview: () => import('@/views/dashboard/AnalyticsWeeklyOverview.vue'),
  scheduler: () => import('@/views/dashboard/AnalyticsScheduler.vue'),
  latest: () => import('@/views/dashboard/MediaServerLatest.vue'),
  recentImports: () => import('@/views/dashboard/DashboardRecentImports.vue'),
  quickActions: () => import('@/views/dashboard/DashboardQuickActions.vue'),
  systemInfo: () => import('@/views/dashboard/DashboardSystemInfo.vue'),
}

const builtInDashboardComponentPromises = new Map<string, Promise<DashboardComponentModule>>()

// 复用内置仪表盘组件加载 Promise，让页面层可以等待异步组件模块真正加载完成。
function loadBuiltInDashboardComponent(id: string) {
  const loader = builtInDashboardComponentLoaders[id]
  if (!loader) return Promise.resolve()

  let loadPromise = builtInDashboardComponentPromises.get(id)
  if (!loadPromise) {
    loadPromise = loader().catch(error => {
      builtInDashboardComponentPromises.delete(id)
      throw error
    })
    builtInDashboardComponentPromises.set(id, loadPromise)
  }

  return loadPromise
}

// 创建内置仪表盘异步组件，并与加载完成上报共享同一份加载 Promise。
function createAsyncDashboardComponent(id: string) {
  return defineAsyncComponent({
    loader: async () => {
      const module = await loadBuiltInDashboardComponent(id)
      if (!module) throw new Error(`未登记的内置仪表盘组件：${id}`)
      return module
    },
    ...asyncDashboardOptions,
  })
}

// 内置仪表盘按需加载，关闭的卡片不再挤进 dashboard 首屏 chunk。
const AnalyticsStorage = createAsyncDashboardComponent('storage')
const AnalyticsMediaStatistic = createAsyncDashboardComponent('mediaStatistic')
const AnalyticsWeeklyOverview = createAsyncDashboardComponent('weeklyOverview')
const AnalyticsScheduler = createAsyncDashboardComponent('scheduler')
const MediaServerLatest = createAsyncDashboardComponent('latest')
const DashboardRecentImports = createAsyncDashboardComponent('recentImports')
const DashboardQuickActions = createAsyncDashboardComponent('quickActions')
const DashboardSystemInfo = createAsyncDashboardComponent('systemInfo')

// 输入参数
const props = defineProps({
  // 仪表板配置
  config: Object as PropType<DashboardItem>,
  // 刷新状态
  refreshStatus: Boolean,
  // 是否允许刷新数据
  allowRefresh: {
    type: Boolean,
    default: true,
  },
})

const emit = defineEmits(['update:refreshStatus', 'loaded'])

// 当前仪表盘节点是否已经向页面层报告过加载完成。
const isDashboardElementLoaded = ref(false)

let isDashboardElementUnmounted = false
let dashboardLoadGeneration = 0

// 插件UI渲染模式，后端只会给 'vuetify'
const pluginRenderMode = computed(() => props.config?.render_mode || 'vuetify')

// 判断当前配置是否对应内置异步仪表盘组件。
function isBuiltInDashboardElement() {
  return !!props.config?.id && !!builtInDashboardComponentLoaders[props.config.id]
}

// 向页面层上报当前仪表盘节点已完成首次组件加载。
function emitDashboardElementLoaded() {
  if (isDashboardElementLoaded.value || isDashboardElementUnmounted) return

  isDashboardElementLoaded.value = true
  emit('loaded')
}

// 等待当前仪表盘节点的异步组件加载完成，静态渲染模式则等待一次 DOM 更新。
async function waitForDashboardElementLoaded(generation: number) {
  if (isDashboardElementLoaded.value) return

  try {
    if (isBuiltInDashboardElement() && props.config?.id) {
      await loadBuiltInDashboardComponent(props.config.id)
    }

    await nextTick()
  } catch (error) {
    console.error(error)
  } finally {
    if (generation === dashboardLoadGeneration) emitDashboardElementLoaded()
  }
}

watch(
  () => [props.config?.id, props.config?.key],
  () => void waitForDashboardElementLoaded(++dashboardLoadGeneration),
  { immediate: true },
)

onUnmounted(() => {
  isDashboardElementUnmounted = true
  // 组件卸载时禁用刷新状态
  emit('update:refreshStatus', false)
})
</script>
<template>
  <!-- 系统内置的仪表板 -->
  <AnalyticsStorage v-if="config?.id === 'storage'" />
  <AnalyticsMediaStatistic v-else-if="config?.id === 'mediaStatistic'" />
  <AnalyticsWeeklyOverview v-else-if="config?.id === 'weeklyOverview'" :allow-refresh="props.allowRefresh" />
  <AnalyticsScheduler v-else-if="config?.id === 'scheduler'" :allowRefresh="props.allowRefresh" />
  <MediaServerLatest v-else-if="config?.id === 'latest'" />
  <DashboardRecentImports v-else-if="config?.id === 'recentImports'" />
  <DashboardQuickActions v-else-if="config?.id === 'quickActions'" />
  <DashboardSystemInfo v-else-if="config?.id === 'systemInfo'" :allow-refresh="props.allowRefresh" />
  <!-- 插件仪表板 -->
  <template v-else-if="!isNullOrEmptyObject(props.config)">
    <template v-if="pluginRenderMode === 'vuetify'">
      <!-- 无边框 -->
      <div v-if="props.config?.attrs.border === false">
        <VCard>
          <VCardText class="p-0">
            <DashboardRender
              v-for="(item, index) in props.config?.elements"
              :key="index"
              :active="props.allowRefresh"
              :config="item"
            />
          </VCardText>
        </VCard>
      </div>
      <!-- 有边框 -->
      <VCard v-else>
        <VCardItem v-if="props.config?.attrs.border !== false">
          <VCardTitle>
            {{ props.config?.attrs?.title ?? props.config?.name }}
          </VCardTitle>
          <VCardSubtitle v-if="props.config?.attrs?.subtitle"> {{ props.config?.attrs?.subtitle }}</VCardSubtitle>
        </VCardItem>
        <VCardText>
          <DashboardRender
            v-for="(item, index) in props.config?.elements"
            :key="index"
            :active="props.allowRefresh"
            :config="item"
          />
        </VCardText>
      </VCard>
    </template>
    <!-- 未知模式或错误 -->
    <VCard v-else>
      <VCardText>无法渲染插件仪表盘部件: 未知渲染模式或配置错误</VCardText>
    </VCard>
  </template>
</template>
