import ExcelJS from 'exceljs'
import { MONTHS, DEFAULT_CATALOG, guessStoma } from './constants'
import { uid } from './store'

// Read the legacy "Surgical Competency Tracker" workbook and convert it into the relational model.
// Pure function: returns { patients, operations, complications, reflections, selfScores, catalogTargets, report }

export function cellVal(v) {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v
  if (typeof v === 'object') {
    if ('result' in v) return cellVal(v.result)
    if ('richText' in v) return v.richText.map(t => t.text).join('')
    if ('text' in v) return v.text
    if ('error' in v) return null
    return null
  }
  return v
}
const clean = v => { if (v === null || v === undefined) return null; const s = String(v).replace(/\s+/g, ' ').trim(); return s === '' || /^none$/i.test(s) || s === '-' ? null : s }

export function parseMonthYear(s) {
  if (!s) return null
  if (s instanceof Date) return { y: s.getFullYear(), m: s.getMonth() + 1 }
  const m = String(s).trim().match(/^([A-Za-z]+)\s*[\/\-\s]\s*(\d{4})$/)
  if (!m) return null
  const idx = MONTHS.indexOf(m[1].slice(0, 3).toUpperCase())
  return idx < 0 ? null : { y: +m[2], m: idx + 1 }
}
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const valid = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate()

// Resolve D/M vs M/D ambiguity using the Month/Year column as ground truth.
export function resolveDate(raw, my) {
  let cands = []
  if (raw instanceof Date) {
    // ExcelJS gives UTC dates
    const y = raw.getUTCFullYear(), a = raw.getUTCMonth() + 1, b = raw.getUTCDate()
    cands = [[y, a, b], [y, b, a]]
  } else if (raw) {
    const m = String(raw).trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/)
    if (m) { let y = +m[3]; if (y < 100) y += 2000; if (y > 2400) y -= 543; cands = [[y, +m[1], +m[2]], [y, +m[2], +m[1]]] }
    const m2 = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (m2) cands = [[+m2[1], +m2[2], +m2[3]]]
  }
  cands = cands.filter(([y, mo, d]) => valid(y, mo, d))
  if (my) {
    const hit = cands.find(([y, mo]) => mo === my.m && y === my.y) || cands.find(([, mo]) => mo === my.m)
    if (hit) return { date: iso(my.y, hit[1], hit[2]), flag: hit === cands[0] ? null : 'day/month swapped to match Month/Year' }
    return { date: iso(my.y, my.m, 1), flag: raw ? `date "${raw instanceof Date ? raw.toISOString().slice(0, 10) : raw}" conflicts with Month/Year → set to 1st of month` : 'no exact date → set to 1st of month', estimated: true }
  }
  if (cands.length) return { date: iso(...cands[0]), flag: null }
  return { date: null, flag: 'no date' }
}

export const FIELD_MAP = { general: 'General Surgery', ugi: 'UGI', 'upper gi': 'UGI', endocrine: 'General Surgery', thoracic: 'General Surgery', anorectal: 'Colorectal', colorectal: 'Colorectal', hpb: 'HPB', breast: 'Breast', vascular: 'Vascular', trauma: 'Trauma' }
export const APPROACH_MAP = { laparoscopy: 'Laparoscopic', laparoscopic: 'Laparoscopic', open: 'Open', robotic: 'Robotic', endoscopy: 'Endoscopic', endoscopic: 'Endoscopic', hybrid: 'Hybrid' }
export const ANES_MAP = { ga: 'GA', ra: 'RA', sa: 'SA', sb: 'SA', la: 'LA', mac: 'MAC', sedation: 'Sedation' }
export const CD_MAP = { '1': 'I', '2': 'II', '3a': 'IIIa', '3b': 'IIIb', '4a': 'IVa', '4b': 'IVb', '5': 'V', i: 'I', ii: 'II', iiia: 'IIIa', iiib: 'IIIb', iva: 'IVa', ivb: 'IVb', v: 'V' }

export function categorize(text) {
  const t = (text || '').toLowerCase()
  const rules = [
    [/\bssi\b|surgical site infection|wound infection/, 'Surgical site infection'],
    [/dehiscence|wound separation|periostomy separation|mucocutaneous separation/, 'Wound dehiscence'],
    [/anastomotic leak/, 'Anastomotic leak'],
    [/chyle|lymph/, 'Chyle / Lymphatic leak'],
    [/bile leak|biloma/, 'Bile leak'],
    [/collection|abscess/, 'Intra-abdominal collection'],
    [/bleed|hematoma|haematoma|hemorrhage/, 'Bleeding / Hematoma'],
    [/necrosis/, 'Flap necrosis / Skin necrosis'],
    [/seroma/, 'Seroma'],
    [/\bmi\b|myocardial|arrhythmia|cardiac/, 'Cardiac (MI / Arrhythmia)'],
    [/pneumonia|respiratory|atelectasis/, 'Pneumonia / Respiratory'],
    [/dvt|embol/, 'Thromboembolic (DVT / PE)'],
    [/ileus|obstruction/, 'Ileus / Obstruction'],
    [/stoma|ostomy/, 'Stoma complication'],
    [/sepsis|septic/, 'Sepsis'],
    [/progression|advanced/, 'Disease progression'],
    [/\bdeath\b|\bdied\b|expired/, 'Death'],
  ]
  for (const [re, cat] of rules) if (re.test(t)) return cat
  return 'Other'
}

