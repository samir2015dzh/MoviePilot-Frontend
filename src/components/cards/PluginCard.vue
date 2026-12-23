<script lang="ts" setup>
import { useToast } from 'vue-toastification'
import { useConfirm } from '@/composables/useConfirm'
import api from '@/api'
import { getApiBusinessErrorMessage } from '@/api/client'
import type { Plugin, PluginCardAction } from '@/api/types'
import { getLogoUrl, getProxyImageUrl } from '@/utils/imageUtils'
import {
  resolvePluginAuthorAvatar,
  resolvePluginAuthorUrl,
  usePluginCardAccent,
} from '@/composables/usePluginCardAccent'
import { useDisplay } from 'vuetify'
import { useI18n } from 'vue-i18n'
import { openSharedDialog } from '@/composables/useSharedDialog'
import { usePluginSidebarNavStore } from '@/stores/pluginSidebarNav'
import { useGlobalSettingsStore, usePluginRuntimeStore } from '@/stores'
import { reloadPluginRuntime } from '@/api/pluginCapabilities'

// 插件日志面板只有点击“查看日志”时才需要，延后加载可减轻插件列表首屏。
const PluginConfigDialog = defineAsyncComponent(() => import('../dialog/PluginConfigDialog.vue'))
const PluginCapabilitiesDialog = defineAsyncComponent(() => import('../dialog/PluginCapabilitiesDialog.vue'))
const PluginDataSummaryDialog = defineAsyncComponent(() => import('../dialog/PluginDataSummaryDialog.vue'))
const PluginDataDialog = defineAsyncComponent(() => import('../dialog/PluginDataDialog.vue'))
const PluginLogDialog = defineAsyncComponent(() => import('../dialog/PluginLogDialog.vue'))
const PluginLogLevelDialog = defineAsyncComponent(() => import('../dialog/PluginLogLevelDialog.vue'))

// 输入参数
const props = defineProps({
  plugin: {
    type: Object as PropType<Plugin>,
    required: true,
  },
  // 由列表触发的动作：detail 同点击卡片，settings 直接打开设置
  action: {
    type: String as PropType<PluginCardAction>,
    default: undefined,
  },
  sortable: {
    type: Boolean,
    default: false,
  },
  // 正在启用或停用
  switching: {
    type: Boolean,
    default: false,
  },
})
const globalSettingsStore = useGlobalSettingsStore()
const pluginRuntimeStore = usePluginRuntimeStore()
const reloading = ref(false)

// 定义触发的自定义事件
const emit = defineEmits<{
  save: []
  actionDone: []
  toggleEnabled: [enabled: boolean]
}>()

// 多语言
const { t } = useI18n()

/** 卡片展示的阶段：没启用、加载中、没能加载（含未通过用户认证）、可以使用。 */
type PluginPhase = 'disabled' | 'loading' | 'blocked' | 'failed' | 'active'

const phase = computed<PluginPhase>(() => {
  const { installed, is_enabled: isEnabled, runtime_status: status } = props.plugin
  if (!installed || !isEnabled) return 'disabled'
  if (status === 'active') return 'active'
  if (status === 'blocked_by_policy') return 'blocked'
  if (status === 'ready') return 'loading'
  // 启动时逐个加载，还没轮到的插件没有状态；整体就绪后仍没有状态说明没能加载。
  if (status !== 'load_failed' && !pluginRuntimeStore.summary?.ready) return 'loading'
  return 'failed'
})
const isEnabled = computed(() => phase.value !== 'disabled')
const isActive = computed(() => phase.value === 'active')
// 启停、重载和加载期间不接受其他操作
const isBusy = computed(() => props.switching || reloading.value || phase.value === 'loading')
const isUnavailable = computed(() => !isBusy.value && (phase.value === 'blocked' || phase.value === 'failed'))
// 没在运行的插件适度降低图标饱和度，保持正文与底部作者信息清晰可读
const isInactive = computed(() => !props.plugin.state && !isBusy.value && !isUnavailable.value)
const overlayText = computed(() => {
  if (props.switching) return t(isEnabled.value ? 'plugin.disabling' : 'plugin.enabling')
  if (isBusy.value) return t('plugin.runtimeLoading')
  return t(phase.value === 'blocked' ? 'plugin.blockedByPolicy' : 'plugin.runtimeLoadFailed')
})

