import FileBrowserView from '@/views/reorganize/FileBrowserView.vue'
import { useUserStore } from '@/stores'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiRequest: vi.fn(),
}))

vi.mock('@/api', () => ({
  default: createDataApiMock({
    get: mocks.apiGet,
    request: mocks.apiRequest,
  }),
}))

// 多账号与远程目录的选择逻辑按类型通用；这里放开类型，后端可用类型的筛选见 storage API 测试。
vi.mock('@/utils/storage', async importOriginal => ({
  ...(await importOriginal<typeof import('@/utils/storage')>()),
  isSupportedStorage: () => true,
}))

const FileBrowserStub = defineComponent({
  name: 'FileBrowser',
  emits: ['pathchanged'],
  props: ['axios', 'item', 'itemstack', 'storages'],
  template: '<div data-testid="file-browser" />',
})

function mockSettings(
  storages: Array<{ id?: string; name: string; type: string }> | null,
  directories: Array<{ download_path?: string; storage: string }> | null,
) {
  mocks.apiGet.mockImplementation((endpoint: string) => {
    if (endpoint === 'storage/options') return storages
    if (endpoint === 'download/paths') return directories
    if (endpoint === 'storage/directories') return directories
    throw new Error(`Unexpected GET ${endpoint}`)
  })
}

async function mountView() {
  const wrapper = mount(FileBrowserView, {
    global: {
      stubs: {
        FileBrowser: FileBrowserStub,
      },
    },
  })
  await flushPromises()
  return wrapper
}

describe('FileBrowserView access range', () => {
  const directories = [
    { download_path: '/media/movies', storage: 'local' },
    { download_path: '/media/tv', storage: 'local' },
  ]
  const listMedia = {
    url: '/storage/list?sort=name',
    data: { storage: 'local', type: 'dir', name: 'media', path: '/media/' },
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    mocks.apiGet.mockReset()
    mocks.apiRequest.mockReset().mockResolvedValue([])
    mockSettings([{ name: '本地', type: 'local' }], directories)
  })

  it('shows the configured directories to managers instead of a forbidden parent', async () => {
    useUserStore().superUser = false
    const browser = (await mountView()).getComponent(FileBrowserStub)

    expect(browser.props('item').path).toBe('/media/')
    const items: Array<{ path: string }> = await browser.props('axios').request(listMedia)
    expect(items.map(item => item.path)).toEqual(['/media/movies/', '/media/tv/'])
    expect(mocks.apiRequest).not.toHaveBeenCalled()
  })

  it('lets superusers browse every directory through the server', async () => {
    useUserStore().superUser = true
    const browser = (await mountView()).getComponent(FileBrowserStub)

    await browser.props('axios').request(listMedia)
    expect(mocks.apiRequest).toHaveBeenCalledOnce()
    expect(mocks.apiGet).not.toHaveBeenCalledWith('storage/directories', expect.anything())
  })
})

