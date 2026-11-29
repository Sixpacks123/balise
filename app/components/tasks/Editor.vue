<script setup lang="ts">
import type { EditorCustomHandlers, EditorSuggestionMenuItem, EditorToolbarItem } from '@nuxt/ui'

defineProps<{ placeholder?: string }>()
const content = defineModel<string>({ required: true })
const { t } = useI18n()
const { members } = useMembers()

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

// A mention is the text `@email`: tiptap's mention node has no Markdown form, and the server reads the text.
const handlers = {
  mentionEmail: {
    canExecute: () => true,
    execute: (editor, item: { email: string }) => editor.chain().focus().insertContent(`@${item.email} `),
    isActive: () => false
  }
} satisfies EditorCustomHandlers

const mentionItems = computed<EditorSuggestionMenuItem<typeof handlers>[]>(() => members.value.map(member => ({
  kind: 'mentionEmail',
  label: member.name,
  description: member.email,
  email: member.email,
  icon: member.agent ? 'i-lucide-bot' : 'i-lucide-user'
})))
</script>

<template>
  <UEditor
    v-slot="{ editor }"
    v-model="content"
    content-type="markdown"
    :placeholder="placeholder"
    :mention="false"
    :handlers="handlers"
    class="w-full rounded-md border border-default"
    :ui="{ base: 'min-h-32 px-4 py-3 sm:px-4 *:my-3' }"
  >
    <UEditorToolbar :editor="editor" :items="items" class="border-b border-default px-2 py-1" />
    <UEditorSuggestionMenu
      :editor="editor"
      :items="mentionItems"
      char="@"
      plugin-key="mentionEmailMenu"
      :filter-fields="['label', 'description']"
      :limit="8"
    />
  </UEditor>
</template>
