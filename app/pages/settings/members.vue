<script setup lang="ts">
const { t } = useI18n()
const { current } = useWorkspaces()
const { members } = useMembers()
const { canManage } = usePermissions()
const addOpen = ref(false)
const q = ref('')

const filteredMembers = computed(() => {
  const search = q.value.toLowerCase()
  return members.value.filter(member => member.name.toLowerCase().includes(search) || member.email.toLowerCase().includes(search))
})
</script>

<template>
  <div v-if="current">
    <UPageCard
      :title="t('settings.nav.members')"
      :description="t('settings.members.description')"
      variant="naked"
      orientation="horizontal"
      class="mb-4"
    >
      <UButton
        v-if="canManage"
        :label="t('settings.members.add')"
        icon="i-lucide-user-plus"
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
          :placeholder="t('settings.members.search')"
          class="w-full"
        />
      </template>

      <SettingsMembersList
        :members="filteredMembers"
        :can-manage="canManage"
      />
    </UPageCard>

    <SettingsInvitationsList v-if="canManage" class="mt-8" />

    <SettingsAddMemberModal v-model:open="addOpen" />
  </div>
</template>
