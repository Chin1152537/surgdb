import { useMemo, useRef, useState } from 'react'
import { Crop, ScanText, ShieldCheck, Camera, RotateCw, Trash2, Loader2, Wand2, Check, Search, AlertTriangle, Info } from 'lucide-react'
import { useDB } from '../lib/store'
import { allOncVars, CANCER_TYPES, guessCancerType } from '../lib/oncology'
import { parsePathReport } from '../lib/pathParser'
import { parseOpNote, OP_FIELDS } from '../lib/opNoteParser'
import { blankOp } from './OperationForm'
import { Card, Select, Empty } from '../components/ui'

const VARS = Object.fromEntries(allOncVars().map(v => [v.key, v]))

export default function ScanReport() {
  const { derived, actions, go, me } = useDB()
  const [docType, setDocType] = useState('path')
  const isOp = docType === 'opnote'
  const DEFS = isOp ? OP_FIELDS : VARS
  const [pages, setPages] = useState([]) // { id, file, url, rotate }
  const [busy, setBusy] = useState(false), [prog, setProg] = useState(null), [err, setErr] = useState('')
  const [text, setText] = useState(''), [conf, setConf] = useState(null)
  const [found, setFound] = useState([]) // parsed items
  const [sel, setSel] = useState({}) // key -> { on, value }
  const [q, setQ] = useState(''), [target, setTarget] = useState(null)
  const [keepText, setKeepText] = useState(true)
  const [done, setDone] = useState('')
  const fileRef = useRef(), camRef = useRef()
  const [cropping, setCropping] = useState(null)

  const addFiles = fl => { const arr = [...fl].filter(f => f.type.startsWith('image/')).map(f => ({ id: Math.random().toString(36).slice(2), file: f, url: URL.createObjectURL(f), rotate: 0 })); setPages(p => [...p, ...arr]); setDone('') }
  const runOCR = async () => {
    setBusy(true); setErr(''); setDone('')
    try {
      const { prepareImage, recognize, hasSIMD } = await import('../lib/ocr')
      if (!hasSIMD()) throw new Error('Browser นี้ไม่รองรับ WebAssembly SIMD — กรุณาใช้ Chrome / Edge / Safari รุ่นใหม่')
      let all = '', cs = []
      for (let i = 0; i < pages.length; i++) {
        setProg({ page: i + 1, of: pages.length, status: 'เตรียมภาพ', p: 0 })
        const canvas = await prepareImage(pages[i].file, pages[i].rotate, pages[i].crop)
        const r = await recognize(canvas, m => setProg({ page: i + 1, of: pages.length, status: m.status === 'recognizing text' ? 'กำลังอ่านข้อความ' : 'กำลังโหลด OCR engine (ในเครื่อง)', p: m.progress || 0 }))
        all += (i ? '\n\n' : '') + r.text; cs.push(r.confidence)
      }
      setText(all); setConf(cs.reduce((a, b) => a + b, 0) / cs.length); parse(all)
    } catch (e) { setErr(String(e.message || e)) } finally { setBusy(false); setProg(null) }
  }
  const parse = (t, type = docType) => {
    const items = (type === 'opnote' ? parseOpNote : parsePathReport)(t)
    setFound(items)
    setSel(Object.fromEntries(items.filter(x => !x.key.startsWith('_')).map(x => [x.key, { on: !x.inferred && !OP_FIELDS[x.key]?.infoOnly, value: x.value }])))
    const hn = items.find(x => x.key === '_hn')?.value
    if (hn) { setQ(hn); const cand = derived.filter(o => norm(o.patient?.hn) === norm(hn)); const opDate = items.find(x => x.key === 'opDate')?.value; const best = (opDate && cand.find(o => o.opDate === opDate)) || (type !== 'opnote' && cand.find(o => o.onc?.isCancer)) || cand[0]; if (best) setTarget(best.id) }
  }
  const norm = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const results = useMemo(() => {
    const n = norm(q); if (!n && !q) return derived.filter(o => o.onc?.isCancer).slice(0, 8)
    return derived.filter(o => norm(o.patient?.hn).includes(n) || (o.operationName || '').toLowerCase().includes(q.toLowerCase()) || o.id.toLowerCase().includes(q.toLowerCase())).slice(0, 8)
  }, [q, derived])
  const op = derived.find(o => o.id === target)
  const hnRead = found.find(x => x.key === '_hn')?.value
  const hnMismatch = op && hnRead && norm(op.patient?.hn) !== norm(hnRead)
  const chosen = Object.entries(sel).filter(([, v]) => v.on && v.value !== '' && v.value !== null)

  const curVal = (o, k) => {
    if (!o) return undefined
    if (!isOp) return o.onc?.[k]
    if (OP_FIELDS[k]?.append) return o[OP_FIELDS[k].append]
    if (OP_FIELDS[k]?.onc) return o.onc?.[OP_FIELDS[k].onc]
    const v = o[k]; return v === true ? 'Yes' : v === false ? 'No' : v
  }
  const toOpPatch = (o = {}) => {
    const patch = {}
    for (const [k, v] of chosen) {
      const fd = OP_FIELDS[k]; if (!fd || fd.infoOnly) continue
      if (fd.onc) { patch.onc = { ...(o.onc || {}), ...(patch.onc || {}), [fd.onc]: +v.value }; continue }
      if (fd.append) patch[fd.append] = [o[fd.append], `[Op note] ${v.value}`].filter(Boolean).join('\n')
      else patch[k] = fd.bool ? v.value === 'Yes' : fd.type === 'int' ? +v.value : v.value
    }
    return patch
  }
  const applyOp = () => {
    if (!op) return
    actions.mutate(d => { const x = d.operations.find(y => y.id === op.id); Object.assign(x, toOpPatch(x)) }, `OCR operative note import → ${op.id}: ${chosen.map(([k]) => k).join(', ')} (offline OCR, user-verified)`)
    setDone(`บันทึก ${chosen.length} ค่าเข้า ${op.id} แล้ว`)
  }
  const newFromNote = () => {
    const base = blankOp(me)
    const draft = { op: { ...base, ...toOpPatch(base) }, patient: { hn: found.find(x => x.key === '_hn')?.value || '', name: '' }, cxs: [] }
    actions.setDraft('surgdb-draft-new', draft)
    actions.logEvent('IMPORT', 'operative note', `OCR operative note → new operation draft (${chosen.length} fields, offline OCR)`)
    setTimeout(() => go('new'), 80)
  }
  const apply = () => {
    if (isOp) return applyOp()
    if (!op) return
    const patch = Object.fromEntries(chosen.map(([k, v]) => [k, VARS[k]?.type === 'number' || VARS[k]?.type === 'int' ? +v.value : v.value]))
    actions.mutate(d => {
      const x = d.operations.find(y => y.id === op.id)
      x.onc = { ...(x.onc || {}), isCancer: true, cancerType: x.onc?.cancerType || guessCancerType(x), episode: x.onc?.episode || 'Index (primary) operation', ...patch, ...(keepText ? { path_report_text: text.slice(0, 20000) } : {}) }
    }, `OCR pathology import → ${op.id}: ${chosen.map(([k]) => k).join(', ')} (offline OCR, user-verified)`)
    setDone(`บันทึก ${chosen.length} ตัวแปรเข้า ${op.id} แล้ว`)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="flex items-center gap-2 text-2xl font-bold"><ScanText className="text-brand-600" /> Scan documents</h1>
          <p className="text-sm text-slate-500">ถ่ายรูป / อัปโหลดภาพ → อ่านข้อความด้วย OCR ในเครื่อง → ตรวจทาน → บันทึก</p>
          <div className="mt-2 inline-flex rounded-lg bg-slate-100 p-0.5">{[['path', 'Pathology report → Oncology'], ['opnote', 'Operative note → Operative detail']].map(([k, l]) => <button key={k} onClick={() => { setDocType(k); setDone(''); if (text.trim()) parse(text, k); else { setFound([]); setSel({}) } }} className={`rounded-md px-3 py-1 text-sm ${docType === k ? 'bg-white font-medium shadow-sm' : 'text-slate-500'}`}>{l}</button>)}</div></div>
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"><ShieldCheck size={16} /><span><b>ประมวลผลในเครื่องนี้ 100%</b> · ไม่มีการส่งภาพหรือข้อความออกนอกเครื่อง (network ถูกปิดด้วย CSP) · ภาพไม่ถูกเก็บ</span></div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.1fr]">
        {/* left: images + text */}
        <div className="space-y-4">
          <Card title={isOp ? "1. ภาพ operative note" : "1. ภาพรายงาน"} subtitle="ภาพตรง แสงพอ ไม่เอียง · หลายหน้าได้ · ภาพอยู่ในหน่วยความจำชั่วคราวเท่านั้น">
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost" onClick={() => camRef.current.click()}><Camera size={15} /> ถ่ายรูป</button>
              <button className="btn-ghost" onClick={() => fileRef.current.click()}>เลือกไฟล์ภาพ</button>
              <button className="btn-primary" disabled={!pages.length || busy} onClick={runOCR}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} อ่านข้อความ (OCR)</button>
            </div>
            {prog && <div className="mt-3"><div className="mb-1 text-xs text-slate-500">หน้า {prog.page}/{prog.of} · {prog.status}</div><div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-brand-500 transition-all" style={{ width: `${Math.round(prog.p * 100)}%` }} /></div><p className="mt-1 text-[11px] text-slate-400">ครั้งแรกใช้เวลาโหลด engine ~5–15 วินาที</p></div>}
            {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
            {pages.length > 0 && !pages.some(p => p.crop) && <p className="mt-2 text-xs text-amber-700">แนะนำ: กดไอคอน <Crop size={11} className="inline" /> ครอปให้เหลือแค่แผ่นเอกสาร (ตัดโต๊ะ / กระดาษแผ่นอื่นออก) — OCR แม่นขึ้นมาก</p>}
            {cropping && <CropModal page={cropping} onClose={() => setCropping(null)} onApply={crop => { setPages(ps => ps.map(x => x.id === cropping.id ? { ...x, crop } : x)); setCropping(null) }} />}
            {pages.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2">{pages.map((p, i) => (
              <div key={p.id} className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                <div className="relative mx-auto h-36 w-fit"><img src={p.url} alt={`page ${i + 1}`} className="h-36 object-contain" style={{ transform: `rotate(${p.rotate}deg)` }} />
                  {p.crop && <div className="pointer-events-none absolute border-2 border-brand-500 bg-brand-500/10" style={{ left: `${p.crop.x * 100}%`, top: `${p.crop.y * 100}%`, width: `${p.crop.w * 100}%`, height: `${p.crop.h * 100}%` }} />}</div>
                <div className="absolute right-1 top-1 flex gap-1">
                  <button className={`rounded p-1 shadow ${p.crop ? 'bg-brand-600 text-white' : 'bg-white/90'}`} title="ครอปเฉพาะส่วนเอกสาร" onClick={() => setCropping(p)}><Crop size={13} /></button>
                  <button className="rounded bg-white/90 p-1 shadow" title="หมุน 90°" onClick={() => setPages(ps => ps.map(x => x.id === p.id ? { ...x, rotate: (x.rotate + 90) % 360 } : x))}><RotateCw size={13} /></button>
                  <button className="rounded bg-white/90 p-1 text-rose-600 shadow" onClick={() => setPages(ps => ps.filter(x => x.id !== p.id))}><Trash2 size={13} /></button>
                </div>
                <span className="absolute bottom-1 left-1 rounded bg-white/90 px-1.5 text-[10px]">หน้า {i + 1}</span>
              </div>))}</div>}
          </Card>
          <Card title="2. ข้อความที่อ่านได้" subtitle={conf !== null ? `OCR confidence ${Math.round(conf)}% · แก้คำที่อ่านผิดได้ แล้วกด “แยกข้อมูลใหม่”` : 'หรือ paste ข้อความรายงานลงที่นี่ได้โดยตรง'}
            right={<button className="btn-ghost !py-1 text-xs" disabled={!text.trim()} onClick={() => parse(text)}><Wand2 size={13} /> แยกข้อมูลใหม่</button>}>
            <textarea className="inp h-72 font-mono text-xs leading-relaxed" value={text} onChange={e => setText(e.target.value)} placeholder="ผล OCR จะแสดงที่นี่" />
            {conf !== null && conf < 70 && <p className="mt-2 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={13} /> Confidence ต่ำ — ลองถ่ายใหม่ให้ภาพตรงและชัดขึ้น หรือหมุนภาพ</p>}
          </Card>
        </div>

        {/* right: match + review */}
        <div className="space-y-4">
          <Card title={isOp ? '3. เลือก operation ที่จะบันทึก (หรือสร้างใหม่ด้านล่าง)' : '3. เลือก operation ที่จะบันทึก'} subtitle={hnRead ? `HN ที่อ่านได้จากรายงาน: ${hnRead}` : 'ค้นหาด้วย HN / ชื่อ operation / Operation ID'}>
            <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" /><input className="inp !pl-8" value={q} onChange={e => setQ(e.target.value)} placeholder="HN หรือชื่อ operation" /></div>
            <div className="mt-2 max-h-56 overflow-y-auto">{results.length ? results.map(o => (
              <button key={o.id} onClick={() => setTarget(o.id)} className={`flex w-full items-center gap-2 border-t border-slate-100 px-2 py-2 text-left text-sm ${target === o.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}>
                <span className={`h-3.5 w-3.5 shrink-0 rounded-full border ${target === o.id ? 'border-brand-600 bg-brand-600' : 'border-slate-300'}`} />
                <span className="font-mono text-xs text-slate-500">{o.patient?.hn}</span><span className="min-w-0 flex-1 truncate">{o.operationName}</span><span className="tnum text-xs text-slate-400">{o.opDate}</span>{o.onc?.isCancer && <span className="chip bg-violet-100 text-violet-700">Onco</span>}
              </button>)) : <Empty>ไม่พบ operation — บันทึก operation ก่อนที่ New Operation</Empty>}</div>
            {hnMismatch && <p className="mt-2 flex items-center gap-1 rounded-lg bg-rose-50 p-2 text-xs text-rose-700"><AlertTriangle size={14} /> HN ในรายงาน ({hnRead}) ไม่ตรงกับ HN ของ operation ที่เลือก ({op.patient?.hn}) — ตรวจสอบว่าเป็นผู้ป่วยคนเดียวกัน</p>}
            {op && isOp && found.find(x => x.key === 'opDate') && op.opDate !== found.find(x => x.key === 'opDate').value && <p className="mt-2 flex items-center gap-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800"><AlertTriangle size={14} /> วันที่ใน op note ({found.find(x => x.key === 'opDate').value}) ไม่ตรงกับวันผ่าตัดของ operation ที่เลือก ({op.opDate})</p>}
            {op && !isOp && !op.onc?.isCancer && <p className="mt-2 text-xs text-violet-700">operation นี้ยังไม่ได้ flag เป็น cancer — เมื่อบันทึกจะ flag ให้ (cancer type: {guessCancerType(op)} — แก้ได้ภายหลัง)</p>}
          </Card>

          <Card title={`4. ตรวจทานข้อมูลที่แยกได้ (${found.filter(x => !x.key.startsWith('_')).length})`} subtitle="ติ๊กเฉพาะค่าที่ถูกต้อง · แก้ค่าได้ · ดู “หลักฐาน” จากข้อความต้นฉบับทุกรายการ" pad={false}>
            {!found.length ? <Empty>ยังไม่มีข้อมูล — ทำ OCR หรือ paste ข้อความก่อน</Empty> : (
              <div className="max-h-[560px] overflow-y-auto">
                <table className="w-full"><thead className="sticky top-0 bg-slate-50"><tr><th className="th w-8"></th><th className="th">Field</th><th className="th">ค่าที่อ่านได้</th><th className="th">ค่าเดิมในระบบ</th></tr></thead>
                  <tbody>{found.filter(x => !x.key.startsWith('_')).map(x => {
                    const vd = DEFS[x.key], s = sel[x.key] || {}, cur = curVal(op, x.key)
                    const opts = vd?.options ? (vd.options.includes(s.value) || !s.value ? vd.options : [s.value, ...vd.options]) : null
                    return (
                      <tr key={x.key} className={s.on ? 'bg-brand-50/30' : ''}>
                        <td className="td align-top"><input type="checkbox" checked={!!s.on} onChange={e => setSel({ ...sel, [x.key]: { ...s, on: e.target.checked } })} /></td>
                        <td className="td align-top"><div className="text-sm font-medium">{vd?.label || x.label}</div>
                          <div className="mt-0.5 font-mono text-[11px] leading-snug text-slate-400" title={x.evidence}>“{x.evidence}”</div>
                          {x.inferred && <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700"><Info size={11} /> อนุมาน — ไม่ได้ติ๊กไว้ให้</div>}
                          {vd?.infoOnly && <div className="mt-0.5 text-[11px] text-slate-500">ข้อมูลอ้างอิง — ไม่บันทึก (ระบุ assistant ที่หน้า Operation)</div>}
                          {vd?.append && <div className="mt-0.5 text-[11px] text-slate-500">จะต่อท้าย Op notes เดิม ไม่เขียนทับ</div>}
                          {vd?.onc && <div className="mt-0.5 text-[11px] text-violet-600">บันทึกเข้า Oncology (colorectal) ของ operation นี้</div>}
                          {x.raw && !x.value && <div className="text-[11px] text-amber-700">อ่านได้ “{x.raw}” — เลือกค่าที่ถูกต้อง</div>}</td>
                        <td className="td align-top">{opts ? <select className="inp !py-1 text-sm" value={s.value ?? ''} onChange={e => setSel({ ...sel, [x.key]: { ...s, value: e.target.value, on: true } })}><option value="">—</option>{opts.map(o => <option key={o}>{o}</option>)}</select>
                          : <input type={vd?.type === 'date' ? 'date' : vd?.type === 'int' ? 'number' : 'text'} className="inp !py-1 text-sm" value={s.value ?? ''} onChange={e => setSel({ ...sel, [x.key]: { ...s, value: e.target.value, on: true } })} />}</td>
                        <td className="td align-top text-sm">{cur !== undefined && cur !== '' && cur !== null ? <span className={String(cur) === String(s.value) ? 'text-slate-400' : 'text-amber-700'}>{Array.isArray(cur) ? cur.join(', ') : String(cur)}</span> : <span className="text-slate-300">ว่าง</span>}</td>
                      </tr>)
                  })}</tbody></table>
              </div>)}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-3">
              {isOp ? <button className="btn-ghost" disabled={!chosen.length} onClick={newFromNote} title="เปิด New Operation พร้อมค่าที่เลือก (ยังไม่บันทึก จนกว่าจะกดบันทึกในฟอร์ม)">+ สร้าง operation ใหม่จาก op note</button>
                : <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={keepText} onChange={e => setKeepText(e.target.checked)} /> เก็บข้อความรายงาน (text) ไว้กับ operation นี้</label>}
              <div className="flex items-center gap-2">
                {done && <span className="flex items-center gap-1 text-sm text-brand-700"><Check size={15} /> {done}</span>}
                {done && <button className="btn-ghost" onClick={() => go(`edit/${op.id}`)}>เปิด operation</button>}
                <button className="btn-primary" disabled={!op || !chosen.length} onClick={apply}><Check size={15} /> บันทึก {chosen.filter(([k]) => !DEFS[k]?.infoOnly).length} ค่า {op ? `→ ${op.id}` : ''}</button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

export function CropModal({ page, onClose, onApply }) {
  const box = useRef(null)
  const [r, setR] = useState(page.crop || null)
  const [drag, setDrag] = useState(null)
  const pt = e => { const b = box.current.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) } }
  const down = e => { e.preventDefault(); box.current.setPointerCapture(e.pointerId); const p = pt(e); setDrag(p); setR({ x: p.x, y: p.y, w: 0, h: 0 }) }
  const move = e => { if (!drag) return; const p = pt(e); setR({ x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) }) }
  const up = () => setDrag(null)
  const ok = r && r.w > 0.05 && r.h > 0.05
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-900/70 p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="mb-2 rounded-lg bg-white px-3 py-1.5 text-sm">ลากกรอบรอบ<b>เฉพาะแผ่นเอกสาร</b>ที่ต้องการอ่าน</div>
      <div ref={box} className="relative touch-none select-none" style={{ cursor: 'crosshair' }} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
        <img src={page.url} alt="" draggable={false} className="block max-h-[75vh] max-w-[90vw] object-contain" />
        {r && <>
          <div className="pointer-events-none absolute inset-0 bg-slate-900/40" style={{ clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${r.x * 100}% ${r.y * 100}%,${r.x * 100}% ${(r.y + r.h) * 100}%,${(r.x + r.w) * 100}% ${(r.y + r.h) * 100}%,${(r.x + r.w) * 100}% ${r.y * 100}%,${r.x * 100}% ${r.y * 100}%)` }} />
          <div className="pointer-events-none absolute border-2 border-emerald-400" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
        </>}
      </div>
      <div className="mt-3 flex gap-2">
        <button className="btn-ghost" onClick={onClose}>ยกเลิก</button>
        <button className="btn-ghost" onClick={() => onApply(null)}>ไม่ครอป (ทั้งภาพ)</button>
        <button className="btn-primary" disabled={!ok} onClick={() => onApply(r)}>ใช้กรอบนี้</button>
      </div>
    </div>
  )
}
