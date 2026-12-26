<script setup lang="ts">
import api from '@/api'
import { fetchPlugins } from '@/api/plugin'
import type { MediaDataSource, Site, Plugin, Subscribe } from '@/api/types'
import { getNavMenus, getSettingTabs } from '@/router/i18n-menu'
import { NavMenu } from '@/@layouts/types'
import { useUserStore, useGlobalSettingsStore } from '@/stores'
import SearchSiteDialog from '@/components/dialog/SearchSiteDialog.vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { VDialog, VMenu } from 'vuetify/components'
import { buildUserPermissionContext, hasPermission, filterMenusByPermission } from '@/utils/permission'
import { useMediaSources } from '@/composables/useMediaSources'

// 显示器宽度
const display = useDisplay()

// 多语言支持
const { t } = useI18n()

// 定义 props，接收浮层状态。
const props = defineProps<{
  modelValue: boolean
}>()

// 路由
const router = useRouter()

// 用户 Store
const userStore = useUserStore()

// 全局设置 Store
const globalSettingsStore = useGlobalSettingsStore()

// 当前用户名
const userName = userStore.userName
const userPermissions = computed(() => buildUserPermissionContext(userStore.superUser, userStore.permissions))

// 权限检查
const hasSearchPermission = computed(() => {
  return hasPermission(userPermissions.value, 'search')
})

const hasSubscribePermission = computed(() => {
  return hasPermission(userPermissions.value, 'subscribe')
})

const hasManagePermission = computed(() => {
  return hasPermission(userPermissions.value, 'manage')
})

const hasAdminPermission = computed(() => {
  return hasPermission(userPermissions.value, 'admin')
})

// 所有订阅数据
const SubscribeItems = ref<Subscribe[]>([])

// 站点选择对话框
const chooseSiteDialog = ref(false)
const selectedSites = ref<number[]>([])
const allSites = ref<Site[]>([])

// 定义事件
const emit = defineEmits(['close', 'update:modelValue'])

// 对话框状态的本地计算属性
const dialog = computed({
  get: () => props.modelValue,
  set: val => emit('update:modelValue', val),
})

// 桌面使用锚定下拉，小屏继续使用原有搜索弹窗。
const searchOverlay = computed(() => (display.mdAndUp.value ? VMenu : VDialog))
const searchOverlayProps = computed(() =>
  display.mdAndUp.value
    ? {
        closeOnContentClick: false,
        location: 'bottom start' as const,
        offset: 8,
        scrollStrategy: 'reposition' as const,
      }
    : {
        fullscreen: true,
        maxWidth: '40rem',
        scrollable: true,
      },
)

// 搜索词
const searchWord = ref<string | null>(null)

type MediaSearchSource = MediaDataSource
type MediaSearchType = 'media' | 'collection' | 'person'

interface MediaSearchSourceOption {
  label: string
  name: string
  value: MediaSearchSource
}

interface MediaSearchAction {
  type: MediaSearchType
  icon: string
  title: string
  description: string
}

// 各类搜索的媒体数据源可多选，为空数组时由后端按“基础设置-媒体搜索数据源”全局配置执行。
const selectedMediaSearchSources = reactive<Record<MediaSearchType, MediaSearchSource[]>>({
  media: [],
  collection: [],
  person: [],
})

const { mediaSourceItems } = useMediaSources()
const mediaSources = mediaSourceItems(true)
/** 将来源目录项转换为搜索来源选项，保持展示名与请求值分离。 */
const mediaSearchSources = computed<MediaSearchSourceOption[]>(() =>
  mediaSources.value.map(source => ({
    label: source.title,
    name: source.title,
    value: source.value,
  })),
)

// 全局“媒体搜索数据源”配置（SEARCH_SOURCE），用于搜索框默认勾选，保证基础设置生效。
const configuredMediaSearchSources = computed((): MediaSearchSource[] => {
  const raw = globalSettingsStore.get('SEARCH_SOURCE')
  if (!raw) return []
  return String(raw)
    .split(',')
    .map(item => item.trim() as MediaSearchSource)
    .filter(Boolean)
})

// 标记用户是否已手动调整过来源，手动调整后不再被全局配置覆盖。
let sourcesTouched = false
// 标记是否为默认勾选初始化引起的变更，避免误判为用户操作。
let isInitializingSources = false

