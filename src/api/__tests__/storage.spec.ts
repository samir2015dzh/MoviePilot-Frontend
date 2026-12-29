import {
  listDownloadDirectories,
  listSavedStorageOptions,
  listStorageCatalogOptions,
  listStorageOptions,
  listTransferDirectories,
  saveStorageInstances,
} from '@/api/storage'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: (...args: unknown[]) => mocks.apiGet(...args),
    post: (...args: unknown[]) => mocks.apiPost(...args),
  }),
}))

describe('storage API adapters', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset()
    mocks.apiGet.mockResolvedValue([])
    mocks.apiPost.mockReset().mockResolvedValue([])
  })

  it('queries API-ready download paths without reading the complete setting object', async () => {
    await expect(listDownloadDirectories()).resolves.toEqual([])

    expect(mocks.apiGet).toHaveBeenCalledWith('download/paths')
  })

  it('offers only local storage but keeps saved remote names readable', async () => {
    const local = { id: 'local', type: 'local', name: '本地' }
    const saved = [{ id: 'storage-nas', type: 'nas', name: '旧网盘' }, local]
    mocks.apiGet.mockResolvedValue(saved)
    await expect(listStorageOptions()).resolves.toEqual([local])
    await expect(listSavedStorageOptions()).resolves.toEqual(saved)
    await expect(listStorageCatalogOptions()).resolves.toEqual([local])

    expect(mocks.apiGet.mock.calls).toEqual([
      ['storage/options'],
      ['storage/options'],
      // 启动时预载，不随用户点击菜单中断。
      ['storage/catalog', { skipNavigationCancellation: true }],
    ])
  })

  it('saves only instance metadata and preserves returned ordering and identities', async () => {
    const metadata = [
      { id: 'storage-second', type: 'nas', name: '家庭' },
      { id: 'storage-first', type: 'nas', name: '工作' },
    ]
    mocks.apiPost.mockResolvedValue(metadata)
    const withCredentials = metadata.map(item => ({ ...item, config: { password: crypto.randomUUID() }, extra: true }))
    await expect(saveStorageInstances(withCredentials)).resolves.toEqual(metadata)
    expect(mocks.apiPost).toHaveBeenCalledExactlyOnceWith('storage/instances', metadata)
  })

  it('normalizes malformed nullable collection responses to empty lists', async () => {
    mocks.apiGet.mockResolvedValueOnce(null)

    await expect(listDownloadDirectories()).resolves.toEqual([])
  })

  it('passes structured directory filters through query parameters', async () => {
    await expect(listTransferDirectories({ directory_type: 'library', storage_type: 'remote' })).resolves.toEqual([])

    expect(mocks.apiGet).toHaveBeenCalledWith('storage/directories', {
      params: { directory_type: 'library', storage_type: 'remote' },
    })
  })
})
