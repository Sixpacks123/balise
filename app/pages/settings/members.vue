<script setup lang="ts">
const { current, refresh: refreshWorkspaces } = useWorkspaces()
const workspaceId = computed(() => current.value?.id)

const { data: members, refresh } = useFetch(() => `/api/workspaces/${workspaceId.value}/members`, {
  default: () => [],
  immediate: !!workspaceId.value,
  watch: [workspaceId]
})

useActivityEvents((event) => {
  if (event.entityType === 'member') {
    refresh()
    refreshWorkspaces()
  }
})

const canManage = computed(() => current.value?.role === 'owner' || current.value?.role === 'admin')
const addOpen = ref(false)
const q = ref('')

const filteredMembers = computed(() => {
  const search = q.value.toLowerCase()
  return members.value.filter(member => member.name.toLowerCase().includes(search) || member.email.toLowerCase().includes(search))
})
</script>

<template>
  <div v-if="workspaceId">
    <UPageCard
      title="Members"
      description="People who can access this workspace."
      variant="naked"
      orientation="horizontal"
      class="mb-4"
    >
      <UButton
        v-if="canManage"
        label="Add member"
        color="neutral"
        class="w-fit lg:ms-auto"
        @click="addOpen = true"
      />
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch', header: 'p-4 mb-0 border-b border-default' }">
      <template #header>
        <UInput
          v-model="q"
          icon="i-lucide-search"
          placeholder="Search members"
          class="w-full"
        />
      </template>

      <SettingsMembersList
        :workspace-id="workspaceId"
        :members="filteredMembers"
        :can-manage="canManage"
        @changed="refresh"
      />
    </UPageCard>

    <SettingsAddMemberModal v-model:open="addOpen" :workspace-id="workspaceId" @added="refresh" />
  </div>
</template>
