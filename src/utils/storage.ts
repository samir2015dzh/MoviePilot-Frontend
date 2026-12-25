import type { StorageOption } from '@/api/types'

/** 后端只能操作本地存储；旧版留下的远程存储不再提供选择。 */
export function isSupportedStorage(storage: Pick<StorageOption, 'type'>): boolean {
  return storage.type === 'local'
}

/** 返回稳定实例引用；兼容没有 id 的旧服务端选项。 */
export function storageReference(storage: Pick<StorageOption, 'id' | 'type'>): string {
  return storage.id || storage.type
}

/** 精确实例优先；旧类型别名严格选择配置顺序中的第一项。 */
export function findStorage<T extends Pick<StorageOption, 'id' | 'type'>>(
  storages: readonly T[],
  reference: string,
): T | undefined {
  return storages.find(storage => storage.id === reference) ?? storages.find(storage => storage.type === reference)
}

/** 只解析已配置引用；未知或已删除身份保持原值，不能回落到其他账号。 */
export function resolveStorageReference(storages: readonly StorageOption[], reference: string): string {
  const storage = findStorage(storages, reference)
  return storage ? storageReference(storage) : reference
}

/** 为不支持多实例的旧调用方保留每种提供方的配置首项及原有顺序。 */
export function firstStorageInstances<T extends Pick<StorageOption, 'type'>>(storages: readonly T[]): T[] {
  const seen = new Set<string>()
  return storages.filter(storage => {
    if (seen.has(storage.type)) return false
    seen.add(storage.type)
    return true
  })
}

/** 拆分实例或插件类型 URI，保留 Windows 绝对和 drive-relative 盘符路径。 */
export function splitStorageUri(uri: string, defaultStorage = 'local'): { storage: string; path: string } {
  const match = /^([A-Za-z0-9][A-Za-z0-9_.-]*):([\s\S]*)$/.exec(uri)
  if (match && !/^[A-Za-z]$/.test(match[1])) return { storage: match[1], path: match[2] }
  return { storage: defaultStorage, path: uri }
}
