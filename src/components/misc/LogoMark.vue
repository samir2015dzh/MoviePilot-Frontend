<script setup lang="ts">
import logoSvg from '@images/logo.svg?raw'

withDefaults(
  defineProps<{
    /** 装饰模式不重复暴露图像语义，适用于已有外层可访问名称的复合标识。 */
    decorative?: boolean
  }>(),
  {
    decorative: false,
  },
)
</script>

<template>
  <span
    class="logo-mark"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : 'MoviePilot'"
    :aria-hidden="decorative || undefined"
  >
    <span class="logo-mark__svg" v-html="logoSvg" />
  </span>
</template>

<style scoped lang="scss">
.logo-mark {
  display: inline-block;
  flex: none;
  block-size: 3em;
  inline-size: 3em;
}

.logo-mark__svg,
.logo-mark__svg :deep(svg) {
  display: block;
  block-size: 100%;
  inline-size: 100%;
}
</style>
