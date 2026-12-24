import { fetchPlugins, setPluginEnabled } from '@/api/plugin'
import { apiFailureJson, apiJson } from '@tests/support/msw/response'
import { server } from '@tests/support/msw/server'
import { http } from 'msw'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

const API_BASE_URL = 'http://localhost/api/v1/'

describe('内置插件接口', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('按范围查询列表，并去掉旧版装过但没有内置的插件', async () => {
    const scopes: Array<string | null> = []
    server.use(
      http.get(new URL('plugin/', API_BASE_URL).href, ({ request }) => {
        scopes.push(new URL(request.url).searchParams.get('state'))
        return apiJson([
          { id: 'AutoSignIn', plugin_name: '站点自动签到', installed: true, runtime_status: 'active' },
          { id: 'SiteStatistic', plugin_name: '站点数据统计', installed: false, runtime_status: null },
          { id: 'OldPythonPlugin', plugin_name: 'OldPythonPlugin', installed: true, runtime_status: 'source_missing' },
        ])
      }),
    )

    expect((await fetchPlugins()).map(plugin => plugin.id)).toEqual(['AutoSignIn', 'SiteStatistic'])
    await fetchPlugins('installed')
    expect(scopes).toEqual(['all', 'installed'])
  })

  it('启停提交后端约定的请求体，业务失败时抛出原因', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(new URL('plugin/instance/AutoSignIn/enabled', API_BASE_URL).href, async ({ request }) => {
        bodies.push(await request.json())
        return bodies.length === 1 ? apiJson(null) : apiFailureJson('插件变更正忙')
      }),
    )

    await setPluginEnabled('AutoSignIn', true)
    await expect(setPluginEnabled('AutoSignIn', false)).rejects.toThrow('插件变更正忙')
    expect(bodies).toEqual([{ enabled: true }, { enabled: false }])
  })
})
