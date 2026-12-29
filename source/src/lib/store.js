import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { STAGING } from './staging'
import { DEFAULT_CATALOG, CD_RANK, SUBSPECIALTIES, guessStoma } from './constants'
import { isSealed, KDF_ITER, RK_ITER, newDEK, wrapDEK, unwrapDEK, seal2, openAny, newRecoveryKey, normRecoveryKey, open2 } from './crypto'
import { demoRecords } from './demo'
import { mergeImport } from './importExcel'
import { ensureSyncMeta, snapshot, stampChanges, mergeSync, syncPayload, gz, gunz, SYNC_SETTINGS } from './sync'
import * as SyncMod from './sync'
export const localChange = new EventTarget()
import { randomBytes, b64, unb64 } from './crypto'
import * as GDrive from './gdrive'
const RESUME = 'surgdb-resume'

// one-time data migrations for databases created by earlier versions
export function migrate(d) {
  d.migrations = d.migrations || {}
  if (!d.migrations.ugi) {
    let n = 0
    for (const o of d.operations || []) if ((o.legacyField || '').toUpperCase() === 'UGI' && o.subspecialty === 'General Surgery') { o.subspecialty = 'UGI'; n++ }
    const have = new Set((d.catalog || []).map(c => c.id))
    const add = DEFAULT_CATALOG.filter(c => c.group === 'Upper GI' && !have.has(c.id))
    if (add.length) { const i = d.catalog.findIndex(c => c.group === 'Vascular / Trauma'); d.catalog.splice(i < 0 ? d.catalog.length : i, 0, ...add) }
    d.settings.specialtyEnabled = { ...(d.settings.specialtyEnabled || {}), UGI: d.settings.specialtyEnabled?.UGI ?? true }
    ;(d.audit ||= []).unshift({ ts: new Date().toISOString(), user: 'system', role: '-', action: 'UPDATE', entity: 'migration', entityId: '-', summary: `Added UGI subspecialty: moved ${n} legacy UGI operations, added ${add.length} Upper GI catalog items` })
    d.migrations.ugi = true
  }
  if (!d.migrations.stoma) {
    let renamed = 0, filled = 0
    for (const o of d.operations || []) {
      o.specialty = o.specialty || {}
      if (o.specialty.cr_stoma === 'Loop colostomy') { o.specialty.cr_stoma = guessStoma(o.operationName) || 'Loop colostomy (other site)'; renamed++ }
      if (o.subspecialty === 'Colorectal' && !o.specialty.cr_stoma) { const g = guessStoma(o.operationName); if (g) { o.specialty.cr_stoma = g; filled++ } }
    }
    ;(d.audit ||= []).unshift({ ts: new Date().toISOString(), user: 'system', role: '-', action: 'UPDATE', entity: 'migration', entityId: '-', summary: `Stoma options split (right/left loop transverse colostomy): re-coded ${renamed}, pre-filled ${filled} from operation name` })
    d.migrations.stoma = true
  }
  if (!d.migrations.modules1) {
    // subspecialty variables (op.specialty) → procedure modules (op.mod); originals kept in op.specialty
    const M = {
      ugi_procedure: ['ugi', 'procedure'], ugi_indication: ['ugi', 'indication'], ugi_extent: ['ugi', 'extent'], ugi_reconstruction: ['ugi', 'reconstruction'], ugi_perf_size_mm: ['ugi', 'perf_size'], ugi_boey: ['ugi', 'boey'], ugi_hp: ['ugi', 'hp'], ugi_leak: ['ugi', 'leak'], ugi_bmi_preop: ['ugi', 'bmi_preop'],
      hpb_tumor_size: ['hpb', 'tumor_size'], hpb_hepatectomy: ['hpb', 'hepatectomy', v => (v === 'Wedge / Non-anatomical' ? 'Wedge / non-anatomical' : v)], hpb_vascular_resection: ['hpb', 'vasc_res', v => (v === true ? 'Yes' : v === false ? 'No' : v)], hpb_biliary_recon: ['hpb', 'biliary_recon', v => (v === true ? 'Yes' : v === false ? 'No' : v)],
      hpb_tokyo_grade: ['lc', 'tokyo', v => ({ I: 'Grade I (mild)', II: 'Grade II (moderate)', III: 'Grade III (severe)', 'N/A': 'Not applicable' })[v]],
      vs_indication: ['vasc', 'indication', v => (v === 'Infection / Gangrene' ? 'Infection / gangrene' : v)], vs_graft: ['vasc', 'graft'], vs_anastomosis: ['vasc', 'anastomosis'], vs_distal_target: ['vasc', 'target'], vs_patency: ['vasc', 'patency'],
      tr_mechanism: ['trauma', 'mechanism'], tr_organ: ['trauma', 'organ'], tr_grade: ['trauma', 'grade'], tr_iss: ['trauma', 'iss'], tr_contamination: ['trauma', 'contamination'], tr_dcs: ['trauma', 'dcs', v => (v === true ? 'Yes' : v === false ? 'No' : v)],
      cr_tumor_location: ['crc', 'location'], cr_resection: ['crc', 'resection', v => (v === 'None' ? undefined : v)], cr_anastomosis: ['crc', 'anast', v => ({ None: 'None (end stoma)', Intracorporeal: undefined, Extracorporeal: undefined })[v] ?? v], cr_leak_test: ['crc', 'leak_test'],
      gs_appendicitis: ['appy', 'severity', v => ({ Uncomplicated: 'Uncomplicated (inflamed)', Gangrenous: 'Gangrenous', Abscess: 'Perforated – localized abscess', 'Normal appendix': 'Normal appendix' })[v]],
      gs_gb_pathology: ['lc', 'indication', v => ({ Polyp: 'Gallbladder polyp', Malignancy: 'Other' })[v] ?? v],
      br_axilla: ['breast', 'axilla'], br_surgery: ['breast', 'procedure', v => ({ 'Breast conserving surgery': 'Breast-conserving surgery', Mastectomy: 'Total / simple mastectomy', 'Mastectomy + reconstruction': 'Total / simple mastectomy', 'Excision biopsy': 'Excision (benign)' })[v]],
    }
    let n = 0
    for (const o of d.operations || []) {
      const sp = o.specialty || {}; if (!Object.keys(sp).length) continue
      const mod = { ...(o.mod || {}) }
      const put = (mid, key, v) => { if (v === undefined || v === null || v === '') return; mod[mid] = { ...(mod[mid] || {}) }; if (mod[mid][key] === undefined) { mod[mid][key] = v; n++ } }
      for (const [k, v] of Object.entries(sp)) { const m = M[k]; if (m) put(m[0], m[1], m[2] ? m[2](v) : v) }
      if (sp.cr_stoma) put(/colectomy|sigmoid|hemicolectomy|anterior resection|\blar\b|\bapr\b|hartmann|proctect/i.test(o.operationName || '') ? 'crc' : 'stoma', 'stoma', sp.cr_stoma)
      if (sp.cr_anastomotic_leak) { put('crc', 'leak', sp.cr_anastomotic_leak === 'No' ? 'No' : 'Yes'); const g = { 'Grade A': 'A – no change in management', 'Grade B': 'B – active intervention, no re-laparotomy', 'Grade C': 'C – re-laparotomy' }[sp.cr_anastomotic_leak]; put('crc', 'leak_grade', g) }
      if (Object.keys(mod).length) o.mod = mod
    }
    ;(d.audit ||= []).unshift({ ts: new Date().toISOString(), user: 'system', role: '-', action: 'UPDATE', entity: 'migration', entityId: '-', summary: `Procedure modules: copied ${n} subspecialty values into modules (originals kept)` })
    d.migrations.modules1 = true
  }
  // oncology comorbidities now use the main "Underlying disease" field (one data set); old values merged in, originals kept
  if (!d.migrations.onccm1) {
    const MAP = { Diabetes: 'DM', Hypertension: 'HT', 'Coronary artery disease': 'CAD', 'Heart failure': 'CHF', CKD: 'CKD', Cirrhosis: 'Cirrhosis', Stroke: 'CVA', 'COPD / Asthma': 'COPD/Asthma', Other: 'Other' }
    let n = 0; const custom = new Set(d.settings?.customComorbidities || [])
    for (const o of d.operations || []) {
      const old = o.onc?.comorbidities
      if (!Array.isArray(old) || !old.length) continue
      const add = old.filter(x => x !== 'None').map(x => MAP[x] || x)
      const main = (o.comorbidities || []).filter(x => x !== 'None' || !add.length)
      const next = [...new Set([...main, ...add])]
      if (!next.length && old.includes('None')) next.push('None')
      add.filter(x => ['COPD/Asthma', 'Other'].includes(x)).forEach(x => custom.add(x))
      if (JSON.stringify(next) !== JSON.stringify(o.comorbidities || [])) n++
      o.comorbidities = next; o.onc.comorbidities_v1 = old; delete o.onc.comorbidities
    }
    if (custom.size && d.settings) d.settings.customComorbidities = [...custom]
    if (n) (d.audit ||= []).unshift({ ts: new Date().toISOString(), user: 'system', role: '-', action: 'UPDATE', entity: 'migration', entityId: '-', summary: `Oncology comorbidities merged into Underlying disease for ${n} operations (originals kept as onc.comorbidities_v1)` })
    d.migrations.onccm1 = true
  }
  return d
}

