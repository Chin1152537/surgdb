import { useMemo, useState } from 'react'
import { Zap, Check, UserCheck, Pencil, Sparkles, BookmarkPlus, Search } from 'lucide-react'
import { useDB } from '../lib/store'
import { SUBSPECIALTIES, URGENCY, APPROACHES, ANESTHESIA } from '../lib/constants'
import { getTemplate, applyTemplate, frequentProcs, tplKey, templateFrom, TPL_LABEL } from '../lib/templates'
import { blankOp, ExtraProcs } from './OperationForm'
import ComorbidityPicker from '../components/ComorbidityPicker'
import QuickScan from '../components/QuickScan'
import TodayCases from '../components/TodayCases'
import { useEffect } from 'react'
import EntryModeSwitch from '../components/EntryModeSwitch'
import ModuleFields from '../components/ModuleFields'
import { modulesFor } from '../lib/modules'
import { OP_FIELDS } from '../lib/opNoteParser'

const pickProcRefGlobal = { current: () => {} }
const today = () => new Date().toISOString().slice(0, 10)
const yday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10)
const Chips = ({ value, options, onChange, size = 'md' }) => (
  <div className="flex flex-wrap gap-1.5">{options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; const on = value === v; return (
    <button type="button" key={v} onClick={() => onChange(on ? '' : v)} className={`rounded-full border ${size === 'lg' ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'} font-medium transition ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 active:bg-slate-100'}`}>{l}</button>) })}</div>)
const Row = ({ label, children, hint }) => <div><div className="mb-1.5 flex items-baseline gap-2"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>{hint && <span className="text-[11px] text-slate-400">{hint}</span>}</div>{children}</div>

