<script lang="ts" setup>
import type { PropType } from 'vue'
import { formatDateDifference, formatFileSize } from '@/@core/utils/formatters'
import api from '@/api'
import type { SubtitleInfo } from '@/api/types'
import { getCachedSiteIcon } from '@/utils/siteIconCache'
import { useGlobalSettingsStore } from '@/stores'
import { getDisplayImageUrl } from '@/utils/imageUtils'
import { useDisplay } from 'vuetify'

const display = useDisplay()
const isDesktopLayout = computed(() => display.mdAndUp.value)

// 输入参数
const props = defineProps({
  subtitle: Object as PropType<SubtitleInfo>,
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
  <!-- 站点字幕下载已删除：列表项只展示搜索结果，详情与举报按钮跳转到站点页面。 -->
  <div class="subtitle-item-area w-100">
    <VListItem
      class="pa-3 subtitle-item overflow-hidden"
      :class="{
        'mb-2 rounded': !isDesktopLayout,
        'subtitle-item--desktop': isDesktopLayout,
      }"
    >
      <template #prepend>
        <div class="d-flex flex-column align-center pr-3" :title="subtitle?.site_name">
          <VImg
            v-if="siteIcon"
            :src="siteIcon"
            :alt="subtitle?.site_name"
            class="rounded mb-1 site-icon"
            width="32"
            height="32"
          />
          <VAvatar
            v-else
            size="32"
            class="mb-1 text-caption bg-primary-lighten-4 text-primary font-weight-bold site-icon"
          >
            {{ subtitle?.site_name?.substring(0, 1) }}
          </VAvatar>
        </div>
      </template>

      <VListItemTitle class="whitespace-normal">
        <div class="d-flex flex-row flex-wrap align-center gap-2 mb-2">
          <span class="text-h6 font-weight-bold me-1">{{ subtitle?.site_name }}</span>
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

        <div class="text-subtitle-2 font-weight-medium mb-2 break-all" :title="subtitle?.title">
          {{ subtitle?.title }}
        </div>

        <div
          v-if="subtitle?.description"
          class="text-body-2 text-medium-emphasis mb-2 break-all"
          :title="subtitle.description"
        >
          {{ subtitle.description }}
        </div>

        <div class="d-flex flex-wrap gap-2 mb-2">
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
      </VListItemTitle>

      <template #append>
        <div class="d-flex flex-column align-end gap-2">
          <VChip v-if="subtitle?.size" color="primary" size="x-small" variant="elevated" class="rounded-sm">
            {{ formatFileSize(subtitle.size) }}
          </VChip>
          <div class="d-flex align-center">
            <VBtn
              v-if="subtitle?.report_url"
              icon
              size="small"
              variant="text"
              color="warning"
              @click.stop="openReportPage"
            >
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
          </div>
        </div>
      </template>
    </VListItem>
  </div>
</template>

<style scoped>
.subtitle-item-area {
  inline-size: 100%;
}

.subtitle-item {
  border: var(--app-card-light-border);
}

.subtitle-item--desktop {
  border-radius: 0 !important;
  background: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  padding-inline: 16px !important;
  transition: background-color 150ms ease;
}

.subtitle-item--desktop :deep(.v-list-item__overlay) {
  opacity: 0 !important;
}

.subtitle-item--desktop {
  border: 0;
}
</style>
