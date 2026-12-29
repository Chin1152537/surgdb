import { useState } from 'react'
import { ChevronDown, ChevronUp, Plus, X, BookOpen, Clock } from 'lucide-react'
import { MODULES, modulesFor, addonsFor, visible } from '../lib/modules'
import OtherInput, { OTHER, otherKey } from './OtherInput'

export function FieldInput({ f, value, onChange, other, onOther }) {
  const v = value ?? ''
  if (f.type === 'select' && onOther && v === OTHER) return <div><FieldInput f={f} value={value} onChange={onChange} /><OtherInput label={f.label} value={other} onChange={onOther} /></div>
  const chip = (o, on) => <button type="button" key={o} onClick={() => onChange(on ? '' : o)} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-500'}`}>{o}</button>
  if (f.type === 'yn') return <div className="flex flex-wrap gap-1.5">{['Yes', 'No'].map(o => chip(o, v === o))}</div>
  if (f.type === 'select') return f.options.length <= 5 && f.options.every(o => o.length <= 28)
    ? <div className="flex flex-wrap gap-1.5">{f.options.map(o => chip(o, v === o))}</div>
    : <select className="inp" value={v} onChange={e => onChange(e.target.value)}><option value="">— เลือก —</option>{f.options.map(o => <option key={o}>{o}</option>)}</select>
  if (f.type === 'number') {
    const bad = v !== '' && ((f.min != null && +v < f.min) || (f.max != null && +v > f.max))
    return <div><div className="flex items-center gap-2"><input type="number" inputMode="decimal" className={`inp !w-32 ${bad ? '!border-rose-400' : ''}`} value={v} min={f.min} max={f.max} onChange={e => onChange(e.target.value === '' ? '' : +e.target.value)} />{f.unit && <span className="text-xs text-slate-500">{f.unit}</span>}</div>{bad && <p className="mt-0.5 text-[11px] text-rose-600">ช่วงที่ยอมรับ {f.min}–{f.max}</p>}</div>
  }
  if (f.type === 'date') return <input type="date" className="inp !w-auto" value={v} onChange={e => onChange(e.target.value)} />
  return <input className="inp" value={v} onChange={e => onChange(e.target.value)} />
}
const Lbl = ({ f }) => <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">{f.label}{f.unit && f.type !== 'number' ? ` (${f.unit})` : ''}{f.due && <span className="flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700"><Clock size={10} /> ติดตาม {f.due >= 365 ? `${Math.round(f.due / 365)} ปี` : f.due >= 30 ? `${Math.round(f.due / 30)} เดือน` : `${f.due} วัน`}</span>}</span>

