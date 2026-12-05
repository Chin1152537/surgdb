import { useMemo, useState } from 'react'
import { FileSpreadsheet, FileText, ShieldCheck, ShieldAlert, Loader2, Ribbon } from 'lucide-react'
import { buildOncologyWorkbook } from '../lib/exportOncology'
import { useDB } from '../lib/store'
import { applyFilter, EMPTY_FILTER } from '../lib/stats'
import { buildWorkbook, OP_COLUMNS, IDENTIFIER_COLUMNS, operationRow, complicationRows, toCSV, download, withSite, cleanSite } from '../lib/exportExcel'
import MergeCard from '../components/MergeCard'
import { SUBSPECIALTIES, SPECIALTY_FIELDS, MONTHS, getCauses } from '../lib/constants'
import { Card, Field, Select } from '../components/ui'

const SPEC_KEYS = Object.values(SPECIALTY_FIELDS).flat().map(f => f.key)
const CORE = OP_COLUMNS.filter(c => !SPEC_KEYS.includes(c))

export default function ExportPage() {
  const { derived, db, role, actions } = useDB()
  const [sub, setSub] = useState('')
  const [from, setFrom] = useState(''), [to, setTo] = useState('')
  const [surgeon, setSurgeon] = useState(''), [proc, setProc] = useState('')
  const forcedDeid = role === 'Researcher' || role === 'Department Head'
  const [deid, setDeid] = useState(true)
  const [cols, setCols] = useState(() => new Set(OP_COLUMNS.filter(c => !IDENTIFIER_COLUMNS.includes(c))))
  const [busy, setBusy] = useState(false)
  const [numeric, setNumeric] = useState(false)
  const deidentified = forcedDeid || deid
  const site = cleanSite(db.settings.siteCode)

  const ops = useMemo(() => applyFilter(derived, { ...EMPTY_FILTER, subspecialty: sub, surgeon, procedure: proc }).filter(o => (!from || o.opDate >= from) && (!to || o.opDate <= to)).sort((a, b) => a.opDate.localeCompare(b.opDate)), [derived, sub, from, to, surgeon, proc])
  const filterText = [sub && `Subspecialty = ${sub}`, from && `From ${from}`, to && `To ${to}`, surgeon && `Surgeon = ${surgeon}`, proc && `Procedure = ${db.catalog.find(c => c.id === proc)?.name}`].filter(Boolean).join('; ')
  const chosen = OP_COLUMNS.filter(c => cols.has(c) && !(deidentified && IDENTIFIER_COLUMNS.includes(c)))
  const stamp = new Date().toISOString().slice(0, 10)
  const base = `SurgicalDB_${site ? site + '_' : ''}${sub ? sub.replace(/\s+/g, '') + '_' : ''}${deidentified ? 'deid' : 'IDENTIFIED'}_${stamp}`

  const xlsx = async () => {
    setBusy(true)
    try {
      const wb = await buildWorkbook({ ops, columns: chosen, deidentified, filterText, catalog: db.catalog, causes: getCauses(db), site })
      const buf = await wb.xlsx.writeBuffer()
      download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${base}.xlsx`)
      actions.logEvent('EXPORT', 'dataset', `xlsx ${ops.length} ops (${deidentified ? 'de-identified' : 'IDENTIFIED'}) ${filterText}`)
    } finally { setBusy(false) }
  }
  const csv = () => {
    const catalogById = Object.fromEntries(db.catalog.map(c => [c.id, c]))
    const rows = ops.map(o => operationRow(o, { catalogById }))
    download(new Blob([toCSV(...withSite(rows, ['Operation_ID', ...chosen.filter(c => c !== 'Operation_ID')], site))], { type: 'text/csv' }), `${base}_01_Operations.csv`)
    const cx = complicationRows(ops)
    setTimeout(() => download(new Blob([toCSV(...withSite(cx, Object.keys(cx[0] || { Complication_ID: 1, Operation_ID: 1 }), site))], { type: 'text/csv' }), `${base}_02_Complications.csv`), 400)
    actions.logEvent('EXPORT', 'dataset', `csv ${ops.length} ops (${deidentified ? 'de-identified' : 'IDENTIFIED'}) ${filterText}`)
  }
  const oncOps = ops.filter(o => o.onc?.isCancer)
  const oncXlsx = async () => {
    setBusy(true)
    try {
      const wb = await buildOncologyWorkbook({ ops: oncOps, patientsById: Object.fromEntries(db.patients.map(p => [p.id, p])), deidentified, numeric, filterText, site })
      const buf = await wb.xlsx.writeBuffer()
      download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `SurgicalOncologyDB_${site ? site + '_' : ''}${deidentified ? 'deid' : 'IDENTIFIED'}_${numeric ? 'coded' : 'labels'}_${stamp}.xlsx`)
      actions.logEvent('EXPORT', 'oncology dataset', `xlsx ${oncOps.length} cancer ops (${deidentified ? 'de-identified' : 'IDENTIFIED'}, ${numeric ? 'coded' : 'labels'}) ${filterText}`)
    } finally { setBusy(false) }
  }
  const toggle = c => setCols(s => { const n = new Set(s); n.has(c) ? n.delete(c) : n.add(c); return n })
  const setGroup = (list, on) => setCols(s => { const n = new Set(s); list.forEach(c => on ? n.add(c) : n.delete(c)); return n })

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Export Data</h1><p className="text-sm text-slate-500">Research-ready workbook: START_HERE · 01_Operations · 02_Complications · 03_Data_Dictionary · 04_Lookups (พร้อมใช้ใน SPSS / Stata / R)</p></div>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="1. เลือกข้อมูล">
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Subspecialty"><Select value={sub} onChange={setSub} options={SUBSPECIALTIES} placeholder="ทุก unit" /></Field>
              <Field label="From"><input type="date" className="inp" value={from} onChange={e => setFrom(e.target.value)} /></Field>
              <Field label="To"><input type="date" className="inp" value={to} onChange={e => setTo(e.target.value)} /></Field>
              <Field label="Surgeon"><Select value={surgeon} onChange={setSurgeon} options={db.surgeons.map(s => ({ value: s.id, label: s.name }))} placeholder="ทุกคน" /></Field>
              <Field label="Procedure" className="md:col-span-2"><Select value={proc} onChange={setProc} options={db.catalog.map(c => ({ value: c.id, label: c.name }))} placeholder="ทุก procedure" /></Field>
            </div>
          </Card>
          <Card title="2. เลือกตัวแปร (01_Operations)" right={<div className="flex gap-2 text-xs"><button className="text-brand-700 underline" onClick={() => setGroup(OP_COLUMNS, true)}>ทั้งหมด</button><button className="text-brand-700 underline" onClick={() => setGroup(OP_COLUMNS.filter(c => c !== 'Operation_ID'), false)}>ไม่เลือก</button></div>}>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-4">
              {CORE.map(c => {
                const idc = IDENTIFIER_COLUMNS.includes(c), dis = c === 'Operation_ID' || (idc && deidentified)
                return <label key={c} className={`flex items-center gap-1.5 text-sm ${dis && c !== 'Operation_ID' ? 'text-slate-300 line-through' : ''}`}><input type="checkbox" disabled={dis} checked={c === 'Operation_ID' || (cols.has(c) && !(idc && deidentified))} onChange={() => toggle(c)} /><span className="font-mono text-xs">{c}</span>{idc && <ShieldAlert size={12} className="text-rose-500" />}</label>
              })}
            </div>
            <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-slate-600">Specialty-specific variables ({SPEC_KEYS.length})</summary>
              {Object.entries(SPECIALTY_FIELDS).map(([s, fs]) => (
                <div key={s} className="mt-2"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500">{s} <button className="text-brand-700 underline" onClick={() => setGroup(fs.map(f => f.key), true)}>all</button><button className="text-brand-700 underline" onClick={() => setGroup(fs.map(f => f.key), false)}>none</button></div>
                  <div className="grid grid-cols-2 gap-x-4 md:grid-cols-3">{fs.map(f => <label key={f.key} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={cols.has(f.key)} onChange={() => toggle(f.key)} /><span>{f.label}</span></label>)}</div></div>
              ))}
            </details>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="3. Privacy">
            <label className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${deidentified ? 'border-brand-500 bg-brand-50' : 'border-rose-300 bg-rose-50'}`}>
              <input type="checkbox" className="mt-1" checked={deidentified} disabled={forcedDeid} onChange={e => setDeid(e.target.checked)} />
              <span>{deidentified ? <><ShieldCheck size={15} className="inline text-brand-700" /> <b>De-identified</b> — ตัด HN / ชื่อ ออก, Patient_ID = Study ID (P-xxxxx)</> : <><ShieldAlert size={15} className="inline text-rose-600" /> <b>Identified</b> — มี HN และชื่อผู้ป่วย ใช้เฉพาะงาน clinical/QI ภายใน เก็บใน storage ที่โรงพยาบาลอนุมัติ</>}</span>
            </label>
            {forcedDeid && <p className="mt-2 text-xs text-slate-500">Role “{role}” export ได้เฉพาะ de-identified dataset</p>}
          </Card>
          <Card title="4. Export">
            <div className="mb-3 text-sm"><div className="tnum text-3xl font-bold">{ops.length}</div><div className="text-slate-500">operations · {ops.reduce((a, o) => a + o.nCx, 0)} complication events · {chosen.length} variables</div></div>
            <div className="space-y-2">
              <button className="btn-primary w-full justify-center" disabled={!ops.length || busy} onClick={xlsx}>{busy ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />} Excel (.xlsx) — 5 sheets</button>
              <button className="btn-ghost w-full justify-center" disabled={!ops.length} onClick={csv}><FileText size={15} /> CSV (2 ไฟล์: operations + complications)</button>
            </div>
            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-violet-700"><Ribbon size={15} /> Oncology research workbook</div>
              <p className="mb-2 text-xs text-slate-500">{oncOps.length} cancer operations · 12 sheets: Patient, Operation, Pathology, LN & Margin, Staging, Adjuvant, Recurrence, Survival (OS/DFS/RFS/CSS), Disease-specific, Data Dictionary, Codebook, Summary</p>
              <label className="mb-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={numeric} onChange={e => setNumeric(e.target.checked)} /> ใช้ numeric codes (สำหรับ SPSS/Stata) — ถ้าไม่ติ๊กเป็น text label + dropdown ใน Excel</label>
              <button className="btn w-full justify-center bg-violet-600 text-white hover:bg-violet-700" disabled={!oncOps.length || busy} onClick={oncXlsx}>{busy ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />} Oncology workbook (.xlsx)</button>
            </div>
            <p className={`mt-3 rounded-md px-2 py-1.5 text-xs ${site ? 'bg-brand-50 text-brand-800' : 'bg-slate-50 text-slate-500'}`}>{site ? <>Site code <b>{site}</b> — ทุก ID จะขึ้นต้นด้วย “{site}-” และมีคอลัมน์ Site (พร้อม merge multicenter)</> : <>ยังไม่ได้ตั้ง Site code (ตั้งได้ใน Settings) — จำเป็นถ้าจะรวมข้อมูลหลายโรงพยาบาล</>}</p>
            <p className="mt-2 text-xs text-slate-500">ทุกการ export ถูกบันทึกใน audit log · Binary = 1/0 · วันที่ = YYYY-MM-DD · ค่าว่าง = missing</p>
          </Card>
        </div>
      </div>
      <MergeCard />
    </div>
  )
}
