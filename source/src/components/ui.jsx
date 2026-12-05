import { useEffect } from 'react'
import { X } from 'lucide-react'
import { SUBSPECIALTIES, URGENCY, APPROACHES, MONTHS, SURGEON_ROLES } from '../lib/constants'

export const PALETTE = ['#0e8a6b', '#e0a100', '#c2417a', '#d9472b', '#7a5c3a', '#334155', '#4f7cff', '#8b5cf6', '#06b6d4', '#84cc16']
export const CD_COLORS = { I: '#a7d8c6', II: '#5fb79a', IIIa: '#f2c14e', IIIb: '#e8913a', IVa: '#d9472b', IVb: '#a8281a', V: '#1f2937' }

export function Card({ title, subtitle, right, children, className = '', pad = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

export function Kpi({ label, value, sub, tone = 'default', icon: Icon }) {
  const tones = { default: 'text-slate-900', good: 'text-brand-700', warn: 'text-amber-600', bad: 'text-rose-600' }
  return (
    <div className="card flex flex-col gap-1 p-4">
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
        <span>{label}</span>{Icon && <Icon size={15} className="text-slate-400" />}
      </div>
      <div className={`tnum text-2xl font-bold ${tones[tone]}`}>{value}</div>
      {sub && <div className="tnum text-xs text-slate-500">{sub}</div>}
    </div>
  )
}

export function Field({ label, children, hint, error, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="lbl">{label}</span>
      {children}
      {error ? <span className="mt-0.5 block text-xs text-rose-600">{error}</span> : hint ? <span className="mt-0.5 block text-xs text-slate-400">{hint}</span> : null}
    </label>
  )
}

export function Select({ value, onChange, options, placeholder = '— เลือก —', className = '', ...rest }) {
  return (
    <select className={`inp ${className}`} value={value ?? ''} onChange={e => onChange(e.target.value)} {...rest}>
      <option value="">{placeholder}</option>
      {options.map(o => typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

export function YesNo({ value, onChange }) {
  return (
    <div className="flex gap-1">
      {[['Yes', true], ['No', false], ['N/R', null]].map(([l, v]) => (
        <button type="button" key={l} onClick={() => onChange(v)}
          className={`flex-1 rounded-lg border px-2 py-1.5 text-sm ${value === v ? (v === true ? 'border-rose-400 bg-rose-50 text-rose-700' : v === false ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-400 bg-slate-100') : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}>{l}</button>
      ))}
    </div>
  )
}

export function CDBadge({ grade }) {
  if (!grade) return <span className="chip bg-slate-100 text-slate-500">None</span>
  const dark = ['IVa', 'IVb', 'V', 'IIIb'].includes(grade)
  return <span className="chip tnum" style={{ background: CD_COLORS[grade], color: dark ? 'white' : '#1f2937' }}>CD {grade}</span>
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => { const f = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-16" onMouseDown={onClose}>
      <div className={`card w-full ${wide ? 'max-w-4xl' : 'max-w-lg'}`} onMouseDown={e => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X size={18} /></button>
        </header>
        <div className="p-4">{children}</div>
      </div>
    </div>
  )
}

export function FilterBar({ f, setF, years, surgeons, catalog, show = ['year', 'month', 'subspecialty', 'surgeon', 'procedure', 'urgency', 'approach', 'role'] }) {
  const set = k => v => setF({ ...f, [k]: v })
  const active = Object.entries(f).filter(([k, v]) => v && k !== 'q').length
  return (
    <div className="card flex flex-wrap items-end gap-2 p-3">
      {show.includes('year') && <Select className="!w-28" value={f.year} onChange={set('year')} options={years.map(String)} placeholder="ทุกปี" />}
      {show.includes('month') && <Select className="!w-28" value={f.month} onChange={set('month')} options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} placeholder="ทุกเดือน" />}
      {show.includes('subspecialty') && <Select className="!w-44" value={f.subspecialty} onChange={set('subspecialty')} options={SUBSPECIALTIES} placeholder="ทุก Subspecialty" />}
      {show.includes('surgeon') && surgeons.length > 1 && <Select className="!w-44" value={f.surgeon} onChange={set('surgeon')} options={surgeons.map(s => ({ value: s.id, label: s.name }))} placeholder="ทุก Surgeon" />}
      {show.includes('procedure') && <Select className="!w-56" value={f.procedure} onChange={set('procedure')} options={catalog.map(c => ({ value: c.id, label: c.name }))} placeholder="ทุก Procedure" />}
      {show.includes('urgency') && <Select className="!w-32" value={f.urgency} onChange={set('urgency')} options={URGENCY} placeholder="ทุก Urgency" />}
      {show.includes('approach') && <Select className="!w-36" value={f.approach} onChange={set('approach')} options={APPROACHES} placeholder="ทุก Approach" />}
      {show.includes('role') && <Select className="!w-32" value={f.role} onChange={set('role')} options={SURGEON_ROLES} placeholder="ทุก Role" />}
      {active > 0 && <button className="btn-ghost" onClick={() => setF(Object.fromEntries(Object.keys(f).map(k => [k, ''])))}><X size={14} /> ล้าง filter ({active})</button>}
    </div>
  )
}

export function Empty({ children }) {
  return <div className="py-10 text-center text-sm text-slate-400">{children}</div>
}

export const Tip = { contentStyle: { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }, labelStyle: { fontWeight: 600 } }
