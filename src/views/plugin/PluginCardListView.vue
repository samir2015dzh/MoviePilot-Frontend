<script lang="ts" setup>
import { useToast } from 'vue-toastification'
import api from '@/api'
import { getApiBusinessErrorMessage } from '@/api/client'
import { fetchPlugins, setPluginEnabled } from '@/api/plugin'
import type { Plugin, PluginCardAction } from '@/api/types'
import NoDataFound from '@/components/states/NoDataFound.vue'
import { getPluginTabs } from '@/router/i18n-menu'
import { useDynamicButton } from '@/composables/useDynamicButton'
import { useI18n } from 'vue-i18n'
import PluginCard from '@/components/cards/PluginCard.vue'
import ProgressiveCardGrid from '@/components/misc/ProgressiveCardGrid.vue'
import { usePWA } from '@/composables/usePWA'
import { useDynamicHeaderTab } from '@/composables/useDynamicHeaderTab'
import { useKeepAliveRefresh, type KeepAliveRefreshContext } from '@/composables/useKeepAliveRefresh'
import { openSharedDialog } from '@/composables/useSharedDialog'
import { usePluginRuntimeStore, usePluginSidebarNavStore, useUserStore } from '@/stores'
import { buildUserPermissionContext, hasPermission } from '@/utils/permission'

// 国际化
const { t } = useI18n()

const route = useRoute()
const userStore = useUserStore()
const pluginRuntimeStore = usePluginRuntimeStore()
const pluginSidebarNavStore = usePluginSidebarNavStore()

/**
 * 用户保存的插件展示顺序（user/config/PluginOrder）。
 *
 * 插件文件夹删除前这里还会混存 type 为 folder 的文件夹项；读取时丢弃，保存时只写插件项。
 */
interface PluginOrderItem {
  id: string
  type: 'plugin'
  order: number
}

/** 能看到全部内置插件的用户认证等级，低于它时后端不列出没启用过的高等级插件。 */
const FULL_LIST_LEVEL = 2

// 拖拽排序和搜索只在对应操作中需要，延迟到真正使用时加载。
const Draggable = defineAsyncComponent(() => import('vuedraggable').then(module => module.default))
const PluginSearchDialog = defineAsyncComponent(() => import('@/components/dialog/PluginSearchDialog.vue'))

// APP
// PWA模式检测
const { appMode } = usePWA()

const sortMode = ref(false)

// 使用动态标签页
const { registerHeaderTab } = useDynamicHeaderTab()

// 注册动态标签页（在setup顶层立即执行）；只有一个标签，不恢复旧版保存过的标签状态
registerHeaderTab({
  items: computed(() => getPluginTabs(t)),
  modelValue: ref(getPluginTabs(t)[0].tab),
  enableStateRestore: false,
  appendButtons: [
    {
      icon: 'mdi-filter-multiple-outline',
      variant: 'text',
      color: computed(() => (hasFilter.value ? 'primary' : 'gray')),
      class: 'settings-icon-button',
      dataAttr: 'plugin-filter-btn',
      permission: 'admin',
      action: () => {
        filterMenu.value = true
      },
    },
    {
      icon: 'mdi-sort-variant',
      variant: 'text',
      color: computed(() => (sortMode.value ? 'warning' : 'gray')),
      class: 'settings-icon-button',
      permission: 'admin',
      action: () => {
        sortMode.value = !sortMode.value
      },
    },
  ],
})

function normalizeRoutePluginId(value: unknown) {
  return typeof value === 'string' && value ? value : undefined
}

// 插件ID参数
const pluginId = ref<string | undefined>(normalizeRoutePluginId(route.query.id))

// 插件顺序配置
const orderConfig = ref<PluginOrderItem[]>([])

// 全部内置插件
const dataList = ref<Plugin[]>([])

const pluginNames = computed(() => dataList.value.map(item => item.plugin_name))

// 是否刷新过
const isRefreshed = ref(false)

// 首次列表失败与真实空数组必须保持为不同状态，便于用户原地重试。
const loadError = ref(false)

// 正在启用或停用的插件
const switchingPluginIds = ref(new Set<string>())
const isPluginPageActive = ref(false)
const appliedRuntimeReconciliation = ref(0)

