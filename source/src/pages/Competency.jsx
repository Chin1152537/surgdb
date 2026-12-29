import { useMemo, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useDB } from '../lib/store'
import { MONTHS, REFLECTION_CATEGORIES, SUBSPECIALTIES, matchCatalog } from '../lib/constants'
import { Card, Empty, Tip, Modal, Field, Select } from '../components/ui'

const TABS = ['Procedure targets', 'Learning curve', 'Reflection log']

export default function Competency() {
  const { derived, db, me, go } = useDB()
  const [tab, setTab] = useState(0)
  const mine = useMemo(() => derived.filter(o => (o.surgeons || []).some(s => s.surgeonId === me?.id)), [derived, me])
  const roleOf = o => (o.surgeons || []).find(s => s.surgeonId === me?.id)?.role

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Competency & Personal Log</h1><p className="text-sm text-slate-500">ของ {me?.name} — นับอัตโนมัติจาก registry ({mine.length} cases) ไม่ต้องอัปเดต manual อีก</p></div>
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t, i) => <button key={t} onClick={() => setTab(i)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === i ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>)}
      </div>
      {tab === 0 && <Targets mine={mine} roleOf={roleOf} />}
      {tab === 1 && <Curve mine={mine} roleOf={roleOf} />}
      {tab === 2 && <Reflections />}
    </div>
  )
}

