import type { DashboardItem } from '@/api/types'
import DashboardElement from '@/components/misc/DashboardElement.vue'
import { renderWithProviders } from '@tests/support/render'
import { screen, waitFor } from '@testing-library/vue'
import { defineComponent, h, type PropType } from 'vue'
import { describe, expect, it } from 'vitest'

function createPluginDashboard(overrides: Partial<DashboardItem> = {}): DashboardItem {
  return {
    attrs: { border: true, title: '插件仪表盘' },
    cols: { lg: 6 },
    elements: [],
    id: 'DemoPlugin',
    key: 'main',
    name: '演示仪表盘',
    render_mode: 'vuetify',
    ...overrides,
  }
}

describe('DashboardElement plugin host', () => {
  it('reports loaded once even when the plugin dashboard changes, and clears refreshing on unmount', async () => {
    const result = await renderWithProviders(DashboardElement, {
      props: { config: createPluginDashboard(), refreshStatus: true },
    })
    await waitFor(() => expect(result.emitted().loaded).toHaveLength(1))

    await result.rerender({ config: createPluginDashboard({ id: 'OtherPlugin', attrs: { title: '另一个仪表盘' } }) })
    expect(await screen.findByText('另一个仪表盘')).toBeInTheDocument()
    expect(result.emitted().loaded).toHaveLength(1)

    result.unmount()
    expect(result.emitted()['update:refreshStatus']).toEqual([[false]])
  })

  it('renders plugin elements inside a titled card', async () => {
    const DashboardRenderStub = defineComponent({
      name: 'DashboardRender',
      props: { config: { type: Object as PropType<Record<string, unknown>>, required: true } },
      setup: props => () => h('div', { 'data-testid': 'dashboard-render' }, String(props.config.component)),
    })

    await renderWithProviders(DashboardElement, {
      props: {
        config: createPluginDashboard({
          elements: [{ component: 'VChip' }],
        }),
      },
      global: { stubs: { DashboardRender: DashboardRenderStub } },
    })

    expect(await screen.findByTestId('dashboard-render')).toHaveTextContent('VChip')
    expect(screen.getByText('插件仪表盘')).toBeInTheDocument()
  })

  it('shows an explicit error for an unsupported plugin render mode', async () => {
    await renderWithProviders(DashboardElement, {
      props: { config: createPluginDashboard({ render_mode: 'legacy' }) },
    })

    expect(await screen.findByText('无法渲染插件仪表盘部件: 未知渲染模式或配置错误')).toBeInTheDocument()
  })
})
