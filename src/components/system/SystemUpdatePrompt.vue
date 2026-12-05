<script setup lang="ts">
import api from '@/api'
import type { SystemUpdateItemStatus, SystemUpdateState, SystemUpdateStatus, SystemUpdateType } from '@/api/types'
import { useConfirm } from '@/composables/useConfirm'
import { useFooterDockHeight } from '@/composables/useFooterDockHeight'
import { useSystemRestartStatus } from '@/composables/useSystemRestart'
import {
  SYSTEM_UPDATE_MENU_EVENT,
  resourceUpdateItem,
  useSystemUpdateStatus,
} from '@/composables/useSystemUpdateStatus'
import { useToast } from 'vue-toastification'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  avoidAgentAssistant?: boolean
  enabled: boolean
}>()

const { t } = useI18n()
const { createConfirm } = useConfirm()
const { startSystemRestart, finishSystemRestart } = useSystemRestartStatus()
const { status, setStatus, startPolling, stopPolling } = useSystemUpdateStatus()
const { footerDockHeight } = useFooterDockHeight()
const toast = useToast()
const actionPending = ref(false)
let restartTimer: ReturnType<typeof setTimeout> | null = null
let reminderTimer: ReturnType<typeof setTimeout> | null = null

const REMINDER_STORAGE_KEY = 'moviepilot.system-update-reminders'
const SNOOZE_DURATION = 24 * 60 * 60 * 1000

type ReminderPhase = 'available' | 'ready'

/** 记录提醒对应的目标版本及可选的稍后提醒期限。 */
interface UpdateReminder {
  version: string
  snoozedUntil?: number
}

/** 浏览器本地分别记录下载和重启阶段；忽略版本仍跨阶段生效。 */
interface UpdateReminderBucket {
  available?: UpdateReminder
  ready?: UpdateReminder
  ignored?: UpdateReminder
}

/** 本地提醒仍按更新类型分桶，保持与已保存的站点资源提醒记录兼容。 */
type ReminderStore = Partial<Record<SystemUpdateType, UpdateReminderBucket>>

const reminders = ref<ReminderStore>(readReminders())
const reminderClock = ref(Date.now())

const promptStyle = computed<Record<string, string | undefined>>(() => {
  if (!footerDockHeight.value) return {}

  return { '--system-update-footer-height': `${footerDockHeight.value}px` }
})

const item = computed(() => resourceUpdateItem(status.value))

const visibleItem = computed(() => {
  const current = item.value
  if (!current) return null
  // 关闭自动检查后隐藏未下载版本提醒，已准备完成和手动下载进度仍可见。
  if (current.state === 'available' && status.value?.auto_update_resource !== true) return null
  if (!['available', 'downloading', 'ready', 'installing', 'failed'].includes(current.state)) return null
  // 忽略版本跨下载、安装和失败阶段生效，避免后台旧状态重新弹出提示。
  return isCurrentVersionSuppressed(current) ? null : current
})

const visible = computed(() => props.enabled && visibleItem.value !== null)
const updateBusy = computed(() => ['downloading', 'installing'].includes(item.value?.state ?? 'idle'))
const actionBusy = computed(() => updateBusy.value || actionPending.value)

/** 恢复当前浏览器保存的站点资源更新提醒，并丢弃无效记录及已删除的主程序提醒。 */
function readReminders(): ReminderStore {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(REMINDER_STORAGE_KEY) || 'null')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}

    const value = (saved as Record<string, unknown>).resources
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}

    const record = value as Record<string, unknown>
    const bucket: UpdateReminderBucket = {}
    for (const phase of ['available', 'ready'] as const) {
      const reminder = parseReminder(record[phase])
      if (reminder) bucket[phase] = reminder
    }
    const ignored = parseReminder(record.ignored)
    if (ignored) bucket.ignored = ignored

    return bucket.available || bucket.ready || bucket.ignored ? { resources: bucket } : {}
  } catch {
    return {}
  }
}

/** 校验本地提醒数据，兼容没有稍后提醒期限的忽略记录。 */
function parseReminder(value: unknown): UpdateReminder | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (typeof record.version !== 'string') return undefined

  return {
    version: record.version,
    ...(typeof record.snoozedUntil === 'number' ? { snoozedUntil: record.snoozedUntil } : {}),
  }
}

/** 同步页面和本地提醒记录，并重新安排稍后提醒的到期时间。 */
function saveReminders(value: ReminderStore) {
  reminders.value = value
  localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(value))
  scheduleReminderExpiry()
}

