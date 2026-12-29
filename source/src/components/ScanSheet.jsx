import { useRef, useState } from 'react'
import { Camera, Loader2, Crop, RotateCw, X, ScanText, AlertTriangle, ClipboardPaste, ShieldCheck } from 'lucide-react'
import { parseOpNote, OP_FIELDS } from '../lib/opNoteParser'
import { parsePathReport } from '../lib/pathParser'
import { CropModal } from '../pages/ScanReport'

// In-form scan: photo (or pasted text) of an op note / pathology report → OCR on this device → pick values → fill the form.
// Nothing leaves the device and the photo is not stored. kind: 'opnote' | 'path'
// current(key) → value already in the form (shown, and conflicting values are not ticked by default)
export function ScanButton({ kind, current, onApply, className = '' }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className={`btn-ghost !py-1.5 text-sm text-brand-700 ${className}`} onClick={() => setOpen(true)}><Camera size={15} /> {kind === 'path' ? 'Scan pathology report' : 'Scan op note'}</button>
    {open && <ScanSheet kind={kind} current={current} onApply={items => { onApply(items); setOpen(false) }} onClose={() => setOpen(false)} />}
  </>
}

const empty = v => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
const show = v => (v === true ? 'Yes' : v === false ? 'No' : empty(v) ? '' : String(v))

