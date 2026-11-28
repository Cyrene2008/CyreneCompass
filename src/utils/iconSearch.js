export const ICON_PAGE_SIZE = 56

export function searchIconPage(names, query, page = 1) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = words.length ? names.filter(name => words.every(word => name.includes(word))) : names
  const pageCount = Math.ceil(matches.length / ICON_PAGE_SIZE)
  const currentPage = Math.max(1, Math.min(page, pageCount))
  const start = (currentPage - 1) * ICON_PAGE_SIZE
  return { names: matches.slice(start, start + ICON_PAGE_SIZE), page: currentPage, pageCount }
}