/**
 * 依据全局媒体搜索数据源配置初始化各类搜索的来源勾选；
 * 配置项不包含该类型可用来源时回退到该类型目录的首个来源。
 */
function initializeMediaSearchSources() {
  isInitializingSources = true
  try {
    ;(['media', 'collection', 'person'] as const).forEach(searchType => {
      const configured = configuredMediaSearchSources.value.filter(source =>
        mediaSearchSourceOptions.value[searchType].some(option => option.value === source),
      )
      const firstOption = mediaSearchSourceOptions.value[searchType][0]?.value
      selectedMediaSearchSources[searchType] = configured.length > 0 || !firstOption ? configured : [firstOption]
    })
  } finally {
    isInitializingSources = false
  }
}

// 全局配置异步加载完成后，若用户尚未手动调整，则按配置补充一次默认勾选。
watch(configuredMediaSearchSources, () => {
  if (!sourcesTouched) initializeMediaSearchSources()
})

// 用户手动改动来源后记录标记，后续全局配置再变化也不覆盖用户选择。
watch(
  selectedMediaSearchSources,
  () => {
    if (!isInitializingSources) sourcesTouched = true
  },
  { deep: true, flush: 'sync' },
)

// 按后端实际能力限定每类搜索可选的数据源。
const mediaSearchSourceOptions = computed<Record<MediaSearchType, MediaSearchSourceOption[]>>(() => {
  const personSources = new Set<MediaDataSource>(['themoviedb', 'douban'])
  return {
    media: mediaSearchSources.value,
    collection: mediaSearchSources.value.filter(source => source.value === 'themoviedb'),
    person: mediaSearchSources.value.filter(source => personSources.has(source.value)),
  }
})

// 来源目录也可能晚于组件装载完成；仅补齐尚未被用户修改的默认选择。
watch(
  mediaSearchSourceOptions,
  () => {
    if (!sourcesTouched) initializeMediaSearchSources()
  },
  { deep: true },
)

// 搜索项及其来源组共用同一份声明，避免显示能力与请求类型不一致。
const mediaSearchActions = computed(() => {
  return [
    {
      type: 'media',
      icon: 'mdi-movie-search',
      title: t('dialog.searchBar.filmTV'),
      description: t('resource.title'),
    },
    {
      type: 'collection',
      icon: 'mdi-movie-filter',
      title: t('dialog.searchBar.collections'),
      description: t('dialog.searchBar.collectionSearch'),
    },
    {
      type: 'person',
      icon: 'mdi-account-search',
      title: t('dialog.searchBar.people'),
      description: t('dialog.searchBar.actorSearch'),
    },
  ] satisfies MediaSearchAction[]
})

// 当前尺寸下可见的搜索输入框。
const searchWordInput = ref<HTMLInputElement | null>(null)

// 近期搜索词条
const recentSearches = ref<string[]>([])
const RECENT_SEARCHES_STORAGE_KEY = 'MP_RecentSearches'
const RECENT_SEARCHES_LIMIT = 5

/** 检测操作系统是否为 macOS。 */
function isMac() {
  return navigator.platform.toUpperCase().indexOf('MAC') >= 0
}

// 计算属性：根据操作系统显示不同的按键提示
const metaKey = computed(() => (isMac() ? '⌘+K' : 'Ctrl+K'))

/** 将近期搜索写入本地存储；隐私模式或配额异常时退化为仅内存。 */
function persistRecentSearches() {
  try {
    localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(recentSearches.value))
  } catch (error) {
    console.warn('[SearchBar] 无法持久化近期搜索记录', error)
  }
}

/** 将有效关键词保存到近期搜索记录。 */
function saveRecentSearches(keyword: string) {
  const normalized = keyword.trim()
  if (!normalized) return
  if (recentSearches.value.includes(normalized)) return
  recentSearches.value.unshift(normalized)
  if (recentSearches.value.length > RECENT_SEARCHES_LIMIT) {
    recentSearches.value = recentSearches.value.slice(0, RECENT_SEARCHES_LIMIT)
  }
  persistRecentSearches()
}

/** 删除单条近期搜索；由标签关闭按钮触发，不应同时回填关键词。 */
function removeRecentSearch(index: number) {
  if (index < 0 || index >= recentSearches.value.length) return
  recentSearches.value = recentSearches.value.filter((_, itemIndex) => itemIndex !== index)
  persistRecentSearches()
}