/** 用完整资源目标组合标识一次站点资源更新。 */
function itemVersion(current: SystemUpdateItemStatus): string {
  return [current.version, current.auth_version, current.indexer_version].filter(Boolean).join('|')
}

/** 仅在下载前和待重启阶段读取对应的稍后提醒。 */
function itemReminder(current: SystemUpdateItemStatus): UpdateReminder | undefined {
  const phase = reminderPhase(current.state)
  return phase ? reminders.value[current.type]?.[phase] : undefined
}

/** 判定目标版本是否被永久忽略，或当前阶段是否仍在稍后提醒期限内。 */
function isCurrentVersionSuppressed(current: SystemUpdateItemStatus): boolean {
  const bucket = reminders.value[current.type]
  const reminder = itemReminder(current)
  const version = itemVersion(current)
  if (!version) return false
  if (bucket?.ignored?.version === version) return true
  if (reminder?.version !== version) return false
  return (reminder.snoozedUntil || 0) > reminderClock.value
}

/** 取消旧的提醒到期任务，避免组件销毁后继续更新状态。 */
function clearReminderTimer() {
  if (reminderTimer) clearTimeout(reminderTimer)
  reminderTimer = null
}

/** 到期时主动恢复提示，页面无需刷新。 */
function scheduleReminderExpiry() {
  clearReminderTimer()
  const expiresAt = Object.values(reminders.value).reduce(
    (latest, bucket) => Math.max(latest, bucket?.available?.snoozedUntil || 0, bucket?.ready?.snoozedUntil || 0),
    0,
  )
  if (expiresAt <= Date.now()) return
  reminderTimer = setTimeout(() => {
    reminderClock.value = Date.now()
  }, expiresAt - Date.now())
}

/** 使用紧凑二进制单位展示下载量，避免进度提示宽度跳动。 */
function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 MB'
  const megabytes = value / 1024 / 1024
  return `${megabytes >= 100 ? megabytes.toFixed(0) : megabytes.toFixed(1)} MB`
}

/** 取消旧的服务恢复轮询，确保同一时刻只等待一次重启。 */
function clearRestartTimer() {
  if (restartTimer) clearTimeout(restartTimer)
  restartTimer = null
}

/** 启动站点资源包的后台下载，并清除该版本的下载前稍后提醒。 */
async function startDownload(current: SystemUpdateItemStatus) {
  if (actionBusy.value) return
  actionPending.value = true
  try {
    const nextStatus = await api.post<SystemUpdateStatus>('system/update/download', { target: current.type })
    setStatus(nextStatus)
    clearAvailableReminder(current)
  } catch (error) {
    console.error('[SystemUpdate] 启动下载失败', error)
    toast.error(t('systemUpdate.downloadFailed'))
  } finally {
    actionPending.value = false
  }
}

/** 按阶段保留操作名称，详细进度由正文展示，避免按钮重复状态文案。 */
function actionLabel(state: SystemUpdateState): string {
  if (state === 'ready' || state === 'installing') return 'systemUpdate.restartNow'
  if (state === 'failed') return 'common.retry'
  return 'systemUpdate.updateNow'
}

/** 已下载完成时确认重启安装，其余阶段启动或重试下载。 */
async function runUpdate(current: SystemUpdateItemStatus) {
  if (actionBusy.value) return
  if (current.state === 'ready') await confirmInstall(current)
  else await startDownload(current)
}

/** 映射允许稍后提醒的阶段，其余阶段只支持忽略版本。 */
function reminderPhase(state: SystemUpdateState): ReminderPhase | null {
  return state === 'available' || state === 'ready' ? state : null
}

/** 手动开始下载后仅移除当前版本的下载前稍后提醒。 */
function clearAvailableReminder(current: SystemUpdateItemStatus) {
  const version = itemVersion(current)
  const bucket = reminders.value[current.type]
  if (!version || bucket?.available?.version !== version) return

  const nextBucket = { ...bucket }
  delete nextBucket.available
  saveReminders({ ...reminders.value, [current.type]: nextBucket })
}

/** 将当前阶段的提醒推迟一天，保留其他阶段和版本忽略记录。 */
function postpone(current: SystemUpdateItemStatus) {
  const version = itemVersion(current)
  const phase = reminderPhase(current.state)
  if (!version || !phase) return
  reminderClock.value = Date.now()
  const bucket = reminders.value[current.type] || {}
  saveReminders({
    ...reminders.value,
    [current.type]: {
      ...bucket,
      [phase]: { version, snoozedUntil: Date.now() + SNOOZE_DURATION },
    },
  })
}

