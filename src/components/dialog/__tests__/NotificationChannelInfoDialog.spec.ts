import NotificationChannelInfoDialog from '@/components/dialog/NotificationChannelInfoDialog.vue'
import { fireEvent, screen } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({ error: mocks.toastError, success: mocks.toastSuccess }),
}))

const wechatNotification = {
  id: 'wechat-channel',
  name: '企业微信',
  type: 'wechat',
  enabled: true,
  config: {},
}

describe('NotificationChannelInfoDialog', () => {
  beforeEach(() => {
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
  })

  it('渠道白名单已移入公共授权，保存旧草稿时保留投递配置并清除授权键', async () => {
    const onChange = vi.fn()
    const notification = {
      id: 'telegram-test',
      name: '家庭机器人',
      type: 'telegram',
      enabled: true,
      config: {
        TELEGRAM_USERS: 'member',
        TELEGRAM_ADMINS: 'admin',
        TELEGRAM_CHAT_ID: '-100-delivery',
        TELEGRAM_TOPIC_ID: 7,
      },
    }
    await renderWithProviders(NotificationChannelInfoDialog, {
      props: { modelValue: true, notification, notifications: [notification], onChange },
      global: { stubs: { VDialogCloseBtn: true } },
    })
    expect(screen.queryByLabelText('管理员')).not.toBeInTheDocument()
    expect(screen.getByText('用户和管理员权限请在用户管理 → 渠道授权中设置。')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ config: { TELEGRAM_CHAT_ID: '-100-delivery', TELEGRAM_TOPIC_ID: 7 } }),
      'telegram-test',
    )
    expect(notification.config.TELEGRAM_ADMINS).toBe('admin')
  })

  it('空渠道名校验使用已存在的本地化消息', async () => {
    const onChange = vi.fn()
    const notification = { ...wechatNotification, name: '   ' }
    await renderWithProviders(NotificationChannelInfoDialog, {
      props: { modelValue: true, notification, notifications: [notification], onChange },
      global: { stubs: { VDialogCloseBtn: true } },
    })
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))
    expect(mocks.toastError).toHaveBeenCalledWith('请输入名称')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('企业微信只提供自建应用，旧的智能机器人配置保存后改为自建应用', async () => {
    const onChange = vi.fn()
    const notification = { ...wechatNotification, config: { WECHAT_MODE: 'bot', WECHAT_CORPID: 'corp' } }
    await renderWithProviders(NotificationChannelInfoDialog, {
      props: { modelValue: true, notification, notifications: [notification], onChange },
      global: { stubs: { VDialogCloseBtn: true } },
    })
    expect(screen.queryByText(/智能机器人/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('企业ID')).toHaveValue('corp')
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ config: { WECHAT_MODE: 'app', WECHAT_CORPID: 'corp' } }),
      'wechat-channel',
    )
  })

  it('按渠道保存 Telegram 话题 ID', async () => {
    const notification = {
      id: 'telegram-channel',
      name: '订阅通知',
      type: 'telegram',
      enabled: true,
      config: { TELEGRAM_TOKEN: 'token', TELEGRAM_CHAT_ID: '-1001' },
    }
    const result = await renderWithProviders(NotificationChannelInfoDialog, {
      props: { modelValue: true, notification, notifications: [notification] },
      global: { stubs: { VDialogCloseBtn: true } },
    })

    await fireEvent.update(await screen.findByLabelText('话题 ID'), '1525')
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))

    expect(result.emitted().change).toEqual([
      [
        expect.objectContaining({
          config: expect.objectContaining({ TELEGRAM_CHAT_ID: '-1001', TELEGRAM_TOPIC_ID: '1525' }),
        }),
        'telegram-channel',
      ],
    ])
  })
})
