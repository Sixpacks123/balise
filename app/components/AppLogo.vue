<script setup lang="ts">
const props = defineProps<{ symbol?: boolean }>()

const name = computed(() => props.symbol ? 'balise-symbol' : 'balise-logo-horizontal')
</script>

<template>
  <span class="inline-flex shrink-0">
    <img :src="`/brand/${name}.svg`" alt="Balise" class="h-full w-auto dark:hidden">
    <img :src="`/brand/${name}-dark.svg`" alt="Balise" class="hidden h-full w-auto dark:block">
  </span>
</template>
