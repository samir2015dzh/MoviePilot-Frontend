<script setup lang="ts">
import { getApiErrorMessage } from '@/api'
import {
  clearPluginInstanceLogLevel,
  getPluginInstanceLogLevels,
  setPluginInstanceLogLevel,
} from '@/api/pluginLogLevel'
import type { Plugin, PluginInstanceLogLevel } from '@/api/types'
import { useI18n } from 'vue-i18n'
import { useToast } from 'vue-toastification'
import { useDisplay } from 'vuetify'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: true,
  },
  plugin: {
    type: Object as PropType<Plugin>,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue', 'close'])

const { mdAndUp } = useDisplay()
const { t, locale } = useI18n()
const $toast = useToast()

const visible = computed({
  get: () => props.modelValue,
  set: value => {
    emit('update:modelValue', value)
    if (!value) emit('close')
  },
})

const pluginId = computed(() => props.plugin?.id ?? '')

const loading = ref(false)
const loadFailed = ref(false)
const saving = ref(false)
const current = ref<PluginInstanceLogLevel | null>(null)
const form = reactive({ level: 'INFO', expiresAt: '' })
// 请求代际：刷新与重试可能叠在一起，只有最后发出的那次结果算数
let generation = 0

// 与系统设置里的全局日志等级取同一组选项，避免两处等级名对不上
const levelItems = computed(() => [
  { title: t('setting.system.logLevelItems.debug'), value: 'DEBUG' },
  { title: t('setting.system.logLevelItems.info'), value: 'INFO' },
  { title: t('setting.system.logLevelItems.warning'), value: 'WARNING' },
  { title: t('setting.system.logLevelItems.error'), value: 'ERROR' },
  { title: t('setting.system.logLevelItems.critical'), value: 'CRITICAL' },
])

/** 把 ISO 时间转换为 datetime-local 输入框可直接使用的本地时间字符串。 */
function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * 把输入框里的本地时间转换为带时区的 ISO 字符串，空值表示不设置失效时间。
 *
 * 必须带时区：后端把不带时区的失效时间按 UTC 解读，直接送 datetime-local 的裸本地
 * 时间会让覆盖提前或推迟若干小时失效。
 */
function fromDatetimeLocalValue(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** 格式化展示用的日期时间。 */
function formatDateTime(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale.value)
}

/** 读取插件当前的日志等级；表单默认展示已配置等级，未配置时展示生效等级。 */
async function load() {
  if (!pluginId.value) return

  const request = ++generation
  loading.value = true
  loadFailed.value = false
  try {
    const overview = await getPluginInstanceLogLevels(pluginId.value)
    if (request !== generation) return
    // 总览首项固定是插件自身
    current.value = overview.instances?.[0] ?? null
    form.level = current.value?.configured_level || current.value?.effective_level || 'INFO'
    form.expiresAt = toDatetimeLocalValue(current.value?.expires_at)
  } catch (error) {
    console.error(error)
    if (request === generation) loadFailed.value = true
  } finally {
    if (request === generation) loading.value = false
  }
}

/** 提交日志等级覆盖，运行期立即生效。 */
async function submitLevel() {
  if (!current.value) return

  saving.value = true
  try {
    await setPluginInstanceLogLevel(pluginId.value, current.value.instance_id, {
      level: form.level,
      expires_at: fromDatetimeLocalValue(form.expiresAt),
    })
    $toast.success(t('plugin.logLevelSetSuccess'))
    await load()
  } catch (error) {
    console.error(error)
    $toast.error(
      t('plugin.logLevelSetFailed', { message: getApiErrorMessage(error) || t('common.serverConnectionFailed') }),
    )
  } finally {
    saving.value = false
  }
}

/** 清除日志等级覆盖，立即回落全局等级。 */
async function clearLevel() {
  if (!current.value) return

  saving.value = true
  try {
    await clearPluginInstanceLogLevel(pluginId.value, current.value.instance_id)
    $toast.success(t('plugin.logLevelClearSuccess'))
    await load()
  } catch (error) {
    console.error(error)
    $toast.error(
      t('plugin.logLevelClearFailed', { message: getApiErrorMessage(error) || t('common.serverConnectionFailed') }),
    )
  } finally {
    saving.value = false
  }
}

watch(
  pluginId,
  () => {
    current.value = null
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <VDialog v-if="visible" v-model="visible" scrollable max-width="36rem" :fullscreen="!mdAndUp">
    <VCard>
      <VDialogCloseBtn v-model="visible" />
      <VCardItem>
        <VCardTitle class="d-flex align-center ga-2 pe-8">
          <VIcon icon="mdi-tune-variant" />
          <span class="plugin-log-level-dialog__title">
            {{ t('plugin.logLevelTitle', { name: props.plugin?.plugin_name || props.plugin?.id }) }}
          </span>
        </VCardTitle>
      </VCardItem>
      <VDivider />

      <VCardText>
        <VAlert v-if="loadFailed" type="error" variant="tonal" :text="t('plugin.logLevelLoadFailed')">
          <template #append>
            <VBtn variant="text" color="error" @click="load">{{ t('common.retry') }}</VBtn>
          </template>
        </VAlert>
        <LoadingBanner v-else-if="!current && loading" class="my-8" />
        <template v-else-if="current">
          <div class="plugin-log-level-dialog__facts mb-4">
            <span>
              {{
                current.configured_level
                  ? t('plugin.logLevelConfigured', { level: current.configured_level })
                  : t('plugin.logLevelFollowGlobal')
              }}
            </span>
            <span>·</span>
            <span>{{ t('plugin.logLevelEffective', { level: current.effective_level }) }}</span>
            <template v-if="current.expires_at">
              <span>·</span>
              <span>{{ t('plugin.logLevelExpiresAt', { time: formatDateTime(current.expires_at) }) }}</span>
            </template>
          </div>
          <VRow>
            <VCol cols="12" md="6">
              <VSelect v-model="form.level" :items="levelItems" :label="t('plugin.logLevelSelectLabel')" hide-details />
            </VCol>
            <VCol cols="12" md="6">
              <VTextField
                v-model="form.expiresAt"
                type="datetime-local"
                :label="t('plugin.logLevelExpiresLabel')"
                :hint="t('plugin.logLevelExpiresHint')"
                persistent-hint
              />
            </VCol>
          </VRow>
        </template>
      </VCardText>
      <VCardActions v-if="current && !loadFailed" class="app-dialog-actions">
        <VBtn v-if="current.configured_level" color="warning" variant="text" :disabled="saving" @click="clearLevel">
          {{ t('plugin.logLevelClear') }}
        </VBtn>
        <VSpacer />
        <VBtn color="primary" variant="flat" class="px-5" :loading="saving" @click="submitLevel">
          {{ t('common.confirm') }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style scoped>
.plugin-log-level-dialog__title {
  overflow-wrap: anywhere;
  white-space: normal;
}

.plugin-log-level-dialog__facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  opacity: var(--v-medium-emphasis-opacity);
}
</style>
