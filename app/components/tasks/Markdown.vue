<script setup lang="ts">
defineProps<{ value: string }>()
</script>

<template>
  <UEditor
    :model-value="value"
    content-type="markdown"
    :editable="false"
    :ui="{ base: 'sm:px-0 *:my-3' }"
  />
</template>
