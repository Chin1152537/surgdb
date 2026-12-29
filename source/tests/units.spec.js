// Unit tests (pure logic, no browser) for v4.10 features.
import { test, expect } from '@playwright/test'
import ExcelJS from 'exceljs'
import { residualPatch, fieldShown, optionsFor, NO_RESIDUAL, BREAST_HISTOLOGY, ONC_MODULES, DISEASE_FIELDS, isCancerSuggestion, NA } from '../src/lib/oncology.js'
import { migrate } from '../src/lib/store.js'
import { buildDerived } from '../src/lib/stats.js'
import { modulesFor } from '../src/lib/modules.js'
import { buildWorkbook, OP_COLUMNS } from '../src/lib/exportExcel.js'
import { DEFAULT_CATALOG } from '../src/lib/constants.js'

test.beforeEach(({}, info) => { test.skip(!info.project.name.endsWith('desktop')) })
const F = key => [...ONC_MODULES.flatMap(m => m.fields), ...Object.values(DISEASE_FIELDS).flat()].find(f => f.key === key)

test('residual: "no residual after neoadjuvant" sets measurement fields N/A, TRG 0 and breast pCR; back to Present clears them', () => {
  const onc = { cancerType: 'Breast cancer', lvi: 'Yes', tumor_size_cm: '2.1' }
  const p = residualPatch(onc, NO_RESIDUAL[0])
  expect(p).toMatchObject({ residual: NO_RESIDUAL[0], lvi: NA, pni: NA, tumor_size_cm: '', trg: 'TRG 0 (complete)', br_pcr: 'Yes', br_rcb: 'RCB-0 (pCR)', br_grade: NA })
  expect(p.ln_total, 'lymph nodes untouched').toBeUndefined()
  const back = residualPatch({ ...onc, ...p }, 'Present')
  expect(back).toMatchObject({ residual: 'Present', lvi: '', pni: '' })
  expect(back.trg, 'TRG kept (user decides)').toBeUndefined()
})

test('residual after prior excision: no TRG / pCR set', () => {
  const p = residualPatch({ cancerType: 'Colorectal cancer' }, NO_RESIDUAL[1])
  expect(p.trg).toBeUndefined(); expect(p.tumor_deposits).toBe(NA)
})

test('fields hide by cancer type and residual status', () => {
  expect(fieldShown(F('tumor_deposits'), { cancerType: 'Breast cancer' })).toBe(false)
  expect(fieldShown(F('tumor_deposits'), { cancerType: 'Colorectal cancer' })).toBe(true)
  expect(fieldShown(F('tumor_deposits'), {}), 'no type chosen yet → show').toBe(true)
  expect(fieldShown(F('differentiation'), { cancerType: 'Breast cancer' }), 'breast uses Nottingham grade').toBe(false)
  expect(fieldShown(F('crm'), { cancerType: 'Esophageal cancer' })).toBe(true)
  expect(fieldShown(F('lvi'), { cancerType: 'Gastric cancer', residual: NO_RESIDUAL[1] })).toBe(false)
  expect(fieldShown(F('ln_total'), { residual: NO_RESIDUAL[0] })).toBe(true)
})

test('breast histology list (WHO) for breast only; legacy values still selectable', () => {
  const br = optionsFor(F('histology'), { cancerType: 'Breast cancer' })
  for (const t of ['Tubular carcinoma', 'Invasive lobular carcinoma', 'Invasive breast carcinoma NST', 'DCIS', 'Metaplastic carcinoma', 'Adenoid cystic carcinoma']) expect(br).toContain(t)
  expect(optionsFor(F('histology'), { cancerType: 'Gastric cancer' })).not.toContain('Tubular carcinoma')
  expect(optionsFor(F('histology'), { cancerType: 'Breast cancer', histology: 'Signet-ring cell carcinoma' })[0], 'old value kept visible').toBe('Signet-ring cell carcinoma')
  expect(BREAST_HISTOLOGY.length).toBeGreaterThan(25)
})

