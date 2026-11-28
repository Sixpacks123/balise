<script setup lang="ts">
import type { EditorToolbarItem } from '@nuxt/ui'

defineProps<{ placeholder?: string }>()
const content = defineModel<string>({ required: true })
const { t } = useI18n()

const items = computed<EditorToolbarItem[][]>(() => [
  [
    { 'kind': 'heading', 'level': 2, 'icon': 'i-lucide-heading-2', 'aria-label': t('editor.heading') },
    { 'kind': 'mark', 'mark': 'bold', 'icon': 'i-lucide-bold', 'aria-label': t('editor.bold') },
    { 'kind': 'mark', 'mark': 'italic', 'icon': 'i-lucide-italic', 'aria-label': t('editor.italic') },
    { 'kind': 'mark', 'mark': 'strike', 'icon': 'i-lucide-strikethrough', 'aria-label': t('editor.strike') },
    { 'kind': 'mark', 'mark': 'code', 'icon': 'i-lucide-code', 'aria-label': t('editor.code') }
  ],
  [
    { 'kind': 'bulletList', 'icon': 'i-lucide-list', 'aria-label': t('editor.bulletList') },
    { 'kind': 'orderedList', 'icon': 'i-lucide-list-ordered', 'aria-label': t('editor.orderedList') },
    { 'kind': 'blockquote', 'icon': 'i-lucide-text-quote', 'aria-label': t('editor.quote') },
    { 'kind': 'codeBlock', 'icon': 'i-lucide-square-code', 'aria-label': t('editor.codeBlock') },
    { 'kind': 'link', 'icon': 'i-lucide-link', 'aria-label': t('editor.link') }
  ]
])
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
