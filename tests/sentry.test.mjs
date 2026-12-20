import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  localDateKey,
  redactSensitiveValues,
  resolveBuildTarget,
  resolveSentryDist,
  resolveSentryEnvironment,
  resolveSentryRelease,
  resolveSentryTraceSampleRate,
  sanitizeBreadcrumb,
  sanitizeSentryEvent,
  sanitizeSentrySession,
  sanitizeSentrySpan,
  scrubText,
  scrubUrl,
  shouldRefreshActiveUser
} from '../src/utils/sentryPolicy.mjs'
import { reportError, resetErrorReporting, setErrorSink } from '../src/utils/errorReporting.js'
import { getTelemetryNoticeKind, markTelemetryNoticeSeen, TELEMETRY_NOTICE_KEY } from '../src/utils/telemetryNotice.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFile(path.join(root, file), 'utf8')

test('Sentry release, dist and environment derive from build target', () => {
  assert.equal(resolveSentryRelease('26.0.4'), 'cyrene-compass@26.0.4')
  assert.deepEqual(resolveBuildTarget({}), { runtime: 'web', platform: 'web' })
  assert.deepEqual(resolveBuildTarget({ TAURI_ENV_PLATFORM: 'windows' }), { runtime: 'tauri', platform: 'windows' })
  assert.equal(resolveSentryDist({ buildHash: 'abc1234', target: { runtime: 'web', platform: 'web' } }), 'web-web-abc1234')
  assert.equal(resolveSentryDist({ buildHash: 'abc1234', target: { runtime: 'tauri', platform: 'windows' } }), 'tauri-windows-abc1234')
  assert.equal(resolveSentryEnvironment({ runtime: 'web', platform: 'windows', isDev: false }), 'production-web')
  assert.equal(resolveSentryEnvironment({ runtime: 'tauri', platform: 'windows', isDev: false }), 'production-tauri-windows')
  assert.equal(resolveSentryEnvironment({ runtime: 'tauri', platform: 'windows', isDev: true }), 'development')
  assert.equal(resolveSentryTraceSampleRate(false), 0.05)
  assert.equal(resolveSentryTraceSampleRate(true), 1)
})

test('active user heartbeat rolls over on local calendar day', () => {
  const first = new Date(2026, 11, 19, 23, 59)
  const second = new Date(2026, 11, 20, 0, 1)
  assert.equal(localDateKey(first), '2026-12-19')
  assert.equal(localDateKey(second), '2026-12-20')
  assert.equal(shouldRefreshActiveUser(localDateKey(first), first), false)
  assert.equal(shouldRefreshActiveUser(localDateKey(first), second), true)
})

test('Sentry sanitizers strip compass items, paths, props and query strings', () => {
  assert.equal(scrubUrl('https://example.com/launch?target=C:/secret#hash'), 'https://example.com/launch')
  assert.equal(scrubUrl('C:/Users/student/tool.exe?arg=1'), 'C:/Users/student/tool.exe')
  assert.equal(scrubText('failed at https://example.com/api?token=secret'), 'failed at https://example.com/api')
  assert.equal(sanitizeBreadcrumb({ category: 'console', message: 'secret' }), null)
  assert.equal(sanitizeBreadcrumb({ category: 'ui.click', message: 'secret' }), null)
  assert.equal(sanitizeBreadcrumb({ category: 'fetch', message: 'https://x/a?token=secret' }), null)
  assert.deepEqual(
    sanitizeBreadcrumb({ category: 'history', level: 'info', data: { from: '/a?token=secret', to: '/b?token=secret' } }),
    { category: 'history', level: 'info', data: { from: '/a', to: '/b' } }
  )
})

