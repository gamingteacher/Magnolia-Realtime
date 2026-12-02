// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  getAuthClient: vi.fn(),
  listMyProjects: vi.fn(),
  renameCloudProject: vi.fn(),
  deleteCloudProject: vi.fn()
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('../../src/renderer/sync/auth', () => ({
  currentUser: mocks.currentUser,
  logIn: vi.fn(), logOut: vi.fn(), signUp: vi.fn(), changeDisplayName: vi.fn(),
  clearAuthClient: vi.fn(), getAuthClient: mocks.getAuthClient
}))
vi.mock('../../src/renderer/sync/session', () => ({
  listMyProjects: mocks.listMyProjects,
  renameCloudProject: mocks.renameCloudProject,
  deleteCloudProject: mocks.deleteCloudProject
}))

import { AccountPanel } from '../../src/renderer/components/Sync/AccountPanel'
import { ProjectManager } from '../../src/renderer/components/Sync/ProjectManager'
import { ProjectPicker } from '../../src/renderer/components/Sync/ProjectPicker'
import { CloudConnectDialog } from '../../src/renderer/components/Welcome/CloudConnectDialog'
import { useSyncStore } from '../../src/renderer/sync/sync-store'
import { conflictLabel } from '../../src/renderer/sync/conflict-label'

let host: HTMLDivElement
let root: Root
const button = (text: string): HTMLButtonElement => {
  const found = [...host.querySelectorAll('button')].find((item) => item.textContent === text)
  if (!found) throw new Error(`Missing button ${text}`)
  return found
}

