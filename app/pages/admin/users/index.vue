<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createUserSchema, userStatuses, type CreateUserInput } from '#shared/schemas/admin'

const PAGE_SIZE = 25

const q = ref('')
const search = refDebounced(q, 300)
const status = ref<typeof userStatuses[number] | 'all'>('all')
const page = ref(1)
watch([search, status], () => {
  page.value = 1
})

const query = computed<AdminUserQuery>(() => ({
  q: search.value || undefined,
  status: status.value === 'all' ? undefined : status.value,
  offset: (page.value - 1) * PAGE_SIZE,
  limit: PAGE_SIZE
}))
const { users, total, create } = useAdminUsers(query)
const toast = useToast()

const statusItems = [{ label: 'All accounts', value: 'all' }, ...userStatuses.map(value => ({ label: value[0]!.toUpperCase() + value.slice(1), value }))]

const createOpen = ref(false)
const state = reactive<CreateUserInput>({ email: '', name: '' })
const created = ref<{ url: string, emailSent: boolean }>()

watch(createOpen, (open) => {
  if (open) {
    created.value = undefined
  }
})

async function onCreate(event: FormSubmitEvent<CreateUserInput>) {
  try {
    const result = await create(event.data)
    created.value = { url: result.url, emailSent: result.emailSent }
    Object.assign(state, { email: '', name: '' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div>
    <UPageCard
      title="Users"
      description="Every account on this instance."
      variant="naked"
      orientation="horizontal"
      class="mb-4"
    >
      <UButton
        label="New user"
        color="neutral"
        class="w-fit lg:ms-auto"
        @click="createOpen = true"
      />
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch', header: 'p-4 mb-0 border-b border-default' }">
      <template #header>
        <div class="flex gap-2">
          <UInput
            v-model="q"
            icon="i-lucide-search"
            placeholder="Search by name or email"
            class="flex-1"
          />
          <USelect v-model="status" :items="statusItems" class="w-40" />
        </div>
      </template>

      <p v-if="!users.length" class="p-4 text-sm text-muted">
        No account matches.
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="user in users" :key="user.id">
          <NuxtLink :to="`/admin/users/${user.id}`" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6 hover:bg-elevated/50">
            <div class="flex items-center gap-3 min-w-0">
              <UAvatar :alt="user.name" size="md" />
              <div class="text-sm min-w-0">
                <p class="text-highlighted font-medium truncate">
                  {{ user.name }}
                  <UBadge
                    v-if="user.isAdmin"
                    label="Admin"
                    variant="subtle"
                    size="sm"
                  />
                  <UBadge
                    v-if="user.disabledAt"
                    label="Disabled"
                    color="error"
                    variant="subtle"
                    size="sm"
                  />
                </p>
                <p class="text-muted truncate">
                  {{ user.email }}
                </p>
              </div>
            </div>
            <span class="text-sm text-muted shrink-0">
              {{ user.lastLoginAt ? `Last login ${new Date(user.lastLoginAt).toLocaleDateString()}` : 'Never logged in' }}
            </span>
          </NuxtLink>
        </li>
      </ul>
    </UPageCard>

    <div v-if="total > PAGE_SIZE" class="flex justify-center mt-4">
      <UPagination v-model:page="page" :total="total" :items-per-page="PAGE_SIZE" />
    </div>

    <UModal v-model:open="createOpen" title="New user" description="The person receives a link to choose a password, valid for 7 days.">
      <template #body>
        <UAlert
          v-if="created"
          color="success"
          variant="subtle"
          :title="created.emailSent ? 'Account created, email sent' : 'Account created'"
          :description="created.emailSent ? 'You can also share this link:' : 'No email was sent. Share this link with the person:'"
        >
          <template #actions>
            <p class="font-mono text-xs break-all select-all">
              {{ created.url }}
            </p>
          </template>
        </UAlert>
        <UForm
          v-else
          :schema="createUserSchema"
          :state="state"
          class="space-y-4"
          @submit="onCreate"
        >
          <UFormField label="Name" name="name">
            <UInput v-model="state.name" class="w-full" autofocus />
          </UFormField>
          <UFormField label="Email" name="email">
            <UInput v-model="state.email" type="email" class="w-full" />
          </UFormField>
          <UButton type="submit" label="Create account" />
        </UForm>
      </template>
    </UModal>
  </div>
</template>
