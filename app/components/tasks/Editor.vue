<script setup lang="ts">
import type { EditorToolbarItem } from '@nuxt/ui'

defineProps<{ placeholder?: string }>()
const content = defineModel<string>({ required: true })

const items: EditorToolbarItem[][] = [
  [
    { 'kind': 'heading', 'level': 2, 'icon': 'i-lucide-heading-2', 'aria-label': 'Heading' },
    { 'kind': 'mark', 'mark': 'bold', 'icon': 'i-lucide-bold', 'aria-label': 'Bold' },
    { 'kind': 'mark', 'mark': 'italic', 'icon': 'i-lucide-italic', 'aria-label': 'Italic' },
    { 'kind': 'mark', 'mark': 'strike', 'icon': 'i-lucide-strikethrough', 'aria-label': 'Strikethrough' },
    { 'kind': 'mark', 'mark': 'code', 'icon': 'i-lucide-code', 'aria-label': 'Code' }
  ],
  [
    { 'kind': 'bulletList', 'icon': 'i-lucide-list', 'aria-label': 'Bullet list' },
    { 'kind': 'orderedList', 'icon': 'i-lucide-list-ordered', 'aria-label': 'Ordered list' },
    { 'kind': 'blockquote', 'icon': 'i-lucide-text-quote', 'aria-label': 'Quote' },
    { 'kind': 'codeBlock', 'icon': 'i-lucide-square-code', 'aria-label': 'Code block' },
    { 'kind': 'link', 'icon': 'i-lucide-link', 'aria-label': 'Link' }
  ]
]
</script>

<template>
  <UEditor
    v-slot="{ editor }"
    v-model="content"
    content-type="markdown"
    :placeholder="placeholder"
    class="w-full rounded-md border border-default"
    :ui="{ base: 'min-h-32 px-4 py-3 sm:px-4 *:my-3' }"
  >
    <UEditorToolbar :editor="editor" :items="items" class="border-b border-default px-2 py-1" />
  </UEditor>
</template>