/** 拆分中英文逗号分隔的插件联合署名列表。 */
function parseAuthorParts(author?: string): string[] {
  return (author || '')
    .split(/[,，]/)
    .map(part => part.trim())
    .filter(Boolean)
}

/** 格式化卡片作者展示名，联合署名紧凑显示主作者与协作者人数后缀。 */
function formatAuthorDisplay(author?: string): string {
  const parts = parseAuthorParts(author)
  if (parts.length <= 1) return parts[0] || ''
  return `${parts[0]} +${parts.length - 1}`
}

const pluginVersion = computed(() => props.plugin.plugin_version?.replace(/^v/i, '') || '')
const authorDisplay = computed(() => formatAuthorDisplay(props.plugin.plugin_author))
const authorFullTitle = computed(() => parseAuthorParts(props.plugin.plugin_author).join(' · '))

// 显示器宽度
const display = useDisplay()

const { accentStyle, imageRef, resetAccentColor, updateAccentColor } = usePluginCardAccent()

// 提示框
const $toast = useToast()

const pluginSidebarNavStore = usePluginSidebarNavStore()

// 确认框
const createConfirm = useConfirm()

// 菜单显示状态
const menuVisible = ref(false)
const advancedMenuVisible = ref(false)

// 作者头像加载状态
const isAvatarLoaded = ref(false)
const isAvatarError = ref(false)
// 图片是否加载失败
const imageLoadError = ref(false)

// 监听动作标识，如为true则打开详情
watch(
  () => props.action,
  (newAction, oldAction) => {
    if (newAction && !oldAction) {
      if (newAction === 'settings') showPluginConfig()
      else openPluginDetail()
      emit('actionDone')
    }
  },
)

// 图片加载完成
async function imageLoaded() {
  await updateAccentColor()
}

function imageFailed() {
  imageLoadError.value = true
  resetAccentColor()
}

/** 启用插件；从卡片主体进入时先说明原因再启用。 */
async function enablePlugin(confirmFirst = false) {
  if (isBusy.value) return
  if (confirmFirst) {
    const isConfirmed = await createConfirm({
      title: t('plugin.enable'),
      content: t('plugin.confirmEnable', { name: props.plugin.plugin_name }),
      confirmText: t('plugin.enable'),
    })
    if (!isConfirmed) return
  }
  emit('toggleEnabled', true)
}

/** 停用插件，设置和数据都保留。 */
async function disablePlugin() {
  const isConfirmed = await createConfirm({
    title: t('plugin.disable'),
    content: t('plugin.confirmDisable', { name: props.plugin.plugin_name }),
    confirmText: t('plugin.disable'),
  })
  if (isConfirmed) emit('toggleEnabled', false)
}

// 显示插件数据
function showPluginInfo() {
  openSharedDialog(
    PluginDataDialog,
    { plugin: props.plugin },
    {
      switch: showPluginConfig,
    },
    { closeOn: ['close', 'switch'] },
  )
}

/** 显示当前插件注册的安全只读运行能力。 */
function showPluginCapabilities() {
  openSharedDialog(PluginCapabilitiesDialog, { plugin: props.plugin }, {}, { closeOn: ['close', 'update:modelValue'] })
}

/** 显示当前插件不包含持久化原值的数据诊断摘要。 */
function showPluginDataSummary() {
  openSharedDialog(PluginDataSummaryDialog, { plugin: props.plugin }, {}, { closeOn: ['close', 'update:modelValue'] })
}

/** 查看与设置当前插件的日志等级。 */
function showPluginLogLevel() {
  openSharedDialog(PluginLogLevelDialog, { plugin: props.plugin }, {}, { closeOn: ['close', 'update:modelValue'] })
}

