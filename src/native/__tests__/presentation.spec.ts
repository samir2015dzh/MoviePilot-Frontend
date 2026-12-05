import { afterEach, describe, expect, it } from 'vitest'
import { readNativePresentation } from '../presentation'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('菜单与全屏弹窗的导航语义', () => {
  it('普通菜单和普通弹窗保留底栏，只有全屏声明隐藏底栏', () => {
    const overlay = document.createElement('div')
    document.body.append(overlay)
    overlay.className = 'v-overlay--active v-menu'
    expect(readNativePresentation(document)).toEqual({ overlayOpen: true, fullscreen: false })
    overlay.className = 'v-overlay--active v-dialog'
    expect(readNativePresentation(document)).toEqual({ overlayOpen: true, fullscreen: false })
    overlay.classList.add('v-dialog--fullscreen')
    expect(readNativePresentation(document)).toEqual({ overlayOpen: true, fullscreen: true })
    overlay.className = 'v-overlay--active v-tooltip'
    expect(readNativePresentation(document)).toEqual({ overlayOpen: false, fullscreen: false })
  })

  it('智能助手全屏面板同样参与返回、遮挡与底栏互锁', () => {
    const panel = document.createElement('aside')
    panel.className = 'agent-assistant-panel is-open'
    panel.setAttribute('role', 'dialog')
    document.body.append(panel)
    expect(readNativePresentation(document)).toEqual({ overlayOpen: true, fullscreen: true })
    panel.classList.remove('is-open')
    expect(readNativePresentation(document)).toEqual({ overlayOpen: false, fullscreen: false })
  })
})
