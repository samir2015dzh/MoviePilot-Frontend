<script setup lang="ts">
import type { Plugin } from '@/api/types'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'

const LoggingView = defineAsyncComponent(() => import('@/views/system/LoggingView.vue'))

const { t } = useI18n()
const display = useDisplay()

// 传入插件时显示该插件的日志，否则显示主程序日志。
const props = defineProps<{ plugin?: Plugin }>()

const emit = defineEmits(['close'])

const visible = defineModel<boolean>({ default: true })

watch(visible, value => {
  if (!value) emit('close')
})

const pluginId = computed(() => props.plugin?.id?.toLowerCase())
const title = computed(() => (props.plugin ? t('plugin.logTitle') : t('shortcut.log.subtitle')))
const logfile = computed(() => (props.plugin ? `plugins/${pluginId.value}.log` : 'moviepilot.log'))

/** 在新窗口下载日志，或查看完整的原始日志。 */
function openLog(download: boolean) {
  const path = download
    ? `/download/${props.plugin ? pluginId.value : 'moviepilot'}`
    : `?length=-1${props.plugin ? `&logfile=${logfile.value}` : ''}`
  window.open(`${import.meta.env.VITE_API_BASE_URL}system/logging${path}`, '_blank', 'noopener')
}
</script>

<template>
  <VDialog
    v-if="visible"
    v-model="visible"
    :scrollable="display.mdAndUp.value"
    :max-width="plugin ? '72rem' : '80rem'"
    :fullscreen="!display.mdAndUp.value"
  >
    <VCard class="logging-dialog-card">
      <VDialogCloseBtn v-model="visible" />
      <VCardItem class="logging-dialog-header">
        <VCardTitle class="logging-dialog-title">
          <span class="logging-dialog-title__main">
            <VIcon icon="mdi-file-document" class="me-2 flex-shrink-0" />
            <span class="text-truncate">{{ title }}</span>
          </span>
          <span class="logging-dialog-title__actions">
            <button
              type="button"
              class="logging-dialog-action"
              :aria-label="t('common.download')"
              @click="openLog(true)"
            >
              <VChip color="grey-darken-1" size="small">
                <VIcon icon="mdi-download" size="small" start />
                {{ t('common.download') }}
              </VChip>
            </button>
            <button
              type="button"
              class="logging-dialog-action"
              :aria-label="t('common.openInNewWindow')"
              @click="openLog(false)"
            >
              <VChip color="grey-darken-1" size="small">
                <VIcon icon="mdi-open-in-new" size="small" start />
                {{ t('common.openInNewWindow') }}
              </VChip>
            </button>
          </span>
        </VCardTitle>
      </VCardItem>
      <VDivider />
      <VCardText class="logging-dialog-content pa-0">
        <LoggingView :logfile="logfile" />
      </VCardText>
    </VCard>
  </VDialog>
</template>

<style lang="scss" src="@/styles/logging-dialog.scss"></style>
