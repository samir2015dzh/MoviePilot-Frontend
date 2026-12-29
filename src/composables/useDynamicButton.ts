import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  unref,
  watch,
  type ComputedRef,
  type Ref,
} from 'vue'
import { dynamicButtonRegistry, type DynamicButton, type DynamicButtonMenuItem } from './dynamicButtonRegistry'
import type { UserPermissionFeatureKey, UserPermissionKey } from '@/utils/permission'

export type { DynamicButton, DynamicButtonMenuItem }

type MaybeRefValue<T> = T | Ref<T> | ComputedRef<T>

let dynamicButtonOwnerSequence = 0

/** 页面激活期间在底部 Dock 显示一个附属按钮，离开页面时自动撤下。 */
export function useDynamicButton(options: {
  title?: MaybeRefValue<string>
  icon: MaybeRefValue<string>
  onClick?: () => void
  menuItems?: MaybeRefValue<DynamicButtonMenuItem[] | undefined>
  permission?: UserPermissionKey
  feature?: UserPermissionFeatureKey
  show?: MaybeRefValue<boolean>
}) {
  const route = useRoute()
  // 新页面先注册、旧页面后卸载时，按 owner 注销才不会误清新页面的按钮。
  const ownerId = `dynamic-button:${++dynamicButtonOwnerSequence}`
  const ownerRoutePath = route.path
  let active = false

  const button = computed<DynamicButton>(() => {
    const title = unref(options.title)
    const menuItems = unref(options.menuItems)

    return {
      ...(title ? { title } : {}),
      icon: unref(options.icon),
      action: options.onClick ?? (() => {}),
      permission: options.permission,
      feature: options.feature,
      show: unref(options.show) ?? true,
      routePath: ownerRoutePath,
      menuItems: menuItems?.length ? menuItems : undefined,
    }
  })

  /** 按当前配置注册或撤下按钮；失活页面不参与。 */
  function sync() {
    if (active && button.value.show) dynamicButtonRegistry.register(button.value, ownerId)
    else dynamicButtonRegistry.unregister(ownerId)
  }

  function setActive(value: boolean) {
    active = value
    sync()
  }

  onMounted(() => setActive(true))
  onActivated(() => setActive(true))
  onDeactivated(() => setActive(false))
  onUnmounted(() => setActive(false))
  watch(
    button,
    () => {
      if (active) sync()
    },
    { deep: true },
  )
}
