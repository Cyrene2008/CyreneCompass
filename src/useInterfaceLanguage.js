import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { englishMessages, translate } from './i18n'
import { isOnlineLanguage, matchingEntries, refreshLocale } from './utils/onlineLocale'

export function useInterfaceLanguage(getLanguage, { cacheOnly = false } = {}) {
  const entries = shallowRef({}), status = ref(''), revision = ref(0)
  const channel = new BroadcastChannel('cyrene-compass-locales')
  const retry = () => { revision.value++ }
  channel.onmessage = ({ data }) => { if (cacheOnly && data === getLanguage()) retry() }
  const onOnline = () => { if (!cacheOnly && ['translationOffline','translationFallback'].includes(status.value)) retry() }
  window.addEventListener('online', onOnline)
  onBeforeUnmount(() => { channel.close(); window.removeEventListener('online', onOnline) })
  let displayed
  watch([getLanguage, revision], async ([language], _, cleanup) => {
    const abort = new AbortController()
    cleanup(() => abort.abort())
    if (displayed !== language) entries.value = {}
    displayed = language
    status.value = ''
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : language
    if (!isOnlineLanguage(language)) return
    status.value = 'translationUpdating'
    let pack
    try { pack = await invoke('load_translation_cache', { language }) } catch {}
    if (abort.signal.aborted) return
    const cached = { ...matchingEntries(pack, language, englishMessages), ...entries.value }
    // When the main window refreshes, always prefer its newly written disk copy in the overlay.
    entries.value = cacheOnly ? matchingEntries(pack, language, englishMessages) : cached
    if (cacheOnly) return
    await refreshLocale({ language, source: englishMessages, cached, signal: abort.signal,
      publish(next, phase) { entries.value = next; status.value = phase },
      async save(next) {
        await invoke('save_translation_cache', { language, pack: next })
        if (!abort.signal.aborted) channel.postMessage(language)
      },
    })
  }, { immediate: true })
  const t = key => isOnlineLanguage(getLanguage()) ? entries.value[key]?.text ?? englishMessages[key] ?? key : translate(getLanguage(), key)
  return { t, status, retry }
}
