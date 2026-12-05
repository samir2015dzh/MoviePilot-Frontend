<script lang="ts">
import { useDisplay } from 'vuetify'
import VerticalNav from '@layouts/components/VerticalNav.vue'
import { usePWA } from '@/composables/usePWA'
import { useShellScrollState } from '@/composables/useShellScrollState'
import { useFooterDockHeight } from '@/composables/useFooterDockHeight'
import { nativeChromeActive } from '@/native/layout'

export default defineComponent({
  setup(props, { slots }) {
    const isOverlayNavActive = ref(false)
    const isLayoutOverlayVisible = ref(false)
    const toggleIsOverlayNavActive = useToggle(isOverlayNavActive)

    const route = useRoute()
    const { mdAndDown } = useDisplay()
    const { appMode, displayEnvironment, isStandaloneMode, isWindowControlsOverlayMode } = usePWA()
    // App Dock 通过 Teleport 挂载到 body，不参与内容流；将实际高度交给布局用于末尾避让。
    const { footerDockHeight } = useFooterDockHeight()
    const canUseDesktopLayout = computed(() => !mdAndDown.value && !appMode.value)
    const isOverlayShell = computed(() => mdAndDown.value && !appMode.value)

    // ℹ️ This is alternative to below two commented watcher
    // We want to show overlay if overlay nav is visible and want to hide overlay if overlay is hidden and vice versa.
    syncRef(isOverlayNavActive, isLayoutOverlayVisible)

    // Drawer 离开当前 Shell 后必须同步关闭，避免残留遮罩拦截 App 或桌面内容。
    watch(isOverlayShell, active => {
      if (!active) isOverlayNavActive.value = false
    })

    const isDialogOpen = ref(false)
    let dialogObserver: MutationObserver | null = null
    const shellScroll = useShellScrollState({ scrollLocked: isDialogOpen })
    const isDesktopAwayFromTop = ref(false)
    // 桌面内容进入导航下方即启用阅读保护，不等待移动 App 的 64px 收起阈值。
    watch(
      () => [shellScroll.scrollY.value, canUseDesktopLayout.value] as const,
      ([scrollY, eligible]) => {
        if (!eligible || scrollY <= 4) isDesktopAwayFromTop.value = false
        else if (scrollY >= 12) isDesktopAwayFromTop.value = true
      },
      { immediate: true },
    )

    // 监听弹窗状态变化
    const checkDialogState = () => {
      isDialogOpen.value = document.documentElement.classList.contains('v-overlay-scroll-blocked')
    }

    onMounted(() => {
      // 初始检查弹窗状态
      checkDialogState()

      // 监听 DOM 变化以检测弹窗状态
      dialogObserver = new MutationObserver(checkDialogState)
      dialogObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      })
    })

    onBeforeUnmount(() => {
      dialogObserver?.disconnect()
      dialogObserver = null
    })

    return () => {
      // 👉 Vertical nav
      const verticalNav = appMode.value
        ? null
        : h(
            VerticalNav,
            { isOverlayNavActive: isOverlayNavActive.value, toggleIsOverlayNavActive },
            {
              'nav-header': () => slots['vertical-nav-header']?.(),
              'before-nav-items': () => slots['before-vertical-nav-items']?.(),
              'default': () => slots['vertical-nav-content']?.(),
              'after-nav-items': () => slots['after-vertical-nav-items']?.(),
            },
          )

      // 👉 Navbar
      const navbar = h(
        'header',
        {
          class: 'layout-navbar',
          'data-shell-navbar-state': shellScroll.state.value,
          inert: nativeChromeActive.value || (appMode.value && shellScroll.state.value === 'compact') ? '' : undefined,
          'aria-hidden': nativeChromeActive.value ? 'true' : undefined,
        },
        [
          h(
            'div',
            { class: 'navbar-content-container' },
            [
              slots.navbar?.({
                toggleVerticalOverlayNavActive: toggleIsOverlayNavActive,
              }),
              // 👉 Dynamic Header Tab in NavBar
              slots['dynamic-header-tab']?.()
                ? h('div', { class: 'layout-dynamic-header-tab' }, slots['dynamic-header-tab']?.())
                : null,
            ].filter(Boolean),
          ),
        ].filter(Boolean),
      )

      const main = h(
        'main',
        { class: 'layout-page-content' },
        h('section', { class: 'page-content-container' }, slots.default?.()),
      )

      // 👉 根据路由 meta 决定 footer 高度
      const shouldShowFooter = !route.meta.hideFooter
      const isNavbarAwayFromTop = canUseDesktopLayout.value
        ? isDesktopAwayFromTop.value
        : shellScroll.state.value !== 'expanded'
      // compact/revealed 是 App 上下文顶栏的呈现状态；其他 Shell 只消费 away-from-top 材质状态。
      const isNavbarCompact = appMode.value && shellScroll.state.value === 'compact'
      const isNavbarRevealed = appMode.value && shellScroll.state.value === 'revealed'

      // 👉 Footer
      const footer = h('footer', { class: 'layout-footer' }, [
        h(
          'div',
          {
            class: [
              'footer-content-container',
              (!shouldShowFooter || appMode.value) && 'footer-content-container-noheight',
            ],
          },
          slots.footer?.(),
        ),
      ])

      // 👉 Overlay
      const layoutOverlay = isOverlayShell.value
        ? h('div', {
            class: ['layout-overlay', 'touch-none', { visible: isLayoutOverlayVisible.value }],
            onClick: () => {
              isLayoutOverlayVisible.value = !isLayoutOverlayVisible.value
            },
          })
        : null

      return h(
        'div',
        {
          class: [
            'layout-wrapper layout-nav-type-vertical layout-navbar-static layout-footer-static layout-content-width-fluid',
            'layout-navbar-fixed',
            isOverlayShell.value && 'layout-overlay-nav',
            appMode.value && 'layout-app-shell',
            isStandaloneMode.value && 'layout-standalone-pwa-shell',
            isWindowControlsOverlayMode.value && 'layout-window-controls-overlay-shell',
            isOverlayShell.value && 'layout-mobile-drawer-shell',
            isNavbarAwayFromTop && 'layout-navbar-away-from-top',
            isNavbarCompact && 'layout-navbar-compact',
            isNavbarRevealed && 'layout-navbar-revealed',
            route.meta.layoutWrapperClasses,
            isNavbarAwayFromTop && 'window-scrolled',
          ],
          'data-shell-mode': appMode.value ? 'app' : mdAndDown.value ? 'drawer' : 'desktop',
          'data-shell-display-environment': displayEnvironment.value,
          'data-shell-navbar-attachment': appMode.value ? 'contextual' : 'connected',
          'data-shell-scroll-direction': shellScroll.direction.value,
          style: {
            '--layout-footer-dock-height': `${footerDockHeight.value ?? 0}px`,
          },
        },
        [verticalNav, h('div', { class: 'layout-content-wrapper' }, [navbar, main, footer]), layoutOverlay],
      )
    }
  },
})
</script>