// 最近一次列表请求；被它取代的旧请求不写入结果，改为等它完成。
let currentLoad: Promise<boolean> | undefined

// 搜索关键字
const keyword = ref('')

// 每一个插件的动作标识
const pluginActions = ref<Record<string, PluginCardAction | undefined>>({})

// 提示框
const $toast = useToast()

let searchDialogController: ReturnType<typeof openSharedDialog> | null = null

// 名称过滤条件
const nameFilter = ref<string | null>(null)

// 只看运行中的插件
const runningFilter = ref(false)

const hasFilter = computed(() => Boolean(nameFilter.value) || runningFilter.value)

// 过滤菜单
const filterMenu = ref(false)

// 切换只看运行中的插件并关闭过滤菜单。
function toggleRunningFilter() {
  runningFilter.value = !runningFilter.value
  filterMenu.value = false
}

// 提交关键字过滤并关闭过滤菜单。
function submitNameFilter(event: KeyboardEvent) {
  if (event.isComposing) return
  filterMenu.value = false
}

/** 清除过滤条件，保证要定位的插件一定在列表里。 */
function clearFilters() {
  nameFilter.value = null
  runningFilter.value = false
}

// 过滤后的插件列表
const filteredDataList = computed(() => {
  const name = nameFilter.value?.toLowerCase()
  return dataList.value.filter(
    item => (!name || item.plugin_name?.toLowerCase().includes(name)) && (!runningFilter.value || item.state),
  )
})

// 插件 ID → 用户保存的展示顺序
const orderValueMap = computed(() => {
  const map = new Map<string, number>()

  orderConfig.value.forEach((item, index) => {
    map.set(item.id, item.order ?? index)
  })

  return map
})

const scrollToIndex = computed(() => {
  if (sortMode.value || !pluginId.value) return undefined

  const targetIndex = sortablePluginList.value.findIndex(plugin => plugin.id === pluginId.value)

  return targetIndex >= 0 ? targetIndex : undefined
})

// 按用户顺序展示的插件（排序模式下即拖拽列表）
const sortablePluginList = ref<Plugin[]>([])

// 是否正在拖拽排序中
const isDraggingSortMode = ref(false)

