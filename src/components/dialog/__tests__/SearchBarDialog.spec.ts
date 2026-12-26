import SearchBarDialog from '@/components/dialog/SearchBarDialog.vue'
import { DEFAULT_PERMISSIONS } from '@/utils/permission'
import { screen, waitFor, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@tests/support/render'
import { seedMediaSourceCatalog } from '@tests/support/msw/handlers/catalog'
import { createSubscribe } from '@tests/support/factories/subscribe'
import { defineComponent, type Component } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  navMenus: vi.fn(),
}))

vi.mock('@/router/i18n-menu', async importOriginal => {
  const actual = await importOriginal<typeof import('@/router/i18n-menu')>()
  return {
    ...actual,
    getNavMenus: (...args: Parameters<typeof actual.getNavMenus>) =>
      mocks.navMenus(...args) ?? actual.getNavMenus(...args),
  }
})

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: (...args: unknown[]) => mocks.apiGet(...args),
  }),
}))

const IconStub = defineComponent({
  name: 'VIcon',
  props: {
    icon: String,
  },
  template: '<i :data-icon="icon" />',
})

/** 按用户权限和全局来源设置渲染真实搜索浮层。 */
async function renderSearchBar(
  overrides: {
    features?: Record<string, boolean>
    managePermission?: boolean
    searchPermission?: boolean
    searchSource?: string
    subscribePermission?: boolean
    superUser?: boolean
  } = {},
  component: Component = SearchBarDialog,
) {
  return renderWithProviders(component, {
    props: {
      modelValue: true,
    },
    initialState: {
      user: {
        permissions: {
          ...DEFAULT_PERMISSIONS,
          admin: false,
          manage: overrides.managePermission ?? false,
          search: overrides.searchPermission ?? false,
          subscribe: overrides.subscribePermission ?? false,
          features: overrides.features ?? {},
        },
        userName: 'tester',
        superUser: overrides.superUser ?? false,
      },
      // 全局设置走真实 action，便于断言“媒体搜索数据源”配置对搜索框默认勾选的影响。
      globalSettings: {
        data: overrides.searchSource ? { SEARCH_SOURCE: overrides.searchSource } : {},
        initialized: true,
      },
    },
    stubActions: false,
    global: {
      stubs: {
        VDialogCloseBtn: true,
        VIcon: IconStub,
      },
    },
  })
}

/** 定位包含指定标题的搜索结果条目。 */
function getSearchItem(title: string): HTMLElement {
  const item = screen.getByText(title).closest('.v-list-item')
  if (!(item instanceof HTMLElement)) throw new Error(`Search item not found: ${title}`)
  return item
}

