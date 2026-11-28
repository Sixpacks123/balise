<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import { gitlabItemKinds, linkGitlabSchema, type GitlabItemKind } from '#shared/schemas/gitlab'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, tasks: TaskItem[] }>()

const toast = useToast()
const { t, locale } = useI18n()
const { canManage } = usePermissions()

const kind = ref<GitlabItemKind>()
const { link, items, status, connect, disconnect } = useProjectGitlab(() => props.project.id, kind)

type Item = GitlabItem

const state = reactive({ path: '' })
const linking = ref(false)

async function onLink() {
  linking.value = true
  try {
    await connect(state)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  linking.value = false
}

const kindLabel = (value: GitlabItemKind) => t(`gitlab.kinds.${value}`)
const kindItems = computed(() => gitlabItemKinds.map(value => ({ label: kindLabel(value), value })))

const stateColors: Record<string, 'success' | 'error' | 'warning' | 'info' | 'neutral'> = {
  opened: 'info', merged: 'success', closed: 'neutral', success: 'success', failed: 'error', running: 'warning', pending: 'warning', canceled: 'neutral', deleted: 'neutral'
}

const UBadge = resolveComponent('UBadge')
const ULink = resolveComponent('ULink')

function externalRef(item: Item) {
  return { issue: `#${item.externalId}`, merge_request: `!${item.externalId}`, pipeline: `#${item.externalId}`, tag: item.externalId, release: item.externalId }[item.kind]
}

const columns = computed<TableColumn<Item>[]>(() => [
  { accessorKey: 'kind', header: t('gitlab.columns.type'), cell: ({ row }) => kindLabel(row.original.kind) },
  { id: 'ref', header: t('gitlab.columns.ref'), cell: ({ row }) => h(ULink, { to: row.original.url, target: '_blank', class: 'text-muted' }, () => externalRef(row.original)) },
  { accessorKey: 'title', header: t('gitlab.columns.title'), cell: ({ row }) => h('span', { class: 'text-highlighted font-medium' }, row.original.title) },
  { accessorKey: 'state', header: t('gitlab.columns.state'), cell: ({ row }) => h(UBadge, { variant: 'subtle', color: stateColors[row.original.state] ?? 'neutral' }, () => row.original.state) },
  { id: 'branch', header: t('gitlab.columns.branch'), cell: ({ row }) => row.original.ref ?? null },
  { id: 'task', header: t('gitlab.columns.task'), cell: ({ row }) => props.tasks.find(task => task.id === row.original.taskId)?.ref ?? null },
  { accessorKey: 'updatedAt', header: t('gitlab.columns.updated'), cell: ({ row }) => new Date(row.original.updatedAt).toLocaleString(locale.value) }
])
</script>

<template>
  <div class="space-y-4">
    <UPageCard
      v-if="!link"
      variant="subtle"
      title="GitLab"
      :description="t('gitlab.description')"
    >
      <UForm
        v-if="canManage"
        :schema="linkGitlabSchema"
        :state="state"
        class="flex flex-wrap items-end gap-4"
        @submit="onLink"
      >
        <UFormField :label="t('gitlab.path')" name="path">
          <UInput v-model="state.path" placeholder="group/project" class="w-72" />
        </UFormField>
        <UButton
          type="submit"
          :label="t('gitlab.link')"
          color="neutral"
          :loading="linking"
        />
      </UForm>
      <p v-else class="text-sm text-muted">
        {{ t('gitlab.askAdmin') }}
      </p>
    </UPageCard>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-1.5">
        <p class="text-sm text-muted">
          <i18n-t keypath="gitlab.linkedTo" scope="global">
            <template #path>
              <ULink :to="link.webUrl" target="_blank" class="text-highlighted">{{ link.path }}</ULink>
            </template>
          </i18n-t>
          · {{ link.lastSyncedAt ? t('gitlab.synced', { date: new Date(link.lastSyncedAt).toLocaleString(locale) }) : t('gitlab.neverSynced') }}
        </p>
        <div class="flex items-center gap-1.5">
          <USelect
            v-model="kind"
            :items="kindItems"
            :placeholder="t('gitlab.allTypes')"
            class="min-w-36"
          />
          <UButton
            v-if="canManage"
            :label="t('gitlab.unlink')"
            color="error"
            variant="ghost"
            @click="disconnect"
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