/** 在当前浏览器隐藏该目标版本的所有提示阶段，保留后台更新任务。 */
function ignoreVersion(current: SystemUpdateItemStatus) {
  const version = itemVersion(current)
  if (!version) return
  saveReminders({
    ...reminders.value,
    [current.type]: { ...reminders.value[current.type], ignored: { version } },
  })
}

/** 在共享快照中把站点资源条目标记为指定阶段，保留其他字段。 */
function markItemState(current: SystemUpdateItemStatus, state: SystemUpdateState) {
  if (!status.value?.updates) return
  status.value = {
    ...status.value,
    updates: status.value.updates.map(entry => (entry.type === current.type ? { ...entry, state } : entry)),
  }
}

/** 经管理员确认后申请安装站点资源，并等待服务恢复后刷新页面。 */
async function confirmInstall(current: SystemUpdateItemStatus) {
  if (actionBusy.value) return
  const confirmed = await createConfirm({
    type: 'warn',
    title: t('systemUpdate.resourcesRestartTitle'),
    content: t('systemUpdate.resourcesRestartDescription'),
  })
  if (!confirmed) return

  actionPending.value = true
  startSystemRestart()
  try {
    await api.post<null>('system/update/install', { target: current.type })
    markItemState(current, 'installing')
    pollServiceRecovery()
  } catch (error) {
    console.error('[SystemUpdate] 启动安装失败', error)
    finishSystemRestart()
    actionPending.value = false
    toast.error(t('systemUpdate.installFailed'))
  }
}

/** 头像菜单与卡片复用同一更新流程；下载前额外确认一次。 */
async function handleMenuUpdate() {
  const current = item.value
  if (actionBusy.value || !current || !['available', 'ready'].includes(current.state)) return
  if (current.state === 'ready') {
    await runUpdate(current)
    return
  }
  const confirmed = await createConfirm({
    type: 'warn',
    title: t('systemUpdate.resourcesDownloadTitle'),
    content: t('systemUpdate.resourcesDownloadDescription'),
  })
  if (confirmed) await runUpdate(current)
}

/** 服务重启后强制刷新，确保页面读取应用新站点资源后的状态。 */
function pollServiceRecovery(attempt = 0) {
  if (attempt >= 90) {
    finishSystemRestart()
    actionPending.value = false
    toast.error(t('app.restartTimeout'))
    return
  }
  clearRestartTimer()
  restartTimer = setTimeout(
    async () => {
      try {
        await api.get<null>('system/ping', { timeout: 3000, feedback: 'silent' })
        finishSystemRestart()
        window.location.reload()
      } catch (error) {
        console.debug('[SystemUpdate] 等待服务重启完成', error)
        pollServiceRecovery(attempt + 1)
      }
    },
    attempt === 0 ? 5000 : 3000,
  )
}

/** 失败阶段优先展示操作结果，允许重试不代表仍处于发现更新阶段。 */
function titleFor(current: SystemUpdateItemStatus): string {
  if (current.state === 'failed') return t('systemUpdate.failedTitle')
  return current.state === 'ready' ? t('systemUpdate.resourcesReadyTitle') : t('systemUpdate.resourcesAvailableTitle')
}

/** 说明站点资源更新在下载前或安装前的操作效果。 */
function descriptionFor(current: SystemUpdateItemStatus): string {
  return current.state === 'ready'
    ? t('systemUpdate.resourcesReadyDescription')
    : t('systemUpdate.resourcesAvailableDescription')
}

/** 分别展示认证和索引资源的目标版本。 */
function versionLines(current: SystemUpdateItemStatus): string[] {
  const lines: string[] = []
  if (current.auth_version)
    lines.push(
      `${t('systemUpdate.authResourceLabel')}: ${current.current_auth_version || ''} → ${current.auth_version}`,
    )
  if (current.indexer_version)
    lines.push(
      `${t('systemUpdate.indexerResourceLabel')}: ${current.current_indexer_version || ''} → ${current.indexer_version}`,
    )
  return lines
}

watch(
  () => props.enabled,
  enabled => {
    if (enabled) startPolling()
    else {
      stopPolling()
      clearReminderTimer()
    }
  },
  { immediate: true },
)

watch(
  () => (item.value ? itemVersion(item.value) : ''),
  () => {
    reminderClock.value = Date.now()
    scheduleReminderExpiry()
  },
)

