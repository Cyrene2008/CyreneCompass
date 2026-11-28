// The packaged browser SDK captures window.fetch when its module is evaluated.
// No Window, document, localStorage or Tauri bridge is exposed by this worker.
globalThis.window = Object.freeze({})