const DB_NAME = STAGING ? 'surgical-db-staging' : 'surgical-db' // test build never opens the real database
const STORE = 'kv'
const KEY = 'db-v1'          // legacy plaintext (v1–v3) — migrated then wiped
const ENC_KEY = 'db-enc-v1'  // v4+: AES-GCM envelope
export const SCHEMA_VERSION = 1

export function emptyDB() {
  return {
    schemaVersion: SCHEMA_VERSION,
    counters: { op: 0, pt: 0, cx: 0, sg: 1, rf: 0 },
    patients: [],
    operations: [],
    complications: [],
    reflections: [],
    selfScores: {},
    drafts: {},
    surgeons: [{ id: 'S-001', name: 'Me (default user)', unit: 'General Surgery', role: 'Surgeon', active: true }],
    catalog: DEFAULT_CATALOG,
    settings: {
      currentSurgeonId: 'S-001',
      currentRole: 'Surgeon',
      institution: 'Department of Surgery',
      siteCode: '',
      autoLockMin: 10,
      specialtyEnabled: Object.fromEntries(SUBSPECIALTIES.map(s => [s, true])),
      lastBackupAt: null,
      backupRemindDays: 7,
      procTemplates: {},
      userName: '',
      userEmail: '',
      recoveryKitAt: null,
      importMappings: {},
    },
    audit: [],
    migrations: { ugi: true, stoma: true },
  }
}
const hydrate = d => ensureSyncMeta(migrate({ ...emptyDB(), ...d, drafts: d.drafts || {}, migrations: d.migrations || {}, settings: { ...emptyDB().settings, ...(d.settings || {}) } }))

