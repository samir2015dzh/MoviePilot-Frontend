import { manageNotificationChannel, manageStorage } from '@/api/manage'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiPost: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    post: (...args: unknown[]) => mocks.apiPost(...args),
  }),
}))

describe('manage API adapters', () => {
  beforeEach(() => {
    mocks.apiPost.mockReset()
    mocks.apiPost.mockResolvedValue({ ok: true })
  })

  it('透传通知渠道的目标、动作、参数和请求配置', async () => {
    const config = { timeout: 1200 }

    await expect(manageNotificationChannel('telegram', 'refresh', { force: true }, config)).resolves.toEqual({
      ok: true,
    })

    expect(mocks.apiPost).toHaveBeenCalledWith(
      'notification/manage',
      { target: 'telegram', action: 'refresh', params: { force: true } },
      config,
    )
  })

  it('为存储管理动作补充空参数对象', async () => {
    await manageStorage('local', 'usage')

    expect(mocks.apiPost).toHaveBeenCalledWith(
      'storage/manage',
      { target: 'local', action: 'usage', params: {} },
      undefined,
    )
  })
})
