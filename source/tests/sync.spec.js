// Merge-logic tests for multi-device sync (pure logic, no browser).
// Each scenario replays a real incident so it can never come back silently.
import { test, expect } from '@playwright/test'
import { ensureSyncMeta, snapshot, stampChanges, mergeSync } from '../src/lib/sync.js'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const clone = x => structuredClone(x)
const empty = () => ensureSyncMeta({ patients: [], operations: [], complications: [], reflections: [], surgeons: [], catalog: [], selfScores: {}, settings: {}, counters: { op: 0, cx: 0, rf: 0, sg: 1, pt: 0 }, audit: [] })

// a device = data + commit snapshot, like the app store
function device(id, data = empty()) { return { id, d: data, snap: snapshot(data) } }
function commit(dev, fn) { fn(dev.d); dev.snap = stampChanges(dev.d, dev.snap, dev.id) }
// every device must keep the same number of cases AND every case must still have its patient
function intact(dev, ops, pts, label) {
  expect(dev.d.operations, `${label}: operations`).toHaveLength(ops)
  expect(dev.d.patients, `${label}: patients`).toHaveLength(pts)
  const ids = new Set(dev.d.patients.map(p => p.id))
  expect(dev.d.operations.filter(o => !ids.has(o.patientId)), `${label}: orphaned cases`).toEqual([])
}
function pull(dev, from) { const rep = mergeSync(dev.d, clone(from.d), dev.id); dev.snap = snapshot(dev.d); return rep }

let n = 0
function addCase(d, { hn, date = '2026-11-01', name = 'Laparoscopic cholecystectomy' } = {}) {
  n++
  const pid = `pt${n}`, h = hn || `HN${n}`
  let p = d.patients.find(x => x.hn === h)
  if (!p) { p = { id: pid, hn: h, studyId: `P-${String(n).padStart(5, '0')}` }; d.patients.push(p) }
  d.counters.op++
  d.operations.push({ id: `OP-2026-${String(d.counters.op).padStart(4, '0')}`, patientId: p.id, opDate: date, operationName: name })
}
// Excel "replace all" / backup restore: same cases re-created under new sync ids
function recreateAll(d) {
  const ops = d.operations.map(o => ({ ...o })), pts = d.patients.map(p => ({ ...p }))
  d.operations = []; d.patients = []
  for (const p of pts) { delete p._sid; delete p._u; d.patients.push(p) }
  for (const o of ops) { delete o._sid; delete o._u; delete o._c; d.operations.push(o) }
}

test.beforeEach(({}, info) => { test.skip(!info.project.name.endsWith('desktop')) })

test('replace-import on one device must not wipe the others (incident 2026-12-08: 167 → 3)', async () => {
  const pc = device('pc'); commit(pc, d => { for (let i = 0; i < 167; i++) addCase(d) })
  await sleep(5)
  const pad = device('ipad', clone(pc.d)); pad.snap = snapshot(pad.d)
  await sleep(5)
  commit(pad, d => recreateAll(d))                // iPad: "แทนที่ข้อมูลทั้งหมด"
  expect(pad.d.operations).toHaveLength(167)
  await sleep(5)
  pull(pc, pad); intact(pc, 167, 167, 'PC after pulling iPad')
  await sleep(5)
  pull(pad, pc); intact(pad, 167, 167, 'iPad after pulling PC')
  await sleep(5)
  pull(pc, pad); intact(pc, 167, 167, 'PC second round')
  const phone = device('iphone'); pull(phone, pc); pull(phone, pad)
  intact(phone, 167, 167, 'fresh iPhone joining')
})

test('two distinct same-day cases (same HN + operation) stay two on every device', async () => {
  const pad = device('ipad'); commit(pad, d => { addCase(d, { hn: 'X1', date: '2026-12-08' }); addCase(d, { hn: 'X1', date: '2026-12-08' }) })
  expect(pad.d.operations).toHaveLength(2)
  const phone = device('iphone'); pull(phone, pad)
  expect(phone.d.operations).toHaveLength(2)
  await sleep(5); pull(pad, phone); expect(pad.d.operations).toHaveLength(2)
})

test('a real deletion still propagates', async () => {
  const pc = device('pc'); commit(pc, d => { for (let i = 0; i < 5; i++) addCase(d) })
  const phone = device('iphone'); pull(phone, pc)
  await sleep(5)
  commit(phone, d => { d.operations = d.operations.filter(o => o.id !== 'OP-2026-0003') })
  await sleep(5)
  pull(pc, phone); expect(pc.d.operations).toHaveLength(4)
  pull(phone, pc); expect(phone.d.operations).toHaveLength(4)
})

