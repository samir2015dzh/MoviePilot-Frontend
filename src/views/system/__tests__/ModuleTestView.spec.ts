import ModuleTestView from '@/views/system/ModuleTestView.vue'
import { screen, waitFor } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ apiGet: vi.fn() }))

vi.mock('@/api', () => ({
  default: {
    get: (...args: unknown[]) => mocks.apiGet(...args),
  },
  getApiBusinessErrorMessage: () => '',
  isApiBusinessFailure: () => false,
}))

const modules = [
  { id: 'first', name: '模块一' },
  { id: 'second', name: '模块二' },
]

/** 已经发出的模块检查请求地址。 */
const testedModules = () => mocks.apiGet.mock.calls.map(([url]) => url).filter(url => url !== 'system/modulelist')

describe('ModuleTestView', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset()
  })

  it('逐个检查全部模块', async () => {
    mocks.apiGet.mockImplementation(async url => (url === 'system/modulelist' ? { modules } : null))

    await renderWithProviders(ModuleTestView)

    await waitFor(() => expect(testedModules()).toEqual(['system/moduletest/first', 'system/moduletest/second']))
    expect(await screen.findByText('模块二 - 正常')).toBeInTheDocument()
  })

  it('关闭后不再检查剩下的模块', async () => {
    let finishFirst!: () => void
    mocks.apiGet.mockImplementation(url => {
      if (url === 'system/modulelist') return Promise.resolve({ modules })
      return new Promise<void>(resolve => {
        finishFirst = resolve
      })
    })

    const { unmount } = await renderWithProviders(ModuleTestView)
    await waitFor(() => expect(testedModules()).toHaveLength(1))

    unmount()
    finishFirst()
    await flushPromises()

    expect(testedModules()).toEqual(['system/moduletest/first'])
  })
})
