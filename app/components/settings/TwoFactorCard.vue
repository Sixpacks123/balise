<script setup lang="ts">
const { profile } = useProfile()
const { status, startSetup, confirmSetup, regenerateRecoveryCodes, disable } = useTwoFactor()
const toast = useToast()

const setup = ref<{ secret: string, qrCode: string }>()
const code = ref('')
const recoveryCodes = ref<string[]>([])
const action = ref<'disable' | 'regenerate'>()

async function run(task: () => Promise<unknown>) {
  try {
    await task()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function onStart() {
  return run(async () => {
    setup.value = await startSetup()
    code.value = ''
  })
}

function onConfirm() {
  return run(async () => {
    recoveryCodes.value = await confirmSetup(code.value)
    setup.value = undefined
    code.value = ''
  })
}

function onAction() {
  return run(async () => {
    if (action.value === 'disable') {
      await disable(code.value)
    } else {
      recoveryCodes.value = await regenerateRecoveryCodes(code.value)
    }
    action.value = undefined
    code.value = ''
  })
}
</script>

<template>
  <UPageCard title="Two-factor authentication" description="Ask for a code from an authenticator app at sign-in." variant="subtle">
    <UAlert
      v-if="profile?.twoFactorSetupRequired"
      color="warning"
      variant="subtle"
      title="Your administrator requires two-factor authentication. Set it up to continue using Balise."
    />

    <UAlert
      v-if="recoveryCodes.length"
      color="success"
      variant="subtle"
      title="Save these recovery codes now, they will not be shown again. Each one works once."
      :close="true"
      @update:open="recoveryCodes = []"
    >
      <template #description>
        <p class="font-mono text-sm grid grid-cols-2 gap-x-6 mt-2 select-all">
          <span v-for="recovery in recoveryCodes" :key="recovery">{{ recovery }}</span>
        </p>
      </template>
    </UAlert>

    <div v-if="setup" class="space-y-4">
      <p class="text-sm text-muted">
        Scan this QR code with your authenticator app, or enter the key by hand, then type the 6-digit code.
      </p>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="size-48 bg-white p-2 rounded-md" v-html="setup.qrCode" />
      <p class="font-mono text-sm break-all select-all">
        {{ setup.secret }}
      </p>
      <div class="flex gap-2">
        <UInput
          v-model="code"
          placeholder="123456"
          inputmode="numeric"
          autocomplete="one-time-code"
        />
        <UButton label="Enable" :disabled="code.length < 6" @click="onConfirm" />
        <UButton
          label="Cancel"
          color="neutral"
          variant="ghost"
          @click="setup = undefined"
        />
      </div>
    </div>

    <div v-else-if="status?.enabled" class="space-y-4">
      <p class="text-sm">
        <UBadge label="Enabled" color="success" variant="subtle" /> <span class="text-muted">{{ status.recoveryCodesLeft }} recovery code(s) left</span>
      </p>
      <div v-if="action" class="flex gap-2">
        <UInput v-model="code" placeholder="Code or recovery code" autocomplete="one-time-code" />
        <UButton
          :label="action === 'disable' ? 'Disable' : 'New codes'"
          :color="action === 'disable' ? 'error' : 'primary'"
          :disabled="code.length < 6"
          @click="onAction"
        />
        <UButton
          label="Cancel"
          color="neutral"
          variant="ghost"
          @click="action = undefined"
        />
      </div>
      <div v-else class="flex gap-2">
        <UButton
          label="New recovery codes"
          color="neutral"
          variant="outline"
          @click="action = 'regenerate'"
        />
        <UButton
          label="Disable"
          color="error"
          variant="ghost"
          @click="action = 'disable'"
        />
      </div>
    </div>

    <UButton
      v-else
      label="Set up two-factor authentication"
      color="neutral"
      class="w-fit"
      @click="onStart"
    />
  </UPageCard>
</template>
