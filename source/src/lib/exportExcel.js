import ExcelJS from 'exceljs'
import { MODULES, modulesFor, addonsFor } from './modules'
import { DICT_OPERATIONS, DICT_COMPLICATIONS, SUBSPECIALTIES, SEX, ASA, APPROACHES, URGENCY, YESNO, CD_GRADES, CD_RANK, CD_DESC, COMPLICATION_CATEGORIES, EVENT_TIMING, ANESTHESIA, SPECIALTY_FIELDS, CM_CODES } from './constants'

const b = v => (v === true ? 1 : v === false ? 0 : null)
const d = s => (s ? new Date(s + 'T00:00:00Z') : null)
const n = v => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v)

export function operationRow(o, ctx) {
  const prim = (o.surgeons || []).find(s => s.role === 'Primary')
  return {
    Operation_ID: o.id,
    Patient_ID: o.patient?.studyId || null,
    HN: o.patient?.hn || null,
    Patient_Name: o.patient?.name || null,
    Subspecialty: o.subspecialty || null,
    Operation_Date: d(o.opDate),
    Year: o.year, Month: o.month,
    Age: n(o.age), Sex: o.sex || null, ASA: o.asa || null, BMI: n(o.bmi),
    Comorbidities: o.comorbidities?.length ? o.comorbidities.join('; ') : null,
    Comorbidity_count: o.comorbidities?.length ? (o.comorbidities.includes('None') ? 0 : o.comorbidities.length) : null,
    ...Object.fromEntries(CM_CODES.map(c => [`Cm_${c}`, o.comorbidities?.length ? (o.comorbidities.includes(c) ? 1 : 0) : null])),
    Diagnosis: o.diagnosis || null, Pathology: o.pathology || null,
    Operation_Name: o.operationName || null,
    Procedure_Group: (o.procedureIds || []).map(id => ctx.catalogById[id]?.name).filter(Boolean).join('; ') || null,
    Other_Procedures: (o.extraProcedures || []).map(x => x.name).filter(Boolean).join('; ') || null,
    N_Procedures: 1 + (o.extraProcedures || []).filter(x => x.name).length,
    Urgency: o.urgency || null, Surgical_Approach: o.approach || null, Surgical_Approach_Other: (o.approach === 'Other' && o.approach_other) || null, Anesthesia: o.anesthesia || null, Anesthesia_Other: (o.anesthesia === 'Other' && o.anesthesia_other) || null,
    Surgeon_ID: prim?.surgeonId || null, Primary_Surgeon_Other: prim ? null : (o.primarySurgeonText || null), Surgeon_Role: o.myRole || null,
    Operative_Time: n(o.opTime), EBL: n(o.ebl),
    Transfusion: b(o.transfusion), Conversion: b(o.conversion), Drain: b(o.drain), Wound_Class: o.woundClass || null,
    Any_Complication: o.anyCx ? 1 : 0, N_Complications: o.nCx,
    Max_CD_Grade: o.maxCD || 'None', Max_CD_Numeric: o.maxCDRank,
    Major_Complication: o.majorCx ? 1 : 0,
    Reoperation: b(!!o.reoperation), Length_of_Stay: n(o.los), Discharge_Date: d(o.dischargeDate),
    Readmission_30d: b(!!o.readmission30d), Mortality_30d: o.death ? 1 : 0, ICU_Admission: b(o.icu),
    FollowUp_Complete: o.followUpComplete ? 1 : 0,
  }
}
export const OP_COLUMNS = Object.keys(operationRow({ surgeons: [], specialty: {} }, { catalogById: {} }))
export const IDENTIFIER_COLUMNS = ['HN', 'Patient_Name']

export function complicationRows(ops) {
  const out = []
  for (const o of ops) for (const c of o.cxs) {
    const pod = c.date && o.opDate ? Math.round((new Date(c.date) - new Date(o.opDate)) / 864e5) : null
    out.push({
      Complication_ID: c.id, Operation_ID: o.id, Complication_Date: d(c.date), Postop_Day: pod,
      Complication_Type: c.type || null, Complication_Detail: c.detail || null,
      Clavien_Dindo_Grade: c.grade || null, Clavien_Dindo_Numeric: c.grade ? CD_RANK[c.grade] : null,
      Intervention_or_Treatment: c.treatment || null, Event_Timing: c.timing || null,
    })
  }
  return out
}

