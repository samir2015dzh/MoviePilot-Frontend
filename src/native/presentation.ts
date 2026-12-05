/** 区分普通菜单、智能助手面板与全屏弹窗，只有全屏内容影响底栏。 */
export function readNativePresentation(document: Document) {
  const custom = document.querySelector('.agent-assistant-panel.is-open[role="dialog"]')
  return {
    overlayOpen: Boolean(custom || document.querySelector('.v-overlay--active.v-dialog, .v-overlay--active.v-menu')),
    fullscreen: Boolean(
      document.querySelector('.agent-assistant-panel.is-open[role="dialog"], .v-overlay--active.v-dialog--fullscreen'),
    ),
  }
}