/** 查看当前插件的运行日志。 */
function showPluginLogs() {
  openSharedDialog(PluginLogDialog, { plugin: props.plugin }, {}, { closeOn: ['close', 'update:modelValue'] })
}

/** 重新加载当前插件并刷新插件页相关运行事实。 */
async function reloadPlugin() {
  if (isBusy.value) return

  reloading.value = true
  try {
    await reloadPluginRuntime(props.plugin.id)
    await Promise.all([pluginRuntimeStore.refreshNow(), pluginSidebarNavStore.ensureSidebarNav(true)])
    $toast.success(t('plugin.reloadSuccess', { name: props.plugin.plugin_name }))
    emit('save')
  } catch (error) {
    $toast.error(
      t('plugin.reloadFailed', {
        name: props.plugin.plugin_name,
        message: getApiBusinessErrorMessage(error) || t('common.serverConnectionFailed'),
      }),
    )
    console.error(error)
  } finally {
    reloading.value = false
  }
}

// 显示插件配置
function showPluginConfig() {
  openSharedDialog(
    PluginConfigDialog,
    { plugin: props.plugin },
    {
      save: configDone,
      switch: showPluginInfo,
    },
    { closeOn: ['close', 'save', 'switch'] },
  )
}

// 计算图标路径
const iconPath: Ref<string> = computed(() => {
  if (imageLoadError.value || !props.plugin.plugin_icon) return getLogoUrl('plugin')
  // 如果是网络图片则使用代理后返回
  if (props.plugin.plugin_icon.startsWith('http'))
    return getProxyImageUrl(props.plugin.plugin_icon, {
      proxy: true,
      useCache: globalSettingsStore.globalSettings.GLOBAL_IMAGE_CACHE,
    })

  return `./plugin_icon/${props.plugin.plugin_icon}`
})

// 插件作者头像路径（兼容逗号分隔联合署名与仓库链接）
const authorPath: Ref<string> = computed(() => {
  const avatarUrl = resolvePluginAuthorAvatar(props.plugin.author_url, props.plugin.plugin_author)
  if (!avatarUrl) return ''

  return getProxyImageUrl(avatarUrl, {
    proxy: true,
    useCache: globalSettingsStore.globalSettings.GLOBAL_IMAGE_CACHE,
  })
})

// 归一化后的作者主页链接
const authorLinkHref = computed(() => resolvePluginAuthorUrl(props.plugin.author_url, props.plugin.plugin_author))

watch(authorPath, () => {
  isAvatarLoaded.value = false
  isAvatarError.value = false
})

function handleAuthorAvatarLoad() {
  isAvatarLoaded.value = true
  isAvatarError.value = false
}

function handleAuthorAvatarError() {
  isAvatarError.value = true
}

// 重置插件
async function resetPlugin() {
  const isConfirmed = await createConfirm({
    title: t('common.confirm'),
    content: t('plugin.confirmReset', { name: props.plugin.plugin_name }),
  })

  if (!isConfirmed) return

  try {
    await api.get(`plugin/reset/${props.plugin.id}`, { feedback: 'silent' })
    $toast.success(t('plugin.resetSuccess', { name: props.plugin.plugin_name }))
    emit('save')
    // 生命周期成功后刷新动态导航。
    void pluginSidebarNavStore.ensureSidebarNav(true)
  } catch (error) {
    $toast.error(
      t('plugin.resetFailed', {
        name: props.plugin.plugin_name,
        message: getApiBusinessErrorMessage(error) || t('common.serverConnectionFailed'),
      }),
    )
    console.error(error)
  }
}

/** 打开数据页或设置；没启用的插件打不开，先询问是否启用。 */
function openPluginDetail() {
  if (phase.value === 'disabled') void enablePlugin(true)
  else if (isBusy.value || !isActive.value) return
  else if (props.plugin.has_page) showPluginInfo()
  else showPluginConfig()
}

