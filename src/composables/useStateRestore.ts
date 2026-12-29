import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getTabState, saveTabState } from '@/utils/tabState'

/** 记住当前页面选中的标签，页面重新加载后恢复。 */
export function useTabStateRestore(defaultTab = '') {
  const route = useRoute()
  const activeTab = ref(defaultTab)

  watch(activeTab, tab => {
    if (tab) saveTabState(route.path, tab)
  })

  onMounted(() => {
    activeTab.value = getTabState(route.path) || defaultTab || activeTab.value
  })

  return { activeTab }
}
