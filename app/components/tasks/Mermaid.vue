<script setup lang="ts">
const props = defineProps<{ code: string }>()
const { t } = useI18n()
const colorMode = useColorMode()
const id = `mermaid-${useId()}`
const svg = ref<string>()
const failed = ref(false)

async function render() {
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: colorMode.value === 'dark' ? 'dark' : 'default'
  })
  try {
    svg.value = (await mermaid.render(id, props.code)).svg
    failed.value = false
  } catch {
    svg.value = undefined
    failed.value = true
  }
}

onMounted(() => watch([() => props.code, () => colorMode.value], render, { immediate: true }))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- SVG sanitized by Mermaid in strict mode -->
  <div v-if="svg" class="flex justify-center overflow-x-auto" v-html="svg" />
  <div v-else class="space-y-1">
    <pre class="overflow-x-auto rounded-md bg-elevated px-4 py-3 font-mono text-sm"><code>{{ code }}</code></pre>
    <p v-if="failed" class="text-xs text-error">
      {{ t('editor.mermaidError') }}
    </p>
  </div>
</template>
