import api from '@/api'
import type { FileItem } from '@/api/types'
import { nativeChromeActive } from '@/native/layout'

const localMediaExtensions = new Set([
  '.3gp',
  '.asf',
  '.avi',
  '.divx',
  '.flv',
  '.m2ts',
  '.m4v',
  '.mkv',
  '.mov',
  '.mp4',
  '.mpeg',
  '.mpg',
  '.mts',
  '.mxf',
  '.ogv',
  '.strm',
  '.ts',
  '.vob',
  '.webm',
  '.wmv',
])

const localAudioExtensions = new Set([
  '.ac3',
  '.aac',
  '.amr',
  '.aif',
  '.aifc',
  '.aiff',
  '.alac',
  '.ape',
  '.caf',
  '.dff',
  '.dsf',
  '.flac',
  '.m4a',
  '.m4b',
  '.m4p',
  '.mka',
  '.mid',
  '.midi',
  '.mp3',
  '.mpc',
  '.oga',
  '.ogg',
  '.opus',
  '.tak',
  '.tta',
  '.wav',
  '.wma',
  '.wv',
  '.pcm',
])

/** 决定原生播放器呈现视频控制层或音频播放界面。 */
export type PlaybackMediaType = 'video' | 'audio'

/** 判断当前 App 是否已完成原生播放器能力协商。 */
export function canUseNativeMediaPlayback(): boolean {
  return typeof window !== 'undefined' && nativeChromeActive.value && window.MoviePilotNative?.playbackVersion === 1
}

/** 检查文件管理条目是否为本地支持的视频、音频或 STRM 文件。 */
export function isLocalPlayableMediaFile(item: Partial<Pick<FileItem, 'storage' | 'type' | 'path'>>): boolean {
  if (item.storage !== 'local' || item.type !== 'file' || !item.path) return false
  const filename = item.path.split(/[\\/]/).at(-1) || ''
  const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  return localMediaExtensions.has(extension) || localAudioExtensions.has(extension)
}

/** 按文件名扩展名识别音频，其余可播放文件按视频处理。 */
export function getLocalPlaybackMediaType(file: Pick<FileItem, 'name' | 'path'>): PlaybackMediaType {
  const filename = file.path?.split(/[\\/]/).at(-1) || file.name || ''
  const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  return localAudioExtensions.has(extension) ? 'audio' : 'video'
}

/** 将媒体库命中的条目按服务器来源送入 App 原生播放器。 */
export function playMediaServerLibraryItem(itemId: string, title: string, server?: string): boolean {
  if (!canUseNativeMediaPlayback() || !itemId || !title) return false
  window.dispatchEvent(
    new CustomEvent('moviepilot:playback-open', {
      detail: { itemId, title, ...(server ? { server } : {}) },
    }),
  )
  return true
}

/** 通过后端的短期单文件票据在 App 中播放选中的本地文件。 */
export async function playLocalMediaFile(file: FileItem, title: string): Promise<boolean> {
  if (!canUseNativeMediaPlayback() || !isLocalPlayableMediaFile(file)) return false
  const ticket = await api.post<{ item_id: string }>(
    'mediaserver/stream-ticket',
    {
      file: {
        storage: file.storage,
        type: file.type,
        name: file.name,
        path: file.path,
        fileid: file.fileid,
      },
      media_type: getLocalPlaybackMediaType(file),
    },
    { feedback: 'silent' },
  )
  if (!ticket?.item_id) throw new Error('missing_media_ticket')
  window.dispatchEvent(
    new CustomEvent('moviepilot:playback-open', {
      detail: { itemId: ticket.item_id, title },
    }),
  )
  return true
}
