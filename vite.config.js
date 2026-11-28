import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { buildTranslateSdk } from './scripts/build-translate-sdk.mjs'

export default defineConfig(() => {
  buildTranslateSdk()
  return { plugins: [vue()], clearScreen: false, server: {
    port: 5173, strictPort: true, watch: { ignored: ['**/src-tauri/**'] },
  } }
})
