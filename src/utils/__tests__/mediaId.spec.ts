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
    [' douban, bilibili,unknown,douban ', ['douban', 'bilibili', 'unknown']],
    [' Acme.Video,invalid:source,acme.video ', ['acme.video']],
    [
      ['douban', 'migu,bilibili', null, 'douban'],
      ['douban', 'migu', 'bilibili'],
    ],
    [undefined, []],
  ])('normalizes route media sources from %j', (value, expected) => {
    expect(parseMediaDataSources(value)).toEqual(expected)
  })

  it('validates native IDs without assuming every provider uses numeric IDs', () => {
    expect(isValidMediaSourceId('')).toBe(true)
    expect(isValidMediaSourceId('   ')).toBe(true)
    expect(isValidMediaSourceId(0)).toBe(false)
    expect(isValidMediaSourceId('0')).toBe(false)
    expect(isValidMediaSourceId('0111161')).toBe(true)
    expect(isValidMediaSourceId('BV1xx411c7mD')).toBe(true)
  })
})
