import type { AxiosRequestConfig } from 'axios'
import type { DataApiClient } from '@/api'
import { listTransferDirectories } from '@/api/storage'
import type { FileItem, StorageOption, TransferDirectoryConf } from '@/api/types'
import { resolveStorageReference, splitStorageUri } from '@/utils/storage'

/** 普通管理用户可以浏览的目录：已配置的下载目录与媒体库目录。 */
export interface ManagedDirectory {
  storage: string
  segments: string[]
}

/** 按目录层级拆分路径，兼容 Windows 分隔符。 */
function pathSegments(path: string): string[] {
  return path.replace(/\\/g, '/').split('/').filter(Boolean)
}

/** 从目录配置收集可以浏览的目录。 */
export function collectManagedDirectories(
  directories: readonly TransferDirectoryConf[],
  storages: readonly StorageOption[],
): ManagedDirectory[] {
  return directories
    .flatMap(item => [
      { path: item.download_path, storage: item.storage },
      { path: item.library_path, storage: item.library_storage },
    ])
    .filter(item => item.path)
    .map(item => {
      const { storage, path } = splitStorageUri(item.path!, item.storage || 'local')
      return { storage: resolveStorageReference(storages, storage), segments: pathSegments(path) }
    })
}

/**
 * 列出通往可浏览目录的下一级；目录本身可以浏览，或与可浏览目录无关时返回 undefined，交给服务端。
 */
export function listDirectoriesTowards(roots: readonly ManagedDirectory[], item: FileItem): FileItem[] | undefined {
  const current = pathSegments(item.path)
  const inStorage = roots.filter(root => root.storage === item.storage)
  const contains = (parent: string[], child: string[]) => parent.every((segment, index) => child[index] === segment)

  if (inStorage.some(root => contains(root.segments, current))) return undefined
  const below = inStorage.filter(root => contains(current, root.segments))
  if (below.length === 0 && current.length > 0) return undefined

  const prefix = item.path.startsWith('/') && !below[0]?.segments[0]?.endsWith(':') ? '/' : ''
  return [...new Set(below.map(root => root.segments[current.length]))].sort().map(name => ({
    storage: item.storage,
    type: 'dir',
    name,
    path: `${prefix}${[...current, name].join('/')}/`,
  }))
}

/**
 * 普通管理用户浏览不到已配置目录的上级，服务端对它们返回 403。上级目录改由配置拼出，只露出通往可浏览目录的那几项。
 */
export async function createManagedDirectoryClient(
  client: DataApiClient,
  listUrl: string,
  storages: readonly StorageOption[],
): Promise<DataApiClient> {
  const roots = collectManagedDirectories(await listTransferDirectories(), storages)
  const listPath = listUrl.split('?')[0]

  /** 只接管目录列表请求，其余原样转交。 */
  function request(config: AxiosRequestConfig<FileItem>) {
    if (config.data && config.url?.split('?')[0] === listPath) {
      const items = listDirectoriesTowards(roots, config.data)
      if (items) return Promise.resolve((config.params?.page ?? 1) > 1 ? [] : items)
    }
    return client.request(config)
  }

  return new Proxy(client, {
    get: (target, key, receiver) => (key === 'request' ? request : Reflect.get(target, key, receiver)),
  })
}
