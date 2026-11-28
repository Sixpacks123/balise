<script setup lang="ts">
import { roles, type Role } from '#shared/schemas/workspaces'

const props = defineProps<{
  members: MemberItem[]
  canManage: boolean
}>()

const { changeRole: updateRole, remove: removeMember, refresh } = useMembers()
const { isOwner } = usePermissions()
const { user } = useUserSession()
const roleItems = computed(() => roles.filter(role => role !== 'owner' || isOwner.value))

function canChange(member: MemberItem) {
  return isOwner.value || member.role !== 'owner'
}
const toast = useToast()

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
        <UAvatar :alt="member.name" size="md" />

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
        <USelect
          :model-value="member.role"
          :items="roleItems"
          :disabled="!props.canManage || !canChange(member)"
          color="neutral"
          :ui="{ value: 'capitalize', item: 'capitalize' }"
          @update:model-value="role => changeRole(member.userId, role as Role)"
        />

        <UButton
          v-if="member.userId === user?.id"
          label="Leave"
          color="neutral"
          variant="ghost"
          @click="remove(member.userId)"
        />
        <UButton
          v-else-if="props.canManage && canChange(member)"
          icon="i-lucide-user-minus"
          color="neutral"
          variant="ghost"
          aria-label="Remove member"
          @click="remove(member.userId)"
        />
      </div>
    </li>
  </ul>
</template>
