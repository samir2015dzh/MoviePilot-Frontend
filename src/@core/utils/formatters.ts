import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import ZH_CN from 'dayjs/locale/zh-cn'

dayjs.extend(relativeTime)
dayjs.locale(ZH_CN)

// 格式化下载量显示，超过1000显示为x.xk格式
export function formatDownloadCount(num: number): string {
  if (!num || num < 1000) return num?.toLocaleString() || '0'

  return `${(num / 1000).toFixed(1)}k`
}

// 格式化为Sxx
export const formatSeason = (value: string) => (value ? `S${value.padStart(2, '0')}` : '')

/**
 * 格式化为 SxxExx 季集标识，多个连续集会合并为范围。
 */
export function formatSeasonEpisode(season: number | string | null | undefined, episodeNumbers: number[]): string {
  const seasonText = season === null || season === undefined || season === '' ? '' : formatSeason(String(season))
  const normalizedNumbers = [...new Set(episodeNumbers)]
    .map(number => Number(number))
    .filter(number => Number.isFinite(number) && number > 0)
    .sort((first, second) => first - second)

  if (!normalizedNumbers.length) return seasonText

  const formatEpisode = (number: number) => `E${String(number).padStart(2, '0')}`
  const ranges: string[] = []
  let start = normalizedNumbers[0]
  let end = normalizedNumbers[0]

  for (let index = 1; index < normalizedNumbers.length; index++) {
    const currentNumber = normalizedNumbers[index]

    if (currentNumber === end + 1) {
      end = currentNumber
    } else {
      ranges.push(start === end ? formatEpisode(start) : `${formatEpisode(start)}-${formatEpisode(end)}`)
      start = currentNumber
      end = currentNumber
    }
  }

  ranges.push(start === end ? formatEpisode(start) : `${formatEpisode(start)}-${formatEpisode(end)}`)

  return `${seasonText}${ranges.join('、')}`
}

// 格式化为xx[TGMK]B
export function formatFileSize(bytes: number, decimals = 2, prefix = false) {
  // 负数标记
  let negative = false
  let size = bytes
  if (bytes < 0) {
    negative = true
    size = Math.abs(bytes)
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let unitIndex = 0

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex++
  }
  if (negative) return `-${size.toFixed(decimals)} ${units[unitIndex]}`
  else
    return prefix ? `+${size.toFixed(decimals)} ${units[unitIndex]}` : `${size.toFixed(decimals)} ${units[unitIndex]}`
}

// YYYY-MM-DD 转化为Date
export function parseDate(dateString: string): Date | null {
  if (!dateString) return null
  const [year, month, day] = dateString.split('-').map(Number)

  return new Date(year, month - 1, day)
}

// 文件大小格式化
export function formatBytes(bytes: number, decimals = 2) {
  if (bytes === 0) return '0 bytes'

  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']

  const i = Math.floor(Math.log(bytes) / Math.log(k))

  return `${Number.parseFloat((bytes / k ** i).toFixed(dm))} ${sizes[i]}`
}

// 将yyyy-mm-dd hh:mm:ss转换为时间差，如：1小时前，1天前
export function formatDateDifference(dateString: string): string {
  if (!dateString) return ''
  return dayjs(dateString).fromNow()
}

// 格式化评分，10 分及以下统一保留一位小数，超出则按千/百万缩写。
export function formatRating(rating: number): string {
  if (!rating) return ''
  if (rating <= 10) return Number(rating).toFixed(1)
  if (rating < 1000) return rating.toLocaleString()
  if (rating < 1000 * 1000) return `${(rating / 1000).toFixed(1)}K`
  return `${(rating / 1000 / 1000).toFixed(1)}M`
}
