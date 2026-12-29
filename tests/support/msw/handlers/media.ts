import type { MediaStatusQuery, MediaStatusResult } from '@/api/mediaStatus'
import type { MediaInfo, MediaSeason, NotExistMediaInfo, TmdbEpisode } from '@/api/types'
import { HttpResponse, http, type JsonBodyType } from 'msw'
import { apiJson } from '../response'

const API_BASE_URL = 'http://localhost/api/v1/'

export const mediaApiUrls = {
  details: (mediaId: string) => new URL(`media/${mediaId}`, API_BASE_URL).href,
  episodeGroups: (tmdbId: number) => new URL(`media/groups/${tmdbId}`, API_BASE_URL).href,
  existsRemote: new URL('mediaserver/exists_remote', API_BASE_URL).href,
  groupSeasons: (episodeGroup: string) => new URL(`media/group/seasons/${episodeGroup}`, API_BASE_URL).href,
  list: (sourcePath: string) => new URL(sourcePath.replace(/^\//, ''), API_BASE_URL).href,
  notExists: new URL('mediaserver/notexists', API_BASE_URL).href,
  seasons: new URL('media/seasons', API_BASE_URL).href,
  status: new URL('media/status', API_BASE_URL).href,
}

function dataResponse(body: JsonBodyType, status: number) {
  if (status >= 400) return HttpResponse.json(body, { status })
  return apiJson(body, { status })
}

/** 媒体状态批量接口：同一批的每个条目都返回 status 指定的状态，未指定的字段按未订阅、未入库处理。 */
export function mediaStatusHandler(
  status: Partial<MediaStatusResult> | ((query: MediaStatusQuery) => Partial<MediaStatusResult>) = {},
  httpStatus = 200,
  onRequest: (queries: MediaStatusQuery[]) => void = () => {},
) {
  return http.post(mediaApiUrls.status, async ({ request }) => {
    const queries = (await request.json()) as MediaStatusQuery[]
    onRequest(queries)
    if (httpStatus >= 400) return new HttpResponse(null, { status: httpStatus })
    return apiJson(
      queries.map(query => ({
        subscribed: false,
        seasons: {},
        ...(typeof status === 'function' ? status(query) : status),
      })),
    )
  })
}

export function mediaDetailsHandler(
  mediaId: number | string,
  response: MediaInfo,
  status = 200,
  onRequest: (url: URL) => void = () => {},
) {
  return http.get(mediaApiUrls.details(String(mediaId)), ({ request }) => {
    onRequest(new URL(request.url))
    return dataResponse(response as unknown as JsonBodyType, status)
  })
}

export function mediaRemoteExistsHandler(
  response: Record<number, number[]>,
  status = 200,
  onRequest: (payload: Record<string, unknown>) => void | Promise<void> = () => {},
) {
  return http.post(mediaApiUrls.existsRemote, async ({ request }) => {
    await onRequest((await request.json()) as Record<string, unknown>)
    return dataResponse(response as JsonBodyType, status)
  })
}

export function tmdbSeasonEpisodesHandler(
  tmdbId: number,
  season: number,
  response: TmdbEpisode[],
  status = 200,
  onRequest: (url: URL) => void = () => {},
) {
  return http.get(new URL(`tmdb/${tmdbId}/${season}`, API_BASE_URL).href, ({ request }) => {
    onRequest(new URL(request.url))
    return dataResponse(response as unknown as JsonBodyType, status)
  })
}

export function mediaSeasonsHandler(
  response: MediaSeason[],
  status = 200,
  onRequest: (url: URL) => void | Promise<void> = () => {},
) {
  return http.get(mediaApiUrls.seasons, async ({ request }) => {
    await onRequest(new URL(request.url))
    return dataResponse(response as unknown as JsonBodyType, status)
  })
}

export function mediaEpisodeGroupsHandler(
  tmdbId: number,
  response: Record<string, unknown>[],
  status = 200,
  onRequest: (url: URL) => void | Promise<void> = () => {},
) {
  return http.get(mediaApiUrls.episodeGroups(tmdbId), async ({ request }) => {
    await onRequest(new URL(request.url))
    return dataResponse(response as JsonBodyType, status)
  })
}

export function mediaGroupSeasonsHandler(
  episodeGroup: string,
  response: MediaSeason[],
  status = 200,
  onRequest: (url: URL) => void | Promise<void> = () => {},
) {
  return http.get(mediaApiUrls.groupSeasons(episodeGroup), async ({ request }) => {
    await onRequest(new URL(request.url))
    return dataResponse(response as unknown as JsonBodyType, status)
  })
}

export function mediaNotExistsHandler(
  response: NotExistMediaInfo[],
  status = 200,
  onRequest: (payload: Record<string, unknown>, url: URL) => void | Promise<void> = () => {},
) {
  return http.post(mediaApiUrls.notExists, async ({ request }) => {
    const payload = (await request.json()) as Record<string, unknown>
    await onRequest(payload, new URL(request.url))
    return dataResponse(response as unknown as JsonBodyType, status)
  })
}

/** 媒体卡片列表按调用方给出的 API 路径取数，例如详情页的推荐、类似作品行。 */
export function mediaListHandler(
  sourcePath: string,
  response: JsonBodyType | JsonBodyType[],
  status = 200,
  onRequest: () => void = () => {},
) {
  return http.get(mediaApiUrls.list(sourcePath), () => {
    onRequest()
    if (status >= 400) return HttpResponse.json(response as JsonBodyType, { status })
    return apiJson(response, { status })
  })
}