test('edit after a deletion elsewhere keeps the case (restore path)', async () => {
  const pc = device('pc'); commit(pc, d => { for (let i = 0; i < 3; i++) addCase(d) })
  const phone = device('iphone'); pull(phone, pc)
  await sleep(5); commit(phone, d => { d.operations = d.operations.filter(o => o.id !== 'OP-2026-0002') })
  await sleep(5); commit(pc, d => { d.operations.find(o => o.id === 'OP-2026-0002').note = 'restored' })
  await sleep(5); pull(pc, phone); expect(pc.d.operations).toHaveLength(3)
  pull(phone, pc); expect(phone.d.operations).toHaveLength(3)
})

test('same case entered independently on two devices merges into one', async () => {
  const pc = device('pc'); commit(pc, d => addCase(d, { hn: 'D1', date: '2026-12-01' }))
  const pad = device('ipad'); commit(pad, d => addCase(d, { hn: 'D1', date: '2026-12-01' }))
  await sleep(5); pull(pc, pad); expect(pc.d.operations).toHaveLength(1)
  pull(pad, pc); expect(pad.d.operations).toHaveLength(1)
})

test('deleting a case that was merged from a duplicate does not resurrect it', async () => {
  const pc = device('pc'); commit(pc, d => addCase(d, { hn: 'D2', date: '2026-12-02' }))
  const pad = device('ipad'); commit(pad, d => addCase(d, { hn: 'D2', date: '2026-12-02' }))
  await sleep(5); pull(pc, pad)
  await sleep(5); commit(pc, d => { d.operations = [] })
  await sleep(5); pull(pc, pad); expect(pc.d.operations).toHaveLength(0)
})

// ── integration: the real Excel import code path (mergeImport), not a simulation ──
import { mergeImport } from '../src/lib/importExcel.js'
const upsertPatient = (d, p) => { // same rules as store.upsertPatient
  let pt = p.hn ? d.patients.find(x => x.hn && x.hn.trim().toUpperCase() === p.hn.trim().toUpperCase()) : null
  if (!pt) { d.counters.pt++; pt = { id: Math.random().toString(36).slice(2), studyId: `P-${String(d.counters.pt).padStart(5, '0')}`, hn: p.hn || '', name: p.name || '', sex: p.sex || '' }; d.patients.push(pt) }
  return pt
}
function excel(nCases) {
  const res = { patients: [], operations: [], complications: [], reflections: [], selfScores: {}, catalogTargets: [] }
  for (let i = 0; i < nCases; i++) {
    const k = `k${i % Math.ceil(nCases * 0.9)}` // some patients have 2 operations
    if (!res.patients.some(p => p._key === k)) res.patients.push({ _key: k, hn: `H${k}`, name: '', sex: 'Male' })
    res.operations.push({ _ptKey: k, opDate: `2026-${String(1 + (i % 11)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')}`, operationName: i % 2 ? 'Laparoscopic appendectomy' : 'Laparoscopic cholecystectomy' })
  }
  return res
}

test('Excel "replace all" on iPad (real mergeImport) keeps every case on PC and iPhone', async () => {
  const pc = device('pc'); commit(pc, d => mergeImport(d, excel(167), upsertPatient))
  const ops = pc.d.operations.length, pts = pc.d.patients.length
  expect(ops).toBe(167)
  const pad = device('ipad'); pull(pad, pc); intact(pad, ops, pts, 'iPad joined')
  const phone = device('iphone'); pull(phone, pc)
  await sleep(5)
  commit(pad, d => mergeImport(d, excel(167), upsertPatient, { replace: true }))
  intact(pad, ops, pts, 'iPad after replace')
  await sleep(5)
  pull(pc, pad); intact(pc, ops, pts, 'PC after pulling iPad')
  pull(phone, pad); intact(phone, ops, pts, 'iPhone after pulling iPad')
  await sleep(5)
  pull(pad, pc); pull(pad, phone); intact(pad, ops, pts, 'iPad after pulling both')
  pull(pc, phone); intact(pc, ops, pts, 'PC final')
})

test('patient removed on one device while a case was added for them on another → patient kept', async () => {
  const pc = device('pc'); commit(pc, d => addCase(d, { hn: 'R1' }))
  const pad = device('ipad'); pull(pad, pc)
  await sleep(5)
  commit(pad, d => { d.operations = []; d.patients = [] })           // iPad removes case + patient
  commit(pc, d => { d.operations.push({ id: 'OP-2026-0099', patientId: d.patients[0].id, opDate: '2026-12-09', operationName: 'Wound debridement' }) })
  await sleep(5)
  pull(pc, pad); intact(pc, 1, 1, 'PC keeps patient of its new case')
  pull(pad, pc); intact(pad, 1, 1, 'iPad receives case + patient')
})

