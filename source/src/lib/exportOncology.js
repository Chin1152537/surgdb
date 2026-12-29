import ExcelJS from 'exceljs'
import { ONC_MODULES, DISEASE_FIELDS, SPECIAL, SPECIAL_CODE, NA, REC_STATUS, VITAL, DEATH_CAUSE, REC_PATTERN, oncDerived, kaplanMeier, allOncVars, ENDPOINT_DEFS, CANCER_TYPES, lnAdequacy, LN_BENCHMARKS, tumorResected } from './oncology'
import { CD_RANK } from './constants'
import { withSite, cleanSite } from './exportExcel'

const MO = 30.4375
const D = s => (s ? new Date(s + 'T00:00:00Z') : null)
const N = v => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v)
const HEAD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B21B6' } }
const mod = id => ONC_MODULES.find(m => m.id === id).fields

// value coding: labels (default) or numeric codes (codebook)
function coder(numeric) {
  return (fd, v) => {
    if (v === undefined || v === null || v === '') return null
    if (fd.type === 'number' || fd.type === 'int') return N(v)
    if (fd.type === 'date') return D(v)
    if (fd.type === 'multi') return Array.isArray(v) ? v.join('; ') : v
    if (fd.type === 'select') {
      if (!numeric) return v
      if (SPECIAL_CODE[v] !== undefined) return SPECIAL_CODE[v]
      const opts = fd.options.filter(o => !SPECIAL.includes(o))
      if (opts[0] === 'Yes' && opts[1] === 'No') return v === 'Yes' ? 1 : v === 'No' ? 0 : null
      const i = opts.indexOf(v); return i >= 0 ? i + 1 : v
    }
    return v
  }
}
export function codebookRows(fd) {
  if (fd.type === 'multi') return fd.options.map(o => [fd.key, o, o, 'Multiple values separated by "; "'])
  if (fd.type !== 'select') return []
  const opts = fd.options.filter(o => !SPECIAL.includes(o))
  const yn = opts[0] === 'Yes' && opts[1] === 'No'
  return [
    ...opts.map((o, i) => [fd.key, yn ? (o === 'Yes' ? 1 : 0) : i + 1, o, '']),
    ...fd.options.filter(o => SPECIAL.includes(o)).map(o => [fd.key, SPECIAL_CODE[o], o, 'Special missing code']),
  ]
}

const EXTRA_FIELDS = {
  rec_status: { key: 'rec_status', label: 'Recurrence status', type: 'select', options: REC_STATUS },
  vital: { key: 'vital', label: 'Vital status', type: 'select', options: VITAL },
  death_cause: { key: 'death_cause', label: 'Cause of death', type: 'select', options: DEATH_CAUSE },
  pattern: { key: 'pattern', label: 'Recurrence pattern', type: 'select', options: REC_PATTERN },
}

let SITE = ''
function sheet(wb, name, rows, cols, lists) {
  ;[rows, cols] = withSite(rows, cols, SITE)
  const ws = wb.addWorksheet(name)
  ws.columns = cols.map(c => ({ header: c, key: c, width: Math.min(34, Math.max(11, c.length + 2)) }))
  rows.forEach(r => ws.addRow(Object.fromEntries(cols.map(c => [c, r[c] ?? null]))))
  const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = HEAD
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } }
  cols.forEach((c, i) => {
    if (/date$/i.test(c)) ws.getColumn(i + 1).numFmt = 'yyyy-mm-dd'
    // dropdown validation (label mode) — lets the workbook be used for further data entry
    if (lists && lists[c]) {
      const last = rows.length + 300
      for (let r = 2; r <= last; r++) ws.getCell(r, i + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [lists[c]], showErrorMessage: true, errorStyle: 'warning', error: 'ค่านี้ไม่อยู่ในรายการ (ดู Codebook)' }
    }
  })
  return ws
}