/** 点击标签主体回填关键词；点到内置关闭按钮时只删除，不回填。 */
function selectRecentSearch(word: string, event?: Event) {
  const target = event?.target as HTMLElement | null
  if (target?.closest('.v-chip__close')) return
  searchWord.value = word
}

/** 清空全部近期搜索并移除持久化记录。 */
function clearRecentSearches() {
  recentSearches.value = []
  try {
    localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY)
  } catch (error) {
    console.warn('[SearchBar] 无法清除近期搜索记录', error)
  }
}

/** 从本地存储加载并裁剪近期搜索记录；损坏数据不应导致弹窗崩溃。 */
function loadRecentSearches() {
  const recentSearchesStr = localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)
  if (!recentSearchesStr) return
  try {
    const parsed: unknown = JSON.parse(recentSearchesStr)
    if (!Array.isArray(parsed)) return
    recentSearches.value = parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, RECENT_SEARCHES_LIMIT)
  } catch (error) {
    console.warn('[SearchBar] 近期搜索记录解析失败，已忽略', error)
    recentSearches.value = []
  }
}

/** 获取可参与全局搜索的导航菜单和设置入口。 */
function getMenus(): NavMenu[] {
  const menus: NavMenu[] = []
  // 导航菜单
  getNavMenus(t).forEach(
    item =>
      item &&
      menus.push({
        title: item.full_title ?? item.title,
        icon: item.icon,
        to: item.to,
        header: item.header,
        admin: item.admin,
        permission: item.permission,
        feature: item.feature,
      }),
  )
  // 设置标签页
  getSettingTabs(t).forEach(
    item =>
      item &&
      menus.push({
        title: t('navItems.setting') + ' -> ' + item.title,
        icon: item.icon,
        to: `/setting?tab=${item.tab}`,
        header: '',
        admin: true,
        permission: 'admin',
        description: item.description,
      }),
  )

  return menus
}

/** 按权限和关键词匹配菜单，兼容暂无标题的入口。 */
const matchedMenuItems = computed(() => {
  if (!searchWord.value) return []
  const lowerWord = (searchWord.value as string).toLowerCase()
  const menuItems = getMenus()
  if (menuItems) {
    // 先根据用户权限过滤菜单
    const filteredMenus = filterMenusByPermission(menuItems, userPermissions.value)
    // 再根据搜索词过滤
    return filteredMenus.filter(
      item =>
        item.title?.toLowerCase().includes(lowerWord) ||
        (item.description && item.description.toLowerCase().includes(lowerWord)),
    )
  }
  return []
})

// 全部内置插件
const pluginItems = ref<Plugin[]>([])

/** 加载全部内置插件，供搜索结果匹配；没启用的点开后会询问是否启用。 */
async function loadPluginItems() {
  try {
    pluginItems.value = await fetchPlugins()
  } catch (error) {
    console.error(error)
  }
}

// 匹配的插件列表
const matchedPluginItems = computed(() => {
  if (!searchWord.value) return []
  if (!hasAdminPermission.value) return []
  const lowerWord = (searchWord.value as string).toLowerCase()
  return pluginItems.value.filter((item: Plugin) => {
    if (!item.plugin_name && !item.plugin_desc) return false
    return item.plugin_name?.toLowerCase().includes(lowerWord) || item.plugin_desc?.toLowerCase().includes(lowerWord)
  })
})

/** 加载订阅列表，供搜索结果匹配。 */
async function fetchSubscribes() {
  try {
    SubscribeItems.value = await api.get('subscribe/')
  } catch (error) {
    console.error(error)
  }
}

/** 从接口加载用户的站点搜索偏好。 */
const loadUserSitePreferences = async () => {
  try {
    const result = await api.get<{ value?: number[] }>('system/setting/public/IndexerSites')
    selectedSites.value = result.value ?? []
  } catch (err) {
    console.error(err)
  }
}

/** 查询所有启用站点，并初始化默认选择。 */
async function queryAllSites() {
  try {
    const data: Site[] = await api.get('site/')
    // 过滤站点，只有启用的站点才显示
    allSites.value = data.filter(item => item.is_active)
    const availableIds = new Set(allSites.value.map(site => site.id))
    selectedSites.value = selectedSites.value.filter(siteId => availableIds.has(siteId))
    // 如果没有选择任何站点并且有可用站点，才默认选择全部
    if (selectedSites.value.length === 0 && allSites.value.length > 0) {
      selectedSites.value = allSites.value.map((site: Site) => site.id)
    }
  } catch (error) {
    console.log(error)
  }
}