describe('FileBrowserView initialization', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mocks.apiGet.mockReset()
  })

  it.each(['nas', 'storage-second'])(
    'resolves persisted reference %s without combining same-path sibling accounts',
    async cached => {
      localStorage.setItem('fileBrowserView.activeStorage', cached)
      mockSettings(
        [
          { id: 'storage-first', type: 'nas', name: '工作' },
          { id: 'storage-second', type: 'nas', name: '家庭' },
        ],
        [
          { storage: 'nas', download_path: '/same/first/' },
          { storage: 'storage-second', download_path: '/same/second/' },
        ],
      )
      const browser = (await mountView()).getComponent(FileBrowserStub)
      const reference = cached === 'nas' ? 'storage-first' : cached
      expect(browser.props('item')).toMatchObject({
        storage: reference,
        path: cached === 'nas' ? '/same/first/' : '/same/second/',
      })
      expect(browser.props('itemstack').every((item: { storage: string }) => item.storage === reference)).toBe(true)
      browser.vm.$emit('pathchanged', {
        storage: 'storage-second',
        name: 'first',
        path: '/same/first/',
        fileid: 'second-account',
        type: 'dir',
      })
      await flushPromises()
      expect(browser.props('itemstack').every((item: { storage: string }) => item.storage === 'storage-second')).toBe(
        true,
      )
      expect(localStorage.getItem('fileBrowserView.activeStorage')).toBe('storage-second')
    },
  )

  it('falls back to the storage root when download paths are null', async () => {
    mockSettings([{ name: '本地', type: 'local' }], null)
    const wrapper = await mountView()

    const browser = wrapper.getComponent(FileBrowserStub)
    expect(browser.props('item')).toMatchObject({
      name: '/',
      path: '/',
      storage: 'local',
      type: 'dir',
    })
    expect(browser.props('itemstack')).toEqual([
      {
        fileid: 'root',
        name: '/',
        path: '/',
        storage: 'local',
        type: 'dir',
      },
    ])
  })

  it('falls back to local root when storage options and download paths are null', async () => {
    mockSettings(null, null)
    const browser = (await mountView()).getComponent(FileBrowserStub)

    expect(browser.props('storages')).toEqual([])
    expect(browser.props('item')).toMatchObject({
      name: '/',
      path: '/',
      storage: 'local',
      type: 'dir',
    })
  })

  it('uses the cached available storage and the common configured path', async () => {
    localStorage.setItem('fileBrowserView.activeStorage', 'remote')
    mockSettings(
      [
        { name: '本地', type: 'local' },
        { name: '远程存储', type: 'remote' },
      ],
      [
        { download_path: '/media/movies', storage: 'remote' },
        { download_path: '/media/tv', storage: 'remote' },
        { download_path: '/downloads', storage: 'local' },
      ],
    )

    const browser = (await mountView()).getComponent(FileBrowserStub)

    expect(browser.props('item')).toMatchObject({
      name: 'media',
      path: '/media/',
      storage: 'remote',
    })
    expect(browser.props('itemstack')).toHaveLength(2)
  })

  it('filters unavailable storage entries and selects the most populated available storage', async () => {
    mockSettings(
      [
        { name: '本地', type: 'local' },
        { name: '云存储', type: 'cloud' },
      ],
      [
        { download_path: '/ignored', storage: 'missing' },
        { download_path: '/one', storage: 'local' },
        { download_path: '/shows/a', storage: 'cloud' },
        { download_path: '/shows/b', storage: 'cloud' },
        { storage: 'cloud' },
      ],
    )

    const browser = (await mountView()).getComponent(FileBrowserStub)

    expect(browser.props('item')).toMatchObject({
      name: 'shows',
      path: '/shows/',
      storage: 'cloud',
    })
  })

  it('updates storage persistence and rebuilds the root breadcrumb on navigation', async () => {
    mockSettings(
      [
        { name: '本地', type: 'local' },
        { name: '远程存储', type: 'remote' },
      ],
      [{ download_path: '/downloads/tv', storage: 'local' }],
    )
    const browser = (await mountView()).getComponent(FileBrowserStub)

    browser.vm.$emit('pathchanged', {
      fileid: 'remote-root',
      name: '/',
      path: '/',
      storage: 'remote',
      type: 'dir',
    })
    await flushPromises()

    expect(localStorage.getItem('fileBrowserView.activeStorage')).toBe('remote')
    expect(browser.props('item')).toMatchObject({ path: '/', storage: 'remote' })
    expect(browser.props('itemstack')).toEqual([
      {
        fileid: 'remote-root',
        name: '/',
        path: '/',
        storage: 'remote',
        type: 'dir',
      },
    ])
  })

  it('truncates the breadcrumb stack when navigating to an existing ancestor', async () => {
    mockSettings([{ name: '本地', type: 'local' }], [{ download_path: '/downloads/tv', storage: 'local' }])
    const browser = (await mountView()).getComponent(FileBrowserStub)

    browser.vm.$emit('pathchanged', {
      name: 'downloads',
      path: '/downloads/',
      storage: 'local',
      type: 'dir',
    })
    await flushPromises()

    expect(browser.props('itemstack').map((item: { path: string }) => item.path)).toEqual(['/', '/downloads/'])
  })

  it('rebuilds every ancestor after a deep tree jump and preserves known file identities', async () => {
    mockSettings([{ name: '本地', type: 'local' }], null)
    const browser = (await mountView()).getComponent(FileBrowserStub)
    browser.vm.$emit('pathchanged', {
      name: 'shows',
      path: '/shows/',
      storage: 'local',
      type: 'dir',
      fileid: 'shows-id',
    })
    await flushPromises()
    browser.vm.$emit('pathchanged', {
      name: 'final',
      path: '/shows/season/final/',
      storage: 'local',
      type: 'dir',
      fileid: 'final-id',
    })
    await flushPromises()
    expect(browser.props('itemstack').map((item: { path: string }) => item.path)).toEqual([
      '/',
      '/shows/',
      '/shows/season/',
      '/shows/season/final/',
    ])
    expect(browser.props('itemstack')[1].fileid).toBe('shows-id')
    expect(browser.props('itemstack')[3].fileid).toBe('final-id')
    browser.vm.$emit('pathchanged', {
      name: 'final',
      path: '/shows/season/final/',
      storage: 'remote',
      type: 'dir',
      fileid: 'remote-final',
    })
    await flushPromises()
    expect(browser.props('itemstack').every((item: { storage: string }) => item.storage === 'remote')).toBe(true)
    expect(browser.props('itemstack')[1].fileid).toBeUndefined()
  })

  it('retains supplied tree ancestor identifiers for up-navigation on opaque-id storages', async () => {
    mockSettings([{ name: '本地', type: 'local' }], null)
    const browser = (await mountView()).getComponent(FileBrowserStub)
    const parent = {
      name: 'shows',
      path: '/shows/',
      storage: 'local',
      type: 'dir',
      fileid: 'shows-id',
      drive_id: 'drive-id',
    }
    const child = {
      name: 'season',
      path: '/shows/season/',
      storage: 'local',
      type: 'dir',
      fileid: 'season-id',
      drive_id: 'drive-id',
    }
    browser.vm.$emit('pathchanged', child, [parent, child])
    await flushPromises()
    expect(browser.props('itemstack')).toEqual([expect.objectContaining({ path: '/' }), parent, child])
  })

  it('preserves Windows drive paths when rebuilding deep tree ancestors', async () => {
    mockSettings([{ name: '本地', type: 'local' }], null)
    const browser = (await mountView()).getComponent(FileBrowserStub)
    const drive = { name: 'C:', path: 'C:/', storage: 'local', type: 'dir', fileid: 'drive-id' }
    browser.vm.$emit('pathchanged', drive)
    await flushPromises()
    browser.vm.$emit('pathchanged', {
      name: 'season',
      path: 'C:/shows/season/',
      storage: 'local',
      type: 'dir',
      fileid: 'season-id',
    })
    await flushPromises()
    expect(browser.props('itemstack').map((item: { path: string }) => item.path)).toEqual([
      '/',
      'C:/',
      'C:/shows/',
      'C:/shows/season/',
    ])
    expect(browser.props('itemstack')[1]).toEqual(drive)
  })

  it('keeps the Windows drive prefix in the initial download-directory breadcrumbs', async () => {
    mockSettings([{ name: '本地', type: 'local' }], [{ download_path: 'C:/downloads/tv', storage: 'local' }])
    const browser = (await mountView()).getComponent(FileBrowserStub)
    expect(browser.props('itemstack').map((item: { path: string }) => item.path)).toEqual([
      '/',
      'C:/',
      'C:/downloads/',
      'C:/downloads/tv/',
    ])
  })
})
