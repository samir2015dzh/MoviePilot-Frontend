import vuetify from '@/plugins/vuetify'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'

/**
 * 后端各插件（MoviePilot-RS 仓 crates/mp-plugin*）返回的 JSON 界面里出现过的组件。
 *
 * 界面按名字查找组件，漏注册不会报错，只会整块不显示。插件用到新组件时，先补进注册清单，再补到这里。
 */
const PLUGIN_COMPONENTS = [
  ...['VAlert', 'VAvatar', 'VBtn', 'VCard', 'VCardActions', 'VCardSubtitle', 'VCardText', 'VCardTitle'],
  ...['VCheckboxBtn', 'VChip', 'VCol', 'VDialog', 'VForm', 'VIcon', 'VImg', 'VList', 'VListItem'],
  ...['VListItemSubtitle', 'VListItemTitle', 'VMenu', 'VRow', 'VSelect', 'VSpacer', 'VSwitch', 'VTab', 'VTable'],
  ...['VTabs', 'VTextField', 'VTextarea', 'VWindow', 'VWindowItem'],
]
/** 由 main.ts 注册的自有组件。 */
const APP_COMPONENTS = ['VApexChart', 'VCronField', 'VDialogCloseBtn']

describe('全局组件注册', () => {
  it('包含插件 JSON 界面用到的全部组件', () => {
    const app = createApp({})
    app.use(vuetify)

    expect(PLUGIN_COMPONENTS.filter(name => !app.component(name))).toEqual([])

    const main = readFileSync(resolve(cwd(), 'src/main.ts'), 'utf8')
    expect(APP_COMPONENTS.filter(name => !main.includes(`.component('${name}'`))).toEqual([])
  })
})