/** 打开站点资源搜索的站点选择对话框。 */
async function openSiteDialog() {
  await loadUserSitePreferences()
  await queryAllSites()
  chooseSiteDialog.value = true
}

/** 刷新站点选择列表。 */
async function reloadSearchSites() {
  await queryAllSites()
}

/** 匹配当前用户可见的订阅，跳过尚未补全标题的记录以免中断整个搜索列表渲染。 */
const matchedSubscribeItems = computed(() => {
  if (!searchWord.value) return []
  if (!hasSubscribePermission.value) return []
  const lowerWord = (searchWord.value as string).toLowerCase()
  return SubscribeItems.value.filter((item: Subscribe) => {
    return (
      (item.name?.toLowerCase().includes(lowerWord) && (userStore.superUser || userName === item.username)) || false
    )
  })
})

/** 确认站点选择后直接搜索。 */
function searchSites(sites: number[]) {
  chooseSiteDialog.value = false
  selectedSites.value = sites
  searchTorrent()
}

/** 使用当前关键词搜索站点资源。 */
function searchTorrent() {
  if (!searchWord.value || !hasSearchPermission.value) return
  // 记录搜索词
  saveRecentSearches(searchWord.value)
  // 跳转到搜索页面
  router.push({
    path: '/resource',
    query: {
      keyword: searchWord.value,
      area: 'title',
      sites: selectedSites.value.join(','),
    },
  })
  closeSearch()
}

/** 使用当前关键词搜索指定类型的媒体信息。 */
function searchMedia(searchType: MediaSearchType) {
  if (!searchWord.value || !hasSearchPermission.value) return
  saveRecentSearches(searchWord.value)
  const query: Record<string, string> = {
    title: searchWord.value,
    type: searchType,
  }
  // 多个来源以逗号分隔传给后端，未勾选任何来源时不传，由后端按全局配置搜索。
  const sources = selectedMediaSearchSources[searchType]
  if (sources.length > 0) query.media_source = sources.join(',')
  router.push({
    path: '/browse/media/search',
    query,
  })
  closeSearch()
}

/** 跳转到包含当前关键词的历史记录页。 */
function searchHistory() {
  if (!searchWord.value) return
  saveRecentSearches(searchWord.value)
  router.push({
    path: '/history',
    query: {
      search: searchWord.value,
    },
  })
  closeSearch()
}

/** 到插件页打开匹配的插件。 */
function showPlugin(pluginId: string) {
  router.push({
    path: `/plugins/`,
    query: {
      id: pluginId,
    },
  })
  closeSearch()
}

/** 跳转到匹配的功能菜单。 */
function goPage(to: string) {
  router.push(to)
  closeSearch()
}

/** 根据订阅类型跳转到对应订阅详情。 */
function goSubscribe(subscribe: Subscribe) {
  if (subscribe.type === '电影') {
    router.push({
      path: '/subscribe/movie',
      query: {
        id: subscribe.id,
      },
    })
  } else {
    router.push({
      path: '/subscribe/tv',
      query: {
        id: subscribe.id,
      },
    })
  }
  closeSearch()
}

/** 关闭搜索浮层并通知外层入口同步状态。 */
function closeSearch() {
  dialog.value = false
  emit('close')
}

/** 聚焦当前可见输入框，供快捷键入口复用。 */
function focusSearchInput() {
  searchWordInput.value?.focus()
}

watch(dialog, async isOpen => {
  if (!isOpen) return
  await nextTick()
  focusSearchInput()
})

defineExpose({ focusSearchInput })

