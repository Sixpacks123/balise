<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { addMemberSchema, roles, type AddMemberInput } from '#shared/schemas/workspaces'

const open = defineModel<boolean>('open', { default: false })

const { invite } = useInvitations()
const { isOwner } = usePermissions()
const toast = useToast()
const { t } = useI18n()
const { defaultInviteRole } = useInstance()
const state = reactive<AddMemberInput>({ email: '', role: defaultInviteRole.value, projectIds: [] })
const { projects } = useProjects()
const projectItems = computed(() => projects.value.map(project => ({ label: `${project.key} · ${project.name}`, value: project.id })))
const roleItems = computed(() => roles.filter(role => role !== 'owner' || isOwner.value).map(role => ({ label: t(`roles.${role}`), value: role })))
const link = ref<{ url: string, emailSent: boolean }>()

watch(open, (value) => {
  if (value) {
    link.value = undefined
    state.role = defaultInviteRole.value
  }
})

async function onSubmit(event: FormSubmitEvent<AddMemberInput>) {
  try {
    const result = await invite({ ...event.data, projectIds: event.data.role === 'guest' ? event.data.projectIds : [] })
    state.email = ''
    if (result.invited) {
      link.value = { url: result.url, emailSent: result.emailSent }
    } else {
      toast.add({ title: t('settings.members.added', { name: result.member.name }), color: 'success' })
      open.value = false
    }
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('settings.members.add')" :description="t('settings.members.addDescription')">
    <template #body>
      <UAlert
        v-if="link"
        color="success"
        variant="subtle"
        :title="link.emailSent ? t('settings.members.invitationSent') : t('settings.members.invitationCreated')"
        :description="link.emailSent ? t('settings.members.shareLink') : t('settings.members.shareLinkNoEmail')"
      >
        <template #actions>
          <p class="font-mono text-xs break-all select-all">
            {{ link.url }}
          </p>
        </template>
      </UAlert>
      <UForm
        v-else
        :schema="addMemberSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.email')" name="email">
          <UInput
            v-model="state.email"
            type="email"
            class="w-full"
            autofocus
          />
        </UFormField>
        <UFormField :label="t('settings.members.role')" name="role">
          <USelect v-model="state.role" :items="roleItems" class="w-full" />
        </UFormField>
        <UFormField
          v-if="state.role === 'guest'"
          :label="t('nav.projects')"
          name="projectIds"
          :description="t('settings.members.guestProjects')"
        >
          <USelectMenu
            v-model="state.projectIds"
            :items="projectItems"
            value-key="value"
            multiple
            :placeholder="t('settings.members.chooseProjects')"
            class="w-full"
          />
        </UFormField>
        <UButton type="submit" :label="t('common.add')" />
      </UForm>
    </template>
  </UModal>
</template>
