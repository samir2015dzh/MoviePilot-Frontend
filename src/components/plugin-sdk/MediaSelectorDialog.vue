<script setup lang="ts">
import MediaIdSelector from '@/components/misc/MediaIdSelector.vue'
defineProps<{ mediaSource: string; keyword?: string }>()
const emit = defineEmits(['select', 'close'])
</script>
<template>
  <VDialog :model-value="true" max-width="50rem" scrollable @update:model-value="!$event && emit('close')">
    <MediaIdSelector
      :type="mediaSource"
      :initial-keyword="keyword"
      @select="emit('select', $event)"
      @close="emit('close')"
    />
  </VDialog>
</template>