onMounted(() => {
  // 搜索来源默认跟随全局媒体搜索数据源配置，保证基础设置生效
  initializeMediaSearchSources()
  // 根据权限加载不同的数据
  if (hasAdminPermission.value) {
    loadPluginItems()
  }
  if (hasSubscribePermission.value) {
    fetchSubscribes()
  }
  loadRecentSearches()
  if (hasSearchPermission.value) {
    loadUserSitePreferences()
    if (hasManagePermission.value) {
      queryAllSites()
    }
  }
})
</script>
<template>
  <component :is="searchOverlay" v-model="dialog" v-bind="searchOverlayProps">
    <template #activator="{ props: activatorProps }">
      <!-- 小屏入口保持图标形态，点击后打开全屏搜索弹窗。 -->
      <IconBtn
        v-if="!display.mdAndUp.value"
        v-bind="activatorProps"
        class="search-icon-trigger"
        :aria-label="t('dialog.searchBar.openSearch')"
      >
        <VIcon class="search-icon-trigger__icon" icon="mdi-magnify" />
      </IconBtn>

      <!-- 中屏及以上常驻搜索输入框，输入时直接在下方展示同一组选项。 -->
      <div v-else v-bind="activatorProps" class="search-desktop-activator">
        <div class="search-input-wrapper">
          <VIcon icon="mdi-magnify" size="22" class="search-input-icon" />
          <input
            ref="searchWordInput"
            v-model="searchWord"
            id="global-media-search"
            type="text"
            class="search-native-input"
            :aria-label="t('dialog.searchBar.searchPlaceholder')"
            :placeholder="t('dialog.searchBar.searchPlaceholder')"
            @keydown.enter="searchMedia('media')"
            @keydown.escape.stop="closeSearch"
          />
          <kbd class="search-shortcut-badge">{{ metaKey }}</kbd>
        </div>
      </div>
    </template>

    <VCard class="search-dialog" :class="{ 'search-dialog--dropdown': display.mdAndUp.value }">
      <!-- 弹窗模式保留原有搜索输入区。 -->
      <div v-if="!display.mdAndUp.value" class="search-header">
        <div class="search-input-wrapper">
          <VIcon icon="mdi-text" size="22" class="search-input-icon" />
          <input
            ref="searchWordInput"
            v-model="searchWord"
            id="global-media-search"
            type="text"
            class="search-native-input"
            :aria-label="t('dialog.searchBar.searchPlaceholder')"
            :placeholder="t('dialog.searchBar.searchPlaceholder')"
            @keydown.enter="searchMedia('media')"
            @keydown.escape.stop="closeSearch"
          />
          <VBtn icon size="small" variant="text" class="search-submit-btn" @click="searchMedia('media')">
            <VIcon icon="mdi-magnify" size="20" />
          </VBtn>
        </div>
      </div>

      <!-- 主内容区域 -->
      <div class="search-content">
        <!-- 有搜索词时显示搜索入口和匹配结果 -->
        <VList lines="two" v-if="searchWord" class="search-list pa-0 py-2">
          <!-- 媒体搜索入口 -->
          <template v-if="hasSearchPermission">
            <VListSubheader class="font-weight-medium text-uppercase px-4">
              {{ t('common.media') }}
            </VListSubheader>

            <VListItem
              v-for="action in mediaSearchActions"
              :key="action.type"
              density="comfortable"
              link
              class="search-result-item search-source-result-item mx-2 my-1"
              @click="searchMedia(action.type)"
            >
              <template #prepend>
                <div class="result-icon-wrapper">
                  <VIcon :icon="action.icon" size="small" color="medium-emphasis" />
                </div>
              </template>
              <VListItemTitle class="font-weight-medium text-body-2">
                {{ action.title }}
              </VListItemTitle>
              <VListItemSubtitle class="text-caption text-medium-emphasis">
                {{ t('common.search') }} <span class="primary-text font-weight-medium">{{ searchWord }}</span>
                {{ action.description }}
              </VListItemSubtitle>
              <div class="search-item-source-row">
                <VBtnToggle
                  v-model="selectedMediaSearchSources[action.type]"
                  class="search-item-source-toggle"
                  density="compact"
                  multiple
                  mandatory
                  role="group"
                  selected-class="media-source-button--active"
                  variant="text"
                  :aria-label="t('dialog.searchBar.mediaSourceFor', { type: action.title })"
                  @click.stop
                  @keydown.stop
                >
                  <VBtn
                    v-for="source in mediaSearchSourceOptions[action.type]"
                    :key="source.value"
                    class="media-source-button"
                    size="x-small"
                    :value="source.value"
                    :aria-label="t('dialog.searchBar.searchWithSource', { source: source.name })"
                    :title="t('dialog.searchBar.searchWithSource', { source: source.name })"
                  >
                    {{ source.label }}
                  </VBtn>
                </VBtnToggle>
              </div>
            </VListItem>
          </template>

          <VListItem
            v-if="hasManagePermission"
            density="comfortable"
            link
            @click="searchHistory"
            class="search-result-item mx-2 my-1"
          >
            <template #prepend>
              <div class="result-icon-wrapper">
                <VIcon icon="mdi-history" size="small" color="medium-emphasis" />
              </div>
            </template>
            <VListItemTitle class="font-weight-medium text-body-2">{{ t('navItems.history') }}</VListItemTitle>
            <VListItemSubtitle class="text-caption text-medium-emphasis">
              {{ t('common.search') }} <span class="primary-text font-weight-medium">{{ searchWord }}</span>
              {{ t('dialog.searchBar.historySearch') }}
            </VListItemSubtitle>
          </VListItem>

          <!-- 匹配的订阅 -->
          <template v-if="matchedSubscribeItems.length > 0">
            <VDivider class="mx-4 my-2 search-divider" />
            <VListSubheader class="font-weight-medium text-uppercase px-4">
              {{ t('dialog.searchBar.subscriptions') }}
            </VListSubheader>
            <VListItem
              v-for="subscribe in matchedSubscribeItems"
              :key="subscribe.id"
              density="comfortable"
              link
              @click="goSubscribe(subscribe)"
              class="search-result-item mx-2 my-1"
            >
              <template #prepend>
                <div class="result-icon-wrapper">
                  <VIcon
                    :icon="subscribe.type === '电影' ? 'mdi-movie-roll' : 'mdi-television-classic'"
                    size="small"
                    color="medium-emphasis"
                  />
                </div>
              </template>
              <VListItemTitle class="font-weight-medium text-body-2">
                {{ subscribe.name }}
                <span v-if="subscribe.season" class="text-caption">
                  {{ t('resource.season') }} {{ subscribe.season }}</span
                >
              </VListItemTitle>
              <VListItemSubtitle class="text-caption text-medium-emphasis">
                {{ subscribe.type }}
              </VListItemSubtitle>
            </VListItem>
          </template>

          <!-- 匹配的菜单/功能 -->
          <template v-if="matchedMenuItems.length > 0">
            <VDivider class="mx-4 my-2 search-divider" />
            <VListSubheader class="font-weight-medium text-uppercase px-4">
              {{ t('dialog.searchBar.functions') }}
            </VListSubheader>
            <VListItem
              v-for="menu in matchedMenuItems"
              :key="menu.title"
              density="comfortable"
              link
              @click="goPage(menu.to as string)"
              class="search-result-item mx-2 my-1"
            >
              <template #prepend>
                <div class="result-icon-wrapper">
                  <VIcon :icon="menu.icon as string" size="small" color="medium-emphasis" />
                </div>
              </template>
              <VListItemTitle class="font-weight-medium text-body-2">
                {{ menu.title }}
              </VListItemTitle>
              <VListItemSubtitle v-if="menu.description" class="text-caption text-medium-emphasis">
                {{ menu.description }}
              </VListItemSubtitle>
            </VListItem>
          </template>

          <!-- 匹配的插件 -->
          <template v-if="matchedPluginItems.length > 0">
            <VDivider class="mx-4 my-2 search-divider" />
            <VListSubheader class="font-weight-medium text-uppercase px-4">
              {{ t('dialog.searchBar.plugins') }}
            </VListSubheader>
            <VListItem
              v-for="plugin in matchedPluginItems"
              :key="plugin.id"
              density="comfortable"
              link
              @click="showPlugin(plugin.id ?? '')"
              class="search-result-item mx-2 my-1"
            >
              <template #prepend>
                <div class="result-icon-wrapper">
                  <VIcon icon="mdi-puzzle" size="small" color="medium-emphasis" />
                </div>
              </template>
              <VListItemTitle class="font-weight-medium text-body-2">
                {{ plugin.plugin_name }}
              </VListItemTitle>
              <VListItemSubtitle class="text-caption text-medium-emphasis">
                {{ plugin.plugin_desc }}
              </VListItemSubtitle>
            </VListItem>
          </template>

          <!-- 站点资源搜索 -->
          <template v-if="hasSearchPermission">
            <VDivider class="mx-4 my-2 search-divider" />
            <VListSubheader class="font-weight-medium text-uppercase px-4">
              {{ t('dialog.searchBar.siteResources') }}
            </VListSubheader>

            <VListItem density="comfortable" link @click="searchTorrent" class="search-result-item mx-2 my-1">
              <template #prepend>
                <div class="result-icon-wrapper">
                  <VIcon icon="mdi-file-search" size="small" color="medium-emphasis" />
                </div>
              </template>
              <VListItemTitle class="font-weight-medium text-body-2">{{
                t('dialog.searchBar.searchInSites')
              }}</VListItemTitle>
              <VListItemSubtitle class="text-caption text-medium-emphasis">
                {{ t('common.search') }} <span class="primary-text font-weight-medium">{{ searchWord }}</span>
                {{ t('dialog.searchBar.relatedResources') }}
              </VListItemSubtitle>
              <template #append>
                <VBtn
                  v-if="hasManagePermission"
                  size="x-small"
                  variant="tonal"
                  color="primary"
                  rounded="pill"
                  @click.stop="openSiteDialog"
                >
                  {{ t('dialog.searchBar.selectSites') }}
                </VBtn>
              </template>
            </VListItem>
          </template>
        </VList>

        <!-- 无搜索词时显示空状态 -->
        <div v-else class="search-empty-state">
          <!-- 有最近搜索 -->
          <div v-if="!searchWord && recentSearches.length > 0" class="recent-searches-section">
            <div class="recent-searches-header d-flex align-center justify-space-between mb-3">
              <span class="text-body-2 font-weight-medium text-medium-emphasis">
                {{ t('dialog.searchBar.recentSearches') }}
              </span>
              <VBtn
                variant="text"
                color="medium-emphasis"
                size="small"
                class="recent-searches-clear"
                @click.stop="clearRecentSearches"
              >
                <VIcon icon="mdi-delete-sweep-outline" size="16" start />
                {{ t('dialog.searchBar.clearRecentSearches') }}
              </VBtn>
            </div>
            <div class="d-flex flex-wrap gap-2">
              <VChip
                v-for="(word, index) in recentSearches"
                :key="`${word}-${index}`"
                variant="flat"
                color="primary"
                size="small"
                closable
                :close-label="t('dialog.searchBar.removeRecentSearch', { keyword: word })"
                @click="selectRecentSearch(word, $event)"
                @click:close="removeRecentSearch(index)"
              >
                <VIcon start size="x-small">mdi-history</VIcon>
                {{ word }}
              </VChip>
            </div>
          </div>

          <!-- 空状态提示 -->
          <div v-else class="empty-hint pt-3">
            <span class="text-body-1 text-medium-emphasis">{{ t('dialog.searchBar.emptySearchHint') }}</span>
          </div>
        </div>
      </div>

      <!-- 弹窗形态保留底部关闭按钮，桌面下拉不显示页脚。 -->
      <div v-if="!display.mdAndUp.value" class="search-footer-mobile">
        <VBtn icon variant="tonal" @click="closeSearch">
          <VIcon icon="mdi-close" size="20" />
        </VBtn>
      </div>
    </VCard>
  </component>

  <!-- 站点选择对话框 -->
  <SearchSiteDialog
    v-if="chooseSiteDialog"
    v-model="chooseSiteDialog"
    :sites="allSites"
    :selected="selectedSites"
    @search="searchSites"
    @close="chooseSiteDialog = false"
    @reload="reloadSearchSites"
  />
