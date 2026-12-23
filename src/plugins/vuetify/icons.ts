import { h } from 'vue'
import { Icon } from '@iconify/vue'
import { aliases } from 'vuetify/iconsets/mdi'
import { iconBundleReady } from './iconBundle'

const alertTypeIcon = {
  success: 'mdi-check-circle-outline',
  info: 'mdi-information-outline',
  warning: 'mdi-alert-outline',
  error: 'mdi-alert-circle-outline',
}

const modifiedAliases = Object.assign(aliases, alertTypeIcon)

/** 本地图标包到达前的空白占位，尺寸与正式图标相同。 */
const placeholder = { body: '', width: 24, height: 24 }

export const iconify = {
  // 图标包晚于首屏加载；到达前直接渲染会让图标库逐个去外网图标服务取，离线时还会报错。
  component: (props: any) => h(Icon, iconBundleReady.value ? props : { ...props, icon: placeholder }),
}

export const icons = {
  defaultSet: 'iconify',
  mergedAliases: modifiedAliases,
  sets: {
    iconify,
  },
}
