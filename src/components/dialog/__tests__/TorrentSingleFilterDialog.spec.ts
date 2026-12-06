import { describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/vue'
import { renderWithProviders } from '@tests/support/render'
import TorrentSingleFilterDialog from '../TorrentSingleFilterDialog.vue'
import DialogCloseBtn from '@/@core/components/DialogCloseBtn.vue'

describe('单项资源过滤弹窗', () => {
  it('保留多选、全选与关闭入口', async () => {
    const result = await renderWithProviders(TorrentSingleFilterDialog, {
      global: { components: { VDialogCloseBtn: DialogCloseBtn } },
      props: {
        filterForm: { resolution: [] },
        filterKey: 'resolution',
        filterTitle: '分辨率',
        filterOptions: { resolution: ['1080p', '2160p'] },
      },
    })
    expect(await screen.findByText('2160p')).toBeVisible()
    await fireEvent.click(screen.getByRole('button', { name: '全选' }))
    expect(result.emitted().selectAll).toEqual([['resolution']])
    await fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(result.emitted()['update:modelValue']).toEqual([[false]])
    expect(result.emitted().close).toEqual([[]])
  })
})
