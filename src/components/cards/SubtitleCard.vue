<script lang="ts" setup>
import type { PropType } from 'vue'
import { formatDateDifference, formatFileSize } from '@/@core/utils/formatters'
import api from '@/api'
import type { SubtitleInfo } from '@/api/types'
import { getCachedSiteIcon } from '@/utils/siteIconCache'
import { useGlobalSettingsStore } from '@/stores'
import { getDisplayImageUrl } from '@/utils/imageUtils'

// 输入参数
const props = defineProps({
  subtitle: Object as PropType<SubtitleInfo>,
  width: String,
})
const globalSettingsStore = useGlobalSettingsStore()

// 字幕信息
const subtitle = ref(props.subtitle)

// 站点图标
const siteIcon = ref('')

// 查询站点图标
async function getSiteIcon() {
  if (!subtitle.value?.site) {
    siteIcon.value = ''
    return
  }

  try {
    const icon = await getCachedSiteIcon(subtitle.value.site, async () => {
      try {
        const response = await api.get<{ icon?: string }>(`site/icon/${subtitle.value?.site}`, { feedback: 'silent' })
        return response?.icon || ''
      } catch (error) {
        console.error('Failed to load site icon:', error)
        return ''
      }
    })
    siteIcon.value = getDisplayImageUrl(icon, globalSettingsStore.globalSettings.GLOBAL_IMAGE_CACHE)
  } catch (error) {
    console.error('Failed to load site icon:', error)
    siteIcon.value = ''
  }
}

// 字幕语言图标可能来自站点外链，展示时统一遵循全局图片缓存开关。
const languageIconUrl = computed(() =>
  getDisplayImageUrl(subtitle.value?.language_icon || '', globalSettingsStore.globalSettings.GLOBAL_IMAGE_CACHE),
)

// 打开字幕详情页面
function openSubtitleDetail() {
  if (!subtitle.value?.page_url) return
  window.open(subtitle.value.page_url, '_blank')
}

// 打开字幕举报页面
function openReportPage() {
  if (!subtitle.value?.report_url) return
  window.open(subtitle.value.report_url, '_blank')
}

watch(
  () => props.subtitle,
  value => {
    subtitle.value = value
    getSiteIcon()
  },
  { immediate: true },
)
</script>

<template>
  <!-- 站点字幕下载已删除：卡片只展示搜索结果，详情与举报按钮跳转到站点页面。 -->
  <div class="subtitle-card-area h-full">
    <VCard
      :width="props.width || '100%'"
      variant="flat"
      class="h-full d-flex flex-column overflow-hidden subtitle-card"
    >
      <VCardItem class="pt-3 pb-0">
        <div class="d-flex justify-space-between align-center flex-wrap gap-2 mb-2">
          <div class="d-flex align-center min-w-0">
            <VImg
              v-if="siteIcon"
              :src="siteIcon"
              :alt="subtitle?.site_name"
              class="mr-2 rounded"
              width="20"
              height="20"
            />
            <VAvatar v-else size="20" class="mr-2 text-caption bg-surface-variant" color="surface-variant">
              {{ subtitle?.site_name?.substring(0, 1) }}
            </VAvatar>
            <span class="font-weight-bold text-body-2 text-truncate">{{ subtitle?.site_name }}</span>
          </div>

          <div class="d-flex align-center gap-2">
            <VChip v-if="subtitle?.season_episode" size="x-small" color="secondary" variant="tonal" class="rounded-sm">
              {{ subtitle.season_episode }}
            </VChip>
            <VChip v-if="subtitle?.language" size="x-small" color="info" variant="tonal" class="rounded-sm">
              <VImg
                v-if="languageIconUrl"
                :src="languageIconUrl"
                :alt="subtitle.language"
                width="14"
                height="14"
                class="me-1"
              />
              {{ subtitle.language }}
            </VChip>
          </div>
        </div>
      </VCardItem>

      <VCardText class="d-flex flex-column flex-grow-1 pa-3 overflow-hidden">
        <div class="text-subtitle-2 text-high-emphasis font-weight-medium mb-2 break-all" :title="subtitle?.title">
          {{ subtitle?.title }}
        </div>

        <div
          v-if="subtitle?.description"
          class="text-body-2 text-medium-emphasis mb-2 break-all"
          :title="subtitle?.description"
        >
          {{ subtitle.description }}
        </div>

        <div class="d-flex flex-wrap align-center gap-2 mb-2">
          <span
            v-if="subtitle?.pubdate || subtitle?.date_elapsed"
            class="d-flex align-center text-sm text-medium-emphasis"
          >
            <VIcon size="small" color="grey" icon="mdi-clock-outline" class="me-1"></VIcon>
            {{ subtitle?.date_elapsed || formatDateDifference(subtitle.pubdate || '') }}
          </span>
          <span v-if="subtitle?.grabs !== undefined" class="d-flex align-center text-sm text-medium-emphasis">
            <VIcon size="small" color="primary" icon="mdi-download-outline" class="me-1"></VIcon>
            {{ subtitle.grabs }}
          </span>
          <span v-if="subtitle?.uploader" class="d-flex align-center text-sm text-medium-emphasis">
            <VIcon size="small" color="grey" icon="mdi-account-outline" class="me-1"></VIcon>
            {{ subtitle.uploader }}
          </span>
        </div>

        <div class="d-flex flex-wrap gap-1">
          <VChip v-if="subtitle?.torrent_id" size="x-small" variant="tonal" class="rounded-sm">
            TID {{ subtitle.torrent_id }}
          </VChip>
          <VChip v-if="subtitle?.subtitle_id" size="x-small" variant="tonal" class="rounded-sm">
            SID {{ subtitle.subtitle_id }}
          </VChip>
        </div>
      </VCardText>

      <VCardActions class="border-t border-opacity-10 mt-auto pa-2">
        <VChip v-if="subtitle?.size" color="primary" size="x-small" variant="elevated" class="rounded-sm">
          {{ formatFileSize(subtitle.size) }}
        </VChip>
        <VSpacer />
        <VBtn v-if="subtitle?.report_url" icon size="small" variant="text" color="warning" @click.stop="openReportPage">
          <VIcon icon="mdi-alert-outline"></VIcon>
        </VBtn>
        <VBtn
          v-if="subtitle?.page_url"
          icon
          size="small"
          variant="text"
          color="primary"
          @click.stop="openSubtitleDetail"
        >
          <VIcon icon="mdi-information-outline"></VIcon>
        </VBtn>
      </VCardActions>
    </VCard>
  </div>
</template>

<style scoped>
.subtitle-card-area {
  inline-size: 100%;
}

.subtitle-card {
  border: var(--app-card-light-border);
}
</style>
