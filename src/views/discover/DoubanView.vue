<script setup lang="ts">
import AppFilterBar from '@/components/filter/AppFilterBar.vue'
import MediaCardListView from '@/views/discover/MediaCardListView.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

// 豆瓣影视类型
const type = ref<'movies' | 'tvs'>('movies')

// 过滤参数
const filterParams = reactive({
  'sort': 'U',
  'tags': '',
})

// 豆瓣风格类型
const doubanCategory = ref('')

// 地区
const doubanZone = ref('')

// 年代
const doubanYear = ref('')

// 豆瓣风格字典
const categoryDict = {
  '喜剧': t('douban.genreType.comedy'),
  '爱情': t('douban.genreType.romance'),
  '动作': t('douban.genreType.action'),
  '科幻': t('douban.genreType.scienceFiction'),
  '动画': t('douban.genreType.animation'),
  '悬疑': t('douban.genreType.mystery'),
  '犯罪': t('douban.genreType.crime'),
  '惊悚': t('douban.genreType.thriller'),
  '冒险': t('douban.genreType.adventure'),
  '音乐': t('douban.genreType.music'),
  '历史': t('douban.genreType.history'),
  '奇幻': t('douban.genreType.fantasy'),
  '恐怖': t('douban.genreType.horror'),
  '战争': t('douban.genreType.war'),
  '传记': t('douban.genreType.biography'),
  '歌舞': t('douban.genreType.musical'),
  '武侠': t('douban.genreType.martialArts'),
  '情色': t('douban.genreType.erotic'),
  '灾难': t('douban.genreType.disaster'),
  '西部': t('douban.genreType.western'),
  '纪录片': t('douban.genreType.documentary'),
  '短片': t('douban.genreType.shortFilm'),
}

// 地区字典
const zoneDict = {
  '华语': t('douban.zoneType.chinese'),
  '欧美': t('douban.zoneType.europeanAmerican'),
  '韩国': t('douban.zoneType.korean'),
  '日本': t('douban.zoneType.japanese'),
  '中国大陆': t('douban.zoneType.mainlandChina'),
  '美国': t('douban.zoneType.usa'),
  '中国香港': t('douban.zoneType.hongKong'),
  '中国台湾': t('douban.zoneType.taiwan'),
  '英国': t('douban.zoneType.uk'),
  '法国': t('douban.zoneType.france'),
  '德国': t('douban.zoneType.germany'),
  '意大利': t('douban.zoneType.italy'),
  '西班牙': t('douban.zoneType.spain'),
  '印度': t('douban.zoneType.india'),
  '泰国': t('douban.zoneType.thailand'),
  '俄罗斯': t('douban.zoneType.russia'),
  '加拿大': t('douban.zoneType.canada'),
  '澳大利亚': t('douban.zoneType.australia'),
  '爱尔兰': t('douban.zoneType.ireland'),
  '瑞典': t('douban.zoneType.sweden'),
  '巴西': t('douban.zoneType.brazil'),
  '丹麦': t('douban.zoneType.denmark'),
}

// 年代字典
const yearDict: Record<string, string> = {
  '2020年代': t('douban.yearType.2020s'),
  '2010年代': t('douban.yearType.2010s'),
  '2000年代': t('douban.yearType.2000s'),
  '90年代': t('douban.yearType.1990s'),
  '80年代': t('douban.yearType.1980s'),
  '70年代': t('douban.yearType.1970s'),
  '60年代': t('douban.yearType.1960s'),
}

// 往年代字典中追加当前年份及往前5年的字典
const currentYear = new Date().getFullYear()
for (let i = 0; i < 6; i++) {
  yearDict[`${currentYear - i}`] = `${currentYear - i}`
}

// 豆瓣过滤参数
const doubanSortDict = {
  'U': t('douban.sortType.comprehensive'),
  'R': t('douban.sortType.releaseDate'),
  'T': t('douban.sortType.recentHot'),
  'S': t('douban.sortType.highScore'),
}

// 风格、年代、地区变化时，以,分隔拼接到tags参数
watch([doubanCategory, doubanZone, doubanYear], () => {
  filterParams.tags = [doubanCategory.value, doubanZone.value, doubanYear.value].filter(Boolean).join(',')
})

// 当前Key
const currentKey = ref(0)

// 类型和过滤参数变化后重新刷新列表
watch([type, filterParams], () => {
  if (!type.value) {
    type.value = 'movies'
  }
  if (!filterParams.sort) {
    filterParams.sort = 'U'
  }
  currentKey.value++
})
// 统计移动端收起态下已激活的次级筛选数量。
const secondaryFilterCount = computed(() => {
  let count = 0
  if (filterParams.sort && filterParams.sort !== 'U') count += 1
  if (doubanCategory.value) count += 1
  if (doubanZone.value) count += 1
  if (doubanYear.value) count += 1
  return count
})
</script>

<template>
  <AppFilterBar :active-count="secondaryFilterCount">
    <template #primary>
      <div class="app-filter-row">
        <VLabel class="app-filter-label">{{ t('douban.type') }}</VLabel>
        <VChipGroup v-model="type" class="app-filter-chips">
          <VChip value="movies">{{ t('mediaType.movie') }}</VChip>
          <VChip value="tvs">{{ t('mediaType.tv') }}</VChip>
        </VChipGroup>
      </div>
    </template>

    <div class="app-filter-row">
      <VLabel class="app-filter-label">{{ t('douban.sort') }}</VLabel>
      <VChipGroup v-model="filterParams.sort" class="app-filter-chips">
        <VChip v-for="(value, key) in doubanSortDict" :key="key" :value="key">
          {{ value }}
        </VChip>
      </VChipGroup>
    </div>
    <div class="app-filter-row">
      <VLabel class="app-filter-label">{{ t('douban.genre') }}</VLabel>
      <VChipGroup v-model="doubanCategory" class="app-filter-chips">
        <VChip v-for="(value, key) in categoryDict" :key="key" :value="key">
          {{ value }}
        </VChip>
      </VChipGroup>
    </div>
    <div class="app-filter-row">
      <VLabel class="app-filter-label">{{ t('douban.zone') }}</VLabel>
      <VChipGroup v-model="doubanZone" class="app-filter-chips">
        <VChip v-for="(value, key) in zoneDict" :key="key" :value="key">
          {{ value }}
        </VChip>
      </VChipGroup>
    </div>
    <div class="app-filter-row">
      <VLabel class="app-filter-label">{{ t('douban.year') }}</VLabel>
      <VChipGroup v-model="doubanYear" class="app-filter-chips">
        <VChip v-for="(value, key) in yearDict" :key="key" :value="key">
          {{ value }}
        </VChip>
      </VChipGroup>
    </div>
  </AppFilterBar>
  <div>
    <MediaCardListView :key="currentKey" :apipath="`discover/douban_${type}`" :params="filterParams" hide-type-badge />
  </div>
</template>
