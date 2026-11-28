<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import { gitlabItemKinds, linkGitlabSchema, type GitlabItemKind } from '#shared/schemas/gitlab'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, tasks: TaskItem[] }>()

const { current } = useWorkspaces()
const toast = useToast()
const canManage = computed(() => current.value?.role === 'owner' || current.value?.role === 'admin')
const base = computed(() => `/api/workspaces/${current.value?.id}/projects/${props.project.id}`)

type Link = { path: string, webUrl: string, lastSyncedAt: string | null }
type Item = { id: string, kind: GitlabItemKind, externalId: string, title: string, state: string, url: string, ref: string | null, author: string | null, taskId: string | null, updatedAt: string }

const kind = ref<GitlabItemKind>()
const { data: linkData, refresh: refreshLink } = useFetch<{ link: Link | null }>(() => `${base.value}/gitlab`)
const { data: items, refresh: refreshItems, status } = useFetch<Item[]>(() => `${base.value}/gitlab-items`, {
  query: computed(() => ({ kind: kind.value, limit: 100 })),
  default: () => []
})

useActivityEvents((event) => {
  if (event.entityType === 'gitlab' && event.entityId === props.project.id) {
    refreshLink()
    refreshItems()
  }
})

const state = reactive({ path: '' })
const linking = ref(false)

async function link() {
  linking.value = true
  try {
    await $fetch(`${base.value}/gitlab`, { method: 'PUT', body: state })
    await Promise.all([refreshLink(), refreshItems()])
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  linking.value = false
}

async function unlink() {
  await $fetch(`${base.value}/gitlab`, { method: 'DELETE' })
  await Promise.all([refreshLink(), refreshItems()])
}

const kindLabels: Record<GitlabItemKind, string> = {
  issue: 'Issue',
  merge_request: 'Merge request',
  pipeline: 'Pipeline',
  tag: 'Tag',
  release: 'Release'
}
const kindItems = gitlabItemKinds.map(value => ({ label: kindLabels[value], value }))

const stateColors: Record<string, 'success' | 'error' | 'warning' | 'info' | 'neutral'> = {
  opened: 'info', merged: 'success', closed: 'neutral', success: 'success', failed: 'error', running: 'warning', pending: 'warning', canceled: 'neutral', deleted: 'neutral'
}

const UBadge = resolveComponent('UBadge')
const ULink = resolveComponent('ULink')

function externalRef(item: Item) {
  return { issue: `#${item.externalId}`, merge_request: `!${item.externalId}`, pipeline: `#${item.externalId}`, tag: item.externalId, release: item.externalId }[item.kind]
}

const columns = computed<TableColumn<Item>[]>(() => [
  { accessorKey: 'kind', header: 'Type', cell: ({ row }) => kindLabels[row.original.kind] },
  { id: 'ref', header: 'Ref', cell: ({ row }) => h(ULink, { to: row.original.url, target: '_blank', class: 'text-muted' }, () => externalRef(row.original)) },
  { accessorKey: 'title', header: 'Title', cell: ({ row }) => h('span', { class: 'text-highlighted font-medium' }, row.original.title) },
  { accessorKey: 'state', header: 'State', cell: ({ row }) => h(UBadge, { variant: 'subtle', color: stateColors[row.original.state] ?? 'neutral' }, () => row.original.state) },
  { id: 'branch', header: 'Branch / tag', cell: ({ row }) => row.original.ref ?? null },
  { id: 'task', header: 'Task', cell: ({ row }) => props.tasks.find(t => t.id === row.original.taskId)?.ref ?? null },
  { accessorKey: 'updatedAt', header: 'Updated', cell: ({ row }) => new Date(row.original.updatedAt).toLocaleString() }
])
</script>

<template>
  <div class="space-y-4">
    <UPageCard
      v-if="!linkData?.link"
      variant="subtle"
      title="GitLab"
      description="Link this project to a GitLab project to follow its issues, merge requests, pipelines, tags and releases. Read only."
    >
      <UForm
        v-if="canManage"
        :schema="linkGitlabSchema"
        :state="state"
        class="flex flex-wrap items-end gap-4"
        @submit="link"
      >
        <UFormField label="GitLab project path" name="path">
          <UInput v-model="state.path" placeholder="group/project" class="w-72" />
        </UFormField>
        <UButton
          type="submit"
          label="Link"
          color="neutral"
          :loading="linking"
        />
      </UForm>
      <p v-else class="text-sm text-muted">
        An admin can link this project to GitLab.
      </p>
    </UPageCard>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-1.5">
        <p class="text-sm text-muted">
          Linked to <ULink :to="linkData.link.webUrl" target="_blank" class="text-highlighted">{{ linkData.link.path }}</ULink>
          · {{ linkData.link.lastSyncedAt ? `synced ${new Date(linkData.link.lastSyncedAt).toLocaleString()}` : 'never synced' }}
        </p>
        <div class="flex items-center gap-1.5">
          <USelect
            v-model="kind"
            :items="kindItems"
            placeholder="All types"
            class="min-w-36"
          />
          <UButton
            v-if="canManage"
            label="Unlink"
            color="error"
            variant="ghost"
            @click="unlink"
          />
        </div>
      </div>

      <UTable
        :data="items"
        :columns="columns"
        :loading="status === 'pending'"
        class="shrink-0"
        :ui="{
          base: 'table-fixed border-separate border-spacing-0',
          thead: '[&>tr]:bg-elevated/50 [&>tr]:after:content-none',
          tbody: '[&>tr]:last:[&>td]:border-b-0',
          th: 'py-2 first:rounded-l-lg last:rounded-r-lg border-y border-default first:border-l last:border-r',
          td: 'border-b border-default',
          separator: 'h-0'
        }"
      />
    </template>
  </div>
</template>
