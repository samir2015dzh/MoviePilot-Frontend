import DialogCloseBtn from '@/@core/components/DialogCloseBtn.vue'
import StorageCard from '@/components/cards/StorageCard.vue'
import { manageStorage } from '@/api/manage'
import { renderWithProviders } from '@tests/support/render'
import { fireEvent, screen, waitFor, within } from '@testing-library/vue'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/manage', () => ({ manageStorage: vi.fn() }))
const mocks = vi.hoisted(() => ({ toastInfo: vi.fn() }))
vi.mock('vue-toastification', () => ({ useToast: () => ({ info: mocks.toastInfo }) }))
vi.mock('@/composables/useCardAccentColor', () => ({
  useCardAccentColor: () => ({ accentRgb: ref('255, 180, 0'), imageRef: ref(), updateAccentColor: vi.fn() }),
}))

const storage = { id: 'local', type: 'local', name: '工作', config: {} }

/** 隔离图片加载与传送门，保留真实卡片、关闭按钮、名称输入和按钮。 */
async function openCard() {
  return renderWithProviders(StorageCard, {
    props: { storage },
    global: {
      components: {
        VDialogCloseBtn: DialogCloseBtn,
      },
      stubs: {
        VImg: true,
        VDialog: { props: ['modelValue'], template: '<div v-if="modelValue" role="dialog"><slot /></div>' },
      },
    },
  })
}

beforeEach(() => {
  vi.mocked(manageStorage).mockReset().mockResolvedValue({ total: 100, available: 90 })
  mocks.toastInfo.mockReset()
})

describe('StorageCard', () => {
  it('queries usage and tells that local storage needs no configuration', async () => {
    await openCard()
    await waitFor(() => expect(manageStorage).toHaveBeenCalledExactlyOnceWith('local', 'usage'))
    expect(await screen.findByTitle('已使用 10%')).toBeInTheDocument()
    await fireEvent.click(screen.getByText('工作'))
    expect(mocks.toastInfo).toHaveBeenCalledWith('此存储类型无需配置参数，请直接配置目录！')
  })

  it('edits only the displayed name and leaves the stable identity and caller untouched', async () => {
    const { emitted } = await openCard()
    await fireEvent.click(screen.getByRole('button', { name: '重命名 工作' }))
    await fireEvent.update(screen.getByRole('textbox', { name: '名称' }), '  新名称  ')
    await fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(emitted().rename).toEqual([['新名称']])
    expect(storage).toMatchObject({ id: 'local', name: '工作', type: 'local' })
    expect(mocks.toastInfo).not.toHaveBeenCalled()
  })

  it('discards the draft when closing the rename dialog', async () => {
    const { emitted } = await openCard()
    const renameButton = screen.getByRole('button', { name: '重命名 工作' })
    await fireEvent.click(renameButton)
    await fireEvent.update(screen.getByRole('textbox', { name: '名称' }), '未保存')
    await fireEvent.click(within(screen.getByRole('dialog', { name: '重命名' })).getByRole('button', { name: '关闭' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(emitted().rename).toBeUndefined()
    expect(emitted().close).toBeUndefined()
    await fireEvent.click(renameButton)
    expect(screen.getByRole('textbox', { name: '名称' })).toHaveValue('工作')
  })

  it('ignores a late usage result after switching identity', async () => {
    let finish!: (value: { total: number; available: number }) => void
    vi.mocked(manageStorage).mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve
      }),
    )
    const { rerender } = await openCard()
    await rerender({ storage: { ...storage, id: 'storage-other', name: '家庭' } })
    await waitFor(() => expect(screen.getByTitle('已使用 10%')).toBeInTheDocument())
    finish({ total: 1000, available: 0 })
    await flushPromises()
    expect(screen.getByTitle('已使用 10%')).toBeInTheDocument()
  })

  it('emits close when clicking the real close button without triggering the card', async () => {
    const { emitted } = await openCard()
    await fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(emitted().close).toEqual([[]])
    expect(mocks.toastInfo).not.toHaveBeenCalled()
  })

  it('blocks the card, rename and removal while metadata is saving', async () => {
    const { rerender, emitted } = await openCard()
    await rerender({ disabled: true })
    await fireEvent.click(screen.getByText('工作'))
    expect(mocks.toastInfo).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '重命名 工作' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '关闭' })).toBeDisabled()
    expect(emitted().close).toBeUndefined()
  })
})
