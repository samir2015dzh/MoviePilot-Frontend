import type { Plugin } from '@/api/types'
import LoggingDialog from '@/components/dialog/LoggingDialog.vue'
import { screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@tests/support/render'
import { afterEach, describe, expect, it, vi } from 'vitest'

// 标题与动作测试不加载日志内容；仅使用组件 stub 仍会启动异步模块，可能在环境销毁后访问浏览器状态。
vi.mock('@/views/system/LoggingView.vue', () => ({
  default: { name: 'LoggingView', template: '<div />' },
}))

const plugin: Plugin = {
  id: 'MyPlugin',
  plugin_name: '演示插件',
  plugin_desc: '用于测试插件日志诊断入口',
  plugin_version: '1.0.0',
  plugin_author: 'MoviePilot',
  installed: true,
  state: true,
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('LoggingDialog', () => {
  it.each([
    ['main program', undefined, /logging\/download\/moviepilot$/, /logging\?length=-1$/],
    ['plugin', plugin, /logging\/download\/myplugin$/, /logging\?length=-1&logfile=plugins\/myplugin\.log$/],
  ])('opens the %s log and download URLs from the title actions', async (_name, target, downloadUrl, viewUrl) => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const user = userEvent.setup()
    await renderWithProviders(LoggingDialog, {
      props: { plugin: target },
      global: { stubs: { LoggingView: true, VDialogCloseBtn: true } },
    })

    const header = document.querySelector('.logging-dialog-header')
    expect(header?.querySelector('.logging-dialog-title')).not.toBeNull()
    expect(header?.querySelectorAll('.logging-dialog-title__actions > button.logging-dialog-action')).toHaveLength(2)

    await user.click(await screen.findByRole('button', { name: '下载' }))
    await user.click(screen.getByRole('button', { name: '在新窗口中打开' }))

    expect(open.mock.calls).toEqual([
      [expect.stringMatching(downloadUrl), '_blank', 'noopener'],
      [expect.stringMatching(viewUrl), '_blank', 'noopener'],
    ])
  })
})