function handleCardClick() {
  if (props.sortable) {
    return
  }

  openPluginDetail()
}

// 配置完成
function configDone() {
  emit('save')
}

// 弹出菜单；从没启用过的插件只有“启用”按钮，不需要菜单
const dropdownItems = computed(() => [
  {
    key: 'data',
    title: t('plugin.viewData'),
    icon: 'mdi-information-outline',
    show: isEnabled.value && Boolean(props.plugin.has_page),
    disabled: isBusy.value || !isActive.value,
    click: showPluginInfo,
  },
  {
    key: 'settings',
    title: t('plugin.settings'),
    icon: 'mdi-cog-outline',
    show: isEnabled.value,
    disabled: isBusy.value || !isActive.value,
    click: showPluginConfig,
  },
  {
    key: 'enable',
    title: t('plugin.enable'),
    icon: 'mdi-play-circle-outline',
    color: 'success',
    show: !isEnabled.value,
    disabled: isBusy.value,
    click: () => enablePlugin(),
  },
  {
    key: 'logs',
    title: t('plugin.viewLogs'),
    icon: 'mdi-file-document-outline',
    show: true,
    disabled: false,
    click: showPluginLogs,
  },
  {
    key: 'disable',
    title: t('plugin.disable'),
    icon: 'mdi-pause-circle-outline',
    color: 'warning',
    show: isEnabled.value,
    disabled: isBusy.value,
    click: disablePlugin,
  },
  {
    key: 'reset',
    title: t('plugin.reset'),
    icon: 'mdi-cancel',
    color: 'error',
    show: true,
    disabled: isBusy.value,
    click: resetPlugin,
  },
])
const visibleDropdownItems = computed(() => dropdownItems.value.filter(item => item.show))

// 低频诊断与维护能力收进二级菜单，避免插件卡片一级菜单过长。
const advancedDropdownItems = computed(() => [
  {
    key: 'capabilities',
    title: t('plugin.runtimeCapabilities'),
    icon: 'mdi-puzzle-check-outline',
    disabled: isBusy.value || !isActive.value,
    click: showPluginCapabilities,
  },
  {
    key: 'data-summary',
    title: t('plugin.dataSummary'),
    icon: 'mdi-database-eye-outline',
    disabled: false,
    click: showPluginDataSummary,
  },
  {
    key: 'log-level',
    title: t('plugin.logLevel'),
    icon: 'mdi-tune-variant',
    disabled: false,
    click: showPluginLogLevel,
  },
  {
    key: 'reload',
    title: t('plugin.reload'),
    icon: 'mdi-reload',
    disabled: isBusy.value,
    click: reloadPlugin,
  },
])

// 监听插件窗口状态变化
watch(
  () => props.plugin.page_open,
  newOpenState => {
    if (newOpenState) openPluginDetail()
  },
  { immediate: true },
)
</script>

