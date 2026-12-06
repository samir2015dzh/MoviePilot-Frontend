import MediaServerInfoDialog from '@/components/dialog/MediaServerInfoDialog.vue'
import type { MediaServerConf } from '@/api/types'
import { fireEvent, screen } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: { get: (...args: unknown[]) => mocks.apiGet(...args) },
}))

vi.mock('vue-toastification', () => ({
  useToast: () => ({ error: mocks.toastError }),
}))

const embyServer: MediaServerConf = {
  name: 'Emby',
  type: 'emby',
  enabled: true,
  config: { host: 'http://emby.local:8096', apikey: 'key' },
  sync_libraries: ['all'],
}

describe('MediaServerInfoDialog', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset().mockResolvedValue([])
    mocks.toastError.mockReset()
  })

  it.each(['', 'Existing'])('名称 %s 无效时展示本地化校验文案并阻止保存', async name => {
    const onChange = vi.fn()
    const server = { ...embyServer, name }
    await renderWithProviders(MediaServerInfoDialog, {
      props: {
        modelValue: true,
        mediaserver: server,
        mediaservers: [server, { ...embyServer, name: 'Existing' }],
        onChange,
      },
      global: { stubs: { VDialogCloseBtn: true } },
    })
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))
    expect(mocks.toastError).toHaveBeenCalledWith(name ? '【Existing】已存在，请替换为其他名称' : '必填，不可重名')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('展示 Emby 连接字段并保存修改后的地址', async () => {
    const onChange = vi.fn()

    await renderWithProviders(MediaServerInfoDialog, {
      props: {
        modelValue: true,
        mediaserver: embyServer,
        mediaservers: [embyServer],
        onChange,
      },
      global: { stubs: { VDialogCloseBtn: true } },
    })

    expect(mocks.apiGet).toHaveBeenCalledWith('mediaserver/library', { params: { server: 'Emby' } })
    const hostInput = await screen.findByDisplayValue('http://emby.local:8096')
    await fireEvent.update(hostInput, 'http://emby.lan:8096')
    await fireEvent.click(screen.getByRole('button', { name: '确认' }))

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'emby',
        config: expect.objectContaining({ host: 'http://emby.lan:8096', apikey: 'key' }),
      }),
      'Emby',
    )
  })
})
