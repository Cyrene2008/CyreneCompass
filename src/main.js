import { createApp } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'

async function mountWindow() {
  const overlay = getCurrentWindow().label === 'compass-overlay'
  const { default: Root } = overlay ? await import('./CompassOverlay.vue') : await import('./App.vue')
  createApp(Root).mount('#app')
}
mountWindow()
