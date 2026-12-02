import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { deleteCloudProject, listMyProjects, renameCloudProject, type CloudProjectEntry } from '../../sync/session'

export function ProjectManager(): JSX.Element {
  const { t } = useTranslation()
  const [projects, setProjects] = useState<CloudProjectEntry[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  const refresh = async (): Promise<void> => { setProjects(await listMyProjects()) }
  useEffect(() => {
    void refresh().catch((e: unknown) => setMessage(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false))
  }, [])

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setMessage('')
    try { await fn(); await refresh(); setEditing(null); setDeleting(null) }
    catch (e) { setMessage(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  return <section>
    <h4>{t('sync.manageProjects')}</h4>
    {loading && <div role="status">{t('sync.loadingProjects')}</div>}
    {!loading && !message && !projects.some((p) => p.role === 'owner') && <p>{t('sync.noOwnedProjects')}</p>}
    {projects.filter((p) => p.role === 'owner').map((p) => <div key={p.id} style={{ marginBottom: 12 }}>
      {editing === p.id ? <>
        <input aria-label={t('sync.projectName')} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        <button disabled={busy || !name.trim()} onClick={() => void run(() => renameCloudProject(p.id, name))}>{t('sync.saveProjectName')}</button>
        <button disabled={busy} onClick={() => setEditing(null)}>{t('sync.cancel')}</button>
      </> : <>
        <strong>{p.name}</strong>{' '}
        <button disabled={busy} onClick={() => { setName(p.name); setDeleting(null); setEditing(p.id) }}>{t('sync.renameProject')}</button>{' '}
        <button disabled={busy} onClick={() => setDeleting(p.id)}>{t('sync.deleteProject')}</button>
      </>}
      {deleting === p.id && <div role="alert">
        <p>{t('sync.deleteProjectWarning', { name: p.name })}</p>
        <button disabled={busy} onClick={() => void run(() => deleteCloudProject(p.id))}>{t('sync.confirmDeleteProject')}</button>{' '}
        <button disabled={busy} onClick={() => setDeleting(null)}>{t('sync.cancel')}</button>
      </div>}
    </div>)}
    {message && <p role="status">{message}</p>}
  </section>
}
