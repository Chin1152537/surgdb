// Background engine: pushes this device's encrypted state to Google Drive after local changes,
// pulls other devices' files periodically and merges them. One instance per app window.
import * as GD from './gdrive'
import { localChange } from './store'

const PUSH_DELAY = 8000, POLL_MS = 60000
let sec = null, timer = null, poll = null, running = false, busy = false, pushQueued = false
let state = { status: 'off', lastPush: null, lastPull: null, error: '', email: '', files: [], foreign: [], hold: null }
const subs = new Set()
const set = patch => { state = { ...state, ...patch }; subs.forEach(f => f(state)) }
export const subscribe = f => { subs.add(f); f(state); return () => subs.delete(f) }
export const getState = () => state
const dev = () => sec.getDevice()
const cfg = () => dev().gdrive || {}
export const clientId = () => cfg().clientId || GD.DEFAULT_CLIENT_ID

const onLocal = () => pushSoon()
const onVis = () => { if (document.visibilityState === 'visible') syncNow() }
const onOnline = () => syncNow()

export function start(security) {
  sec = security
  if (running || !cfg().enabled || !GD.canUseDrive()) { if (!cfg().enabled) set({ status: 'off' }); return }
  running = true
  set({ status: GD.getToken() ? 'idle' : 'auth', email: cfg().email || '', lastPush: cfg().lastPush || null, lastPull: cfg().lastPull || null })
  localChange.addEventListener('change', onLocal)
  document.addEventListener('visibilitychange', onVis); window.addEventListener('online', onOnline)
  poll = setInterval(() => { if (document.visibilityState === 'visible') pull() }, POLL_MS)
  syncNow()
}
export function stop() {
  running = false; clearTimeout(timer); clearInterval(poll)
  localChange.removeEventListener('change', onLocal)
  document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onOnline)
}
export function pushSoon() { if (!running) return; clearTimeout(timer); timer = setTimeout(push, PUSH_DELAY); set({ status: state.status === 'auth' ? 'auth' : 'pending' }) }

const authFail = e => { if (e?.code === 'AUTH') { set({ status: 'auth', error: '' }); return true } return false }

export async function push() {
  if (!running) return
  if (busy) { pushQueued = true; return }
  if (!GD.getToken()) return set({ status: 'auth' })
  if (!navigator.onLine) return set({ status: 'offline' })
  busy = true; set({ status: 'syncing', error: '' })
  try {
    const env = await sec.exportSync()
    let r
    try { r = await GD.upload(env, cfg().fileId) } catch (e) { if (cfg().fileId && /404/.test(e.message)) r = await GD.upload(env, null); else throw e }
    const now = new Date().toISOString()
    await sec.patchDevice({ gdrive: { ...cfg(), fileId: r.id, lastPush: now } })
    set({ status: state.hold ? 'hold' : 'idle', lastPush: now })
  } catch (e) { if (!authFail(e)) set({ status: 'error', error: String(e.message || e) }) }
  finally { busy = false; if (pushQueued) { pushQueued = false; pushSoon() } }
}

export async function pull() {
  if (!running || busy) return
  if (!GD.getToken()) return set({ status: 'auth' })
  if (!navigator.onLine) return set({ status: 'offline' })
  busy = true; set({ status: 'syncing', error: '' })
  let needPush = false
  try {
    const me = dev().id, files = await GD.listDeviceFiles()
    const seen = { ...(cfg().seen || {}) }, foreign = []
    let hold = null
    for (const f of files) {
      const d = f.appProperties?.device || f.name.replace(GD.FILE_PREFIX, '').replace(/\.json$/, '')
      if (d === me) { if (!cfg().fileId) await sec.patchDevice({ gdrive: { ...cfg(), fileId: f.id } }); continue }
      if (seen[f.id] === f.modifiedTime) continue
      const env = await GD.download(f.id)
      try {
        const r = await sec.importSync(env, null, { quiet: true, via: 'Google Drive' })
        if (r.renumbered || r.deduped || r.passChanged || r.adopted) needPush = true
        seen[f.id] = f.modifiedTime
      } catch (e) {
        if (e.code === 'NEED_PASS') foreign.push({ id: f.id, name: env.fromName })
        else if (e.code === 'MASS_DELETE') hold = { fileId: f.id, modified: f.modifiedTime, name: env.fromName, count: e.count, total: e.total }
        else throw e
      }
    }
    const now = new Date().toISOString()
    await sec.patchDevice({ gdrive: { ...cfg(), seen, lastPull: now } })
    set({ status: hold ? 'hold' : 'idle', hold, lastPull: now, files: files.map(f => ({ id: f.id, device: f.appProperties?.device, name: f.appProperties?.deviceName || f.name, modified: f.modifiedTime, size: +f.size || 0, me: (f.appProperties?.device) === me })), foreign })
  } catch (e) { if (!authFail(e)) set({ status: 'error', error: String(e.message || e) }) }
  finally { busy = false; if (needPush) pushSoon() }
}
export async function syncNow() { await pull(); if (running && GD.getToken() && (!cfg().lastPush || state.status !== 'auth')) await push() }

// enable on this device (token must already be present)
export async function enable(security, clientIdValue) {
  sec = security
  const who = await GD.whoAmI()
  await sec.patchDevice({ gdrive: { ...cfg(), enabled: true, clientId: clientIdValue || clientId(), email: who?.emailAddress || '' } })
  start(security)
}
export async function disable(security, { deleteMine } = {}) {
  sec = security
  if (deleteMine && cfg().fileId && GD.getToken()) { try { await GD.remove(cfg().fileId) } catch { } }
  stop(); GD.clearToken()
  await sec.patchDevice({ gdrive: { clientId: cfg().clientId } })
  set({ status: 'off', files: [], foreign: [], email: '' })
}
export async function reconnect(security) {
  sec = security
  await GD.signIn(clientId(), { hint: cfg().email, intent: 'resume' })
  set({ status: 'idle' }); if (!running) start(security); else syncNow()
}

// a sync that would delete many cases is held until the user decides
export async function acceptHold() {
  const h = state.hold; if (!h) return
  const env = await GD.download(h.fileId)
  await sec.importSync(env, null, { quiet: true, force: true, via: 'Google Drive (confirmed deletion)' })
  await sec.patchDevice({ gdrive: { ...cfg(), seen: { ...(cfg().seen || {}), [h.fileId]: h.modified } } })
  set({ hold: null, status: 'idle' }); syncNow()
}
export async function skipHold() {
  const h = state.hold; if (!h) return
  await sec.patchDevice({ gdrive: { ...cfg(), seen: { ...(cfg().seen || {}), [h.fileId]: h.modified } } })
  set({ hold: null, status: 'idle' })
}