function Targets({ mine, roleOf }) {
  const { db, go, role } = useDB()
  const [open, setOpen] = useState(null)
  const [editProc, setEditProc] = useState(null)
  const canManage = ['Surgeon', 'Subspecialty Admin', 'Department Admin'].includes(role)
  const newProc = (opName = '') => setEditProc({ id: null, group: 'Other', name: opName, target: 5, match: opName ? escapeRe(opName.toLowerCase()) : '', unit: '' })
  const groups = [...new Set(db.catalog.map(c => c.group))]
  const unmapped = mine.filter(o => !o.procedureIds.length)
  const rows = db.catalog.map(c => {
    // a case counts once per procedure; an additional procedure in the same operation counts with its own role
    const credit = o => { const cs = (o.procCredits || [{ ids: o.procedureIds, role: null }]).filter(x => x.ids.includes(c.id)); if (!cs.length) return null; const rs = cs.map(x => x.role || roleOf(o)); return rs.includes('Primary') ? 'Primary' : rs[0] }
    const a = mine.filter(o => credit(o))
    const s = a.filter(o => credit(o) === 'Primary').length, as = a.filter(o => credit(o) === 'Assistant').length
    return { ...c, s, as, total: a.length, ops: a }
  })
  const met = rows.filter(r => r.s >= r.target).length
  return (
    <>
      {canManage && <div className="flex justify-end"><button className="btn-primary" onClick={() => newProc()}><Plus size={15} /> เพิ่ม procedure ใหม่</button></div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4"><div className="lbl">Targets met</div><div className="tnum text-2xl font-bold text-brand-700">{met} / {rows.length}</div></div>
        <div className="card p-4"><div className="lbl">As primary surgeon</div><div className="tnum text-2xl font-bold">{mine.filter(o => roleOf(o) === 'Primary').length}</div></div>
        <div className="card p-4"><div className="lbl">As assistant</div><div className="tnum text-2xl font-bold">{mine.filter(o => roleOf(o) === 'Assistant').length}</div></div>
        <div className="card p-4"><div className="lbl">Unmapped cases</div><div className="tnum text-2xl font-bold text-amber-600">{unmapped.length}</div><div className="text-xs text-slate-500">ไม่ match catalog — แก้ keyword ใน Settings</div></div>
      </div>
      {groups.map(g => (
        <Card key={g} title={g} pad={false}>
          <table className="w-full">
            <thead className="bg-slate-50"><tr><th className="th">Procedure</th><th className="th text-right">Surgeon</th><th className="th text-right">Assist</th><th className="th text-right">Total</th><th className="th text-right">Target (solo)</th><th className="th w-1/3">Progress</th><th className="th">Status</th>{canManage && <th className="th"></th>}</tr></thead>
            <tbody>{rows.filter(r => r.group === g).map(r => {
              const pct = Math.min(100, (r.s / r.target) * 100)
              return (
                <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(r)}>
                  <td className="td font-medium">{r.name}</td><td className="td tnum text-right">{r.s}</td><td className="td tnum text-right">{r.as}</td><td className="td tnum text-right">{r.total}</td><td className="td tnum text-right">{r.target}</td>
                  <td className="td"><div className="h-2 rounded bg-slate-100"><div className={`h-2 rounded ${pct >= 100 ? 'bg-brand-500' : pct >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${pct}%` }} /></div></td>
                  <td className="td text-xs">{pct >= 100 ? <span className="chip bg-brand-50 text-brand-700">Met</span> : pct >= 50 ? <span className="chip bg-amber-50 text-amber-700">≥50%</span> : <span className="chip bg-rose-50 text-rose-700">&lt;50%</span>}</td>
                  {canManage && <td className="td" onClick={e => e.stopPropagation()}><button title="แก้ไข procedure" className="rounded p-1 hover:bg-slate-100" onClick={() => setEditProc({ ...r, unit: r.unit || '' })}><Pencil size={14} /></button></td>}
                </tr>)
            })}</tbody>
          </table>
        </Card>
      ))}
      {unmapped.length > 0 && <Card title={`Unmapped operations (${unmapped.length})`} subtitle={canManage ? 'คลิกชื่อเพื่อสร้าง procedure ใหม่จาก operation นั้น (หรือแก้ keyword ของ procedure เดิมด้วยปุ่มดินสอ)' : 'ชื่อ operation ที่ยังไม่เข้ากลุ่มใด'}>
        <div className="flex flex-wrap gap-1.5">{[...new Set(unmapped.map(o => o.operationName))].map(n => canManage ? <button key={n} onClick={() => newProc(n)} className="chip bg-slate-100 text-slate-700 hover:bg-brand-50 hover:text-brand-700"><Plus size={11} className="mr-0.5" />{n}</button> : <span key={n} className="chip bg-slate-100 text-slate-700">{n}</span>)}</div>
      </Card>}
      {editProc && <ProcModal proc={editProc} groups={groups} onClose={() => setEditProc(null)} />}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name} wide>
        {open && <table className="w-full"><tbody>{open.ops.map(o => <tr key={o.id} className="cursor-pointer hover:bg-slate-50" onClick={() => go(`edit/${o.id}`)}><td className="td tnum">{o.opDate}</td><td className="td">{o.operationName}</td><td className="td text-xs">{roleOf(o)}</td><td className="td text-xs">{o.approach}</td></tr>)}</tbody></table>}
      </Modal>
    </>
  )
}

