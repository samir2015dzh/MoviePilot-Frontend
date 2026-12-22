import GithubTokenPrompt from '@/components/github/GithubTokenPrompt.vue'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ apiGet: vi.fn() }))

vi.mock('@/api', () => ({ default: { get: mocks.apiGet } }))

/** 以管理员身份在仪表板渲染提示，并等到延迟检查完成。 */
async function renderPrompt() {
  const result = await renderWithProviders(GithubTokenPrompt, {
    initialRoute: '/dashboard',
    initialState: {
      auth: { token: 'access-token' },
      user: { superUser: true },
    },
  })
  await vi.advanceTimersByTimeAsync(5_000)
  return result
}

/** 后端对敏感设置只返回掩码；null 表示未设置。 */
function mockGithubToken(value: string | null) {
  mocks.apiGet.mockResolvedValue({ settings: [{ setting_key: 'GITHUB_TOKEN', redacted: true, value }] })
}

describe('GithubTokenPrompt', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    mocks.apiGet.mockReset()
    mockGithubToken(null)
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('shows once and permanently suppresses the prompt after dismissal', async () => {
    await renderPrompt()
    await waitFor(() => expect(screen.getByText('设置 GitHub Token')).toBeInTheDocument())

    await fireEvent.click(screen.getByRole('button', { name: '永久关闭提示' }))

    expect(localStorage.getItem('github-token-prompt-dismissed')).toBe('1')
    expect(screen.queryByText('设置 GitHub Token')).not.toBeInTheDocument()
  })

  it('opens the settings page that contains the Token input', async () => {
    const { router } = await renderPrompt()

    await fireEvent.click(await screen.findByRole('button', { name: '去设置' }))
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/setting?tab=system')
    expect(screen.queryByText('设置 GitHub Token')).not.toBeInTheDocument()
  })

  it.each([
    ['the Token is configured', () => mockGithubToken('***')],
    ['the setting cannot be queried', () => mocks.apiGet.mockRejectedValue(new Error('offline'))],
  ])('stays hidden when %s', async (_reason, prepare) => {
    prepare()
    await renderPrompt()

    expect(mocks.apiGet).toHaveBeenCalledOnce()
    expect(screen.queryByText('设置 GitHub Token')).not.toBeInTheDocument()
  })
})
