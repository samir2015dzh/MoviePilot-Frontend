import { isValidMediaSourceId, parseMediaDataSources, supportsMediaSourceType } from '@/utils/mediaId'
import { describe, expect, it } from 'vitest'

describe('media source identity utils', () => {
  it('recognizes sources that declare video capabilities', () => {
    expect(supportsMediaSourceType({ media_types: ['电影', '电视剧'] })).toBe(true)
    expect(supportsMediaSourceType({ media_types: ['movie'] })).toBe(true)
    expect(supportsMediaSourceType({ media_types: ['未知'] })).toBe(false)
    expect(supportsMediaSourceType({ media_types: [] })).toBe(false)
  })

  it.each([
    ['themoviedb', ['themoviedb']],
    [' douban, bangumi,unknown,douban ', ['douban', 'bangumi', 'unknown']],
    [' Acme.Video,invalid:source,acme.video ', ['acme.video']],
    [
      ['douban', 'anilist,bangumi', null, 'douban'],
      ['douban', 'anilist', 'bangumi'],
    ],
    [undefined, []],
  ])('normalizes route media sources from %j', (value, expected) => {
    expect(parseMediaDataSources(value)).toEqual(expected)
  })

  it('validates source-specific IDs without assuming every provider uses numeric IDs', () => {
    expect(isValidMediaSourceId('', 'themoviedb')).toBe(true)
    expect(isValidMediaSourceId('   ', 'douban')).toBe(true)
    expect(isValidMediaSourceId(0, 'themoviedb')).toBe(false)
    expect(isValidMediaSourceId('0', 'bilibili')).toBe(false)
    expect(isValidMediaSourceId('tt0111161', 'imdb')).toBe(true)
    expect(isValidMediaSourceId('0111161', 'imdb')).toBe(false)
    expect(isValidMediaSourceId('BV1xx411c7mD', 'bilibili')).toBe(true)
  })
})