</template>

<style scoped>
/* stylelint-disable no-descending-specificity */

.search-dialog {
  display: flex;
  overflow: hidden;
  flex-direction: column;
}

.search-dialog--dropdown {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  inline-size: min(32rem, calc(100vw - 2rem));
  max-block-size: min(72vh, 42rem);
}

.search-desktop-activator {
  flex: 0 1 22rem;
  inline-size: clamp(15rem, 32vw, 22rem);
  max-inline-size: calc(100vw - 10rem);
}

.search-desktop-activator .search-input-wrapper {
  block-size: 42px;
  padding-inline: 14px 8px;
}

.search-icon-trigger {
  flex: 0 0 auto;
}

.search-icon-trigger__icon {
  transform: scaleX(-1);
}

/* 搜索头部区域 */
.search-header {
  padding-block: 16px 12px;
  padding-inline: 16px;
}

/* 搜索输入框容器 */
.search-input-wrapper {
  display: flex;
  align-items: center;
  border-radius: var(--app-search-input-radius);
  background-color: var(--app-search-input-background);
  block-size: 48px;
  padding-inline: 14px 6px;
  transition:
    border-color 0.2s ease,
    border-radius 0.2s ease,
    box-shadow 0.2s ease;
}

.search-input-wrapper:focus-within {
  border-color: rgb(var(--v-theme-primary));
}

