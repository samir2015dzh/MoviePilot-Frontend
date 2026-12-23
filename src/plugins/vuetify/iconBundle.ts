import { ref } from 'vue'

/** 本地图标包是否已经可用；加载失败也算结束，之后的图标改由在线图标服务提供。 */
export const iconBundleReady = ref(false)

/** 加载本地图标包。 */
export async function loadIconBundle(): Promise<void> {
  try {
    await import('@/@iconify/icons-bundle')
  } catch (error) {
    console.error('Failed to load icon bundle', error)
  } finally {
    iconBundleReady.value = true
  }
}