function idbOpen() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('IndexedDB is not available in this browser'))
    const r = indexedDB.open(DB_NAME, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function idbGet(k) {
  const db = await idbOpen()
  return new Promise((res, rej) => { const t = db.transaction(STORE, 'readonly').objectStore(STORE).get(k); t.onsuccess = () => res(t.result ?? null); t.onerror = () => rej(t.error) })
}
async function idbPut(k, v) {
  const db = await idbOpen()
  return new Promise((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error) })
}
async function idbDel(k) {
  const db = await idbOpen()
  return new Promise((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(k); t.oncomplete = res; t.onerror = () => rej(t.error) })
}
async function legacyPlaintext() {
  let d = null
  try { d = await idbGet(KEY) } catch { }
  if (!d) try { const s = localStorage.getItem(KEY); d = s ? JSON.parse(s) : null } catch { }
  return d
}
async function wipePlaintext() {
  try { await idbDel(KEY) } catch { }
  try { localStorage.removeItem(KEY); Object.keys(localStorage).filter(k => k.startsWith('surgdb-draft')).forEach(k => localStorage.removeItem(k)) } catch { }
}

const pad = (n, w) => String(n).padStart(w, '0')
export const uid = () => Math.random().toString(36).slice(2, 10)

// ── Derived helpers ──
export function maxGrade(cxs) {
  let best = null
  for (const c of cxs) if (c.grade && (!best || CD_RANK[c.grade] > CD_RANK[best])) best = c.grade
  return best
}
export function deriveOp(op, cxByOp) {
  const cxs = cxByOp[op.id] || []
  const g = maxGrade(cxs)
  const rank = g ? CD_RANK[g] : 0
  return {
    ...op,
    cxs,
    nCx: cxs.length,
    anyCx: cxs.length > 0,
    maxCD: g,
    maxCDRank: rank,
    majorCx: rank >= 3,
    death: !!op.mortality30d || g === 'V',
    year: op.opDate ? +op.opDate.slice(0, 4) : null,
    month: op.opDate ? +op.opDate.slice(5, 7) : null,
    ym: op.opDate ? op.opDate.slice(0, 7) : null,
  }
}
export function completeness(op) {
  const req = ['opDate', 'subspecialty', 'operationName', 'urgency', 'approach', 'diagnosis', 'sex']
  const rec = ['age', 'asa', 'bmi', 'opTime', 'ebl', 'los']
  const missingReq = req.filter(k => op[k] === undefined || op[k] === null || op[k] === '')
  const missingRec = rec.filter(k => op[k] === undefined || op[k] === null || op[k] === '')
  const fuPending = !op.followUpComplete && op.opDate && (Date.now() - new Date(op.opDate).getTime()) > 30 * 864e5
  return { missingReq, missingRec, fuPending, ok: missingReq.length === 0 }
}

const Ctx = createContext(null)
export const useDB = () => useContext(Ctx)

