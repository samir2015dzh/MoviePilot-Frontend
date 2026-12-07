import PersonDetailView from '@/views/discover/PersonDetailView.vue'
import { screen, waitFor } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: {
    get: (...args: unknown[]) => mocks.apiGet(...args),
  },
}))

const MediaCardListViewStub = defineComponent({
  name: 'MediaCardListView',
  props: {
    apipath: String,
  },
  setup(props) {
    return () => h('output', { 'aria-label': '人物作品', 'data-api-path': props.apipath })
  },
})

const VImgStub = defineComponent({
  props: { src: String },
  setup: props => () => h('img', { src: props.src }),
})

describe('PersonDetailView', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset()
  })

  it('loads Douban person detail and links to the Douban filmography endpoint', async () => {
    mocks.apiGet.mockResolvedValue({
      id: 1274242,
      source: 'douban',
      name: '周迅',
      avatar: { normal: 'https://img.example/actor.jpg' },
      biography: '中国女演员',
      also_known_as: ['Zhou Xun'],
    })

    await renderWithProviders(PersonDetailView, {
      props: { personid: '1274242', source: 'douban' },
      global: { stubs: { MediaCardListView: MediaCardListViewStub, VImg: VImgStub } },
    })

    expect(await screen.findByRole('heading', { name: '周迅' })).toBeInTheDocument()
    expect(mocks.apiGet).toHaveBeenCalledWith('douban/person/1274242')
    expect(screen.getByText('中国女演员')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByLabelText('人物作品')).toHaveAttribute('data-api-path', 'douban/person/credits/1274242')
    })
    expect(screen.getByRole('link', { name: /参演作品/ })).toHaveAttribute(
      'href',
      '/browse/douban/person/credits/1274242?title=参演作品',
    )
  })

  it.each(['anilist', 'bangumi'])(
    'shows the not-found state for a legacy %s person link without calling the removed endpoint',
    async source => {
      // AniList、Bangumi 数据源已删除，旧的人物链接不再请求对应接口，而是显示明确的出错提示。
      await renderWithProviders(PersonDetailView, {
        props: { personid: '95075', source },
        global: { stubs: { MediaCardListView: MediaCardListViewStub, VImg: VImgStub } },
      })

      expect(await screen.findByText('出错啦！')).toBeInTheDocument()
      expect(mocks.apiGet).not.toHaveBeenCalled()
    },
  )
})