export default function QuickEntry() {
  const { db, actions, go, me } = useDB()
  const fresh = (keep = {}) => ({ op: { ...blankOp(me), anesthesia: '', comorbidities: [], ...keep }, hn: '', name: '', role: keep.role || 'Primary', primaryText: '' })
  const [st, setSt] = useState(() => fresh())
  const [q, setQ] = useState(''), [applied, setApplied] = useState(null), [saved, setSaved] = useState(null), [err, setErr] = useState(''), [moreCm, setMoreCm] = useState(false), [moreMod, setMoreMod] = useState(false)
  const { op } = st
  const setOp = p => setSt(s => ({ ...s, op: { ...s.op, ...p } }))
  const freq = useMemo(() => frequentProcs(db, 10), [db.operations, db.settings.procTemplates])
  const allNames = useMemo(() => [...new Set([...db.operations.map(o => o.operationName?.trim()).filter(Boolean), ...db.catalog.map(c => c.name)])].sort(), [db.operations, db.catalog])
  const matches = q.trim().length >= 2 ? allNames.filter(n => n.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const knownPt = st.hn.trim() ? db.patients.find(p => p.hn && p.hn.toUpperCase() === st.hn.trim().toUpperCase()) : null
  const todays = db.operations.filter(o => o.opDate === op.opDate).length

  const pickProc = (name, from) => {
    const tpl = getTemplate(db, name)
    const base = { ...(from || op), operationName: name, subspecialty: '', urgency: '', approach: '', anesthesia: '', woundClass: '', drain: null }
    const r = applyTemplate(base, tpl)
    if (!r.op.subspecialty) r.op.subspecialty = me?.unit || ''
    setSt(s => ({ ...s, op: r.op })); setApplied(tpl ? { ...tpl, fields: r.applied } : null); setQ('')
  }
  pickProcRefGlobal.current = pickProc
  const onHnBlur = () => {
    if (!knownPt) return
    const prev = [...db.operations].filter(o => o.patientId === knownPt.id).sort((a, b) => (a.opDate < b.opDate ? 1 : -1))[0]
    setSt(s => ({ ...s, name: s.name || knownPt.name || '', op: { ...s.op, sex: s.op.sex || knownPt.sex || prev?.sex || '', age: s.op.age || (prev?.age != null ? prev.age + Math.max(0, +s.op.opDate.slice(0, 4) - +prev.opDate.slice(0, 4)) : ''), comorbidities: s.op.comorbidities?.length ? s.op.comorbidities : (prev?.comorbidities || []) } }))
  }
  const save = (thenEdit) => {
    setErr('')
    if (!st.hn.trim()) return setErr('ใส่ HN')
    if (!op.operationName.trim()) return setErr('เลือกหัตถการ')
    if (!op.opDate || op.opDate > today()) return setErr('วันที่ไม่ถูกต้อง')
    const clean = { ...op, extraProcedures: (op.extraProcedures || []).map(x => ({ name: (x.name || '').trim(), role: x.role || '' })).filter(x => x.name), age: op.age === '' ? null : +op.age, anesthesia: op.anesthesia || null, surgeons: [{ surgeonId: me?.id || 'S-001', role: st.role }], myRole: st.role, primarySurgeonText: st.role !== 'Primary' ? st.primaryText : '', quickEntry: true, ...(scanned ? { source: 'op-note-scan' } : fromCal ? { source: 'calendar' } : {}) }
    const id = actions.saveOperation({ op: clean, patient: { id: knownPt?.id, hn: st.hn.trim(), name: st.name, sex: op.sex }, complications: [] })
    if (fromCal && !fromCal.demo) actions.setSettings({ calStatus: { ...(db.settings.calStatus || {}), [fromCal.key]: { s: 'done', d: fromCal.date, op: id } } })
    setFromCal(null)
    if (thenEdit) return go(`edit/${id}`)
    setSaved({ id, name: op.operationName, hn: st.hn.trim() })
    setSt(fresh({ opDate: op.opDate, role: st.role })); setApplied(null); setMoreCm(false); setMoreMod(false); setScanned(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const saveTpl = () => { const k = tplKey(op.operationName); actions.setSettings({ procTemplates: { ...(db.settings.procTemplates || {}), [k]: { name: op.operationName.trim(), fields: templateFrom(op) } } }); setApplied({ ...templateFrom(op), _saved: true, fields: [] }) }
  const [scanned, setScanned] = useState(null)
  const onScan = (v, found) => {
    setSt(s => {
      const op2 = { ...s.op }; const filled = []
      for (const [k, val] of Object.entries(v)) { if (k === 'hn') continue; if (op2[k] === '' || op2[k] === null || op2[k] === undefined || (k === 'opDate' && op2.opDate === today())) { op2[k] = val; filled.push(k) } }
      let out = { ...s, hn: s.hn || v.hn || '', op: op2 }
      if (v.primarySurgeonText && s.role === 'Primary') out.primaryText = v.primarySurgeonText
      if (op2.operationName && filled.includes('operationName')) { const tpl = getTemplate(db, op2.operationName); out.op = applyTemplate(out.op, tpl).op; if (!out.op.subspecialty) out.op.subspecialty = me?.unit || '' }
      return out
    })
    setScanned({ hn: !!v.hn, n: found.length, items: found })
  }
  // prefill from "today's cases" (Google Calendar)
  const [fromCal, setFromCal] = useState(null)
  useEffect(() => {
    const it = db.drafts?.quickPrefill; if (!it) return
    actions.setDraft('quickPrefill', null); setFromCal(it)
    const base = { ...op, opDate: it.date || op.opDate, diagnosis: it.dx || '', anesthesia: it.anesthesia || '', sex: it.sex || '' }
    setSt(s => ({ ...s, hn: it.hn || '', name: it.name || '', op: base }))
    if (it.op) setTimeout(() => pickProcRefGlobal.current(it.op, base), 0)
    else setOp({})
  }, [])
  const missing = [!op.sex && 'Sex', !op.diagnosis && 'Diagnosis', !op.urgency && 'Urgency', !op.approach && 'Approach'].filter(Boolean)

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      <EntryModeSwitch mode="quick" go={go} />
      <div className="flex items-end justify-between">
        <div><h1 className="flex items-center gap-2 text-2xl font-bold"><Zap className="text-amber-500" /> บันทึกด่วน</h1><p className="text-sm text-slate-500">กรอกสิ่งจำเป็นตอนนี้ — ค่อยเติมรายละเอียดทีหลังในหน้า Edit</p></div>
        <span className="chip bg-slate-100 text-slate-600">{op.opDate === today() ? 'วันนี้' : op.opDate} · {todays} เคส</span>
      </div>
      {saved && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={16} /> บันทึก <b>{saved.id}</b> · {saved.hn} · {saved.name} <button className="ml-auto flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 shadow-sm" onClick={() => go(`edit/${saved.id}`)}><Pencil size={12} /> เติมรายละเอียด</button></div>}

      <TodayCases compact />
      {fromCal && <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">กรอกจากปฏิทิน: {fromCal.kind}{fromCal.room ? ` ${fromCal.room}` : ''} ลำดับ {fromCal.order} — ตรวจทานแล้วกดบันทึก{fromCal.demo ? ' (ข้อมูลตัวอย่าง)' : ''}</p>}
      <QuickScan onResult={onScan} />
      {scanned && <div className={`rounded-xl border p-3 text-xs ${scanned.n ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
        {scanned.n ? <><b>อ่านได้ {scanned.n} รายการ — ตรวจทานก่อนบันทึก</b> (กรอกให้เฉพาะช่องที่ยังว่าง)<ul className="mt-1 space-y-0.5">{scanned.items.filter(x => x.key !== 'conversion' || x.value === 'Yes').map(x => <li key={x.key}><span className="text-amber-700">{x.key === '_hn' ? 'HN' : (OP_FIELDS[x.key]?.label || x.key).replace(/ \(.*\)$/, '')}:</span> <b>{String(x.value)}</b></li>)}</ul>{!scanned.hn && <div className="mt-1 font-semibold text-rose-700">ไม่พบ HN ในรูป — กรุณากรอก HN เอง</div>}</> : 'อ่านข้อมูลจากรูปไม่ได้ — ลองครอปให้เหลือเฉพาะส่วนหัวของ op note แล้วอ่านใหม่ หรือกรอกเอง'}
        <button className="ml-2 underline" onClick={() => setScanned(null)}>ปิด</button>
      </div>}

      <section className="card space-y-5 p-4">
        <Row label="HN *">
          <input className="inp font-mono !text-lg" inputMode="text" autoCapitalize="characters" placeholder="เช่น 1234567" value={st.hn} onChange={e => setSt({ ...st, hn: e.target.value })} onBlur={onHnBlur} />
          {knownPt && <p className="mt-1.5 flex items-center gap-1 text-xs text-indigo-700"><UserCheck size={13} /> ผู้ป่วยเดิม {knownPt.name || ''} — ดึงเพศ/อายุ/โรคประจำตัวจากเคสก่อนให้แล้ว</p>}
        </Row>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Row label="ชื่อ (ไม่บังคับ)"><input className="inp" value={st.name} onChange={e => setSt({ ...st, name: e.target.value })} /></Row>
          <Row label="อายุ"><input className="inp w-20" type="number" inputMode="numeric" value={op.age ?? ''} onChange={e => setOp({ age: e.target.value })} /></Row>
        </div>
        <Row label="เพศ"><Chips value={op.sex} options={[['Male', 'ชาย'], ['Female', 'หญิง']]} onChange={v => setOp({ sex: v })} size="lg" /></Row>
        <Row label="วันที่ผ่าตัด">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chips value={op.opDate === today() ? 't' : op.opDate === yday() ? 'y' : ''} options={[['t', 'วันนี้'], ['y', 'เมื่อวาน']]} onChange={v => setOp({ opDate: v === 'y' ? yday() : today() })} size="lg" />
            <input type="date" className="inp !w-auto" max={today()} value={op.opDate} onChange={e => setOp({ opDate: e.target.value })} />
          </div>
        </Row>
      </section>

      <section className="card space-y-4 p-4">
        <Row label="หัตถการ *" hint="แตะรายการที่ใช้บ่อย หรือค้นหา">
          {op.operationName
            ? <div className="flex items-center gap-2 rounded-xl border-2 border-brand-600 bg-brand-50 px-3 py-2.5"><span className="flex-1 font-semibold text-brand-900">{op.operationName}</span><button className="text-xs text-brand-700 underline" onClick={() => { setOp({ operationName: '' }); setApplied(null) }}>เปลี่ยน</button></div>
            : <>
              <div className="flex flex-wrap gap-1.5">{freq.map(n => <button key={n} onClick={() => pickProc(n)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm active:bg-brand-50">{n}</button>)}</div>
              <div className="relative mt-2"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className="inp !pl-9" placeholder="ค้นหา หรือพิมพ์ชื่อใหม่" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && q.trim()) pickProc(matches[0] || q.trim()) }} /></div>
              {q.trim() && <div className="mt-1 overflow-hidden rounded-xl border border-slate-200">{matches.map(n => <button key={n} onClick={() => pickProc(n)} className="block w-full border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 active:bg-slate-50">{n}</button>)}<button onClick={() => pickProc(q.trim())} className="block w-full px-3 py-2 text-left text-sm text-brand-700">+ ใช้ “{q.trim()}” (หัตถการใหม่)</button></div>}
            </>}
        </Row>
        {op.operationName && <>
          <datalist id="qe-op-list">{allNames.map(n => <option key={n} value={n} />)}</datalist>
          <ExtraProcs list={op.extraProcedures || []} onChange={v => setOp({ extraProcedures: v })} myRole={st.role} listId="qe-op-list" />
          {applied && applied.fields?.length > 0 && <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Sparkles size={14} className="mt-0.5 shrink-0" /> {applied._saved ? 'ใช้ template ที่บันทึกไว้' : `ใช้ค่าจากเคสล่าสุดของหัตถการนี้ (${applied._from})`}: {applied.fields.map(f => `${TPL_LABEL[f]} = ${op[f] === true ? 'Yes' : op[f] === false ? 'No' : op[f]}`).join(' · ')} — แก้ได้ด้านล่าง</p>}
          <Row label="Unit"><select className="inp" value={op.subspecialty} onChange={e => setOp({ subspecialty: e.target.value })}><option value="">—</option>{SUBSPECIALTIES.map(s => <option key={s}>{s}</option>)}</select></Row>
          <Row label="Elective / Emergency"><Chips value={op.urgency} options={URGENCY} onChange={v => setOp({ urgency: v })} size="lg" /></Row>
          <Row label="Approach"><Chips value={op.approach} options={APPROACHES.slice(0, 4)} onChange={v => setOp({ approach: v })} size="lg" /></Row>
          <Row label="Anesthesia"><Chips value={op.anesthesia} options={ANESTHESIA.slice(0, 5)} onChange={v => setOp({ anesthesia: v })} /></Row>
          {modulesFor(op, db.settings).length > 0 && (!moreMod ? <button className="block rounded-lg border border-dashed border-brand-300 px-3 py-2 text-left text-sm text-brand-700" onClick={() => setMoreMod(true)}>+ ข้อมูลเฉพาะหัตถการ ({modulesFor(op, db.settings).map(m => m.name).join(', ')}) — กรอกตอนนี้หรือภายหลังก็ได้</button>
            : <ModuleFields op={op} setOp={setOp} settings={db.settings} />)}
          <button className="flex items-center gap-1 text-xs text-slate-500 underline" onClick={saveTpl}><BookmarkPlus size={13} /> บันทึกค่าเหล่านี้เป็น template ของ “{op.operationName}”</button>
        </>}
      </section>

      <section className="card space-y-4 p-4">
        <Row label="บทบาทของคุณ"><Chips value={st.role} options={[['Primary', 'Surgeon (ผ่าเอง)'], ['Assistant', 'Assistant'], ['Observer', 'Observer']]} onChange={v => setSt({ ...st, role: v || 'Primary' })} size="lg" /></Row>
        {st.role !== 'Primary' && <Row label="Primary surgeon (ไม่บังคับ)"><input className="inp" value={st.primaryText} onChange={e => setSt({ ...st, primaryText: e.target.value })} placeholder="ชื่ออาจารย์ / แพทย์ผู้ผ่าตัด" /></Row>}
        <Row label="Diagnosis (ไม่บังคับ)"><input className="inp" list="q-dx" value={op.diagnosis} onChange={e => setOp({ diagnosis: e.target.value })} /><datalist id="q-dx">{[...new Set(db.operations.map(o => o.diagnosis).filter(Boolean))].slice(0, 200).map(d => <option key={d} value={d} />)}</datalist></Row>
        {!moreCm ? <button className="text-sm text-brand-700 underline" onClick={() => setMoreCm(true)}>+ โรคประจำตัว{op.comorbidities?.length ? ` (${op.comorbidities.join(', ')})` : ''}</button>
          : <Row label="โรคประจำตัว"><ComorbidityPicker value={op.comorbidities || []} onChange={v => setOp({ comorbidities: v })} custom={db.settings.customComorbidities || []} onAddCustom={t => actions.setSettings({ customComorbidities: [...(db.settings.customComorbidities || []), t] })} /></Row>}
      </section>

      {err && <p className="text-center text-sm font-medium text-rose-600">{err}</p>}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto flex max-w-2xl gap-2">
          <button className="btn-ghost flex-1 justify-center !py-3" onClick={() => save(true)}><Pencil size={16} /> บันทึก & เติมรายละเอียด</button>
          <button className="btn-primary flex-[1.4] justify-center !py-3 text-base" onClick={() => save(false)}><Check size={18} /> บันทึก</button>
        </div>
        {op.operationName && missing.length > 0 && <p className="mx-auto mt-1.5 max-w-2xl text-center text-[11px] text-slate-400">ยังไม่ได้กรอก: {missing.join(', ')} — จะอยู่ใน “ต้องจัดการ” บน Dashboard ให้มาเติมภายหลัง</p>}
      </div>
    </div>
  )
}
