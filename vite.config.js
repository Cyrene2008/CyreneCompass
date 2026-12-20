import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { buildTranslateSdk } from './scripts/build-translate-sdk.mjs'
import { resolveBuildTarget, resolveSentryDist, resolveSentryRelease } from './src/utils/sentryPolicy.mjs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const packageVersion = pkg.version || '0.0.0'
const now = new Date()
const fallbackBuildHash = `${String(now.getFullYear() % 100).padStart(2, '0')}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}`
let buildHash = fallbackBuildHash
try {
  const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  if (commit) buildHash = commit
} catch {
  buildHash = fallbackBuildHash
}

const sentryTarget = resolveBuildTarget(process.env)
const sentryRelease = resolveSentryRelease(packageVersion)
const sentryDist = resolveSentryDist({ buildHash, target: sentryTarget })
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN || ''
const sentryOrg = process.env.SENTRY_ORG || ''
const sentryProject = process.env.SENTRY_PROJECT || ''
const sentryUpload = Boolean(sentryAuthToken && sentryOrg && sentryProject)
if (sentryAuthToken && !sentryUpload) {
  console.warn('[sentry] SENTRY_AUTH_TOKEN 已设置，但缺少 SENTRY_ORG 或 SENTRY_PROJECT，跳过 Source Map 上传')
}
const sentryPlugins = sentryUpload
  ? [sentryVitePlugin({
      org: sentryOrg,
      project: sentryProject,
      authToken: sentryAuthToken,
      telemetry: false,
      sourcemaps: { upload: true, delete: true },
      release: {
        name: sentryRelease,
        dist: sentryDist,
        inject: false,
        create: true,
        finalize: true,
        setCommits: false,
        deploy: false
      },
      bundleSizeOptimizations: {
        excludeDebugStatements: true,
        excludeReplayCanvas: true,
        excludeReplayIframe: true,
        excludeReplayShadowDom: true,
        excludeReplayWorker: true
      }
    })]
  : []

export default defineConfig(() => {
  buildTranslateSdk()
  return {
    define: {
      __APP_VERSION__: JSON.stringify(packageVersion),
      __BUILD_HASH__: JSON.stringify(buildHash),
      __SENTRY_RELEASE__: JSON.stringify(sentryRelease),
      __SENTRY_DIST__: JSON.stringify(sentryDist)
    },
    build: {
      sourcemap: sentryUpload ? 'hidden' : false
    },
    plugins: [vue(), ...sentryPlugins],
    clearScreen: false,
    server: {
      port: 5173, strictPort: true, watch: { ignored: ['**/src-tauri/**'] },
    }
  }
})