function Curve({ mine, roleOf }) {
  const { db, actions } = useDB()
  const data = useMemo(() => {
    const months = [...new Set(mine.map(o => o.ym).filter(Boolean))].sort()
    if (!months.length) return []
    // fill gaps
    const [y0, m0] = months[0].split('-').map(Number), [y1, m1] = months[months.length - 1].split('-').map(Number)
    const all = []; for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, m = 1) : m++) all.push(`${y}-${String(m).padStart(2, '0')}`)
    let cT = 0, cS = 0, cA = 0, cL = 0, scores = []
    return all.map(k => {
      const a = mine.filter(o => o.ym === k)
      const s = a.filter(o => roleOf(o) === 'Primary').length, as = a.filter(o => roleOf(o) === 'Assistant').length, l = a.filter(o => ['Laparoscopic', 'Robotic'].includes(o.approach)).length
      cT += a.length; cS += s; cA += as; cL += l
      const sc = db.selfScores[k]?.score; if (typeof sc === 'number') scores.push(sc)
      return { k, label: `${MONTHS[+k.slice(5) - 1]} ${k.slice(2, 4)}`, n: a.length, s, cT, cS, cA, lapPct: a.length ? +(100 * l / a.length).toFixed(0) : null, cLapPct: cT ? +(100 * cL / cT).toFixed(0) : null, score: sc ?? null, avgScore: scores.length ? +(scores.reduce((x, y) => x + y, 0) / scores.length).toFixed(2) : null, note: db.selfScores[k]?.note || '' }
    })
  }, [mine, db.selfScores])
  if (!data.length) return <Card><Empty>ยังไม่มี case</Empty></Card>
  return (
    <>
      <Card title="Cumulative case progression" subtitle="แท่ง = cases/เดือน · เส้น = cumulative (ซ้าย) และ self-score (ขวา, 1–5)">
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={data} margin={{ left: -10, right: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis yAxisId="l" tick={{ fontSize: 11 }} /><YAxis yAxisId="r" orientation="right" domain={[1, 5]} tick={{ fontSize: 11 }} />
            <Tooltip {...Tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar yAxisId="l" dataKey="n" name="Cases / month" fill="#a7d8c6" />
            <Line yAxisId="l" dataKey="cT" name="Cumulative total" stroke="#0e8a6b" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line yAxisId="l" dataKey="cS" name="Cumulative as surgeon" stroke="#334155" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line yAxisId="r" dataKey="score" name="Self-score" stroke="#e0a100" strokeWidth={2} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>
      <Card title="Monthly table" subtitle="Self-score และ notes แก้ไขได้ในตาราง (กรอกเอง)" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[900px]">
          <thead className="bg-slate-50"><tr><th className="th">Month</th><th className="th text-right">Cases</th><th className="th text-right">As surgeon</th><th className="th text-right">Cumul. total</th><th className="th text-right">Cumul. surgeon</th><th className="th text-right">Cumul. assist</th><th className="th text-right">Lap % (month)</th><th className="th text-right">Cumul. lap %</th><th className="th">Self-score</th><th className="th text-right">Avg score</th><th className="th">Notes</th></tr></thead>
          <tbody>{data.map(r => (
            <tr key={r.k}><td className="td whitespace-nowrap">{r.label}</td><td className="td tnum text-right">{r.n}</td><td className="td tnum text-right">{r.s}</td><td className="td tnum text-right">{r.cT}</td><td className="td tnum text-right">{r.cS}</td><td className="td tnum text-right">{r.cA}</td><td className="td tnum text-right">{r.lapPct ?? '–'}</td><td className="td tnum text-right">{r.cLapPct}</td>
              <td className="td"><input type="number" step="0.1" min="1" max="5" className="inp !w-20 !py-1" defaultValue={r.score ?? ''} onBlur={e => { const v = e.target.value === '' ? null : +e.target.value; if (v !== r.score) actions.setSelfScore(r.k, v, r.note) }} /></td>
              <td className="td tnum text-right">{r.avgScore ?? '–'}</td>
              <td className="td"><input className="inp !py-1" defaultValue={r.note} onBlur={e => { if (e.target.value !== r.note) actions.setSelfScore(r.k, r.score, e.target.value) }} /></td></tr>))}</tbody>
        </table></div>
      </Card>
    </>
  )
}

function Reflections() {
  const { db, actions } = useDB()
  const [edit, setEdit] = useState(null)
  const list = [...db.reflections].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  return (
    <>
      <div className="flex justify-end"><button className="btn-primary" onClick={() => setEdit({ date: new Date().toISOString().slice(0, 10), operation: '', wentWell: '', improve: '', lesson: '', feedback: '', category: '', followUp: false })}><Plus size={15} /> เพิ่ม reflection</button></div>
      {!list.length && <Card><Empty>ยังไม่มี reflection</Empty></Card>}
      <div className="grid gap-3 lg:grid-cols-2">
        {list.map(r => (
          <Card key={r.id} title={r.operation} subtitle={`${r.date || ''} · ${r.category || ''}${r.followUp ? ' · ต้อง follow-up' : ''}`} right={<div className="flex gap-1"><button className="rounded p-1 hover:bg-slate-100" onClick={() => setEdit(r)}><Pencil size={14} /></button><button className="rounded p-1 text-rose-600 hover:bg-rose-50" onClick={() => confirm('ลบ reflection นี้?') && actions.deleteReflection(r.id)}><Trash2 size={14} /></button></div>}>
            <dl className="space-y-2 text-sm">
              {r.wentWell && <div><dt className="text-xs font-semibold text-brand-700">What went well</dt><dd>{r.wentWell}</dd></div>}
              {r.improve && <div><dt className="text-xs font-semibold text-amber-700">What to improve</dt><dd>{r.improve}</dd></div>}
              {r.lesson && <div><dt className="text-xs font-semibold text-slate-600">Lesson / action plan</dt><dd>{r.lesson}</dd></div>}
              {r.feedback && <div><dt className="text-xs font-semibold text-slate-600">Supervisor feedback</dt><dd>{r.feedback}</dd></div>}
            </dl>
          </Card>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'แก้ไข reflection' : 'Reflection ใหม่'} wide>
        {edit && <div className="grid gap-3 md:grid-cols-2">
          <Field label="Date"><input type="date" className="inp" value={edit.date || ''} onChange={e => setEdit({ ...edit, date: e.target.value })} /></Field>
          <Field label="Category"><Select value={edit.category} onChange={v => setEdit({ ...edit, category: v })} options={REFLECTION_CATEGORIES} /></Field>
          <Field label="Operation" className="md:col-span-2"><input className="inp" value={edit.operation} onChange={e => setEdit({ ...edit, operation: e.target.value })} /></Field>
          {[['wentWell', 'What went well'], ['improve', 'What to improve'], ['lesson', 'Lesson / action plan'], ['feedback', 'Supervisor feedback']].map(([k, l]) => <Field key={k} label={l}><textarea rows={3} className="inp" value={edit[k]} onChange={e => setEdit({ ...edit, [k]: e.target.value })} /></Field>)}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.followUp} onChange={e => setEdit({ ...edit, followUp: e.target.checked })} /> ต้อง follow-up</label>
          <div className="flex justify-end gap-2 md:col-span-2"><button className="btn-ghost" onClick={() => setEdit(null)}>ยกเลิก</button><button className="btn-primary" disabled={!edit.operation} onClick={() => { actions.saveReflection(edit); setEdit(null) }}>บันทึก</button></div>
        </div>}
      </Modal>
    </>
  )
}

const escapeRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')

function ProcModal({ proc, groups, onClose }) {
  const { db, actions, derived, me } = useDB()
  const [p, setP] = useState(proc)
  const [newGroup, setNewGroup] = useState(false)
  const isNew = !p.id
  let reErr = ''
  try { if (p.match) new RegExp(p.match, 'i') } catch { reErr = 'keyword/regex ไม่ถูกต้อง' }
  const test = { ...p, id: '__test', unit: p.unit || undefined }
  const hits = !reErr && p.match ? derived.filter(o => matchCatalog(o, [test]).length && (o.surgeons || []).some(s => s.surgeonId === me?.id)) : []
  const dupName = db.catalog.some(c => c.id !== p.id && c.name.trim().toLowerCase() === p.name.trim().toLowerCase())
  const save = () => {
    const clean = { ...p, name: p.name.trim(), group: p.group.trim() || 'Other', target: +p.target || 0, unit: p.unit || undefined }
    const cat = isNew ? [...db.catalog, { ...clean, id: `c${Date.now()}` }] : db.catalog.map(c => c.id === p.id ? { ...c, ...clean } : c)
    // keep groups together in display order
    const order = [...new Set(cat.map(c => c.group))]
    actions.setCatalog(order.flatMap(g => cat.filter(c => c.group === g)))
    onClose()
  }
  const del = () => { if (confirm(`ลบ "${p.name}" ออกจาก catalog? (ข้อมูล operation ไม่ถูกลบ)`)) { actions.setCatalog(db.catalog.filter(c => c.id !== p.id)); onClose() } }
  return (
    <Modal open onClose={onClose} title={isNew ? 'เพิ่ม procedure ใหม่' : `แก้ไข: ${proc.name}`} wide>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="ชื่อ procedure *" error={dupName ? 'มีชื่อนี้อยู่แล้ว' : ''}><input className="inp" value={p.name} autoFocus onChange={e => setP({ ...p, name: e.target.value, ...(isNew && (!p.match || p.match === escapeRe(p.name.toLowerCase())) ? { match: escapeRe(e.target.value.toLowerCase()) } : {}) })} placeholder="เช่น Laparoscopic Heller myotomy" /></Field>
        <Field label="กลุ่ม">
          {newGroup ? <input className="inp" autoFocus value={p.group} onChange={e => setP({ ...p, group: e.target.value })} placeholder="ชื่อกลุ่มใหม่" />
            : <Select value={p.group} onChange={v => v === '__new' ? (setNewGroup(true), setP({ ...p, group: '' })) : setP({ ...p, group: v })} options={[...groups.map(g => ({ value: g, label: g })), { value: '__new', label: '+ สร้างกลุ่มใหม่…' }]} />}
        </Field>
        <Field label="Target (solo, as surgeon)"><input type="number" min="0" className="inp" value={p.target} onChange={e => setP({ ...p, target: e.target.value })} /></Field>
        <Field label="นับเฉพาะ subspecialty"><Select value={p.unit} onChange={v => setP({ ...p, unit: v })} options={SUBSPECIALTIES} placeholder="ทุก unit" /></Field>
        <Field label="Keywords ที่ใช้จับชื่อ operation" className="md:col-span-2" error={reErr} hint="ไม่สนตัวพิมพ์เล็ก/ใหญ่ · ใช้ | คั่นหลายคำ เช่น  heller|myotomy  · ระบบจะนับ operation เก่าและใหม่ที่ชื่อตรงให้อัตโนมัติ">
          <input className="inp font-mono text-xs" value={p.match} onChange={e => setP({ ...p, match: e.target.value })} />
        </Field>
        <Field label="ยกเว้นถ้าชื่อมีคำว่า (optional)" className="md:col-span-2"><input className="inp font-mono text-xs" value={p.not || ''} onChange={e => setP({ ...p, not: e.target.value })} placeholder="เช่น laparoscopic" /></Field>
      </div>
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="text-sm font-semibold">Preview: ตรงกับ {hits.length} case ของคุณ <span className="font-normal text-slate-500">(surgeon {hits.filter(o => o.surgeons.find(s => s.surgeonId === me?.id)?.role === 'Primary').length} · assist {hits.filter(o => o.surgeons.find(s => s.surgeonId === me?.id)?.role === 'Assistant').length})</span></div>
        {hits.length > 0 && <ul className="mt-1 max-h-36 overflow-y-auto text-xs text-slate-600">{hits.slice(0, 50).map(o => <li key={o.id}>{o.opDate} · {o.operationName}</li>)}</ul>}
        {!p.match && <p className="mt-1 text-xs text-amber-600">ยังไม่มี keyword — procedure จะนับได้ 0 จนกว่าจะใส่ keyword</p>}
      </div>
      <div className="mt-4 flex justify-between">
        <div>{!isNew && <button className="btn-danger" onClick={del}><Trash2 size={14} /> ลบออกจาก catalog</button>}</div>
        <div className="flex gap-2"><button className="btn-ghost" onClick={onClose}>ยกเลิก</button><button className="btn-primary" disabled={!p.name.trim() || dupName || !!reErr} onClick={save}>{isNew ? 'เพิ่ม' : 'บันทึก'}</button></div>
      </div>
    </Modal>
  )
}