export default function ScanSheet({ kind, current = () => undefined, onApply, onClose }) {
  const ref = useRef()
  const [pg, setPg] = useState(null), [busy, setBusy] = useState(false), [prog, setProg] = useState(null), [err, setErr] = useState(''), [crop, setCrop] = useState(false)
  const [paste, setPaste] = useState(false), [txt, setTxt] = useState('')
  const [items, setItems] = useState(null), [sel, setSel] = useState({})
  const parse = text => {
    const found = (kind === 'path' ? parsePathReport : parseOpNote)(text).filter(x => !(kind === 'opnote' && OP_FIELDS[x.key]?.infoOnly) && x.key !== '_date')
    setItems(found)
    // tick: values for empty fields (never inferred ones); a value that differs from what is already filled stays unticked
    setSel(Object.fromEntries(found.map(x => { const cur = show(current(x.key)); return [x.key, !x.inferred && (cur === '' || cur === show(x.value))] })))
    if (!found.length) setErr('อ่านข้อความได้ แต่ไม่พบค่าที่รู้จัก — ลองครอปเฉพาะส่วนข้อมูล หรือวางข้อความแทน')
  }
  const pick = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (pg?.url) URL.revokeObjectURL(pg.url); setErr(''); setItems(null); setPg({ id: 's', file: f, url: URL.createObjectURL(f), rotate: 0, crop: null }) }
  const run = async () => {
    setBusy(true); setErr('')
    try {
      const { prepareImage, recognize, hasSIMD } = await import('../lib/ocr')
      if (!hasSIMD()) throw new Error('อุปกรณ์/browser นี้ไม่รองรับ OCR — ใช้ “วางข้อความ” แทนได้')
      const canvas = await prepareImage(pg.file, pg.rotate, pg.crop)
      const r = await recognize(canvas, m => setProg({ s: m.status === 'recognizing text' ? 'กำลังอ่านข้อความ' : 'กำลังโหลด OCR (ครั้งแรกอาจใช้เวลา)', p: m.progress || 0 }))
      parse(r.text)
    } catch (e) { setErr('อ่านรูปไม่สำเร็จ: ' + (e.message || e)) } finally { setBusy(false); setProg(null) }
  }
  const close = () => { if (pg?.url) URL.revokeObjectURL(pg.url); onClose() }
  const chosen = (items || []).filter(x => sel[x.key])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={e => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-label="Scan" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl">
        <div className="mb-2 flex items-center gap-2">
          <ScanText className="text-brand-600" size={20} />
          <h3 className="flex-1 text-lg font-semibold">{kind === 'path' ? 'Scan pathology report' : 'Scan op note'}</h3>
          <button aria-label="ปิด" className="rounded-full p-1.5 hover:bg-slate-100" onClick={close}><X size={18} /></button>
        </div>
        <p className="mb-3 flex items-center gap-1.5 text-xs text-emerald-700"><ShieldCheck size={14} /> อ่านในเครื่องนี้ (offline) · ไม่เก็บรูป · เลือกเองว่าจะเติมค่าไหน</p>
        <input ref={ref} type="file" accept="image/*" className="hidden" onChange={pick} />

        {!items && !pg && !paste && <div className="grid gap-2 sm:grid-cols-2">
          <button className="flex items-center gap-3 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/50 p-3 text-left" onClick={() => ref.current.click()}><Camera className="shrink-0 text-brand-600" size={24} /><span><b className="block text-brand-900">ถ่ายรูป / เลือกรูป</b><span className="text-xs text-slate-500">ภาษาอังกฤษอ่านได้ดีที่สุด</span></span></button>
          <button className="flex items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 p-3 text-left" onClick={() => setPaste(true)}><ClipboardPaste className="shrink-0 text-slate-600" size={24} /><span><b className="block">วางข้อความ</b><span className="text-xs text-slate-500">copy จากระบบโรงพยาบาล — แม่นกว่ารูป</span></span></button>
        </div>}

        {paste && !items && <div className="space-y-2">
          <textarea autoFocus className="inp min-h-40 font-mono text-xs" value={txt} onChange={e => setTxt(e.target.value)} placeholder={kind === 'path' ? 'วางข้อความ pathology report ที่นี่' : 'วางข้อความ operative note ที่นี่'} />
          <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setPaste(false)}>กลับ</button><button className="btn-primary" disabled={!txt.trim()} onClick={() => { setErr(''); parse(txt) }}><ScanText size={15} /> อ่านข้อมูล</button></div>
        </div>}

        {pg && !items && <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl bg-slate-900">
            <img src={pg.url} alt="" className="mx-auto max-h-64 object-contain" style={{ transform: `rotate(${pg.rotate}deg)` }} />
            {pg.crop && <div className="absolute border-2 border-amber-400" style={{ left: `${pg.crop.x * 100}%`, top: `${pg.crop.y * 100}%`, width: `${pg.crop.w * 100}%`, height: `${pg.crop.h * 100}%` }} />}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost !py-1.5 text-sm" disabled={busy} onClick={() => setCrop(true)}><Crop size={14} /> ครอป</button>
            <button className="btn-ghost !py-1.5 text-sm" disabled={busy} onClick={() => setPg({ ...pg, rotate: (pg.rotate + 90) % 360, crop: null })}><RotateCw size={14} /> หมุน</button>
            <button className="btn-ghost !py-1.5 text-sm" disabled={busy} onClick={() => ref.current.click()}>เปลี่ยนรูป</button>
            <button className="btn-primary ml-auto !py-1.5" disabled={busy} onClick={run}>{busy ? <Loader2 size={15} className="animate-spin" /> : <ScanText size={15} />} อ่านข้อมูล</button>
          </div>
          {prog && <div><div className="h-1.5 overflow-hidden rounded bg-slate-200"><div className="h-full bg-brand-600 transition-all" style={{ width: `${Math.round(prog.p * 100)}%` }} /></div><p className="mt-1 text-xs text-slate-500">{prog.s} {Math.round(prog.p * 100)}%</p></div>}
        </div>}

        {items && items.length > 0 && <div>
          <div className="mb-1 text-sm font-medium">อ่านได้ {items.length} ค่า — ติ๊กค่าที่จะเติมลงฟอร์ม</div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {items.map(x => { const cur = show(current(x.key)), nv = show(x.value), clash = cur !== '' && cur !== nv
              return <li key={x.key}><label className="flex cursor-pointer items-start gap-2 p-2.5">
                <input type="checkbox" className="mt-1" checked={!!sel[x.key]} onChange={e => setSel({ ...sel, [x.key]: e.target.checked })} />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-slate-500">{x.label}{x.inferred ? ' · เดาจากข้อความ' : ''}</span>
                  <span className="block break-words font-medium">{nv}</span>
                  {cur !== '' && <span className={`block text-xs ${clash ? 'text-amber-700' : 'text-slate-400'}`}>{clash ? `ในฟอร์มตอนนี้: ${cur} (จะถูกแทนที่ถ้าติ๊ก)` : 'ตรงกับในฟอร์มแล้ว'}</span>}
                </span>
              </label></li>
            })}
          </ul>
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => { setItems(null); setErr('') }}>อ่านใหม่</button>
            <button className="btn-primary" disabled={!chosen.length} onClick={() => { if (pg?.url) URL.revokeObjectURL(pg.url); onApply(chosen) }}>เติมลงฟอร์ม ({chosen.length})</button>
          </div>
        </div>}

        {err && <p className="mt-2 flex items-start gap-1 text-xs text-rose-600"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> {err}</p>}
        {crop && <CropModal page={pg} onClose={() => setCrop(false)} onApply={c => { setPg({ ...pg, crop: c }); setCrop(false) }} />}
      </div>
    </div>
  )
}