test('integrity guard: a merge that would leave cases without a patient is refused, local data untouched', async () => {
  const pc = device('pc'); commit(pc, d => { for (let i = 0; i < 3; i++) addCase(d) })
  const bad = device('bad'); commit(bad, d => { d.patients.push({ id: 'p1', hn: 'B1' }); d.operations.push({ id: 'OP-2026-0500', patientId: 'nope', opDate: '2026-12-01', operationName: 'X' }) })
  const before = JSON.stringify(pc.d)
  const work = clone(pc.d) // the app always merges into a copy
  expect(() => mergeSync(work, clone(bad.d), 'pc')).toThrow(/ป้องกันข้อมูลเสียหาย/)
  expect(JSON.stringify(pc.d)).toBe(before)
})

// ── incident 2026-12: one patient, 3 debridements, month-only dates estimated to the 1st (identical HN+date+name) ──
function three(d, base = 45) { const p = { id: 'pK' + Math.random().toString(36).slice(2, 6), hn: 'HN-K1' }; d.patients.push(p); [base, 35, 8].forEach((t, i) => { d.counters.op++; d.operations.push({ id: `OP-2026-${String(d.counters.op).padStart(4, '0')}`, patientId: p.id, opDate: '2026-02-01', operationName: 'Debridement with suture wound', opTime: t }) }) }
const times = dev => dev.d.operations.map(o => o.opTime).sort((a, b) => a - b).join(',')

test('identical-key cases imported independently on two devices pair one-to-one (no collapse, no overwrite)', async () => {
  const A = device('A'); commit(A, d => three(d))
  await sleep(5); const B = device('B'); commit(B, d => three(d))
  await sleep(5); pull(A, B); expect(times(A)).toBe('8,35,45')
  await sleep(5); pull(B, A); expect(times(B)).toBe('8,35,45')
  expect(A.d.operations).toHaveLength(3); expect(B.d.operations).toHaveLength(3)
})

test('deleting one of identical-key cases propagates to the other device', async () => {
  const A = device('A'); commit(A, d => three(d))
  await sleep(5); const B = device('B'); commit(B, d => three(d))
  await sleep(5); pull(A, B); pull(B, A)
  await sleep(5); commit(B, d => { d.operations = d.operations.filter(o => o.opTime !== 35) })
  await sleep(5); pull(A, B)
  expect(times(A), 'A follows B deletion').toBe('8,45'); expect(times(B)).toBe('8,45')
})

test('identical-key cases with unequal counts are not merged (visible duplicate instead of silent loss)', async () => {
  const A = device('A'); commit(A, d => three(d))
  await sleep(5); const B = device('B'); commit(B, d => { three(d); d.operations.pop() })
  await sleep(5); pull(A, B)
  expect(A.d.operations.length).toBe(5)
})

test('re-created copy alive keeps the case even if the older copy was deleted (replace twice)', async () => {
  const pc = device('pc'); commit(pc, d => { for (let i = 0; i < 4; i++) addCase(d) })
  const pad = device('ipad', clone(pc.d)); pad.snap = snapshot(pad.d)
  const phone = device('iphone'); pull(phone, pc)
  await sleep(5); commit(pad, d => recreateAll(d))
  await sleep(5); pull(pc, pad); pull(phone, pad)
  await sleep(5); commit(pad, d => recreateAll(d))
  await sleep(5); pull(pc, pad); pull(pc, phone); pull(phone, pc)
  intact(pc, 4, 4, 'PC'); intact(phone, 4, 4, 'iPhone')
})

test('three devices converge after deleting one of identical-key cases (no flip-flop)', async () => {
  const A = device('A'); commit(A, d => three(d))
  await sleep(5); const B = device('B'); commit(B, d => three(d))
  const C = device('C')
  await sleep(5); pull(A, B); pull(B, A); pull(C, A)
  await sleep(5); commit(B, d => { d.operations = d.operations.filter(o => o.opTime !== 35) })
  for (let round = 0; round < 3; round++) { await sleep(3); pull(A, B); pull(A, C); pull(C, A); pull(C, B); pull(B, A); pull(B, C) }
  for (const x of [A, B, C]) expect(times(x), x.id).toBe('8,45')
})
