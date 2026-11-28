<script setup lang="ts">
const { profile } = useProfile()
const { status, startSetup, confirmSetup, regenerateRecoveryCodes, disable } = useTwoFactor()
const toast = useToast()
const { t } = useI18n()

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
  <UPageCard :title="t('auth.twoFactor.title')" :description="t('settings.twoFactor.description')" variant="subtle">
    <UAlert
      v-if="profile?.twoFactorSetupRequired"
      color="warning"
      variant="subtle"
      :title="t('settings.twoFactor.required')"
    />

    <UAlert
      v-if="recoveryCodes.length"
      color="success"
      variant="subtle"
      :title="t('settings.twoFactor.saveCodes')"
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
        {{ t('settings.twoFactor.scan') }}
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
        <UButton
          :label="t('settings.twoFactor.enable')"
          icon="i-lucide-shield-plus"
          :disabled="code.length < 6"
          @click="onConfirm"
        />
        <UButton
          :label="t('common.cancel')"
          color="neutral"
          variant="ghost"
          @click="setup = undefined"
        />
      </div>
    </div>

    <div v-else-if="status?.enabled" class="space-y-4">
      <p class="text-sm">
        <UBadge
          :label="t('settings.twoFactor.enabled')"
          icon="i-lucide-shield-check"
          color="success"
          variant="subtle"
        /> <span class="text-muted">{{ t('settings.twoFactor.codesLeft', { count: status.recoveryCodesLeft }, status.recoveryCodesLeft) }}</span>
      </p>
      <div v-if="action" class="flex gap-2">
        <UInput v-model="code" :placeholder="t('settings.twoFactor.codePlaceholder')" autocomplete="one-time-code" />
        <UButton
          :label="action === 'disable' ? t('settings.twoFactor.disable') : t('settings.twoFactor.newCodes')"
          :color="action === 'disable' ? 'error' : 'primary'"
          :disabled="code.length < 6"
          @click="onAction"
        />
        <UButton
          :label="t('common.cancel')"
          color="neutral"
          variant="ghost"
          @click="action = undefined"
        />
      </div>
      <div v-else class="flex gap-2">
        <UButton
          :label="t('settings.twoFactor.newRecoveryCodes')"
          icon="i-lucide-key-round"
          color="neutral"
          variant="outline"
          @click="action = 'regenerate'"
        />
        <UButton
          :label="t('settings.twoFactor.disable')"
          icon="i-lucide-shield-off"
          color="error"
          variant="ghost"
          @click="action = 'disable'"
        />
      </div>
    </div>

    <UButton
      v-else
      :label="t('settings.twoFactor.setup')"
      icon="i-lucide-shield-plus"
      color="neutral"
      class="w-fit"
      @click="onStart"
    />
  </UPageCard>
</template>
