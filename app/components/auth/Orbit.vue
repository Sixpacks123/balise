<script setup lang="ts">
const { t } = useI18n()

const rings = computed(() => [
  { radius: 150, words: t('auth.orbit.inner').repeat(2), duration: 60, reverse: false, size: 12 },
  { radius: 205, words: t('auth.orbit.middle').repeat(2), duration: 90, reverse: true, size: 12 },
  { radius: 260, words: t('auth.orbit.outer'), duration: 120, reverse: false, size: 11 }
])

function circle(radius: number) {
  return `M 300 ${300 - radius} a ${radius} ${radius} 0 1 1 0 ${radius * 2} a ${radius} ${radius} 0 1 1 0 ${-radius * 2}`
}
</script>

<template>
  <svg viewBox="0 0 600 600" aria-hidden="true">
    <defs>
      <linearGradient
        id="orbit-ink"
        x1="0"
        y1="0"
        x2="1"
        y2="1"
      >
        <stop offset="0%" stop-color="#00DC82" />
        <stop offset="50%" stop-color="#22d3ee" />
        <stop offset="100%" stop-color="#c084fc" />
      </linearGradient>
      <path
        v-for="ring in rings"
        :id="`orbit-${ring.radius}`"
        :key="ring.radius"
        :d="circle(ring.radius)"
      />
    </defs>
    <g
      v-for="ring in rings"
      :key="ring.radius"
      class="origin-center animate-spin [transform-box:view-box] motion-reduce:animate-none"
      :style="{ animationDuration: `${ring.duration}s`, animationDirection: ring.reverse ? 'reverse' : 'normal' }"
    >
      <circle
        cx="300"
        cy="300"
        :r="ring.radius - ring.size"
        fill="none"
        stroke="url(#orbit-ink)"
        stroke-opacity="0.15"
      />
      <circle
        cx="300"
        :cy="300 - ring.radius + ring.size"
        r="3"
        fill="url(#orbit-ink)"
      />
      <text :font-size="ring.size" fill="url(#orbit-ink)" letter-spacing="2">
        <textPath :href="`#orbit-${ring.radius}`" :textLength="2 * Math.PI * ring.radius - 4" lengthAdjust="spacing">
          {{ ring.words }}
        </textPath>
      </text>
    </g>
  </svg>
</template>
