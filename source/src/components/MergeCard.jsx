import { useRef, useState } from 'react'
import ExcelJS from 'exceljs'
import { Combine, Upload, Loader2, Trash2, AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react'
import { useDB } from '../lib/store'
import { Card } from './ui'
import { download, withSite, cleanSite, ID_COL } from '../lib/exportExcel'

const HEAD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6E56' } }
const IDENT = ['HN', 'Patient_Name']
const cellVal = v => {
  if (v === null || v === undefined) return null
  if (v instanceof Date || typeof v !== 'object') return v
  if (v.richText) return v.richText.map(t => t.text).join('')
  if ('result' in v) return v.result ?? null
  if ('text' in v) return v.text
  return null
}
function readSheet(ws) {
  const hdr = []; ws.getRow(1).eachCell({ includeEmpty: false }, (c, i) => { hdr[i] = String(cellVal(c.value) ?? '').trim() })
  const cols = hdr.filter(Boolean), rows = []
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r), o = {}; let any = false
    hdr.forEach((h, i) => { if (!h) return; const v = cellVal(row.getCell(i).value); if (v !== null && v !== '') any = true; o[h] = v ?? null })
    if (any) rows.push(o)
  }
  return { cols, rows }
}
const firstVal = (rows, k) => rows.find(r => r[k])?.[k] || ''

async function parseFile(file) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer())
  const names = wb.worksheets.map(w => w.name)
  const type = names.includes('01_Operations') ? 'general' : names.includes('02_Operation_Registry') ? 'oncology' : null
  if (!type) throw new Error(`${file.name}: ไม่ใช่ไฟล์ export ของ Surgical Database (ไม่พบ sheet 01_Operations หรือ 02_Operation_Registry)`)
  const dataNames = type === 'general' ? ['01_Operations', '02_Complications'] : names.filter(n => /^0[1-9]_/.test(n))
  const refNames = type === 'general' ? ['03_Data_Dictionary', '04_Lookups'] : ['10_Data_Dictionary', '11_Codebook']
  const sheets = Object.fromEntries(dataNames.map(n => [n, readSheet(wb.getWorksheet(n))]))
  const refs = Object.fromEntries(refNames.filter(n => names.includes(n)).map(n => [n, readSheet(wb.getWorksheet(n))]))
  let coding = 'n/a'
  if (type === 'oncology') { const rd = wb.getWorksheet('README'); rd?.eachRow(r => { if (cellVal(r.getCell(1).value) === 'Value format') coding = /^Numeric/.test(String(cellVal(r.getCell(2).value))) ? 'coded' : 'labels' }) }
  const mainSheet = type === 'general' ? '01_Operations' : '02_Operation_Registry'
  const identified = Object.values(sheets).some(s => s.cols.some(c => IDENT.includes(c)))
  const siteInFile = cleanSite(firstVal(sheets[mainSheet].rows, 'Site'))
  return { name: file.name, type, coding, sheets, refs, mainSheet, identified, siteInFile, site: siteInFile, nOps: sheets[mainSheet].rows.length }
}