.search-input-icon {
  flex-shrink: 0;
  color: rgba(var(--v-theme-on-surface), 0.45);
  margin-inline-end: 10px;
}

.search-native-input {
  flex: 1;
  border: none;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.87);
  font-size: 15px;
  line-height: 1.5;
  min-inline-size: 0;
  outline: none;
}

.search-native-input::placeholder {
  color: rgba(var(--v-theme-on-surface), 0.38);
}

.search-submit-btn {
  flex-shrink: 0;
  border-radius: 50% !important;
  background-color: rgba(var(--v-theme-on-surface), 0.06) !important;
  block-size: 36px !important;
  color: rgba(var(--v-theme-on-surface), 0.6) !important;
  inline-size: 36px !important;
  transition: background-color 0.2s ease;
}

.search-submit-btn:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.12) !important;
}

.search-shortcut-badge {
  flex-shrink: 0;
  margin-inline-start: 10px;
  white-space: nowrap;
}

/* 主内容区域 */
.search-content {
  max-block-size: 600px;
  min-block-size: 150px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
}

.search-dialog--dropdown .search-content {
  max-block-size: min(58vh, 34rem);
}

.search-list {
  background: transparent !important;
}

.search-item-source-row {
  display: flex;
  overflow: hidden;
  align-items: center;
  block-size: 0;
  inline-size: 100%;
  margin-block-start: 0;
  min-inline-size: 0;
  transition:
    block-size 0.15s ease,
    margin-block-start 0.15s ease;
}

