<template>
  <div class="overlay-root" :class="{ dark: shown.dark, 'reduce-motion': shown.reduceMotion }" :style="rootStyle" @contextmenu.prevent>
    <div v-show="held" class="radial-stage">
      <div class="dial">
        <span class="dial-outline"></span>
        <span class="dial-inner-line"></span>
        <span v-if="activeIndex >= 0" class="dial-glow" :style="{ '--glow-angle': activeIndex * 45 + 'deg' }"></span>
        <div v-for="(item, index) in slots" :key="index" class="dial-item" :class="{ active: activeIndex === index, empty: !item?.label }" :style="{ '--slot-angle': index * 45 + 'deg' }">
          <template v-if="item?.label">
            <span class="dial-item-icon">
              <img v-if="item.iconMode === 'custom' && item.customIcon" :src="item.customIcon" :alt="item.label" />
              <img v-else-if="item.iconMode !== 'iconify' && item.systemIcon" :src="item.systemIcon" :alt="item.label" />
              <Icon v-else :icon="item.icon || 'fluent:app-generic-24-regular'" :aria-label="item.label" />
            </span>
            <Icon v-if="item.children" class="dial-chevron" icon="fluent:chevron-right-16-regular" />
          </template>
        </div>
        <div class="dial-center">
          <Icon class="dial-center-emblem" icon="fluent:compass-northwest-24-filled" />
          <span class="dial-center-label">{{ slots[activeIndex]?.label || t('dialCenter') }}</span>
        </div>
      </div>
      <div class="radial-hint">{{ t(activeIndex >= 0 ? 'releaseToLaunch' : 'moveToSelect') }}</div>
    </div>
  </div>
</template>

<script setup>
import './styles.css'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { Icon, ensureActionIcons } from './fluentIcons'
import { subscribeOverlaySettings } from './settingsPersistence'
import { createThemeVariables, DEFAULT_ACCENT } from './theme'
import { useInterfaceLanguage } from './useInterfaceLanguage'
import { directionSlotItems } from './utils/compassMode'
import { baseItems } from './utils/defaultItems'
import { setSensitiveValueProvider } from './utils/errorReporting'

const defaults = { theme: 'peach', accent: DEFAULT_ACCENT, dark: false, language: 'zh', compassSize: 560, uiScale: 100, fontFamily: 'MiSans', reduceMotion: false, items: baseItems() }
const settings = shallowRef(defaults)
const { t } = useInterfaceLanguage(() => settings.value.language, { cacheOnly: true })

// Keep the labels and targets the user saw under their pointer for the whole hold.
const held = shallowRef(null)
const shown = computed(() => held.value || settings.value)
const slots = computed(() => directionSlotItems(shown.value.items))
setSensitiveValueProvider(() => {
  const values = []
  const visit = list => {
    for (const item of list || []) {
      if (!item) continue
      for (const key of ['label', 'target', 'sourcePath', 'resolvedTarget']) {
        if (typeof item[key] === 'string') values.push(item[key])
      }
      visit(item.children)
    }
  }
  visit(settings.value.items)
  return values
})
const activeIndex = ref(-1)
const rootStyle = computed(() => {
  const { theme, accent, dark, systemAccent, fontFamily, compassSize, uiScale } = shown.value
  const color = theme === 'fluent' ? (systemAccent || '#0078d4') : theme === 'custom' ? accent : DEFAULT_ACCENT
  return {
    ...createThemeVariables(color, dark, theme === 'fluent'),
    '--font-ui': `'${fontFamily}', 'MiSans', 'Segoe UI Variable', sans-serif`,
    '--preferred-diameter': `${Math.max(240, Math.min(620, compassSize * .64 * uiScale / 100))}px`
  }
})

function openCompass() {
  activeIndex.value = -1
  held.value = settings.value
}
function selectedIndex(dir) {
  return Number.isInteger(dir) && dir >= 0 && dir < 8 && slots.value[dir]?.label ? dir : -1
}
function onDirection(dir) {
  if (held.value) activeIndex.value = selectedIndex(dir)
}
function onRelease(dir) {
  if (!held.value) return
  const item = slots.value[selectedIndex(dir)]
  held.value = null
  activeIndex.value = -1
  if (!item) return
  if (item.children) invoke('open_submenu_compass', { itemId: item.id }).catch(() => {})
  else if (item.target?.trim()) invoke('execute_action', { target: item.target, elevated: !!item.elevated, script: !!item.script }).catch(() => {})
}

let disposed = false
const cleanups = []
function retainCleanup(fn) { if (disposed) fn(); else cleanups.push(fn) }
onMounted(() => {
  // Register all input handlers immediately; a release can arrive during initial hydration.
  for (const [event, handler] of [['open', openCompass], ['dir', onDirection], ['release', onRelease]]) {
    listen(`compass-mode-${event}`, e => handler(e.payload)).then(retainCleanup)
  }
  retainCleanup(subscribeOverlaySettings(snapshot => {
    if (disposed || !snapshot) return
    // Older saved configurations can omit newer appearance fields.
    const present = Object.fromEntries(Object.entries(snapshot).filter(([, value]) => value != null))
    settings.value = { ...defaults, ...present, items: Array.isArray(snapshot.items) ? snapshot.items : defaults.items }
    ensureActionIcons(settings.value.items).catch(() => {})
  }))
})
onBeforeUnmount(() => { disposed = true; cleanups.splice(0).forEach(stop => stop()) })
</script>
