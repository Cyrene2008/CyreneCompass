// Native window geometry cannot be cancelled. Serialize it, but let a new intent
// interrupt visual preparations and avoid presenting a superseded destination.
export function createWindowModeSwitch({ initial, prepare, resize, present, failed }) {
  let native = initial
  let shown = initial
  let desired = initial
  let active
  let running

  async function drain() {
    while (desired !== native || shown !== native) {
      const next = desired
      const controller = new AbortController()
      active = controller
      try {
        if (native !== next) {
          await prepare(shown, next, controller.signal)
          if (controller.signal.aborted) continue
          await resize(next)
          native = next
        }
        if (desired !== next) continue
        const previous = shown
        shown = next
        present(next, previous)
      } catch (error) {
        if (desired === next) {
          // A failed native change leaves the previous surface usable for retry.
          desired = native
          if (shown !== native) { const previous = shown; shown = native; present(native, previous) }
          failed(error)
        }
      }
    }
    active = undefined
    running = undefined
  }

  return {
    get desired() { return desired },
    request(next) {
      if (next !== desired) { desired = next; active?.abort() }
      if (!running && (desired !== native || shown !== native)) running = Promise.resolve().then(drain)
      return running || Promise.resolve()
    }
  }
}

export function waitForFold(ms, signal) {
  if (signal.aborted) return Promise.resolve()
  return new Promise(resolve => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}
