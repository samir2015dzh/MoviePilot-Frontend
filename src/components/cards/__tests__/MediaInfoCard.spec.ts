import MediaInfoCard from '@/components/cards/MediaInfoCard.vue'
import { screen } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { describe, expect, it } from 'vitest'

describe('MediaInfoCard', () => {
  it('renders only the title summary for movie contexts', async () => {
    await renderWithProviders(MediaInfoCard, {
      props: {
        context: {
          meta_info: {
            name: '流浪地球',
            type: '电影',
          },
          media_info: {
            title: '流浪地球',
            type: '电影',
            release_date: '2019-02-05',
            genres: ['科幻', '冒险'],
            year: 2019,
          },
        },
      },
    })

    // 影视识别结果只展示标题摘要，不展开日期和风格标签
    expect(screen.getByText('流浪地球')).toBeInTheDocument()
    expect(screen.queryByText('2019-02-05')).not.toBeInTheDocument()
    expect(screen.queryByText('科幻')).not.toBeInTheDocument()
    expect(screen.queryByText('冒险')).not.toBeInTheDocument()
  })
})
