import ShortcutLogDialog from '@/components/dialog/ShortcutLogDialog.vue'
import { screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@tests/support/render'
import { afterEach, describe, expect, it, vi } from 'vitest'

// 标题与动作测试不加载日志内容；仅使用组件 stub 仍会启动异步模块，可能在环境销毁后访问浏览器状态。
vi.mock('@/views/system/LoggingView.vue', () => ({
  default: { name: 'LoggingView', template: '<div />' },
}))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ShortcutLogDialog', () => {
  it('keeps both title actions in the shared header and opens the original URLs', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const user = userEvent.setup()
    await renderWithProviders(ShortcutLogDialog, {
      global: { stubs: { LoggingView: true, VDialogCloseBtn: true } },
    })
    await user.click(await screen.findByRole('button', { name: '下载' }))
    await user.click(screen.getByRole('button', { name: '在新窗口中打开' }))
    expect(open.mock.calls).toEqual([
      [expect.stringMatching(/system\/logging\/download\/moviepilot$/), '_blank', 'noopener'],
      [expect.stringMatching(/system\/logging\?length=-1$/), '_blank', 'noopener'],
    ])
    const header = document.querySelector('.logging-dialog-header')
    expect(header?.querySelectorAll('.logging-dialog-title__actions > button.logging-dialog-action')).toHaveLength(2)
  })
})
