<script setup lang="ts">
const props = defineProps<{ code: string }>()
const { t } = useI18n()
const colorMode = useColorMode()
const id = `mermaid-${useId()}`
const svg = ref<string>()
const failed = ref(false)
let latest = 0

async function render() {
  if (import.meta.server) return
  const run = ++latest
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    secure: ['securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges', 'themeCSS'],
    theme: colorMode.value === 'dark' ? 'dark' : 'default'
  })
  const result = await mermaid.render(id, props.code).then(rendered => rendered.svg, () => undefined)
  if (run !== latest) return
  svg.value = result
  failed.value = !result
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