onBeforeUnmount(() => {
  if (props.enabled) stopPolling()
  window.removeEventListener(SYSTEM_UPDATE_MENU_EVENT, handleMenuUpdate)
  clearRestartTimer()
  clearReminderTimer()
})

window.addEventListener(SYSTEM_UPDATE_MENU_EVENT, handleMenuUpdate)
</script>

<template>
  <Transition name="system-update-prompt">
    <VCard
      v-if="visible && visibleItem"
      class="system-update-prompt"
      :class="{ 'system-update-prompt--avoid-agent': props.avoidAgentAssistant }"
      :style="promptStyle"
    >
      <div class="system-update-prompt__section">
        <div class="system-update-prompt__accent" />
        <VCardItem>
          <template #prepend>
            <VAvatar color="info" variant="tonal" size="38">
              <VIcon icon="mdi-database-cog-outline" size="22" />
            </VAvatar>
          </template>
          <div class="system-update-prompt__heading">
            <VCardTitle class="system-update-prompt__title">{{ titleFor(visibleItem) }}</VCardTitle>
            <span class="system-update-prompt__badge">RESOURCE</span>
          </div>
          <div v-if="versionLines(visibleItem).length" class="system-update-prompt__versions">
            <span v-for="line in versionLines(visibleItem)" :key="line">{{ line }}</span>
          </div>
        </VCardItem>

        <VCardText v-if="visibleItem.state === 'available'" class="pt-1">{{ descriptionFor(visibleItem) }}</VCardText>

        <VCardText v-else-if="visibleItem.state === 'downloading'" class="pt-1">
          <div class="d-flex justify-space-between text-body-2 mb-2">
            <span>{{ t('systemUpdate.downloading') }}</span>
            <span>{{ visibleItem.progress }}%</span>
          </div>
          <VProgressLinear :model-value="visibleItem.progress" color="info" height="6" rounded />
          <div class="text-caption text-medium-emphasis mt-2">
            {{ formatBytes(visibleItem.downloaded_bytes) }} / {{ formatBytes(visibleItem.total_bytes) }}
          </div>
        </VCardText>

        <VCardText v-else-if="visibleItem.state === 'ready'" class="pt-1">{{ descriptionFor(visibleItem) }}</VCardText>

        <VCardText v-else-if="visibleItem.state === 'installing'" class="pt-1 d-flex align-center ga-3">
          <VProgressCircular indeterminate color="primary" size="22" width="2" />
          <span>{{ t('systemUpdate.installing') }}</span>
        </VCardText>

        <VCardText v-else-if="visibleItem.state === 'failed'" class="pt-1 text-error">{{
          visibleItem.error || t('systemUpdate.downloadFailed')
        }}</VCardText>

        <VCardActions class="px-4 pb-4 pt-0">
          <VBtn
            v-if="itemVersion(visibleItem)"
            class="system-update-prompt__ignore"
            variant="text"
            @click="ignoreVersion(visibleItem)"
          >
            {{ t('systemUpdate.ignoreVersion') }}
          </VBtn>
          <div class="system-update-prompt__commands">
            <VBtn
              v-if="['available', 'ready'].includes(visibleItem.state)"
              variant="text"
              @click="postpone(visibleItem)"
            >
              {{ t(visibleItem.state === 'ready' ? 'systemUpdate.restartLater' : 'systemUpdate.later') }}
            </VBtn>
            <VBtn
              class="system-update-prompt__primary"
              color="primary"
              :disabled="actionBusy"
              :aria-busy="actionBusy"
              @click="runUpdate(visibleItem)"
            >
              <VProgressCircular
                v-if="actionBusy"
                class="mr-2"
                color="currentColor"
                indeterminate
                :size="18"
                :width="2"
                aria-hidden="true"
              />
              <VIcon
                v-else
                :icon="
                  visibleItem.state === 'ready'
                    ? 'mdi-restart'
                    : visibleItem.state === 'failed'
                      ? 'mdi-refresh'
                      : 'mdi-download'
                "
                start
              />
              {{ t(actionLabel(visibleItem.state)) }}
            </VBtn>
          </div>
        </VCardActions>
      </div>
    </VCard>
  </Transition>
</template>

