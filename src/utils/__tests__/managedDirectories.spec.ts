import type { FileItem, StorageOption, TransferDirectoryConf } from '@/api/types'
import {
  collectManagedDirectories,
  createManagedDirectoryClient,
  listDirectoriesTowards,
} from '@/utils/managedDirectories'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), request: vi.fn() }))

vi.mock('@/api', () => ({ default: createDataApiMock({ get: mocks.get, request: mocks.request }) }))

const storages = [
  { id: 'storage-local', type: 'local', name: '本地' },
  { id: 'storage-nas', type: 'nas', name: '家庭' },
] as StorageOption[]
const directories = [
  {
    name: '电影',
    storage: 'local',
    download_path: '/data/downloads/movies',
    library_path: '/data/library/movies',
    library_storage: 'local',
  },
  {
    name: '剧集',
    storage: 'local',
    download_path: '/data/downloads/tv/',
    library_path: 'nas:/shows',
    library_storage: 'local',
  },
  { name: '没有媒体库', storage: 'local', download_path: '/other' },
] as TransferDirectoryConf[]
const roots = collectManagedDirectories(directories, storages)

function directory(path: string, storage = 'storage-local'): FileItem {
  return { storage, type: 'dir', name: '', path }
}

describe('managed directories', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.request.mockReset()
  })

  it('lists only the way to configured directories', () => {
    const paths = (path: string, storage?: string) =>
      listDirectoriesTowards(roots, directory(path, storage))?.map(item => item.path)

    expect(paths('/')).toEqual(['/data/', '/other/'])
    expect(paths('/data/')).toEqual(['/data/downloads/', '/data/library/'])
    expect(paths('/data/downloads/')).toEqual(['/data/downloads/movies/', '/data/downloads/tv/'])
    expect(paths('/', 'storage-nas')).toEqual(['/shows/'])
    expect(paths('/', 'storage-unknown')).toEqual([])
  })

  it('leaves configured directories and unrelated paths to the server', () => {
    for (const path of ['/data/downloads/tv/', '/data/downloads/tv/Season 1/', '/etc/', '/data/down/'])
      expect(listDirectoriesTowards(roots, directory(path)), path).toBeUndefined()
  })

  it('keeps Windows drive letters', () => {
    const windows = collectManagedDirectories(
      [{ name: '下载', storage: 'local', download_path: 'D:\\media\\tv' }] as TransferDirectoryConf[],
      storages,
    )

    expect(listDirectoriesTowards(windows, directory('/'))?.[0].path).toBe('D:/')
    expect(listDirectoriesTowards(windows, directory('D:/'))?.[0].path).toBe('D:/media/')
  })

  it('answers parent directories locally and forwards everything else', async () => {
    mocks.get.mockResolvedValue(directories)
    mocks.request.mockResolvedValue('from server')
    const { default: api } = await import('@/api')
    const client = await createManagedDirectoryClient(api, '/storage/list?sort={sort}', storages)
    const list = (path: string, page: number) =>
      client.request({ url: '/storage/list?sort=name', method: 'post', data: directory(path), params: { page } })

    expect(await list('/data/', 1)).toHaveLength(2)
    expect(await list('/data/', 2)).toEqual([])
    expect(mocks.request).not.toHaveBeenCalled()

    expect(await list('/other/', 1)).toBe('from server')
    await client.request({ url: '/storage/delete', method: 'post', data: directory('/data/') })
    expect(mocks.request).toHaveBeenCalledTimes(2)
  })
})
