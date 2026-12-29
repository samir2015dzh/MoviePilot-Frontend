import AppCenter from '@/pages/appcenter.vue'
import { useUserStore } from '@/stores/user'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface DynamicButtonOptions {
  icon: string
  onClick: () => void
  show: { value: boolean }
}

const mocks = vi.hoisted(() => ({
  dynamicButtonOptions: null as DynamicButtonOptions | null,
}))

vi.mock('@/composables/useDynamicButton', () => ({
  useDynamicButton: (options: DynamicButtonOptions) => {
    mocks.dynamicButtonOptions = options
    return {}
  },
}))

vi.mock('@/composables/usePWA', async () => {
  const { computed } = await import('vue')
  return {
    usePWA: () => ({ appMode: computed(() => true) }),
  }
})

const ListItemStub = defineComponent({
  name: 'VListItem',
  setup(_, { slots }) {
    return () => h('div', [slots.prepend?.(), slots.default?.(), slots.append?.()])
  },
})

function getDynamicButtonOptions() {
  if (!mocks.dynamicButtonOptions) throw new Error('动态搜索按钮尚未注册')
  return mocks.dynamicButtonOptions
}

async function renderAppCenter(permissions: Record<string, unknown> = {}) {
  return renderWithProviders(AppCenter, {
    global: {
      stubs: {
        VListItem: ListItemStub,
      },
    },
    initialRoute: '/apps',
    initialState: {
      user: {
        permissions: {
          admin: false,
          features: {},
          manage: false,
          search: true,
          subscribe: true,
          ...permissions,
        },
        superUser: false,
      },
    },
    stubActions: false,
  })
}

beforeEach(() => {
  mocks.dynamicButtonOptions = null
})

describe('app center', () => {
  it('registers the app search button and filters entries', async () => {
    await renderAppCenter()
    expect(await screen.findByText('搜索结果')).toBeInTheDocument()

    const dynamicButton = getDynamicButtonOptions()
    expect(dynamicButton.icon).toBe('mdi-magnify')
    expect(dynamicButton.show.value).toBe(true)
    expect(screen.queryByRole('textbox', { name: '搜索应用入口' })).not.toBeInTheDocument()

    dynamicButton.onClick()
    const searchInput = await screen.findByRole('textbox', { name: '搜索应用入口' })
    await waitFor(() => expect(searchInput).toHaveFocus())

    await fireEvent.update(searchInput, '搜索结果')
    expect(screen.getByText('搜索结果')).toBeInTheDocument()
    expect(screen.queryByText('电影订阅')).not.toBeInTheDocument()

    await fireEvent.update(searchInput, '电影订阅')
    expect(screen.getByText('电影订阅')).toBeInTheDocument()
    expect(screen.queryByText('搜索结果')).not.toBeInTheDocument()
  })

  it('keeps permission filtering in search results and shows a localized empty state', async () => {
    await renderAppCenter()
    expect(await screen.findByText('搜索结果')).toBeInTheDocument()

    getDynamicButtonOptions().onClick()
    const searchInput = await screen.findByRole('textbox', { name: '搜索应用入口' })

    await fireEvent.update(searchInput, '文件管理')
    expect(await screen.findByTestId('appcenter-no-results')).toHaveTextContent('没有找到匹配的应用入口')
    expect(screen.queryByText('文件管理')).not.toBeInTheDocument()
  })

  it('clears the query and exits search without losing the complete entry list', async () => {
    await renderAppCenter()
    expect(await screen.findByText('搜索结果')).toBeInTheDocument()

    getDynamicButtonOptions().onClick()
    const searchInput = await screen.findByRole('textbox', { name: '搜索应用入口' })
    await fireEvent.update(searchInput, '电影订阅')
    expect(screen.queryByText('搜索结果')).not.toBeInTheDocument()

    await fireEvent.click(screen.getByRole('button', { name: /^Clear/i }))
    await waitFor(() => {
      expect(screen.getByText('搜索结果')).toBeInTheDocument()
      expect(screen.getByText('电影订阅')).toBeInTheDocument()
    })

    await fireEvent.click(screen.getByRole('button', { name: '退出应用搜索' }))
    expect(screen.queryByRole('textbox', { name: '搜索应用入口' })).not.toBeInTheDocument()
    expect(screen.getByText('搜索结果')).toBeInTheDocument()
    expect(screen.getByText('电影订阅')).toBeInTheDocument()
  })

  it('uses the shared category, admin and feature permission semantics', async () => {
    await renderAppCenter({ admin: true, manage: true, features: { 'subscribe.movie': false } })

    expect(await screen.findByText('文件管理')).toBeInTheDocument()
    // 只有功能权限被关掉的入口不显示；admin 字段本身不放行管理员入口。
    expect(screen.queryByText('电影订阅')).not.toBeInTheDocument()
    expect(screen.queryByText('用户管理')).not.toBeInTheDocument()

    useUserStore().setSuperUser(true)

    await waitFor(() => {
      expect(screen.getByText('电影订阅')).toBeInTheDocument()
      expect(screen.getByText('用户管理')).toBeInTheDocument()
    })
  })
})
