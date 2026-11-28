<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <FluentSelect ref="select" :model-value="modelValue" :options="options"
      @update:model-value="$emit('update:modelValue', $event)" @change="choose" />
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { FluentSelect } from 'vue-fluent-widgets'
import { addIcon } from '@iconify/vue'
import chevron from '../assets/select-chevron.json'

// FluentSelect uses the widget library's Iconify registry for its arrow.
addIcon('fluent:chevron-down-16-regular', chevron)
defineProps({ label: String, modelValue: String, options: Array })
const emit = defineEmits(['update:modelValue', 'change'])
const select = ref(null), id = useId()
let button
function choose(value) { emit('change', value); button?.focus() }
function menuKeys(e) {
  if (!button?.isConnected) return
  const open = button.classList.contains('open')
  if (e.target !== button && !(open && e.target.closest?.('.fluent-select-dropdown'))) return
  if (e.key === 'Escape' && open) {
    e.preventDefault(); button.click(); button.focus(); return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
  e.preventDefault()
  if (!open) button.click()
  nextTick(() => {
    const items = [...document.querySelectorAll('.fluent-select-dropdown:not(.dropdown-leave-active) .select-option')]
    if (!items.length) return
    const current = items.indexOf(document.activeElement)
    const index = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
      : current < 0 ? Math.max(0, items.findIndex(item => item.classList.contains('selected')))
      : (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[index].focus()
  })
}
onMounted(() => {
  button = select.value.$el.querySelector('button')
  button.id = id
  document.addEventListener('keydown', menuKeys)
})
onBeforeUnmount(() => document.removeEventListener('keydown', menuKeys))
</script>
