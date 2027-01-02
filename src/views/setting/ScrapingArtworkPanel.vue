<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** 图片偏好；没有写进来的类型沿用默认规则。 */
export interface ScrapingArtwork {
  sources?: Record<string, string>
  names?: Record<string, string[]>
  season_locations?: Record<string, string[]>
  preferences?: { poster_resolution?: string; backdrop_resolution?: string; textless_backdrop?: boolean }
}

// 各类图片的说法与可选文件名；source 为沿用来源的文件名，video 开头的换成视频文件名。
const kinds = {
  movie_poster: ['moviePoster', ['poster', 'folder', 'cover', 'movie', 'video', 'video-poster']],
  movie_backdrop: ['movieBackdrop', ['source', 'backdrop', 'fanart', 'video-backdrop', 'video-fanart']],
  movie_logo: ['movieLogo', ['source', 'logo', 'clearlogo', 'video-logo', 'video-clearlogo']],
  movie_banner: ['movieBanner', ['banner', 'video-banner']],
  movie_thumb: ['movieThumb', ['source', 'thumb', 'landscape', 'video-thumb', 'video-landscape']],
  movie_clearart: ['movieClearart', ['clearart', 'video-clearart']],
  movie_disc: ['movieDisc', ['source', 'disc', 'cdart', 'video-disc', 'video-cdart']],
  tv_poster: ['tvPoster', ['poster', 'folder', 'cover']],
  tv_backdrop: ['tvBackdrop', ['source', 'backdrop', 'fanart']],
  tv_logo: ['tvLogo', ['source', 'logo', 'clearlogo']],
  tv_thumb: ['tvThumb', ['source', 'thumb', 'landscape']],
  season_poster: ['seasonPoster', ['poster', 'folder', 'cover']],
  season_banner: ['seasonBanner', ['banner']],
  season_thumb: ['seasonThumb', ['thumb', 'landscape']],
  season_backdrop: ['seasonBackdrop', ['backdrop', 'fanart']],
  episode_thumb: ['episodeThumb', ['video', 'video-thumb']],
} as const satisfies Record<string, readonly [string, readonly string[]]>

const sourceKinds = [
  'movie_poster',
  'movie_backdrop',
  'movie_logo',
  'tv_poster',
  'tv_backdrop',
  'tv_logo',
  'season_poster',
] as const
const locationKinds = ['season_poster', 'season_banner', 'season_thumb', 'season_backdrop'] as const

const artwork = defineModel<ScrapingArtwork>({ required: true })
const { t } = useI18n()

const label = (kind: keyof typeof kinds) => t(`setting.system.artwork.${kinds[kind][0]}`)

const sourceItems = computed(() => [
  { title: t('setting.system.artwork.default'), value: '' },
  { title: 'TMDB', value: 'themoviedb' },
  { title: 'Fanart', value: 'fanart' },
])
const placeItems = computed(() => [
  { title: t('setting.system.artwork.seasonFolder'), value: 'season' },
  { title: t('setting.system.artwork.showFolder'), value: 'root' },
])
const posterItems = computed(() => [
  { title: t('setting.system.artwork.default'), value: 'default' },
  { title: t('setting.system.artwork.largest'), value: 'high' },
])
const backdropItems = computed(() => [
  { title: t('setting.system.artwork.default'), value: 'default' },
  { title: '1080p', value: '1080p' },
  { title: '4K', value: '4k' },
])

function nameItems(kind: keyof typeof kinds) {
  return kinds[kind][1].map(name => ({
    title:
      name === 'source'
        ? t('setting.system.artwork.sourceName')
        : name.replace(/^video/, t('setting.system.artwork.videoName')),
    value: name,
  }))
}

/** 写入一类图片的选择；清空就是恢复默认，不留空值。 */
function choose(section: 'sources' | 'names' | 'season_locations', kind: string, value: string | string[]) {
  const fields: Record<string, string | string[]> = { ...artwork.value[section] }
  if (value.length) fields[kind] = value
  else delete fields[kind]
  artwork.value = { ...artwork.value, [section]: fields }
}