function findHeader(ws, mustHave) {
  for (let r = 1; r <= Math.min(30, ws.rowCount); r++) {
    const vals = []
    ws.getRow(r).eachCell({ includeEmpty: true }, (c, col) => { vals[col] = String(cellVal(c.value) ?? '').replace(/[\n▼]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase() })
    if (mustHave.every(h => vals.some(v => v && v.startsWith(h)))) return { row: r, vals }
  }
  return null
}
const colOf = (vals, ...prefixes) => { for (const p of prefixes) { const i = vals.findIndex(v => v && v.startsWith(p)); if (i > 0) return i } return null }

export async function importLegacyWorkbook(arrayBuffer, { meSurgeonId = 'S-001' } = {}) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(arrayBuffer)
  const report = { sheets: wb.worksheets.map(w => w.name), cases: 0, skipped: 0, dateFixed: 0, dateEstimated: 0, fieldRemapped: {}, approachRemapped: {}, issues: [], reflections: 0, selfScores: 0 }
  const sheet = re => wb.worksheets.find(w => re.test(w.name))

  // ── Case Log ──
  const log = sheet(/case\s*log/i)
  if (!log) throw new Error('ไม่พบ sheet "Case Log" ในไฟล์นี้')
  const h = findHeader(log, ['hn', 'operation'])
  if (!h) throw new Error('ไม่พบหัวตาราง (HN / Operation) ใน Case Log')
  const C = {
    my: colOf(h.vals, 'month'), date: colOf(h.vals, 'date'), hn: colOf(h.vals, 'hn'), name: colOf(h.vals, 'ชื่อ', 'name'), sex: colOf(h.vals, 'sex'),
    timing: colOf(h.vals, 'timing', 'urgency'), dx: colOf(h.vals, 'diagnosis'), op: colOf(h.vals, 'operation'), path: colOf(h.vals, 'pathology'),
    anes: colOf(h.vals, 'anesth'), time: colOf(h.vals, 'op time'), approach: colOf(h.vals, 'approach'), role: colOf(h.vals, 'role'),
    field: colOf(h.vals, 'field'), outcome: colOf(h.vals, '30-day'), cd: colOf(h.vals, 'clavien'), ebl: colOf(h.vals, 'ebl'), notes: colOf(h.vals, 'op notes', 'notes'),
    age: colOf(h.vals, 'age'), asa: colOf(h.vals, 'asa'), bmi: colOf(h.vals, 'bmi'),
  }
  const patients = new Map(), operations = [], complications = []
  for (let r = h.row + 1; r <= log.rowCount; r++) {
    const row = log.getRow(r)
    const g = k => C[k] ? cellVal(row.getCell(C[k]).value) : null
    const hn = clean(g('hn')), opName = clean(g('op'))
    if (!hn && !opName) continue
    if (!opName) { report.skipped++; report.issues.push(`แถว ${r}: ไม่มีชื่อ operation — ข้าม`); continue }
    report.cases++
    const rowIssues = []
    const my = parseMonthYear(g('my'))
    const dr = resolveDate(g('date'), my)
    if (dr.flag) { if (dr.estimated) report.dateEstimated++; else report.dateFixed++; if (g('date')) rowIssues.push(dr.flag) }
    const fieldRaw = clean(g('field')) || ''
    const sub = FIELD_MAP[fieldRaw.toLowerCase()] || 'General Surgery'
    if (fieldRaw && sub !== fieldRaw && !['general', 'ugi'].includes(fieldRaw.toLowerCase())) report.fieldRemapped[`${fieldRaw} → ${sub}`] = (report.fieldRemapped[`${fieldRaw} → ${sub}`] || 0) + 1
    const apRaw = clean(g('approach')) || ''
    const approach = APPROACH_MAP[apRaw.toLowerCase()] || (apRaw ? 'Other' : '')
    const outcome = (clean(g('outcome')) || 'Uneventful').toLowerCase()
    const cdRaw = clean(g('cd'))
    const grade = cdRaw ? CD_MAP[String(cdRaw).toLowerCase()] || null : null
    const notes = clean(g('notes'))
    const roleRaw = (clean(g('role')) || '').toLowerCase()
    const myRole = roleRaw.startsWith('surg') ? 'Primary' : roleRaw.startsWith('assist') ? 'Assistant' : roleRaw.startsWith('obs') ? 'Observer' : 'Primary'
    const sex = clean(g('sex'))
    const key = (hn || uid()).toUpperCase()
    if (!patients.has(key)) patients.set(key, { hn: hn || '', name: clean(g('name')) || '', sex: sex || '' })
    const op = {
      _ptKey: key,
      opDate: dr.date, dateEstimated: !!dr.estimated, sex: sex || '',
      age: g('age') ?? null, asa: clean(g('asa')), bmi: g('bmi') ?? null,
      diagnosis: clean(g('dx')) || '', pathology: clean(g('path')) || '',
      subspecialty: sub, legacyField: fieldRaw, operationName: opName,
      urgency: ['Elective', 'Urgent', 'Emergency'].find(x => x.toLowerCase() === (clean(g('timing')) || '').toLowerCase()) || '',
      approach, anesthesia: ANES_MAP[(clean(g('anes')) || '').toLowerCase()] || clean(g('anes')) || '',
      myRole, surgeons: [{ surgeonId: meSurgeonId, role: myRole }],
      opTime: typeof g('time') === 'number' ? g('time') : (parseFloat(g('time')) || null),
      ebl: typeof g('ebl') === 'number' ? g('ebl') : (parseFloat(g('ebl')) || null),
      transfusion: null, conversion: /convert/i.test(opName) || null, drain: null,
      reoperation: outcome === 're-operation' || (grade === 'IIIb'),
      readmission30d: outcome === 're-admission',
      mortality30d: outcome === 'death',
      los: null, dischargeDate: null, icu: grade === 'IVa' || grade === 'IVb' || null,
      followUpComplete: true,
      notes: notes || '', lessonLearned: '', specialty: sub === 'Colorectal' && guessStoma(opName) ? { cr_stoma: guessStoma(opName) } : {}, importIssues: rowIssues,
      source: `Legacy Excel row ${r}`,
    }
    if (op.conversion && op.approach === 'Open') { op.approach = 'Laparoscopic'; rowIssues.push('Converted case: approach ตั้งเป็น Laparoscopic (intention-to-treat) + Conversion = Yes') }
    if (op.opTime > 720) rowIssues.push(`Op time ${op.opTime} นาที — สูงผิดปกติ ตรวจสอบว่าพิมพ์ผิดหรือไม่`)
    if (op.ebl > 5000) rowIssues.push(`EBL ${op.ebl} mL — สูงมาก ตรวจสอบ`)
    if (typeof g('time') === 'string') rowIssues.push(`Op time "${g('time')}" เป็นข้อความ → แปลงเป็น ${op.opTime}`)
    operations.push(op)
    const hasCx = outcome !== 'uneventful' || grade
    if (hasCx) {
      const detail = notes || (outcome === 'death' ? 'Death' : outcome)
      complications.push({
        _opIdx: operations.length - 1,
        date: null, type: categorize(detail), detail, grade: grade || (outcome === 'death' ? 'V' : null),
        treatment: outcome === 're-operation' ? 'Re-operation' : '', timing: 'Postoperative ≤30 d',
      })
      if (!grade) rowIssues.push('มี complication แต่ไม่ได้ระบุ Clavien-Dindo' + (outcome === 'death' ? ' → ตั้งเป็น Grade V' : ''))
    }
    if (outcome === 'uneventful' && grade) rowIssues.push(`30-Day Outcome = Uneventful แต่มี CD ${grade} → นับเป็น complication`)
    if (outcome === 'death' && grade && grade !== 'V') rowIssues.push(`Outcome = Death แต่ CD = ${grade}`)
    rowIssues.forEach(i => report.issues.push(`แถว ${r} (${opName.slice(0, 40)}): ${i}`))
  }

  // ── Reflection ──
  const reflections = []
  const rf = sheet(/reflection/i)
  if (rf) {
    const hh = findHeader(rf, ['operation', 'lesson'])
    if (hh) {
      const R = { my: colOf(hh.vals, 'month'), date: colOf(hh.vals, 'date'), op: colOf(hh.vals, 'operation'), well: colOf(hh.vals, '✅', 'what went'), imp: colOf(hh.vals, '⚠', 'what to'), lesson: colOf(hh.vals, 'lesson'), fb: colOf(hh.vals, 'supervisor'), cat: colOf(hh.vals, 'category'), fu: colOf(hh.vals, 'follow') }
      for (let r = hh.row + 1; r <= rf.rowCount; r++) {
        const row = rf.getRow(r); const g = k => R[k] ? cellVal(row.getCell(R[k]).value) : null
        if (!clean(g('op'))) continue
        const my = parseMonthYear(g('my'))
        reflections.push({ date: resolveDate(g('date'), my).date, operation: clean(g('op')), wentWell: clean(g('well')) || '', improve: clean(g('imp')) || '', lesson: clean(g('lesson')) || '', feedback: clean(g('fb')) || '', category: clean(g('cat')) || '', followUp: (clean(g('fu')) || '').toLowerCase() === 'yes' })
      }
    }
  }
  report.reflections = reflections.length

  // ── Learning curve self-scores ──
  const selfScores = {}
  const lc = sheet(/learning/i)
  if (lc) {
    for (let r = 1; r <= Math.min(lc.rowCount, 400); r++) {
      const row = lc.getRow(r)
      const my = parseMonthYear(cellVal(row.getCell(1).value))
      const sc = cellVal(row.getCell(9).value)
      if (my && typeof sc === 'number') { selfScores[`${my.y}-${String(my.m).padStart(2, '0')}`] = { score: sc, note: clean(cellVal(row.getCell(11).value)) || '' } }
    }
  }
  report.selfScores = Object.keys(selfScores).length

  // ── Procedure targets ──
  const catalogTargets = []
  const pc = sheet(/procedure\s*count/i)
  if (pc) {
    for (let r = 1; r <= Math.min(pc.rowCount, 300); r++) {
      const row = pc.getRow(r)
      const nm = clean(cellVal(row.getCell(2).value)), tg = cellVal(row.getCell(6).value)
      if (nm && typeof tg === 'number') catalogTargets.push({ name: nm, target: tg, manualSurgeon: cellVal(row.getCell(3).value), manualAssist: cellVal(row.getCell(4).value) })
    }
  }

  return { patients: [...patients.entries()].map(([k, p]) => ({ ...p, _key: k })), operations, complications, reflections, selfScores, catalogTargets, report }
}

