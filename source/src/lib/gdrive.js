import { STAGING } from './staging'
// ── Google Drive (appDataFolder) transport for device sync ──
// Each device writes ONLY its own file "surgdb-<deviceId>.json" (an encrypted sync envelope); every device
// reads the other devices' files and merges them. No write conflicts, no server of our own.
// OAuth 2.0 implicit (token) flow without third-party scripts: popup on desktop, full-page redirect on iOS home-screen apps.
// Token = short-lived (≈1 h), scope drive.appdata only (the app's hidden folder — cannot see the user's other Drive files).

export const DEFAULT_CLIENT_ID = '1061467738645-hk6iovn99gp680gsrnfhcok9osamlnkd.apps.googleusercontent.com' // public OAuth client ID (not a secret)
export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly'
// calendar read access is requested only when the user switched "Calendar → today's cases" on (this device)
export const calOn = () => { try { return localStorage.getItem('surgdb-cal-on') === '1' } catch { return false } }
const scopes = () => [SCOPE, ...(calOn() ? [CAL_SCOPE] : [])].join(' ')
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3'
// Drive sync files: the test build uses its own name so real and test files never see each other, even on one Google account
export const FILE_PREFIX = STAGING ? 'surgdbtest-' : 'surgdb-'
const TK = 'surgdb-gd-token', ST = 'surgdb-gd-state', INTENT = 'surgdb-gd-intent'

