import { readdirSync, readFileSync, statSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { cwd } from 'node:process'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const root = cwd()
const srcDir = resolve(root, 'src')

// 暂存含历史 ESLint suppression 的旧文件棘轮清单，禁止新增任何未迁入 --mp-*-fg 的原始语义前景色。
const LEGACY_RAW_SEMANTIC_FG_ALLOWLIST = new Set([
  'src/components/dialog/SiteStatisticsDialog.vue',
  'src/layouts/default/components/UserNotification.vue',
  'src/views/system/ModuleTestView.vue',
  'src/views/system/WordsView.vue',
])

const RAW_SEMANTIC_FG_PATTERN = /(?<![-\w])color\s*:\s*rgb\(var\(--v-theme-(primary|success|info|warning|error)\)\)/gu
const SURFACE_CONTAINER_TAGS = new Set([
  'VCard',
  'VDialog',
  'VMenu',
  'VBottomSheet',
  'VNavigationDrawer',
  'VExpansionPanel',
])
const SURFACE_CONTAINER_CLASS_PATTERN = /\b(app-surface|app-surface-static)\b/u

/** 线性移除模板中的 HTML 注释，避免复杂正则回溯。 */
function stripHtmlComments(input: string): string {
  let result = ''
  let cursor = 0
  while (cursor < input.length) {
    const start = input.indexOf('<!--', cursor)
    if (start === -1) {
      result += input.slice(cursor)
      break
    }
    result += input.slice(cursor, start)
    const end = input.indexOf('-->', start + 4)
    if (end === -1) break
    cursor = end + 3
  }
  return result
}

/** 解析模板嵌套栈，确认每个 VChipGroup 都确实位于有衬底容器祖先节点内部。 */
function hasUnbackedChipGroup(content: string): boolean {
  const openIdx = content.indexOf('<template')
  const closeIdx = content.lastIndexOf('</template>')
  if (openIdx === -1 || closeIdx === -1 || closeIdx <= openIdx) return false
  const openEnd = content.indexOf('>', openIdx)
  if (openEnd === -1 || openEnd >= closeIdx) return false

  const template = stripHtmlComments(content.slice(openEnd + 1, closeIdx))
  const stack: Array<{ tag: string; isSurface: boolean }> = []
  let surfaceDepth = 0
  let cursor = 0

  while (cursor < template.length) {
    const lt = template.indexOf('<', cursor)
    if (lt === -1) break
    const gt = template.indexOf('>', lt + 1)
    if (gt === -1) break
    cursor = gt + 1

    const raw = template.slice(lt + 1, gt).trim()
    if (!raw || raw.startsWith('!')) continue
    const closing = raw.startsWith('/')
    const body = closing ? raw.slice(1).trim() : raw
    const spaceIdx = body.search(/[\s/]/u)
    const tag = spaceIdx === -1 ? body : body.slice(0, spaceIdx)
    const attrs = spaceIdx === -1 ? '' : body.slice(spaceIdx)
    if (!tag) continue

    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        const popped = stack.pop()!
        if (popped.isSurface) surfaceDepth--
        if (popped.tag === tag) break
      }
      continue
    }

    if (tag === 'VChipGroup' && surfaceDepth === 0) {
      return true
    }

    const selfClosing = raw.endsWith('/')
    if (!selfClosing) {
      const isSurface = SURFACE_CONTAINER_TAGS.has(tag) || SURFACE_CONTAINER_CLASS_PATTERN.test(attrs)
      stack.push({ tag, isSurface })
      if (isSurface) surfaceDepth++
    }
  }
  return false
}

/** 递归收集目录下匹配扩展名的相对路径（统一 POSIX 分隔符）。 */
function collectSourceFiles(dir: string, extensions: readonly string[]): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const fullPath = resolve(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      results.push(...collectSourceFiles(fullPath, extensions))
    } else if (extensions.some(ext => entry.endsWith(ext))) {
      results.push(relative(root, fullPath).replaceAll('\\', '/'))
    }
  }
  return results
}

