import { useMemo, useState } from 'react'
import { Plus, Trash2, Archive, Clock, Pencil, ToggleLeft, ToggleRight } from 'lucide-react'
import { useDB } from '../lib/store'
import { Card } from './ui'
import { MODULES, modulesFor, dueFollowUps, NOT_ASSESSED } from '../lib/modules'

const TYPES = [['yn', 'ใช่ / ไม่ใช่'], ['number', 'ตัวเลข'], ['select', 'ตัวเลือก'], ['text', 'ข้อความ'], ['date', 'วันที่']]
const slug = s => 'af_' + s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28)

export default function ProcFieldsSettings() {
  const { db, actions, go } = useDB()
  const s = db.settings, off = s.procModules || {}
  const counts = useMemo(() => Object.fromEntries(MODULES.map(m => [m.id, db.operations.filter(o => modulesFor(o, { ...s, procModules: {} }).some(x => x.id === m.id)).length])), [db.operations])
  const filled = useMemo(() => Object.fromEntries(MODULES.map(m => [m.id, db.operations.filter(o => Object.keys(o.mod?.[m.id] || {}).length).length])), [db.operations])
  const due = useMemo(() => dueFollowUps(db), [db])
  const skip = items => actions.mutate(d => { for (const x of items) { const o = d.operations.find(y => y.id === x.op.id); if (!o) continue; if (x.mid) o.mod = { ...(o.mod || {}), [x.mid]: { ...(o.mod?.[x.mid] || {}), [x.key]: NOT_ASSESSED } }; else o.addon = { ...(o.addon || {}), [x.aid]: NOT_ASSESSED } } }, `Follow-up marked not assessed: ${items.length} item(s)`)
  const used = id => db.operations.some(o => o.addon && o.addon[id] !== undefined)
  const blank = { label: '', type: 'yn', unit: '', options: '', min: '', max: '', scope: 'module', module: MODULES[0].id, keyword: '', due: '' }
  const [f, setF] = useState(blank), [edit, setEdit] = useState(null), [err, setErr] = useState('')
  const list = s.addonFields || []
  const save = () => {
    setErr('')
    if (!f.label.trim()) return setErr('ใส่ชื่อ field')
    if (f.type === 'select' && f.options.split(/[,\n]/).filter(x => x.trim()).length < 2) return setErr('ตัวเลือกอย่างน้อย 2 ตัว (คั่นด้วย ,)')
    if (f.scope === 'keyword' && !f.keyword.trim()) return setErr('ใส่คำในชื่อหัตถการ')
    const rec = { label: f.label.trim(), type: f.type, unit: f.unit.trim(), options: f.type === 'select' ? f.options.split(/[,\n]/).map(x => x.trim()).filter(Boolean) : undefined, min: f.min === '' ? undefined : +f.min, max: f.max === '' ? undefined : +f.max, scope: f.scope, module: f.module, keyword: f.keyword.trim(), due: f.due === '' ? undefined : +f.due }
    if (edit) actions.setSettings({ addonFields: list.map(x => (x.id === edit ? { ...x, ...rec, type: used(x.id) ? x.type : rec.type } : x)) })
    else { let id = slug(rec.label); while (list.some(x => x.id === id)) id += '_2'; actions.setSettings({ addonFields: [...list, { id, var: id.replace(/^af_/, 'addon_'), created: new Date().toISOString(), ...rec }] }) }
    setF(blank); setEdit(null)
  }
  const scopeText = x => x.scope === 'all' ? 'ทุกเคส' : x.scope === 'module' ? `module ${MODULES.find(m => m.id === x.module)?.name}` : `หัตถการที่มีคำว่า “${x.keyword}”`
  return (
    <div className="space-y-4">
      {due.length > 0 && <Card title={<span className="flex items-center gap-2"><Clock size={16} className="text-sky-600" /> ครบกำหนดติดตามผล ({due.length})</span>} subtitle="ตัวแปรที่มีช่วงเวลาติดตาม (เช่น chronic pain 3 เดือน) และยังไม่ได้กรอก">
        <ul className="divide-y divide-slate-100 text-sm">{due.slice(0, 30).map((x, i) => <li key={i} className="flex items-center gap-2 py-1.5"><span className="font-mono text-xs text-slate-500">{x.op.id}</span><span className="text-xs text-slate-500">{x.op.opDate}</span><span className="flex-1">{x.label}</span><button className="text-xs text-brand-700 underline" onClick={() => go(`edit/${x.op.id}`)}>กรอก</button><button className="text-xs text-slate-400 underline" onClick={() => skip([x])}>ไม่ได้ติดตาม</button></li>)}</ul>
        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">{due.length > 30 && <span>แสดง 30 จาก {due.length}</span>}<button className="ml-auto underline" onClick={() => confirm(`ทำเครื่องหมาย “ไม่ได้ติดตาม” ทั้ง ${due.length} รายการ? (เช่น เคสเก่าที่ import มาก่อนมี module) — กรอกค่าจริงทับได้ภายหลัง`) && skip(due)}>ข้ามทั้งหมด (เคสเก่า)</button></div>
      </Card>}
      <Card title="Module เฉพาะหัตถการ (มาตรฐาน)" subtitle="ขึ้นเองในขั้น “เฉพาะหัตถการ” ของแบบฟอร์ม เมื่อชื่อหัตถการตรงกัน · ปิด module ที่ไม่ใช้ได้ · ข้อมูลเดิมไม่หาย">
        <div className="divide-y divide-slate-100">{MODULES.map(m => <div key={m.id} className="flex items-center gap-3 py-2">
          <span className="text-lg">{m.icon}</span>
          <div className="flex-1"><div className="font-medium">{m.name} <span className="text-xs font-normal text-slate-500">· {m.fields.length} ตัวแปร ({m.fields.filter(x => x.core).length} หลัก)</span></div><div className="text-xs text-slate-500">เคสที่เข้าเกณฑ์ {counts[m.id]} · กรอกแล้ว {filled[m.id]} · {m.ref}</div></div>
          <button onClick={() => actions.setSettings({ procModules: { ...off, [m.id]: off[m.id] === false } })} className={off[m.id] === false ? 'text-slate-400' : 'text-brand-600'}>{off[m.id] === false ? <ToggleLeft size={30} /> : <ToggleRight size={30} />}</button>
        </div>)}</div>
      </Card>
      <Card title="Add-on fields ของคุณ" subtitle="ตัวแปรเฉพาะ research question — กำหนดชนิดข้อมูล/หน่วยไว้ก่อน เพื่อให้ข้อมูลสม่ำเสมอ · export พร้อม data dictionary · sync ไปทุกเครื่อง">
        {list.filter(x => !x.archived).length > 0 && <div className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">{list.filter(x => !x.archived).map(x => <div key={x.id} className="flex items-center gap-2 px-3 py-2 text-sm">
          <div className="flex-1"><b>{x.label}</b>{x.unit && ` (${x.unit})`} <span className="text-xs text-slate-500">· {TYPES.find(t => t[0] === x.type)?.[1]}{x.options ? `: ${x.options.join(' / ')}` : ''} · ใช้กับ {scopeText(x)}{x.due ? ` · ติดตาม ${x.due} วัน` : ''} · <span className="font-mono">{x.var}</span></span></div>
          <button className="text-slate-400 hover:text-brand-700" onClick={() => { setEdit(x.id); setF({ ...blank, ...x, options: (x.options || []).join(', '), min: x.min ?? '', max: x.max ?? '', due: x.due ?? '', unit: x.unit || '', keyword: x.keyword || '' }) }}><Pencil size={14} /></button>
          {used(x.id) ? <button title="เลิกใช้ (ข้อมูลเดิมยังอยู่)" className="text-slate-400 hover:text-amber-600" onClick={() => actions.setSettings({ addonFields: list.map(y => (y.id === x.id ? { ...y, archived: true } : y)) })}><Archive size={14} /></button>
            : <button title="ลบ" className="text-slate-400 hover:text-rose-600" onClick={() => actions.setSettings({ addonFields: list.filter(y => y.id !== x.id) })}><Trash2 size={14} /></button>}
        </div>)}</div>}
        <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
          <label className="block sm:col-span-2"><span className="lbl">{edit ? 'แก้ไข field' : 'สร้าง field ใหม่'}</span><input className="inp" placeholder="เช่น Time to first flatus, ICG used, Pain NRS 6h" value={f.label} onChange={e => setF({ ...f, label: e.target.value })} /></label>
          <label className="block"><span className="lbl">ชนิดข้อมูล</span><select className="inp" value={f.type} disabled={!!edit && used(edit)} onChange={e => setF({ ...f, type: e.target.value })}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{edit && used(edit) && <span className="text-[11px] text-slate-400">มีข้อมูลแล้ว — เปลี่ยนชนิดไม่ได้</span>}</label>
          {f.type === 'number' && <div className="grid grid-cols-3 gap-2"><label><span className="lbl">หน่วย</span><input className="inp" value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })} placeholder="h, mL" /></label><label><span className="lbl">min</span><input type="number" className="inp" value={f.min} onChange={e => setF({ ...f, min: e.target.value })} /></label><label><span className="lbl">max</span><input type="number" className="inp" value={f.max} onChange={e => setF({ ...f, max: e.target.value })} /></label></div>}
          {f.type === 'select' && <label className="block"><span className="lbl">ตัวเลือก (คั่นด้วย ,)</span><input className="inp" value={f.options} onChange={e => setF({ ...f, options: e.target.value })} placeholder="Mild, Moderate, Severe" /></label>}
          <label className="block"><span className="lbl">ใช้กับ</span><select className="inp" value={f.scope} onChange={e => setF({ ...f, scope: e.target.value })}><option value="module">หัตถการใน module…</option><option value="keyword">ชื่อหัตถการที่มีคำว่า…</option><option value="all">ทุกเคส</option></select></label>
          {f.scope === 'module' && <label className="block"><span className="lbl">Module</span><select className="inp" value={f.module} onChange={e => setF({ ...f, module: e.target.value })}>{MODULES.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
          {f.scope === 'keyword' && <label className="block"><span className="lbl">คำในชื่อหัตถการ</span><input className="inp" value={f.keyword} onChange={e => setF({ ...f, keyword: e.target.value })} placeholder="เช่น whipple" /></label>}
          <label className="block"><span className="lbl">ติดตามหลังผ่าตัด (วัน, ไม่บังคับ)</span><input type="number" className="inp" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} placeholder="เช่น 30, 90" /></label>
          {err && <p className="text-sm text-rose-600 sm:col-span-2">{err}</p>}
          <div className="flex gap-2 sm:col-span-2"><button className="btn-primary" onClick={save}><Plus size={14} /> {edit ? 'บันทึกการแก้ไข' : 'เพิ่ม field'}</button>{edit && <button className="btn-ghost" onClick={() => { setEdit(null); setF(blank) }}>ยกเลิก</button>}</div>
        </div>
      </Card>
    </div>
  )
}
