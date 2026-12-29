// ── Device-to-device sync (record-level merge, last-writer-wins) ──
// Every synced record carries: _sid (immutable sync identity), _u (last-modified ISO time), _dev (device that modified it).
// Deletions are tombstones in d.sync.tomb["coll:sid"] = ISO time. Human-readable IDs (OP-2026-0001…) may collide
// between devices; collisions are renumbered on the receiving side and references repaired.

export const COLLS = ['patients', 'operations', 'complications', 'reflections', 'surgeons', 'catalog']
export const SYNC_SETTINGS = ['currentSurgeonId', 'currentRole', 'institution', 'siteCode', 'specialtyEnabled', 'userName', 'userEmail', 'importMappings', 'customCauses', 'backupRemindDays', 'procTemplates', 'customComorbidities', 'procModules', 'addonFields', 'calendar', 'calStatus']
const EPOCH = '1970-01-01T00:00:00.000Z'
const rid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
const pad = (n, w) => String(n).padStart(w, '0')
const strip = (k, v) => (k === '_u' || k === '_dev' ? undefined : v)
const sig = r => JSON.stringify(r, strip)

export function emptySync() { return { tomb: {}, ks: {}, settingsU: EPOCH, alias: {} } }

// give every record a sync identity (idempotent); pre-existing records get the epoch so any real edit wins
export function ensureSyncMeta(d) {
  d.sync = { ...emptySync(), ...(d.sync || {}) }
  for (const c of COLLS) for (const r of d[c] || []) { if (!r._sid) r._sid = rid(); if (!r._u) r._u = EPOCH }
  const opSid = Object.fromEntries((d.operations || []).map(o => [o.id, o._sid]))
  for (const x of d.complications || []) if (!x._opSid && opSid[x.operationId]) x._opSid = opSid[x.operationId]
  return d
}

// snapshot of record signatures, used to detect what a commit changed
export function snapshot(d) {
  const s = {}
  for (const c of COLLS) for (const r of d[c] || []) s[`${c}:${r._sid}`] = sig(r)
  for (const [k, v] of Object.entries(d.selfScores || {})) s[`selfScores:${k}`] = JSON.stringify(v)
  s.settings = JSON.stringify(SYNC_SETTINGS.map(k => d.settings?.[k] ?? null))
  return s
}

// stamp records that changed since `prev` snapshot; tombstone deleted ones. Returns new snapshot.
export let lastStampCount = 0
export function stampChanges(d, prev, dev) {
  ensureSyncMeta(d); let n = 0
  const now = new Date().toISOString(), seen = new Set()
  const opSid = Object.fromEntries(d.operations.map(o => [o.id, o._sid]))
  for (const x of d.complications) { const s = opSid[x.operationId]; if (s && x._opSid !== s) x._opSid = s }
  for (const c of COLLS) for (const r of d[c]) {
    const k = `${c}:${r._sid}`; seen.add(k)
    if (prev[k] !== sig(r)) { n++; r._u = now; r._dev = dev; if (prev[k] === undefined && !r._c) r._c = now; delete d.sync.tomb[k] }
  }
  for (const [kk, v] of Object.entries(d.selfScores || {})) { const k = `selfScores:${kk}`; seen.add(k); if (prev[k] !== JSON.stringify(v)) { n++; d.sync.ks[k] = now } }
  for (const k of Object.keys(prev)) if (!seen.has(k) && k !== 'settings') { n++; d.sync.tomb[k] = now }
  const st = JSON.stringify(SYNC_SETTINGS.map(k => d.settings?.[k] ?? null))
  if (prev.settings !== undefined && prev.settings !== st) { n++; d.sync.settingsU = now }
  lastStampCount = n
  return snapshot(d)
}

const numOf = (id, re) => { const m = re.exec(id || ''); return m ? +m[1] : 0 }
const RE = { operations: /^OP-\d{4}-(\d+)$/, complications: /^CX-(\d+)$/, reflections: /^RF-(\d+)$/, surgeons: /^S-(\d+)$/, patients: /^P-(\d+)$/ }

