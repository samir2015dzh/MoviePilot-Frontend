<script setup lang="ts">
import MediaCardListView from './MediaCardListView.vue'
import api from '@/api'
import personIcon from '@images/misc/person.png'
import type { Person } from '@/api/types'
import NoDataFound from '@/components/states/NoDataFound.vue'
import { useI18n } from 'vue-i18n'
import { useGlobalSettingsStore } from '@/stores'
import { getDisplayImageUrl, getTmdbImageUrl } from '@/utils/imageUtils'

// 国际化
const { t } = useI18n()

// 输入参数
const personProps = defineProps({
  personid: String,
  type: String,
  source: String,
})

// 从 provide 中获取全局设置
// 全局设置
const globalSettingsStore = useGlobalSettingsStore()
const globalSettings = globalSettingsStore.globalSettings

// 媒体详情
const personDetail = ref<Person>({} as Person)

// 是否已加载完成
const isRefreshed = ref(false)

// 人物图片是否加载
const isImageLoaded = ref(false)

// 调用API查询详情
async function getPersonDetail() {
  if (!personProps.personid) return

  try {
    if (personProps.source === 'themoviedb') {
      personDetail.value = await api.get(`tmdb/person/${personProps.personid}`)
    } else if (personProps.source === 'douban') {
      personDetail.value = await api.get(`douban/person/${personProps.personid}`)
    }
  } catch (error) {
    console.error(error)
  } finally {
    // 失败也要结束加载状态，否则页面一直转圈，看不到出错提示。
    isRefreshed.value = true
  }
}

// 人物图片地址
function getPersonImage() {
  let url: string | undefined
  if (personProps.source === 'themoviedb') {
    if (!personDetail.value?.profile_path) return personIcon
    url = getTmdbImageUrl(personDetail.value?.profile_path, 'w600_and_h900_bestv2', globalSettings.TMDB_IMAGE_DOMAIN)
  } else if (personProps.source === 'douban') {
    if (!personDetail.value?.avatar) return personIcon
    if (typeof personDetail.value?.avatar === 'object') {
      url = personDetail.value?.avatar?.normal
    } else {
      url = personDetail.value?.avatar
    }
  } else {
    return personIcon
  }
  if (!url) return personIcon
  return getDisplayImageUrl(url, globalSettings.GLOBAL_IMAGE_CACHE)
}

// 将别名数组拆分为、分隔的字符串
function getAlsoKnownAs() {
  if (!personDetail.value?.also_known_as) return ''
  if (personProps.source === 'themoviedb') {
    return t('person.alias') + personDetail.value.also_known_as.join('、')
  } else {
    return personDetail.value.also_known_as.join('，')
  }
}

// 参演作品路由地址
function getPersonCreditsPath() {
  const apipath = personProps.source === 'douban' ? 'douban' : 'tmdb'
  return `/browse/${apipath}/person/credits/${personDetail.value.id}?title=${t('person.credits')}`
}

// 参演作品API路径
function getPersonCreditsApiPath() {
  const apipath = personProps.source === 'douban' ? 'douban' : 'tmdb'
  return `${apipath}/person/credits/${personDetail.value.id}`
}

onBeforeMount(() => {
  getPersonDetail()
})
</script>

<template>
  <LoadingBanner v-if="!isRefreshed" class="mt-12" />
  <div v-if="personDetail.id" class="person-page max-w-8xl mx-auto px-4">
    <section class="person-overview-card mt-4 mb-8">
      <div class="relative z-10 flex flex-col items-center flex-md-row">
        <VAvatar
          size="200"
          :class="{
            'person-avatar--loaded': isImageLoaded,
          }"
        >
          <VImg :src="getPersonImage()" cover @load="isImageLoaded = true" />
        </VAvatar>
        <div class="ms-3">
          <h1 class="text-3xl lg:text-4xl text-center text-lg-left">
            {{ personDetail.name }}
          </h1>
          <div class="mt-1 mb-2 space-y-1 text-xs sm:text-sm lg:text-base text-center text-lg-left">
            <div>
              <span v-if="personDetail.birthday" class="num">{{ personDetail.birthday }}</span>
              <span v-if="personDetail.place_of_birth"> | </span>
              <span v-if="personDetail.place_of_birth">{{ personDetail.place_of_birth }}</span>
            </div>
            <div v-if="personDetail.also_known_as">{{ getAlsoKnownAs() }}</div>
          </div>
        </div>
      </div>
      <div v-if="personDetail.biography" class="relative text-left mt-4">
        <div class="group outline-none ring-0" role="button" tabindex="-1">
          <p class="pt-2 text-sm lg:text-base" style="overflow-wrap: break-word">
            {{ personDetail.biography }}
          </p>
        </div>
      </div>
    </section>
    <div class="person-credits-section">
      <div class="slider-header">
        <RouterLink :to="getPersonCreditsPath()" class="slider-title">
          <span>{{ t('person.credits') }}</span>
          <VIcon icon="mdi-arrow-right-circle-outline" class="ms-1" />
        </RouterLink>
      </div>
      <MediaCardListView :apipath="getPersonCreditsApiPath()" />
    </div>
  </div>
  <NoDataFound
    v-if="!personDetail.id && isRefreshed"
    error-code="500"
    :error-title="t('error.title')"
    :error-description="t('error.networkError')"
  />
</template>

<style scoped>
.person-page {
  padding-block-end: var(--mp-bottom-clearance);
}

.person-avatar--loaded {
  border: 1px solid var(--mp-border);
}

.person-credits-section {
  margin-block-start: 2rem;
}
</style>