<template>
  <div class="h-full">
    <!-- 插件卡片 -->
    <VHover>
      <template #default="hover">
        <!-- Hover 命中区域保持静止，避免卡片上浮后底边反复触发 mouseleave。 -->
        <div v-bind="hover.props" class="plugin-card-hover-area h-full">
          <VCard
            @click="handleCardClick"
            class="plugin-card app-hover-lift-card flex flex-col h-full"
            :class="{
              'app-hover-lift-card--hovering': hover.isHovering && !props.sortable,
              'cursor-move': props.sortable,
              'plugin-card--inactive': isInactive,
              'plugin-card--runtime-blocked': isBusy || isUnavailable,
              'plugin-card--runtime-pending': isBusy,
              'plugin-card--runtime-unavailable': isUnavailable,
            }"
            :style="accentStyle"
            :ripple="!props.sortable && !isBusy && !isUnavailable"
          >
            <div class="plugin-card__banner flex-grow">
              <div class="plugin-card__header">
                <VCardTitle class="plugin-card__title">
                  <VBadge
                    v-if="isActive"
                    dot
                    inline
                    :color="props.plugin.state ? 'success' : 'secondary'"
                    class="plugin-card__state-dot"
                    aria-hidden="true"
                  />
                  <span class="plugin-card__title-text plugin-card__name" :title="props.plugin.plugin_name">
                    {{ props.plugin.plugin_name }}
                  </span>
                </VCardTitle>
                <span v-if="pluginVersion" class="plugin-card__version-pill num"> v{{ pluginVersion }} </span>
              </div>
              <div class="plugin-card__body">
                <div class="plugin-card__body-main">
                  <div class="plugin-card__desc line-clamp-2" :title="props.plugin.plugin_desc">
                    {{ props.plugin.plugin_desc }}
                  </div>
                </div>
                <div class="plugin-card__icon-slot" :class="{ 'cursor-move': props.sortable && display.mdAndUp.value }">
                  <div class="plugin-card__plugin-icon">
                    <VImg
                      ref="imageRef"
                      :src="iconPath"
                      class="w-full h-full"
                      cover
                      @load="imageLoaded"
                      @error="imageFailed"
                    />
                  </div>
                </div>
              </div>
              <div
                v-if="isBusy || isUnavailable"
                class="plugin-card__runtime-state"
                :class="{ 'plugin-card__runtime-state--error': isUnavailable }"
                role="status"
                aria-live="polite"
              >
                <VProgressCircular v-if="isBusy" indeterminate size="22" width="2" />
                <VIcon
                  v-else
                  :icon="phase === 'blocked' ? 'mdi-shield-lock-outline' : 'mdi-alert-circle-outline'"
                  size="22"
                />
                <span>{{ overlayText }}</span>
              </div>
            </div>
            <!-- 底栏：作者头像与作者名，右侧是运行状态、启用按钮与菜单，采用静态吸收色层不叠加二次模糊 -->
            <div class="plugin-card__creator-bar" :class="{ 'plugin-card__creator-bar--sortable': props.sortable }">
              <div class="plugin-card__creator">
                <div class="plugin-card__author-avatar">
                  <VImg
                    :src="authorPath"
                    class="plugin-card__author-img"
                    :class="{ 'is-loaded': isAvatarLoaded && !isAvatarError }"
                    cover
                    @load="handleAuthorAvatarLoad"
                    @error="handleAuthorAvatarError"
                  />
                  <VIcon
                    v-if="!authorPath || !isAvatarLoaded || isAvatarError"
                    size="13"
                    icon="mdi-github"
                    class="plugin-card__author-fallback"
                  />
                </div>
                <span
                  v-if="props.sortable || !authorLinkHref"
                  class="plugin-card__author-name num"
                  :title="authorFullTitle || undefined"
                >
                  {{ authorDisplay }}
                </span>
                <a
                  v-else
                  :href="authorLinkHref"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="authorFullTitle || undefined"
                  @click.stop
                  class="plugin-card__author-name num"
                >
                  {{ authorDisplay }}
                </a>
              </div>
              <div class="plugin-card__metrics">
                <span
                  v-if="isActive && !isBusy"
                  class="plugin-card__state-text"
                  :title="props.plugin.state ? undefined : t('plugin.notWorkingHint')"
                >
                  {{ t(props.plugin.state ? 'plugin.running' : 'plugin.notWorking') }}
                </span>
                <VBtn
                  v-if="!isEnabled && !props.sortable"
                  class="plugin-card__enable"
                  size="small"
                  variant="tonal"
                  color="primary"
                  :disabled="isBusy"
                  @click.stop="enablePlugin()"
                >
                  {{ t('plugin.enable') }}
                </VBtn>
                <IconBtn
                  v-if="!props.sortable && props.plugin.installed"
                  class="plugin-card__menu"
                  size="small"
                  :aria-label="t('nav.more')"
                  @click.stop
                >
                  <VIcon size="18" icon="mdi-dots-vertical" />
                  <VMenu v-model="menuVisible" activator="parent" close-on-content-click>
                    <VList>
                      <template v-for="item in visibleDropdownItems" :key="item.key">
                        <VListItem :base-color="item.color" :disabled="item.disabled" @click="item.click">
                          <template #prepend>
                            <VIcon :icon="item.icon" />
                          </template>
                          <VListItemTitle>{{ item.title }}</VListItemTitle>
                        </VListItem>

                        <VMenu
                          v-if="item.key === 'settings'"
                          v-model="advancedMenuVisible"
                          :location="display.smAndDown.value ? 'bottom end' : 'start top'"
                          :offset="display.smAndDown.value ? 4 : 8"
                          :close-on-content-click="true"
                        >
                          <template #activator="{ props: menuProps }">
                            <VListItem v-bind="menuProps" data-testid="plugin-advanced-menu">
                              <template #prepend>
                                <VIcon icon="mdi-tools" />
                              </template>
                              <VListItemTitle>{{ t('plugin.advancedActions') }}</VListItemTitle>
                              <template #append>
                                <VIcon
                                  :icon="display.smAndDown.value ? 'mdi-chevron-down' : 'mdi-chevron-left'"
                                  size="small"
                                />
                              </template>
                            </VListItem>
                          </template>

                          <VList min-width="12rem">
                            <VListItem
                              v-for="advancedItem in advancedDropdownItems"
                              :key="advancedItem.key"
                              :disabled="advancedItem.disabled"
                              @click="advancedItem.click"
                            >
                              <template #prepend>
                                <VIcon :icon="advancedItem.icon" />
                              </template>
                              <VListItemTitle>{{ advancedItem.title }}</VListItemTitle>
                            </VListItem>
                          </VList>
                        </VMenu>
                      </template>
                    </VList>
                  </VMenu>
                </IconBtn>
              </div>
            </div>
          </VCard>
        </div>
      </template>
    </VHover>
  </div>