export async function buildOncologyWorkbook({ ops, patientsById, deidentified, numeric, filterText, site }) {
  SITE = cleanSite(site)
  const wb = new ExcelJS.Workbook(); wb.creator = 'Surgical Database — Oncology'; wb.created = new Date()
  const code = coder(numeric)
  const vars = allOncVars()
  const pid = o => o.patient?.studyId
  const rows = ops.map(o => ({ o, on: o.onc || {}, od: oncDerived(o, patientsById[o.patientId]), fu: patientsById[o.patientId]?.fu || {} }))
  const hasOth = fd => fd.type === 'select' && fd.options.includes('Other')
  const fields = (on, fs) => Object.fromEntries(fs.flatMap(fd => [[fd.key, code(fd, on[fd.key])], ...(hasOth(fd) ? [[`${fd.key}_other`, (on[fd.key] === 'Other' && on[`${fd.key}_other`]) || null]] : [])]))

  // dropdown lists (hidden sheet written at the end so README is the first tab)
  const listFields = [...vars.filter(v => v.type === 'select'), ...Object.values(EXTRA_FIELDS), { key: 'Cancer_Type', options: CANCER_TYPES }]
  const colLetter = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) } return s }
  const lists = {}
  if (!numeric) listFields.forEach((fd, i) => { const L = colLetter(i + 1); lists[fd.key] = `_lists!$${L}$1:$${L}$${fd.options.length}` })

  // 0 README
  const rd = wb.addWorksheet('README', { properties: { tabColor: { argb: 'FF5B21B6' } } })
  rd.getColumn(1).width = 26; rd.getColumn(2).width = 120
  ;[
    ['UNIVERSAL SURGICAL ONCOLOGY DATABASE — RESEARCH EXPORT', ''],
    ['Exported', new Date().toLocaleString()], ['Dataset', deidentified ? 'De-identified (Patient_ID = Study ID; no HN / name)' : 'IDENTIFIED — contains HN / name'],
    ['Value format', numeric ? 'Numeric codes (see 11_Codebook)' : 'Text labels with Excel dropdowns (codes in 11_Codebook)'],
    ['Site', SITE ? `${SITE} — all IDs prefixed “${SITE}-” (multicentre-ready)` : 'Not set (single-centre)'],
    ['Filters', filterText || 'None'], ['Records', `${rows.length} cancer operations · ${new Set(rows.map(r => r.o.patientId)).size} patients`], ['', ''],
    ['Keys', 'Patient_ID → 01_Patient_Registry (1 row/patient). Operation_ID → all other sheets (1 row/operation), except 07_Recurrence_Registry (1 row/recurrence event).'],
    ['Missing data', 'Blank = Missing (never entered) · Not applicable = 7 · Unknown = 8 · Not recorded = 9 (numeric mode). Unknown recurrence status is NEVER treated as "no recurrence".'],
    ['Raw vs derived', 'Derived variables are prefixed drv_ and documented with their formula in 10_Data_Dictionary.'],
    ['Time zero', 'Date of the index operation. Times are in days (…_days) and months (…_months = days / 30.4375).'],
    ...Object.entries(ENDPOINT_DEFS).map(([k, v]) => [k, v]),
    ['', ''], ['R', 'library(survival); d <- readxl::read_excel(f, "08_Survival_FollowUp"); survfit(Surv(drv_OS_months, drv_OS_event) ~ 1, d)'],
    ['Stata', 'import excel using f, sheet("08_Survival_FollowUp") firstrow clear · stset drv_OS_months, failure(drv_OS_event) · sts graph'],
  ].forEach(l => rd.addRow(l))
  rd.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF5B21B6' } }; rd.getColumn(2).alignment = { wrapText: true, vertical: 'top' }

  // 1 Patient registry (one row per patient)
  const byPt = new Map(); rows.forEach(r => { if (!byPt.has(r.o.patientId)) byPt.set(r.o.patientId, []); byPt.get(r.o.patientId).push(r) })
  const pRows = [...byPt.values()].map(list => {
    const first = [...list].sort((a, b) => a.o.opDate.localeCompare(b.o.opDate))[0]
    const p = first.o.patient
    return { Patient_ID: pid(first.o), ...(deidentified ? {} : { HN: p.hn, Patient_Name: p.name }), Sex: first.o.sex, Age_at_first_cancer_op: N(first.o.age), BMI: N(first.o.bmi), ASA: first.o.asa,
      Comorbidities: (first.o.comorbidities || []).join('; ') || null, ...fields(first.on, mod('M01')), N_cancer_operations: list.length,
      Last_FU_date: D(first.fu.last_fu_date), Vital_status: code(EXTRA_FIELDS.vital, first.fu.vital), Death_date: D(first.fu.death_date), Death_cause: code(EXTRA_FIELDS.death_cause, first.fu.death_cause) }
  })
  sheet(wb, '01_Patient_Registry', pRows, Object.keys(pRows[0] || { Patient_ID: 1 }), lists)

  // 2 Operation registry
  const oRows = rows.map(({ o, on, od }) => ({ Operation_ID: o.id, Patient_ID: pid(o), Cancer_Type: on.cancerType, episode: code(mod('M03')[0], on.episode), intent: code(mod('M03')[1], on.intent),
    Operation_date: D(o.opDate), Operation_name: o.operationName, Subspecialty: o.subspecialty, Urgency: o.urgency, Approach: o.approach, Conversion: o.conversion === true ? 1 : o.conversion === false ? 0 : null,
    Operative_time_min: N(o.opTime), EBL_mL: N(o.ebl), Transfusion: o.transfusion === true ? 1 : o.transfusion === false ? 0 : null,
    en_bloc: code(mod('M03').find(x => x.key === 'en_bloc'), on.en_bloc), multivisceral: code(mod('M03').find(x => x.key === 'multivisceral'), on.multivisceral), ...fields(on, mod('M02')),
    LOS_days: N(o.los), ICU_admission: o.icu === true ? 1 : o.icu === false ? 0 : null, drv_Any_complication: o.anyCx ? 1 : 0, drv_Max_CD_grade: o.maxCD || 'None', drv_Max_CD_numeric: o.maxCD ? CD_RANK[o.maxCD] : 0,
    drv_Major_complication: o.majorCx ? 1 : 0, Reoperation: o.reoperation ? 1 : 0, Readmission_30d: o.readmission30d ? 1 : 0, drv_Mortality_30d: o.death ? 1 : 0, drv_Mortality_90d: od.mort90 }))
  sheet(wb, '02_Operation_Registry', oRows, Object.keys(oRows[0] || { Operation_ID: 1 }), { ...lists, Cancer_Type: lists.Cancer_Type })

  const opSheet = (name, extra = () => ({}), ...ids) => {
    const fs = ids.flatMap(mod)
    const r = rows.map(x => ({ Operation_ID: x.o.id, Patient_ID: pid(x.o), Cancer_Type: x.on.cancerType, ...fields(x.on, fs), ...extra(x) }))
    sheet(wb, name, r, ['Operation_ID', 'Patient_ID', 'Cancer_Type', ...fs.flatMap(f => hasOth(f) ? [f.key, `${f.key}_other`] : [f.key]), ...Object.keys(extra(rows[0] || { o: {}, on: {}, od: {} }))], lists)
  }
  opSheet('03_Pathology_Registry', () => ({}), 'M05')
  opSheet('04_LN_Margin_Registry', x => { const a = lnAdequacy(x.o); return { drv_LN_negative: x.od.ln_neg ?? null, drv_LN_ratio: x.od.lnr ?? null, drv_R0: x.od.r0 ?? null, drv_LN_benchmark_group: a.group, drv_LN_benchmark_min: a.min, drv_LN_post_neoadjuvant: a.neo ? 1 : 0, drv_Tumor_resected: (t => t.value === 'Yes' ? 1 : t.value === 'No' ? 0 : null)(tumorResected(x.o)), drv_LN_adequacy_status: a.status, drv_LN_adequate: a.adequate } }, 'M06', 'M07')
  opSheet('05_Cancer_Staging', x => ({}), 'M08')
  opSheet('06_Adjuvant_Treatment', () => ({}), 'M09')

  // 7 Recurrence registry (long)
  const recRows = []
  let rid = 0
  for (const { o, on } of rows) {
    const recs = (on.recurrences || [])
    if (!recs.length) recRows.push({ Recurrence_ID: null, Operation_ID: o.id, Patient_ID: pid(o), rec_status: code(EXTRA_FIELDS.rec_status, on.rec_status) })
    for (const r of recs) recRows.push({ Recurrence_ID: `RC-${String(++rid).padStart(4, '0')}`, Operation_ID: o.id, Patient_ID: pid(o), rec_status: code(EXTRA_FIELDS.rec_status, on.rec_status), Recurrence_date: D(r.date), pattern: code(EXTRA_FIELDS.pattern, r.pattern), Recurrence_site: r.site || null, Subsequent_treatment: r.treatment || null, Reoperation_for_recurrence: r.reop === 'Yes' ? 1 : r.reop === 'No' ? 0 : null, drv_Time_to_recurrence_days: r.date && o.opDate ? Math.round((new Date(r.date) - new Date(o.opDate)) / 864e5) : null })
  }
  sheet(wb, '07_Recurrence_Registry', recRows, ['Recurrence_ID', 'Operation_ID', 'Patient_ID', 'rec_status', 'Recurrence_date', 'pattern', 'Recurrence_site', 'Subsequent_treatment', 'Reoperation_for_recurrence', 'drv_Time_to_recurrence_days'], lists)

  // 8 Survival follow-up (one row per operation; endpoints computed for index operations)
  const ep = (x, k) => ({ [`drv_${k}_days`]: x.od[k.toLowerCase()].time, [`drv_${k}_months`]: x.od[k.toLowerCase()].time === null ? null : +(x.od[k.toLowerCase()].time / MO).toFixed(2), [`drv_${k}_event`]: x.od[k.toLowerCase()].event })
  const sRows = rows.map(x => ({ Operation_ID: x.o.id, Patient_ID: pid(x.o), Cancer_Type: x.on.cancerType, drv_Index_operation: x.od.index ? 1 : 0, drv_Curative_nonR2: x.od.curative ? 1 : 0, Operation_date: D(x.o.opDate),
    Last_FU_date: D(x.fu.last_fu_date), vital: code(EXTRA_FIELDS.vital, x.fu.vital), Death_date: D(x.fu.death_date), death_cause: code(EXTRA_FIELDS.death_cause, x.fu.death_cause),
    rec_status: code(EXTRA_FIELDS.rec_status, x.on.rec_status), drv_First_recurrence_date: D(x.od.firstRecDate), drv_Any_recurrence: x.od.anyRec, drv_Local_recurrence: x.od.localRec, drv_Regional_recurrence: x.od.regionalRec, drv_Distant_recurrence: x.od.distantRec,
    Second_primary: code({ type: 'select', options: ['Yes', 'No', 'Unknown', 'Not recorded', 'N/A'] }, x.on.second_primary), Second_primary_date: D(x.on.second_primary_date), drv_FU_days: x.od.fuDays,
    ...ep(x, 'OS'), ...ep(x, 'DFS'), ...ep(x, 'RFS'), ...ep(x, 'CSS') }))
  sheet(wb, '08_Survival_FollowUp', sRows, Object.keys(sRows[0] || { Operation_ID: 1 }), lists)

  // 9 Disease-specific (all columns; fields of other cancer types = Not applicable)
  const dsCols = Object.entries(DISEASE_FIELDS).flatMap(([ct, fs]) => fs.map(f => ({ ...f, ct })))
  const dRows = rows.map(x => ({ Operation_ID: x.o.id, Patient_ID: pid(x.o), Cancer_Type: x.on.cancerType, ...Object.fromEntries(dsCols.flatMap(f => [[f.key, f.ct === x.on.cancerType ? code(f, x.on[f.key]) : (numeric ? SPECIAL_CODE[NA] : NA)], ...(hasOth(f) ? [[`${f.key}_other`, (f.ct === x.on.cancerType && x.on[f.key] === 'Other' && x.on[`${f.key}_other`]) || null]] : [])])) }))
  sheet(wb, '09_Disease_Specific', dRows, ['Operation_ID', 'Patient_ID', 'Cancer_Type', ...dsCols.flatMap(f => hasOth(f) ? [f.key, `${f.key}_other`] : [f.key])], lists)

  // 10 Data dictionary
  const dict = []
  let vid = 0
  const add = (name, label, def, type, unit, allowed, coding, req, scope, source, formula) => dict.push({ Variable_ID: `V${String(++vid).padStart(3, '0')}`, Variable_name: name, Variable_label: label, Definition: def, Data_type: type, Unit: unit, Allowed_values: allowed, Coding_system: coding, Required: req, Scope: scope, Data_source: source, Calculation_formula: formula })
  const typeOf = fd => ({ select: 'String (categorical)', multi: 'String (multi-select)', number: 'Decimal', int: 'Integer', date: 'Date', text: 'String' })[fd.type]
  if (SITE) add('Site', 'Site (hospital) code', 'Contributing centre; every *_ID is prefixed with it', 'String', '', SITE, '', 'Required', 'Universal', 'Settings', '')
  add('Operation_ID', 'Operation identifier', 'Unique ID of each operation', 'String', '', 'OP-YYYY-NNNN', '', 'Required', 'Universal', 'System', '')
  add('Patient_ID', 'Patient study ID', 'Pseudonymous patient ID', 'String', '', 'P-NNNNN', '', 'Required', 'Universal', 'System', '')
  add('Cancer_Type', 'Cancer type', 'Primary cancer category', 'String (categorical)', '', CANCER_TYPES.join(' / '), 'See Codebook', 'Required', 'Universal', 'Surgeon', '')
  for (const v of vars) add(v.key, v.label, v.def || '', typeOf(v), v.unit || '', v.options ? v.options.join(' / ') : '', v.type === 'select' ? 'See 11_Codebook; 7=N/A 8=Unknown 9=Not recorded' : '', v.required ? 'Required' : 'Optional', v.scope, v.sheet === 'Pathology' || v.sheet === 'LN_Margin' || v.sheet === 'Staging' ? 'Pathology report' : 'Medical record', '')
  for (const v of vars.filter(v => v.type === 'select' && v.options.includes('Other'))) add(`${v.key}_other`, `${v.label} — specify`, `Free text entered when ${v.key} = Other`, 'String', '', '', '', 'Optional', v.scope, 'Surgeon', '')
  for (const v of Object.values(EXTRA_FIELDS)) add(v.key, v.label, '', 'String (categorical)', '', v.options.join(' / '), 'See 11_Codebook', 'Required (follow-up)', 'Universal', 'Follow-up', '')
  ;[
    ['drv_LN_negative', 'Negative lymph nodes', 'Integer', '', 'ln_total − ln_pos'],
    ['drv_LN_ratio', 'Lymph node ratio', 'Decimal', 'ratio', 'ln_pos / ln_total (blank if ln_total = 0 or missing)'],
    ['drv_R0', 'R0 resection', 'Binary', '1/0', '1 if r_status = R0; 0 if R1/R2; blank if RX/unknown'],
    ['drv_LN_benchmark_group', 'LN yield benchmark group', 'String', '', 'Colon / Rectal (crc_location) · Breast ALND / SLNB (br_axilla) · HCC · Intrahepatic / Perihilar / Distal CCA (cca_location) · Gallbladder · Gastric · Esophageal · Pancreatic'],
    ['drv_LN_benchmark_min', 'Minimum LN benchmark', 'Integer', 'nodes', LN_BENCHMARKS.map(b => `${b.group} ${b.min ? (b.approx ? '≈' : '≥') + b.min : 'no minimum'}`).join('; ')],
    ['drv_LN_post_neoadjuvant', 'Post-neoadjuvant specimen', 'Binary', '1/0', '1 if neoadjuvant ≠ None/Unknown — analyse adequacy separately'],
    ['drv_Tumor_resected', 'Primary tumor resected', 'Binary', '1/0', 'tumor_resected if recorded; else episode = Diverting/non-resectional → 0; else guessed from operation name (resection vs stoma/bypass/biopsy keywords)'],
    ['drv_LN_adequacy_status', 'LN adequacy status', 'String', '', 'Adequate (ln_total ≥ benchmark) / Inadequate / No lymphadenectomy / No benchmark / Not applicable (primary tumor not resected) / Not evaluable (non-curative, missing LN, unclassified)'],
    ['drv_LN_adequate', 'Adequate LN yield', 'Binary', '1/0', '1 = ln_total ≥ benchmark; 0 = below benchmark or no lymphadenectomy; blank = no benchmark / not evaluable'],
    ['drv_Mortality_30d', '30-day mortality', 'Binary', '1/0', 'death ≤30 d of operation or any complication CD V'],
    ['drv_Mortality_90d', '90-day mortality', 'Binary', '1/0', '1 if death_date − operation_date ≤ 90; 0 if alive with follow-up ≥ 90 d; blank otherwise (unknown)'],
    ['drv_Max_CD_numeric', 'Highest Clavien-Dindo (ordinal)', 'Integer', '0–7', 'max over complication events; 0 = none'],
    ['drv_Any_recurrence', 'Any recurrence', 'Binary', '1/0', 'rec_status = Recurrence → 1; "No recurrence (confirmed)" → 0; Unknown/Not assessed → blank'],
    ['drv_Local_recurrence / Regional / Distant', 'Recurrence by pattern', 'Binary', '1/0', 'any recurrence event with pattern = Local / Regional / Distant'],
    ['drv_FU_days', 'Follow-up time', 'Integer', 'days', '(death_date or last_FU_date) − operation_date'],
    ['drv_OS_days / months / event', 'Overall survival', 'Integer / Decimal / Binary', 'days, months', ENDPOINT_DEFS.OS],
    ['drv_DFS_days / months / event', 'Disease-free survival', 'Integer / Decimal / Binary', 'days, months', ENDPOINT_DEFS.DFS],
    ['drv_RFS_days / months / event', 'Recurrence-free survival', 'Integer / Decimal / Binary', 'days, months', ENDPOINT_DEFS.RFS],
    ['drv_CSS_days / months / event', 'Cancer-specific survival', 'Integer / Decimal / Binary', 'days, months', ENDPOINT_DEFS.CSS],
  ].forEach(([n, l, t, u, fx]) => add(n, l, 'Derived — do not edit', t, u, '', '', 'Derived', 'Universal', 'Calculated', fx))
  sheet(wb, '10_Data_Dictionary', dict, Object.keys(dict[0]))
  const ddw = wb.getWorksheet('10_Data_Dictionary'); ddw.getColumn(4).width = 50; ddw.getColumn(7).width = 50; ddw.getColumn(12).width = 60

  // 11 Codebook
  const cb = [...vars, ...Object.values(EXTRA_FIELDS), { key: 'Cancer_Type', type: 'select', options: CANCER_TYPES }].flatMap(codebookRows).map(([v, c, l, n]) => ({ Variable_name: v, Code: c, Label: l, Note: n }))
  sheet(wb, '11_Codebook', cb, ['Variable_name', 'Code', 'Label', 'Note'])

  // 12 Summary
  const sm = wb.addWorksheet('12_Dashboard_Summary')
  sm.columns = [{ width: 30 }, { width: 12 }, { width: 12 }, { width: 20 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 20 }]
  sm.addRow(['Oncology summary (computed at export — static values)']).font = { bold: true, size: 13 }
  sm.addRow([])
  const hdr = sm.addRow(['Cancer type', 'Operations', 'Index ops', 'R0 n/N (%)', 'LN yield median', '90-d mortality', 'Recurrence', '3-yr OS (KM)', '5-yr OS (KM)', 'Adequate LN n/N (%)']); hdr.font = { bold: true, color: { argb: 'FFFFFFFF' } }; hdr.fill = HEAD
  const pct = (a, b) => (b ? `${a}/${b} (${(100 * a / b).toFixed(1)}%)` : '–')
  for (const t of ['All', ...CANCER_TYPES]) {
    const a = t === 'All' ? rows : rows.filter(r => r.on.cancerType === t); if (!a.length) continue
    const idx = a.filter(r => r.od.index)
    const r0k = a.filter(r => r.od.r0 !== null), m90k = a.filter(r => r.od.mort90 !== null), reck = idx.filter(r => r.od.anyRec !== null)
    const ln = a.map(r => N(r.on.ln_total)).filter(x => x !== null).sort((x, y) => x - y)
    const km = kaplanMeier(idx.map(r => r.od.os))
    const yr = y => km.n && (km.maxT >= y * 365.25 || km.at(y * 365.25) === 0) ? `${(km.at(y * 365.25) * 100).toFixed(1)}%` : 'NR'
    sm.addRow([t, a.length, idx.length, pct(r0k.filter(r => r.od.r0 === 1).length, r0k.length), ln.length ? ln[Math.floor((ln.length - 1) / 2)] : '–', pct(m90k.filter(r => r.od.mort90 === 1).length, m90k.length), pct(reck.filter(r => r.od.anyRec === 1).length, reck.length), yr(3), yr(5), (() => { const L = a.map(r => lnAdequacy(r.o)).filter(x => x.adequate !== null); return pct(L.filter(x => x.adequate === 1).length, L.length) })()])
  }
  sm.addRow([]); sm.addRow(['Denominators exclude unknown / missing values. NR = not reached (follow-up shorter than time point).']).font = { italic: true, color: { argb: 'FF64748B' } }

  // order: README first, hidden lists last
  if (!numeric) { const L = wb.addWorksheet('_lists', { state: 'hidden' }); listFields.forEach((fd, c) => fd.options.forEach((o, i) => { L.getCell(i + 1, c + 1).value = o })) }
  return wb
}
