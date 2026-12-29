import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus, Trash2, Save, AlertTriangle, Info, UserCheck } from 'lucide-react'
import { useDB, maxGrade, completeness } from '../lib/store'
import { guessStoma, getCauses } from '../lib/constants'
import { WOUND_CLASS } from '../lib/constants'
import ComorbidityPicker from '../components/ComorbidityPicker'
import EntryModeSwitch from '../components/EntryModeSwitch'
import ModuleFields from '../components/ModuleFields'
import { getTemplate, applyTemplate, tplKey, templateFrom, TPL_LABEL } from '../lib/templates'
import { SUBSPECIALTIES, SEX, ASA, URGENCY, APPROACHES, ANESTHESIA, SURGEON_ROLES, CD_GRADES, CD_DESC, COMPLICATION_CATEGORIES, EVENT_TIMING, SPECIALTY_FIELDS, matchCatalog } from '../lib/constants'
import { Card, Field, Select, YesNo, CDBadge } from '../components/ui'
import { CANCER_TYPES, isCancerSuspect, guessCancerType, guessResected } from '../lib/oncology'
import { OncologySection, FollowUpSection } from '../components/OncFields'
import { ScanButton } from '../components/ScanSheet'
import OtherInput from '../components/OtherInput'
import { OP_FIELDS } from '../lib/opNoteParser'
import { allOncVars } from '../lib/oncology'
const ONC_VARS = Object.fromEntries(allOncVars().map(v => [v.key, v]))

const BASE_STEPS = ['Patient', 'Operation', 'Operative details', 'Postoperative outcomes', 'เฉพาะหัตถการ']
const ONC_STEPS = ['Oncology (pathology, staging, adjuvant)', 'Recurrence & survival']
export const blankOp = me => ({
  opDate: new Date().toISOString().slice(0, 10), subspecialty: me?.unit || '', operationName: '', diagnosis: '', pathology: '',
  urgency: '', approach: '', anesthesia: 'GA', age: '', sex: '', asa: '', bmi: '',
  surgeons: [{ surgeonId: me?.id || 'S-001', role: 'Primary' }],
  opTime: '', ebl: '', transfusion: null, intraopComplication: '', conversion: null, drain: null,
  reoperation: false, dischargeDate: '', los: '', readmission30d: false, mortality30d: false, icu: null,
  followUpComplete: false, notes: '', lessonLearned: '', specialty: {}, comorbidities: [],
})