</template>

<style lang="scss" scoped>
.plugin-card-hover-area {
  inline-size: 100%;
}

.plugin-card {
  overflow: hidden;
  container-name: plugin-card;
  container-type: inline-size;
}

.plugin-card__banner {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding-block: 0.75rem 0.6875rem;
  padding-inline: 0.875rem;
}

.plugin-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem;
  min-inline-size: 0;
}

.plugin-card__title {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  padding: 0;
  color: var(--mp-fg, rgb(var(--v-theme-on-surface)));
  font-size: 0.90625rem;
  font-weight: 600;
  gap: 0.3125rem;
  letter-spacing: 0;
  line-height: 1.35;
  min-inline-size: 0;
}

.plugin-card__state-dot {
  flex-shrink: 0;
}

.plugin-card__title-text {
  overflow: hidden;
  flex: 1 1 auto;
  min-inline-size: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-card__version-pill {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  border: 1px solid var(--mp-border-subtle, rgba(128, 128, 128, 0.14));
  border-radius: 9999px;
  background: rgba(var(--v-theme-on-surface), 0.045);
  color: var(--mp-muted-fg, rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)));
  font-size: 0.6875rem;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  line-height: 1.15;
  padding-block: 0.1875rem;
  padding-inline: 0.4375rem;
  white-space: nowrap;
}

.plugin-card__body {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-inline-size: 0;
}

.plugin-card__body-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.25rem;
  min-inline-size: 0;
}

.plugin-card__desc {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  color: var(--mp-muted-fg, rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)));
  font-size: 0.8125rem;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  line-height: 1.42;
}

.plugin-card__icon-slot {
  position: relative;
  flex-shrink: 0;
  align-self: center;
}

.plugin-card__plugin-icon {
  overflow: hidden;
  flex-shrink: 0;
  border: none;
  border-radius: var(--app-control-radius, 12px);
  background: transparent;
  block-size: 2.75rem;
  inline-size: 2.75rem;
  transition:
    filter 0.2s ease,
    opacity 0.2s ease;
}