export default function MergeCard() {
  const { actions } = useDB()
  const ref = useRef()
  const [files, setFiles] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState('')

  const add = async e => {
    const fl = [...e.target.files]; e.target.value = ''; setBusy(true); setErr(''); setDone('')
    const out = [], errs = []
    for (const f of fl) { try { out.push(await parseFile(f)) } catch (x) { errs.push(String(x.message || x)) } }
    setFiles(p => [...p, ...out]); setErr(errs.join(' · ')); setBusy(false)
  }
  const setSite = (i, v) => setFiles(p => p.map((f, j) => (j === i ? { ...f, site: cleanSite(v) } : f)))

  // validation
  const problems = [], warnings = []
  const types = [...new Set(files.map(f => f.type))], codings = [...new Set(files.filter(f => f.type === 'oncology').map(f => f.coding))]
  if (types.length > 1) problems.push('มีทั้ง general workbook และ oncology workbook — merge ได้ทีละประเภท')
  if (codings.length > 1) problems.push('Oncology workbook ใช้ value format ต่างกัน (labels vs numeric codes) — export ใหม่ให้เหมือนกันก่อน')
  files.forEach(f => { if (f.identified) problems.push(`${f.name}: มี HN / ชื่อผู้ป่วย — รวมได้เฉพาะไฟล์ de-identified`) })
  files.forEach(f => { if (!f.site) problems.push(`${f.name}: ยังไม่มี Site code`) })
  files.forEach(f => { if (f.siteInFile && f.site !== f.siteInFile) warnings.push(`${f.name}: Site ในไฟล์คือ ${f.siteInFile} แต่ตั้งเป็น ${f.site} — ID ที่มี prefix เดิมจะไม่ถูกเปลี่ยน`) })
  const bySite = {}; files.forEach(f => { if (f.site) (bySite[f.site] = bySite[f.site] || []).push(f.name) })
  Object.entries(bySite).forEach(([s, n]) => { if (n.length > 1) warnings.push(`Site ${s} มี ${n.length} ไฟล์ (เช่น คนละช่วงเวลา) — จะตรวจ Operation_ID ซ้ำให้`) })
  let dupIds = []
  if (!problems.length && files.length) {
    const seen = new Map()
    files.forEach((f, fi) => { const [rows] = withSite(f.sheets[f.mainSheet].rows, f.sheets[f.mainSheet].cols, f.site); rows.forEach(r => { const k = r.Operation_ID; if (seen.has(k) && seen.get(k) !== fi) dupIds.push(k); else seen.set(k, fi) }) })
    dupIds = [...new Set(dupIds)]
    if (dupIds.length) problems.push(`Operation_ID ซ้ำข้ามไฟล์ ${dupIds.length} รายการ (เช่น ${dupIds.slice(0, 3).join(', ')}) — อาจเป็นไฟล์ซ้ำหรือช่วงเวลาทับกัน`)
  }

  const merge = async () => {
    setBusy(true)
    try {
      const type = files[0].type, wb = new ExcelJS.Workbook(); wb.creator = 'Surgical Database — multicenter merge'; wb.created = new Date()
      const sheetNames = [...new Set(files.flatMap(f => Object.keys(f.sheets)))].sort()
      const sites = Object.keys(bySite).sort()
      const top = wb.addWorksheet(type === 'general' ? 'START_HERE' : 'README'); top.getColumn(1).width = 28; top.getColumn(2).width = 110
      ;[['MULTICENTER MERGED DATASET', ''], ['Merged', new Date().toLocaleString()], ['Type', type === 'general' ? 'General surgical outcomes workbook' : `Oncology workbook (${codings[0]})`],
        ['Sites', `${sites.length}: ${sites.join(', ')}`], ['Source files', files.map(f => `${f.name} → ${f.site}`).join(' · ')],
        ['IDs', 'All *_ID values are prefixed with the site code (e.g. CNMI-OP-2026-0001), so they are unique across centres.'],
        ['Analysis', 'Patients/operations are clustered within Site → use site as a fixed effect, random intercept (mixed model) or cluster-robust SE. Check between-site differences in case-mix before pooling.'],
        ['Governance', 'Merged locally in the browser — no data left this device. Pool only de-identified data, under an approved multicentre protocol / data-sharing agreement (PDPA).'],
        ['Dictionary', 'Reference sheets (data dictionary / lookups / codebook) are copied from the first file. Columns missing in a site’s file are blank (= missing) for that site.'],
      ].forEach(l => top.addRow(l))
      top.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF0B6E56' } }; top.getColumn(2).alignment = { wrapText: true, vertical: 'top' }

      const sm = wb.addWorksheet('00_Sites'); sm.columns = [{ header: 'Site', key: 's', width: 14 }, ...sheetNames.map(n => ({ header: n, key: n, width: Math.max(14, n.length + 2) })), { header: 'Files', key: 'f', width: 60 }]
      for (const s of sites) { const fs = files.filter(f => f.site === s); sm.addRow({ s, ...Object.fromEntries(sheetNames.map(n => [n, fs.reduce((a, f) => a + (f.sheets[n]?.rows.length || 0), 0)])), f: fs.map(f => f.name).join(', ') }) }
      sm.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; sm.getRow(1).fill = HEAD

      const counts = {}
      for (const n of sheetNames) {
        const parts = files.filter(f => f.sheets[n]).map(f => withSite(f.sheets[n].rows, f.sheets[n].cols, f.site))
        const cols = []; parts.forEach(([, c]) => c.forEach(k => { if (!cols.includes(k)) cols.push(k) }))
        const rows = parts.flatMap(([r]) => r); counts[n] = rows.length
        const ws = wb.addWorksheet(n)
        ws.columns = cols.map(c => ({ header: c, key: c, width: Math.min(34, Math.max(11, c.length + 2)) }))
        rows.forEach(r => ws.addRow(Object.fromEntries(cols.map(c => [c, r[c] ?? null]))))
        ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = HEAD
        ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } }
        cols.forEach((c, i) => { if (/date$/i.test(c)) ws.getColumn(i + 1).numFmt = 'yyyy-mm-dd' })
      }
      for (const [n, s] of Object.entries(files[0].refs)) {
        const ws = wb.addWorksheet(n); ws.columns = s.cols.map(c => ({ header: c, key: c, width: Math.min(60, Math.max(12, c.length + 2)) }))
        if (n.includes('Dictionary') && !s.rows.some(r => Object.values(r).includes('Site'))) ws.addRow(Object.fromEntries(s.cols.map((c, i) => [c, i === 0 && /^V/.test(String(s.rows[0]?.[c] || '')) ? 'V000' : null])))
        s.rows.forEach(r => ws.addRow(r)); ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = HEAD
        if (n.includes('Dictionary') && !s.rows.some(r => Object.values(r).includes('Site'))) { const r2 = ws.getRow(2); s.cols.forEach((c, i) => { if (/^(Variable(_name)?)$/.test(c)) r2.getCell(i + 1).value = 'Site'; if (/^(Label|Variable_label)$/.test(c)) r2.getCell(i + 1).value = 'Site (hospital) code'; if (/^(Definition)$/.test(c)) r2.getCell(i + 1).value = 'Contributing centre; every *_ID is prefixed with it'; if (/^(Type|Data_type)$/.test(c)) r2.getCell(i + 1).value = 'String'; if (c === 'Sheet') r2.getCell(i + 1).value = 'all data sheets' }) }
      }
      const buf = await wb.xlsx.writeBuffer()
      const stamp = new Date().toISOString().slice(0, 10)
      download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${type === 'general' ? 'SurgicalDB' : 'SurgicalOncologyDB'}_MERGED_${sites.length}sites_${stamp}.xlsx`)
      actions.logEvent('EXPORT', 'multicenter merge', `${type} · sites ${sites.join(',')} · ${files.length} files · ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`)
      setDone(`รวม ${files.length} ไฟล์ จาก ${sites.length} site แล้ว — ${files[0].mainSheet}: ${counts[files[0].mainSheet]} rows`)
    } catch (x) { setErr(String(x.message || x)) } finally { setBusy(false) }
  }

  return (
    <Card title={<span className="flex items-center gap-2"><Combine size={16} /> Multicenter merge — รวมไฟล์ export จากหลายโรงพยาบาล</span>}
      subtitle="รับไฟล์ .xlsx ที่ export จากระบบนี้ (de-identified) ของแต่ละ site → ตรวจ ID ซ้ำ / identifier / coding → รวมเป็น workbook เดียว พร้อมคอลัมน์ Site · ประมวลผลในเครื่องนี้ ไม่มีการส่งข้อมูลออก">
      <input ref={ref} type="file" multiple accept=".xlsx" className="hidden" onChange={add} />
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost" disabled={busy} onClick={() => ref.current.click()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} เพิ่มไฟล์ (เลือกได้หลายไฟล์)</button>
        {files.length > 0 && <button className="text-xs text-slate-500 underline" onClick={() => { setFiles([]); setDone(''); setErr('') }}>ล้างรายการ</button>}
        <span className="flex items-center gap-1 text-xs text-slate-500"><ShieldCheck size={13} className="text-brand-600" /> ไฟล์ที่มี HN/ชื่อ จะถูกปฏิเสธ</span>
      </div>
      {files.length > 0 && <table className="mt-3 w-full text-sm">
        <thead className="bg-slate-50"><tr><th className="th">ไฟล์</th><th className="th">ประเภท</th><th className="th">Operations</th><th className="th w-36">Site code</th><th className="th"></th></tr></thead>
        <tbody>{files.map((f, i) => (
          <tr key={i} className={f.identified ? 'bg-rose-50' : ''}>
            <td className="td">{f.name}{f.identified && <span className="ml-2 chip bg-rose-100 text-rose-700">identified</span>}</td>
            <td className="td text-xs">{f.type === 'general' ? 'General' : `Oncology (${f.coding})`}</td>
            <td className="td tnum">{f.nOps}</td>
            <td className="td"><input className="inp !py-1 font-mono uppercase" value={f.site} placeholder="เช่น RAMA" onChange={e => setSite(i, e.target.value)} /></td>
            <td className="td"><button className="text-slate-400 hover:text-rose-600" onClick={() => setFiles(p => p.filter((_, j) => j !== i))}><Trash2 size={14} /></button></td>
          </tr>))}</tbody>
      </table>}
      {problems.map((p, i) => <p key={i} className="mt-2 flex items-start gap-1 text-sm text-rose-600"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {p}</p>)}
      {warnings.map((p, i) => <p key={i} className="mt-1 text-xs text-amber-700">⚠ {p}</p>)}
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      {done && <p className="mt-2 flex items-center gap-1 text-sm text-brand-700"><CheckCircle2 size={15} /> {done}</p>}
      {files.length > 0 && <button className="btn-primary mt-3" disabled={busy || problems.length > 0 || files.length < 1} onClick={merge}><Combine size={15} /> Merge {files.length} ไฟล์ → .xlsx</button>}
    </Card>
  )
}