describe('SearchBarDialog media source selection', () => {
  beforeEach(() => {
    localStorage.clear()
    seedMediaSourceCatalog()
    mocks.navMenus.mockReset()
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === 'plugin/') return Promise.resolve([])
      if (path === 'system/setting/public/IndexerSites') return Promise.resolve({ value: [11, 99] })
      if (path === 'site/') {
        return Promise.resolve([
          { id: 11, is_active: true, name: '影视站' },
          { id: 99, is_active: true, name: '综合站' },
        ])
      }
      throw new Error(`Unexpected GET ${path}`)
    })
  })

  it('Web 最近搜索支持单项删除与清空历史，单项删除不回填关键词', async () => {
    localStorage.setItem('MP_RecentSearches', JSON.stringify(['星际穿越', '盗梦空间']))
    const user = userEvent.setup()
    await renderSearchBar({ searchPermission: true })

    const clearBtn = await screen.findByRole('button', { name: '清空历史' })
    // 避免 x-small 与 density="compact" 叠加将按钮高度压到 0.5rem，导致悬停背景只覆盖文字上方。
    expect(clearBtn).not.toHaveClass('v-btn--density-compact')
    expect(clearBtn).toHaveClass('v-btn--size-small')
    expect(screen.getByText('星际穿越')).toBeInTheDocument()
    expect(screen.getByText('盗梦空间')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '删除搜索「星际穿越」' }))

    expect(screen.queryByText('星际穿越')).not.toBeInTheDocument()
    expect(screen.getByText('盗梦空间')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('MP_RecentSearches') || '[]')).toEqual(['盗梦空间'])
    const input = screen.getByPlaceholderText('搜索电影、剧集以及更多...') as HTMLInputElement
    expect(input.value).toBe('')

    await user.click(screen.getByRole('button', { name: '清空历史' }))
    expect(localStorage.getItem('MP_RecentSearches')).toBeNull()
    expect(screen.queryByText('盗梦空间')).not.toBeInTheDocument()
  })

  it.each([false, true])('keeps search entries visible with untitled subscriptions (superUser=%s)', async superUser => {
    const subscriptions = [
      ...[null, undefined, ''].map(name => ({ ...createSubscribe(), name })),
      createSubscribe({ name: 'Alpha visible' }),
      createSubscribe({ name: 'Alpha private', username: 'other' }),
      createSubscribe({ name: 'Unrelated' }),
    ]
    const defaultGet = mocks.apiGet.getMockImplementation()!
    mocks.apiGet.mockImplementation((path: string) =>
      path === 'subscribe/' ? Promise.resolve(subscriptions) : defaultGet(path),
    )
    const user = userEvent.setup()
    await renderSearchBar({ subscribePermission: true, searchPermission: true, managePermission: true, superUser })
    const input = await screen.findByPlaceholderText('搜索电影、剧集以及更多...')
    await waitFor(() => expect(mocks.apiGet).toHaveBeenCalledWith('subscribe/'))

    await user.type(input, 'aLpHa')

    expect(screen.getByText('Alpha visible')).toBeInTheDocument()
    expect(Boolean(screen.queryByText('Alpha private'))).toBe(superUser)
    expect(screen.queryByText('Unrelated')).not.toBeInTheDocument()
    expect(getSearchItem('影视')).toBeInTheDocument()
    expect(screen.queryByText('搜索订阅分享')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '选择站点' })).toHaveLength(1)
  })

  it('keeps other search entries visible when a menu title is absent', async () => {
    mocks.navMenus.mockReturnValue([
      { title: null, to: '/untitled' },
      { to: '/untitled-too' },
      { title: 'Alpha menu', to: '/alpha' },
    ])
    const user = userEvent.setup()
    await renderSearchBar({ searchPermission: true, managePermission: true })
    const input = await screen.findByPlaceholderText('搜索电影、剧集以及更多...')

    await user.type(input, 'aLpHa')

    expect(screen.getByText('Alpha menu')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '选择站点' })).toHaveLength(1)
    // 站点字幕功能已删除，站点资源分组只剩种子搜索一项。
    expect(screen.queryByText(/字幕/)).not.toBeInTheDocument()
  })

  it('gates media search entries by the search category only', async () => {
    const user = userEvent.setup()
    const { unmount } = await renderSearchBar()
    await user.type(await screen.findByPlaceholderText('搜索电影、剧集以及更多...'), '流浪地球')
    expect(screen.queryByText('影视')).not.toBeInTheDocument()
    unmount()

    await renderSearchBar({ searchPermission: true, features: { 'search.resource': false } })
    await user.type(await screen.findByPlaceholderText('搜索电影、剧集以及更多...'), '流浪地球')
    expect(getSearchItem('影视')).toBeInTheDocument()
  })

  it('defaults media searches to TheMovieDB when no global search source is configured', async () => {
    const user = userEvent.setup()
    const { router } = await renderSearchBar({ searchPermission: true })
    const input = await screen.findByPlaceholderText('搜索电影、剧集以及更多...')

    expect(input.getAttribute('id')).toBe('global-media-search')
    expect(input.getAttribute('aria-label')).toBe('搜索电影、剧集以及更多...')

    await user.type(input, '流浪地球{Enter}')

    await waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/browse/media/search')
      expect(router.currentRoute.value.query).toEqual({
        media_source: 'themoviedb',
        title: '流浪地球',
        type: 'media',
      })
    })
  })

  it('follows the global media search source configuration and passes multiple sources', async () => {
    const user = userEvent.setup()
    // 旧配置可能仍包含已删除的 Bangumi 来源，默认勾选时直接忽略。
    const { router } = await renderSearchBar({ searchPermission: true, searchSource: 'themoviedb,douban,bangumi' })
    const input = await screen.findByPlaceholderText('搜索电影、剧集以及更多...')

    await user.type(input, '芙莉莲')
    const mediaItem = getSearchItem('影视')

    const mediaGroup = within(mediaItem).getByRole('group', { name: '影视搜索数据源' })
    expect(within(mediaGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    expect(within(mediaGroup).getByRole('button', { name: '使用 豆瓣 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    expect(within(mediaGroup).queryByRole('button', { name: '使用 Bangumi 搜索' })).not.toBeInTheDocument()

    await user.click(input)
    await user.keyboard('{Enter}')

    await waitFor(() => {
      expect(router.currentRoute.value.query).toEqual({
        media_source: 'themoviedb,douban',
        title: '芙莉莲',
        type: 'media',
      })
    })
  })

  it('places supported sources inside each search item and supports multi-source selection', async () => {
    const user = userEvent.setup()
    const { router } = await renderSearchBar({ searchPermission: true })
    const input = await screen.findByPlaceholderText('搜索电影、剧集以及更多...')

    await user.type(input, '芙莉莲')
    const mediaItem = getSearchItem('影视')
    const collectionItem = getSearchItem('系列合集')
    const personItem = getSearchItem('人物')

    const mediaGroup = within(mediaItem).getByRole('group', { name: '影视搜索数据源' })
    const collectionGroup = within(collectionItem).getByRole('group', { name: '系列合集搜索数据源' })
    const personGroup = within(personItem).getByRole('group', { name: '人物搜索数据源' })

    expect(within(mediaGroup).getAllByRole('button')).toHaveLength(2)
    expect(within(collectionGroup).getAllByRole('button')).toHaveLength(1)
    expect(within(collectionGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' })).toBeInTheDocument()
    expect(within(personGroup).getAllByRole('button')).toHaveLength(2)
    expect(within(personGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    expect(within(personGroup).getByRole('button', { name: '使用 豆瓣 搜索' })).not.toHaveClass(
      'media-source-button--active',
    )
    expect(within(mediaGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' })).toHaveClass(
      'media-source-button--active',
    )

    // 追加选择豆瓣后再取消 TheMovieDb，传给后端的来源只剩豆瓣。
    await user.click(within(mediaGroup).getByRole('button', { name: '使用 豆瓣 搜索' }))
    expect(within(mediaGroup).getByRole('button', { name: '使用 豆瓣 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    await user.click(within(mediaGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' }))
    expect(within(mediaGroup).getByRole('button', { name: '使用 豆瓣 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    expect(within(mediaGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' })).not.toHaveClass(
      'media-source-button--active',
    )

    await user.click(input)
    await user.keyboard('{Enter}')

    await waitFor(() => {
      expect(router.currentRoute.value.query).toEqual({
        media_source: 'douban',
        title: '芙莉莲',
        type: 'media',
      })
    })
  })

  it('passes the selected Douban source to the person search endpoint', async () => {
    const user = userEvent.setup()
    const { router } = await renderSearchBar({ searchPermission: true })
    const input = await screen.findByPlaceholderText('搜索电影、剧集以及更多...')

    await user.type(input, '周星驰')
    const personItem = getSearchItem('人物')
    const personGroup = within(personItem).getByRole('group', { name: '人物搜索数据源' })
    await user.click(within(personGroup).getByRole('button', { name: '使用 豆瓣 搜索' }))
    await user.click(within(personGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' }))
    await user.click(personItem)

    await waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/browse/media/search')
      expect(router.currentRoute.value.query).toEqual({
        media_source: 'douban',
        title: '周星驰',
        type: 'person',
      })
    })
  })
})
