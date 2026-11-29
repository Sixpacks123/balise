<script setup lang="ts">
const props = defineProps<{ value: string }>()
const parts = computed(() => splitMermaid(props.value))
</script>

<template>
  <div class="space-y-3">
    <template v-for="(part, index) in parts" :key="index">
      <TasksMermaid v-if="part.kind === 'mermaid'" :code="part.text" />
      <UEditor
        v-else
        :model-value="part.text"
        content-type="markdown"
        :editable="false"
        :ui="{ base: 'sm:px-0 *:my-3' }"
      />
    </template>
  </div>
</template>