export default function OperationForm({ editId }) {
  const { db, derived, actions, go, me } = useDB()
  const existing = editId ? db.operations.find(o => o.id === editId) : null
  const draftKey = `surgdb-draft-${editId || 'new'}`
  const init = () => {
    const d = db.drafts?.[draftKey]; if (d && !editId) return { ...structuredClone(d), restored: true }
    if (existing) {
      const pt = db.patients.find(p => p.id === existing.patientId) || {}
      return { op: structuredClone(existing), patient: { id: pt.id, hn: pt.hn, name: pt.name, fu: structuredClone(pt.fu || {}) }, cxs: structuredClone(db.complications.filter(c => c.operationId === existing.id)) }
    }
    return { op: blankOp(me), patient: { hn: '', name: '' }, cxs: [] }
  }
  const [state, setState] = useState(init)
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState({})
  const [cmPrior, setCmPrior] = useState(false), [tplNote, setTplNote] = useState('')
  const [savedMsg, setSavedMsg] = useState(state.restored ? 'กู้คืน draft ที่ยังไม่ได้บันทึก' : '')
  const { op, patient, cxs } = state
  const onc = op.onc || {}
  const isCancer = !!onc.isCancer
  const STEPS = isCancer ? [...BASE_STEPS, ...ONC_STEPS] : BASE_STEPS
  const setOnc = v => setOp({ onc: v })
  const fu = patient.fu || {}
  const setFu = v => setPt({ fu: v })
  const setOp = patch => setState(s => ({ ...s, op: { ...s.op, ...patch } }))
  const setPt = patch => setState(s => ({ ...s, patient: { ...s.patient, ...patch } }))
  const setCx = (i, patch) => setState(s => ({ ...s, cxs: s.cxs.map((c, j) => j === i ? { ...c, ...patch } : c) }))

  // auto-save draft (new records) every change, debounced
  const t = useRef()
  useEffect(() => {
    if (editId) return
    clearTimeout(t.current)
    t.current = setTimeout(() => { actions.setDraft(draftKey, { op, patient, cxs }); setSavedMsg(`Auto-saved draft (encrypted) ${new Date().toLocaleTimeString()}`) }, 1200)
  }, [op, patient, cxs])

  // LOS auto from discharge date
  useEffect(() => {
    if (op.dischargeDate && op.opDate) { const d = Math.round((new Date(op.dischargeDate) - new Date(op.opDate)) / 864e5); if (d >= 0 && String(d) !== String(op.los)) setOp({ los: d }) }
  }, [op.dischargeDate, op.opDate])

  const knownPt = useMemo(() => patient.hn ? db.patients.find(p => p.hn && p.hn.toUpperCase() === patient.hn.trim().toUpperCase()) : null, [patient.hn, db.patients])
  const priorOps = knownPt ? derived.filter(o => o.patientId === knownPt.id && o.id !== editId) : []
  const opNames = useMemo(() => [...new Set(db.operations.map(o => o.operationName).filter(Boolean))].sort(), [db.operations])
  const dxNames = useMemo(() => [...new Set(db.operations.map(o => o.diagnosis).filter(Boolean))].sort(), [db.operations])
  const procMatches = matchCatalog(op, db.catalog).map(id => db.catalog.find(c => c.id === id)?.name)
  const myRole = (op.surgeons || []).find(s => s.surgeonId === me?.id)?.role || ''
  const mx = maxGrade(cxs)

  const validate = (only) => {
    const e = {}
    const req = (k, cond, msg) => { if (cond) e[k] = msg }
    if (only === undefined || only === 0) {
      req('hn', !patient.hn?.trim(), 'ต้องระบุ HN / Patient ID')
      req('sex', !op.sex, 'ต้องระบุ')
      req('age', op.age !== '' && (op.age < 0 || op.age > 120), 'อายุไม่สมเหตุสมผล')
      req('bmi', op.bmi !== '' && op.bmi !== null && (op.bmi < 10 || op.bmi > 80), 'BMI ไม่สมเหตุสมผล (10–80)')
      req('diagnosis', !op.diagnosis?.trim(), 'ต้องระบุ')
    }
    if (only === undefined || only === 1) {
      req('opDate', !op.opDate, 'ต้องระบุ'); req('opDate', op.opDate > new Date().toISOString().slice(0, 10), 'วันที่อยู่ในอนาคต')
      req('subspecialty', !op.subspecialty, 'ต้องระบุ'); req('operationName', !op.operationName?.trim(), 'ต้องระบุ')
      req('urgency', !op.urgency, 'ต้องระบุ'); req('approach', !op.approach, 'ต้องระบุ')
      req('surgeons', !(op.surgeons || []).some(s => s.surgeonId), 'ต้องมีชื่อ surgeon อย่างน้อย 1 คน (เป็น Assistant ได้ ไม่จำเป็นต้องมี Primary)')
      req('cancerType', isCancer && !onc.cancerType, 'ต้องระบุชนิดมะเร็ง')
    }
    if (only === undefined || only === 2) {
      req('opTime', op.opTime !== '' && op.opTime !== null && (op.opTime <= 0 || op.opTime > 1440), '1–1440 นาที')
      req('ebl', op.ebl !== '' && op.ebl !== null && (op.ebl < 0 || op.ebl > 30000), '0–30000 mL')
    }
    if (only === undefined || only === 3) {
      cxs.forEach((c, i) => { if (!c.grade) e[`cx${i}`] = 'ต้องระบุ Clavien-Dindo grade'; if (!c.type) e[`cx${i}t`] = 'ต้องระบุ cause' })
      req('dischargeDate', op.dischargeDate && op.dischargeDate < op.opDate, 'ก่อนวันผ่าตัด')
    }
    setErrors(e); return e
  }

  const save = (andNew) => {
    const e = validate()
    if (Object.keys(e).length) { const first = Object.keys(e)[0]; const st = ['hn', 'sex', 'age', 'bmi', 'diagnosis'].includes(first) ? 0 : ['opDate', 'subspecialty', 'operationName', 'urgency', 'approach', 'surgeons', 'cancerType'].includes(first) ? 1 : ['opTime', 'ebl'].includes(first) ? 2 : 3; setStep(st); return }
    const num = v => v === '' || v === null || v === undefined ? null : +v
    const clean = { ...op, extraProcedures: (op.extraProcedures || []).map(x => ({ name: (x.name || '').trim(), role: x.role || '' })).filter(x => x.name), surgeons: (op.surgeons || []).filter(x => x.surgeonId), age: num(op.age), bmi: num(op.bmi), opTime: num(op.opTime), ebl: num(op.ebl), los: num(op.los), myRole, mortality30d: op.mortality30d || mx === 'V' }
    delete clean.cxs
    const id = actions.saveOperation({ op: clean, patient: { id: knownPt?.id || patient.id, hn: patient.hn.trim(), name: patient.name, sex: op.sex, ...(isCancer ? { fu } : {}) }, complications: cxs })
    clearTimeout(t.current); actions.setDraft(draftKey, null)
    if (andNew) { setState({ op: { ...blankOp(me), opDate: op.opDate, subspecialty: op.subspecialty }, patient: { hn: '', name: '' }, cxs: [] }); setStep(0); setSavedMsg(`บันทึก ${id} แล้ว — กรอกเคสถัดไป`) }
    else go('registry')
  }

  const err = k => errors[k]
  if (step >= STEPS.length) setTimeout(() => setStep(STEPS.length - 1))
  const specFields = (SPECIALTY_FIELDS[op.subspecialty] || [])
  const specOn = db.settings.specialtyEnabled?.[op.subspecialty] !== false

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          {!editId && <div className="mb-3 max-w-xl"><EntryModeSwitch mode="new" go={go} /></div>}
          <h1 className="text-2xl font-bold">{editId ? `แก้ไข ${editId}` : 'บันทึกเคสใหม่ — แบบเต็ม'}</h1>
          <p className="text-sm text-slate-500">{savedMsg || 'กรอกทีละขั้น — ระบบ auto-save draft ไว้ในเครื่อง'}</p>
        </div>
        <div className="flex gap-2">
          {!editId && <button className="btn-ghost" onClick={() => { actions.setDraft(draftKey, null); setState({ op: blankOp(me), patient: { hn: '', name: '' }, cxs: [] }); setStep(0); setSavedMsg('ล้างฟอร์มแล้ว') }}>ล้างฟอร์ม</button>}
          <button className="btn-ghost" onClick={() => { actions.setDraft(draftKey, { op, patient, cxs }); setSavedMsg('บันทึก draft แล้ว') }}>Save draft</button>
          <button className="btn-primary" onClick={() => save(false)}><Save size={15} /> บันทึก</button>
          {!editId && <button className="btn-primary" onClick={() => save(true)}><Plus size={15} /> บันทึก & เคสถัดไป</button>}
        </div>
      </div>

      <ol className="flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s}><button onClick={() => setStep(i)} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${step === i ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-500'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === i ? 'bg-white text-brand-700' : 'bg-slate-100'}`}>{i + 1}</span>{s}
          </button></li>
        ))}
      </ol>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card>
          {[0, 1, 2, 5].includes(step) && (step !== 5 || isCancer) && (
            <div className="-mt-1 mb-3 flex flex-wrap items-center justify-end gap-2 border-b border-slate-100 pb-2">
              <span className="mr-auto text-xs text-slate-400">{step === 5 ? 'มี pathology report? ให้ระบบอ่านแล้วเติมให้' : 'มี op note? ให้ระบบอ่านแล้วเติมให้'}</span>
              {step === 5
                ? <ScanButton kind="path" current={k => (k === '_hn' ? patient.hn : onc[k])} onApply={items => {
                    const p = {}; let hn
                    for (const x of items) {
                      if (x.key === '_hn') { hn = String(x.value).trim(); continue }
                      const t = ONC_VARS[x.key]?.type; p[x.key] = t === 'number' || t === 'int' ? +x.value : x.value
                      if (x.key === 'differentiation' && onc.cancerType === 'Breast cancer') { const g = String(x.value).match(/G([1-3])/); if (g) p.br_grade = `Grade ${g[1]}` } // breast: Nottingham grade
                    }
                    setOnc({ ...onc, ...p }); if (hn) setPt({ hn })
                    setSavedMsg(`เติมจาก pathology report ${items.length} ค่า — ตรวจทานก่อนบันทึก`)
                  }} />
                : <ScanButton kind="opnote" current={k => { if (k === '_hn') return patient.hn; const fd = OP_FIELDS[k]; if (!fd || fd.append) return undefined; return fd.onc ? onc[fd.onc] : op[k] }} onApply={items => {
                    const p = {}, oc = {}; let hn
                    for (const x of items) {
                      if (x.key === '_hn') { hn = String(x.value).trim(); continue }
                      const fd = OP_FIELDS[x.key]; if (!fd || fd.infoOnly) continue
                      if (fd.onc) oc[fd.onc] = +x.value
                      else if (fd.append) p[fd.append] = [op[fd.append], `[Op note] ${x.value}`].filter(Boolean).join('\n')
                      else p[x.key] = fd.bool ? x.value === 'Yes' : fd.type === 'int' ? +x.value : x.value
                    }
                    setOp({ ...p, ...(Object.keys(oc).length ? { onc: { ...onc, ...oc } } : {}) }); if (hn) setPt({ hn })
                    setErrors({}); setSavedMsg(`เติมจาก op note ${items.length} ค่า — ตรวจทานก่อนบันทึก`)
                  }} />}
            </div>
          )}
          {step === 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="HN / Patient ID *" error={err('hn')} hint="Identifier เก็บแยกจาก research dataset"><input className="inp font-mono" value={patient.hn} onChange={e => setPt({ hn: e.target.value })} onBlur={() => { if (knownPt) { if (!patient.name) setPt({ name: knownPt.name, fu: structuredClone(knownPt.fu || {}) }); if (!op.sex) setOp({ sex: knownPt.sex }); const prev = [...db.operations].filter(o => o.patientId === knownPt.id && o.id !== editId && o.comorbidities?.length).sort((a, b) => (a.opDate < b.opDate ? 1 : -1))[0]; if (prev && !(op.comorbidities || []).length) { setOp({ comorbidities: [...prev.comorbidities] }); setCmPrior(true) } } }} /></Field>
              <Field label="ชื่อ-นามสกุล"><input className="inp" value={patient.name} onChange={e => setPt({ name: e.target.value })} /></Field>
              <Field label="Sex *" error={err('sex')}><Select value={op.sex} onChange={v => setOp({ sex: v })} options={SEX} /></Field>
              {knownPt && <div className="flex items-start gap-2 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800 md:col-span-3"><UserCheck size={16} className="mt-0.5" /> ผู้ป่วยเดิม ({knownPt.studyId}) — มี {priorOps.length} operation ก่อนหน้า: {priorOps.slice(0, 3).map(o => `${o.opDate} ${o.operationName}`).join(' · ')}</div>}
              <Field label="Age (years)" error={err('age')}><input type="number" className="inp" value={op.age ?? ''} onChange={e => setOp({ age: e.target.value })} /></Field>
              <Field label="ASA classification"><Select value={op.asa} onChange={v => setOp({ asa: v })} options={ASA} /></Field>
              <Field label="BMI (kg/m²)" error={err('bmi')} hint="หรือกรอก น้ำหนัก/ส่วนสูง ด้านล่าง">
                <input type="number" step="0.1" className="inp" value={op.bmi ?? ''} onChange={e => setOp({ bmi: e.target.value })} />
              </Field>
              <BmiCalc onCalc={bmi => setOp({ bmi })} />
              <Field label="Diagnosis *" error={err('diagnosis')} className="md:col-span-3"><input className="inp" list="dx-list" value={op.diagnosis} onChange={e => setOp({ diagnosis: e.target.value })} /></Field>
              <datalist id="dx-list">{dxNames.map(n => <option key={n} value={n} />)}</datalist>
              <Field label="Underlying disease / โรคประจำตัว (เลือกได้หลายโรค)" className="md:col-span-3">
                <ComorbidityPicker value={op.comorbidities || []} fromPrior={cmPrior} onChange={v => { setCmPrior(false); setOp({ comorbidities: v }) }}
                  custom={db.settings.customComorbidities || []} onAddCustom={t => actions.setSettings({ customComorbidities: [...(db.settings.customComorbidities || []), t] })} />
              </Field>
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Operation date *" error={err('opDate')}><input type="date" className="inp" value={op.opDate} onChange={e => setOp({ opDate: e.target.value })} /></Field>
              <Field label="Subspecialty *" error={err('subspecialty')}><Select value={op.subspecialty} onChange={v => setOp({ subspecialty: v })} options={SUBSPECIALTIES} /></Field>
              <Field label="Elective / Emergency *" error={err('urgency')}><Select value={op.urgency} onChange={v => setOp({ urgency: v })} options={URGENCY} /></Field>
              <Field label="Operation name *" error={err('operationName')} className="md:col-span-3" hint={procMatches.length ? `Procedure group (auto): ${procMatches.join(' · ')}` : 'พิมพ์แล้วเลือกจากรายการเดิมเพื่อให้ชื่อเป็นมาตรฐาน — ใช้ auto-count ใน Competency'}>
                <input className="inp" list="op-list" value={op.operationName} onChange={e => setOp({ operationName: e.target.value })} onBlur={() => { if (editId) return; const tpl = getTemplate(db, op.operationName); const r = applyTemplate(op, tpl); if (r.applied.length) { setOp(r.op); setErrors(e => { const n = { ...e }; ['operationName', ...r.applied].forEach(k => delete n[k]); return n }); setTplNote(`${tpl._saved ? 'ใช้ template' : `ใช้ค่าจากเคสล่าสุด (${tpl._from})`}: ${r.applied.map(f => `${TPL_LABEL[f]} = ${r.op[f] === true ? 'Yes' : r.op[f] === false ? 'No' : r.op[f]}`).join(' · ')}`) } }} />
                {tplNote && <p className="mt-1 text-xs text-amber-700">✨ {tplNote} — แก้ได้</p>}
                {op.operationName?.trim() && <button type="button" className="mt-1 text-xs text-slate-500 underline" onClick={() => { actions.setSettings({ procTemplates: { ...(db.settings.procTemplates || {}), [tplKey(op.operationName)]: { name: op.operationName.trim(), fields: templateFrom(op) } } }); setTplNote('บันทึกเป็น template แล้ว — ครั้งหน้าเลือกหัตถการนี้ ระบบเติม Unit/Urgency/Approach/Anesthesia/Wound/Drain ให้') }}>บันทึกค่าปัจจุบันเป็น template ของหัตถการนี้</button>}
              </Field>
              <datalist id="op-list">{opNames.map(n => <option key={n} value={n} />)}</datalist>
              <ExtraProcs list={op.extraProcedures || []} onChange={v => setOp({ extraProcedures: v })} myRole={myRole} />
              <div className={`rounded-lg border p-3 md:col-span-3 ${isCancer ? 'border-violet-300 bg-violet-50/60' : 'border-slate-200'}`}>
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={isCancer} onChange={e => setOnc({ ...onc, isCancer: e.target.checked, cancerType: onc.cancerType || (e.target.checked ? guessCancerType(op) : ''), episode: onc.episode || 'Index (primary) operation' })} /> Cancer case — เปิดบันทึก Oncological outcome (เพิ่ม 2 ขั้นตอน)</label>
                {!isCancer && isCancerSuspect(op) && <p className="mt-1 text-xs text-violet-700">Diagnosis/pathology ดูเหมือนเป็นมะเร็ง — ติ๊กเพื่อบันทึก oncological outcome</p>}
                {isCancer && <div className="mt-2 grid gap-3 md:grid-cols-3">
                  <Field label="Cancer type *" error={err('cancerType')}><Select value={onc.cancerType} onChange={v => setOnc({ ...onc, cancerType: v })} options={CANCER_TYPES} /></Field>
                  <Field label="Operation episode"><Select value={onc.episode} onChange={v => setOnc({ ...onc, episode: v, ...(v === 'Diverting / non-resectional procedure' && !onc.tumor_resected ? { tumor_resected: 'No' } : {}) })} options={['Index (primary) operation', 'Diverting / non-resectional procedure', 'Operation for recurrence', 'Completion / staged operation', 'Palliative procedure']} /></Field>
                  <Field label="Intent"><Select value={onc.intent} onChange={v => setOnc({ ...onc, intent: v })} options={['Curative', 'Palliative', 'Diagnostic', 'Unknown', 'Not recorded']} /></Field>
                  <Field label="Primary tumor resected" hint={!onc.tumor_resected && guessResected(op) ? `ระบบเดาจากชื่อ operation: ${guessResected(op)} — เลือกเพื่อยืนยัน` : 'No = stoma, bypass, stent, biopsy → ไม่นำมาคิด LN adequacy / R0'}><Select value={onc.tumor_resected} onChange={v => setOnc({ ...onc, tumor_resected: v })} options={['Yes', 'No', 'Unknown']} /></Field>
                  {(onc.tumor_resected || guessResected(op)) === 'No' && <p className="text-xs text-slate-600 md:col-span-2">ไม่ได้ resect primary tumor → ไม่ต้องกรอก pathology / LN / margin ใน step 6 (กรอกเฉพาะ staging ทางคลินิกและ follow-up ได้) · ถ้าเป็น diverting stoma ก่อนผ่าตัดจริง แนะนำ episode = “Diverting / non-resectional procedure” แล้วให้ operation ที่ resect เป็น Index</p>}
                </div>}
              </div>
              <Field label="Surgical approach *" error={err('approach')}><Select value={op.approach} onChange={v => setOp({ approach: v, ...(v !== 'Other' ? { approach_other: '' } : {}) })} options={APPROACHES} />{op.approach === 'Other' && <OtherInput label="Surgical approach" value={op.approach_other} onChange={v => setOp({ approach_other: v })} />}</Field>
              <Field label="Anesthesia"><Select value={op.anesthesia} onChange={v => setOp({ anesthesia: v, ...(v !== 'Other' ? { anesthesia_other: '' } : {}) })} options={ANESTHESIA} />{op.anesthesia === 'Other' && <OtherInput label="Anesthesia" value={op.anesthesia_other} onChange={v => setOp({ anesthesia_other: v })} />}</Field>
              <div />
              <div className="md:col-span-3">
                <span className="lbl">Surgeons (Primary / Assistant) *</span>
                {err('surgeons') && <div className="mb-1 text-xs text-rose-600">{err('surgeons')}</div>}
                <div className="space-y-2">
                  {(op.surgeons || []).map((s, i) => (
                    <div key={i} className="flex gap-2">
                      <Select className="flex-1" value={s.surgeonId} onChange={v => setOp({ surgeons: op.surgeons.map((x, j) => j === i ? { ...x, surgeonId: v } : x) })} options={db.surgeons.filter(x => x.active !== false).map(x => ({ value: x.id, label: `${x.name} (${x.id})` }))} />
                      <Select className="!w-40" value={s.role} onChange={v => setOp({ surgeons: op.surgeons.map((x, j) => j === i ? { ...x, role: v } : x) })} options={SURGEON_ROLES} />
                      <button className="btn-ghost" onClick={() => setOp({ surgeons: op.surgeons.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
                    </div>
                  ))}
                  <button className="btn-ghost" onClick={() => setOp({ surgeons: [...(op.surgeons || []), { surgeonId: '', role: 'Assistant' }] })}><Plus size={14} /> เพิ่ม surgeon</button>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">บทบาทของคุณในเคสนี้:
                    {SURGEON_ROLES.map(r => <button type="button" key={r} onClick={() => { const rest = (op.surgeons || []).filter(x => x.surgeonId !== me?.id); setOp({ surgeons: [{ surgeonId: me?.id, role: r }, ...rest] }) }} className={`rounded-full border px-2.5 py-0.5 ${myRole === r ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white hover:border-brand-500'}`}>{r}</button>)}
                    <span className="text-slate-400">· ไม่จำเป็นต้องมี Primary surgeon · เพิ่มรายชื่อ surgeon ได้ที่ Settings</span>
                  </div>
                  {!(op.surgeons || []).some(x => x.role === 'Primary' && x.surgeonId) && (
                    <Field label="Primary surgeon (ถ้าไม่อยู่ในรายชื่อ — optional)"><input className="inp" value={op.primarySurgeonText || ''} onChange={e => setOp({ primarySurgeonText: e.target.value })} placeholder="เช่น อ.xxx (staff)" /></Field>
                  )}
                </div>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Operative time (min)" error={err('opTime')} hint="skin-to-skin"><input type="number" className="inp" value={op.opTime ?? ''} onChange={e => setOp({ opTime: e.target.value })} /></Field>
              <Field label="Estimated blood loss (mL)" error={err('ebl')}><input type="number" className="inp" value={op.ebl ?? ''} onChange={e => setOp({ ebl: e.target.value })} /></Field>
              <Field label="Intraoperative transfusion"><YesNo value={op.transfusion} onChange={v => setOp({ transfusion: v })} /></Field>
              <Field label="Conversion to open" hint="สำหรับ MIS"><YesNo value={op.conversion} onChange={v => setOp({ conversion: v })} /></Field>
              <Field label="Drain insertion"><YesNo value={op.drain} onChange={v => setOp({ drain: v })} /></Field>
              <Field label="Wound class"><Select value={op.woundClass} onChange={v => setOp({ woundClass: v })} options={WOUND_CLASS} /></Field>
              <Field label="Pathology"><input className="inp" value={op.pathology || ''} onChange={e => setOp({ pathology: e.target.value })} /></Field>
              <Field label="Intraoperative complication" className="md:col-span-3" hint="เช่น bile duct injury, bowel injury, major bleeding — ถ้ามีผลต่อ postop course ให้เพิ่มเป็น complication ใน step 4 (timing = Intraoperative)"><input className="inp" value={op.intraopComplication || ''} onChange={e => setOp({ intraopComplication: e.target.value })} /></Field>
              <Field label="Op notes / difficulty" className="md:col-span-3"><textarea rows={3} className="inp" value={op.notes || ''} onChange={e => setOp({ notes: e.target.value })} /></Field>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="lbl !mb-0">Postoperative complications (1 แถว = 1 event)</span>
                  <button className="btn-ghost" onClick={() => setState(s => ({ ...s, cxs: [...s.cxs, { date: '', type: '', grade: '', treatment: '', timing: 'Postoperative ≤30 d', detail: '' }] }))}><Plus size={14} /> เพิ่ม complication</button>
                </div>
                {!cxs.length && <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">ไม่มี complication (uneventful) — กด “เพิ่ม complication” ถ้ามี</div>}
                <div className="space-y-3">
                  {cxs.map((c, i) => (
                    <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500"><span>Event #{i + 1} {c.id && <span className="font-mono">({c.id})</span>}</span><button className="text-rose-600" onClick={() => setState(s => ({ ...s, cxs: s.cxs.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></div>
                      <div className="grid gap-3 md:grid-cols-4">
                        <Field label="Date"><input type="date" className="inp" value={c.date || ''} onChange={e => setCx(i, { date: e.target.value })} /></Field>
                        <Field label="Cause *" error={err(`cx${i}t`)}><CauseSelect value={c.type} causes={getCauses(db)} onAdd={actions.addCause} onChange={v => setCx(i, v === 'Death' && !c.grade ? { type: v, grade: 'V' } : { type: v })} /></Field>
                        <Field label="Clavien-Dindo *" error={err(`cx${i}`)}><Select value={c.grade} onChange={v => setCx(i, { grade: v })} options={CD_GRADES.map(g => ({ value: g, label: `Grade ${g}` }))} /></Field>
                        <Field label="Timing"><Select value={c.timing} onChange={v => setCx(i, { timing: v })} options={EVENT_TIMING} /></Field>
                        {c.type === 'Death' && <p className="text-xs text-slate-600 md:col-span-4">Cause = Death → Clavien-Dindo Grade V และนับเป็น 30-day mortality อัตโนมัติ</p>}
                        {c.grade && <p className="flex gap-1 text-xs text-slate-500 md:col-span-4"><Info size={13} className="mt-0.5 shrink-0" />{CD_DESC[c.grade]}</p>}
                        <Field label="Detail" className="md:col-span-2"><input className="inp" value={c.detail || ''} onChange={e => setCx(i, { detail: e.target.value })} /></Field>
                        <Field label="Treatment / intervention" className="md:col-span-2"><input className="inp" value={c.treatment || ''} onChange={e => setCx(i, { treatment: e.target.value })} /></Field>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Reoperation (unplanned, ≤30 d)"><YesNo value={op.reoperation} onChange={v => setOp({ reoperation: v })} /></Field>
                <Field label="Readmission within 30 d"><YesNo value={op.readmission30d} onChange={v => setOp({ readmission30d: v })} /></Field>
                <Field label="30-day mortality"><YesNo value={op.mortality30d} onChange={v => setOp({ mortality30d: v })} /></Field>
                <Field label="Discharge date" error={err('dischargeDate')}><input type="date" className="inp" value={op.dischargeDate || ''} onChange={e => setOp({ dischargeDate: e.target.value })} /></Field>
                <Field label="Length of stay (days)" hint="คำนวณอัตโนมัติจาก discharge date"><input type="number" className="inp" value={op.los ?? ''} onChange={e => setOp({ los: e.target.value })} /></Field>
                <Field label="ICU admission"><YesNo value={op.icu} onChange={v => setOp({ icu: v })} /></Field>
                <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" checked={!!op.followUpComplete} onChange={e => setOp({ followUpComplete: e.target.checked })} /> ติดตามครบ 30 วันแล้ว (30-day follow-up complete)</label>
                <Field label="Lesson learned" className="md:col-span-3"><textarea rows={2} className="inp" value={op.lessonLearned || ''} onChange={e => setOp({ lessonLearned: e.target.value })} /></Field>
              </div>
            </div>
          )}
          {step === 4 && (
            <div className="space-y-5">
              <ModuleFields op={op} setOp={setOp} settings={db.settings} />
            </div>
          )}
          {step === 5 && isCancer && <OncologySection onc={onc} setOnc={setOnc} op={op} setOp={setOp} />}
          {step === 6 && isCancer && <FollowUpSection onc={onc} setOnc={setOnc} fu={fu} setFu={setFu} opDate={op.opDate} />}
          <div className="mt-6 flex justify-between border-t border-slate-100 pt-4">
            <button className="btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}><ChevronLeft size={15} /> ก่อนหน้า</button>
            {step < STEPS.length - 1 ? <button className="btn-primary" onClick={() => { validate(step); setStep(step + 1) }}>ถัดไป <ChevronRight size={15} /></button> : <button className="btn-primary" onClick={() => save(false)}><Check size={15} /> บันทึก</button>}
          </div>
        </Card>

        <aside className="space-y-4">
          <Card title="Summary">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Patient</dt><dd className="font-mono">{patient.hn || '—'}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Date</dt><dd>{op.opDate}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-slate-500">U/D</dt><dd className="text-right">{(op.comorbidities || []).length ? op.comorbidities.join(', ') : '—'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-slate-500">Operation</dt><dd className="text-right">{op.operationName || '—'}{(op.extraProcedures || []).filter(x => x.name?.trim()).map((x, i) => <div key={i} className="text-xs text-slate-500">+ {x.name}{x.role ? ` (${x.role})` : ''}</div>)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Complications</dt><dd>{cxs.length}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Highest CD</dt><dd><CDBadge grade={mx} /></dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Major (≥IIIa)</dt><dd>{mx && ['IIIa', 'IIIb', 'IVa', 'IVb', 'V'].includes(mx) ? 'Yes' : 'No'}</dd></div>
            </dl>
          </Card>
          <Completeness op={{ ...op }} />
          {existing?.importIssues?.length > 0 && <Card title="Import warnings"><ul className="list-disc space-y-1 pl-4 text-xs text-amber-700">{existing.importIssues.map(i => <li key={i}>{i}</li>)}</ul></Card>}
        </aside>
      </div>
    </div>
  )
}

// BMI fills in by itself as soon as weight and height are both plausible
export const bmiOf = (w, h) => (+w >= 2 && +w <= 400 && +h >= 40 && +h <= 250 ? +(w / (h / 100) ** 2).toFixed(1) : null)
function BmiCalc({ onCalc }) {
  const [w, setW] = useState(''), [h, setH] = useState('')
  const upd = (nw, nh) => { const b = bmiOf(nw, nh); if (b !== null) onCalc(b) }
  return (
    <div className="grid grid-cols-2 items-end gap-2 md:col-span-3 md:w-1/2">
      <Field label="Weight (kg)"><input type="number" inputMode="decimal" className="inp" value={w} onChange={e => { setW(e.target.value); upd(e.target.value, h) }} /></Field>
      <Field label="Height (cm)"><input type="number" inputMode="decimal" className="inp" value={h} onChange={e => { setH(e.target.value); upd(w, e.target.value) }} /></Field>
    </div>
  )
}

// additional procedures done in the same operation (one case, several procedures)
export function ExtraProcs({ list, onChange, myRole, listId = 'op-list' }) {
  const set = (i, p) => onChange(list.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <div className="md:col-span-3">
      {list.map((x, i) => (
        <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
          <Field label={`Additional procedure ${i + 1}`}><input className="inp" list={listId} value={x.name || ''} onChange={e => set(i, { name: e.target.value })} placeholder="เช่น Diverting loop ileostomy" /></Field>
          <Field label="Role"><Select className="!w-36" value={x.role || ''} onChange={v => set(i, { role: v })} options={SURGEON_ROLES} placeholder={`เหมือนเคส${myRole ? ` (${myRole})` : ''}`} /></Field>
          <button type="button" aria-label="ลบ procedure นี้" className="btn-ghost mb-0.5 text-rose-600" onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      <button type="button" className="btn-ghost text-sm" onClick={() => onChange([...list, { name: '', role: '' }])}><Plus size={14} /> เพิ่ม procedure ในการผ่าตัดเดียวกัน</button>
    </div>
  )
}
function Completeness({ op }) {
  const c = completeness(op)
  const labels = { opDate: 'Op date', subspecialty: 'Subspecialty', operationName: 'Operation', urgency: 'Urgency', approach: 'Approach', diagnosis: 'Diagnosis', sex: 'Sex', age: 'Age', asa: 'ASA', bmi: 'BMI', opTime: 'Op time', ebl: 'EBL', los: 'LOS' }
  return (
    <Card title="Data completeness">
      {c.missingReq.length ? <p className="mb-2 flex gap-1 text-xs text-rose-600"><AlertTriangle size={13} /> Required ที่ยังขาด: {c.missingReq.map(k => labels[k]).join(', ')}</p> : <p className="mb-2 flex gap-1 text-xs text-brand-700"><Check size={13} /> Required ครบ</p>}
      {c.missingRec.length > 0 && <p className="text-xs text-amber-600">แนะนำให้กรอก (สำหรับ research): {c.missingRec.map(k => labels[k]).join(', ')}</p>}
    </Card>
  )
}

function CauseSelect({ value, causes, onChange, onAdd }) {
  const [adding, setAdding] = useState(false), [txt, setTxt] = useState('')
  const opts = value && !causes.includes(value) ? [...causes, value] : causes
  if (adding) return (
    <div className="flex gap-1">
      <input autoFocus className="inp" placeholder="พิมพ์ cause ใหม่" value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && txt.trim()) { e.preventDefault(); onAdd(txt); onChange(txt.trim()); setAdding(false); setTxt('') } if (e.key === 'Escape') setAdding(false) }} />
      <button type="button" className="btn-primary !px-2" disabled={!txt.trim()} onClick={() => { onAdd(txt); onChange(txt.trim()); setAdding(false); setTxt('') }}>เพิ่ม</button>
      <button type="button" className="btn-ghost !px-2" onClick={() => setAdding(false)}>✕</button>
    </div>
  )
  return <Select value={value} onChange={v => v === '__new' ? setAdding(true) : onChange(v)} options={[...opts, { value: '__new', label: '➕ เพิ่ม cause ใหม่…' }]} />
}
