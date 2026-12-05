<script lang="ts" setup>
import VerticalNavSectionTitle from '@/@layouts/components/VerticalNavSectionTitle.vue'
import VerticalNavLayout from '@layouts/components/VerticalNavLayout.vue'
import VerticalNavLink from '@layouts/components/VerticalNavLink.vue'
import Footer from './Footer.vue'
import UserNofification from './UserNotification.vue'
import SearchBar from './SearchBar.vue'
import ShortcutBar from './ShortcutBar.vue'
import UserProfile from './UserProfile.vue'
import QuickAccess from './QuickAccess.vue'
import HeaderTab from './HeaderTab.vue'
import AgentAssistantWidget from '@/components/agent/AgentAssistantWidget.vue'
import { useGlobalSettingsStore, usePluginRuntimeStore, usePluginSidebarNavStore, useUserStore } from '@/stores'
import { getNavMenus } from '@/router/i18n-menu'
import { getModuleCatalog } from '@/composables/useModuleCatalog'
import { filterPluginSidebarNavEntries } from '@/utils/pluginSidebarNav'
import { NavMenu } from '@/@layouts/types'
import { useDisplay } from 'vuetify'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  buildUserPermissionContext,
  filterItemsByPermission,
  filterMenusByPermission,
  hasItemPermission,
  hasPermission,
} from '@/utils/permission'
import { usePWA } from '@/composables/usePWA'
import { useCompactFabStackTouch } from '@/composables/useCompactFabStackTouch'
import OfflinePage from './OfflinePage.vue'
import SystemUpdatePrompt from '@/components/system/SystemUpdatePrompt.vue'
import { nativeHeaderRegistration } from '@/native/registry'
import { nativeChromeActive } from '@/native/layout'
import type {
  DynamicHeaderTabConfig as DynamicHeaderTab,
  DynamicHeaderTabButton,
} from '@/composables/useDynamicHeaderTab'

const display = useDisplay()
// PWA模式检测
const { appMode } = usePWA()
// 触屏下右下角操作栈先展开再执行，与桌面悬停展开保持一致。
useCompactFabStackTouch()
const { t } = useI18n()
const route = useRoute()

// 用户 Store
const userStore = useUserStore()
const pluginRuntimeStore = usePluginRuntimeStore()
const pluginSidebarNavStore = usePluginSidebarNavStore()
const globalSettingsStore = useGlobalSettingsStore()
const moduleCatalog = getModuleCatalog()

// 获取用户权限信息
const userPermissions = computed(() => buildUserPermissionContext(userStore.superUser, userStore.permissions))
const canAdmin = computed(() => hasPermission(userPermissions.value, 'admin'))
const showAgentAssistant = computed(
  () => globalSettingsStore.get('AI_AGENT_ENABLE') === true && globalSettingsStore.get('AI_AGENT_HIDE_ENTRY') !== true,
)

// 开始菜单项
const startMenus = ref<NavMenu[]>([])

// 订阅菜单项
const subscribeMenus = ref<NavMenu[]>([])

// 整理菜单项
const organizeMenus = ref<NavMenu[]>([])

// 系统菜单项
const systemMenus = ref<NavMenu[]>([])

const navbarExtraHeight = computed(() => {
  const dynamicTabHeight = showDynamicHeaderTab.value ? 2.75 : 0

  return `${dynamicTabHeight}rem`
})

const mainContentPaddingTop = computed(() => {
  const dynamicTabPadding = showDynamicHeaderTab.value ? 3.25 : 0

  return `${dynamicTabPadding}rem`
})

// 插件快速访问相关状态
const showPluginQuickAccess = ref(false)

/** 兼容模块联邦既有的动态页签注册入口。 */
type DynamicHeaderTabWindow = Window & {
  __VUE_INJECT_DYNAMIC_HEADER_TAB__?: (tab: DynamicHeaderTab) => void
}

// 提供动态标签页注册和获取的方法
const dynamicHeaderTab = nativeHeaderRegistration

/** 注册当前页面的动态标签页。 */
const registerDynamicHeaderTab = (tab: DynamicHeaderTab) => {
  if (tab.routePath && tab.routePath !== route.path) return
  // 保存注册标签页的路由路径
  tab.routePath = route.path
  // 强制更新，确保响应式系统能检测到变化
  dynamicHeaderTab.value = { ...tab }
}

