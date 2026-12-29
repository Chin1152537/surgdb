import { deriveOp } from './store'
import { matchCatalog } from './constants'

export const num = v => (v === '' || v === null || v === undefined || isNaN(+v)) ? null : +v
export function describe(values) {
  const v = values.map(num).filter(x => x !== null).sort((a, b) => a - b)
  const n = v.length
  if (!n) return { n: 0, mean: null, sd: null, median: null, q1: null, q3: null, min: null, max: null }
  const mean = v.reduce((a, b) => a + b, 0) / n
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0
  const q = p => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return v[lo] + (v[hi] - v[lo]) * (i - lo) } // type-7 (R default)
  return { n, mean, sd, median: q(0.5), q1: q(0.25), q3: q(0.75), min: v[0], max: v[n - 1] }
}
export const rate = (num_, den) => ({ num: num_, den, pct: den ? (num_ / den) * 100 : null })
export const fmt = (x, d = 1) => (x === null || x === undefined || isNaN(x)) ? '–' : (+x).toFixed(d)
export const fmtPct = r => r.pct === null ? '–' : `${r.pct.toFixed(1)}%`
export const fmtRate = r => `${r.num}/${r.den}${r.den ? ` (${r.pct.toFixed(1)}%)` : ''}`

export function buildDerived(db) {
  const cxByOp = {}
  for (const c of db.complications) (cxByOp[c.operationId] ||= []).push(c)
  const ptById = Object.fromEntries(db.patients.map(p => [p.id, p]))
  return db.operations.map(o => {
    const d = deriveOp(o, cxByOp)
    d.patient = ptById[o.patientId] || {}
    d.sex = o.sex || d.patient.sex
    d.procedureIds = o.procedureOverride?.length ? o.procedureOverride : matchCatalog(o, db.catalog)
    // additional procedures in the same operation: each earns logbook credit (own role if given, else the case role)
    d.procCredits = [{ ids: d.procedureIds, role: null }, ...(o.extraProcedures || []).filter(x => x.name?.trim()).map(x => ({ ids: matchCatalog({ ...o, operationName: x.name }, db.catalog), role: x.role || null, name: x.name }))]
    d.allProcIds = [...new Set(d.procCredits.flatMap(c => c.ids))]
    return d
  }).sort((a, b) => (b.opDate || '').localeCompare(a.opDate || ''))
}

export const EMPTY_FILTER = { year: '', month: '', subspecialty: '', surgeon: '', procedure: '', urgency: '', approach: '', role: '', q: '' }
export function applyFilter(ops, f) {
  const q = (f.q || '').toLowerCase()
  return ops.filter(o =>
    (!f.year || o.year === +f.year) &&
    (!f.month || o.month === +f.month) &&
    (!f.subspecialty || o.subspecialty === f.subspecialty) &&
    (!f.surgeon || (o.surgeons || []).some(s => s.surgeonId === f.surgeon)) &&
    (!f.procedure || (o.allProcIds || o.procedureIds || []).includes(f.procedure)) &&
    (!f.urgency || o.urgency === f.urgency) &&
    (!f.approach || o.approach === f.approach) &&
    (!f.role || o.myRole === f.role) &&
    (!q || [o.id, o.operationName, ...(o.extraProcedures || []).map(x => x.name), o.diagnosis, o.patient?.hn, o.patient?.name, o.patient?.studyId, o.pathology].some(x => (x || '').toLowerCase().includes(q)))
  )
}

export function summary(ops) {
  const n = ops.length
  return {
    n,
    anyCx: rate(ops.filter(o => o.anyCx).length, n),
    majorCx: rate(ops.filter(o => o.majorCx).length, n),
    reop: rate(ops.filter(o => o.reoperation).length, n),
    readmit: rate(ops.filter(o => o.readmission30d).length, n),
    death: rate(ops.filter(o => o.death).length, n),
    conversion: rate(ops.filter(o => o.conversion).length, ops.filter(o => ['Laparoscopic', 'Robotic', 'Endoscopic'].includes(o.approach)).length),
    opTime: describe(ops.map(o => o.opTime)),
    ebl: describe(ops.map(o => o.ebl)),
    los: describe(ops.map(o => o.los)),
    fuComplete: rate(ops.filter(o => o.followUpComplete).length, n),
  }
}

export function groupBy(ops, keyFn) {
  const m = new Map()
  for (const o of ops) { const k = keyFn(o); if (k === null || k === undefined || k === '') continue; if (!m.has(k)) m.set(k, []); m.get(k).push(o) }
  return m
}
