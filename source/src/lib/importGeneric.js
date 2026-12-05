// Generic import: any Excel (.xlsx) or CSV → column mapping → normalized records → mergeImport()
import ExcelJS from 'exceljs'
import { cellVal, parseMonthYear, resolveDate, categorize, FIELD_MAP, APPROACH_MAP, ANES_MAP, CD_MAP } from './importExcel'
import { SUBSPECIALTIES, WOUND_CLASS, parseComorbidities } from './constants'

// ── target fields (group, label, synonyms for auto-mapping; Thai + English) ──
export const TARGETS = [
  { k: 'hn', g: 'Patient', label: 'HN / Patient ID', req: true, syn: ['hn', 'hospital number', 'mrn', 'patient id', 'เลขประจำตัว', 'เลขที่ผู้ป่วย', 'hn.'] },
  { k: 'name', g: 'Patient', label: 'Patient name', syn: ['name', 'patient name', 'ชื่อ', 'ชื่อ-สกุล', 'ชื่อ-นามสกุล', 'ชื่อผู้ป่วย'] },
  { k: 'sex', g: 'Patient', label: 'Sex', syn: ['sex', 'gender', 'เพศ'] },
  { k: 'age', g: 'Patient', label: 'Age (years)', syn: ['age', 'อายุ'] },
  { k: 'asa', g: 'Patient', label: 'ASA', syn: ['asa', 'asa class', 'asa classification'] },
  { k: 'bmi', g: 'Patient', label: 'BMI', syn: ['bmi'] },
  { k: 'opDate', g: 'Operation', label: 'Operation date', req: true, syn: ['date', 'op date', 'operation date', 'date of operation', 'surgery date', 'วันที่', 'วันผ่าตัด', 'วันที่ผ่าตัด'] },
  { k: 'monthYear', g: 'Operation', label: 'Month/Year (ถ้าไม่มีวันที่จริง)', syn: ['month/year', 'month', 'เดือน', 'เดือน/ปี'] },
  { k: 'comorbidities', g: 'Patient', label: 'Underlying disease / โรคประจำตัว', syn: ['underlying disease', 'underlying', 'u/d', 'ud', 'comorbidity', 'comorbidities', 'co-morbidity', 'pmh', 'past history', 'โรคประจำตัว'] },
  { k: 'diagnosis', g: 'Operation', label: 'Diagnosis', syn: ['diagnosis', 'dx', 'pre-op diagnosis', 'post-op diagnosis', 'การวินิจฉัย'] },
  { k: 'operationName', g: 'Operation', label: 'Operation name', req: true, syn: ['operation', 'procedure', 'operation name', 'op name', 'การผ่าตัด', 'ชื่อการผ่าตัด', 'หัตถการ'] },
  { k: 'pathology', g: 'Operation', label: 'Pathology', syn: ['pathology', 'patho', 'ผลชิ้นเนื้อ'] },
  { k: 'subspecialty', g: 'Operation', label: 'Subspecialty / unit', syn: ['field', 'unit', 'subspecialty', 'specialty', 'division', 'สาขา', 'หน่วย'] },
  { k: 'urgency', g: 'Operation', label: 'Elective / Emergency', syn: ['timing', 'urgency', 'elective/emergency', 'type', 'case type', 'ประเภท'] },
  { k: 'approach', g: 'Operation', label: 'Surgical approach', syn: ['approach', 'technique', 'วิธีผ่าตัด'] },
  { k: 'anesthesia', g: 'Operation', label: 'Anesthesia', syn: ['anesthesia', 'anaesthesia', 'anes', 'ga/sa', 'ยาสลบ', 'การระงับความรู้สึก'] },
  { k: 'myRole', g: 'Operation', label: 'My role (Surgeon/Assist)', syn: ['role', 'my role', 'บทบาท', 'surgeon/assist'] },
  { k: 'primarySurgeonText', g: 'Operation', label: 'Primary surgeon (name)', syn: ['surgeon', 'staff', 'attending', 'operator', 'ศัลยแพทย์', 'อาจารย์'] },
  { k: 'opTime', g: 'Operative', label: 'Operative time (min)', syn: ['op time', 'operative time', 'operation time', 'duration', 'time (min)', 'เวลาผ่าตัด'] },
  { k: 'ebl', g: 'Operative', label: 'EBL (mL)', syn: ['ebl', 'blood loss', 'estimated blood loss', 'เสียเลือด'] },
  { k: 'transfusion', g: 'Operative', label: 'Transfusion (Y/N)', syn: ['transfusion', 'blood transfusion', 'ให้เลือด'] },
  { k: 'conversion', g: 'Operative', label: 'Conversion (Y/N)', syn: ['conversion', 'converted'] },
  { k: 'drain', g: 'Operative', label: 'Drain (Y/N)', syn: ['drain'] },
  { k: 'woundClass', g: 'Operative', label: 'Wound class', syn: ['wound class', 'wound', 'type of wound'] },
  { k: 'outcome', g: 'Outcome', label: '30-day outcome (text)', syn: ['outcome', '30-day outcome', '30 day outcome', 'ผลลัพธ์'] },
  { k: 'cdGrade', g: 'Outcome', label: 'Clavien-Dindo grade', syn: ['clavien', 'clavien-dindo', 'cd', 'cd grade', 'complication grade'] },
  { k: 'cxDetail', g: 'Outcome', label: 'Complication detail', syn: ['complication', 'complications', 'ภาวะแทรกซ้อน', 'op notes', 'notes/complication'] },
  { k: 'los', g: 'Outcome', label: 'Length of stay (days)', syn: ['los', 'length of stay', 'วันนอน'] },
  { k: 'reoperation', g: 'Outcome', label: 'Reoperation (Y/N)', syn: ['reoperation', 're-operation', 'reop'] },
  { k: 'readmission30d', g: 'Outcome', label: 'Readmission 30d (Y/N)', syn: ['readmission', 're-admission', 'readmit'] },
  { k: 'mortality30d', g: 'Outcome', label: '30-day mortality (Y/N)', syn: ['mortality', 'death', 'dead', 'เสียชีวิต'] },
  { k: 'notes', g: 'Other', label: 'Notes', syn: ['notes', 'remark', 'remarks', 'หมายเหตุ', 'op notes', 'difficulty'] },
]
const norm = s => String(s ?? '').toLowerCase().replace(/[\n▼*:#]/g, ' ').replace(/\s+/g, ' ').trim()

export function suggestMapping(headers) {
  const used = new Set(), map = {}
  // exact synonym first, then "contains"
  for (const pass of ['exact', 'contains']) headers.forEach((h, i) => {
    if (map[i]) return
    const n = norm(h); if (!n) return
    const t = TARGETS.find(t => !used.has(t.k) && t.syn.some(s => pass === 'exact' ? n === s : (n.includes(s) && s.length >= 3)))
    if (t) { map[i] = t.k; used.add(t.k) }
  })
  return map
}
export const headerSig = headers => headers.map(norm).filter(Boolean).join('|')

// ── reading files ──
export function parseCSV(text) {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/)[0] || ''
  const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows = []; let row = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') q = false; else cur += c }
    else if (c === '"') q = true
    else if (c === delim) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows.filter(r => r.some(x => String(x).trim()))
}
export async function readTable(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) return { sheets: [{ name: 'CSV', rows: parseCSV(await file.text()) }] }
  if (name.endsWith('.xls')) throw new Error('ไฟล์ .xls (Excel รุ่นเก่า) — กรุณา Save As เป็น .xlsx หรือ .csv ก่อน')
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer())
  return { sheets: wb.worksheets.map(ws => { const rows = []; ws.eachRow({ includeEmpty: false }, r => { const a = []; r.eachCell({ includeEmpty: true }, (c, col) => { a[col - 1] = cellVal(c.value) }); rows.push(a) }); return { name: ws.name, rows } }).filter(s => s.rows.length) }
}
export function guessHeaderRow(rows) {
  let best = 0, score = -1
  rows.slice(0, 25).forEach((r, i) => { const s = r.filter(x => typeof x === 'string' && x.trim() && isNaN(+x)).length + Object.keys(suggestMapping(r)).length * 2; if (s > score) { score = s; best = i } })
  return best
}

