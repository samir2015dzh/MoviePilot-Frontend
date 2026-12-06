<script lang="ts" setup>
import type { PropType } from 'vue'
import type { Context } from '@/api/types'
import { isNullOrEmptyObject } from '@/@core/utils'
import { useGlobalSettingsStore } from '@/stores'
import { getDisplayImageUrl } from '@/utils/imageUtils'

const globalSettingsStore = useGlobalSettingsStore()

// 输入参数
const props = defineProps({
  context: Object as PropType<Context>,
})

// 识别出的影视名称。
const recognizedName = computed(() => props.context?.meta_info?.name)

// TMDB图片转换为w500大小
function getW500Image(url = '') {
  if (!url) return ''
  return url.replace('original', 'w500')
}

// 打开TMDB详情页面
function openTmdbPage(type: string, tmdbId: number) {
  if (!type || !tmdbId) return

  const url = `https://www.themoviedb.org/${type === '电影' ? 'movie' : 'tv'}/${tmdbId}`
  window.open(url, '_blank')
}

// 识别海报使用全局图片缓存开关。
const mediaPoster = computed(() =>
  getDisplayImageUrl(
    getW500Image(props.context?.media_info?.poster_path || ''),
    globalSettingsStore.globalSettings.GLOBAL_IMAGE_CACHE,
  ),
)
</script>

<template>
  <div v-show="context">
    <VCol>
      <div v-if="recognizedName" class="d-flex justify-space-between flex-wrap flex-md-nowrap flex-column flex-md-row">
        <div v-if="mediaPoster" class="ma-auto">
          <VImg
            width="10rem"
            aspect-ratio="2/3"
            class="object-cover aspect-w-2 aspect-h-3 rounded-lg media-info-cover-frame"
            :src="mediaPoster"
            cover
          >
            <template #placeholder>
              <div class="w-full h-full">
                <VSkeletonLoader class="object-cover aspect-w-2 aspect-h-3" />
              </div>
            </template>
          </VImg>
        </div>
        <div class="flex-grow">
          <VCardItem class="pb-1 px-8 px-md-4 pe-md-8">
            <div class="text-center text-md-left text-h6 font-weight-bold line-clamp-2 overflow-hidden text-ellipsis">
              {{ context?.media_info?.title || recognizedName }}
              <span v-if="context?.meta_info?.season_episode" class="text-sm text-medium-emphasis align-top num">
                {{ context?.meta_info?.season_episode }}
              </span>
            </div>
            <VCardSubtitle class="text-center text-md-left num">
              {{ context?.media_info?.year || context?.meta_info?.year }}
            </VCardSubtitle>
          </VCardItem>

          <VCardText
            v-if="context?.media_info?.overview"
            class="line-clamp-4 overflow-hidden text-ellipsis text-center text-md-left"
          >
            {{ context?.media_info?.overview }}
          </VCardText>

          <VCardItem class="text-center text-md-left">
            <!-- 类型 -->
            <VChip
              v-if="context?.media_info?.type || context?.meta_info?.type"
              variant="tonal"
              color="info"
              class="me-1 mb-1"
            >
              {{ context?.media_info?.type || context?.meta_info?.type }}
            </VChip>
            <!-- 二级分类 -->
            <VChip v-if="context?.media_info?.category" variant="tonal" color="info" class="me-1 mb-1">
              {{ context?.media_info?.category }}
            </VChip>
            <!-- TMDBID -->
            <VChip
              v-if="context?.media_info?.tmdb_id"
              variant="tonal"
              color="success"
              class="me-1 mb-1 num"
              @click="openTmdbPage(context?.media_info?.type || '', context?.media_info?.tmdb_id)"
            >
              {{ context?.media_info?.tmdb_id }}
            </VChip>
            <!-- meta_info -->
            <VChip v-if="context?.meta_info?.web_source" variant="tonal" color="primary" class="me-1 mb-1">
              {{ context?.meta_info?.web_source }}
            </VChip>
            <VChip v-if="context?.meta_info?.edition" variant="tonal" color="error" class="me-1 mb-1">
              {{ context?.meta_info?.edition }}
            </VChip>
            <VChip v-if="context?.meta_info?.resource_pix" variant="tonal" color="error" class="me-1 mb-1">
              {{ context?.meta_info?.resource_pix }}
            </VChip>
            <VChip v-if="context?.meta_info?.video_encode" variant="tonal" color="warning" class="me-1 mb-1">
              {{ context?.meta_info?.video_encode }}
            </VChip>
            <VChip v-if="context?.meta_info?.audio_encode" variant="tonal" color="warning" class="me-1 mb-1">
              {{ context?.meta_info?.audio_encode }}
            </VChip>
            <VChip v-if="context?.meta_info?.resource_team" variant="tonal" color="secondary" class="me-1 mb-1">
              {{ context?.meta_info?.resource_team }}
            </VChip>
          </VCardItem>
        </div>
      </div>
      <VAlert v-if="!recognizedName" icon="mdi-alert-circle-outline"> 识别失败，无法识别到有效信息！ </VAlert>
    </VCol>
    <VExpansionPanels v-show="!isNullOrEmptyObject(context?.meta_info.apply_words)">
      <VExpansionPanel>
        <VExpansionPanelTitle> 识别词应用详情 </VExpansionPanelTitle>
        <VExpansionPanelText>
          <VChip variant="elevated" class="me-1 mb-1 break-all" color="primary">
            {{ context?.meta_info.org_string }}
          </VChip>
          <VChip
            v-for="(val, key) in context?.meta_info.apply_words"
            :key="key"
            :val="val"
            variant="outlined"
            color="info"
            class="me-1 mb-1 break-all"
          >
            {{ val }}
          </VChip>
        </VExpansionPanelText>
      </VExpansionPanel>
    </VExpansionPanels>
  </div>
</template>

<style scoped>
.media-info-cover-frame {
  border: 1px solid var(--mp-border);
}
</style>
