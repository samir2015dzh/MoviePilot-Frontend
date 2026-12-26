import type { MediaServerPlayItem } from '@/api/types'
import BackdropCard from '@/components/cards/BackdropCard.vue'
import { renderWithProviders } from '@tests/support/render'
import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'

const media: MediaServerPlayItem = {
  id: 'media-1',
  image: 'https://media.example.com/poster.jpg',
  title: 'Test media',
  item_id: 'emby-item-1',
  server: 'Emby-客厅',
  server_type: 'emby',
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

describe('BackdropCard display-only card', () => {
  it('does not expose a link or button that opens the media server', async () => {
    const { container } = await renderWithProviders(BackdropCard, {
      global: { stubs: { VImg: VImgStub } },
      props: { media },
    })

    const card = container.querySelector('.v-card') as HTMLElement
    expect(card).not.toHaveClass('v-card--link')
    expect(card).not.toHaveAttribute('role', 'button')
    expect(card).not.toHaveAttribute('tabindex')
    expect(container.querySelector('a')).not.toBeInTheDocument()
  })
})
