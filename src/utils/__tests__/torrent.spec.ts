import type { Context, TorrentInfo } from '@/api/types'
import { buildTorrentDownloadProps, getTorrentTitle, getTorrentPromotionKind } from '@/utils/torrent'
import { describe, expect, it } from 'vitest'

/** 构造携带旧目标信息的未确认资源缓存，验证下载边界不会采信它。 */
function candidate(): Context {
  return {
    match_status: 'candidate',
    match_reason: 'year_unverified',
    meta_info: { type: '电影', name: '星际穿越' },
    media_info: {
      type: '电影',
      title: '旧目标',
      title_year: '旧目标 (2014)',
      media_id: 'target',
      media_source: 'themoviedb',
    },
    torrent_info: {
      title: 'Interstellar 2014 1080p',
      category: '电影',
      media_id: 'source-hint',
      media_source: 'themoviedb',
    },
  } as Context
}

describe('torrent presentation and manual confirmation', () => {
  it('keeps resource title and removes unverified identities without changing the cache', () => {
    const context = candidate()
    expect(getTorrentTitle(context)).toBe('星际穿越')
    const props = buildTorrentDownloadProps(context)
    expect(props.title).toBe('星际穿越')
    expect(props.media).toBeUndefined()
    expect(props.torrent?.media_id).toBeUndefined()
    expect(props.torrent?.media_source).toBeUndefined()
    expect(context.torrent_info.media_id).toBe('source-hint')
    expect(context.media_info.media_id).toBe('target')
  })

  it('preserves the selected identity for confirmed resources', () => {
    const context = candidate()
    context.match_status = 'exact'
    const props = buildTorrentDownloadProps(context)
    expect(props.title).toBe('旧目标 (2014)')
    expect(props.media).toBe(context.media_info)
    expect(props.torrent).toBe(context.torrent_info)
  })
})

describe('torrent promotion facts', () => {
  it.each([
    [{ downloadvolumefactor: 0, volume_factor: 'FREE' }, 'free'],
    [{ downloadvolumefactor: 0.5, volume_factor: '50%' }, 'discount'],
    [{ uploadvolumefactor: 2, volume_factor: '2X' }, 'bonus'],
    [{ downloadvolumefactor: 2, volume_factor: '2x' }, 'other'],
    [{}, undefined],
    [{ downloadvolumefactor: null, uploadvolumefactor: null, volume_factor: '未知' }, undefined],
    [{ downloadvolumefactor: undefined, uploadvolumefactor: undefined, volume_factor: '未知' }, undefined],
    [{ downloadvolumefactor: 0, uploadvolumefactor: null, volume_factor: '未知' }, undefined],
    [{ downloadvolumefactor: null, uploadvolumefactor: 2, volume_factor: '未知' }, undefined],
    [{ downloadvolumefactor: NaN, volume_factor: '未知' }, undefined],
    [{ uploadvolumefactor: Infinity, volume_factor: '未知' }, undefined],
    [{ downloadvolumefactor: -1, volume_factor: '未知' }, undefined],
    [{ downloadvolumefactor: 0, volume_factor: '' }, undefined],
  ] satisfies [Partial<TorrentInfo>, string | undefined][])(
    'classifies known promotion without assuming missing values: %j',
    (override, expected) => {
      const torrent = { downloadvolumefactor: 1, uploadvolumefactor: 1, volume_factor: '1x', ...override }
      const snapshot = { ...torrent }
      expect(getTorrentPromotionKind(torrent)).toBe(expected)
      expect(torrent).toEqual(snapshot)
    },
  )

  it('does not create promotion from a missing torrent', () => {
    expect(getTorrentPromotionKind()).toBeUndefined()
    expect(getTorrentPromotionKind(null)).toBeUndefined()
  })
})