test('Sentry event sanitizer removes identifiable data while keeping anonymous id', () => {
  const event = {
    request: { url: 'https://example.com/api?name=Alice', data: { path: 'C:/Users/student/tool.exe' } },
    extra: { items: [{ label: 'Secret tool', target: 'C:/secret/tool.exe' }] },
    user: { id: 'anon-install-1', email: 'student@example.com', ip_address: '192.168.1.9' },
    tags: { runtime: 'tauri', 'item.name': 'Secret tool' },
    contexts: {
      vue: { componentName: 'App', lifecycleHook: 'mounted', propsData: { items: ['Secret tool'] } },
      custom: { items: ['Secret tool'] },
      trace: { trace_id: 'trace-1', data: { 'query.target': 'C:/secret' } }
    },
    breadcrumbs: [
      { category: 'console', message: 'Secret tool' },
      { category: 'history', data: { from: '/a?token=secret', to: '/b?token=secret' } }
    ],
    exception: {
      values: [{
        type: 'Error',
        value: 'failed https://example.com/api?name=Alice',
        stacktrace: { frames: [{ filename: 'app.js', vars: { name: 'Alice' }, context_line: 'const name = "Alice"' }] }
      }]
    },
    transaction: 'App?token=secret',
    spans: [{
      span_id: 'span-1',
      name: 'App?token=secret',
      data: { 'query.name': 'Alice', 'url.full': 'https://example.com/api?name=Alice', 'http.method': 'GET', 'item.token': 'secret' }
    }]
  }

  const sanitized = sanitizeSentryEvent(event)
  assert.equal(sanitized.request, undefined)
  assert.equal(sanitized.extra, undefined)
  assert.deepEqual(sanitized.user, { id: 'anon-install-1' })
  assert.deepEqual(sanitized.tags, { runtime: 'tauri' })
  assert.equal(sanitized.contexts.vue.propsData, undefined)
  assert.equal(sanitized.contexts.custom, undefined)
  assert.equal(sanitized.contexts.trace.data, undefined)
  assert.equal(sanitized.breadcrumbs.length, 1)
  assert.deepEqual(sanitized.breadcrumbs[0].data, { from: '/a', to: '/b' })
  assert.equal(sanitized.exception.values[0].value, 'failed https://example.com/api')
  assert.equal(sanitized.exception.values[0].stacktrace.frames[0].vars, undefined)
  assert.equal(sanitized.transaction, 'App')
  assert.equal(sanitized.spans[0].data['query.name'], undefined)
  assert.equal(sanitized.spans[0].data['item.token'], undefined)
  assert.equal(sanitized.spans[0].data['url.full'], 'https://example.com/api')
  assert.doesNotMatch(JSON.stringify(sanitized), /Alice|student@example\.com|192\.168\.1\.9/)

  const streamedSpan = sanitizeSentrySpan({
    span_id: 'span-2',
    name: 'App?token=secret',
    attributes: {
      'query.name': { type: 'string', value: 'Alice' },
      'url.full': { type: 'string', value: 'https://example.com/page?name=Alice' },
      'http.method': { type: 'string', value: 'GET' }
    }
  })
  assert.equal(streamedSpan.name, 'App')
  assert.equal(streamedSpan.attributes['query.name'], undefined)
  assert.equal(streamedSpan.attributes['url.full'].value, 'https://example.com/page')
  assert.equal(streamedSpan.attributes['http.method'].value, 'GET')

  const session = { ipAddress: '{{auto}}', attrs: { ip_address: '192.168.1.9', release: 'cyrene-compass@26.0.4' } }
  sanitizeSentrySession(session)
  assert.equal(session.ipAddress, undefined)
  assert.equal(session.attrs.ip_address, undefined)
  assert.equal(session.attrs.release, 'cyrene-compass@26.0.4')
})

test('Sentry redacts current compass item labels and targets from event text', () => {
  const event = {
    message: 'failed to launch Secret tool at C:/secret/tool.exe',
    exception: { values: [{ value: 'Secret tool is missing' }] }
  }
  const redacted = redactSensitiveValues(event, ['Secret tool', 'C:/secret/tool.exe', 'Li'])
  assert.equal(redacted.message, 'failed to launch [redacted] at [redacted]')
  assert.equal(redacted.exception.values[0].value, '[redacted] is missing')
  assert.equal(redactSensitiveValues({ message: 'Li' }, ['Li']).message, 'Li')
})