export const redirectUri = () => location.origin + location.pathname
export const canUseDrive = () => location.protocol === 'https:' || location.hostname === 'localhost'
const isIOSStandalone = () => navigator.standalone === true || (window.matchMedia?.('(display-mode: standalone)').matches && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

// ── token handling ──
function parseHash(h) { const p = new URLSearchParams(h.replace(/^#/, '')); return p.get('access_token') || p.get('error') ? Object.fromEntries(p) : null }
// the short-lived access token (≤1 h) is kept in localStorage so that iOS closing the home-screen app
// does not force a new Google sign-in within the hour; it is dropped as soon as it expires
function readTok() { try { const t = JSON.parse(localStorage.getItem(TK) || sessionStorage.getItem(TK) || 'null'); if (t && t.exp > Date.now()) return t; localStorage.removeItem(TK); sessionStorage.removeItem(TK) } catch { } return null }
function saveToken(p) { const t = { token: p.access_token, scope: p.scope || '', exp: Date.now() + (+p.expires_in || 3600) * 1000 - 60000 }; try { localStorage.setItem(TK, JSON.stringify(t)) } catch { sessionStorage.setItem(TK, JSON.stringify(t)) } return t }
export function getToken() { return readTok()?.token || null }
export function hasScope(sc) { return (readTok()?.scope || '').split(' ').includes(sc) }
export function clearToken() { try { localStorage.removeItem(TK) } catch { } sessionStorage.removeItem(TK) }
// called right before the app navigates away to Google (iOS home-screen app), so it can come back unlocked
let beforeRedirect = null
export const setBeforeRedirect = fn => { beforeRedirect = fn }
const go = url => { Promise.resolve(beforeRedirect?.()).catch(() => { }).finally(() => location.assign(url)); return new Promise(() => { }) }
export const takeIntent = () => { const v = sessionStorage.getItem(INTENT); sessionStorage.removeItem(INTENT); return v }
export const peekIntent = () => sessionStorage.getItem(INTENT)

// Run once at startup (before React): handle the OAuth redirect / popup callback.
export function handleRedirect() {
  const p = parseHash(location.hash)
  if (!p) return null
  const okState = p.state && p.state === sessionStorage.getItem(ST)
  history.replaceState(null, '', location.pathname + location.search) // drop the token from the URL
  if (window.opener && window.opener !== window && window.name === 'surgdb-gd') {
    try { window.opener.postMessage({ type: 'surgdb-gd', p }, location.origin) } catch { }
    window.close(); return 'popup'
  }
  if (!okState) return { error: 'state_mismatch' }
  sessionStorage.removeItem(ST)
  if (p.error) return { error: p.error }
  saveToken(p); return { ok: true }
}

function authUrl(clientId, { silent, hint }) {
  const state = crypto.getRandomValues(new Uint32Array(2)).join('-'); sessionStorage.setItem(ST, state)
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri(), response_type: 'token', scope: scopes(), include_granted_scopes: 'true', state, ...(silent ? { prompt: 'none' } : {}), ...(hint ? { login_hint: hint } : {}) })
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q
}

// Interactive sign-in. Resolves with a token (popup) — or navigates away (redirect) and resolves never.
export function signIn(clientId, { intent, hint, forceRedirect } = {}) {
  if (!clientId) return Promise.reject(new Error('ยังไม่ได้ตั้งค่า Google Client ID'))
  if (intent) sessionStorage.setItem(INTENT, intent)
  const url = authUrl(clientId, { hint })
  if (forceRedirect || isIOSStandalone()) return go(url)
  const w = window.open(url, 'surgdb-gd', 'width=480,height=640')
  if (!w) return go(url)
  return new Promise((res, rej) => {
    const st = sessionStorage.getItem(ST)
    const on = e => {
      if (e.origin !== location.origin || e.data?.type !== 'surgdb-gd') return
      window.removeEventListener('message', on); clearInterval(iv)
      const p = e.data.p
      if (p.state !== st) return rej(new Error('state mismatch'))
      if (p.error) return rej(new Error(p.error === 'access_denied' ? 'ไม่ได้อนุญาตการเข้าถึง Google Drive' : p.error))
      sessionStorage.removeItem(ST); sessionStorage.removeItem(INTENT); saveToken(p); res(p.access_token)
    }
    window.addEventListener('message', on)
    const iv = setInterval(() => { if (w.closed) { clearInterval(iv); setTimeout(() => { window.removeEventListener('message', on); rej(new Error('ปิดหน้าต่าง login ก่อนเสร็จ')) }, 800) } }, 600)
  })
}
// Silent renewal via redirect (only at app start, before unlock — nothing to lose)
export function silentRedirect(clientId, hint) { sessionStorage.setItem(INTENT, 'silent'); location.assign(authUrl(clientId, { silent: true, hint })) }

// ── Drive API ──
export async function api(url, opt = {}) {
  const token = getToken()
  if (!token) { const e = new Error('AUTH'); e.code = 'AUTH'; throw e }
  const r = await fetch(url, { ...opt, headers: { Authorization: `Bearer ${token}`, ...(opt.headers || {}) } })
  if (r.status === 401) { clearToken(); const e = new Error('AUTH'); e.code = 'AUTH'; throw e }
  if (!r.ok) throw new Error(`Google Drive ${r.status}: ${(await r.text()).slice(0, 160)}`)
  return r
}
export async function listDeviceFiles() {
  const q = encodeURIComponent(`name contains '${FILE_PREFIX}' and trashed = false`)
  const r = await api(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime,size,appProperties)&pageSize=100`)
  return (await r.json()).files || []
}
export async function download(id) { return (await api(`${API}/files/${id}?alt=media`)).json() }
export async function upload(env, fileId) {
  const body = JSON.stringify(env)
  if (fileId) {
    const r = await api(`${UP}/files/${fileId}?uploadType=media&fields=id,modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body })
    return r.json()
  }
  const meta = { name: `${FILE_PREFIX}${env.from}.json`, parents: ['appDataFolder'], appProperties: { device: env.from, deviceName: (env.fromName || '').slice(0, 60) } }
  const b = 'surgdb' + Math.random().toString(36).slice(2)
  const mp = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`
  const r = await api(`${UP}/files?uploadType=multipart&fields=id,modifiedTime`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: mp })
  return r.json()
}
export async function renameMeta(fileId, name) { await api(`${API}/files/${fileId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties: { deviceName: name.slice(0, 60) } }) }) }
export async function remove(fileId) { await api(`${API}/files/${fileId}`, { method: 'DELETE' }) }
export async function whoAmI() { try { return (await (await api(`${API}/about?fields=user(emailAddress,displayName)`)).json()).user } catch { return null } }
