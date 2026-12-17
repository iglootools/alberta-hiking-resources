<script setup lang="ts">
/*
 * The weather stations block of a weather page, which
 * `mise run build-avalanche-stations` writes: one row per station, linking to
 * Avalanche Canada's map at it, to see what is around it, and to its own page,
 * to read its measurements hour by hour. The elevation is shown because it is
 * what tells two stations of one area apart, Bosworth Lower from Upper, and a
 * reader picks the one nearest the height they are going to.
 */
defineProps<{
  stations: Array<{
    name: string
    elevation?: number
    operator: string
    map: string
    measurements: string
  }>
}>()
</script>

<template>
  <ul class="grid gap-x-6 gap-y-2 rounded-lg border border-default bg-default p-4 sm:grid-cols-2">
    <li
      v-for="station in stations"
      :key="station.measurements"
      class="flex items-center justify-between gap-3"
    >
      <span
        class="text-sm"
        :title="`Run by ${station.operator}`"
      >
        <span class="font-medium text-highlighted">{{ station.name }}</span>
        <span
          v-if="station.elevation !== undefined"
          class="text-muted"
        > · {{ station.elevation.toLocaleString('en-CA') }} m</span>
      </span>
      <span class="flex shrink-0 gap-1.5">
        <UButton
          :to="station.map"
          target="_blank"
          icon="i-lucide-map"
          label="Map"
          :aria-label="`${station.name} on Avalanche Canada's map`"
          color="neutral"
          variant="soft"
          size="xs"
        />
        <UButton
          :to="station.measurements"
          target="_blank"
          icon="i-lucide-chart-line"
          label="Measurements"
          :aria-label="`${station.name}'s measurements`"
          color="neutral"
          variant="soft"
          size="xs"
        />
      </span>
    </li>
  </ul>
</template>
