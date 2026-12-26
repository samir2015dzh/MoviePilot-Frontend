import QuickAccess from '@/layouts/default/components/QuickAccess.vue'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  delete: vi.fn(),
  refresh: undefined as undefined | (() => Promise<void>),
}))
vi.mock('@/@core/utils/image', () => ({ getDominantColor: async () => '#000000' }))
vi.mock('@/api', () => ({ default: { get: mocks.get, delete: mocks.delete } }))
vi.mock('@/components/dialog/PluginDataDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/composables/useBackground', () => ({
  useBackground: () => ({
    useDataRefresh: (_id: string, refresh: () => Promise<void>) => {
      mocks.refresh = refresh
      return { loading: ref(false), refresh }
    },
    useDelayedSSE: () => ({ isConnected: ref(false) }),
  }),
}))
vi.mock('@/composables/useDashboardMotion', () => ({ useAnimatedDashboardNumber: (source: unknown) => source }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => async () => true }))
vi.mock('vue-toastification', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

describe('runtime integrity regressions', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.delete.mockReset()
    mocks.refresh = undefined
  })

  it('ROOT-010 survives a real Vuetify clear action and restores unfiltered plugins', async () => {
    mocks.get.mockResolvedValue([{ id: 'demo', plugin_name: 'DemoPlugin', has_page: true }])
    await renderWithProviders(QuickAccess, { props: { visible: true } })
    const input = await screen.findByRole('textbox')
    await fireEvent.update(input, 'no-match')
    const clear = document.querySelector('.plugin-search .v-field__clearable [role="button"]')!
    expect(clear).not.toBeNull()
    await fireEvent.click(clear)
    await waitFor(() => expect(input).toHaveValue(''))
    expect(await screen.findByText('DemoPlugin')).toBeInTheDocument()
  })
})
