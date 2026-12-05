import { useMemo, useRef, useState } from 'react'
const Stat = ({ k, v }) => <div className="rounded-lg bg-white p-2"><div className="text-xs text-slate-500">{k}</div><div className="tnum text-lg font-bold">{v}</div></div>
import { FileSpreadsheet, Upload, Loader2, Wand2, CheckCircle2, AlertTriangle, Save, Download } from 'lucide-react'
import { useDB } from '../lib/store'
import { TARGETS, suggestMapping, headerSig, readTable, guessHeaderRow, buildRecords } from '../lib/importGeneric'
import { mergeImport, importLegacyWorkbook } from '../lib/importExcel'
import { download } from '../lib/exportExcel'
import { SUBSPECIALTIES } from '../lib/constants'
import { Card, Select } from './ui'

const GROUPS = [...new Set(TARGETS.map(t => t.g))]
const show = v => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).slice(0, 40)

export default function ImportWizard() {
  const { db, actions } = useDB()
  const fileRef = useRef()
  const [file, setFile] = useState(null), [table, setTable] = useState(null), [sheetIdx, setSheetIdx] = useState(0)
  const [hdr, setHdr] = useState(0), [map, setMap] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [opts, setOpts] = useState({ dateFormat: 'auto', defaultSub: 'General Surgery', defaultRole: 'Primary', followUpComplete: true })
  const [profileName, setProfileName] = useState(''), [applied, setApplied] = useState(''), [done, setDone] = useState(null)
  const [legacy, setLegacy] = useState(null), [mode, setMode] = useState('map')

  const rows = table?.sheets[sheetIdx]?.rows || []
  const headers = rows[hdr] || []
  const width = Math.max(headers.length, ...rows.slice(hdr + 1, hdr + 30).map(r => r.length))
  const cols = Array.from({ length: width }, (_, i) => i).filter(i => headers[i] !== undefined || rows.slice(hdr + 1, hdr + 30).some(r => r[i] !== undefined && r[i] !== null && r[i] !== ''))

  const loadMapping = (rws, h) => {
    const hs = rws[h] || [], sig = headerSig(hs), saved = Object.entries(db.settings.importMappings || {}).find(([, m]) => m.sig === sig)
    if (saved) { setMap(saved[1].map); setOpts(o => ({ ...o, ...saved[1].opts })); setApplied(saved[0]) } else { setMap(suggestMapping(hs)); setApplied('') }
  }
  const onFile = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return
    setBusy(true); setErr(''); setDone(null); setLegacy(null); setMode('map')
    try {
      if (/\.xlsx?m?$/i.test(f.name) && !/\.xls$/i.test(f.name)) { try { const r = await importLegacyWorkbook(await f.arrayBuffer(), { meSurgeonId: db.settings.currentSurgeonId }); r.fileName = f.name; setLegacy(r); setMode('template') } catch { /* not the department template → column mapping */ } }
      const t = await readTable(f); if (!t.sheets.length) throw new Error('ไม่พบข้อมูลในไฟล์'); setFile(f); setTable(t); setSheetIdx(0); const h = guessHeaderRow(t.sheets[0].rows); setHdr(h); loadMapping(t.sheets[0].rows, h) }
    catch (x) { setErr(String(x.message || x)) } finally { setBusy(false) }
  }
  const mapped = new Set(Object.values(map).filter(Boolean))
  const missing = TARGETS.filter(t => t.req && !mapped.has(t.k) && !(t.k === 'opDate' && mapped.has('monthYear')))
  const dupTargets = Object.values(map).filter((k, i, a) => k && k !== '_skip' && a.indexOf(k) !== i)
  const result = useMemo(() => (table && !missing.some(m => m.k === 'operationName') ? buildRecords(rows, hdr, map, { ...opts, meId: db.settings.currentSurgeonId, fileName: file?.name || '' }) : null), [table, rows, hdr, map, opts])

  const applyLegacy = replace => {
    let out
    actions.mutate(d => { out = mergeImport(d, legacy, actions.upsertPatient, { replace }) }, `${replace ? 'REPLACE' : 'APPEND'} from ${legacy.fileName} (department template)`)
    setTimeout(() => setDone(out), 50)
  }
  const doImport = () => {
    let out
    actions.mutate(d => { out = mergeImport(d, result, actions.upsertPatient) }, `generic import ${file.name}: ${result.report.cases} rows (mapping ${applied || 'custom'})`)
    setTimeout(() => setDone(out), 50)
  }
  const saveProfile = () => { const n = profileName.trim() || file.name; actions.setSettings({ importMappings: { ...(db.settings.importMappings || {}), [n]: { sig: headerSig(headers), map, opts } } }); setApplied(n); setProfileName('') }
  const template = () => {
    const h = ['HN', 'Patient name', 'Sex', 'Age', 'ASA', 'BMI', 'Operation date', 'Diagnosis', 'Operation', 'Pathology', 'Subspecialty', 'Urgency', 'Approach', 'Anesthesia', 'Role', 'Op time', 'EBL', 'Transfusion', 'Drain', 'Wound class', 'Outcome', 'Clavien-Dindo', 'Complication', 'LOS', 'Notes']
    const ex = ['C123456', 'ตัวอย่าง ผู้ป่วย', 'Male', '65', 'II', '23.5', '15/05/2026', 'Acute calculous cholecystitis', 'Laparoscopic cholecystectomy', 'Chronic cholecystitis', 'HPB', 'Elective', 'Laparoscopic', 'GA', 'Surgeon', '60', '10', 'No', 'No', 'Clean-contaminated', 'Uneventful', '', '', '2', '']
    download(new Blob(['﻿' + h.join(',') + '\n' + ex.map(x => `"${x}"`).join(',') + '\n'], { type: 'text/csv' }), 'SurgicalDB_import_template.csv')
  }

  return (
    <Card title={<span className="flex items-center gap-2"><FileSpreadsheet size={16} /> Import ข้อมูลจาก Excel / CSV</span>}
      subtitle="เลือกไฟล์ได้เลย — ถ้าเป็นไฟล์ Surgical Competency Tracker เดิม ระบบอ่านให้อัตโนมัติ (Case Log, Reflection, Learning Curve, Procedure Count) · ถ้าเป็นไฟล์รูปแบบอื่น ระบบจะให้จับคู่คอลัมน์ (เดาให้ก่อน แก้ได้) · import ซ้ำได้ ข้ามรายการที่ซ้ำ"
      right={<button className="btn-ghost !py-1 text-xs" onClick={template}><Download size={13} /> Template CSV</button>}>
      <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.csv,.txt,.xls" className="hidden" onChange={onFile} />
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={busy} onClick={() => fileRef.current.click()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} เลือกไฟล์ .xlsx / .csv</button>
        {file && <span className="text-sm text-slate-600">{file.name}</span>}
        {legacy && !done && <span className="chip bg-brand-50 text-brand-700">ตรวจพบ: ไฟล์ Surgical Competency Tracker</span>}
        {applied && mode === 'map' && <span className="chip bg-brand-50 text-brand-700">ใช้ mapping ที่บันทึกไว้: {applied}</span>}
      </div>
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      {done && <p className="mt-3 flex items-center gap-2 text-sm text-brand-700"><CheckCircle2 size={16} /> Import แล้ว {done.added} operations{done.dup ? ` · ข้ามรายการซ้ำ ${done.dup}` : ''}</p>}

      {legacy && mode === 'template' && !done && (() => { const R = legacy.report; return (
        <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat k="Operations" v={R.cases} /><Stat k="Patients (unique HN)" v={legacy.patients.length} /><Stat k="Complication events" v={legacy.complications.length} /><Stat k="Reflections / self-scores" v={`${R.reflections} / ${R.selfScores}`} />
          </div>
          <div className="text-xs text-slate-600">
            <p><b>Data cleaning ที่ระบบทำให้:</b></p>
            <ul className="ml-4 list-disc space-y-0.5">
              <li>วันที่ที่สลับ วัน/เดือน แก้ให้ตรงกับ Month/Year: <b>{R.dateFixed}</b> แถว · ไม่มีวันที่/ขัดกัน → ใช้วันที่ 1 ของเดือน (*): <b>{R.dateEstimated}</b> แถว</li>
              {Object.entries(R.fieldRemapped).map(([k, v]) => <li key={k}>Field {k}: {v} แถว</li>)}
              <li>Clavien-Dindo 1/2/3a… → I/II/IIIa…, Laparoscopy → Laparoscopic, complication cause จัดหมวดจาก Op Notes (แก้ได้ทีหลัง)</li>
            </ul>
            {R.issues.length > 0 && <details className="mt-2"><summary className="cursor-pointer font-semibold text-amber-700">ประเด็นที่ควรตรวจ ({R.issues.length})</summary><ul className="ml-4 mt-1 max-h-48 list-disc overflow-y-auto">{R.issues.map((i, k) => <li key={k}>{i}</li>)}</ul></details>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-primary" onClick={() => applyLegacy(false)}>Import {R.cases} operations (เพิ่มต่อจากข้อมูลเดิม)</button>
            {db.operations.length > 0 && <button className="btn-danger" onClick={() => confirm('ลบ operations/patients/complications/reflections ทั้งหมดแล้วแทนที่ด้วยไฟล์นี้?') && applyLegacy(true)}>แทนที่ข้อมูลทั้งหมด</button>}
            <button className="text-xs text-slate-500 underline" onClick={() => setMode('map')}>ไม่ใช่ไฟล์นี้? จับคู่คอลัมน์เอง</button>
          </div>
        </div>) })()}

      {table && !done && mode === 'map' && <div className="mt-4 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {table.sheets.length > 1 && <label className="block"><span className="lbl">Sheet</span><select className="inp !w-52" value={sheetIdx} onChange={e => { const i = +e.target.value; setSheetIdx(i); const h = guessHeaderRow(table.sheets[i].rows); setHdr(h); loadMapping(table.sheets[i].rows, h) }}>{table.sheets.map((s, i) => <option key={i} value={i}>{s.name} ({s.rows.length} rows)</option>)}</select></label>}
          <label className="block"><span className="lbl">แถวหัวตาราง</span><input type="number" min="1" className="inp !w-24" value={hdr + 1} onChange={e => { const h = Math.max(0, +e.target.value - 1); setHdr(h); loadMapping(rows, h) }} /></label>
          <label className="block"><span className="lbl">รูปแบบวันที่</span><select className="inp !w-52" value={opts.dateFormat} onChange={e => setOpts({ ...opts, dateFormat: e.target.value })}><option value="auto">อัตโนมัติ (วัน/เดือน/ปี)</option><option value="DMY">วัน/เดือน/ปี (DD/MM/YYYY)</option><option value="MDY">เดือน/วัน/ปี (MM/DD/YYYY)</option></select></label>
          <label className="block"><span className="lbl">Subspecialty (ถ้าไม่มีคอลัมน์)</span><Select className="!w-48" value={opts.defaultSub} onChange={v => setOpts({ ...opts, defaultSub: v || 'General Surgery' })} options={SUBSPECIALTIES} placeholder="—" /></label>
          <label className="block"><span className="lbl">บทบาทของคุณ (ถ้าไม่มีคอลัมน์)</span><Select className="!w-40" value={opts.defaultRole} onChange={v => setOpts({ ...opts, defaultRole: v || 'Primary' })} options={['Primary', 'Assistant', 'Observer']} placeholder="—" /></label>
          <label className="flex items-center gap-2 pb-2 text-xs text-slate-600"><input type="checkbox" checked={opts.followUpComplete} onChange={e => setOpts({ ...opts, followUpComplete: e.target.checked })} /> ข้อมูล 30-day outcome ครบแล้ว</label>
        </div>
        <p className="text-xs text-slate-500">ปี พ.ศ. (เช่น 2569) แปลงเป็น ค.ศ. ให้อัตโนมัติ · Yes/No รองรับ Y/N, 1/0, มี/ไม่มี · ชาย/หญิง, ฉุกเฉิน/นัด, ผู้ช่วย ฯลฯ</p>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[760px]">
            <thead className="bg-slate-50"><tr><th className="th">คอลัมน์ในไฟล์</th><th className="th">ตัวอย่างข้อมูล</th><th className="th w-72">→ Field ในระบบ</th></tr></thead>
            <tbody>{cols.map(i => (
              <tr key={i} className={map[i] && map[i] !== '_skip' ? 'bg-brand-50/30' : ''}>
                <td className="td font-medium">{show(headers[i]) || <span className="text-slate-400">(คอลัมน์ {i + 1})</span>}</td>
                <td className="td text-xs text-slate-500">{rows.slice(hdr + 1).map(r => show(r[i])).filter(Boolean).slice(0, 3).join(' · ')}</td>
                <td className="td"><select className={`inp !py-1 text-sm ${dupTargets.includes(map[i]) ? '!border-rose-400' : ''}`} value={map[i] || ''} onChange={e => setMap({ ...map, [i]: e.target.value })}>
                  <option value="">— ข้าม —</option>
                  {GROUPS.map(g => <optgroup key={g} label={g}>{TARGETS.filter(t => t.g === g).map(t => <option key={t.k} value={t.k}>{t.label}{t.req ? ' *' : ''}</option>)}</optgroup>)}
                </select></td>
              </tr>))}</tbody>
          </table>
        </div>
        {missing.length > 0 && <p className="flex items-center gap-1 text-sm text-rose-600"><AlertTriangle size={14} /> ยังไม่ได้จับคู่: {missing.map(m => m.label).join(', ')}</p>}
        {dupTargets.length > 0 && <p className="text-sm text-rose-600">มีหลายคอลัมน์จับคู่กับ field เดียวกัน: {[...new Set(dupTargets)].map(k => TARGETS.find(t => t.k === k)?.label).join(', ')}</p>}

        {result && <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="mb-2 flex flex-wrap gap-4 text-sm"><span><b className="tnum">{result.report.cases}</b> operations</span><span><b className="tnum">{result.patients.length}</b> patients</span><span><b className="tnum">{result.complications.length}</b> complication events</span><span className="text-amber-700"><b className="tnum">{result.report.skipped}</b> แถวถูกข้าม</span></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[900px] bg-white text-xs">
            <thead><tr>{['HN', 'Date', 'Operation', 'Unit', 'Urgency', 'Approach', 'Role', 'Op time', 'EBL', 'CD'].map(h => <th key={h} className="th !text-[10px]">{h}</th>)}</tr></thead>
            <tbody>{result.operations.slice(0, 6).map((o, i) => { const pt = result.patients.find(p => p._key === o._ptKey); const cx = result.complications.find(c => c._opIdx === i); return (
              <tr key={i}><td className="td font-mono">{pt?.hn}</td><td className="td tnum">{o.opDate}{o.dateEstimated ? '*' : ''}</td><td className="td">{o.operationName.slice(0, 40)}</td><td className="td">{o.subspecialty}</td><td className="td">{o.urgency || <span className="text-amber-600">?</span>}</td><td className="td">{o.approach || <span className="text-amber-600">?</span>}</td><td className="td">{o.myRole}</td><td className="td tnum">{o.opTime ?? ''}</td><td className="td tnum">{o.ebl ?? ''}</td><td className="td">{cx?.grade || ''}</td></tr>) })}</tbody>
          </table></div>
          {result.report.issues.length > 0 && <details className="mt-2 text-xs"><summary className="cursor-pointer text-amber-700">ประเด็นที่ควรตรวจ ({result.report.issues.length})</summary><ul className="ml-4 mt-1 max-h-40 list-disc overflow-y-auto">{result.report.issues.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn-primary" disabled={!result.report.cases || dupTargets.length > 0 || missing.some(m => m.k === 'opDate')} onClick={doImport}><Wand2 size={15} /> Import {result.report.cases} operations</button>
            <input className="inp !w-56 !py-1.5" placeholder="ชื่อ mapping เช่น “OR log รพ.X”" value={profileName} onChange={e => setProfileName(e.target.value)} />
            <button className="btn-ghost" onClick={saveProfile}><Save size={14} /> บันทึก mapping</button>
            <span className="text-xs text-slate-500">import ซ้ำได้ — ข้ามรายการที่ HN + วันที่ + operation ตรงกัน</span>
          </div>
        </div>}
      </div>}
    </Card>
  )
}
