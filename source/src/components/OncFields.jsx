import { Plus, Trash2, Info } from 'lucide-react'
import { ONC_MODULES, DISEASE_FIELDS, REC_STATUS, REC_PATTERN, VITAL, DEATH_CAUSE, YN, SPECIAL, ENDPOINT_DEFS, lnAdequacy, fieldShown, optionsFor, residualPatch, NO_RESIDUAL } from '../lib/oncology'
import ComorbidityPicker from './ComorbidityPicker'
import { cmLabel } from '../lib/constants'
import { Field, Select } from './ui'
import OtherInput, { OTHER, otherKey } from './OtherInput'

export function FieldInput({ fd, value, onChange, options }) {
  if (fd.type === 'select') return <Select value={value} onChange={onChange} options={options || fd.options} placeholder="— (missing) —" className={SPECIAL.includes(value) ? '!text-slate-500 italic' : ''} />
  if (fd.type === 'multi') {
    const v = Array.isArray(value) ? value : []
    return (
      <div className="flex flex-wrap gap-1">
        {fd.options.map(o => (
          <button type="button" key={o} onClick={() => onChange(v.includes(o) ? v.filter(x => x !== o) : [...v, o])}
            className={`rounded-full border px-2 py-0.5 text-xs ${v.includes(o) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-400'}`}>{o}</button>
        ))}
        <button type="button" onClick={() => onChange(v.includes('None') ? [] : ['None'])} className={`rounded-full border px-2 py-0.5 text-xs ${v.includes('None') ? 'border-slate-500 bg-slate-100' : 'border-dashed border-slate-300 text-slate-400'}`}>None</button>
      </div>
    )
  }
  const type = fd.type === 'date' ? 'date' : fd.type === 'number' || fd.type === 'int' ? 'number' : 'text'
  return <input type={type} step={fd.type === 'int' ? 1 : 'any'} className="inp" value={value ?? ''} onChange={e => onChange(e.target.value)} />
}

export function FieldGrid({ fields, values, set, cols = 'md:grid-cols-3' }) {
  return (
    <div className={`grid gap-3 ${cols}`}>
      {fields.filter(fd => fieldShown(fd, values)).map(fd => (
        <Field key={fd.key} label={`${fd.label}${fd.unit ? ` (${fd.unit})` : ''}${fd.required ? ' *' : ''}`} hint={fd.def} className={fd.type === 'multi' || fd.type === 'text' && fd.key.includes('regimen') ? 'md:col-span-3' : ''}>
          <FieldInput fd={fd} value={values?.[fd.key]} options={optionsFor(fd, values)} onChange={v => set(fd.key === 'residual' ? residualPatch(values || {}, v) : { [fd.key]: v, ...(fd.type === 'select' && v !== OTHER && values?.[otherKey(fd.key)] ? { [otherKey(fd.key)]: '' } : {}) })} />
          {fd.type === 'select' && values?.[fd.key] === OTHER && <OtherInput label={fd.label} value={values?.[otherKey(fd.key)]} onChange={v => set({ [otherKey(fd.key)]: v })} />}
        </Field>
      ))}
    </div>
  )
}