export function useDBProvider() {
  const [db, setDb] = useState(null)
  const timer = useRef(null)
  const [saveState, setSaveState] = useState('saved')
  const [phase, setPhase] = useState('loading') // loading | setup | kit | locked | open
  const [lockReason, setLockReason] = useState('')
  const [kit, setKit] = useState(null) // { rk, reason } shown once after setup / migration
  const [legacyInfo, setLegacyInfo] = useState(null)
  const dbRef = useRef(null)
  dbRef.current = db
  const dekRef = useRef(null), keysRef = useRef(null), actionsRef = useRef(null)
  const pendingRef = useRef(null)
  const devRef = useRef({ id: 'dev', name: 'This device' }), snapRef = useRef(null)
  const [device, setDevice] = useState(null)
  const loaded = data => {
    snapRef.current = snapshot(data); setDb(data)
    const h = { name: data.settings.userName || data.surgeons?.find(x => x.id === data.settings.currentSurgeonId)?.name || '', email: data.settings.userEmail || '' }
    const cur = devRef.current.hint || {}
    if (h.name !== cur.name || h.email !== cur.email) { const nd = { ...devRef.current, hint: h }; devRef.current = nd; setDevice(nd); idbPut('device', nd).catch(() => { }) }
  }

  useEffect(() => { (async () => {
    try {
      let dv = await idbGet('device')
      if (!dv) {
        const ua = navigator.userAgent, kind = /iPad|Macintosh.*Mobile|Macintosh(?=.*Safari)(?!.*Chrome)/.test(ua) && navigator.maxTouchPoints > 1 ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : 'Device'
        dv = { id: Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join(''), name: kind, lastOut: null, lastIn: null }
        await idbPut('device', dv)
      }
      devRef.current = dv; setDevice(dv)
      try { navigator.storage?.persist?.() } catch { }
      const env = await idbGet(ENC_KEY)
      if (isSealed(env)) { if (await resumeAfterRedirect(env)) return; setPhase('locked'); return }
      const old = await legacyPlaintext()
      setLegacyInfo(old ? { operations: (old.operations || []).length, patients: (old.patients || []).length } : null)
      setPhase('setup')
    } catch (e) { setLegacyInfo({ error: String(e.message || e) }); setPhase('setup') }
  })() }, [])

  // coming back from Google sign-in (iOS home-screen app reloads the page): one-time, 5-minute key hand-over
  const resumeAfterRedirect = async env => {
    let r = null
    try { r = JSON.parse(sessionStorage.getItem(RESUME) || 'null') } catch { }
    try { sessionStorage.removeItem(RESUME) } catch { }
    if (!r || !(r.exp > Date.now()) || env.v !== 2) return false
    try {
      const dek = await crypto.subtle.importKey('raw', unb64(r.k), 'AES-GCM', true, ['encrypt', 'decrypt'])
      const data = hydrate(await open2(dek, env))
      dekRef.current = dek; keysRef.current = env.keys; loaded(data); setPhase('open'); return true
    } catch { return false }
  }
  useEffect(() => {
    GDrive.setBeforeRedirect(async () => {
      if (!dekRef.current) return
      await flush()
      const raw = await crypto.subtle.exportKey('raw', dekRef.current)
      sessionStorage.setItem(RESUME, JSON.stringify({ k: b64(new Uint8Array(raw)), exp: Date.now() + 5 * 60000 }))
    })
    return () => GDrive.setBeforeRedirect(null)
  }, [])
  const persist = useCallback(async next => {
    if (!dekRef.current) return
    const env = await seal2(dekRef.current, keysRef.current, next)
    await idbPut(ENC_KEY, env)
  }, [])
  const flush = useCallback(async () => { clearTimeout(timer.current); if (pendingRef.current) { const n = pendingRef.current; pendingRef.current = null; await persist(n); setSaveState('saved') } }, [persist])

  const commit = useCallback((fn) => {
    setDb(prev => {
      const next = fn(structuredClone(prev))
      if (next && next !== prev) { snapRef.current = stampChanges(next, snapRef.current || snapshot(prev), devRef.current.id); if (SyncMod.lastStampCount > 0) setTimeout(() => localChange.dispatchEvent(new Event('change')), 0) }
      setSaveState('saving')
      pendingRef.current = next
      clearTimeout(timer.current)
      timer.current = setTimeout(() => flush(), 300)
      return next
    })
  }, [flush])

  // ── security actions ──
  const audit = (d, summary) => d.audit.unshift({ ts: new Date().toISOString(), user: 'system', role: '-', action: 'UPDATE', entity: 'security', entityId: '-', summary })
  const security = useMemo(() => ({
    // first run: profile + passphrase → new data key, wrapped by passphrase and by a fresh recovery key
    async setup(pass, profile = {}) {
      const old = await legacyPlaintext()
      const data = hydrate(old || emptyDB())
      const s = data.settings, me = data.surgeons.find(x => x.id === s.currentSurgeonId)
      if (profile.name) { s.userName = profile.name; if (me) me.name = profile.name }
      if (profile.unit && me) me.unit = profile.unit
      if (profile.email) s.userEmail = profile.email
      if (profile.role) s.currentRole = profile.role
      if (profile.institution) s.institution = profile.institution
      if (profile.siteCode) s.siteCode = profile.siteCode
      if (profile.backupRemindDays !== undefined) s.backupRemindDays = profile.backupRemindDays
      const dek = await newDEK(), rk = newRecoveryKey()
      keysRef.current = { pass: await wrapDEK(dek, pass, KDF_ITER), recovery: await wrapDEK(dek, normRecoveryKey(rk), RK_ITER), u: new Date().toISOString() }
      dekRef.current = dek
      s.recoveryKitAt = new Date().toISOString()
      audit(data, old ? `Encryption enabled — migrated ${data.operations.length} operations from unencrypted storage; plaintext copy wiped; recovery key issued` : 'Encryption enabled (new database); recovery key issued')
      await persist(data); await wipePlaintext()
      loaded(data); setKit({ rk, reason: 'setup' }); setPhase('kit')
    },
    async unlock(pass) {
      const env = await idbGet(ENC_KEY)
      let r
      try { r = await openAny(env, pass) } catch { throw new Error('รหัสผ่านไม่ถูกต้อง') }
      if (r.via === 'recovery') throw new Error('นี่คือ recovery key — ใช้ปุ่ม “ลืมรหัสผ่าน? → ใช้ Recovery key” เพื่อตั้งรหัสผ่านใหม่')
      const data = hydrate(r.data)
      if (env.v === 2) { dekRef.current = r.dek; keysRef.current = env.keys; loaded(data); setPhase('open'); return }
      // v1 (passphrase-derived key) → upgrade to v2 and issue a recovery key
      const dek = await newDEK(), rk = newRecoveryKey()
      keysRef.current = { pass: await wrapDEK(dek, pass, KDF_ITER), recovery: await wrapDEK(dek, normRecoveryKey(rk), RK_ITER), u: new Date().toISOString() }; dekRef.current = dek
      data.settings.recoveryKitAt = new Date().toISOString(); audit(data, 'Storage upgraded to key-wrapping (v2); recovery key issued')
      await persist(data); loaded(data); setKit({ rk, reason: 'upgrade' }); setPhase('kit')
    },
    async recover(rk, newPass) {
      const env = await idbGet(ENC_KEY)
      if (env.v !== 2 || !env.keys?.recovery) throw new Error('ฐานข้อมูลนี้ยังไม่มี recovery key (สร้างก่อน v4.1)')
      let dek
      try { dek = await unwrapDEK(env.keys.recovery, normRecoveryKey(rk)) } catch { throw new Error('Recovery key ไม่ถูกต้อง') }
      const data = hydrate(await open2(dek, env))
      dekRef.current = dek; keysRef.current = { ...env.keys, pass: await wrapDEK(dek, newPass, KDF_ITER), u: new Date().toISOString() }
      audit(data, 'Passphrase reset with recovery key')
      await persist(data); loaded(data); setPhase('open')
    },
    finishKit(choice) {
      setKit(null); setPhase('open')
      if (choice === 'demo') setTimeout(() => actionsRef.current.loadDemo(), 0)
      if (choice === 'import') location.hash = '#settings'
    },
    async lock(reason = 'manual') {
      if (reason === 'logout' && dbRef.current) { const d = structuredClone(dbRef.current); d.audit.unshift({ ts: new Date().toISOString(), user: d.settings.userName || 'user', role: d.settings.currentRole, action: 'LOGOUT', entity: 'session', entityId: '-', summary: 'User logged out' }); pendingRef.current = d; dbRef.current = d }
      await flush()
      dekRef.current = null; keysRef.current = null
      setDb(null); setLockReason(reason); setPhase('locked')
    },
    async changePassphrase(oldPass, newPass) {
      await flush()
      try { await unwrapDEK(keysRef.current.pass, oldPass) } catch { throw new Error('รหัสผ่านเดิมไม่ถูกต้อง') }
      keysRef.current = { ...keysRef.current, pass: await wrapDEK(dekRef.current, newPass, KDF_ITER), u: new Date().toISOString() }
      const d = structuredClone(dbRef.current); audit(d, 'Passphrase changed (data key re-wrapped)')
      await persist(d); loaded(d)
    },
    async newRecoveryKit(pass) {
      await flush()
      try { await unwrapDEK(keysRef.current.pass, pass) } catch { throw new Error('รหัสผ่านไม่ถูกต้อง') }
      const rk = newRecoveryKey()
      keysRef.current = { ...keysRef.current, recovery: await wrapDEK(dekRef.current, normRecoveryKey(rk), RK_ITER), u: new Date().toISOString() }
      const d = structuredClone(dbRef.current); d.settings.recoveryKitAt = new Date().toISOString(); audit(d, 'New recovery key issued (previous recovery key revoked)')
      await persist(d); loaded(d); return rk
    },
    async wipeEverything() {
      clearTimeout(timer.current); pendingRef.current = null
      try { await idbDel(ENC_KEY) } catch { }
      try { await idbDel('presync') } catch { }
      await wipePlaintext()
      const nd = { ...devRef.current, hint: null, gdrive: { clientId: devRef.current.gdrive?.clientId } }; devRef.current = nd; setDevice(nd); await idbPut('device', nd)
      try { sessionStorage.removeItem('surgdb-gd-token'); localStorage.removeItem('surgdb-gd-token'); sessionStorage.removeItem('surgdb-resume') } catch { }
      dekRef.current = null; keysRef.current = null; setDb(null); setLegacyInfo(null); setPhase('setup')
    },
    // sign in on a fresh device from an encrypted backup file
    async restoreJoin(env, secret) {
      let r
      try { r = await openAny(env, secret) } catch { throw new Error('รหัสผ่าน / recovery key ของไฟล์ backup ไม่ถูกต้อง') }
      const data = hydrate(r.data)
      if (env.v === 2 && r.dek) {
        dekRef.current = r.dek; keysRef.current = env.keys
        audit(data, 'Signed in on this device from a backup file'); await persist(data); await wipePlaintext(); loaded(data); setPhase('open'); return
      }
      // old (v1) backup → new data key + recovery key
      const dek = await newDEK(), rk = newRecoveryKey()
      keysRef.current = { pass: await wrapDEK(dek, secret, KDF_ITER), recovery: await wrapDEK(dek, normRecoveryKey(rk), RK_ITER), u: new Date().toISOString() }; dekRef.current = dek
      data.settings.recoveryKitAt = new Date().toISOString(); audit(data, 'Signed in from an older backup file; new recovery key issued')
      await persist(data); await wipePlaintext(); loaded(data); setKit({ rk, reason: 'upgrade' }); setPhase('kit')
    },
    // backup = same envelope (opens with the passphrase OR recovery key in use at backup time)
    async sealBackup(data) { return seal2(dekRef.current, keysRef.current, data) },
    async openBackup(env, secret) { try { return (await openAny(env, secret)).data } catch { throw new Error('รหัสผ่าน / recovery key ของไฟล์ backup ไม่ถูกต้อง หรือไฟล์เสียหาย') } },
    // ── device sync ──
    async exportSync() {
      await flush()
      const d = structuredClone(dbRef.current), dv = devRef.current
      ;(d.sync.devices ||= {})[dv.id] = { name: dv.name, lastSeen: new Date().toISOString() }
      const bytes = await gz(syncPayload(d, dv.id, dv.name))
      const iv = randomBytes(12)
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dekRef.current, bytes)
      const env = { format: 'surgdb-sync', v: 1, from: dv.id, fromName: dv.name, created: new Date().toISOString(), n: d.operations.length, keys: keysRef.current, iv: b64(iv), ct: b64(ct) }
      const nd = { ...dv, lastOut: env.created }; devRef.current = nd; setDevice(nd); await idbPut('device', nd)
      return env
    },
    async readSync(env, pass) {
      if (env?.format !== 'surgdb-sync') throw new Error('ไม่ใช่ไฟล์ Sync ของ Surgical Database')
      let dek = dekRef.current, same = true
      try { if (!dek) throw 0; await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, dek, unb64(env.ct)) } catch {
        same = false
        if (!pass) { const e = new Error('NEED_PASS'); e.code = 'NEED_PASS'; throw e }
        try { dek = await unwrapDEK(env.keys.pass, pass) } catch { try { dek = await unwrapDEK(env.keys.recovery, normRecoveryKey(pass)) } catch { throw new Error('รหัสผ่านของเครื่องต้นทางไม่ถูกต้อง') } }
      }
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, dek, unb64(env.ct))
      return { payload: await gunz(new Uint8Array(pt)), dek, same }
    },
    async importSync(env, pass, opts = {}) {
      if (env.from === devRef.current.id) throw new Error('ไฟล์นี้สร้างจากเครื่องนี้เอง — ต้องเปิดในอีกเครื่อง')
      await flush()
      const { payload, same } = await this.readSync(env, pass)
      const cur = dbRef.current, via = opts.via || 'Sync file'
      // master reset ("use this device as master"): a newer epoch replaces local data; an older one is ignored
      const le = cur.sync?.epoch?.at || '', ie = payload.data.sync?.epoch?.at || ''
      if (ie > le) {
        await this.saveSnapshot(cur, `ก่อนรับข้อมูลหลักจาก “${env.fromName}”`, { from: env.fromName, deleted: cur.operations.length })
        const data = hydrate(structuredClone(payload.data))
        for (const k of Object.keys(cur.settings || {})) if (!SYNC_SETTINGS.includes(k)) data.settings[k] = cur.settings[k]
        data.drafts = cur.drafts
        ;(data.sync.devices ||= {})[env.from] = { name: env.fromName, lastSeen: env.created }
        if (same && env.keys?.u) keysRef.current = env.keys
        data.audit.unshift({ ts: new Date().toISOString(), user: data.settings.userName || 'user', role: data.settings.currentRole, action: 'IMPORT', entity: 'sync', entityId: env.from, summary: `${via}: adopted master data from “${env.fromName}” (${data.operations.length} operations); previous data kept as a snapshot` })
        loaded(data); await persist(data)
        return { adopted: true, changed: true, added: {}, updated: {}, deleted: {}, renumbered: 0, deduped: 0, from: env.fromName }
      }
      if (le && ie < le) return { skipped: 'older-epoch', changed: false, added: {}, updated: {}, deleted: {}, renumbered: 0, deduped: 0, from: env.fromName }
      const d = structuredClone(cur)
      const rep = mergeSync(d, payload.data, devRef.current.id)
      // mass-deletion guard: never apply a large deletion silently
      const delOps = rep.deleted.operations || 0
      if (!opts.force && delOps >= 5 && delOps >= 0.1 * cur.operations.length) {
        const e = new Error(`ข้อมูลจาก “${env.fromName}” จะลบ ${delOps} จาก ${cur.operations.length} เคส — ระบบหยุดไว้ให้ยืนยันก่อน`)
        e.code = 'MASS_DELETE'; e.count = delOps; e.total = cur.operations.length; e.from = env.fromName; throw e
      }
      const prevSeen = d.sync.devices?.[env.from]
      ;(d.sync.devices ||= {})[env.from] = { name: env.fromName, lastSeen: env.created }
      let passChanged = false
      if (same && env.keys?.u && (!keysRef.current.u || env.keys.u > keysRef.current.u)) { keysRef.current = env.keys; passChanged = true; d.settings.recoveryKitAt = payload.data.settings?.recoveryKitAt || d.settings.recoveryKitAt }
      const tot = o => Object.values(o).reduce((a, b) => a + b, 0)
      const changed = tot(rep.added) + tot(rep.updated) + tot(rep.deleted) + rep.renumbered + rep.deduped > 0 || passChanged
      if (!changed && opts.quiet) { if (!prevSeen || prevSeen.lastSeen !== env.created) { loaded(d); await persist(d) } return { ...rep, changed, passChanged, from: env.fromName } }
      const f = o => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ') || '0'
      const summary = `${via} from “${env.fromName}” (${env.created.slice(0, 16)}): added ${f(rep.added)}; updated ${f(rep.updated)}; deleted ${f(rep.deleted)}; renumbered ${rep.renumbered}; merged duplicates ${rep.deduped}${passChanged ? '; passphrase/recovery key updated from that device' : ''}`
      if (tot(rep.added) + tot(rep.deleted) + tot(rep.updated) > 0) await this.saveSnapshot(cur, `ก่อน sync จาก “${env.fromName}”`, { from: env.fromName, deleted: delOps, added: rep.added.operations || 0, updated: rep.updated.operations || 0 })
      if (changed || !opts.quiet) d.audit.unshift({ ts: new Date().toISOString(), user: d.settings.userName || 'user', role: d.settings.currentRole, action: 'IMPORT', entity: 'sync', entityId: env.from, summary })
      loaded(d); await persist(d)
      const nd = { ...devRef.current, lastIn: new Date().toISOString() }; devRef.current = nd; setDevice(nd); await idbPut('device', nd)
      return { ...rep, changed, passChanged, from: env.fromName }
    },
    // ── safety net: encrypted snapshots of this device's data taken before each sync that changes it ──
    async saveSnapshot(data, label, meta = {}) {
      try {
        const env = await seal2(dekRef.current, keysRef.current, data)
        const list = (await idbGet('presync')) || []
        list.unshift({ id: Math.random().toString(36).slice(2, 10), at: new Date().toISOString(), label, n: data.operations.length, ...meta, env })
        const keep = [...list.slice(0, 5), ...list.slice(5).filter(x => x.deleted > 0).slice(0, 3)] // last 5 + 3 older ones that deleted cases
        await idbPut('presync', keep)
      } catch (e) { console.warn('snapshot failed', e) }
    },
    async listSnapshots() { return ((await idbGet('presync')) || []).map(({ env, ...m }) => m) },
    async undoToSnapshot(id) {
      const list = (await idbGet('presync')) || [], x = list.find(s => s.id === id)
      if (!x) throw new Error('ไม่พบ snapshot นี้')
      const data = await open2(dekRef.current, x.env)
      await this.saveSnapshot(dbRef.current, 'ก่อนย้อนกลับ snapshot', { deleted: 0 })
      await this.restoreLocal(data, `undo sync → snapshot ${x.at.slice(0, 16)} (${x.label})`, { keepSeen: true })
    },
    // restore = this device only: no new tombstones, restored rows keep their own times, so newer data from other devices merges back
    async restoreLocal(raw, note = 'restore from backup', opts = {}) {
      await flush()
      const cur = dbRef.current
      const data = hydrate(structuredClone(raw))
      data.sync.epoch = cur.sync?.epoch // a restore never changes which device is master
      for (const k of Object.keys(cur.settings || {})) if (!SYNC_SETTINGS.includes(k)) data.settings[k] = cur.settings[k]
      data.audit = data.audit || []
      data.audit.unshift({ ts: new Date().toISOString(), user: data.settings.userName || 'user', role: data.settings.currentRole, action: 'IMPORT', entity: 'database', entityId: '-', summary: `${note} — this device only (${data.operations.length} operations)` })
      loaded(data); await persist(data)
      if (!opts.keepSeen && devRef.current.gdrive) { const nd = { ...devRef.current, gdrive: { ...devRef.current.gdrive, seen: {} } }; devRef.current = nd; setDevice(nd); await idbPut('device', nd) }
    },
    // make every other device take this device's data on their next sync
    async makeMaster() {
      await flush()
      await this.saveSnapshot(dbRef.current, 'ตอนตั้งเป็นเครื่องหลัก', { deleted: 0 })
      const d = structuredClone(dbRef.current), now = new Date().toISOString()
      d.sync.epoch = { id: Math.random().toString(36).slice(2, 10), at: now, dev: devRef.current.id, name: devRef.current.name }
      d.audit.unshift({ ts: now, user: d.settings.userName || 'user', role: d.settings.currentRole, action: 'UPDATE', entity: 'sync', entityId: devRef.current.id, summary: `This device (${devRef.current.name}) set as master — other devices will replace their data with this device's on next sync` })
      loaded(d); await persist(d)
    },
    // new device: adopt the other device's data key + data
    async join(env, pass) {
      const { payload, dek } = await this.readSync(env, pass)
      dekRef.current = dek; keysRef.current = env.keys
      const data = hydrate(payload.data)
      ;(data.sync.devices ||= {})[env.from] = { name: env.fromName, lastSeen: env.created }
      audit(data, `This device (${devRef.current.name}) joined via ${env._via || 'sync file'} from “${env.fromName}”`)
      await persist(data); await wipePlaintext(); loaded(data); setPhase('open')
      const nd = { ...devRef.current, lastIn: new Date().toISOString() }; devRef.current = nd; setDevice(nd); await idbPut('device', nd)
    },
    async flushNow() { await flush() },
    async patchDevice(patch) { const nd = { ...devRef.current, ...patch }; devRef.current = nd; setDevice(nd); await idbPut('device', nd); return nd },
    getDevice() { return devRef.current },
    async renameDevice(name) { const nd = { ...devRef.current, name: name.trim().slice(0, 40) || devRef.current.name }; devRef.current = nd; setDevice(nd); await idbPut('device', nd) },
  }), [persist, flush, commit])

  // ── auto-lock after inactivity ──
  const lastAct = useRef(Date.now())
  useEffect(() => {
    if (phase !== 'open') return
    const bump = () => { lastAct.current = Date.now() }
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove']
    evs.forEach(e => window.addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => {
      const min = +(dbRef.current?.settings?.autoLockMin ?? 10)
      if (min > 0 && Date.now() - lastAct.current > min * 60000) security.lock('auto')
    }, 10000)
    return () => { evs.forEach(e => window.removeEventListener(e, bump)); clearInterval(t) }
  }, [phase, security])
  useEffect(() => { const f = () => { if (pendingRef.current && dekRef.current) flush() }; window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f) }, [flush])

  const actions = useMemo(() => {
    const who = d => { const s = d.surgeons.find(x => x.id === d.settings.currentSurgeonId); return s ? `${s.id} ${s.name}` : 'unknown' }
    const log = (d, action, entity, entityId, summary) => {
      d.audit.unshift({ ts: new Date().toISOString(), user: who(d), role: d.settings.currentRole, action, entity, entityId, summary })
      if (d.audit.length > 5000) d.audit.length = 5000
    }
    return {
      upsertPatient(d, p) {
        let pt = p.id ? d.patients.find(x => x.id === p.id) : (p.hn ? d.patients.find(x => x.hn && x.hn.trim().toUpperCase() === p.hn.trim().toUpperCase()) : null)
        if (!pt) {
          d.counters.pt++
          pt = { id: uid(), studyId: `P-${pad(d.counters.pt, 5)}`, hn: p.hn || '', name: p.name || '', sex: p.sex || '' }
          d.patients.push(pt)
        } else Object.assign(pt, { hn: p.hn ?? pt.hn, name: p.name ?? pt.name, sex: p.sex || pt.sex })
        if (p.fu) pt.fu = { ...(pt.fu || {}), ...p.fu }
        return pt
      },
      saveOperation({ op, patient, complications }) {
        const cur = dbRef.current
        const n = cur.counters.op + 1
        const savedId = op.id || `OP-${(op.opDate || new Date().toISOString()).slice(0, 4)}-${pad(n, 4)}`
        commit(d => {
          const pt = actions.upsertPatient(d, patient)
          const now = new Date().toISOString()
          let rec = op.id ? d.operations.find(o => o.id === op.id) : null
          if (rec) {
            Object.assign(rec, op, { patientId: pt.id, updatedAt: now, updatedBy: who(d) })
            log(d, 'UPDATE', 'operation', rec.id, `${op.operationName}`)
          } else {
            d.counters.op = Math.max(d.counters.op + 1, n)
            rec = { ...op, id: savedId, patientId: pt.id, createdAt: now, createdBy: who(d), updatedAt: now }
            d.operations.push(rec)
            log(d, 'CREATE', 'operation', rec.id, `${op.operationName}`)
          }
          const keep = new Set()
          for (const c of complications) {
            if (c.id && d.complications.find(x => x.id === c.id)) {
              Object.assign(d.complications.find(x => x.id === c.id), c, { operationId: rec.id })
            } else {
              d.counters.cx++
              const n = { ...c, id: `CX-${pad(d.counters.cx, 5)}`, operationId: rec.id }
              d.complications.push(n); c.id = n.id
              log(d, 'CREATE', 'complication', n.id, `${rec.id} ${c.type} CD ${c.grade}`)
            }
            keep.add(c.id)
          }
          const removed = d.complications.filter(x => x.operationId === rec.id && !keep.has(x.id))
          removed.forEach(x => log(d, 'DELETE', 'complication', x.id, `${rec.id} ${x.type}`))
          d.complications = d.complications.filter(x => x.operationId !== rec.id || keep.has(x.id))
          return d
        })
        return savedId
      },
      // delete by sync identity (display IDs can collide briefly between devices); returns what Undo needs
      deleteOperation(id, sid) {
        let undo = null
        commit(d => {
          const op = d.operations.find(o => (sid ? o._sid === sid : o.id === id))
          if (!op) return d
          const cx = d.complications.filter(c => c.operationId === op.id)
          undo = { op: structuredClone(op), cx: structuredClone(cx) }
          d.operations = d.operations.filter(o => o !== op)
          d.complications = d.complications.filter(c => c.operationId !== op.id)
          log(d, 'DELETE', 'operation', op.id, op.operationName || '')
          return d
        })
        return undo
      },
      undoDelete(u) {
        if (!u) return
        commit(d => {
          if (d.operations.some(o => o._sid === u.op._sid)) return d
          d.operations.push(u.op); d.complications.push(...u.cx)
          log(d, 'CREATE', 'operation', u.op.id, `Undo delete — ${u.op.operationName || ''}`)
          return d
        })
      },
      saveReflection(r) {
        commit(d => {
          if (r.id && d.reflections.find(x => x.id === r.id)) { Object.assign(d.reflections.find(x => x.id === r.id), r); log(d, 'UPDATE', 'reflection', r.id, r.operation || '') }
          else { d.counters.rf++; const n = { ...r, id: `RF-${pad(d.counters.rf, 4)}` }; d.reflections.push(n); log(d, 'CREATE', 'reflection', n.id, r.operation || '') }
          return d
        })
      },
      deleteReflection(id) { commit(d => { d.reflections = d.reflections.filter(x => x.id !== id); log(d, 'DELETE', 'reflection', id, ''); return d }) },
      setSelfScore(ym, score, note) { commit(d => { d.selfScores[ym] = { score, note }; return d }) },
      saveSurgeon(s) {
        commit(d => {
          if (s.id && d.surgeons.find(x => x.id === s.id)) Object.assign(d.surgeons.find(x => x.id === s.id), s)
          else { d.counters.sg++; d.surgeons.push({ active: true, ...s, id: `S-${pad(d.counters.sg, 3)}` }) }
          log(d, s.id ? 'UPDATE' : 'CREATE', 'surgeon', s.id || 'new', s.name); return d
        })
      },
      setSettings(patch) { commit(d => { d.settings = { ...d.settings, ...patch }; return d }) },
      setCatalog(cat) { commit(d => { d.catalog = cat; log(d, 'UPDATE', 'catalog', '-', `${cat.length} items`); return d }) },
      setDraft(k, v) { commit(d => { d.drafts = { ...(d.drafts || {}) }; if (v === null) delete d.drafts[k]; else d.drafts[k] = v; return d }) },
      replaceAll(newDb, note = 'restore') { commit(() => { const d = hydrate(newDb); d.audit = d.audit || []; log(d, 'IMPORT', 'database', '-', note); return d }) },
      loadDemo() { commit(d => { mergeImport(d, demoRecords(d.settings.currentSurgeonId), actions.upsertPatient); log(d, 'IMPORT', 'database', '-', 'Loaded demo dataset (40 synthetic operations, HN DEMO-xxxx)'); return d }) },
      removeDemo() { commit(d => { const ids = new Set(d.operations.filter(o => o.source === 'DEMO').map(o => o.id)); d.operations = d.operations.filter(o => !ids.has(o.id)); d.complications = d.complications.filter(c => !ids.has(c.operationId)); const used = new Set(d.operations.map(o => o.patientId)); d.patients = d.patients.filter(p => !/^DEMO-/.test(p.hn) || used.has(p.id)); log(d, 'DELETE', 'database', '-', `Removed demo dataset (${ids.size} operations)`); return d }) },
      mutate(fn, auditNote) { commit(d => { fn(d); if (auditNote) log(d, 'IMPORT', 'database', '-', auditNote); return d }) },
      saveFollowUp(patientId, fu, opId, oncPatch) {
        commit(d => {
          const pt = d.patients.find(x => x.id === patientId); if (pt) pt.fu = { ...(pt.fu || {}), ...fu, updatedAt: new Date().toISOString() }
          const op = d.operations.find(x => x.id === opId); if (op && oncPatch) op.onc = { ...(op.onc || {}), ...oncPatch }
          log(d, 'UPDATE', 'follow-up', opId || patientId, `vital=${fu.vital || ''} last_fu=${fu.last_fu_date || ''}${oncPatch?.rec_status ? ' rec=' + oncPatch.rec_status : ''}`)
          return d
        })
      },
      addCause(name) {
        const n = (name || '').trim(); if (!n) return
        commit(d => { const cur = d.settings.customCauses || []; if (!cur.some(x => x.toLowerCase() === n.toLowerCase())) { d.settings.customCauses = [...cur, n]; log(d, 'CREATE', 'complication cause', '-', n) } return d })
      },
      removeCause(name) { commit(d => { d.settings.customCauses = (d.settings.customCauses || []).filter(x => x !== name); log(d, 'DELETE', 'complication cause', '-', name); return d }) },
      logEvent(action, entity, summary) { commit(d => { log(d, action, entity, '-', summary); return d }) },
      markBackup() { commit(d => { d.settings.lastBackupAt = new Date().toISOString(); return d }) },
    }
  }, [commit])
  actionsRef.current = actions

  return { db, actions, saveState, Ctx, phase, security, legacyInfo, kit, lockReason, device }
}
export { Ctx }