<style lang="scss">
/* stylelint-disable no-descending-specificity */

@use '@configured-variables' as variables;
@use '@layouts/styles/placeholders';
@use '@layouts/styles/mixins';

.layout-page-content {
  position: relative;
  z-index: 1;
  margin-block-start: 0;
  padding-block-start: calc(var(--layout-navbar-safe-area-top, env(safe-area-inset-top, 0px)) + 4.5rem);
}

.layout-wrapper.layout-nav-type-vertical {
  --layout-navbar-safe-area-top: env(safe-area-inset-top, 0px);
  --layout-navbar-safe-area-inline: 0px;
  --layout-navbar-block-size: calc(
    var(--layout-navbar-safe-area-top) + #{variables.$layout-vertical-nav-navbar-height} + var(--navbar-tab-height)
  );

  min-block-size: 100%;

  .layout-content-wrapper {
    display: flex;
    flex-direction: column;
    flex-grow: 1;
    min-block-size: calc(var(--vh, 1vh) * 100);
    transition: padding-inline-start 0.2s ease-in-out;
    will-change: padding-inline-start;
  }

  .layout-navbar {
    position: fixed;
    z-index: variables.$layout-vertical-nav-layout-navbar-z-index;
    // iOS Safari 在地址栏收起和惯性滚动时可能把 fixed 顶栏和页面滚动层合成到一起，
    // 单独提升顶栏图层可避免导航栏短暂上移到安全区下方。
    backface-visibility: hidden;
    block-size: var(--layout-navbar-block-size);
    inline-size: calc(100% - variables.$layout-vertical-nav-width);
    inset-block-start: 0;
    transform: translate3d(0, 0, 0);
    transition:
      background-color 240ms var(--mp-motion-ease-standard),
      border-color 240ms var(--mp-motion-ease-standard),
      border-radius 240ms var(--mp-motion-ease-standard),
      box-shadow 240ms var(--mp-motion-ease-standard),
      inline-size 240ms var(--mp-motion-ease-standard),
      inset-block-start 240ms var(--mp-motion-ease-standard),
      inset-inline-end 240ms var(--mp-motion-ease-standard),
      inset-inline-start 240ms var(--mp-motion-ease-standard),
      transform 240ms var(--mp-motion-ease-standard);

    .navbar-content-container {
      block-size: var(--layout-navbar-block-size);
      padding-block-start: var(--layout-navbar-safe-area-top);
      transition:
        background-color 240ms var(--mp-motion-ease-standard),
        border-color 240ms var(--mp-motion-ease-standard),
        border-radius 240ms var(--mp-motion-ease-standard),
        box-shadow 240ms var(--mp-motion-ease-standard),
        margin 240ms var(--mp-motion-ease-standard),
        opacity 180ms var(--mp-motion-ease-standard);
    }

    @at-root {
      .layout-wrapper.layout-nav-type-vertical {
        .layout-navbar {
          @if variables.$layout-vertical-nav-navbar-is-contained {
            @include mixins.boxed-content;
          }
        }
      }
    }
  }

  // App 始终保留底部一级导航，因此下滚可让上下文顶栏退出内容区。
  &.layout-app-shell.layout-navbar-compact:not(.layout-standalone-pwa-shell):not(.layout-window-controls-overlay-shell)
    .layout-navbar {
    transform: translate3d(0, -100%, 0);
    transition-duration: 160ms;
    transition-timing-function: var(--mp-motion-ease-exit);
  }

  // Standalone 没有浏览器 chrome 保护系统状态区，隐藏控制行时仍保留 safe-area 材质。
  &.layout-standalone-pwa-shell {
    --layout-navbar-safe-area-inline: max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px));
  }

  &.layout-standalone-pwa-shell .layout-navbar {
    padding-inline: var(--layout-navbar-safe-area-inline);
  }

  &.layout-app-shell:is(.layout-standalone-pwa-shell, .layout-window-controls-overlay-shell).layout-navbar-compact
    .layout-navbar {
    overflow: clip;
    transform: translate3d(0, calc(-100% + var(--layout-navbar-safe-area-top)), 0);
    transition-duration: 160ms;
    transition-timing-function: var(--mp-motion-ease-exit);

    .navbar-content-container {
      opacity: 0;
      pointer-events: none;
    }
  }

  // WCO 的标题栏是桌面窗口合同；独立保留拖拽区，避免复用移动端 safe-area 与显隐语义。
  &.layout-window-controls-overlay-shell {
    --layout-navbar-safe-area-top: env(titlebar-area-height, 0px);

    &::before {
      position: fixed;
      z-index: variables.$layout-vertical-nav-layout-navbar-z-index + 1;
      block-size: env(titlebar-area-height, 0px);
      content: '';
      inline-size: env(titlebar-area-width, 100%);
      inset-block-start: env(titlebar-area-y, 0px);
      inset-inline-start: env(titlebar-area-x, 0px);
      -webkit-app-region: drag;
      app-region: drag;
    }

    .layout-vertical-nav {
      padding-block-start: var(--layout-navbar-safe-area-top);
    }
  }

  [dir='rtl'] &.layout-window-controls-overlay-shell::before {
    // titlebar-area-x 是物理坐标，RTL 下需转换为逻辑起点，避免拖拽区镜像到窗口控件上。
    inset-inline-start: calc(100% - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100%));
  }

  &.layout-navbar-fixed .layout-navbar {
    @extend %layout-navbar-fixed;
  }

  &.layout-navbar-hidden .layout-navbar {
    @extend %layout-navbar-hidden;
  }

  // 👉 Footer
  .layout-footer {
    @include mixins.boxed-content;
  }

  // 👉 Layout overlay
  .layout-overlay {
    position: fixed;
    z-index: variables.$layout-overlay-z-index;
    background-color: rgb(0 0 0 / 60%);
    cursor: pointer;
    inset: 0;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.25s ease-in-out;
    will-change: transform;

    &.visible {
      opacity: 1;
      pointer-events: auto;
    }
  }

  &:not(.layout-overlay-nav) .layout-content-wrapper {
    padding-inline-start: calc(variables.$layout-vertical-nav-width);
  }

  // App shell 的一级导航由底部 Dock 独占，顶栏与内容不保留桌面侧栏的几何空间。
  &.layout-app-shell {
    .layout-content-wrapper {
      padding-inline-start: 0;
    }

    .layout-navbar {
      inline-size: 100%;
      inset-inline: 0;
    }

    .page-content-container > div:first-child {
      inline-size: 100%;
    }
  }

  // 👉 Content height fixed
  &.layout-content-height-fixed {
    .layout-content-wrapper {
      max-block-size: calc(var(--vh) * 100);
    }

    .layout-page-content {
      // display: flex;
      overflow: auto;

      .page-content-container {
        inline-size: 100%;

        > :first-child {
          max-block-size: 100%;
          overflow-y: auto;
        }
      }
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .layout-wrapper.layout-nav-type-vertical {
    .layout-navbar,
    .navbar-content-container {
      transition-duration: 0.01ms !important;
    }
  }
}

.layout-wrapper.layout-nav-type-vertical.layout-overlay-nav {
  .layout-navbar {
    inline-size: 100%;
    padding-inline: var(--layout-navbar-safe-area-inline);
  }
}
</style>