// ── value normalizers ──
const str = v => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).replace(/\s+/g, ' ').trim()
const blank = v => { const s = str(v); return !s || /^(-|none|null|n\/a|na|nil)$/i.test(s) }
const yn = v => { const s = str(v).toLowerCase(); if (!s) return null; if (/^(y|yes|1|true|มี|ใช่|done|\+)$/.test(s)) return true; if (/^(n|no|0|false|ไม่มี|ไม่|ไม่ใช่|-)$/.test(s)) return false; return null }
const num = v => { if (typeof v === 'number') return v; const m = str(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null }
const sexN = v => { const s = str(v).toLowerCase(); return /^(m|male|ชาย|ช|man)/.test(s) ? 'Male' : /^(f|female|หญิง|ญ|woman)/.test(s) ? 'Female' : '' }
const urgN = v => { const s = str(v).toLowerCase(); return /emerg|ฉุกเฉิน|^er$|^e$/.test(s) ? 'Emergency' : /urgent|ด่วน/.test(s) ? 'Urgent' : /elect|นัด|ปกติ|^el$/.test(s) && !/^el\s/.test(s) ? 'Elective' : '' }
const apN = v => { const s = str(v).toLowerCase(); if (!s) return ''; return APPROACH_MAP[s] || (/robot/.test(s) ? 'Robotic' : /lap|ส่องกล้อง|mis|vats|thoracoscop/.test(s) ? 'Laparoscopic' : /endo|ercp|egd|scope/.test(s) ? 'Endoscopic' : /hybrid/.test(s) ? 'Hybrid' : /open|เปิด/.test(s) ? 'Open' : 'Other') }
const roleN = v => { const s = str(v).toLowerCase(); return /assist|ผู้ช่วย|^a$/.test(s) ? 'Assistant' : /observ|ดู/.test(s) ? 'Observer' : /surg|primary|operator|ผ่าตัด|^s$/.test(s) ? 'Primary' : '' }
const subN = (v, dflt) => { const s = str(v).toLowerCase(); if (!s) return dflt; if (FIELD_MAP[s]) return FIELD_MAP[s]; const hit = SUBSPECIALTIES.find(x => x.toLowerCase() === s); if (hit) return hit; return /hpb|hepat|biliar|pancrea|liver/.test(s) ? 'HPB' : /colo|rect|anal/.test(s) ? 'Colorectal' : /breast|เต้านม/.test(s) ? 'Breast' : /vasc|หลอดเลือด/.test(s) ? 'Vascular' : /trauma|อุบัติเหตุ/.test(s) ? 'Trauma' : /upper|ugi|gastric|esoph|bariatric/.test(s) ? 'UGI' : dflt }
const woundN = v => { const s = str(v).toLowerCase(); return /clean[\s-]*contam/.test(s) ? 'Clean-contaminated' : /contam/.test(s) ? 'Contaminated' : /dirty|infect/.test(s) ? 'Dirty' : /clean/.test(s) ? 'Clean' : '' }
function dateN(v, fmt, my) {
  if (v instanceof Date) { const iso = v.toISOString().slice(0, 10); return my ? resolveDate(v, my) : { date: iso } }
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return { date: d.toISOString().slice(0, 10) } }
  const s = str(v); if (!s) return my ? resolveDate(null, my) : { date: null }
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) { let y = +m[1]; if (y > 2400) y -= 543; return { date: `${y}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` } }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (m) {
    let y = +m[3]; if (y < 100) y += y > 50 ? 1900 : 2000; if (y > 2400) y -= 543
    if (my) return resolveDate(`${m[1]}/${m[2]}/${y}`, my)
    let [d, mo] = fmt === 'MDY' ? [+m[2], +m[1]] : [+m[1], +m[2]]
    if (fmt === 'auto' && mo > 12 && d <= 12) [d, mo] = [mo, d]
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return { date: null, flag: `วันที่ "${s}" ไม่ถูกต้อง` }
    return { date: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` }
  }
  return { date: null, flag: `อ่านวันที่ "${s}" ไม่ได้` }
}

// Build records ready for mergeImport()
const guessApproach = n => /robot/i.test(n) ? 'Robotic' : /lap(aro|\.|\s)|laparoscop|\blap\b|vats|thoracoscop|\blc\b|tapp|tep\b/i.test(n) ? 'Laparoscopic' : /endoscop|ercp|egd|colonoscop/i.test(n) ? 'Endoscopic' : ''
export function buildRecords(rows, headerRow, map, opts) {
  const cols = Object.entries(map).filter(([, k]) => k && k !== '_skip')
  const out = { patients: [], operations: [], complications: [], reflections: [], selfScores: {}, catalogTargets: [], report: { cases: 0, skipped: 0, issues: [] } }
  const pts = new Map()
  rows.slice(headerRow + 1).forEach((r, idx) => {
    const rowNo = headerRow + idx + 2
    const g = {}; for (const [i, k] of cols) g[k] = r[+i]
    if (blank(g.hn) && blank(g.operationName)) return
    const issues = []
    if (blank(g.operationName)) { out.report.skipped++; out.report.issues.push(`แถว ${rowNo}: ไม่มีชื่อ operation — ข้าม`); return }
    const my = g.monthYear ? parseMonthYear(g.monthYear instanceof Date ? g.monthYear : str(g.monthYear)) : null
    const dr = dateN(g.opDate, opts.dateFormat, my)
    if (!dr.date) { out.report.skipped++; out.report.issues.push(`แถว ${rowNo}: ${dr.flag || 'ไม่มีวันผ่าตัด'} — ข้าม`); return }
    if (dr.flag) issues.push(dr.flag)
    const hn = blank(g.hn) ? `NOHN-${rowNo}` : str(g.hn)
    if (blank(g.hn)) issues.push('ไม่มี HN — ใส่รหัสชั่วคราวให้')
    const key = hn.toUpperCase()
    if (!pts.has(key)) pts.set(key, { _key: key, hn, name: str(g.name), sex: sexN(g.sex) })
    const role = roleN(g.myRole) || opts.defaultRole
    const outcome = str(g.outcome).toLowerCase()
    const grade = blank(g.cdGrade) ? null : CD_MAP[str(g.cdGrade).toLowerCase().replace(/^(cd|grade)\s*/, '')] || null
    const death = yn(g.mortality30d) === true || /death|dead|died|เสียชีวิต|expired/.test(outcome)
    const reop = yn(g.reoperation) === true || /re-?op/.test(outcome)
    const readm = yn(g.readmission30d) === true || /re-?admi/.test(outcome)
    const hasCx = grade || death || reop || (outcome && !/uneventful|^none$|^no$|^nil$|ไม่มี|^-$|normal|smooth/.test(outcome))
    const detail = str(g.cxDetail) || (hasCx ? str(g.outcome) : '')
    const op = {
      _ptKey: key, opDate: dr.date, dateEstimated: !!dr.estimated, sex: sexN(g.sex),
      age: num(g.age), asa: str(g.asa).toUpperCase().replace(/^ASA\s*/, '') || null, bmi: num(g.bmi), comorbidities: parseComorbidities(g.comorbidities),
      diagnosis: str(g.diagnosis), pathology: blank(g.pathology) ? '' : str(g.pathology),
      subspecialty: subN(g.subspecialty, opts.defaultSub), operationName: str(g.operationName),
      urgency: urgN(g.urgency), approach: apN(g.approach) || guessApproach(str(g.operationName)), anesthesia: ANES_MAP[str(g.anesthesia).toLowerCase()] || str(g.anesthesia),
      myRole: role, surgeons: [{ surgeonId: opts.meId, role }], primarySurgeonText: str(g.primarySurgeonText),
      opTime: num(g.opTime), ebl: num(g.ebl), transfusion: yn(g.transfusion), conversion: yn(g.conversion), drain: yn(g.drain), woundClass: woundN(g.woundClass),
      reoperation: reop, readmission30d: readm, mortality30d: death, los: num(g.los), followUpComplete: opts.followUpComplete,
      notes: str(g.notes), specialty: {}, importIssues: issues, source: `${opts.fileName} row ${rowNo}`,
    }
    if (op.opTime !== null && (op.opTime <= 0 || op.opTime > 1440)) issues.push(`Op time ${op.opTime} ผิดปกติ`)
    out.operations.push(op)
    if (hasCx) out.complications.push({ _opIdx: out.operations.length - 1, date: null, type: death && !detail ? 'Death' : categorize(detail), detail: detail || (death ? 'Death' : ''), grade: grade || (death ? 'V' : null), treatment: reop ? 'Re-operation' : '', timing: 'Postoperative ≤30 d' })
    out.report.cases++
    issues.forEach(i => out.report.issues.push(`แถว ${rowNo}: ${i}`))
  })
  out.patients = [...pts.values()]
  return out
}
