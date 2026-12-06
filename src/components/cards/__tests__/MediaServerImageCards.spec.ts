import type { MediaServerPlayItem } from '@/api/types'
import BackdropCard from '@/components/cards/BackdropCard.vue'
import PlayingBackdropCard from '@/components/cards/PlayingBackdropCard.vue'
import { openMediaServerItem } from '@/utils/appDeepLink'
import { renderWithProviders } from '@tests/support/render'
import { defineComponent, h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/appDeepLink', () => ({
  openMediaServerItem: vi.fn(),
}))

afterEach(() => {
  vi.clearAllMocks()
})

const media: MediaServerPlayItem = {
  id: 'media-1',
  image: 'https://media.example.com/poster.jpg',
  title: 'Test media',
  item_id: 'emby-item-1',
  server: 'Emby-客厅',
  server_type: 'emby',
  link: 'https://emby.example.com/web/index.html#!/item?id=emby-item-1',
}

const VImgStub = defineComponent({
  inheritAttrs: false,
  props: {
    aspectRatio: [String, Number],
    crossorigin: String,
    src: String,
  },
  emits: ['load', 'error'],
  setup:
    (props, { emit }) =>
    () =>
      h('img', {
        'data-aspect-ratio': props.aspectRatio !== undefined ? String(props.aspectRatio) : undefined,
        crossorigin: props.crossorigin,
        src: props.src,
        onLoad: () => emit('load'),
        onError: () => emit('error'),
      }),
})

describe('PlayingBackdropCard no-image fallback', () => {
  it('renders semantic card fallback without scrims when cover image is absent or fails', async () => {
    const { container } = await renderWithProviders(PlayingBackdropCard, {
      global: { stubs: { VImg: VImgStub } },
      props: { media: { ...media, image: '' } },
    })

    const card = container.querySelector('.playing-card')!
    expect(card).not.toHaveClass('playing-card--has-image')
    expect(container.querySelector('.playing-card__fallback')).toBeInTheDocument()
    expect(container.querySelector('.playing-card__scrim')).not.toBeInTheDocument()
    expect(container.querySelector('img')).not.toBeInTheDocument()
  })

  it('switches cleanly between real-image scrim mode and semantic fallback on load/error', async () => {
    const { container } = await renderWithProviders(PlayingBackdropCard, {
      global: { stubs: { VImg: VImgStub } },
      props: { media },
    })

    const card = container.querySelector('.playing-card')!
    const image = container.querySelector('img')!
    expect(card).not.toHaveClass('playing-card--has-image')
    expect(container.querySelector('.playing-card__fallback')).toBeInTheDocument()

    image.dispatchEvent(new Event('load'))
    await nextTick()
    expect(card).toHaveClass('playing-card--has-image')
    expect(container.querySelector('.playing-card__scrim')).toBeInTheDocument()
    expect(container.querySelector('.playing-card__fallback')).not.toBeInTheDocument()

    image.dispatchEvent(new Event('error'))
    await nextTick()
    expect(card).not.toHaveClass('playing-card--has-image')
    expect(container.querySelector('.playing-card__fallback')).toBeInTheDocument()
    expect(container.querySelector('.playing-card__scrim')).not.toBeInTheDocument()
  })
})

describe.each([
  ['BackdropCard', BackdropCard],
  ['PlayingBackdropCard', PlayingBackdropCard],
])('%s web open action', (_name, component) => {
  it('opens the matching media server item when the card is clicked', async () => {
    const { container } = await renderWithProviders(component, {
      global: { stubs: { VImg: VImgStub } },
      props: { media },
    })

    ;(container.querySelector('.v-card') as HTMLElement).click()

    await vi.waitFor(() => expect(openMediaServerItem).toHaveBeenCalledWith(media))
  })
})
