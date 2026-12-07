import type { RouteLocationRaw } from 'vue-router'
import type { UserPermissionFeatureKey, UserPermissionKey } from '@/utils/permission'

interface AclProperties {
  action: string
  subject: string
}

// 👉 Vertical nav section title
export interface NavSectionTitle extends Partial<AclProperties> {
  heading: string
}

// 👉 Vertical nav link
declare type ATagTargetAttrValues = '_blank' | '_self' | '_parent' | '_top' | 'framename'
declare type ATagRelAttrValues =
  | 'alternate'
  | 'author'
  | 'bookmark'
  | 'external'
  | 'help'
  | 'license'
  | 'next'
  | 'nofollow'
  | 'noopener'
  | 'noreferrer'
  | 'prev'
  | 'search'
  | 'tag'

export interface NavLinkProps {
  to?: RouteLocationRaw | string | null
  href?: string
  target?: ATagTargetAttrValues
  rel?: ATagRelAttrValues
}

export type NavMenuIconColor = 'primary' | 'info' | 'success' | 'warning' | 'secondary'

export interface NavLink extends NavLinkProps, Partial<AclProperties> {
  title: string
  full_title?: string
  icon?: unknown
  iconColor?: NavMenuIconColor
  badgeContent?: string
  badgeClass?: string
  disable?: boolean
  permission?: UserPermissionKey
  feature?: UserPermissionFeatureKey
}

export interface NavMenuTabItem {
  title: string
  icon?: string
  tab: string
  description?: string
  permission?: UserPermissionKey
  feature?: UserPermissionFeatureKey
}

export interface NavMenu extends NavLink {
  header: string
  description?: string
  admin?: boolean
  footer?: boolean
  // 水平三级菜单和页面动态标签页共用的静态标签定义。
  tabs?: NavMenuTabItem[]
}