.search-source-result-item:hover .search-item-source-row,
.search-source-result-item:focus-within .search-item-source-row {
  block-size: 28px;
  margin-block-start: 6px;
}

.search-item-source-toggle {
  overflow: auto hidden;
  border: var(--app-grouped-list-border);
  border-radius: var(--app-control-radius);
  background: var(--app-grouped-list-background);
  block-size: 28px;
  max-inline-size: 100%;
  opacity: 0;
  pointer-events: none;
  transform: scale(0.98);
  transform-origin: center left;
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.search-source-result-item:hover .search-item-source-toggle,
.search-source-result-item:focus-within .search-item-source-toggle {
  opacity: 1;
  pointer-events: auto;
  transform: scale(1);
}

.media-source-button {
  block-size: 100% !important;
  color: rgba(var(--v-theme-on-surface), 0.72) !important;
  font-size: 0.6875rem;
  letter-spacing: 0;
  min-inline-size: 0 !important;
  padding-inline: 7px !important;
  white-space: nowrap;
}

.media-source-button:hover {
  background: var(--app-grouped-list-hover-background) !important;
}

.media-source-button--active {
  background: var(--app-grouped-list-active-background) !important;
  border-radius: var(--app-control-radius) !important;
  color: var(--mp-primary-fg) !important;
}

.search-result-item {
  margin-block-end: 2px;
  transition: background-color 0.15s ease;
}

.search-result-item:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.04);
}

@media (hover: none) {
  .search-item-source-row {
    block-size: 28px;
    margin-block-start: 6px;
  }

  .search-item-source-toggle {
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }
}

.result-icon-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background-color: rgba(var(--v-theme-surface-variant), 0.1);
  block-size: 32px;
  inline-size: 32px;
  margin-inline-end: 12px;
}

.search-divider {
  opacity: 0.08;
}

.primary-text {
  color: var(--mp-primary-fg);
}

/* 空状态 */
.search-empty-state {
  display: flex;
  align-items: start;
  justify-content: center;
  min-block-size: 150px;
  padding-block: 0;
  padding-inline: 1.5rem;
}

.recent-searches-section {
  inline-size: 100%;
  padding-block-start: 1rem;
}

.empty-hint {
  text-align: center;
}

kbd {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.15);
  border-radius: 5px;
  background-color: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  padding-block: 3px;
  padding-inline: 6px;
}

/* 移动端底部关闭图标 */
.search-footer-mobile {
  display: flex;
  justify-content: center;
  margin-block-start: auto;
  padding-block: 12px;
  padding-block-end: calc(12px + env(safe-area-inset-bottom));
}

/* 响应式 */
@media (width <= 600px) {
  .search-header {
    padding-block: 12px 10px;
    padding-inline: 12px;
  }

  .search-input-wrapper {
    block-size: 44px;
    padding-inline: 12px 4px;
  }

  .search-native-input {
    font-size: 14px;
  }
}
</style>
