import { useRef, useState } from 'react'
import { Camera, Loader2, Crop, RotateCw, X, ScanText, AlertTriangle } from 'lucide-react'
import { hasSIMD, prepareImage, recognize } from '../lib/ocr'
import { parseOpNote, OP_FIELDS } from '../lib/opNoteParser'
import { CropModal } from '../pages/ScanReport'

// Photo of an operative note → OCR in this device (offline) → fields for Quick Entry. The photo is never stored.
export default function QuickScan({ onResult }) {
  const ref = useRef()
  const [pg, setPg] = useState(null), [busy, setBusy] = useState(false), [prog, setProg] = useState(null), [err, setErr] = useState(''), [crop, setCrop] = useState(false)
  const pick = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (pg?.url) URL.revokeObjectURL(pg.url); setErr(''); setPg({ id: 'q', file: f, url: URL.createObjectURL(f), rotate: 0, crop: null }) }
  const clear = () => { if (pg?.url) URL.revokeObjectURL(pg.url); setPg(null); setProg(null) }
  const run = async () => {
    if (!hasSIMD()) return setErr('อุปกรณ์/browser นี้ไม่รองรับ OCR (ต้องการ WebAssembly SIMD) — กรอกเองได้ตามปกติ')
    setBusy(true); setErr('')
    try {
      const canvas = await prepareImage(pg.file, pg.rotate, pg.crop)
      const r = await recognize(canvas, m => setProg({ s: m.status === 'recognizing text' ? 'กำลังอ่านข้อความ' : 'กำลังโหลด OCR (ครั้งแรกอาจใช้เวลา)', p: m.progress || 0 }))
      const found = parseOpNote(r.text)
      const v = {}
      for (const x of found) {
        if (x.key === '_hn') { v.hn = String(x.value).trim(); continue }
        const fd = OP_FIELDS[x.key]; if (!fd || fd.infoOnly || fd.onc) continue
        if (fd.append) v.notes = `[Op note] ${x.value}`
        else v[x.key] = fd.bool ? x.value === 'Yes' : fd.type === 'int' ? +x.value : x.value
      }
      onResult(v, found.filter(x => !OP_FIELDS[x.key]?.infoOnly))
      clear()
    } catch (e) { setErr('อ่านรูปไม่สำเร็จ: ' + (e.message || e)) } finally { setBusy(false); setProg(null) }
  }
  return (
    <section className="card p-4">
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={pick} />
      {!pg ? (
        <button className="flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/50 p-3 text-left active:bg-brand-50" onClick={() => ref.current.click()}>
          <Camera className="shrink-0 text-brand-600" size={26} />
          <span><span className="block font-semibold text-brand-900">ถ่ายรูป Op note → กรอกให้อัตโนมัติ</span><span className="block text-xs text-slate-500">อ่านในเครื่องนี้ (offline) · ไม่เก็บรูป · ตรวจทานก่อนบันทึก</span></span>
        </button>
      ) : (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl bg-slate-900">
            <img src={pg.url} alt="" className="mx-auto max-h-72 object-contain" style={{ transform: `rotate(${pg.rotate}deg)` }} />
            {pg.crop && <div className="absolute border-2 border-amber-400" style={{ left: `${pg.crop.x * 100}%`, top: `${pg.crop.y * 100}%`, width: `${pg.crop.w * 100}%`, height: `${pg.crop.h * 100}%` }} />}
            <button className="absolute right-2 top-2 rounded-full bg-black/50 p-1.5 text-white" onClick={clear}><X size={16} /></button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost !py-1.5 text-sm" disabled={busy} onClick={() => setCrop(true)}><Crop size={14} /> ครอปเฉพาะกรอบข้อมูล</button>
            <button className="btn-ghost !py-1.5 text-sm" disabled={busy} onClick={() => setPg({ ...pg, rotate: (pg.rotate + 90) % 360, crop: null })}><RotateCw size={14} /> หมุน</button>
            <button className="btn-primary ml-auto !py-1.5" disabled={busy} onClick={run}>{busy ? <Loader2 size={15} className="animate-spin" /> : <ScanText size={15} />} อ่านข้อมูล</button>
          </div>
          {prog && <div><div className="h-1.5 overflow-hidden rounded bg-slate-200"><div className="h-full bg-brand-600 transition-all" style={{ width: `${Math.round(prog.p * 100)}%` }} /></div><p className="mt-1 text-xs text-slate-500">{prog.s} {Math.round(prog.p * 100)}%</p></div>}
          <p className="text-[11px] text-slate-400">ครอปเฉพาะส่วนที่มี HN / วันที่ / ชื่อ operation จะอ่านแม่นขึ้น · ตอนนี้อ่านภาษาอังกฤษได้ดี ภาษาไทยและ sticker HN ตัวเล็กอาจอ่านไม่ออก</p>
        </div>
      )}
      {err && <p className="mt-2 flex items-start gap-1 text-xs text-rose-600"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> {err}</p>}
      {crop && <CropModal page={pg} onClose={() => setCrop(false)} onApply={c => { setPg({ ...pg, crop: c }); setCrop(false) }} />}
    </section>
  )
}
