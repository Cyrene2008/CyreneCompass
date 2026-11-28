import { h, shallowRef } from 'vue'
import { Icon as OfflineIcon, addCollection } from '@iconify/vue/offline'
import core from './fluent-core.json'

addCollection(core)
let library
const fullNames = shallowRef(null)
// Keep a local placeholder while the optional catalog is loading. A missing
// icon must never trigger Iconify's public API in the desktop launcher.
export const Icon = {
  inheritAttrs: false,
  props: { icon: String },
  setup(props, { attrs }) {
    return () => h(OfflineIcon, { ...attrs, icon: isCoreIcon(props.icon) || fullNames.value?.has(props.icon)
      ? props.icon : 'fluent:app-generic-24-regular' })
  },
}

export function isCoreIcon(name) {
  return typeof name === 'string' && Object.hasOwn(core.icons, name.replace(/^fluent:/, ''))
}

export function ensureFullIcons() {
  library ??= import('./fluent-icons.json').then(({ default: all }) => {
    addCollection(all)
    const names = Object.keys(all.icons).map(name => 'fluent:' + name)
    fullNames.value = new Set(names)
    return names
  }).catch(error => { library = null; throw error })
  return library
}

export function ensureActionIcons(items) {
  const needsLibrary = list => list?.some(item => item && (
    (item.icon?.startsWith('fluent:') && !isCoreIcon(item.icon) &&
      !(item.iconMode === 'custom' && item.customIcon) && !(item.iconMode !== 'iconify' && item.systemIcon)) ||
    needsLibrary(item.children)
  ))
  return needsLibrary(items) ? ensureFullIcons() : Promise.resolve()
}
