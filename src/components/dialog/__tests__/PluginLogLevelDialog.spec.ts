import DialogCloseBtn from '@/@core/components/DialogCloseBtn.vue'
import type { Plugin, PluginInstanceLogLevelOverview } from '@/api/types'
import PluginLogLevelDialog from '@/components/dialog/PluginLogLevelDialog.vue'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clearPluginInstanceLogLevel: vi.fn(),
  getPluginInstanceLogLevels: vi.fn(),
  setPluginInstanceLogLevel: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('@/api/pluginLogLevel', () => ({
  clearPluginInstanceLogLevel: mocks.clearPluginInstanceLogLevel,
  getPluginInstanceLogLevels: mocks.getPluginInstanceLogLevels,
  setPluginInstanceLogLevel: mocks.setPluginInstanceLogLevel,
}))

vi.mock('@/api', () => ({
  getApiErrorMessage: (error: unknown) => (error instanceof Error ? error.message : undefined),
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({ error: mocks.toastError, success: mocks.toastSuccess }),
}))

const plugin: Plugin = {
  id: 'DemoPlugin',
  plugin_name: '演示插件',
  plugin_version: '1.1.0',
  installed: true,
}

const followGlobal: PluginInstanceLogLevelOverview = {
  plugin_id: 'DemoPlugin',
  instances: [{ instance_id: 'DemoPlugin', configured_level: null, expires_at: null, effective_level: 'INFO' }],
}

const configured: PluginInstanceLogLevelOverview = {
  plugin_id: 'DemoPlugin',
  instances: [
    {
      instance_id: 'DemoPlugin',
      configured_level: 'DEBUG',
      expires_at: '2026-09-10T00:00:00Z',
      effective_level: 'DEBUG',
    },
  ],
}

/** 渲染日志等级弹窗并注册真实关闭按钮。 */
async function renderDialog() {
  return renderWithProviders(PluginLogLevelDialog, {
    props: { modelValue: true, plugin },
    global: { components: { VDialogCloseBtn: DialogCloseBtn } },
  })
}

describe('PluginLogLevelDialog', () => {
  beforeEach(() => {
    mocks.clearPluginInstanceLogLevel.mockReset().mockResolvedValue(null)
    mocks.getPluginInstanceLogLevels.mockReset().mockResolvedValue(followGlobal)
    mocks.setPluginInstanceLogLevel.mockReset().mockResolvedValue(null)
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('未配置覆盖时展示跟随全局，不提供清除入口', async () => {
    await renderDialog()

    expect(await screen.findByText('跟随全局')).toBeInTheDocument()
    expect(screen.getByText('生效：INFO')).toBeInTheDocument()
    expect(mocks.getPluginInstanceLogLevels).toHaveBeenCalledWith('DemoPlugin')
    expect(screen.queryByRole('button', { name: '清除覆盖' })).toBeNull()
  })

  it('提交覆盖时把失效时间送成带时区的 ISO 字符串', async () => {
    // 后端把不带时区的失效时间按 UTC 解读，送裸本地时间会让覆盖提前或推迟失效
    await renderDialog()
    await screen.findByText('跟随全局')
    await fireEvent.update(
      document.querySelector<HTMLInputElement>('input[type="datetime-local"]')!,
      '2026-09-10T08:30',
    )
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))

    await waitFor(() =>
      expect(mocks.setPluginInstanceLogLevel).toHaveBeenCalledWith('DemoPlugin', 'DemoPlugin', {
        level: 'INFO',
        expires_at: new Date('2026-09-10T08:30').toISOString(),
      }),
    )
    await waitFor(() => expect(mocks.getPluginInstanceLogLevels).toHaveBeenCalledTimes(2))
    expect(mocks.toastSuccess).toHaveBeenCalledWith('日志等级已更新')
  })

  it('未填失效时间时送空值，表示覆盖不过期', async () => {
    await renderDialog()
    await fireEvent.click(await screen.findByRole('button', { name: '确认' }))

    await waitFor(() =>
      expect(mocks.setPluginInstanceLogLevel).toHaveBeenCalledWith('DemoPlugin', 'DemoPlugin', {
        level: 'INFO',
        expires_at: null,
      }),
    )
  })

  it('清除已配置的覆盖后回落全局等级', async () => {
    mocks.getPluginInstanceLogLevels.mockResolvedValueOnce(configured)
    await renderDialog()

    expect(await screen.findByText('已配置：DEBUG')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '清除覆盖' }))

    await waitFor(() => expect(mocks.clearPluginInstanceLogLevel).toHaveBeenCalledWith('DemoPlugin', 'DemoPlugin'))
    expect(await screen.findByText('跟随全局')).toBeInTheDocument()
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已清除日志等级覆盖，回落全局等级')
  })

  it('设置失败时保留填写内容并报出后端原因', async () => {
    mocks.setPluginInstanceLogLevel.mockRejectedValueOnce(new Error('插件不存在'))
    await renderDialog()
    await screen.findByText('跟随全局')
    const expires = document.querySelector<HTMLInputElement>('input[type="datetime-local"]')!
    await fireEvent.update(expires, '2026-09-10T08:30')
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('设置失败：插件不存在'))
    expect(expires.value).toBe('2026-09-10T08:30')
    expect(mocks.getPluginInstanceLogLevels).toHaveBeenCalledTimes(1)
  })

  it('加载失败时保留重试入口', async () => {
    mocks.getPluginInstanceLogLevels.mockRejectedValueOnce(new Error('network unavailable'))
    await renderDialog()

    expect(await screen.findByText('日志等级加载失败，请稍后重试')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '重试' }))

    expect(await screen.findByText('跟随全局')).toBeInTheDocument()
  })

  it('通过 modelValue 契约关闭', async () => {
    const { emitted } = await renderDialog()

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    const closeButton = document.querySelector<HTMLButtonElement>('.absolute.right-3.top-3')
    expect(closeButton).not.toBeNull()
    await fireEvent.click(closeButton!)

    expect(emitted()['update:modelValue']).toContainEqual([false])
    expect(emitted().close).toHaveLength(1)
  })
})