// Multicenter: prefix IDs with site code (internal IDs unchanged) and add Site column
export const ID_COL = /^(Operation|Patient|Complication|Surgeon|Recurrence)_ID$/
export const cleanSite = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
export function withSite(rows, cols, site) {
  site = cleanSite(site)
  if (!site || !cols.some(c => ID_COL.test(c))) return [rows, cols]
  const idc = cols.filter(c => ID_COL.test(c))
  const pre = v => (v === null || v === undefined || v === '' || String(v).startsWith(site + '-') ? v : `${site}-${v}`)
  return [rows.map(r => { const o = { Site: site, ...r }; idc.forEach(c => { o[c] = pre(r[c]) }); return o }), ['Site', ...cols.filter(c => c !== 'Site')]]
}

const HEAD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6E56' } }
function writeTable(ws, rows, cols) {
  ws.columns = cols.map(k => ({ header: k, key: k, width: Math.min(40, Math.max(12, k.length + 2)) }))
  rows.forEach(r => ws.addRow(Object.fromEntries(cols.map(k => [k, r[k]]))))
  const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = HEAD
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } }
  cols.forEach((k, i) => { if (/_Date$/.test(k)) ws.getColumn(i + 1).numFmt = 'yyyy-mm-dd' })
}

export async function buildWorkbook({ ops, columns, deidentified, filterText, catalog, causes, site, settings = {} }) {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Surgical Database'; wb.created = new Date()
  const catalogById = Object.fromEntries(catalog.map(c => [c.id, c]))
  const cols = columns.filter(c => !(deidentified && IDENTIFIER_COLUMNS.includes(c)))
  if (!cols.includes('Operation_ID')) cols.unshift('Operation_ID')
  const opRows = ops.map(o => operationRow(o, { catalogById }))
  const cxRows = complicationRows(ops)

  // START_HERE
  const s = wb.addWorksheet('START_HERE')
  s.getColumn(1).width = 28; s.getColumn(2).width = 110
  const lines = [
    ['SURGICAL DATABASE — RESEARCH EXPORT', ''],
    ['Exported', new Date().toLocaleString()],
    ['Dataset type', deidentified ? 'DE-IDENTIFIED (HN / name removed; Patient_ID = pseudonymous Study ID)' : 'IDENTIFIED — contains HN and patient name. Store on hospital-approved storage only.'],
    ['Site', cleanSite(site) ? `${cleanSite(site)} — all IDs prefixed “${cleanSite(site)}-” so files from several hospitals can be merged without ID collision` : 'Not set (single-centre). Set a Site code in Settings before multicentre pooling.'],
    ['Filters applied', filterText || 'None (all records)'],
    ['Records', `${opRows.length} operations, ${cxRows.length} complication events, ${new Set(opRows.map(r => r.Patient_ID)).size} patients`],
    ['', ''],
    ['DATA STRUCTURE', ''],
    ['01_Operations', 'One row per operation (unit of analysis for operation-level outcomes). Primary key: Operation_ID. Patients with >1 operation share Patient_ID → consider clustering (GEE / mixed models).'],
    ['02_Complications', 'One row per complication event (long format). Foreign key: Operation_ID. An operation may have 0..n rows.'],
    ['03_Data_Dictionary', 'Variable name, label, type, coding, unit and definition.'],
    ['04_Lookups', 'Allowed values for categorical variables.'],
    ['', ''],
    ['IMPORTANT DEFINITIONS', ''],
    ['Complication', 'Any deviation from the normal postoperative course within 30 days (Clavien-Dindo classification; Dindo D, Demartines N, Clavien PA. Ann Surg 2004;240:205-13).'],
    ['Major complication', 'Clavien-Dindo grade ≥ IIIa (Major_Complication = 1).'],
    ['Max_CD_Grade', 'Highest grade among all complication events of the operation (derived automatically).'],
    ['30-day mortality', 'Death within 30 days of the index operation, or any complication graded CD V.'],
    ['Denominators', 'Rates in the app use all operations in the filtered set as denominator unless stated (conversion: MIS operations only).'],
    ['Missing data', 'Empty cell = not recorded. Binary variables: 1 = Yes, 0 = No. FollowUp_Complete = 0 means 30-day outcomes may be incomplete.'],
    ['', ''],
    ['IMPORTING', ''],
    ['R', 'readxl::read_excel("file.xlsx", sheet = "01_Operations")'],
    ['Stata', 'import excel using "file.xlsx", sheet("01_Operations") firstrow clear'],
    ['SPSS', 'File → Import Data → Excel → select sheet 01_Operations, "Read variable names from first row"'],
  ]
  lines.forEach(l => s.addRow(l))
  s.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF0B6E56' } }
  ;[8, 14, 22].forEach(r => { s.getRow(r).font = { bold: true, color: { argb: 'FF0B6E56' } } })
  s.getColumn(2).alignment = { wrapText: true, vertical: 'top' }
  if (!deidentified) s.getCell('B3').font = { bold: true, color: { argb: 'FFB91C1C' } }

  writeTable(wb.addWorksheet('01_Operations'), ...withSite(opRows, cols, site))
  writeTable(wb.addWorksheet('02_Complications'), ...withSite(cxRows, Object.keys(cxRows[0] || complicationRows([{ cxs: [{}], id: '' }])[0]), site))

  const dd = wb.addWorksheet('03_Data_Dictionary')
  const specDict = Object.entries(SPECIALTY_FIELDS).flatMap(([sp, fs]) => fs.map(f => [f.key, f.label, f.type === 'number' ? 'Numeric' : 'Categorical', f.options ? f.options.join(' / ') : (f.type === 'yesno' ? 'Yes / No' : 'Free text'), '', `${sp}-specific variable (optional)`]))
  const ddRows = [
    ...(cleanSite(site) ? [['01_Operations', 'Site', 'Site (hospital) code', 'String', '', '', 'Contributing centre; set in Settings. All *_ID values carry this prefix.'], ['02_Complications', 'Site', 'Site (hospital) code', 'String', '', '', 'Contributing centre']] : []),
    ...DICT_OPERATIONS.filter(r => cols.includes(r[0])).map(r => ['01_Operations', ...r]),
    ...specDict.filter(r => cols.includes(r[0])).map(r => ['01_Operations', ...r]),
    ...(!deidentified ? [['01_Operations', 'HN', 'Hospital number', 'String', '', '', 'DIRECT IDENTIFIER'], ['01_Operations', 'Patient_Name', 'Patient name', 'String', '', '', 'DIRECT IDENTIFIER']].filter(r => cols.includes(r[1])) : []),
    ...DICT_COMPLICATIONS.map(r => ['02_Complications', ...r]),
  ]
  writeTable(dd, ddRows.map(r => ({ Sheet: r[0], Variable: r[1], Label: r[2], Type: r[3], Coding: r[4], Unit: r[5], Definition: r[6] })), ['Sheet', 'Variable', 'Label', 'Type', 'Coding', 'Unit', 'Definition'])
  dd.getColumn(7).width = 70; dd.getColumn(3).width = 36; dd.getColumn(5).width = 36

  const lk = wb.addWorksheet('04_Lookups')
  const lists = [['Subspecialty', SUBSPECIALTIES], ['Sex', SEX], ['ASA', ASA], ['Urgency', URGENCY], ['Surgical_Approach', APPROACHES], ['Anesthesia', ANESTHESIA], ['YesNo (1/0)', YESNO.map(x => `${x} = ${x === 'Yes' ? 1 : 0}`)], ['Clavien_Dindo_Grade', CD_GRADES.map(g => `${g} (${CD_RANK[g]}) — ${CD_DESC[g]}`)], ['Complication_Type (cause)', causes || COMPLICATION_CATEGORIES], ['Event_Timing', EVENT_TIMING], ['Procedure_Group', catalog.map(c => c.name)]]
  lists.forEach(([name], i) => { lk.getColumn(i + 1).width = name === 'Clavien_Dindo_Grade' ? 70 : 28 })
  lk.addRow(lists.map(l => l[0]))
  const max = Math.max(...lists.map(l => l[1].length))
  for (let r = 0; r < max; r++) lk.addRow(lists.map(l => l[1][r] ?? null))
  lk.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; lk.getRow(1).fill = HEAD

  // procedure-specific modules + user add-on fields: one sheet per module (rows = operations the module applies to)
  const idx = Object.fromEntries(opRows.map(r => [r.Operation_ID, r]))
  // every procedure of every operation, one row each (long format) — for procedure-level counts
  const procRows = ops.flatMap(o => [{ name: o.operationName, role: o.myRole, primary: 1 }, ...(o.extraProcedures || []).filter(x => x.name).map(x => ({ name: x.name, role: x.role || o.myRole, primary: 0 }))]
    .map((x, i) => ({ Operation_ID: o.id, Patient_ID: idx[o.id]?.Patient_ID ?? null, Operation_Date: idx[o.id]?.Operation_Date ?? o.opDate, Procedure_Order: i + 1, Procedure_Name: x.name || null, Is_Primary: x.primary, Surgeon_Role: x.role || null })))
  writeTable(wb.addWorksheet('04b_Procedures'), ...withSite(procRows, ['Operation_ID', 'Patient_ID', 'Operation_Date', 'Procedure_Order', 'Procedure_Name', 'Is_Primary', 'Surgeon_Role'], site))
  const conv = (f, v) => (v === undefined || v === '' || v === 'Not assessed' ? null : f.type === 'yn' ? (v === 'Yes' ? 1 : v === 'No' ? 0 : null) : v)
  const base = o => ({ Operation_ID: o.id, Patient_ID: idx[o.id]?.Patient_ID ?? null, Operation_Date: idx[o.id]?.Operation_Date ?? o.opDate, Operation: o.operationName })
  const mdict = []
  let sn = 5
  for (const m of MODULES) {
    const rows = ops.filter(o => modulesFor(o, settings).some(x => x.id === m.id))
    if (!rows.length) continue
    const oth = f => f.type === 'select' && (f.options || []).includes('Other')
    const cols = ['Operation_ID', 'Patient_ID', 'Operation_Date', 'Operation', ...m.fields.flatMap(f => oth(f) ? [`${m.id}_${f.key}`, `${m.id}_${f.key}_other`] : [`${m.id}_${f.key}`])]
    const data = rows.map(o => { const mv = o.mod?.[m.id] || {}; return { ...base(o), ...Object.fromEntries(m.fields.flatMap(f => [[`${m.id}_${f.key}`, conv(f, mv[f.key])], ...(oth(f) ? [[`${m.id}_${f.key}_other`, (mv[f.key] === 'Other' && mv[`${f.key}_other`]) || null]] : [])])) } })
    const name = `${String(sn++).padStart(2, '0')}_M_${m.name.replace(/[^A-Za-z]+/g, '_').replace(/_+$/, '').slice(0, 22)}`
    writeTable(wb.addWorksheet(name), ...withSite(data, cols, site))
    m.fields.forEach(f => { mdict.push([name, `${m.id}_${f.key}`, f.label, f.type === 'yn' ? 'Binary' : f.type === 'select' ? 'Categorical' : f.type === 'number' ? 'Numeric' : f.type === 'date' ? 'Date' : 'Text', f.type === 'yn' ? '1 = Yes, 0 = No' : (f.options || []).join(' | '), f.unit || '', [f.due ? `Follow-up at ${f.due} days` : '', m.ref].filter(Boolean).join(' · ')]); if (oth(f)) mdict.push([name, `${m.id}_${f.key}_other`, `${f.label} — specify (when Other)`, 'Text', '', '', 'Free text entered when Other is selected']) })
  }
  const afs = (settings.addonFields || []).filter(f => !f.archived)
  if (afs.length) {
    const rows = ops.filter(o => addonsFor(o, settings).length || Object.keys(o.addon || {}).length)
    if (rows.length) {
      const name = `${String(sn++).padStart(2, '0')}_Addon_Fields`, cols = ['Operation_ID', 'Patient_ID', 'Operation_Date', 'Operation', ...afs.map(f => f.var)]
      writeTable(wb.addWorksheet(name), ...withSite(rows.map(o => ({ ...base(o), ...Object.fromEntries(afs.map(f => [f.var, conv(f, o.addon?.[f.id])])) })), cols, site))
      afs.forEach(f => mdict.push([name, f.var, f.label, f.type === 'yn' ? 'Binary' : f.type === 'select' ? 'Categorical' : f.type === 'number' ? 'Numeric' : f.type === 'date' ? 'Date' : 'Text', f.type === 'yn' ? '1 = Yes, 0 = No' : (f.options || []).join(' | '), f.unit || '', ['User-defined add-on', f.due ? `Follow-up at ${f.due} days` : ''].filter(Boolean).join(' · ')]))
    }
  }
  if (mdict.length) {
    const md = wb.addWorksheet(`${String(sn).padStart(2, '0')}_Module_Dictionary`)
    md.columns = [['Sheet', 26], ['Variable', 26], ['Label', 40], ['Type', 12], ['Values', 60], ['Unit', 10], ['Notes / reference', 70]].map(([header, width]) => ({ header, width }))
    mdict.forEach(r => md.addRow(r)); md.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; md.getRow(1).fill = HEAD
  }
  return wb
}

export function toCSV(rows, cols) {
  const esc = v => { if (v === null || v === undefined) return ''; if (v instanceof Date) return v.toISOString().slice(0, 10); const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')
}
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000)
}
