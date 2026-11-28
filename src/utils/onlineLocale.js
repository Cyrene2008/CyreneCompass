import { englishMessages } from '../i18n.js'

// Provider identifiers from xnx3/translate's language.json catalog.
export const extraLanguages = [
  ['zh-Hant','繁體中文','chinese_traditional'], ['ko','한국어','korean'],
  ['fr','Français','french'], ['de','Deutsch','deutsch'], ['es','Español','spanish'],
  ['it','Italiano','italian'], ['pt','Português','portuguese'], ['nl','Nederlands','dutch'],
  ['pl','Polski','polish'], ['ru','Русский','russian'], ['uk','Українська','ukrainian'],
  ['tr','Türkçe','turkish'], ['ar','العربية','arabic'], ['id','Bahasa Indonesia','indonesian'],
  ['vi','Tiếng Việt','vietnamese'], ['th','ไทย','thai'],
]
const byCode = new Map(extraLanguages.map(([code,,provider]) => [code,provider]))
export const isOnlineLanguage = code => byCode.has(code)
const valid = text => typeof text === 'string' && text.trim().length > 0 && text.length <= 2048
const interfaceTexts = new Set(Object.values(englishMessages))

function interfaceEntry(language, key, source, text) {
  // The service can read the isolated word "Settings" as stage scenery (Décors).
  if (language === 'fr' && key === 'settings' && source === 'Settings') text = 'Paramètres'
  return { source, text }
}

export function matchingEntries(pack, language, source) {
  const entries = Object.create(null)
  if (pack?.version !== 1 || pack.language !== language) return entries
  for (const [key, original] of Object.entries(source)) {
    const entry = pack.entries?.[key]
    if (entry?.source === original && valid(entry.text)) entries[key] = interfaceEntry(language, key, original, entry.text)
  }
  return entries
}

async function requestBatch(language, texts, signal, session) {
  const to = byCode.get(language)
  if (!to || !Array.isArray(texts) || !texts.length || texts.length > 24 || !texts.every(text => interfaceTexts.has(text))) {
    throw Error('Expected a batch of built-in interface text')
  }
  signal.throwIfAborted()
  // Parse the SDK once for this language refresh. It has no app document,
  // localStorage or native commands; close it on completion, error or abort.
  const worker = session.worker ??= new Worker(new URL('../workers/translationWorker.js', import.meta.url), { type:'module', name:'interface-translation' })
  let timer, abort
  try {
    return await new Promise((resolve, reject) => {
      const failed = () => reject(Error('Translation service unavailable'))
      timer = setTimeout(failed, 12000)
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once:true })
      worker.onmessage = ({ data }) => data?.ok ? resolve(data.texts) : failed()
      worker.onerror = failed
      worker.onmessageerror = failed
      worker.postMessage({ to, texts })
    })
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
    worker.onmessage = worker.onerror = worker.onmessageerror = null
  }
}

// Publish only validated, complete batches. A failed refresh keeps all previously usable entries.
export async function refreshLocale({ language, source, cached, signal, request, publish, save }) {
  const entries = { ...cached }
  const ordered = Object.entries(source).sort(([a], [b]) => Number(!!cached[a]) - Number(!!cached[b]))
  const session = {}
  const close = () => { session.worker?.terminate(); session.worker = null }
  signal.addEventListener('abort', close, { once:true })
  const send = request ?? ((language, texts, signal) => requestBatch(language, texts, signal, session))
  let dirty = false, failed = false
  async function checkpoint() {
    await save({ version:1, language, entries:{ ...entries } })
    dirty = false
  }
  try {
    for (let i = 0; i < ordered.length; i += 24) {
      if (signal.aborted) return
      const group = ordered.slice(i, i + 24)
      const translated = await send(language, group.map(([, text]) => text), signal)
      if (signal.aborted) return
      if (!Array.isArray(translated) || translated.length !== group.length || !translated.every(valid)) throw Error('Incomplete translation')
      group.forEach(([key, original], index) => { entries[key] = interfaceEntry(language, key, original, translated[index]) })
      dirty = true
      publish({ ...entries }, 'translationUpdating')
      // Keep new pages across a shutdown or language switch midway through the first download.
      if (group.some(([key]) => !cached[key])) {
        try { await checkpoint() } catch { /* Retry with the remaining entries before reporting. */ }
      }
    }
  } catch { failed = true } finally { signal.removeEventListener('abort', close); close() }
  if (signal.aborted) return
  const hasText = Object.keys(entries).length > 0
  let status = failed ? (hasText ? 'translationOffline' : 'translationFallback') : 'translationReady'
  if (dirty) {
    try { await checkpoint() }
    catch { status = 'translationUnsaved' }
  }
  if (!signal.aborted) publish(entries, status)
}
