import type { SyncConflict } from './engine'

export function conflictLabel(
  conflict: SyncConflict,
  sources: { guid: string; name: string }[]
): string {
  const data = [conflict.mine, conflict.theirs]
  for (const value of data) {
    if (value && typeof value === 'object') {
      for (const field of ['name', 'title']) {
        if (typeof value[field] === 'string' && value[field].trim()) return value[field].trim()
      }
    }
  }
  if (['source', 'source_text', 'source_data', 'binary'].includes(conflict.kind)) {
    const source = sources.find((s) => s.guid === conflict.guid)
    if (source) return source.name
  }
  return conflict.kind.replaceAll('_', ' ')
}
