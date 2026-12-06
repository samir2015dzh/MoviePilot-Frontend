import {
  ADMIN_PERMISSIONS,
  buildDefaultFeaturePermissions,
  buildPluginPermissionFeatureKey,
  buildUserPermissionContext,
  DEFAULT_PERMISSIONS,
  filterItemsByPermission,
  filterMenusByPermission,
  hasAllPermissions,
  hasAnyPermission,
  hasFeaturePermission,
  hasItemPermission,
  hasPermission,
  normalizeUserPermissions,
  PERMISSION_FEATURE,
  USER_PERMISSION_FEATURES,
  type UserPermissionFeatureMap,
  type UserPermissions,
} from '@/utils/permission'
import { describe, expect, it } from 'vitest'

describe('permission utilities', () => {
  it('normalizes legacy permissions and filters invalid feature values', () => {
    const normalized = normalizeUserPermissions({
      search: false,
      features: {
        enabled: true,
        invalid: 'yes',
      } as unknown as UserPermissionFeatureMap,
    })

    expect(normalized).toEqual({
      ...DEFAULT_PERMISSIONS,
      search: false,
      features: { enabled: true },
    })
    expect(normalizeUserPermissions(null)).toEqual(DEFAULT_PERMISSIONS)
  })

  it('drops the removed discovery category from legacy permissions', () => {
    const normalized = normalizeUserPermissions({
      discovery: true,
      features: { 'discovery.recommend': false, 'search.resource': true },
    } as Partial<UserPermissions>)

    expect(normalized).not.toHaveProperty('discovery')
    expect(USER_PERMISSION_FEATURES.some(feature => feature.key.startsWith('discovery.'))).toBe(false)
  })

  it('builds default and plugin feature contracts', () => {
    const disabledFeatures = buildDefaultFeaturePermissions(false)

    expect(Object.keys(disabledFeatures)).toHaveLength(USER_PERMISSION_FEATURES.length)
    expect(Object.values(disabledFeatures).every(enabled => enabled === false)).toBe(true)
    expect(buildPluginPermissionFeatureKey('demo')).toBe('plugin.demo.main')
    expect(buildPluginPermissionFeatureKey('demo', 'settings')).toBe('plugin.demo.settings')
    expect(ADMIN_PERMISSIONS.features?.[PERMISSION_FEATURE.MANAGE_SITE]).toBe(true)
  })

  it('grants every category and admin entry only to superusers', () => {
    const superuser = buildUserPermissionContext(true, {})

    expect(hasPermission(superuser, 'admin')).toBe(true)
    expect(hasPermission(superuser, 'manage')).toBe(true)
    expect(hasFeaturePermission(superuser, PERMISSION_FEATURE.MANAGE_SITE, 'manage')).toBe(true)
    expect(hasPermission({ admin: true, manage: true }, 'admin')).toBe(false)
  })

  it('checks category permissions as explicit booleans', () => {
    const permissions = { search: true, subscribe: 1, manage: false }

    expect(hasPermission(permissions, 'search')).toBe(true)
    expect(hasPermission(permissions, 'manage')).toBe(false)
    expect(hasPermission(permissions, 'subscribe')).toBe(false)
    expect(hasPermission(null, 'manage')).toBe(false)
    expect(hasAnyPermission(permissions, ['manage', 'search'])).toBe(true)
    expect(hasAllPermissions(permissions, ['search', 'manage'])).toBe(false)
  })

  it('inherits missing feature flags but honors explicit denial and parent categories', () => {
    const legacyUser = { subscribe: true }
    const restrictedUser = {
      subscribe: true,
      features: { [PERMISSION_FEATURE.SUBSCRIBE_MOVIE]: false },
    }

    expect(hasFeaturePermission(legacyUser)).toBe(true)
    expect(hasFeaturePermission(legacyUser, PERMISSION_FEATURE.SUBSCRIBE_MOVIE, 'subscribe')).toBe(true)
    expect(hasFeaturePermission(restrictedUser, PERMISSION_FEATURE.SUBSCRIBE_MOVIE, 'subscribe')).toBe(false)
    expect(
      hasFeaturePermission(
        { subscribe: false, features: { [PERMISSION_FEATURE.SUBSCRIBE_MOVIE]: true } },
        PERMISSION_FEATURE.SUBSCRIBE_MOVIE,
        'subscribe',
      ),
    ).toBe(false)
  })

  it('checks and filters permission-protected items consistently', () => {
    const permissions = {
      subscribe: true,
      manage: false,
      features: { [PERMISSION_FEATURE.SUBSCRIBE_TV]: false },
    }
    const items = [
      { id: 'open' },
      { id: 'movie', permission: 'subscribe' as const, feature: PERMISSION_FEATURE.SUBSCRIBE_MOVIE },
      { id: 'tv', permission: 'subscribe' as const, feature: PERMISSION_FEATURE.SUBSCRIBE_TV },
      { id: 'manage', permission: 'manage' as const },
    ]

    expect(hasItemPermission(items[1], permissions)).toBe(true)
    expect(hasItemPermission(items[2], permissions)).toBe(false)
    expect(filterItemsByPermission(items, permissions).map(item => item.id)).toEqual(['open', 'movie'])
    expect(filterMenusByPermission(items, permissions).map(item => item.id)).toEqual(['open', 'movie'])
  })
})
