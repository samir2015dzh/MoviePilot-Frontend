import { VAlert } from 'vuetify/components/VAlert'
import { VApp } from 'vuetify/components/VApp'
import { VAvatar } from 'vuetify/components/VAvatar'
import { VBadge } from 'vuetify/components/VBadge'
import { VBottomSheet } from 'vuetify/components/VBottomSheet'
import { VBtn } from 'vuetify/components/VBtn'
import { VBtnGroup } from 'vuetify/components/VBtnGroup'
import { VBtnToggle } from 'vuetify/components/VBtnToggle'
import { VCard, VCardActions, VCardItem, VCardSubtitle, VCardText, VCardTitle } from 'vuetify/components/VCard'
import { VCheckboxBtn } from 'vuetify/components/VCheckbox'
import { VChip } from 'vuetify/components/VChip'
import { VChipGroup } from 'vuetify/components/VChipGroup'
import { VDataTable } from 'vuetify/components/VDataTable'
import { VDivider } from 'vuetify/components/VDivider'
import {
  VExpansionPanel,
  VExpansionPanels,
  VExpansionPanelText,
  VExpansionPanelTitle,
} from 'vuetify/components/VExpansionPanel'
import { VFab } from 'vuetify/components/VFab'
import { VForm } from 'vuetify/components/VForm'
import { VCol, VContainer, VRow, VSpacer } from 'vuetify/components/VGrid'
import { VHover } from 'vuetify/components/VHover'
import { VIcon } from 'vuetify/components/VIcon'
import { VImg } from 'vuetify/components/VImg'
import { VInfiniteScroll } from 'vuetify/components/VInfiniteScroll'
import { VLabel } from 'vuetify/components/VLabel'
import {
  VList,
  VListGroup,
  VListItem,
  VListItemAction,
  VListItemSubtitle,
  VListItemTitle,
  VListSubheader,
} from 'vuetify/components/VList'
import { VLayout } from 'vuetify/components/VLayout'
import { VMenu } from 'vuetify/components/VMenu'
import { VPagination } from 'vuetify/components/VPagination'
import { VProgressCircular } from 'vuetify/components/VProgressCircular'
import { VProgressLinear } from 'vuetify/components/VProgressLinear'
import { VRadio } from 'vuetify/components/VRadio'
import { VSheet } from 'vuetify/components/VSheet'
import { VSkeletonLoader } from 'vuetify/components/VSkeletonLoader'
import { VTable } from 'vuetify/components/VTable'
import { VTab, VTabs } from 'vuetify/components/VTabs'
import { VTooltip } from 'vuetify/components/VTooltip'
import { VVirtualScroll } from 'vuetify/components/VVirtualScroll'
import { VWindow, VWindowItem } from 'vuetify/components/VWindow'

/**
 * 全局注册的 Vuetify 组件。
 *
 * 模板里写的组件由构建插件按需导入，这份清单服务于两处：
 * 1. 插件返回的 JSON 界面按名字查找组件，缺了就只会渲染成一个不认识的标签；
 * 2. 让常用组件的样式都随入口加载，排在 main.scss 的覆盖规则之前，页面拆分后顺序不变。
 *    VLayout 没有直接用到，但 VApp 靠它的样式排版。
 *
 * 输入类控件和弹窗用的是适配后的版本，在 index.ts 注册。
 */
export default {
  VAlert,
  VApp,
  VAvatar,
  VBadge,
  VBottomSheet,
  VBtn,
  VBtnGroup,
  VBtnToggle,
  VCard,
  VCardActions,
  VCardItem,
  VCardSubtitle,
  VCardText,
  VCardTitle,
  VCheckboxBtn,
  VChip,
  VChipGroup,
  VCol,
  VContainer,
  VDataTable,
  VDivider,
  VExpansionPanel,
  VExpansionPanels,
  VExpansionPanelText,
  VExpansionPanelTitle,
  VFab,
  VForm,
  VHover,
  VIcon,
  VImg,
  VInfiniteScroll,
  VLabel,
  VLayout,
  VList,
  VListGroup,
  VListItem,
  VListItemAction,
  VListItemSubtitle,
  VListItemTitle,
  VListSubheader,
  VMenu,
  VPagination,
  VProgressCircular,
  VProgressLinear,
  VRadio,
  VRow,
  VSheet,
  VSkeletonLoader,
  VSpacer,
  VTab,
  VTable,
  VTabs,
  VTooltip,
  VVirtualScroll,
  VWindow,
  VWindowItem,
}
