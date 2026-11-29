<script setup lang="ts">
import { hasModule, projectRoles, type ProjectKind, type ReleaseNoteSection } from '#shared/schemas/projects'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const { t } = useI18n()
const toast = useToast()
const { run } = useToastAction()
const { canManage } = usePermissions()
const { current } = useWorkspaces()
/** Templates belong to the workspace: a project admin who is not a workspace admin cannot make one. */
const canMakeTemplate = computed(() => current.value?.role === 'admin' || current.value?.role === 'owner')
const templateOpen = ref(false)
const { update } = useProjects()
const { members: workspaceMembers } = useMembers()
const { members, set, remove } = useProjectMembers(() => props.project.id)
const { labels } = useLabels()

const labelItems = computed(() => labels.value.map(label => ({ label: label.name, value: label.id })))
const sections = ref<Partial<ReleaseNoteSection>[]>([])
watch(() => props.project.releaseNoteSections, (value) => {
  sections.value = value.map(section => ({ ...section }))
}, { immediate: true })

function saveSections() {
  const complete = sections.value.filter((s): s is ReleaseNoteSection => !!s.labelId && !!s.title?.trim())
  return run(async () => {
    await update(props.project.id, { releaseNoteSections: complete })
    toast.add({ title: t('projectSettings.sections.saved'), color: 'success' })
  })
}

const roleItems = computed(() => projectRoles.map(value => ({ label: t(`roles.${value}`), value })))
const candidates = computed(() => workspaceMembers.value
  .filter(member => !member.agent && (member.role === 'member' || member.role === 'viewer') && !members.value.some(row => row.userId === member.userId))
  .map(member => ({ label: member.name, description: t(`roles.${member.role}`), value: member.userId })))

const newMember = ref<string>()
const newRole = ref<typeof projectRoles[number]>('member')

function setKind(kind: ProjectKind) {
  return run(() => update(props.project.id, { kind }))
}

const leadItems = computed(() => workspaceMembers.value
  .filter(member => !member.agent && member.role !== 'guest')
  .map(member => ({ label: member.name, description: member.email, value: member.userId })))

function setLead(leadId: string | null) {
  return run(() => update(props.project.id, { leadId }))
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
      :title="t('projectSettings.kind.title')"
      :description="t('projectSettings.kind.description')"
      variant="subtle"
    >
      <ProjectsKindField :model-value="project.kind" label="" @update:model-value="setKind" />
    </UPageCard>

    <UPageCard
      :title="t('projectSettings.lead.title')"
      :description="t('projectSettings.lead.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <USelectMenu
        :model-value="project.leadId"
        :items="leadItems"
        value-key="value"
        :placeholder="t('projectSettings.lead.none')"
        clear
        class="w-full lg:w-64 lg:ms-auto"
        @update:model-value="setLead"
      />
    </UPageCard>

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

    <IntakeFormSettings :project-id="project.id" />

    <UPageCard
      v-if="canMakeTemplate"
      :title="t('projectSettings.template.title')"
      :description="t('projectSettings.template.description')"
      variant="subtle"
      orientation="horizontal"
    >
      <UButton
        :label="t('projectSettings.template.create')"
        icon="i-lucide-layout-template"
        color="neutral"
        variant="outline"
        class="w-fit lg:ms-auto"
        @click="templateOpen = true"
      />
      <SettingsProjectTemplateModal v-model:open="templateOpen" :project="project" />
    </UPageCard>

    <UPageCard
      v-if="hasModule(project, 'releases')"
      :title="t('projectSettings.sections.title')"
      :description="t('projectSettings.sections.description')"
      variant="subtle"
    >
      <div v-for="(section, index) in sections" :key="index" class="flex flex-wrap gap-2">
        <USelect
          v-model="section.labelId"
          :items="labelItems"
          :placeholder="t('projectSettings.sections.label')"
          class="w-48"
        />
        <UInput
          v-model="section.title"
          :placeholder="t('projectSettings.sections.name')"
          :maxlength="60"
          class="flex-1 min-w-40"
        />
        <UButton
          icon="i-lucide-x"
          color="neutral"
          variant="ghost"
          :aria-label="t('projectSettings.sections.remove')"
          @click="sections.splice(index, 1)"
        />
      </div>
      <div class="flex gap-2">
        <UButton
          :label="t('projectSettings.sections.add')"
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          :disabled="sections.length >= 20"
          @click="sections.push({ title: '' })"
        />
        <UButton :label="t('projectSettings.sections.save')" @click="saveSections" />
      </div>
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
