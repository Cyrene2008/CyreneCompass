import { createApp } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { installEarlyErrorBuffer, reportError } from './utils/errorReporting.js'
import { initSentry } from './utils/sentry.js'

installEarlyErrorBuffer()

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', event => {
    const preloadError = event?.payload instanceof Error
      ? event.payload
      : new Error(event?.payload?.message || 'Failed to preload a code chunk')
    reportError(preloadError, { tags: { source: 'vite_preload_error' } })
  })
}

let windowLabel = 'main'
try { windowLabel = getCurrentWindow().label || 'main' } catch {}
const overlay = windowLabel === 'compass-overlay'
const initialDiagnosticsEnabled = (() => {
  for (const key of ['cyrene-compass-unsaved', 'cyrene-compass-settings']) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null')
      if (saved && typeof saved === 'object') return saved.diagnosticsEnabled !== false
    } catch {}
  }
  return true
})()

async function mountWindow() {
  const { default: Root } = overlay ? await import('./CompassOverlay.vue') : await import('./App.vue')
  const app = createApp(Root)
  initSentry({ app, enabled: initialDiagnosticsEnabled, label: windowLabel })
  app.mount('#app')
}
mountWindow().catch(error => {
  reportError(error, { tags: { source: 'mount' } })
  console.error(error)
})