export function LnBadge({ a }) {
  const tone = a.status === 'Not applicable' ? 'bg-slate-50 text-slate-500 border-slate-200 border-dashed' : a.status === 'Adequate' ? 'bg-brand-50 text-brand-700 border-brand-200' : a.status === 'Inadequate' || a.status === 'No lymphadenectomy' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-600 border-slate-200'
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${tone}`}>{a.status}{a.group ? ` · ${a.group}` : ''}{a.min ? ` (benchmark ${a.approx ? '≈' : '≥'}${a.min})` : ''}{a.reason ? ` — ${a.reason}` : ''}</span>
}

export function OncologySection({ onc, setOnc, op = {}, setOp }) {
  const set = patch => setOnc({ ...onc, ...patch })
  const ds = DISEASE_FIELDS[onc.cancerType] || []
  const lnT = +onc.ln_total, lnP = +onc.ln_pos
  return (
    <div className="space-y-6">
      <p className="flex gap-1.5 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><Info size={14} className="mt-0.5 shrink-0" /><span>ช่องว่าง = Missing · เลือก <b>Unknown</b> (ไม่ทราบ), <b>Not recorded</b> (ไม่ได้บันทึกในเวชระเบียน) หรือ <b>N/A</b> (ไม่เกี่ยวข้อง) เพื่อแยกประเภท missing data ตาม data dictionary</span></p>
      {ONC_MODULES.map(m => (
        <section key={m.id}>
          <h4 className="mb-2 border-b border-slate-100 pb-1 text-sm font-semibold text-brand-700">{m.title}</h4>
          {m.id === 'M01' && <div className="mb-3">
            <div className="lbl mb-1">Comorbidities <span className="font-normal normal-case text-slate-400">— ข้อมูลเดียวกับ Underlying disease (แก้ที่นี่หรือในหน้าแรกก็ได้)</span></div>
            {setOp ? <ComorbidityPicker value={op.comorbidities || []} onChange={v => setOp({ comorbidities: v })} /> : <div className="text-sm">{(op.comorbidities || []).map(cmLabel).join(', ') || '—'}</div>}
          </div>}
          {m.id === 'M05' && NO_RESIDUAL.includes(onc.residual) && <p className="mb-2 rounded-lg bg-violet-50 p-2 text-xs text-violet-800">ไม่มี residual tumor — ช่องวัดขนาด/grade/LVI/PNI ถูกซ่อนและตั้งเป็น N/A ให้แล้ว{onc.residual === NO_RESIDUAL[0] ? ' · TRG = 0 (complete response)' : ''} · ยังกรอก lymph nodes และ margin ได้ตามปกติ</p>}
          <FieldGrid fields={m.fields.filter(x => !['episode', 'intent', 'tumor_resected'].includes(x.key))} values={onc} set={set} />
          {m.id === 'M07' && (
            <p className="mt-2 text-xs text-slate-500">Derived: Negative LN = <b className="tnum">{onc.ln_total !== '' && onc.ln_total != null && onc.ln_pos !== '' && onc.ln_pos != null ? lnT - lnP : '–'}</b> · Lymph node ratio = <b className="tnum">{lnT ? (lnP / lnT).toFixed(3) : '–'}</b>{lnP > lnT ? <span className="ml-2 text-rose-600">Positive LN มากกว่า Total</span> : null}</p>
          )}
          {m.id === 'M07' && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">LN yield adequacy: <LnBadge a={lnAdequacy({ ...op, onc })} />{lnAdequacy({ ...op, onc }).neo && <span className="text-amber-700">post-neoadjuvant</span>}</div>
          )}
        </section>
      ))}
      {ds.length > 0 && (
        <section>
          <h4 className="mb-2 border-b border-slate-100 pb-1 text-sm font-semibold text-brand-700">Disease-specific · {onc.cancerType}</h4>
          <FieldGrid fields={ds} values={onc} set={set} />
        </section>
      )}
    </div>
  )
}

export function FollowUpSection({ onc, setOnc, fu, setFu, opDate }) {
  const set = patch => setOnc({ ...onc, ...patch })
  const recs = onc.recurrences || []
  const setRec = (i, p) => set({ recurrences: recs.map((r, j) => j === i ? { ...r, ...p } : r) })
  const warn = []
  if (fu.death_date && opDate && fu.death_date < opDate) warn.push('วันเสียชีวิตก่อนวันผ่าตัด')
  if (fu.last_fu_date && opDate && fu.last_fu_date < opDate) warn.push('Last follow-up ก่อนวันผ่าตัด')
  if (fu.vital === 'Dead' && !fu.death_date) warn.push('Vital status = Dead แต่ยังไม่มีวันเสียชีวิต (จะไม่ถูกนับใน survival)')
  if (onc.rec_status === 'Recurrence' && !recs.some(r => r.date)) warn.push('Recurrence แต่ยังไม่มีวันที่ — จะถูกตัดออกจาก RFS/DFS')
  return (
    <div className="space-y-6">
      <section>
        <h4 className="mb-2 border-b border-slate-100 pb-1 text-sm font-semibold text-brand-700">10 · Oncological follow-up (recurrence) — ของ operation นี้</h4>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Recurrence status *" hint="อย่าเลือก “No recurrence” ถ้ายังไม่ได้ตรวจยืนยัน"><Select value={onc.rec_status} onChange={v => set({ rec_status: v })} options={REC_STATUS} placeholder="— (missing) —" /></Field>
          <Field label="Second primary cancer"><Select value={onc.second_primary} onChange={v => set({ second_primary: v })} options={YN} placeholder="— (missing) —" /></Field>
          <Field label="Date of second primary"><input type="date" className="inp" value={onc.second_primary_date || ''} onChange={e => set({ second_primary_date: e.target.value })} /></Field>
        </div>
        {onc.rec_status === 'Recurrence' && (
          <div className="mt-3 space-y-2">
            {recs.map((r, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2 md:grid-cols-[140px_130px_1fr_1fr_110px_32px]">
                <Field label="Date *"><input type="date" className="inp" value={r.date || ''} onChange={e => setRec(i, { date: e.target.value })} /></Field>
                <Field label="Pattern"><Select value={r.pattern} onChange={v => setRec(i, { pattern: v })} options={REC_PATTERN} /></Field>
                <Field label="Site"><input className="inp" value={r.site || ''} onChange={e => setRec(i, { site: e.target.value })} placeholder="e.g. liver, anastomosis, peritoneum" /></Field>
                <Field label="Subsequent treatment"><input className="inp" value={r.treatment || ''} onChange={e => setRec(i, { treatment: e.target.value })} /></Field>
                <Field label="Re-operation"><Select value={r.reop} onChange={v => setRec(i, { reop: v })} options={['Yes', 'No']} /></Field>
                <button className="mt-5 text-rose-600" onClick={() => set({ recurrences: recs.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
              </div>
            ))}
            <button className="btn-ghost" onClick={() => set({ recurrences: [...recs, { date: '', pattern: '', site: '', treatment: '', reop: '' }] })}><Plus size={14} /> เพิ่ม recurrence event</button>
          </div>
        )}
      </section>
      <section>
        <h4 className="mb-2 border-b border-slate-100 pb-1 text-sm font-semibold text-brand-700">11 · Survival status — ระดับผู้ป่วย (ใช้ร่วมกับทุก operation ของผู้ป่วยรายนี้)</h4>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Last follow-up date *" hint="วันที่ติดต่อ/พบผู้ป่วยล่าสุดที่ยืนยันสถานะ"><input type="date" className="inp" value={fu.last_fu_date || ''} onChange={e => setFu({ ...fu, last_fu_date: e.target.value })} /></Field>
          <Field label="Vital status *"><Select value={fu.vital} onChange={v => setFu({ ...fu, vital: v })} options={VITAL} placeholder="— (missing) —" /></Field>
          <Field label="Date of death"><input type="date" className="inp" disabled={fu.vital !== 'Dead'} value={fu.death_date || ''} onChange={e => setFu({ ...fu, death_date: e.target.value })} /></Field>
          <Field label="Cause of death"><Select value={fu.death_cause} onChange={v => setFu({ ...fu, death_cause: v })} options={DEATH_CAUSE} disabled={fu.vital !== 'Dead'} /></Field>
        </div>
      </section>
      {warn.length > 0 && <ul className="list-disc space-y-0.5 rounded-lg bg-amber-50 p-3 pl-7 text-xs text-amber-800">{warn.map(w => <li key={w}>{w}</li>)}</ul>}
      <details className="text-xs text-slate-500"><summary className="cursor-pointer font-medium">นิยาม survival endpoints & censoring</summary><ul className="mt-1 list-disc space-y-1 pl-5">{Object.entries(ENDPOINT_DEFS).map(([k, v]) => <li key={k}><b>{k}</b> — {v}</li>)}</ul></details>
    </div>
  )
}