export default function ModuleFields({ op, setOp, settings }) {
  const mods = modulesFor(op, settings), addons = addonsFor(op, settings)
  const [open, setOpen] = useState({}), [pick, setPick] = useState(false)
  const setM = (mid, key, val) => { const cur = { ...(op.mod?.[mid] || {}) }; if (val === '' || val === null) delete cur[key]; else cur[key] = val; if (!key.endsWith('_other') && val !== OTHER) delete cur[otherKey(key)]; setOp({ mod: { ...(op.mod || {}), [mid]: cur } }) }
  const setA = (id, val) => { const cur = { ...(op.addon || {}) }; if (val === '' || val === null) delete cur[id]; else cur[id] = val; if (!id.endsWith('_other') && val !== OTHER) delete cur[otherKey(id)]; setOp({ addon: cur }) }
  const others = MODULES.filter(m => !mods.includes(m) && (settings.procModules || {})[m.id] !== false)
  const filled = m => Object.keys(op.mod?.[m.id] || {}).filter(k => !k.endsWith('_other')).length
  return (
    <div className="space-y-4">
      {mods.length === 0 && addons.length === 0 && <p className="text-sm text-slate-500">ไม่มี module สำหรับหัตถการนี้ — เพิ่มเองได้ด้านล่าง</p>}
      {mods.map(m => {
        const vals = op.mod?.[m.id] || {}, core = m.fields.filter(f => f.core && visible(f, vals, op)), extra = m.fields.filter(f => !f.core && visible(f, vals, op))
        return (
          <div key={m.id} className="rounded-xl border border-slate-200">
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
              <span>{m.icon}</span><span className="font-semibold">{m.name}</span><span className="text-xs text-slate-500">{filled(m)}/{m.fields.length}</span>
              {(op.modAdd || []).includes(m.id) && !m.match.test(op.operationName || '') && <button className="ml-auto text-slate-400 hover:text-rose-600" title="เอา module ออก" onClick={() => { const mod = { ...(op.mod || {}) }; delete mod[m.id]; setOp({ mod, modAdd: (op.modAdd || []).filter(x => x !== m.id) }) }}><X size={14} /></button>}
            </div>
            <div className="grid gap-4 p-3 sm:grid-cols-2">
              {core.map(f => <div key={f.key}><Lbl f={f} /><FieldInput f={f} value={vals[f.key]} onChange={v => setM(m.id, f.key, v)} other={vals[otherKey(f.key)]} onOther={v => setM(m.id, otherKey(f.key), v)} />{f.guess && !vals[f.key] && f.guess(op) && <button type="button" className="mt-1 rounded border border-dashed border-brand-400 px-2 py-0.5 text-xs text-brand-700" onClick={() => setM(m.id, f.key, f.guess(op))}>ใช้ “{f.guess(op)}” (จากชื่อ operation)?</button>}</div>)}
              {extra.length > 0 && <button type="button" className="flex items-center gap-1 text-xs text-brand-700 sm:col-span-2" onClick={() => setOpen({ ...open, [m.id]: !open[m.id] })}>{open[m.id] ? <ChevronUp size={14} /> : <ChevronDown size={14} />} ตัวแปรเพิ่มเติม ({extra.length}) — สำหรับ research</button>}
              {open[m.id] && extra.map(f => <div key={f.key}><Lbl f={f} /><FieldInput f={f} value={vals[f.key]} onChange={v => setM(m.id, f.key, v)} other={vals[otherKey(f.key)]} onOther={v => setM(m.id, otherKey(f.key), v)} /></div>)}
              <p className="flex items-start gap-1 text-[11px] text-slate-400 sm:col-span-2"><BookOpen size={12} className="mt-0.5 shrink-0" /> {m.ref}</p>
            </div>
          </div>)
      })}
      {addons.length > 0 && <div className="rounded-xl border border-violet-200">
        <div className="border-b border-violet-100 bg-violet-50 px-3 py-2 font-semibold text-violet-900">➕ Add-on fields ของคุณ</div>
        <div className="grid gap-4 p-3 sm:grid-cols-2">{addons.map(f => <div key={f.id}><Lbl f={f} /><FieldInput f={f} value={op.addon?.[f.id]} onChange={v => setA(f.id, v)} other={op.addon?.[otherKey(f.id)]} onOther={v => setA(otherKey(f.id), v)} /></div>)}</div>
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        {others.length > 0 && (pick
          ? <>{others.map(m => <button key={m.id} type="button" className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-xs hover:border-brand-500" onClick={() => { setOp({ modAdd: [...new Set([...(op.modAdd || []), m.id])] }); setPick(false) }}>{m.icon} {m.name}</button>)}<button className="text-xs text-slate-400" onClick={() => setPick(false)}>ยกเลิก</button></>
          : <button type="button" className="flex items-center gap-1 text-xs text-slate-500 underline" onClick={() => setPick(true)}><Plus size={13} /> เพิ่ม module อื่น</button>)}
        <span className="text-[11px] text-slate-400">· สร้าง Add-on field เองได้ที่ Settings → ข้อมูลเฉพาะหัตถการ</span>
      </div>
    </div>
  )
}