test('"not cancer" dismissal removes a case from suggestions', () => {
  const o = { diagnosis: 'Breast mass, R/O malignancy' }
  expect(isCancerSuggestion(o)).toBe(true)
  expect(isCancerSuggestion({ ...o, onc: { notCancer: true } })).toBe(false)
  expect(isCancerSuggestion({ ...o, onc: { isCancer: true } })).toBe(false)
})

test('migration: oncology comorbidities merged into Underlying disease, originals kept, idempotent', () => {
  const d = { settings: {}, operations: [
    { id: 'a', comorbidities: ['HT'], onc: { comorbidities: ['Diabetes', 'Stroke'] } },
    { id: 'b', comorbidities: ['None'], onc: { comorbidities: ['COPD / Asthma'] } },
    { id: 'c', comorbidities: [], onc: { comorbidities: ['None'] } },
    { id: 'd', comorbidities: ['DM'] },
  ], migrations: { ugi: true, stoma: true, modules1: true } }
  migrate(d)
  const [a, b, c, dd] = d.operations
  expect(a.comorbidities.sort()).toEqual(['CVA', 'DM', 'HT'])
  expect(a.onc.comorbidities).toBeUndefined(); expect(a.onc.comorbidities_v1).toEqual(['Diabetes', 'Stroke'])
  expect(b.comorbidities).toEqual(['COPD/Asthma']); expect(d.settings.customComorbidities).toContain('COPD/Asthma')
  expect(c.comorbidities).toEqual(['None'])
  expect(dd.comorbidities).toEqual(['DM'])
  const snap = JSON.stringify(d.operations); migrate(d); expect(JSON.stringify(d.operations)).toBe(snap)
})

test('multiple procedures: logbook credit per procedure with own role; modules for every procedure', () => {
  const db = { catalog: DEFAULT_CATALOG, complications: [], patients: [{ id: 'p1', hn: 'H1' }], operations: [
    { id: 'OP-1', patientId: 'p1', opDate: '2026-12-20', subspecialty: 'Colorectal', operationName: 'Laparoscopic low anterior resection', myRole: 'Primary', surgeons: [],
      extraProcedures: [{ name: 'Diverting loop ileostomy', role: 'Assistant' }, { name: 'Laparoscopic cholecystectomy', role: '' }] }] }
  const [o] = buildDerived(db)
  expect(o.procCredits).toHaveLength(3)
  expect(o.procCredits[1]).toMatchObject({ role: 'Assistant' })
  expect(o.allProcIds.length).toBeGreaterThanOrEqual(o.procedureIds.length)
  const mods = modulesFor(db.operations[0]).map(m => m.id)
  expect(mods, 'LC module from the additional procedure').toContain('lc')
  expect(mods).toContain('crc')
})

test('export: Other_Procedures column + one row per procedure sheet', async () => {
  const db = { catalog: DEFAULT_CATALOG, complications: [], reflections: [], surgeons: [], selfScores: {}, settings: {}, patients: [{ id: 'p1', hn: 'H1', studyId: 'P-00001' }], operations: [
    { id: 'OP-2026-0001', patientId: 'p1', opDate: '2026-12-20', subspecialty: 'Colorectal', operationName: 'Laparoscopic LAR', myRole: 'Primary', surgeons: [], extraProcedures: [{ name: 'Diverting loop ileostomy', role: 'Assistant' }] },
    { id: 'OP-2026-0002', patientId: 'p1', opDate: '2026-12-21', subspecialty: 'General Surgery', operationName: 'Wound debridement', myRole: 'Primary', surgeons: [] }] }
  const ops = buildDerived(db)
  const wb = await buildWorkbook({ ops, columns: OP_COLUMNS, catalog: db.catalog, settings: db.settings, deidentified: true })
  const buf = await wb.xlsx.writeBuffer(); const rd = new ExcelJS.Workbook(); await rd.xlsx.load(buf)
  const ws = rd.getWorksheet('04b_Procedures'); expect(ws).toBeTruthy()
  const rows = []; ws.eachRow((r, i) => { if (i > 1) rows.push(r.values.slice(1)) })
  expect(rows).toHaveLength(3)
  const op = rd.getWorksheet('01_Operations'), head = op.getRow(1).values
  let r1 = null; op.eachRow((r, i) => { if (i > 1 && r.getCell(head.indexOf('Operation_ID')).value === 'OP-2026-0001') r1 = r })
  expect(r1.getCell(head.indexOf('Other_Procedures')).value).toBe('Diverting loop ileostomy')
  expect(r1.getCell(head.indexOf('N_Procedures')).value).toBe(2)
})

