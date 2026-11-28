<script setup lang="ts">
import { projectRoles } from '#shared/schemas/projects'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const { t } = useI18n()
const toast = useToast()
const { canManage } = usePermissions()
const { update } = useProjects()
const { members: workspaceMembers } = useMembers()
const { members, set, remove } = useProjectMembers(() => props.project.id)

const roleItems = computed(() => projectRoles.map(value => ({ label: t(`roles.${value}`), value })))
const candidates = computed(() => workspaceMembers.value
  .filter(member => (member.role === 'member' || member.role === 'viewer') && !members.value.some(row => row.userId === member.userId))
  .map(member => ({ label: member.name, description: t(`roles.${member.role}`), value: member.userId })))

const newMember = ref<string>()
const newRole = ref<typeof projectRoles[number]>('member')

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function setPrivate(value: boolean) {
  return run(() => update(props.project.id, { isPrivate: value }))
}

async function add() {
  const userId = newMember.value
  if (!userId) return
  await run(() => set(userId, { role: newRole.value }))
  newMember.value = undefined
}
</script>

<template>
  <UEmpty v-if="!canManage" icon="i-lucide-lock" :title="t('projectSettings.forbidden')" />
  <div v-else class="flex flex-col gap-6 w-full lg:max-w-3xl mx-auto">
    <UPageCard
      :title="t('projectSettings.private.title')"
      :description="t('projectSettings.private.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <USwitch
        :model-value="project.isPrivate"
        :label="t('projectSettings.private.label')"
        class="lg:ms-auto"
        @update:model-value="setPrivate"
      />
    </UPageCard>

    <div>
      <UPageCard
        :title="t('projectSettings.members.title')"
        :description="t('projectSettings.members.description')"
        variant="naked"
        class="mb-4"
      />
      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch', header: 'p-4 mb-0 border-b border-default' }">
        <template #header>
          <div class="flex flex-wrap gap-2">
            <USelectMenu
              v-model="newMember"
              :items="candidates"
              value-key="value"
              :placeholder="t('projectSettings.members.pick')"
              class="flex-1 min-w-48"
            />
            <USelect v-model="newRole" :items="roleItems" class="w-32" />
            <UButton :label="t('projectSettings.members.add')" :disabled="!newMember" @click="add" />
          </div>
        </template>

        <p v-if="!members.length" class="p-4 text-sm text-muted">
          {{ t('projectSettings.members.empty') }}
        </p>
        <ul v-else role="list" class="divide-y divide-default">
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
            <div class="flex items-center gap-2">
              <USelect
                :model-value="member.role"
                :items="roleItems"
                class="w-32"
                @update:model-value="role => run(() => set(member.userId, { role }))"
              />
              <UButton
                icon="i-lucide-x"
                color="neutral"
                variant="ghost"
                :aria-label="t('projectSettings.members.remove')"
                @click="run(() => remove(member.userId))"
              />
            </div>
          </li>
        </ul>
      </UPageCard>
    </div>
  </div>
</template>
