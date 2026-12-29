const STORAGE_KEY = 'pwa-active-tabs'
/** 超过一小时的记录不再恢复。 */
const MAX_AGE_MS = 60 * 60 * 1000

type SavedTabs = Record<string, { activeTab: string; timestamp: number }>

function readSavedTabs(): SavedTabs {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

/** 记下页面当前选中的标签，重新加载后可以回到原处。 */
export function saveTabState(routePath: string, activeTab: string) {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readSavedTabs(), [routePath]: { activeTab, timestamp: Date.now() } }),
    )
  } catch (error) {
    console.warn('保存标签页状态失败:', error)
  }
}

/** 读取页面上次选中的标签；没有记录或已过期时返回 null。 */
export function getTabState(routePath: string): string | null {
  const saved = readSavedTabs()[routePath]
  return saved && Date.now() - saved.timestamp <= MAX_AGE_MS ? saved.activeTab : null
}
