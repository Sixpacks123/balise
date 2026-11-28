<script setup lang="ts">
import type { TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{ workspaceId: string }>()

const { entries } = useActivity(() => props.workspaceId)
const { t } = useI18n()

function describe(entry: typeof entries.value[number]) {
  const actor = entry.actorName ?? 'Someone'
  const member = entry.memberName ?? 'a former user'
  switch (`${entry.entityType}.${entry.action}`) {
    case 'workspace.created': return `${actor} created the workspace`
    case 'workspace.renamed': return `${actor} renamed the workspace to ${entry.data.name}`
    case 'member.joined': return `${member} joined as ${entry.data.role}`
    case 'member.ownership_transferred': return `${actor} transferred ownership to ${member}`
    case 'invitation.created': return `${actor} invited ${entry.data.email} as ${entry.data.role}`
    case 'invitation.canceled': return `${actor} canceled the invitation of ${entry.data.email}`
    case 'member.added': return `${actor} added ${member} as ${entry.data.role}`
    case 'member.role_changed': return `${actor} changed ${member}'s role to ${entry.data.to}`
    case 'member.projects_changed': return `${actor} changed the projects of guest ${member}`
    case 'member.removed': return entry.actorName === entry.memberName ? `${member} left the workspace` : `${actor} removed ${member}`
    case 'project.created': return `${actor} created project ${entry.data.name}`
    case 'project.updated': return `${actor} updated project ${entry.data.key}`
    case 'task.created': return `${actor} created ${entry.data.ref} ${entry.data.title}`
    case 'task.updated': return entry.data.status ? `${actor} moved ${entry.data.ref} to ${statusMeta[entry.data.status as TaskStatus]?.label ?? entry.data.status}` : `${actor} updated ${entry.data.ref}`
    case 'task.deleted': return `${actor} deleted ${entry.data.ref} ${entry.data.title}`
    case 'comment.created': return `${actor} commented on ${entry.data.ref}`
    case 'label.created': return `${actor} created label ${entry.data.name}`
    case 'label.deleted': return `${actor} deleted label ${entry.data.name}`
    case 'milestone.created': return `${actor} created milestone ${entry.data.name}`
    case 'milestone.closed': return `${actor} closed milestone ${entry.data.name}`
    case 'cycle.created': return `${actor} created cycle ${entry.data.name}`
    case 'release.created': return `${actor} planned release ${entry.data.name}`
    case 'release.released': return `${actor} released ${entry.data.name}`
    case 'release.gitlab_published': return t('activity.gitlabPublished', { actor, name: String(entry.data.name) })
    case 'intake.created': return t('activity.intake.created', { actor, title: String(entry.data.title) })
    case 'intake.accepted': return t('activity.intake.accepted', { actor, title: String(entry.data.title) })
    case 'intake.declined': return t('activity.intake.declined', { actor, title: String(entry.data.title) })
    case 'gitlab.linked': return `${actor} linked GitLab project ${entry.data.path}`
    case 'gitlab.synced': return `GitLab sync: ${entry.data.count} update(s) from ${entry.data.path}`
    default: return `${actor} ${entry.action} ${entry.entityType}`
  }
}
</script>

<template>
  <UPageCard title="Activity" variant="subtle" :ui="{ container: 'gap-y-0' }">
    <p v-if="!entries.length" class="text-sm text-muted">
      No activity yet.
    </p>
    <ul v-else role="list" class="divide-y divide-default">
      <li v-for="entry in entries" :key="entry.id" class="flex justify-between gap-4 py-2 text-sm">
        <span class="text-highlighted">{{ describe(entry) }}</span>
        <time class="text-muted shrink-0" :datetime="String(entry.createdAt)">{{ new Date(entry.createdAt).toLocaleString() }}</time>
      </li>
    </ul>
  </UPageCard>
</template>
