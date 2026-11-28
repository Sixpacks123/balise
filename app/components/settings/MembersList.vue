<script setup lang="ts">
import { roles } from '#shared/schemas/workspaces'

type Role = typeof roles[number]

const props = defineProps<{
  workspaceId: string
  members: { userId: string, name: string, email: string, role: Role }[]
  canManage: boolean
}>()
const emit = defineEmits<{ changed: [] }>()

const toast = useToast()

async function run(request: () => Promise<unknown>) {
  try {
    await request()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  emit('changed')
}

function changeRole(userId: string, role: Role) {
  return run(() => $fetch(`/api/workspaces/${props.workspaceId}/members/${userId}`, { method: 'PATCH', body: { role } }))
}

function remove(userId: string) {
  return run(() => $fetch(`/api/workspaces/${props.workspaceId}/members/${userId}`, { method: 'DELETE' }))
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
          :items="[...roles]"
          :disabled="!canManage"
          color="neutral"
          :ui="{ value: 'capitalize', item: 'capitalize' }"
          @update:model-value="role => changeRole(member.userId, role as Role)"
        />

        <UButton
          v-if="canManage"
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