// Merge an import result into a draft db (called inside actions.mutate). Re-import safe: skips duplicates (HN + date + operation).
export function mergeImport(d, res, upsertPatient, { replace = false } = {}) {
  if (replace) { d.patients = []; d.operations = []; d.complications = []; d.reflections = []; d.counters = { ...d.counters, op: 0, pt: 0, cx: 0, rf: 0 } }
  const ptByKey = {}
  for (const p of res.patients) ptByKey[p._key] = upsertPatient(d, { hn: p.hn, name: p.name, sex: p.sex })
  const sig = o => `${(d.patients.find(p => p.id === o.patientId)?.hn || '').toUpperCase()}|${o.opDate}|${(o.operationName || '').toLowerCase()}`
  const existing = new Set(d.operations.map(sig))
  const pad = (n, w) => String(n).padStart(w, '0')
  const now = new Date().toISOString()
  const idMap = {}
  let added = 0, dup = 0
  // chronological order so Operation IDs follow time
  const order = res.operations.map((o, i) => i).sort((a, b) => (res.operations[a].opDate || '').localeCompare(res.operations[b].opDate || ''))
  for (const i of order) {
    const { _ptKey, ...o } = res.operations[i]
    const pt = ptByKey[_ptKey]
    const rec = { ...o, patientId: pt.id }
    if (existing.has(sig(rec))) { dup++; continue }
    d.counters.op++
    rec.id = `OP-${(o.opDate || now).slice(0, 4)}-${pad(d.counters.op, 4)}`
    rec.createdAt = now; rec.updatedAt = now; rec.createdBy = 'import'
    d.operations.push(rec); idMap[i] = rec.id; added++
  }
  for (const c of res.complications) {
    const opId = idMap[c._opIdx]; if (!opId) continue
    const { _opIdx, ...rest } = c
    d.counters.cx++
    d.complications.push({ ...rest, id: `CX-${pad(d.counters.cx, 5)}`, operationId: opId })
  }
  const rsig = new Set(d.reflections.map(r => `${r.date}|${r.operation}`))
  for (const r of res.reflections) { if (rsig.has(`${r.date}|${r.operation}`)) continue; d.counters.rf++; d.reflections.push({ ...r, id: `RF-${pad(d.counters.rf, 4)}` }) }
  for (const [k, v] of Object.entries(res.selfScores)) if (!d.selfScores[k]) d.selfScores[k] = v
  // update catalog targets by name
  for (const t of res.catalogTargets) {
    const c = d.catalog.find(x => x.name.toLowerCase().replace(/\s+/g, ' ').trim() === t.name.toLowerCase().replace(/\s+/g, ' ').trim())
    if (c) c.target = t.target
  }
  return { added, dup }
}
