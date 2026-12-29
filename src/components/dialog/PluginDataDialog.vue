<script setup lang="ts">
import { useDisplay } from 'vuetify'
import type { Plugin, RenderProps } from '@/api/types'
import PageRender from '@/components/render/PageRender.vue'
import api from '@/api'
import { usePWA } from '@/composables/usePWA'

// 输入参数
const props = defineProps({
  plugin: {
    type: Object as PropType<Plugin>,
  },
  show_switch: {
    type: Boolean,
    default: true,
  },
})

// 定义事件
const emit = defineEmits(['close', 'save', 'switch'])

// 显示器宽度
const display = useDisplay()
// APP
// PWA模式检测
const { appMode } = usePWA()

// 是否刷新
const isRefreshed = ref(false)
// 只有成功取得合法页面响应时才允许展示空页面状态。
const loadError = ref(false)
// 是否正在加载数据
const isLoading = ref(false)

// 插件数据页面配置项
const pluginPageItems = ref<RenderProps[]>([])

/** 读取当前插件实例的页面声明，加载状态和错误不替代业务内容。 */
async function loadPluginUIData() {
  // 如果正在加载，则不重复加载
  if (isLoading.value) return

  isLoading.value = true
  isRefreshed.value = false
  loadError.value = false
  pluginPageItems.value = []

  try {
    const result = (await api.get(`plugin/page/${props.plugin?.id}`)) as {
      page?: RenderProps[]
      render_mode?: string
    }
    // 界面只会渲染组件树；别的响应一律按加载失败处理，保留重试入口。
    if (result?.render_mode !== 'vuetify') {
      console.error(`插件 ${props.plugin?.plugin_name} UI数据加载失败：无效的响应`)
      loadError.value = true
      return
    }
    pluginPageItems.value = result.page || []
  } catch (error) {
    console.error(error)
    loadError.value = true
  } finally {
    isRefreshed.value = true
    isLoading.value = false
  }
}

onMounted(() => {
  void loadPluginUIData()
})
</script>
<template>
  <VDialog scrollable :aria-label="props.plugin?.plugin_name" max-width="80rem" :fullscreen="!display.mdAndUp.value">
    <VCard :title="`${props.plugin?.plugin_name}`">
      <VDialogCloseBtn @click="emit('close')" />
      <LoadingBanner v-if="!isRefreshed" class="mt-5" />
      <VCardText v-else-if="loadError" class="min-h-40">
        <VAlert type="error" title="数据加载失败">
          <div>插件数据加载失败，请稍后重试</div>
          <VBtn class="mt-3" color="error" variant="tonal" @click="loadPluginUIData">重试</VBtn>
        </VAlert>
      </VCardText>
      <VCardText v-else class="min-h-40">
        <div>
          <PageRender @action="loadPluginUIData" v-for="(item, index) in pluginPageItems" :key="index" :config="item" />
          <div v-if="!pluginPageItems || pluginPageItems.length === 0">此插件没有详情页面</div>
        </div>
      </VCardText>
      <VFab
        v-if="show_switch"
        icon="mdi-cog"
        location="bottom"
        size="x-large"
        fixed
        app
        appear
        @click="emit('switch')"
        :class="{ 'mb-10': appMode }"
      />
    </VCard>
  </VDialog>
</template>