// 按保存的顺序重建插件列表；未配置顺序的插件排在后面并保持后端给出的相对顺序
function updateSortablePluginList() {
  if (isDraggingSortMode.value) return // 拖拽排序时跳过更新

  sortablePluginList.value = [...filteredDataList.value].sort(
    (a, b) =>
      (orderValueMap.value.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (orderValueMap.value.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  )
}

// 监听相关数据变化，更新排序列表
watch([filteredDataList, orderConfig], updateSortablePluginList, { immediate: true })

// 加载插件顺序
async function loadPluginOrderConfig() {
  try {
    const response = await api.get<{ value?: Array<string | Partial<{ id: string; type: string; order: number }>> }>(
      '/user/config/PluginOrder',
    )
    if (response?.value) {
      const serverData = response.value
      // 兼容服务端的旧格式（插件 ID 数组）和新格式（带类型的顺序项）
      if (serverData.length > 0 && typeof serverData[0] === 'object' && serverData[0] && 'type' in serverData[0]) {
        orderConfig.value = serverData.flatMap((item, index) => {
          if (typeof item !== 'object' || !item) return []
          // 已删除的插件文件夹留下的 folder 项直接丢弃，原文件夹内插件按各自顺序平铺。
          if (item.type === 'folder' || !item.id) return []
          return [{ id: item.id, type: 'plugin' as const, order: item.order ?? index }]
        })
      } else {
        // 旧格式，转换为新格式
        orderConfig.value = serverData.map((item, index) => ({
          id: typeof item === 'string' ? item : item.id || '',
          type: 'plugin',
          order: index,
        }))
      }
    }
  } catch (error) {
    console.error('Failed to load plugin order config:', error)
    orderConfig.value = []
  }
}

/** 保存插件顺序，业务失败与 HTTP 失败使用同一回滚路径。 */
async function savePluginOrderConfig(items: PluginOrderItem[]) {
  await api.post('/user/config/PluginOrder', items, { feedback: 'silent' })
}

// 记录拖拽开始，拖拽期间不按数据变化重建列表
function onSortStart() {
  isDraggingSortMode.value = true
}

// 保存拖拽后的插件顺序
async function saveSortOrder() {
  const previousOrder = orderConfig.value

  try {
    // 过滤时只拖动了看得见的插件，其余插件按原有顺序接在后面
    const visible = sortablePluginList.value.map(plugin => plugin.id)
    const hidden = dataList.value
      .map(plugin => plugin.id)
      .filter(id => !visible.includes(id))
      .sort(
        (a, b) =>
          (orderValueMap.value.get(a) ?? Number.MAX_SAFE_INTEGER) -
          (orderValueMap.value.get(b) ?? Number.MAX_SAFE_INTEGER),
      )
    const newOrder: PluginOrderItem[] = [...visible, ...hidden].map((id, order) => ({ id, type: 'plugin', order }))
    orderConfig.value = newOrder

    // 保存到服务端
    await savePluginOrderConfig(newOrder)
  } catch (error) {
    console.error(error)
    orderConfig.value = previousOrder
    $toast.error(t('plugin.operationFailed'))
  } finally {
    // 清除拖拽标志
    isDraggingSortMode.value = false

    // 在清除拖拽标志后更新列表显示
    updateSortablePluginList()
  }
}

/** 启用或停用插件；启用后插件自己的开关还没打开时，直接打开设置让用户继续。 */
async function togglePlugin(item: Plugin, enabled: boolean) {
  if (switchingPluginIds.value.has(item.id)) return

  const name = item.plugin_name
  switchingPluginIds.value = new Set([...switchingPluginIds.value, item.id])
  try {
    await setPluginEnabled(item.id, enabled)
    const refreshed = await loadPlugins({ silent: true })
    const latest = refreshed && enabled ? dataList.value.find(plugin => plugin.id === item.id) : undefined
    // 启用了但没能加载时后端也返回成功，原因显示在卡片上。
    if (latest && latest.runtime_status !== 'active') $toast.warning(t('plugin.enabledNotLoaded', { name }))
    else $toast.success(t(enabled ? 'plugin.enableSuccess' : 'plugin.disableSuccess', { name }))
    if (latest?.runtime_status === 'active' && !latest.state) pluginActions.value[item.id] = 'settings'
    void pluginRuntimeStore.refreshNow()
    void pluginSidebarNavStore.ensureSidebarNav(true)
  } catch (error) {
    console.error(error)
    $toast.error(
      t(enabled ? 'plugin.enableFailed' : 'plugin.disableFailed', {
        name,
        message: getApiBusinessErrorMessage(error) || t('common.serverConnectionFailed'),
      }),
    )
    void loadPlugins({ silent: true })
  } finally {
    const pending = new Set(switchingPluginIds.value)
    pending.delete(item.id)
    switchingPluginIds.value = pending
  }
}

// 打开插件搜索结果
function openPlugin(item: Plugin) {
  clearFilters()
  pluginId.value = item.id
  pluginActions.value[item.id] = 'detail'
  closeSearchDialog()
}

// 关闭插件搜索窗口
function closeSearchDialog() {
  searchDialogController?.close()
  searchDialogController = null
}

// 搜索匹配的插件
const searchedPlugins = computed(() => {
  const normalizedKeyword = keyword.value.toLowerCase()
  return dataList.value.filter(
    item =>
      !normalizedKeyword ||
      item.plugin_name?.toLowerCase().includes(normalizedKeyword) ||
      item.plugin_desc?.toLowerCase().includes(normalizedKeyword),
  )
})

/** 获取插件列表，返回是否取得了最新数据。 */
function loadPlugins(context: KeepAliveRefreshContext = {}): Promise<boolean> {
  if (!context.silent || !isRefreshed.value) {
    loadError.value = false
  }

  const load: Promise<boolean> = fetchPlugins().then(
    plugins => {
      if (load !== currentLoad) return currentLoad ?? false

      dataList.value = plugins
      isRefreshed.value = true
      loadError.value = false
      return true
    },
    error => {
      console.error(error)
      if (load !== currentLoad) return currentLoad ?? false

      if (!isRefreshed.value) loadError.value = true
      return false
    },
  )
  currentLoad = load
  return load
}

/** 页面不可见时发生的运行态变化延后应用，回到页面后再补一次快照。 */
async function reconcileRuntime(): Promise<void> {
  const reconciliation = pluginRuntimeStore.reconciliation
  if (reconciliation <= appliedRuntimeReconciliation.value) return

  const refreshed = await loadPlugins({ silent: true })
  if (refreshed && reconciliation === pluginRuntimeStore.reconciliation) {
    appliedRuntimeReconciliation.value = reconciliation
  }
}

/** 响应全局入口的目标插件参数，并复用卡片既有的详情打开契约。 */
async function revealRoutePlugin() {
  const targetPluginId = pluginId.value
  if (!targetPluginId) return

  clearFilters()
  await nextTick()

  const plugin = dataList.value.find(item => item.id === targetPluginId)
  if (plugin) plugin.page_open = true
}

async function refreshPage(context: KeepAliveRefreshContext = {}) {
  if (sortMode.value || isDraggingSortMode.value) return

  await loadPlugins(context)
}

onMounted(async () => {
  isPluginPageActive.value = true
  await loadPluginOrderConfig()
  await loadPlugins()
  // 全局入口带目标插件进入时，列表和运行时状态就绪即打开。
  await pluginRuntimeStore.refresh()
  await revealRoutePlugin()
})

useKeepAliveRefresh(refreshPage)

watch(
  () => route.query.id,
  async value => {
    pluginId.value = normalizeRoutePluginId(value)
    if (isPluginPageActive.value) await revealRoutePlugin()
  },
)

watch(
  () => pluginRuntimeStore.reconciliation,
  () => {
    if (isPluginPageActive.value && !document.hidden) void reconcileRuntime()
  },
)

onActivated(() => {
  isPluginPageActive.value = true
  if (!document.hidden) void reconcileRuntime()
})

onDeactivated(() => {
  isPluginPageActive.value = false
})

onUnmounted(() => {
  isPluginPageActive.value = false
  searchDialogController?.close()
})

function openPluginSearchDialog() {
  searchDialogController = openSharedDialog(
    PluginSearchDialog,
    {
      keyword: keyword.value,
      plugins: searchedPlugins.value,
    },
    {
      'open-plugin': openPlugin,
      'update:keyword': (value: string) => {
        keyword.value = value
        searchDialogController?.updateProps({ keyword: value, plugins: searchedPlugins.value })
      },
    },
    { closeOn: ['close'] },
  )
}

const canAdmin = computed(() =>
  hasPermission(buildUserPermissionContext(userStore.superUser, userStore.permissions), 'admin'),
)

useDynamicButton({
  icon: 'mdi-magnify',
  onClick: openPluginSearchDialog,
  permission: 'admin',
  show: computed(() => appMode.value && isRefreshed.value),
})
</script>

<template>
  <div
    class="plugin-card-list-view"
    :class="{
      'plugin-card-list-view--fab-clearance': !appMode,
      'plugin-card-list-view--app-shell': appMode,
    }"
  >
    <!-- 插件过滤下拉菜单 -->
    <Teleport to="body" v-if="filterMenu">
      <VMenu
        v-model="filterMenu"
        :close-on-content-click="false"
        :activator="'[data-menu-activator=plugin-filter-btn]'"
        location="bottom end"
      >
        <VCard min-width="220">
          <!-- 名称搜索 -->
          <div class="pa-3">
            <VCombobox
              v-model="nameFilter"
              :items="pluginNames"
              :placeholder="t('plugin.name')"
              prepend-inner-icon="mdi-magnify"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              @keyup.enter="submitNameFilter"
            />
          </div>
          <VDivider class="mt-2" />
          <!-- 快捷筛选 -->
          <VList density="compact" class="px-2 py-1">
            <VListSubheader>{{ t('common.filter') }}</VListSubheader>
            <VListItem :active="runningFilter" @click="toggleRunningFilter" density="compact">
              <template #prepend>
                <VIcon icon="mdi-play-circle" color="success" size="small" />
              </template>
              <VListItemTitle>{{ t('plugin.running') }}</VListItemTitle>
              <template #append>
                <VIcon v-if="runningFilter" icon="mdi-check" color="primary" size="small" />
              </template>
            </VListItem>
          </VList>
        </VCard>
      </VMenu>
    </Teleport>

    <div class="px-2">
      <VPageContentTitle v-if="nameFilter" :title="t('plugin.filter', { name: nameFilter })" />
      <LoadingBanner v-if="!isRefreshed && !loadError" class="mt-12" />
      <NoDataFound
        v-if="loadError && !isRefreshed"
        error-code="500"
        :error-title="t('common.serverConnectionFailed')"
        :error-description="t('common.troubleshooting')"
      >
        <template #button>
          <VBtn color="primary" variant="tonal" @click="loadPlugins()">
            {{ t('common.retry') }}
          </VBtn>
        </template>
      </NoDataFound>
      <VAlert v-if="sortMode" color="warning" variant="tonal" class="mb-4 py-0 app-surface-static">
        <div class="d-flex flex-wrap align-center justify-space-between gap-2 py-5">
          <span>{{ t('common.sortModeHint') }}</span>
          <VBtn variant="tonal" color="error" @click="sortMode = false">
            {{ t('common.exit') }}
          </VBtn>
        </div>
      </VAlert>

      <!-- 插件网格 -->
      <div v-if="sortablePluginList.length > 0 && isRefreshed">
        <Draggable
          v-if="sortMode"
          v-model="sortablePluginList"
          @end="saveSortOrder"
          @start="onSortStart"
          item-key="id"
          tag="div"
          class="grid gap-4 grid-plugin-card"
          group="plugins"
        >
          <template #item="{ element }">
            <div class="plugin-sort-item h-full" :data-plugin-id="element.id">
              <PluginCard :plugin="element" :sortable="true" />
            </div>
          </template>
        </Draggable>
        <ProgressiveCardGrid
          v-else
          :items="sortablePluginList"
          :get-item-key="item => item.id"
          :min-item-width="264"
          :estimated-item-height="156"
          :scroll-to-index="scrollToIndex"
        >
          <template #default="{ item }">
            <PluginCard
              :plugin="item"
              :action="pluginActions[item.id]"
              :switching="switchingPluginIds.has(item.id)"
              @save="loadPlugins({ silent: true })"
              @toggle-enabled="enabled => togglePlugin(item, enabled)"
              @action-done="pluginActions[item.id] = undefined"
            />
          </template>
        </ProgressiveCardGrid>
      </div>

      <NoDataFound
        v-if="filteredDataList.length === 0 && isRefreshed"
        error-code="404"
        :error-title="t('common.noData')"
        :error-description="hasFilter ? t('plugin.noMatchingContent') : t('plugin.noPlugins')"
      />

      <p
        v-if="isRefreshed && !hasFilter && !sortMode && userStore.level < FULL_LIST_LEVEL"
        class="mt-4 text-center text-body-2 text-medium-emphasis"
      >
        {{ t('plugin.authForMore') }}
      </p>
    </div>
  </div>

  <!-- 插件搜索图标 -->
  <Teleport to="body" v-if="route.path === '/plugins'">
    <div v-if="isRefreshed && !appMode && canAdmin" class="compact-fab-stack">
      <VFab
        icon="mdi-magnify"
        color="primary"
        appear
        class="compact-fab compact-fab--primary"
        @click="openPluginSearchDialog"
      />
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
/* stylelint-disable selector-pseudo-class-no-unknown */

// 网页端末尾预留悬浮操作按钮避让高度，PWA 壳已由外层容器处理底部导航安全区，仅补轻量呼吸间距。
.plugin-card-list-view--fab-clearance {
  padding-block-end: var(--mp-bottom-clearance, var(--app-fab-clearance, 5.5rem));
}

.plugin-card-list-view--app-shell,
:global(.layout-wrapper.layout-app-shell) .plugin-card-list-view--fab-clearance {
  padding-block-end: 1rem;
}

// 排序模式下 SortableJS 给被拖拽项加的状态类，保持拖拽边界清晰。
.plugin-sort-item {
  &.sortable-chosen {
    opacity: 0.5;
  }

  &.sortable-ghost {
    border: 2px dashed #2196f3;
    border-radius: var(--app-surface-radius);
    background: rgba(33, 150, 243, 10%);
    opacity: 0.3;
  }
}
</style>
