import type { SubtitleInfo } from '@/api/types'
import SubtitleCard from '@/components/cards/SubtitleCard.vue'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen } from '@testing-library/vue'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  openSharedDialog: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: { get: mocks.apiGet },
}))

vi.mock('@/composables/useSharedDialog', () => ({
  openSharedDialog: (...args: unknown[]) => mocks.openSharedDialog(...args),
}))

const subtitle: SubtitleInfo = {
  enclosure: 'https://site.example/download/subtitle/42',
  page_url: 'https://site.example/subtitles/42',
  site_name: '示例站点',
  title: 'Goal.2026.chs.srt',
}

describe('SubtitleCard', () => {
  it('only displays a site subtitle result and links to the site page now that site subtitle download is removed', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await renderWithProviders(SubtitleCard, { props: { subtitle } })

    expect(screen.getByText('Goal.2026.chs.srt')).toBeInTheDocument()
    await fireEvent.click(screen.getByText('Goal.2026.chs.srt'))
    expect(mocks.openSharedDialog).not.toHaveBeenCalled()

    await fireEvent.click(screen.getByRole('button'))
    expect(open).toHaveBeenCalledWith('https://site.example/subtitles/42', '_blank')
  })
})
