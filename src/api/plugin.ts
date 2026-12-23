import api from './index'
import type { Plugin } from './types'

/** 插件列表的范围：`all` 含没启用过的内置插件，`installed` 只含启用过的。 */
export type PluginListScope = 'all' | 'installed'

/**
 * 查询内置插件列表。
 *
 * 旧版安装过、现在没有内置的插件仍留在后端的安装清单里（`source_missing`），既不能打开也不能启用，这里统一去掉，
 * 各处入口都不显示。
 */
export async function fetchPlugins(scope: PluginListScope = 'all'): Promise<Plugin[]> {
  const plugins = await api.get<Plugin[] | null>('plugin/', { params: { state: scope } })
  return (plugins ?? []).filter(plugin => plugin.runtime_status !== 'source_missing')
}

/** 启用或停用一个插件，设置和数据都保留；没启用过的内置插件也用它启用。 */
export async function setPluginEnabled(pluginId: string, enabled: boolean): Promise<void> {
  await api.post(
    `plugin/instance/${encodeURIComponent(pluginId)}/enabled`,
    { enabled },
    // 启用要等插件加载完，期间切换页面不能中断等待结果。
    { feedback: 'silent', skipNavigationCancellation: true },
  )
}
