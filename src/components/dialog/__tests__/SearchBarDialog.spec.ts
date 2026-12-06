import SearchBarDialog from '@/components/dialog/SearchBarDialog.vue'
import { DEFAULT_PERMISSIONS } from '@/utils/permission'
import { screen, waitFor, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@tests/support/render'
import { seedMediaSourceCatalog } from '@tests/support/msw/handlers/catalog'
import { createSubscribe } from '@tests/support/factories/subscribe'
import { defineComponent, h, ref, type Component } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NativeLayoutAdapter } from '@/native/layout'

const nativeLayout = new NativeLayoutAdapter(document, window)

afterEach(() => {
  nativeLayout.setActive(false)
  delete window.MoviePilotNative
})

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
      showActivator: true,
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

  it('独立页面按类型提供不同来源，空关键词禁止提交但保留近期搜索', async () => {
    localStorage.setItem('MP_RecentSearches', JSON.stringify(['星际穿越']))
    const dialog = ref<InstanceType<typeof SearchBarDialog>>()
    const host = defineComponent({
      inheritAttrs: false,
      setup: () => () => h(SearchBarDialog, { ref: dialog, modelValue: false }),
    })
    const { router } = await renderSearchBar({ searchPermission: true }, host)
    const page = () => dialog.value!.nativeSearchPage()
    const media = page().sections.find(section => section.id === 'media')!.items
    const sources = (type: string) =>
      media.find(item => item.id === `media-${type}`)!.children!.filter(item => !item.primary)
    expect(sources('media').some(item => item.id.endsWith('douban'))).toBe(true)
    expect(sources('collection').map(item => item.id)).toEqual(['source-collection-themoviedb'])
    expect(sources('person').map(item => item.id)).toEqual(['source-person-themoviedb', 'source-person-douban'])
    expect(media.every(item => item.children!.find(child => child.primary)!.enabled === false)).toBe(true)
    const recent = page().sections.find(section => section.id === 'recent')!.items[0]
    recent.invoke?.()
    expect(router.currentRoute.value.path).toBe('/')
    expect(page().search!.text).toBe('星际穿越')
    expect(page().sections.find(section => section.id === 'recent')!.items).toEqual([])
  })

  it('原生搜索分类增加媒体库，并跳转到媒体库搜索结果页', async () => {
    nativeLayout.setActive(true)
    window.MoviePilotNative = {
      transportVersion: 1,
      playbackVersion: 1,
      postMessage: () => undefined,
    }
    const dialog = ref<InstanceType<typeof SearchBarDialog>>()
    const host = defineComponent({
      inheritAttrs: false,
      setup: () => () => h(SearchBarDialog, { ref: dialog, modelValue: false }),
    })
    const { router } = await renderSearchBar({ searchPermission: true }, host)
    const page = () => dialog.value!.nativeSearchPage()
    page().onQuery?.('星际穿越')
    const library = page()
      .sections.find(section => section.id === 'media')!
      .items.find(item => item.id === 'media-library')

    expect(library?.title).toBe('媒体库')
    await library?.children?.find(item => item.primary)?.invoke?.()
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/media-library/search'))
    expect(router.currentRoute.value.query).toEqual({ query: '星际穿越' })
  })

  it('独立资源页面按资源类型加载站点，提交使用当前类型选择', async () => {
    const dialog = ref<InstanceType<typeof SearchBarDialog>>()
    const host = defineComponent({
      inheritAttrs: false,
      setup: () => () => h(SearchBarDialog, { ref: dialog, modelValue: false }),
    })
    const { router } = await renderSearchBar({ searchPermission: true }, host)
    const page = () => dialog.value!.nativeSearchPage()
    page().onQuery?.('关键词')
    const category = (type: string) =>
      page()
        .sections.find(section => section.id === 'resources')!
        .items.find(item => item.id === `resource-${type}`)!
    await category('torrent').invoke?.()
    expect(
      category('torrent')
        .children!.filter(item => item.id.startsWith('native-sites-select-'))
        .map(item => item.title),
    ).toEqual(['影视站、综合站'])
    expect(category('subtitle').children!.find(item => item.primary)!.enabled).toBe(false)
    await category('subtitle').invoke?.()
    expect(category('subtitle').children!.find(item => item.primary)!.enabled).toBe(true)
    await category('subtitle')
      .children!.find(item => item.primary)!
      .invoke?.()
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/resource'))
    expect(router.currentRoute.value.query).toMatchObject({ sites: '11,99', result_type: 'subtitle' })
  })

  it('站点目录收起为已选摘要，弹窗确认只保存当前资源类型，取消保留选择', async () => {
    const defaultGet = mocks.apiGet.getMockImplementation()!
    mocks.apiGet.mockImplementation((path: string) =>
      path === 'site/'
        ? Promise.resolve(
            Array.from({ length: 40 }, (_, index) => ({ id: index + 1, is_active: true, name: `站点 ${index + 1}` })),
          )
        : defaultGet(path),
    )
    const user = userEvent.setup()
    const dialog = ref<InstanceType<typeof SearchBarDialog>>()
    const host = defineComponent({
      inheritAttrs: false,
      setup: () => () => h(SearchBarDialog, { ref: dialog, modelValue: false }),
    })
    const { router } = await renderSearchBar({ searchPermission: true }, host)
    const page = () => dialog.value!.nativeSearchPage()
    page().onQuery?.('关键词')
    const category = (type: string) =>
      page()
        .sections.find(section => section.id === 'resources')!
        .items.find(item => item.id === `resource-${type}`)!
    const selection = (type: string) =>
      category(type).children!.find(item => item.id === `native-sites-select-${type}`)!
    await category('torrent').invoke?.()
    expect(category('torrent').children).toHaveLength(2)
    expect(selection('torrent').title).toBe('站点 11')
    await selection('torrent').invoke?.()
    expect(await screen.findByText('站点 40')).toBeInTheDocument()
    await user.click(screen.getByText('站点 40'))
    await user.click(screen.getByRole('button', { name: '确认' }))
    expect(router.currentRoute.value.path).toBe('/')
    expect(selection('torrent').title).toBe('站点 11、站点 40')
    await selection('torrent').invoke?.()
    await user.click(await screen.findByText('站点 40'))
    await user.keyboard('{Escape}')
    expect(selection('torrent').title).toBe('站点 11、站点 40')
    await category('torrent')
      .children!.find(item => item.primary)!
      .invoke?.()
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/resource'))
    expect(router.currentRoute.value.query.sites).toBe('11,40')
  })

  it('站点加载失败禁用提交，显式重试成功后才恢复', async () => {
    const dialog = ref<InstanceType<typeof SearchBarDialog>>()
    const host = defineComponent({
      inheritAttrs: false,
      setup: () => () => h(SearchBarDialog, { ref: dialog, modelValue: false }),
    })
    await renderSearchBar({ searchPermission: true }, host)
    const page = () => dialog.value!.nativeSearchPage()
    page().onQuery?.('关键词')
    const category = () => page().sections.find(section => section.id === 'resources')!.items[1]
    mocks.apiGet.mockRejectedValueOnce(new Error('offline'))
    await category().invoke?.()
    expect(category().children!.find(item => item.primary)!.enabled).toBe(false)
    await category()
      .children!.find(item => item.id === 'native-sites-load-subtitle')!
      .invoke?.()
    expect(category().children!.find(item => item.primary)!.enabled).toBe(true)
  })

  it.each(['media', 'collection', 'person'] as const)(
    '原生 %s 子菜单有明确搜索按钮，来源多选不执行搜索',
    async type => {
      const dialog = ref<InstanceType<typeof SearchBarDialog>>()
      const host = defineComponent({
        inheritAttrs: false,
        setup: () => () => h(SearchBarDialog, { ref: dialog, modelValue: true, showActivator: true }),
      })
      const { router } = await renderSearchBar({ searchPermission: true }, host)
      const panel = () => dialog.value!.nativePanel()
      panel().onQuery?.('演示关键词')
      const category = panel().sections[0].items.find(item => item.id === `media-${type}`)!
      const search = category.children!.find(item => item.primary)!
      expect(search.title).toBe('搜索')
      expect(category.subtitle).toContain('演示关键词')
      const source = category.children!.filter(item => item.id.startsWith(`source-${type}-`)).at(-1)!
      await source.invoke?.()
      expect(router.currentRoute.value.fullPath).toBe('/')
      expect(
        panel()
          .sections[0].items.find(item => item.id === category.id)!
          .children!.find(item => item.id === source.id)!.selected,
      ).toBe(true)
      await search.invoke?.()
      await waitFor(() => expect(router.currentRoute.value.path).toBe('/browse/media/search'))
      expect(router.currentRoute.value.query.title).toBe('演示关键词')
      expect(router.currentRoute.value.query.media_source).toContain(source.id.slice(`source-${type}-`.length))
    },
  )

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
    expect(screen.getAllByRole('button', { name: '选择站点' })).toHaveLength(2)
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
    expect(screen.getAllByRole('button', { name: '选择站点' })).toHaveLength(2)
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
    const { router } = await renderSearchBar({ searchPermission: true, searchSource: 'themoviedb,douban' })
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
    expect(within(mediaGroup).getByRole('button', { name: '使用 Bangumi 搜索' })).not.toHaveClass(
      'media-source-button--active',
    )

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

    expect(within(mediaGroup).getAllByRole('button')).toHaveLength(6)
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

    // 追加选择 AniList 后再取消 TheMovieDb，来源应以逗号分隔传给后端。
    await user.click(within(mediaGroup).getByRole('button', { name: '使用 AniList 搜索' }))
    expect(within(mediaGroup).getByRole('button', { name: '使用 AniList 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    await user.click(within(mediaGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' }))
    expect(within(mediaGroup).getByRole('button', { name: '使用 AniList 搜索' })).toHaveClass(
      'media-source-button--active',
    )
    expect(within(mediaGroup).getByRole('button', { name: '使用 TheMovieDb 搜索' })).not.toHaveClass(
      'media-source-button--active',
    )

    await user.click(input)
    await user.keyboard('{Enter}')

    await waitFor(() => {
      expect(router.currentRoute.value.query).toEqual({
        media_source: 'anilist',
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
