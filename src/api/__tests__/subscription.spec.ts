import {
  refreshSubscriptionMetadata,
  refreshSubscriptions,
  resetSubscription,
  searchAllSubscriptions,
  searchSubscription,
} from '@/api/subscription'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiPost: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    post: mocks.apiPost,
  }),
}))

describe('subscription API', () => {
  beforeEach(() => {
    mocks.apiPost.mockReset().mockResolvedValue({ success: true })
  })

  it('uses POST for subscription commands', async () => {
    await searchSubscription(7)
    await resetSubscription(8)
    await searchAllSubscriptions()
    await refreshSubscriptions()
    await refreshSubscriptionMetadata()

    expect(mocks.apiPost).toHaveBeenNthCalledWith(1, 'subscribe/search/7')
    expect(mocks.apiPost).toHaveBeenNthCalledWith(2, 'subscribe/reset/8')
    expect(mocks.apiPost).toHaveBeenNthCalledWith(3, 'subscribe/search')
    expect(mocks.apiPost).toHaveBeenNthCalledWith(4, 'subscribe/refresh')
    expect(mocks.apiPost).toHaveBeenNthCalledWith(5, 'subscribe/check')
  })

  it('passes an optional media type as the command query parameter', async () => {
    await searchAllSubscriptions('电视剧')
    await refreshSubscriptions('电视剧')
    await refreshSubscriptionMetadata('电视剧')

    expect(mocks.apiPost).toHaveBeenNthCalledWith(1, 'subscribe/search', undefined, { params: { type: '电视剧' } })
    expect(mocks.apiPost).toHaveBeenNthCalledWith(2, 'subscribe/refresh', undefined, { params: { type: '电视剧' } })
    expect(mocks.apiPost).toHaveBeenNthCalledWith(3, 'subscribe/check', undefined, { params: { type: '电视剧' } })
  })
})
