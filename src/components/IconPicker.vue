<template>
  <div class="modal-layer" @keydown.esc.stop.prevent="emit('close')">
    <div ref="dialog" class="modal icon-picker" role="dialog" aria-modal="true" aria-labelledby="icon-picker-title" @keydown.tab="keepFocus">
      <h2 id="icon-picker-title">{{ t('iconLibrary') }}</h2>
      <input ref="searchInput" v-model="search" type="search" class="search" :aria-label="t('searchIcon')" :placeholder="t('searchIcon')" />
      <div ref="grid" class="icon-grid" :aria-busy="loading">
        <button class="custom-icon-choice" :title="t('customIcon')" @click="emit('custom')"><Icon icon="fluent:image-add-24-regular" /><span>{{ t('custom') }}</span></button>
        <button v-for="name in results.names" :key="name" :title="name" :aria-label="name" @click="emit('choose', name)"><Icon :icon="name" /></button>
      </div>
      <p v-if="loading || failed || !results.pageCount" class="picker-status" role="status">{{ t(loading ? 'iconLoading' : failed ? 'iconLoadFailed' : 'iconNoResults') }}</p>
      <div v-if="results.pageCount > 1" class="icon-pager">
        <button class="secondary-btn" :disabled="page === 1" @click="page--">{{ t('previousPage') }}</button>
        <span aria-live="polite">{{ results.page }} / {{ results.pageCount }}</span>
        <button class="secondary-btn" :disabled="page === results.pageCount" @click="page++">{{ t('nextPage') }}</button>
      </div>
      <div class="modal-actions">
        <button class="secondary-btn" @click="emit('restore')">{{ t('useSystemIcon') }}</button>
        <button class="primary-btn" @click="emit('close')">{{ t('close') }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { Icon, ensureFullIcons } from '../fluentIcons'
import { searchIconPage } from '../utils/iconSearch'

defineProps({ t: { type: Function, required: true } })
const emit = defineEmits(['choose', 'custom', 'restore', 'close'])
const dialog = ref(null)
const searchInput = ref(null)
const grid = ref(null)
const search = ref('')
const names = shallowRef([])
const page = ref(1)
const loading = ref(true)
const failed = ref(false)
const results = computed(() => searchIconPage(names.value, search.value, page.value))
const previousFocus = document.activeElement

watch(search, () => { page.value = 1 })
watch([page, search], () => { if (grid.value) grid.value.scrollTop = 0 }, { flush: 'post' })

onMounted(async () => {
  searchInput.value?.focus()
  try { names.value = await ensureFullIcons() }
  catch { failed.value = true }
  finally { loading.value = false }
})
onUnmounted(() => { if (previousFocus?.isConnected) previousFocus.focus() })

function keepFocus(event) {
  const controls = dialog.value.querySelectorAll('input, button:not(:disabled)')
  const first = controls[0], last = controls[controls.length - 1]
  if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus() }
  if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus() }
}
</script>