.plugin-card--inactive .plugin-card__plugin-icon {
  filter: saturate(0.68);
  opacity: 0.84;
}

.plugin-card--inactive .plugin-card__desc {
  opacity: 0.86;
}

.plugin-card__creator-bar {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  background: var(--mp-card-dock-bg, transparent);
  block-size: 2.5rem;
  border-block-start: 1px solid var(--mp-card-dock-border, var(--mp-border-subtle, rgba(128, 128, 128, 0.08)));
  gap: 0.375rem;
  inline-size: 100%;
  min-block-size: 2.5rem;
  padding-inline: 0.875rem 0.5rem;
}

.plugin-card__creator-bar--sortable {
  padding-inline-end: 0.875rem;
}

.plugin-card__creator {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 0.375rem;
  min-inline-size: 0;
}

.plugin-card__author-avatar {
  position: relative;
  display: inline-flex;
  overflow: hidden;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--mp-border-subtle, rgba(128, 128, 128, 0.12));
  border-radius: 9999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  block-size: 1.25rem;
  color: var(--mp-muted-fg, rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)));
  inline-size: 1.25rem;
}

.plugin-card__author-img {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.18s ease;

  &.is-loaded {
    opacity: 1;
  }
}

.plugin-card__author-fallback {
  pointer-events: none;
}

.plugin-card__author-name {
  overflow: hidden;
  color: var(--mp-muted-fg, rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)));
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.25;
  min-inline-size: 0;
  text-decoration: none;
  text-overflow: ellipsis;
  transition: color 0.16s ease;
  white-space: nowrap;
}

a.plugin-card__author-name:hover {
  color: var(--mp-fg, rgb(var(--v-theme-on-surface)));
}

a.plugin-card__author-name:focus-visible {
  border-radius: 4px;
  outline: 2px solid var(--mp-ring, rgba(var(--v-theme-primary), 0.68));
  outline-offset: 2px;
}

.plugin-card__metrics {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 0.25rem;
}

.plugin-card__state-text {
  color: var(--mp-muted-fg, rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)));
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
}

.plugin-card__enable:last-child {
  margin-inline-end: 0.375rem;
}

.plugin-card__menu {
  --v-btn-height: 1.75rem;

  block-size: 1.75rem !important;
  color: var(--mp-muted-fg, rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)));
  inline-size: 1.75rem !important;
  min-inline-size: 1.75rem !important;
}

@container plugin-card (max-width: 300px) {
  .plugin-card__author-name {
    font-size: 0.75rem;
  }

  .plugin-card__creator {
    gap: 0.25rem;
  }

  .plugin-card__metrics {
    gap: 0.125rem;
  }
}

@container plugin-card (max-width: 280px) {
  .plugin-card__creator-bar {
    gap: 0.25rem;
    padding-inline-end: 0.25rem;
  }

  .plugin-card__menu {
    --v-btn-height: 1.5rem;

    block-size: 1.5rem !important;
    inline-size: 1.5rem !important;
    min-inline-size: 1.5rem !important;
  }
}

.plugin-card--runtime-pending {
  cursor: progress;
}

.plugin-card--runtime-unavailable {
  border: var(--app-card-light-border) !important;
  cursor: not-allowed;
}

.plugin-card--runtime-blocked .plugin-card__plugin-icon,
.plugin-card--runtime-blocked .plugin-card__menu {
  filter: grayscale(1);
  opacity: 0.56;
}

.plugin-card--runtime-blocked .plugin-card__banner {
  border-block-end: 0 !important;
}

.plugin-card__runtime-state {
  position: absolute !important;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--v-theme-surface), 76%);
  color: var(--mp-fg, rgb(var(--v-theme-on-surface)));
  font-size: 0.875rem;
  font-weight: 600;
  gap: 0.5rem;
  inset: 0;
  text-align: center;
}

.plugin-card__runtime-state--error {
  background: rgba(var(--v-theme-surface), 82%);
  color: var(--mp-destructive-fg);
}
</style>