// merge `inc` (another device's full data) into `d` (local, mutated). Returns a report.
export function mergeSync(d, inc, dev) {
  ensureSyncMeta(d); inc = ensureSyncMeta(structuredClone(inc))
  const now = new Date().toISOString()
  const rep = { added: {}, updated: {}, deleted: {}, renumbered: 0, deduped: 0 }
  const bump = (o, c) => { o[c] = (o[c] || 0) + 1 }
  const alias = d.sync.alias
  const A = s => alias[s] || s

  // tombstones (incoming) — union, later time wins
  for (const [k, t] of Object.entries(inc.sync.tomb || {})) if (!d.sync.tomb[k] || d.sync.tomb[k] < t) d.sync.tomb[k] = t

  const pidMap = {}, sgMap = {}
  // integrity baseline: cases whose patient is missing (should be 0; never allow a merge to increase it)
  const orphansOf = x => { const ids = new Set(x.patients.map(p => p.id)); return x.operations.filter(o => !ids.has(o.patientId)).length }
  const orphBefore = orphansOf(d)
  const gone = { patients: new Map() } // patients removed by tombstones in this merge (by id), for repair below
  const order = ['surgeons', 'catalog', 'patients', 'operations', 'complications', 'reflections']
  for (const c of order) {
    const loc = d[c] = d[c] || []
    const bySid = new Map(loc.map(r => [r._sid, r]))
    const byId = new Map(loc.map(r => [r.id, r]))
    // records the sender holds as separate rows — never collapse one of them onto another (dedupe asymmetry)
    const incSids = new Set((inc[c] || []).map(r => A(r._sid)))
    const free = x => !incSids.has(x._sid)
    // local rows that a live incoming row stands for (re-created under a new id, e.g. Excel "replace" / backup restore):
    // a tombstone of the old id must not delete them while the sender still has the case
    const rescued = new Set(), matched = new Set() // matched: local rows the sender still holds live
    // operations de-duplication is one-to-one and only for unambiguous matches: when several cases share
    // HN + date + operation name (e.g. month-only dates estimated to the 1st), they are paired in display-ID order
    // only if both sides hold the same number of them; otherwise none is merged (a visible duplicate beats a silent loss)
    const opKey = o => `${o.opDate || ''}|${(o.operationName || '').trim().toLowerCase()}|${o.patientId}`
    const pairs = new Map(), claimed = new Set()
    if (c === 'operations') {
      const groups = new Map()
      for (const r of inc[c] || []) {
        if (bySid.has(A(r._sid))) continue
        const k = opKey({ ...r, patientId: pidMap[r.patientId] || r.patientId })
        groups.set(k, [...(groups.get(k) || []), r])
      }
      for (const [k, g] of groups) {
        const cands = loc.filter(o => free(o) && opKey(o) === k)
        if (!cands.length || cands.length !== g.length) continue
        const byIdOrd = (a, b) => (a.id || '').localeCompare(b.id || '', undefined, { numeric: true }) || ((a._c || '') < (b._c || '') ? -1 : 1)
        g.sort(byIdOrd); cands.sort(byIdOrd)
        g.forEach((r, i) => pairs.set(r._sid, cands[i]))
      }
    }
    for (let r of inc[c] || []) {
      const raw = r._sid
      r = { ...r, _sid: A(raw) }
      if (c === 'patients') { /* patient id is random → keep; map later */ }
      if (c === 'operations') { r.patientId = pidMap[r.patientId] || r.patientId; r.surgeons = (r.surgeons || []).map(s => ({ ...s, surgeonId: sgMap[s.surgeonId] || s.surgeonId })) }
      if (c === 'complications' && r._opSid) r._opSid = A(r._opSid)
      // tombstone of this exact record; the record it was merged into only counts once that one is gone locally
      const tomb = d.sync.tomb[`${c}:${raw}`] || (r._sid !== raw && !bySid.has(r._sid) ? d.sync.tomb[`${c}:${r._sid}`] : undefined)
      if (tomb && tomb >= (r._u || EPOCH)) continue
      let cur = bySid.get(r._sid)
      // de-duplicate records created independently on two devices (e.g. same Excel imported twice)
      if (!cur && c === 'patients' && r.hn) { cur = loc.find(p => free(p) && p.hn && p.hn.trim().toUpperCase() === r.hn.trim().toUpperCase()); if (cur) { alias[r._sid] = cur._sid; rep.deduped++ } }
      if (!cur && c === 'operations' && d.patients.some(p => p.id === r.patientId)) {
        const m = pairs.get(raw)
        if (m && !claimed.has(m._sid) && loc.includes(m)) { cur = m; claimed.add(m._sid); alias[r._sid] = cur._sid; rep.deduped++ }
      }
      if (!cur && c === 'catalog') { cur = loc.find(x => x.id === r.id && x.name === r.name); if (cur) alias[r._sid] = cur._sid }
      if (!cur && c === 'reflections') { cur = loc.find(x => x.date === r.date && x.operation === r.operation && (x.text || '') === (r.text || '')); if (cur) alias[r._sid] = cur._sid }
      if (!cur && c === 'surgeons') { cur = loc.find(s => s.name && s.name === r.name); if (cur) { alias[r._sid] = cur._sid } }
      if (!cur && c === 'complications') { cur = loc.find(x => x._opSid && x._opSid === r._opSid && x.type === r.type && x.grade === r.grade && (x.detail || '') === (r.detail || '')); if (cur) alias[r._sid] = cur._sid }
      if (cur) {
        matched.add(cur._sid)
        if (cur._sid !== raw) rescued.add(cur._sid)
        if (c === 'patients') pidMap[r.id] = cur.id
        if (c === 'surgeons') sgMap[r.id] = cur.id
        if ((r._u || EPOCH) > (cur._u || EPOCH)) {
          const next = { ...r, _sid: cur._sid }
          if (c === 'patients') next.id = cur.id
          if (c === 'surgeons') { next.id = cur.id }
          Object.keys(cur).forEach(k => delete cur[k]); Object.assign(cur, next)
          byId.set(cur.id, cur); bump(rep.updated, c)
        }
        continue
      }
      // new record
      const n = { ...r }
      if (c === 'patients' && loc.some(p => p.id === n.id)) { const old = n.id; n.id = rid(); pidMap[old] = n.id }
      if (c === 'surgeons' && byId.has(n.id)) { const old = n.id; d.counters.sg = Math.max(d.counters.sg, ...loc.map(o => numOf(o.id, RE.surgeons))) + 1; n.id = `S-${pad(d.counters.sg, 3)}`; sgMap[old] = n.id; n._u = now; n._dev = dev; rep.renumbered++ }
      if (c === 'catalog' && byId.has(n.id)) { n.id = `${n.id}-${n._sid.slice(0, 4)}` }
      loc.push(n); bySid.set(n._sid, n); byId.set(n.id, n); bump(rep.added, c)
    }
    // apply tombstones to local — including a deletion of a record that was merged into a local one (alias)
    // (only when every record merged into it is deleted: a re-created copy that is still alive keeps the case)
    const viaAlias = {}, alive = new Set()
    for (const [s0, t0] of Object.entries(alias)) {
      const tt = d.sync.tomb[`${c}:${s0}`]
      if (!tt) alive.add(t0); else if (!viaAlias[t0] || viaAlias[t0] < tt) viaAlias[t0] = tt
    }
    for (const t0 of alive) delete viaAlias[t0]
    for (const t0 of matched) delete viaAlias[t0]
    const keep = loc.filter(r => {
      const k = `${c}:${r._sid}`, t = [d.sync.tomb[k], viaAlias[r._sid]].filter(Boolean).sort().pop()
      if (t && rescued.has(r._sid)) { delete d.sync.tomb[k]; return true }
      const del = t && t >= (r._u || EPOCH)
      if (del && !d.sync.tomb[k]) d.sync.tomb[k] = t // a deletion learnt through an alias becomes this record's own, so it reaches every device
      if (del) { bump(rep.deleted, c); if (c === 'patients') gone.patients.set(r.id, r) }
      return !del
    })
    d[c] = keep
    // display-ID collisions: deterministic winner (earliest created, then _sid) keeps the ID on every device; others renumbered
    const field = c === 'patients' ? 'studyId' : 'id'
    if (RE[c] && c !== 'surgeons') {
      const groups = {}; d[c].forEach(r => { const v = r[field]; if (v) (groups[v] = groups[v] || []).push(r) })
      for (const g of Object.values(groups)) {
        if (g.length < 2) continue
        g.sort((a, b) => ((a._c || EPOCH) + a._sid < (b._c || EPOCH) + b._sid ? -1 : 1))
        for (const r of g.slice(1)) {
          const key = { operations: 'op', complications: 'cx', reflections: 'rf', patients: 'pt' }[c]
          d.counters[key] = Math.max(...d[c].map(o => numOf(o[field], RE[c]))) + 1
          r[field] = c === 'operations' ? `OP-${(r.opDate || now).slice(0, 4)}-${pad(d.counters.op, 4)}` : c === 'complications' ? `CX-${pad(d.counters.cx, 5)}` : c === 'reflections' ? `RF-${pad(d.counters.rf, 4)}` : `P-${pad(d.counters.pt, 5)}`
          r._u = now; r._dev = dev; rep.renumbered++
        }
      }
    }
  }
  // repair complication → operation links by sync identity
  const opBySid = new Map(d.operations.map(o => [o._sid, o]))
  for (const x of d.complications) { const o = x._opSid && opBySid.get(A(x._opSid)); if (o && x.operationId !== o.id) x.operationId = o.id }
  d.complications = d.complications.filter(x => d.operations.some(o => o.id === x.operationId))

  // self-scores (key → value), per-key LWW
  for (const [k, v] of Object.entries(inc.selfScores || {})) {
    const key = `selfScores:${k}`, ti = inc.sync.ks[key] || EPOCH, tl = d.sync.ks[key] || EPOCH, tomb = d.sync.tomb[key]
    if (tomb && tomb >= ti) { delete d.selfScores[k]; continue }
    if (!(k in d.selfScores) || ti > tl) { d.selfScores[k] = v; d.sync.ks[key] = ti }
  }
  for (const k of Object.keys(d.selfScores)) { const t = d.sync.tomb[`selfScores:${k}`]; if (t && t >= (d.sync.ks[`selfScores:${k}`] || EPOCH)) delete d.selfScores[k] }
  // settings (whitelisted keys), whole-block LWW
  if ((inc.sync.settingsU || EPOCH) > (d.sync.settingsU || EPOCH)) { SYNC_SETTINGS.forEach(k => { if (inc.settings?.[k] !== undefined) d.settings[k] = inc.settings[k] }); d.sync.settingsU = inc.sync.settingsU }
  // integrity: a patient still referenced by a case is never deleted (e.g. removed on one device while a case was added on another)
  const ptIds = new Set(d.patients.map(p => p.id))
  for (const o of d.operations) {
    if (ptIds.has(o.patientId)) continue
    const p = gone.patients.get(o.patientId)
    if (p) { delete d.sync.tomb[`patients:${p._sid}`]; p._u = now; p._dev = dev; d.patients.push(p); ptIds.add(p.id); rep.deleted.patients-- }
  }
  if (orphansOf(d) > orphBefore) {
    const e = new Error(`Sync หยุดเพื่อป้องกันข้อมูลเสียหาย — ข้อมูลจากอีกเครื่องจะทำให้ ${orphansOf(d) - orphBefore} เคสไม่มีข้อมูลผู้ป่วย`)
    e.code = 'INTEGRITY'; throw e
  }
  if (sgMap[d.settings.currentSurgeonId]) d.settings.currentSurgeonId = sgMap[d.settings.currentSurgeonId]
  // audit: union
  const seen = new Set(d.audit.map(a => `${a.ts}|${a.action}|${a.entityId}|${a.summary}`))
  for (const a of inc.audit || []) { const k = `${a.ts}|${a.action}|${a.entityId}|${a.summary}`; if (!seen.has(k)) { d.audit.push(a); seen.add(k) } }
  d.audit.sort((a, b) => (a.ts < b.ts ? 1 : -1)); if (d.audit.length > 5000) d.audit.length = 5000
  // counters never go backwards
  d.counters.op = Math.max(d.counters.op, inc.counters?.op || 0, ...d.operations.map(o => numOf(o.id, RE.operations)))
  d.counters.cx = Math.max(d.counters.cx, inc.counters?.cx || 0, ...d.complications.map(o => numOf(o.id, RE.complications)))
  d.counters.rf = Math.max(d.counters.rf, inc.counters?.rf || 0, ...d.reflections.map(o => numOf(o.id, RE.reflections)))
  d.counters.pt = Math.max(d.counters.pt, inc.counters?.pt || 0, ...d.patients.map(o => numOf(o.studyId, RE.patients)))
  d.counters.sg = Math.max(d.counters.sg, inc.counters?.sg || 0, ...d.surgeons.map(o => numOf(o.id, RE.surgeons)))
  return rep
}

// payload sent to other devices (drafts and device-local settings excluded)
export function syncPayload(d, dev, devName) {
  const { drafts, ...rest } = d
  return { format: 'surgdb-sync', v: 1, from: dev, fromName: devName, created: new Date().toISOString(), data: rest }
}

export async function gz(obj) {
  const s = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}
export async function gunz(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return JSON.parse(await new Response(s).text())
}
