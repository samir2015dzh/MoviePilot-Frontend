<script setup lang="ts">
import { useToast } from 'vue-toastification'
import { useDisplay } from 'vuetify'
import type { Plugin, RenderProps } from '@/api/types'
import api from '@/api'
import FormRender from '../render/FormRender.vue'
import ProgressDialog from '../dialog/ProgressDialog.vue'
import { useI18n } from 'vue-i18n'

// 国际化
const { t } = useI18n()

// 输入参数
const props = defineProps({
  plugin: {
    type: Object as PropType<Plugin>,
  },
})

// 定义事件
const emit = defineEmits(['close', 'save', 'switch'])

// 显示器宽度
const display = useDisplay()

// 插件配置表单数据
const pluginConfigForm = ref<Record<string, unknown>>({})

// 插件表单配置项
const pluginFormItems = ref<RenderProps[]>([])

// 进度框
const progressDialog = ref(false)

// 进度文字
const progressText = ref('')

const $toast = useToast()

// 是否刷新
const isRefreshed = ref(false)

// 只有成功取得合法表单响应时才允许展示空配置状态。
const loadError = ref(false)

//调用API读取UI和配置数据
async function loadPluginUIData() {
  // 重置
  isRefreshed.value = false
  loadError.value = false
  pluginFormItems.value = []
  pluginConfigForm.value = {}

  try {
    // 获取UI定义
    const result = (await api.get(`plugin/form/${props.plugin?.id}`)) as {
      conf?: RenderProps[]
      model?: Record<string, unknown>
      render_mode?: string
    }
    // 界面只会渲染组件树；别的响应一律按加载失败处理，保留重试入口。
    if (result?.render_mode !== 'vuetify') {
      console.error(`插件 ${props.plugin?.plugin_name} UI数据加载失败：无效的响应`)
      loadError.value = true
      return
    }
    pluginFormItems.value = result.conf || []
    pluginConfigForm.value = result.model || {}
  } catch (error) {
    console.error(error)
    loadError.value = true
  } finally {
    isRefreshed.value = true
  }
}

// 调用API保存配置数据
async function savePluginConf() {
  // 显示等待提示框
  progressDialog.value = true
  progressText.value = t('dialog.pluginConfig.saving', { name: props.plugin?.plugin_name })
  try {
    await api.put(`plugin/${props.plugin?.id}`, pluginConfigForm.value, { feedback: 'silent' })
    $toast.success(t('dialog.pluginConfig.saveSuccess', { name: props.plugin?.plugin_name }))
    // 通知父组件刷新
    emit('save')
  } catch (error) {
    console.error(error)
    const message = error instanceof Error ? error.message : String(error)
    $toast.error(t('dialog.pluginConfig.saveFailed', { name: props.plugin?.plugin_name, message }))
  } finally {
    progressDialog.value = false
  }
}

onBeforeMount(async () => {
  await loadPluginUIData()
})
</script>
<template>
  <VDialog scrollable max-width="60rem" :fullscreen="!display.mdAndUp.value">
    <VCard :title="`${props.plugin?.plugin_name} - ${t('dialog.pluginConfig.title')}`">
      <VDialogCloseBtn @click="emit('close')" />
      <VDivider />
      <LoadingBanner v-if="!isRefreshed" class="mt-5" />
      <VCardText v-else-if="loadError">
        <VAlert type="error" title="配置加载失败">
          <div>插件配置加载失败，请稍后重试</div>
          <VBtn class="mt-3" color="error" variant="tonal" @click="loadPluginUIData">重试</VBtn>
        </VAlert>
      </VCardText>
      <VCardText v-else>
        <div>
          <!-- 说明文字只在聚焦时出现的话，输入框失焦会改变表单高度，紧接着点“保存”或开关时按钮已移位，点击落空。 -->
          <VDefaultsProvider :defaults="{ global: { persistentHint: true } }">
            <FormRender
              v-for="(item, index) in pluginFormItems"
              :key="index"
              :config="item"
              :model="pluginConfigForm"
            />
          </VDefaultsProvider>
          <div v-if="!pluginFormItems || pluginFormItems.length === 0">此插件没有可配置项</div>
        </div>
      </VCardText>
      <VCardActions class="app-dialog-actions">
        <VBtn
          v-if="props.plugin?.has_page"
          color="info"
          variant="tonal"
          prepend-icon="mdi-database-eye-outline"
          @click="emit('switch')"
        >
          {{ t('dialog.pluginConfig.viewData') }}
        </VBtn>
        <VSpacer />
        <VBtn
          v-if="isRefreshed && !loadError"
          color="primary"
          variant="flat"
          @click="savePluginConf"
          prepend-icon="mdi-content-save"
          class="px-5"
        >
          保存
        </VBtn>
      </VCardActions>
    </VCard>
    <!-- 进度框 -->
    <ProgressDialog v-if="progressDialog" v-model="progressDialog" :text="progressText" />
  </VDialog>
</template>