/** “沿用来源文件名”与其他文件名不能同时选，以最后选的为准。 */
function chooseNames(kind: string, names: string[]) {
  const last = names[names.length - 1]
  choose('names', kind, last === 'source' ? ['source'] : names.filter(name => name !== 'source'))
}

function prefer(name: string, value: string | boolean | null) {
  artwork.value = { ...artwork.value, preferences: { ...artwork.value.preferences, [name]: value } }
}
</script>

<template>
  <VExpansionPanel>
    <VExpansionPanelTitle class="text-lg">
      <VIcon icon="mdi-image-edit-outline" class="me-2" />
      {{ t('setting.system.artwork.title') }}
    </VExpansionPanelTitle>
    <VExpansionPanelText>
      <VRow>
        <VCol cols="12">
          <VListSubheader class="text-lg">{{ t('setting.system.artwork.sources') }}</VListSubheader>
          <div class="text-body-2 text-medium-emphasis px-4">{{ t('setting.system.artwork.sourcesHint') }}</div>
        </VCol>
        <VCol v-for="kind in sourceKinds" :key="kind" cols="12" sm="6" md="4">
          <VSelect
            :model-value="artwork.sources?.[kind] ?? ''"
            :items="sourceItems"
            :label="`${label(kind)} · ${t('setting.system.artwork.source')}`"
            hide-details
            @update:model-value="choose('sources', kind, $event)"
          />
        </VCol>
        <VCol cols="12">
          <VListSubheader class="text-lg">{{ t('setting.system.artwork.candidates') }}</VListSubheader>
          <div class="text-body-2 text-medium-emphasis px-4">{{ t('setting.system.artwork.candidatesHint') }}</div>
        </VCol>
        <VCol cols="12" sm="6" md="4">
          <VSelect
            :model-value="artwork.preferences?.poster_resolution ?? 'default'"
            :items="posterItems"
            :label="t('setting.system.artwork.posterResolution')"
            hide-details
            @update:model-value="prefer('poster_resolution', $event)"
          />
        </VCol>
        <VCol cols="12" sm="6" md="4">
          <VSelect
            :model-value="artwork.preferences?.backdrop_resolution ?? 'default'"
            :items="backdropItems"
            :label="t('setting.system.artwork.backdropResolution')"
            hide-details
            @update:model-value="prefer('backdrop_resolution', $event)"
          />
        </VCol>
        <VCol cols="12" sm="6" md="4">
          <VSwitch
            :model-value="artwork.preferences?.textless_backdrop ?? false"
            :label="t('setting.system.artwork.textlessBackdrop')"
            hide-details
            @update:model-value="prefer('textless_backdrop', $event)"
          />
        </VCol>
        <VCol cols="12">
          <VListSubheader class="text-lg">{{ t('setting.system.artwork.places') }}</VListSubheader>
          <div class="text-body-2 text-medium-emphasis px-4">{{ t('setting.system.artwork.placesHint') }}</div>
        </VCol>
        <VCol v-for="kind in locationKinds" :key="kind" cols="12" sm="6">
          <VSelect
            :model-value="artwork.season_locations?.[kind] ?? []"
            :items="placeItems"
            :label="`${label(kind)} · ${t('setting.system.artwork.place')}`"
            :placeholder="t('setting.system.artwork.default')"
            persistent-placeholder
            multiple
            chips
            clearable
            hide-details
            @update:model-value="choose('season_locations', kind, $event ?? [])"
          />
        </VCol>
        <VCol cols="12">
          <VListSubheader class="text-lg">{{ t('setting.system.artwork.names') }}</VListSubheader>
          <div class="text-body-2 text-medium-emphasis px-4">{{ t('setting.system.artwork.namesHint') }}</div>
        </VCol>
        <VCol v-for="(_, kind) in kinds" :key="kind" cols="12" sm="6">
          <VSelect
            :model-value="artwork.names?.[kind] ?? []"
            :items="nameItems(kind)"
            :label="`${label(kind)} · ${t('setting.system.artwork.name')}`"
            :placeholder="t('setting.system.artwork.default')"
            persistent-placeholder
            multiple
            chips
            clearable
            hide-details
            @update:model-value="chooseNames(kind, $event ?? [])"
          />
        </VCol>
      </VRow>
    </VExpansionPanelText>
  </VExpansionPanel>
</template>