test('Other → specify text is exported next to the coded value (modules + oncology), and only when Other is chosen', async () => {
  const base = { patientId: 'p1', subspecialty: 'Colorectal', myRole: 'Primary', surgeons: [] }
  const db = { catalog: DEFAULT_CATALOG, complications: [], reflections: [], surgeons: [], selfScores: {}, settings: {}, patients: [{ id: 'p1', hn: 'H1', studyId: 'P-00001' }], operations: [
    { ...base, id: 'OP-1', opDate: '2026-12-20', operationName: 'Transverse colectomy', approach: 'Other', approach_other: 'NOTES', mod: { crc: { resection: 'Other', resection_other: 'Transverse colectomy' } }, modAdd: ['crc'] },
    { ...base, id: 'OP-2', opDate: '2026-12-21', operationName: 'Sigmoidectomy', mod: { crc: { resection: 'Sigmoidectomy', resection_other: 'stale text' } } },
    { ...base, id: 'OP-3', opDate: '2026-12-22', subspecialty: 'Breast', operationName: 'Mastectomy', onc: { cancerType: 'Breast cancer', histology: 'Other', histology_other: 'Secretory carcinoma' } }] }
  const ops = buildDerived(db)
  const rd = async wb => { const b = await wb.xlsx.writeBuffer(); const w = new ExcelJS.Workbook(); await w.xlsx.load(b); return w }
  const wb = await rd(await buildWorkbook({ ops, columns: OP_COLUMNS, catalog: db.catalog, settings: db.settings, deidentified: true }))
  const ws = wb.worksheets.find(w => /_M_Colorectal/.test(w.name)); expect(ws).toBeTruthy()
  const hdr = ws.getRow(1).values, col = n => hdr.indexOf(n)
  expect(col('crc_resection_other')).toBe(col('crc_resection') + 1)
  const byId = (w, id) => { for (let r = 2; r <= w.rowCount; r++) if (w.getRow(r).getCell(1).value === id) return w.getRow(r) }
  expect(byId(ws, 'OP-1').getCell(col('crc_resection_other')).value).toBe('Transverse colectomy')
  expect(byId(ws, 'OP-2').getCell(col('crc_resection_other')).value ?? null, 'text left from an earlier Other is not exported').toBeNull()
  const main = wb.worksheets.find(w => w.getRow(1).values.includes('Surgical_Approach_Other')); expect(main).toBeTruthy()
  const mh = main.getRow(1).values; expect(byId(main, 'OP-1').getCell(mh.indexOf('Surgical_Approach_Other')).value).toBe('NOTES')
  const { buildOncologyWorkbook } = await import('../src/lib/exportOncology.js')
  const owb = await rd(await buildOncologyWorkbook({ ops: ops.filter(o => o.id === 'OP-3'), patientsById: { p1: db.patients[0] }, deidentified: true, numeric: false }))
  const pw = owb.getWorksheet('03_Pathology_Registry'), ph = pw.getRow(1).values
  expect(pw.getRow(2).getCell(ph.indexOf('histology_other')).value).toBe('Secretory carcinoma')
})
