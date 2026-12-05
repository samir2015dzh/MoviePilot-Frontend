import UserProfile from '../UserProfile.vue'
import { renderWithProviders } from '@tests/support/render'
import { nativeGlobalActions } from '@/native/registry'
import { useAuthStore, useUserStore } from '@/stores'
import { flushPromises } from '@vue/test-utils'
import { computed, toValue } from 'vue'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ community: vi.fn(), get: vi.fn(), confirm: vi.fn(), routerPush: vi.fn() }))
vi.mock('@/api', () => ({ default: { get: mocks.get, post: vi.fn().mockResolvedValue(null) } }))
vi.mock('@/router', () => ({ default: { push: mocks.routerPush } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ createConfirm: mocks.confirm }) }))
vi.mock('vue-toastification', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

beforeEach(() => {
  mocks.get.mockClear()
  mocks.routerPush.mockReset()
  mocks.confirm.mockReset().mockResolvedValue(true)
  mocks.community.mockResolvedValue({ state: 'ready', user_id: 123, medals: [{ key: 'tester' }] })
  mocks.get.mockImplementation((path: string) => {
    if (path === 'github/community') return mocks.community()
    if (path === 'system/update/status') return Promise.resolve({ updates: [] })
    return Promise.resolve({ value: '' })
  })
})

/** 在原 UserProfile 作用域读取面板，确保异步资格与 store 更新不会冻结为旧快照。 */
async function renderProfile(level = 1, superUser = true) {
  const result = await renderWithProviders(UserProfile, {
    stubActions: false,
    initialState: {
      user: { superUser, userID: 7, userName: '演示用户', level },
      globalSettings: { data: { COMMUNITY_MEDALS_ENABLED: true } },
    },
  })
  const action = nativeGlobalActions.value.get('profile')!
  const entries = computed(() => action.panel!()!.sections.flatMap(section => section.items))
  return { ...result, action, entries }
}

describe('原生用户菜单与网页状态同步', () => {
  it('重启恢复后清理登录会话，保留 App 及配对网页通知绑定', async () => {
    const { entries, pinia } = await renderProfile(2)
    await flushPromises()
    const auth = useAuthStore(pinia)
    auth.login({ token: 'restart-session-token', remember: true })
    const fetch = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('MoviePilotNative', {
      transportVersion: 1,
      postMessage: vi.fn(),
      notificationInstallation: 'installation-restart-001',
    })
    const logout = vi.spyOn(auth, 'logout')
    const clearToken = vi.spyOn(auth, 'clearToken')
    const restart = entries.value.find(item => item.id === 'restart')!
    vi.useFakeTimers()

    await restart.invoke?.()
    await vi.advanceTimersByTimeAsync(6000)

    expect(mocks.get).toHaveBeenCalledWith('system/restart')
    expect(mocks.get).toHaveBeenCalledWith('system/ping', expect.any(Object))
    expect(fetch).not.toHaveBeenCalled()
    expect(clearToken).toHaveBeenCalledOnce()
    expect(logout).not.toHaveBeenCalled()
    expect(auth.token).toBeNull()
    expect(mocks.routerPush).toHaveBeenCalledWith('/login')
  })

  it('网页头像菜单不提供主题、玻璃或自定义样式设置', async () => {
    await renderProfile(2)
    await fireEvent.click(screen.getByRole('button', { name: '用户菜单' }))
    expect(await screen.findByText('界面布局', { selector: '.v-list-item-title' })).toBeVisible()
    const titles = Array.from(document.querySelectorAll('.v-list-item-title')).map(title => title.textContent?.trim())
    expect(titles).not.toContain('主题')
    expect(titles.some(title => /主题|玻璃|附加样式|CSS/i.test(title ?? ''))).toBe(false)
  })

  it('已认证账号隐藏认证入口，勋章资格异步完成后立即出现在原顺序中', async () => {
    const { entries, action } = await renderProfile(2)
    expect(toValue(action.title)).toBe('用户')
    expect(action.panel!()!.title).toBe('用户')
    await waitFor(() => expect(entries.value.some(item => item.id === 'medals')).toBe(true))
    expect(entries.value.map(item => item.id)).toEqual([
      'profile',
      'settings',
      'language',
      'help',
      'medals',
      'about',
      'restart',
      'logout',
    ])
    const preferences = action.panel!()!.sections.find(section => section.id === 'preferences')!
    expect(preferences.title).toBeUndefined()
    expect(preferences.items.map(item => item.id)).toEqual(['language'])
    expect(entries.value.some(item => item.id === 'auth')).toBe(false)
    expect(
      entries.value.some(item => ['customizer', 'theme', 'css', 'ui', 'glass', 'transparency'].includes(item.id)),
    ).toBe(false)
  })

  it('原生菜单只为站点资源更新提供入口，并转交全局更新提示处理', async () => {
    const resource = {
      state: 'available',
      auth_version: '3.0.3',
      indexer_version: '3.0.8',
      downloaded_bytes: 0,
      total_bytes: 0,
      progress: 0,
      can_update: true,
      can_install: false,
    }
    mocks.get.mockImplementation((path: string) => {
      if (path === 'github/community') return mocks.community()
      if (path === 'system/update/status')
        return Promise.resolve({
          auto_update_resource: true,
          updates: [
            { ...resource, type: 'application', auth_version: null, indexer_version: null },
            { ...resource, type: 'resources' },
          ],
        })
      return Promise.resolve({ value: '' })
    })
    const menuEvent = vi.fn()
    window.addEventListener('moviepilot:system-update-menu', menuEvent)
    try {
      const { entries } = await renderProfile(2)
      await waitFor(() => expect(entries.value.some(item => item.id === 'update-resources')).toBe(true))
      expect(entries.value.filter(item => item.id.startsWith('update-')).map(item => item.id)).toEqual([
        'update-resources',
      ])
      const update = entries.value.find(item => item.id === 'update-resources')!
      expect(toValue(update.title)).toBe('更新站点资源 3.0.3 / 3.0.8')

      await update.invoke?.()
      expect(menuEvent).toHaveBeenCalledOnce()
    } finally {
      window.removeEventListener('moviepilot:system-update-menu', menuEvent)
    }
  })

  it('认证等级和身份变化使用最新 store，普通用户不继承管理员勋章或认证入口', async () => {
    const { entries, pinia } = await renderProfile()
    expect(entries.value.some(item => item.id === 'auth')).toBe(true)
    const user = useUserStore(pinia)
    user.setLevel(2)
    expect(entries.value.some(item => item.id === 'auth')).toBe(false)
    user.setSuperUser(false)
    expect(entries.value.map(item => item.id)).not.toContain('medals')
    expect(entries.value.map(item => item.id)).not.toContain('settings')
  })

  it('从原生打开时执行与网页头像菜单相同的勋章静默复核', async () => {
    const { action } = await renderProfile(2)
    await waitFor(() => expect(mocks.community).toHaveBeenCalled())
    mocks.community.mockClear()
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000)
    try {
      await action.panel!()!.onOpen!()
      expect(mocks.community).toHaveBeenCalledTimes(1)
    } finally {
      time.mockRestore()
    }
  })
})