/** 仅注销仍由指定路由持有的动态标签，避免相邻页面生命周期互相覆盖。 */
const unregisterDynamicHeaderTab = (routePath?: string, ownerId?: string) => {
  if (routePath && dynamicHeaderTab.value?.routePath !== routePath) return
  if (ownerId && dynamicHeaderTab.value?.ownerId !== ownerId) return

  dynamicHeaderTab.value = null
}

/** 更新当前动态标签页选中值，并通知注册页面同步状态。 */
const handleTabChange = (newValue: string) => {
  if (dynamicHeaderTab.value) {
    if (!visibleDynamicHeaderTabItems.value.some(item => item.tab === newValue)) return

    dynamicHeaderTab.value.modelValue = newValue
    // 通知注册的页面更新值
    if (dynamicHeaderTab.value.onUpdateModelValue) {
      dynamicHeaderTab.value.onUpdateModelValue(newValue)
    }
  }
}

// 添加全局注册方法，解决注入不可用的问题
if (typeof window !== 'undefined') {
  // 确保在浏览器环境中
  ;(window as DynamicHeaderTabWindow).__VUE_INJECT_DYNAMIC_HEADER_TAB__ = registerDynamicHeaderTab
  window.__VUE_UNINJECT_DYNAMIC_HEADER_TAB__ = unregisterDynamicHeaderTab
}

// 提供给其他组件使用
provide('registerDynamicHeaderTab', registerDynamicHeaderTab)
provide('unregisterDynamicHeaderTab', unregisterDynamicHeaderTab)

// 监听路由变化来清除动态标签页
watch(
  () => route.path,
  () => {
    // 使用nextTick确保新页面的组件已经挂载完成
    nextTick(() => {
      // 如果当前标签页不属于新路由，则清除
      if (dynamicHeaderTab.value && dynamicHeaderTab.value.routePath !== route.path) {
        dynamicHeaderTab.value = null
      }
    })
  },
  { immediate: false },
)

const visibleDynamicHeaderTabItems = computed(() => {
  if (!dynamicHeaderTab.value || dynamicHeaderTab.value.routePath !== route.path) return []

  return filterItemsByPermission(dynamicHeaderTab.value.items, userPermissions.value)
})

// 当前路由是否注册了动态标签页。
const hasDynamicHeaderTab = computed(() => visibleDynamicHeaderTabItems.value.length > 0)

// 原生套壳由宿主呈现页签，网页不再重复显示标签页栏。
const showDynamicHeaderTab = computed(() => hasDynamicHeaderTab.value && !nativeChromeActive.value)

const visibleDynamicHeaderButtons = computed(() => {
  if (!hasDynamicHeaderTab.value) return []

  const visibleButtons = (dynamicHeaderTab.value?.appendButtons ?? []).filter(
    button => resolveMaybeRefValue(button.show, true) !== false,
  )
  return filterItemsByPermission(visibleButtons, userPermissions.value)
})

// 在组件销毁时清理
onUnmounted(() => {
  // 旧布局迟到卸载时不能清掉新布局的注册和跨模块桥。
  if (
    typeof window !== 'undefined' &&
    (window as DynamicHeaderTabWindow).__VUE_INJECT_DYNAMIC_HEADER_TAB__ === registerDynamicHeaderTab
  ) {
    dynamicHeaderTab.value = null
    delete (window as DynamicHeaderTabWindow).__VUE_INJECT_DYNAMIC_HEADER_TAB__
    if (window.__VUE_UNINJECT_DYNAMIC_HEADER_TAB__ === unregisterDynamicHeaderTab)
      delete window.__VUE_UNINJECT_DYNAMIC_HEADER_TAB__
  }
})

/** 根据菜单分组标题获取当前用户可见的菜单项。 */
const getMenuList = (header: string) => {
  // 使用国际化菜单
  const menus = getNavMenus(t)
  const filteredMenus = filterMenusByPermission(menus, userPermissions.value)
  return filteredMenus.filter((item: NavMenu) => item.header === header)
}

/** 将菜单标题与目标一起用于本地渲染标识。 */
const getMenuIdentity = (item: NavMenu) => `${item.title}-${JSON.stringify(item.to ?? null)}`

/** 返回浏览历史中的上一页。 */
function goBack() {
  history.back()
}

