<script setup lang="ts">
import { roles, type Role } from '#shared/schemas/workspaces'

const props = defineProps<{
  members: MemberItem[]
  canManage: boolean
}>()

const { changeRole: updateRole, setProjects: updateProjects, remove: removeMember, refresh } = useMembers()
const { projects } = useProjects()
const projectItems = computed(() => projects.value.map(project => ({ label: `${project.key} · ${project.name}`, value: project.id })))
const { isOwner } = usePermissions()
const { user } = useUserSession()
const roleIcons: Record<Role, string> = {
  owner: 'i-lucide-crown',
  admin: 'i-lucide-shield',
  member: 'i-lucide-user',
  guest: 'i-lucide-user-round-search',
  viewer: 'i-lucide-eye'
}
const roleItems = computed(() => roles.filter(role => role !== 'owner' || isOwner.value).map(role => ({ label: t(`roles.${role}`), icon: roleIcons[role], value: role })))

function canChange(member: MemberItem) {
  return isOwner.value || member.role !== 'owner'
}
const toast = useToast()
const { t } = useI18n()

async function run(request: () => Promise<unknown>) {
  try {
    await request()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
    await refresh()
  }
}

function changeRole(userId: string, role: Role) {
  return run(() => updateRole(userId, role))
}

function setProjects(userId: string, projectIds: string[]) {
  return run(() => updateProjects(userId, projectIds))
}

function remove(userId: string) {
  return run(() => removeMember(userId))
}
</script>

<template>
  <ul role="list" class="divide-y divide-default">
    <li
      v-for="member in members"
      :key="member.userId"
      class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6"
    >
      <div class="flex items-center gap-3 min-w-0">
        <UAvatar :alt="member.name" :color="avatarColor(member.name)" size="md" />

        <div class="text-sm min-w-0">
          <p class="text-highlighted font-medium truncate">
            {{ member.name }}
          </p>
          <p class="text-muted truncate">
            {{ member.email }}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-3">
        <USelectMenu
          v-if="member.role === 'guest'"
          :model-value="member.projectIds"
          :items="projectItems"
          value-key="value"
          multiple
          :placeholder="t('settings.members.noProject')"
          :disabled="!props.canManage"
          color="neutral"
          class="w-48"
          :aria-label="t('settings.members.guestProjectsLabel')"
          @update:model-value="projectIds => setProjects(member.userId, projectIds)"
        />
        <USelect
          :model-value="member.role"
          :items="roleItems"
          :icon="roleIcons[member.role]"
          :disabled="!props.canManage || !canChange(member)"
          color="neutral"
          :ui="{ value: 'capitalize', item: 'capitalize' }"
          @update:model-value="role => changeRole(member.userId, role as Role)"
        />

        <UButton
          v-if="member.userId === user?.id"
          :label="t('settings.members.leave')"
          icon="i-lucide-log-out"
          color="neutral"
          variant="ghost"
          @click="remove(member.userId)"
        />
        <UButton
          v-else-if="props.canManage && canChange(member)"
          icon="i-lucide-user-minus"
          color="neutral"
          variant="ghost"
          :aria-label="t('settings.members.remove')"
          @click="remove(member.userId)"
        />
      </div>
    </li>
  </ul>
</template>
