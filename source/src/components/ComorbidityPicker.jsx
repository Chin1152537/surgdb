import { useState } from 'react'
import { Plus, X, Check } from 'lucide-react'
import { COMORBIDITIES } from '../lib/constants'

// Multi-select chips. value: [] = not recorded · ['None'] = no underlying disease · [codes…, free text…]
export default function ComorbidityPicker({ value = [], onChange, custom = [], onAddCustom, fromPrior }) {
  const [txt, setTxt] = useState('')
  const sel = new Set(value), none = sel.has('None')
  const toggle = c => { const n = new Set(value); n.delete('None'); n.has(c) ? n.delete(c) : n.add(c); if (c === 'ESRD') n.delete('CKD'); if (c === 'CKD') n.delete('ESRD'); onChange([...n]) }
  const extra = [...new Set([...custom, ...value.filter(v => v !== 'None' && !COMORBIDITIES.some(c => c[0] === v))])]
  const add = () => { const t = txt.trim(); if (!t) return; if (!sel.has(t)) onChange([...value.filter(v => v !== 'None'), t]); if (!custom.includes(t) && !COMORBIDITIES.some(c => c[0].toLowerCase() === t.toLowerCase())) onAddCustom?.(t); setTxt('') }
  const chip = (code, label, on) => (
    <button type="button" key={code} title={label} onClick={() => toggle(code)}
      className={`rounded-full border px-2.5 py-1 text-xs transition ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-500'}`}>
      {on && <Check size={11} className="mr-0.5 inline" />}{code === label ? code : <><b>{code}</b><span className="hidden sm:inline"> · {label}</span></>}
    </button>)
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onChange(none ? [] : ['None'])} className={`rounded-full border px-3 py-1 text-xs font-medium ${none ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 text-slate-600 hover:border-slate-500'}`}>{none && <Check size={11} className="mr-0.5 inline" />}ไม่มีโรคประจำตัว</button>
        {value.length > 0 && !none && <span className="text-xs text-brand-700">เลือกแล้ว {value.length} โรค</span>}
        {value.length === 0 && <span className="text-xs text-slate-400">ยังไม่ได้บันทึก</span>}
        {fromPrior && <span className="text-xs text-indigo-600">· ดึงจากเคสก่อนหน้าของผู้ป่วย — ตรวจสอบ/แก้ได้</span>}
        {value.length > 0 && <button type="button" className="ml-auto text-xs text-slate-400 hover:text-rose-600" onClick={() => onChange([])}><X size={12} className="inline" /> ล้าง</button>}
      </div>
      <div className={`flex flex-wrap gap-1.5 ${none ? 'opacity-40' : ''}`}>
        {COMORBIDITIES.map(([c, l]) => chip(c, l, sel.has(c)))}
        {extra.map(c => chip(c, c, sel.has(c)))}
      </div>
      <div className="mt-2 flex gap-2">
        <input className="inp !py-1.5 text-sm" placeholder="โรคอื่น ๆ (พิมพ์แล้วกด เพิ่ม) เช่น Gout, BPH, SLE" value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <button type="button" className="btn-ghost shrink-0 !py-1.5" onClick={add}><Plus size={14} /> เพิ่ม</button>
      </div>
    </div>
  )
}