/** 读取可能是 Ref 的值，空值时回落到默认值。 */
function resolveMaybeRefValue<T>(value: T | ComputedRef<T> | undefined, fallback: T): T {
  return isRef(value) ? value.value : (value ?? fallback)
}

/** 解析动态头部按钮颜色。 */
function resolveHeaderButtonColor(button: DynamicHeaderTabButton) {
  return resolveMaybeRefValue(button.color, 'gray')
}

/** 解析动态头部按钮加载状态。 */
function resolveHeaderButtonLoading(button: DynamicHeaderTabButton) {
  return resolveMaybeRefValue(button.loading, false)
}

/** 网页与原生保持相同的禁用状态，避免导航模式切换后执行不可用操作。 */
function resolveHeaderButtonDisabled(button: DynamicHeaderTabButton) {
  return resolveMaybeRefValue(button.disabled, false)
}

/** 校验权限后执行动态头部按钮动作。 */
function handleHeaderButtonClick(button: DynamicHeaderTabButton) {
  if (
    !hasItemPermission(button, userPermissions.value) ||
    resolveHeaderButtonLoading(button) ||
    resolveHeaderButtonDisabled(button)
  )
    return

  button.action?.()
}

/** 关闭插件快速访问面板。 */
function handleClosePluginQuickAccess() {
  showPluginQuickAccess.value = false
}

/** 从顶栏打开插件面板，替代容易误触的首页全局下拉手势。 */
function handleOpenPluginQuickAccess() {
  if (!canAdmin.value) return

  showPluginQuickAccess.value = true
}

/** 点击插件入口后关闭插件快速访问面板。 */
function handlePluginClick() {
  showPluginQuickAccess.value = false
}

// 组件卸载时清理监听
onBeforeUnmount(() => {
  pluginRuntimeStore.stop()
})

/** 将插件侧边栏菜单合并到对应的导航分组中。 */
function appendPluginSidebarMenus() {
  for (const { navMenu, section } of filterPluginSidebarNavEntries(
    pluginSidebarNavStore.items,
    t,
    userPermissions.value,
  )) {
    switch (section) {
      case 'start':
        startMenus.value.push(navMenu)
        break
      case 'subscribe':
        subscribeMenus.value.push(navMenu)
        break
      case 'organize':
        organizeMenus.value.push(navMenu)
        break
      case 'system':
      default:
        systemMenus.value.push(navMenu)
        break
    }
  }
}

/** 从当前内置菜单、权限上下文与插件快照重建所有侧栏分组。 */
function rebuildSidebarMenus() {
  startMenus.value = getMenuList(t('menu.start'))
  subscribeMenus.value = getMenuList(t('menu.subscribe'))
  organizeMenus.value = getMenuList(t('menu.organize'))
  systemMenus.value = getMenuList(t('menu.system'))
  appendPluginSidebarMenus()
}

let sidebarMenusMounted = false
watch([() => pluginSidebarNavStore.items, userPermissions], () => {
  if (sidebarMenusMounted) rebuildSidebarMenus()
})

watch(
  moduleCatalog,
  () => {
    if (sidebarMenusMounted) rebuildSidebarMenus()
  },
  { deep: true },
)

watch(
  () => pluginRuntimeStore.reconciliation,
  reconciliation => {
    if (reconciliation <= 0) return

    void pluginSidebarNavStore.ensureSidebarNav(true)
    void globalSettingsStore.loadUserSettings()
  },
)

watch(
  () => userStore.superUser,
  superUser => {
    if (superUser) pluginRuntimeStore.start()
    else pluginRuntimeStore.stop()
  },
  { immediate: true },
)

onMounted(async () => {
  rebuildSidebarMenus()
  sidebarMenusMounted = true
  await pluginSidebarNavStore.ensureSidebarNav()
})
</script>

