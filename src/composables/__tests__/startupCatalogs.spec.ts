import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMediaSources } from '@/composables/useMediaSources'
import { loadModuleCatalog } from '@/composables/useModuleCatalog'
import { loadStorageCatalog } from '@/composables/useStorageOptions'

const mocks = vi.hoisted(() => ({ apiGet: vi.fn() }))

vi.mock('@/api', () => ({
  default: {
    get: (...args: unknown[]) => mocks.apiGet(...args),
  },
}))

describe('启动时加载的目录', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset().mockResolvedValue([])
  })

  it.each([
    ['media/source', loadMediaSources],
    ['system/module-catalog', loadModuleCatalog],
    ['storage/catalog', loadStorageCatalog],
  ])('%s 不会被用户点击菜单中断', async (url, load) => {
    await load(true)

    expect(mocks.apiGet).toHaveBeenCalledWith(url, expect.objectContaining({ skipNavigationCancellation: true }))
  })
})