<style scoped>
.system-update-prompt {
  --system-update-footer-height: env(safe-area-inset-bottom, 0px);
  --system-update-prompt-bottom-gap: 20px;

  position: fixed;
  /* 更新提醒属于页面浮层，必须低于 Vuetify 确认对话框及其遮罩（2400）。 */
  z-index: 2000;
  right: max(20px, env(safe-area-inset-right));
  bottom: calc(var(--system-update-footer-height) + var(--system-update-prompt-bottom-gap));
  width: min(400px, calc(100vw - 32px));
  max-height: min(
    80vh,
    calc(
      100vh - var(--system-update-footer-height) - var(--system-update-prompt-bottom-gap) -
        max(16px, env(safe-area-inset-top, 0px))
    )
  );
  max-height: min(
    680px,
    calc(
      100dvh - var(--system-update-footer-height) - var(--system-update-prompt-bottom-gap) -
        max(16px, env(safe-area-inset-top, 0px))
    )
  );
  overflow-y: auto;
  border: var(--app-overlay-border);
  border-radius: var(--app-overlay-radius) !important;
  box-shadow: var(--app-overlay-shadow);
  background: color-mix(in srgb, rgb(var(--v-theme-surface)) 92%, rgb(var(--v-theme-primary)) 8%);
}

.system-update-prompt__section {
  position: relative;
  overflow: hidden;
}

.system-update-prompt__accent {
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(var(--v-theme-primary), 0.42) 32%,
    rgba(var(--v-theme-primary), 0.9) 50%,
    transparent
  );
  opacity: 0.9;
}

.system-update-prompt__heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.system-update-prompt__badge {
  flex: 0 0 auto;
  padding: 3px 7px;
  border: 1px solid rgba(var(--v-theme-primary), 0.28);
  border-radius: 999px;
  color: var(--mp-primary-fg);
  font-size: 0.58rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.system-update-prompt__versions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 5px;
}

.system-update-prompt__versions span {
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 0.74rem;
}

.system-update-prompt__title {
  flex: 1 1 auto;
  font-size: 1rem;
  line-height: 1.35;
  min-width: 0;
}

.system-update-prompt--avoid-agent {
  bottom: calc(var(--system-update-footer-height) + 220px);
}

.system-update-prompt :deep(.v-card-text) {
  overflow-wrap: anywhere;
}

.system-update-prompt :deep(.v-card-item__content) {
  min-width: 0;
}

.system-update-prompt :deep(.v-card-actions) {
  flex-wrap: wrap;
  gap: 8px;
  padding-inline: 20px !important;
}

.system-update-prompt :deep(.v-card-actions .v-btn) {
  min-width: 88px;
  border-radius: 10px;
  font-weight: 600;
  letter-spacing: 0;
}

/* 短标签不沿用其他操作的最小宽度，给小屏重启按钮留出空间。 */
.system-update-prompt :deep(.v-card-actions .system-update-prompt__ignore) {
  min-width: 52px;
}

.system-update-prompt__commands {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-inline-start: auto;
}

.system-update-prompt :deep(.v-card-actions .v-btn:not(.system-update-prompt__primary)) {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.system-update-prompt :deep(.v-card-actions .system-update-prompt__primary) {
  min-width: 108px;
  background: linear-gradient(135deg, rgba(var(--v-theme-primary), 0.72), rgb(var(--v-theme-primary)));
  color: #fff !important;
  box-shadow: 0 6px 16px rgba(var(--v-theme-primary), 0.24);
}

.system-update-prompt :deep(.v-card-actions .system-update-prompt__primary .v-btn__content) {
  color: inherit !important;
}

/* 禁用时保留文字和进度图标的对比度，用背景和阴影区分可操作状态。 */
.system-update-prompt :deep(.v-card-actions .system-update-prompt__primary.v-btn--disabled) {
  background: rgba(var(--v-theme-on-surface), 0.12);
  color: rgba(var(--v-theme-on-surface), 0.72) !important;
  box-shadow: none;
  opacity: 1;
}

.system-update-prompt-enter-active,
.system-update-prompt-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}

.system-update-prompt-enter-from,
.system-update-prompt-leave-to {
  opacity: 0;
  transform: translateY(12px);
}

@media (max-width: 600px) {
  .system-update-prompt {
    --system-update-prompt-bottom-gap: 16px;

    right: 16px;
  }

  /* 320px 屏幕下也为三个操作保留一行，仍允许较长译文自然换行。 */
  .system-update-prompt :deep(.v-card-actions) {
    gap: 6px;
    padding-inline: 12px !important;
  }

  .system-update-prompt__commands {
    gap: 6px;
  }

  .system-update-prompt--avoid-agent {
    bottom: calc(var(--system-update-footer-height) + 210px);
  }
}
</style>