test('telemetry notice distinguishes first launch, upgrade and already seen', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) }
  assert.equal(getTelemetryNoticeKind({ hasExistingData: false, storage }), 'first-run')
  assert.equal(getTelemetryNoticeKind({ hasExistingData: true, storage }), 'upgrade')
  markTelemetryNoticeSeen(storage)
  assert.equal(values.get(TELEMETRY_NOTICE_KEY), '1')
  assert.equal(getTelemetryNoticeKind({ hasExistingData: true, storage }), null)
  assert.equal(getTelemetryNoticeKind({ storage: { getItem() { throw new Error('blocked') } } }), 'first-run')
})

test('errorReporting forwards errors to the configured sink', () => {
  resetErrorReporting()
  const seen = []
  setErrorSink((error, context) => seen.push({ message: error.message, tags: context.tags }))
  reportError('boom', { tags: { source: 'test' } })
  assert.deepEqual(seen, [{ message: 'boom', tags: { source: 'test' } }])
  resetErrorReporting()
  reportError('dropped')
  assert.equal(seen.length, 1)
})

test('Sentry startup, settings, build and workflow are wired together', async () => {
  const [main, app, overlay, i18n, updater, viteConfig, workflow, sentryModule] = await Promise.all([
    read('src/main.js'),
    read('src/App.vue'),
    read('src/CompassOverlay.vue'),
    read('src/i18n.js'),
    read('src/updater.js'),
    read('vite.config.js'),
    read('.github/workflows/build-release.yml'),
    read('src/utils/sentry.js')
  ])

  assert.match(main, /installEarlyErrorBuffer\(\)/)
  assert.match(main, /initSentry\(\{ app, enabled: initialDiagnosticsEnabled, label: windowLabel \}\)/)
  assert.ok(main.indexOf('initSentry(') < main.indexOf("app.mount('#app')"))
  assert.match(main, /vite:preloadError[\s\S]*reportError\(preloadError/)
  assert.match(app, /diagnosticsEnabled:true/)
  assert.match(app, /settings\.value\.diagnosticsEnabled = settings\.value\.diagnosticsEnabled !== false/)
  assert.match(app, /setDiagnosticsEnabled\(settings\.value\.diagnosticsEnabled\)/)
  assert.match(app, /setSensitiveValueProvider/)
  assert.match(app, /@change="persist"/)
  assert.match(app, /settingsPersistence|persistence\.save\(\)/)
  assert.match(app, /getTelemetryNoticeKind\(\{ hasExistingData: Boolean\(value\) \}\)/)
  assert.match(app, /telemetry-notice-modal/)
  assert.match(app, /dismissDiagnosticsNotice/)
  assert.match(app, /disableDiagnosticsFromNotice/)
  assert.match(app, /markTelemetryNoticeSeen\(\)/)
  assert.match(i18n, /diagnosticsFirstRunTitle/)
  assert.match(i18n, /diagnosticsUpgradeTitle/)
  assert.match(i18n, /diagnosticsTurnOff/)
  assert.match(overlay, /setSensitiveValueProvider/)
  assert.match(i18n, /diagnosticsTitle/)
  assert.match(updater, /updater_check/)
  assert.match(updater, /updater_download/)
  assert.match(viteConfig, /sentryVitePlugin/)
  assert.match(viteConfig, /sourcemap: sentryUpload \? 'hidden' : false/)
  assert.match(viteConfig, /__SENTRY_RELEASE__/)
  assert.match(viteConfig, /__SENTRY_DIST__/)
  assert.match(workflow, /VITE_SENTRY_DSN/)
  assert.match(workflow, /SENTRY_AUTH_TOKEN/)
  assert.match(sentryModule, /dataCollection/)
  assert.match(sentryModule, /stackFrameVariables: false/)
  assert.doesNotMatch(sentryModule, /sendDefaultPii/)
  assert.doesNotMatch(sentryModule, /replayIntegration/)
})
