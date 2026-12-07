import DialogCloseBtn from '@/@core/components/DialogCloseBtn.vue'
import AboutDialog from '@/components/dialog/AboutDialog.vue'
import { renderWithProviders } from '@tests/support/render'
import { screen } from '@testing-library/vue'
import { defineComponent, h } from 'vue'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: {
    get: mocks.apiGet,
  },
}))

vi.mock('@/composables/useVersionChecker', () => ({
  clearCacheAndReload: vi.fn(),
}))

const DialogStub = defineComponent({
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  },
})

describe('AboutDialog', () => {
  it('shows version info without the removed usage statistics, even when an old config still enables it', async () => {
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === 'system/env') {
        return Promise.resolve({
          // 旧配置残留的统计开关不再生效。
          USAGE_STATISTIC_SHARE: true,
          VERSION: 'v3.2.0',
          FRONTEND_VERSION: 'v3.2.15',
        })
      }
      if (path === 'dashboard/processes') return Promise.resolve([])
      if (path === 'site/supporting') return Promise.resolve({})
      return Promise.reject(new Error(`Unexpected API path: ${path}`))
    })

    await renderWithProviders(AboutDialog, {
      global: {
        components: { VDialogCloseBtn: DialogCloseBtn },
        stubs: { VDialog: DialogStub },
      },
    })

    expect(await screen.findByText('v3.2.0')).toBeInTheDocument()
    expect(screen.getByText('v3.2.15')).toBeInTheDocument()
    // 原统计入口是紧跟主程序版本号的图标按钮。
    expect(screen.getByText('v3.2.0').parentElement?.querySelector('button')).toBeNull()
    // 安装版本统计与主程序在线更新均已删除，关于页不再查询这两类接口。
    expect(mocks.apiGet).not.toHaveBeenCalledWith('system/usage/statistic')
    expect(mocks.apiGet).not.toHaveBeenCalledWith('system/versions')
  })
})
