import DialogCloseBtn from '@/@core/components/DialogCloseBtn.vue'
import CacheReidentifyDialog from '@/components/dialog/CacheReidentifyDialog.vue'
import { screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@tests/support/render'
import { seedMediaSourceCatalog } from '@tests/support/msw/handlers/catalog'
import { describe, expect, it, vi } from 'vitest'

// 渲染缓存重识别弹窗并收集提交事件。
async function renderDialog() {
  seedMediaSourceCatalog()
  const confirm = vi.fn()
  const result = await renderWithProviders(CacheReidentifyDialog, {
    global: {
      components: {
        VDialogCloseBtn: DialogCloseBtn,
      },
    },
    props: {
      itemTitle: 'The.Matrix.1999.1080p.BluRay',
      modelValue: true,
      recognizeSource: 'douban',
      onConfirm: confirm,
    },
  })
  return { ...result, confirm }
}

describe('CacheReidentifyDialog', () => {
  it('submits the configured source with a source-native id', async () => {
    const user = userEvent.setup()
    const { confirm } = await renderDialog()

    await user.type(screen.getByLabelText('豆瓣 ID'), '1291843')
    await user.click(screen.getByRole('button', { name: '重新识别' }))

    expect(confirm).toHaveBeenCalledWith({
      mediaId: '1291843',
      mediaSource: 'douban',
    })
  })

  it('omits both identity fields when automatic recognition is requested', async () => {
    const user = userEvent.setup()
    const { confirm } = await renderDialog()

    await user.click(screen.getByRole('button', { name: '重新识别' }))

    expect(confirm).toHaveBeenCalledWith({
      mediaId: undefined,
      mediaSource: undefined,
    })
  })
})
