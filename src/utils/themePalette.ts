import { checkPrefersColorSchemeIsDark } from '@/@core/utils'

/** 界面明暗配色；只由系统或原生宿主外观决定，应用内不提供主题选择。 */
export type ThemeColorScheme = 'light' | 'dark'

/** 系统深色外观的媒体查询，启动层、Vuetify 与运行时监听共用。 */
export const SYSTEM_DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)'

/** 读取系统当前明暗外观，不支持媒体查询的环境回落为浅色。 */
export function getSystemColorScheme(): ThemeColorScheme {
  return checkPrefersColorSchemeIsDark() ? 'dark' : 'light'
}

/** 深色配色：夜幕蓝底与深海卡片，品牌主色固定为紫色。 */
const darkThemePalette = {
  dark: true,
  colors: {
    'primary': '#8D51F9',
    'secondary': '#7C9CC4',
    'on-secondary': '#07101C',
    'success': '#69C59A',
    'info': '#7C9CC4',
    'on-info': '#07101C',
    'warning': '#E4B863',
    'error': '#FF7B7B',
    'on-error': '#230808',
    'on-primary': '#FFFFFF',
    'on-success': '#07150F',
    'on-warning': '#171106',
    'background': '#0B1322',
    'on-background': '#F2F5FA',
    'surface': '#182235',
    'on-surface': '#F2F5FA',
    'surface-variant': '#202C42',
    'on-surface-variant': 'rgba(242, 245, 250, 0.72)',
    'grey-50': '#121D30',
    'grey-100': '#18253A',
    'grey-200': '#233149',
    'grey-300': '#34435D',
    'grey-400': '#8794A8',
    'grey-500': '#A1ACBD',
    'grey-600': '#BBC3D0',
    'grey-700': '#CDD3DD',
    'grey-800': '#E0E4EA',
    'grey-900': '#F2F5FA',
    'perfect-scrollbar-thumb': 'rgba(255, 255, 255, 0.24)',
    'skin-bordered-background': '#111B2B',
    'skin-bordered-surface': '#182235',
    'card-background': '#182235',
  },
  variables: {
    'code-color': '#F3DCA8',
    'overlay-scrim-background': '#030712',
    'overlay-scrim-opacity': 0.66,
    'hover-opacity': 0.08,
    'focus-opacity': 0.14,
    'selected-opacity': 0.16,
    'activated-opacity': 0.14,
    'pressed-opacity': 0.18,
    'dragged-opacity': 0.14,
    'border-color': '#FFFFFF',
    'table-header-background': 'rgba(255, 255, 255, 0.06)',
    'custom-background': 'rgba(255, 255, 255, 0.06)',
    'card-background': '#182235',

    // Shadows
    'shadow-key-umbra-opacity': 'rgba(3, 7, 18, 0.34)',
    'shadow-key-penumbra-opacity': 'rgba(3, 7, 18, 0.24)',
    'shadow-key-ambient-opacity': 'rgba(3, 7, 18, 0.16)',
  },
}

/** 浅色配色：在深色语义色基础上替换画布、表面、灰阶与可读状态色。 */
const lightThemePalette = {
  dark: false,
  colors: {
    ...darkThemePalette.colors,
    'background': '#F2F2F7',
    // 浅色正文采用柔和深石板色替代刺眼纯黑，警告色使用可读琥珀色
    'on-background': '#18181B',
    'surface': '#FFFFFF',
    'on-surface': '#18181B',
    'surface-variant': '#E5E5EA',
    'on-surface-variant': 'rgba(82, 82, 91, 0.82)',
    'secondary': '#636366',
    'on-secondary': '#FFFFFF',
    'success': '#248A3D',
    'info': '#007AFF',
    'on-info': '#FFFFFF',
    'warning': '#D97706',
    'error': '#FF3B30',
    'on-error': '#FFFFFF',
    'on-success': '#FFFFFF',
    'on-warning': '#FFFFFF',
    'grey-50': '#F2F2F7',
    'grey-100': '#E5E5EA',
    'grey-200': '#D1D1D6',
    'grey-300': '#C7C7CC',
    'grey-400': '#AEAEB2',
    'grey-500': '#8E8E93',
    'grey-600': '#636366',
    'grey-700': '#48484A',
    'grey-800': '#3A3A3C',
    'grey-900': '#1C1C1E',
    'perfect-scrollbar-thumb': 'rgba(60, 60, 67, 0.24)',
    'skin-bordered-background': '#F2F2F7',
    'skin-bordered-surface': '#FFFFFF',
    'card-background': '#FFFFFF',
  },
  variables: {
    ...darkThemePalette.variables,
    'code-color': '#B45309',
    'overlay-scrim-background': '#000000',
    'overlay-scrim-opacity': 0.36,
    'border-color': '#3C3C43',
    'table-header-background': 'rgba(24, 24, 27, 0.04)',
    'custom-background': 'rgba(24, 24, 27, 0.04)',
    'card-background': '#FFFFFF',
    'shadow-key-umbra-opacity': 'rgba(0, 0, 0, 0.1)',
    'shadow-key-penumbra-opacity': 'rgba(0, 0, 0, 0.07)',
    'shadow-key-ambient-opacity': 'rgba(0, 0, 0, 0.04)',
  },
}

/** 返回指定明暗的 Vuetify 主题定义副本，调用方可安全修改。 */
export function getThemePalette(colorScheme: ThemeColorScheme) {
  const palette = colorScheme === 'dark' ? darkThemePalette : lightThemePalette

  return { dark: palette.dark, colors: { ...palette.colors }, variables: { ...palette.variables } }
}

/** 读取文档根节点当前生效的明暗，未同步前回落到系统外观。 */
export function getAppliedColorScheme(): ThemeColorScheme {
  const applied = typeof document === 'undefined' ? undefined : document.documentElement.dataset.colorScheme

  return applied === 'dark' || applied === 'light' ? applied : getSystemColorScheme()
}

/**
 * 把明暗同步到文档根节点：`data-color-scheme` 驱动 html 级样式令牌，
 * `color-scheme` 让滚动条与表单等浏览器原生控件使用同一明暗。
 */
export function applyDocumentColorScheme(colorScheme: ThemeColorScheme) {
  const root = document.documentElement
  root.dataset.colorScheme = colorScheme
  root.style.colorScheme = colorScheme
}