describe('跨明暗可读性与表面契约守卫', () => {
  it('半透明表头样式只匹配普通表格，不覆盖固定表头的实色背景', () => {
    const components = readFileSync(resolve(srcDir, '@core/scss/_components.scss'), 'utf8')
    const start = components.indexOf('\n.v-data-table')
    const tableRule = components.slice(start, components.indexOf('\n}', start) + 2)
    const css = compileString(tableRule).css
    expect(css).toContain('--v-table-header-background')
    const selector = css.split('{')[0].trim()

    const table = document.createElement('div')
    table.className = 'v-table v-data-table'
    table.innerHTML = '<div class="v-table__wrapper"><table><thead><tr><th></th></tr></thead></table></div>'
    expect(table.querySelector(selector)).toBe(table.querySelector('th'))
    table.classList.add('v-table--fixed-header')
    expect(table.querySelector(selector)).toBeNull()
  })

  it('禁止在业务样式中新增原始 rgb(var(--v-theme-*)) 语义前景色，统一使用 --mp-*-fg 令牌', () => {
    const files = collectSourceFiles(srcDir, ['.vue', '.scss']).filter(
      file =>
        !file.startsWith('src/styles/__tests__/') &&
        file !== 'src/styles/tokens.scss' &&
        !LEGACY_RAW_SEMANTIC_FG_ALLOWLIST.has(file),
    )

    const violations: string[] = []
    for (const file of files) {
      const content = readFileSync(resolve(root, file), 'utf8')
      const matches = [...content.matchAll(RAW_SEMANTIC_FG_PATTERN)]
      if (matches.length > 0) {
        violations.push(`${file} (${matches.length} 处)`)
      }
    }

    expect(violations).toEqual([])
  })

  it('视图与页面中的 VChipGroup 必须落在阅读衬底或卡片容器内，禁止直接裸放于页面画布之上', () => {
    const files = [
      ...collectSourceFiles(resolve(srcDir, 'views'), ['.vue']),
      ...collectSourceFiles(resolve(srcDir, 'pages'), ['.vue']),
    ]

    const nakedViews: string[] = []
    for (const file of files) {
      const content = readFileSync(resolve(root, file), 'utf8')
      if (hasUnbackedChipGroup(content)) {
        nakedViews.push(file)
      }
    }

    expect(nakedViews).toEqual([])
  })

  it('海报与剧照卡片详情层预留顶部徽章安全区，并显式关闭 balance/pretty 缩行与全局段落底距', () => {
    const mediaCardSource = readFileSync(resolve(root, 'src/components/cards/MediaCard.vue'), 'utf8')
    expect(mediaCardSource).toMatch(/\.v-card-text\.media-card-detail\s*\{[\s\S]*?padding-block:\s*2\.25rem/u)
    expect(mediaCardSource).toMatch(/\.media-card-title\s*\{[\s\S]*?text-wrap:\s*wrap;/u)
    expect(mediaCardSource).toMatch(
      /\.media-card-overview\s*\{[\s\S]*?margin-block:\s*0\s+0\.25rem;[\s\S]*?text-wrap:\s*wrap;/u,
    )
    expect(mediaCardSource).toMatch(
      /@container\s*\(width\s*<\s*136px\)\s*\{[\s\S]*?\.v-card-text\.media-card-detail[\s\S]*?-webkit-line-clamp:\s*2;/u,
    )

    const posterCardSource = readFileSync(resolve(root, 'src/components/cards/PosterCard.vue'), 'utf8')
    expect(posterCardSource).toMatch(/\.v-card-text\.poster-card-detail\s*\{[\s\S]*?padding-block:\s*2\.25rem/u)
    expect(posterCardSource).toMatch(/\.poster-card-title\s*\{[\s\S]*?text-wrap:\s*wrap;/u)
  })

  it('底部导航栏使用不透明表面，浅色下保留清晰前景对比', () => {
    const footerSource = readFileSync(resolve(root, 'src/layouts/default/components/Footer.vue'), 'utf8')
    expect(footerSource).toMatch(/\.footer-nav-card\s*\{[\s\S]*?background-color:\s*rgb\(var\(--v-theme-surface\)\);/u)
    expect(footerSource).not.toContain('backdrop-filter')
    expect(footerSource).toMatch(
      /html\[data-color-scheme='light'\] \.footer-nav-card\s*\{[\s\S]*?\.footer-nav-btn\s*\{[\s\S]*?opacity:\s*1\s*!important;[\s\S]*?&\.footer-nav-btn-active\s*\{[\s\S]*?color:\s*var\(--mp-primary-fg\)\s*!important;/u,
    )
  })

  it('全站样式不再包含背景模糊或玻璃材质令牌', () => {
    const styleFiles = ['src/styles/common.scss', 'src/styles/tokens.scss', 'src/layouts/default/components/Footer.vue']
    for (const file of styleFiles) {
      const content = readFileSync(resolve(root, file), 'utf8')
      expect(content, file).not.toContain('backdrop-filter')
      expect(content, file).not.toMatch(/--glass-|data-theme=|data-glass-/u)
    }
  })

  it(':global() 后面不能再接后代选择器，否则编译后样式会漏到整个页面', () => {
    for (const file of collectSourceFiles(srcDir, ['.vue'])) {
      const content = readFileSync(file, 'utf8')
      // 允许一层嵌套括号，例如 :global(.a:has(.b))
      expect(content, relative(root, file)).not.toMatch(/:global\((?:[^()]|\([^()]*\))*\)[ \t]+[^\s,{]/u)
    }
  })
})