beforeEach(() => {
  vi.clearAllMocks()
  useSyncStore.getState().set({ account: null })
  mocks.currentUser.mockResolvedValue(null)
  mocks.getAuthClient.mockResolvedValue({ rpc: () => Promise.resolve({ data: [], error: null }) })
  mocks.listMyProjects.mockResolvedValue([{ id: 'one', name: 'Study', role: 'owner' }, { id: 'two', name: 'Shared', role: 'editor' }])
  mocks.renameCloudProject.mockResolvedValue(undefined)
  mocks.deleteCloudProject.mockResolvedValue(undefined)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('cloud sync UI', () => {
  it('does not show sign-in while the saved account is loading', async () => {
    let finish!: (value: null) => void
    mocks.currentUser.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    await act(async () => { root.render(createElement(AccountPanel)) })
    expect(host.textContent).toContain('sync.loadingAccount')
    expect(host.querySelector('input')).toBeNull()
    await act(async () => { finish(null) })
    expect(host.textContent).toContain('sync.logIn')
    expect(host.querySelector('input')).not.toBeNull()
  })

  it('shows a retry instead of a misleading sign-in screen when account loading fails', async () => {
    mocks.currentUser.mockRejectedValue(new Error('Network failed'))
    await act(async () => { root.render(createElement(AccountPanel)) })
    expect(host.textContent).toContain('Network failed')
    expect(host.querySelector('input')).toBeNull()
    mocks.currentUser.mockResolvedValue(null)
    await act(async () => { button('sync.retry').click() })
    expect(host.textContent).toContain('sync.logIn')
  })

  it('shows the restored account after loading rather than the sign-in form', async () => {
    const profile = { userId: 'user', username: 'researcher', displayName: 'Researcher' }
    let finish!: (value: typeof profile) => void
    mocks.currentUser.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    await act(async () => { root.render(createElement(AccountPanel)) })
    await act(async () => { useSyncStore.getState().set({ account: profile }); finish(profile) })
    expect(host.textContent).toContain('sync.signedInAs')
    expect(host.querySelector<HTMLInputElement>('input')?.value).toBe('Researcher')
    expect(host.textContent).not.toContain('sync.logIn')
  })

  it('requires confirmation before deleting an owned project and hides management for editors', async () => {
    await act(async () => { root.render(createElement(ProjectManager)) })
    expect(host.textContent).toContain('Study')
    expect(host.textContent).not.toContain('Shared')
    await act(async () => { button('sync.deleteProject').click() })
    expect(mocks.deleteCloudProject).not.toHaveBeenCalled()
    expect(host.textContent).toContain('sync.deleteProjectWarning')
    await act(async () => { button('sync.cancel').click() })
    expect(mocks.deleteCloudProject).not.toHaveBeenCalled()
    await act(async () => { button('sync.deleteProject').click() })
    await act(async () => { button('sync.confirmDeleteProject').click() })
    expect(mocks.deleteCloudProject).toHaveBeenCalledWith('one')
  })

  it('renames an owned project using the edited name', async () => {
    await act(async () => { root.render(createElement(ProjectManager)) })
    await act(async () => { button('sync.renameProject').click() })
    const input = host.querySelector('input')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => { setValue.call(input, 'New name'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => { button('sync.saveProjectName').click() })
    expect(mocks.renameCloudProject).toHaveBeenCalledWith('one', 'New name')
  })

  it('does not claim there are no projects while the cloud list is loading', async () => {
    let finish!: (value: { data: { id: string; name: string; role: string }[]; error: null }) => void
    mocks.getAuthClient.mockResolvedValue({ rpc: () => new Promise((resolve) => { finish = resolve }) })
    useSyncStore.getState().set({ account: { userId: 'user', username: 'researcher', displayName: 'Researcher' } })
    await act(async () => { root.render(createElement(ProjectPicker, { onOpen: () => {}, onJoin: () => {} })) })
    expect(host.textContent).toContain('sync.loadingProjects')
    expect(host.textContent).not.toContain('sync.noProjects')
    await act(async () => { finish({ data: [{ id: 'one', name: 'Study', role: 'owner' }], error: null }) })
    expect(host.textContent).toContain('Study')
  })

  it('keeps configuration fields off the launcher account page', async () => {
    Object.defineProperty(window, 'api', { configurable: true, value: {
      syncGetConfig: () => Promise.resolve({ url: 'https://example.supabase.co', hasKey: true })
    } })
    await act(async () => { root.render(createElement(CloudConnectDialog, { onClose: () => {} })) })
    expect(host.querySelector('input[type="password"]')?.getAttribute('placeholder')).toBe('sync.password')
    expect(host.textContent).not.toContain('sync.supabaseProjectUrl')
    await act(async () => { button('sync.configureCloudSync').click() })
    expect(host.querySelector('input')?.value).toBe('https://example.supabase.co')
    await act(async () => { button('sync.back').click() })
    expect(host.textContent).not.toContain('sync.supabaseProjectUrl')
  })

  it('does not expose empty configuration fields when saved configuration fails to load', async () => {
    Object.defineProperty(window, 'api', { configurable: true, value: {
      syncGetConfig: () => Promise.reject(new Error('Secure storage unavailable'))
    } })
    await act(async () => { root.render(createElement(CloudConnectDialog, { onClose: () => {} })) })
    expect(host.textContent).toContain('Secure storage unavailable')
    expect(host.textContent).toContain('sync.retry')
    expect(host.querySelector('input')).toBeNull()
  })
})

describe('conflict labels', () => {
  it('uses entity or document names instead of IDs', () => {
    const sources = [{ guid: 's1', name: 'Interview' }]
    expect(conflictLabel({ kind: 'code', guid: 'c1', mine: { name: 'Themes' }, theirs: null, reason: 'field' }, sources)).toBe('Themes')
    expect(conflictLabel({ kind: 'source_text', guid: 's1', mine: { text: 'a' }, theirs: { text: 'b' }, reason: 'text' }, sources)).toBe('Interview')
    expect(conflictLabel({ kind: 'source_text', guid: 'missing', mine: null, theirs: null, reason: 'deleted' }, sources)).toBe('source text')
  })
})
