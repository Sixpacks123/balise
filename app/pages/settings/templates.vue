<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

const { current } = useWorkspaces()
const { canManage } = usePermissions()
const { templates: taskTemplates, remove: removeTask, addDefaults } = useTaskTemplates()
const { templates: projectTemplates, remove: removeProject } = useProjectTemplates()
const { labels } = useLabels()
const { run } = useToastAction()
const { t, locale } = useI18n()

const taskOpen = ref(false)
const editingTask = ref<TaskTemplateItem>()
const projectOpen = ref(false)
const editingProject = ref<ProjectTemplateItem>()

function openTask(template?: TaskTemplateItem) {
  editingTask.value = template
  taskOpen.value = true
}

function openProject(template: ProjectTemplateItem) {
  editingProject.value = template
  projectOpen.value = true
}

function labelNames(template: TaskTemplateItem) {
  return template.labelIds.map(id => labels.value.find(label => label.id === id)?.name).filter(Boolean).join(', ')
}

function taskActions(template: TaskTemplateItem): DropdownMenuItem[] {
  return [
    { label: t('common.edit'), icon: 'i-lucide-pencil', onSelect: () => openTask(template) },
    { label: t('common.delete'), icon: 'i-lucide-trash', color: 'error', onSelect: () => run(() => removeTask(template.id)) }
  ]
}

function projectActions(template: ProjectTemplateItem): DropdownMenuItem[] {
  return [
    { label: t('common.edit'), icon: 'i-lucide-pencil', onSelect: () => openProject(template) },
    { label: t('common.delete'), icon: 'i-lucide-trash', color: 'error', onSelect: () => run(() => removeProject(template.id)) }
  ]
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      :title="t('settings.templates.task.title')"
      :description="t('settings.templates.task.description')"
      variant="naked"
      orientation="horizontal"
    >
      <div v-if="canManage" class="flex flex-wrap gap-2 lg:ms-auto">
        <UButton
          :label="t('settings.templates.task.addDefaults')"
          icon="i-lucide-list-restart"
          color="neutral"
          variant="outline"
          @click="run(() => addDefaults(locale))"
        />
        <UButton :label="t('settings.templates.task.create')" icon="i-lucide-plus" @click="openTask()" />
      </div>
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!taskTemplates.length" class="p-4 text-sm text-muted">
        {{ t('settings.templates.task.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="template in taskTemplates" :key="template.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate">
              {{ template.name }}
            </p>
            <p class="text-muted truncate">
              {{ t('settings.templates.task.summary', { prefix: template.titlePrefix.trim() || '—', count: template.subtasks.length }) }}
              <template v-if="template.labelIds.length">
                · {{ labelNames(template) }}
              </template>
            </p>
          </div>
          <UDropdownMenu v-if="canManage" :items="taskActions(template)">
            <UButton
              icon="i-lucide-ellipsis-vertical"
              color="neutral"
              variant="ghost"
              :aria-label="t('settings.templates.actions')"
            />
          </UDropdownMenu>
        </li>
      </ul>
    </UPageCard>

    <template v-if="canManage">
      <UPageCard
        :title="t('settings.templates.project.title')"
        :description="t('settings.templates.project.description')"
        variant="naked"
      />

      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
        <p v-if="!projectTemplates.length" class="p-4 text-sm text-muted">
          {{ t('settings.templates.project.empty') }}
        </p>
        <ul v-else role="list" class="divide-y divide-default">
          <li v-for="template in projectTemplates" :key="template.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
            <div class="text-sm min-w-0">
              <p class="text-highlighted font-medium truncate">
                {{ template.name }}
              </p>
              <p v-if="template.description" class="text-muted truncate">
                {{ template.description }}
              </p>
              <p class="text-dimmed text-xs truncate">
                {{ t('settings.templates.project.summary', { milestones: template.milestones.length, tasks: template.taskCount }) }}
              </p>
            </div>
            <UDropdownMenu :items="projectActions(template)">
              <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                :aria-label="t('settings.templates.actions')"
              />
            </UDropdownMenu>
          </li>
        </ul>
      </UPageCard>
    </template>

    <SettingsTaskTemplateModal v-model:open="taskOpen" :template="editingTask" />
    <SettingsProjectTemplateModal v-if="editingProject" v-model:open="projectOpen" :template="editingProject" />
  </div>
</template>
