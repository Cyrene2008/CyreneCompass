import { invoke } from '@tauri-apps/api/core'
import { reportError } from './utils/errorReporting.js'

const legacyKey = 'cyrene-compass-settings'
const unsavedKey = 'cyrene-compass-unsaved'
const channelName = 'cyrene-compass-settings-live'
function local(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}
export async function readSettings() {
  const unsaved = local(unsavedKey)
  if (unsaved) return { value: unsaved, migrate: true }
  try {
    const value = await invoke('load_settings')
    if (value) return { value, migrate: false }
  } catch (error) {
    reportError(error, { tags: { source: 'settings_load' } })
    /* Try the previous WebView copy. */
  }
  return { value: local(legacyKey), migrate: true }
}

// The overlay launches the selected top-level item. Submenus are opened by ID in the main window.
function overlaySnapshot(settings) {
  const { theme, accent, dark, language, compassSize, uiScale, fontFamily, reduceMotion } = settings
  const items = settings.items?.map(item => {
    if (!item) return null
    const { id, label, icon, iconMode, customIcon, systemIcon, target, elevated, script, children } = item
    return { id, label, icon, iconMode, customIcon, systemIcon, target, elevated, script,
      children: Array.isArray(children) ? (children.length ? [true] : []) : undefined }
  })
  return { theme, accent, dark, language, compassSize, uiScale, fontFamily, reduceMotion, items }
}
export function createSettingsPersistence(getSettings, getSystemAccent) {
  const channel = new BroadcastChannel(channelName)
  let hydrated = false, dirty = false, writing = false
  function publish() {
    hydrated = true
    channel.postMessage({ snapshot: { ...overlaySnapshot(getSettings()), systemAccent: getSystemAccent() } })
  }
  channel.onmessage = ({ data }) => { if (hydrated && data?.request) publish() }
  async function save() {
    dirty = true
    if (writing) return
    writing = true
    try {
      while (dirty) {
        dirty = false
        const value = getSettings()
        try {
          await invoke('save_settings', { value })
          try { localStorage.removeItem(unsavedKey); localStorage.removeItem(legacyKey) } catch {}
        } catch (error) {
          reportError(error, { tags: { source: 'settings_save' } })
          try { localStorage.setItem(unsavedKey, JSON.stringify(value)) } catch {}
        }
      }
    } finally { writing = false }
  }
  return { publish, save, close: () => channel.close() }
}
export function subscribeOverlaySettings(onChange) {
  let live = false, closed = false
  const channel = new BroadcastChannel(channelName)
  channel.onmessage = ({ data }) => {
    if (!data?.snapshot) return
    live = true
    onChange(data.snapshot)
  }
  channel.postMessage({ request: true })
  readSettings().then(({ value }) => { if (!closed && !live && value) onChange(overlaySnapshot(value)) })
  return () => { closed = true; channel.close() }
}