<template>
  <SystemUpdatePrompt :enabled="canAdmin" :avoid-agent-assistant="showAgentAssistant" />
  <!-- 👉 Offline Page -->
  <OfflinePage />

  <VerticalNavLayout :style="{ '--navbar-tab-height': navbarExtraHeight }">
    <!-- 👉 Navbar -->
    <template #navbar="{ toggleVerticalOverlayNavActive }">
      <div class="navbar-row d-flex h-16 align-center mx-1">
        <!-- 👉 Vertical Nav Toggle -->
        <IconBtn v-if="!appMode && display.mdAndDown.value" class="ms-n2" @click="toggleVerticalOverlayNavActive(true)">
          <VIcon icon="mdi-menu" />
        </IconBtn>
        <!-- 👉 Back Button -->
        <IconBtn v-if="appMode" class="ms-n2" @click="goBack">
          <VIcon icon="mdi-arrow-left" size="32" />
        </IconBtn>
        <!-- 👉 Search Bar -->
        <SearchBar />
        <!-- 👉 Spacer -->
        <VSpacer />
        <div class="navbar-actions d-flex align-center">
          <!-- 👉 Plugin panel launcher -->
          <IconBtn
            v-if="canAdmin"
            class="plugin-launcher-btn ms-2"
            :title="t('plugin.quickAccess')"
            :aria-label="t('plugin.quickAccess')"
            @click="handleOpenPluginQuickAccess"
          >
            <VIcon icon="mdi-puzzle-outline" />
          </IconBtn>
          <!-- 👉 Shortcuts -->
          <ShortcutBar v-if="canAdmin" />
          <!-- 👉 Notification -->
          <UserNofification />
          <!-- 👉 UserProfile -->
          <UserProfile />
        </div>
      </div>
    </template>

    <template #vertical-nav-content>
      <VerticalNavLink v-for="item in startMenus" :key="`start-${getMenuIdentity(item)}`" :item="item" />
      <!-- 👉 订阅 -->
      <VerticalNavSectionTitle
        v-if="subscribeMenus.length > 0"
        :item="{
          heading: t('menu.subscribe'),
        }"
      />
      <VerticalNavLink v-for="item in subscribeMenus" :key="`subscribe-${getMenuIdentity(item)}`" :item="item" />
      <!-- 👉 整理 -->
      <VerticalNavSectionTitle
        v-if="organizeMenus.length > 0"
        :item="{
          heading: t('menu.organize'),
        }"
      />
      <VerticalNavLink v-for="item in organizeMenus" :key="`organize-${getMenuIdentity(item)}`" :item="item" />
      <!-- 👉 系统 -->
      <VerticalNavSectionTitle
        v-if="systemMenus.length > 0"
        :item="{
          heading: t('menu.system'),
        }"
      />
      <VerticalNavLink v-for="item in systemMenus" :key="`system-${getMenuIdentity(item)}`" :item="item" />
    </template>

    <template #after-vertical-nav-items />

    <!-- 👉 Dynamic Header Tab -->
    <template #dynamic-header-tab>
      <div v-if="showDynamicHeaderTab">
        <HeaderTab
          :items="visibleDynamicHeaderTabItems"
          :model-value="dynamicHeaderTab!.modelValue"
          @update:model-value="handleTabChange"
        >
          <template #append>
            <template v-for="button in visibleDynamicHeaderButtons" :key="button.icon">
              <VBtn
                :icon="button.icon"
                :variant="button.variant || 'text'"
                :color="resolveHeaderButtonColor(button)"
                :size="button.size || 'default'"
                :class="button.class || 'settings-icon-button'"
                :loading="resolveHeaderButtonLoading(button)"
                :disabled="resolveHeaderButtonDisabled(button)"
                :data-menu-activator="button.dataAttr"
                @click="handleHeaderButtonClick(button)"
              />
            </template>
          </template>
        </HeaderTab>
      </div>
    </template>

    <div class="main-content-wrapper" :style="{ paddingTop: mainContentPaddingTop }">
      <slot />
    </div>

    <!-- 👉 Footer -->
    <template #footer>
      <Footer :show-nav="!showPluginQuickAccess" />
    </template>
  </VerticalNavLayout>

  <!-- 👉 Plugin Quick Access -->
  <QuickAccess
    :visible="showPluginQuickAccess"
    :native-enabled="canAdmin"
    @open="handleOpenPluginQuickAccess"
    @close="handleClosePluginQuickAccess"
    @plugin-click="handlePluginClick"
  />

  <!-- 👉 Agent Assistant -->
  <AgentAssistantWidget v-if="showAgentAssistant" />
</template>

<style lang="scss" scoped>
/* stylelint-disable selector-pseudo-class-no-unknown */

.main-content-wrapper {
  backface-visibility: hidden;
  block-size: 100%;
  inline-size: 100%;
  transform: translateZ(0);
  will-change: transform;
}

:deep(.layout-dynamic-header-tab) {
  padding-block-end: 0.25rem;
}
</style>
