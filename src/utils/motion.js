export function prefersReducedMotion(setting) {
  return setting === true || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
