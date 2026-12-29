import { useMemo, useState } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'
import { Ribbon, AlertTriangle, CalendarClock, Flag, Pencil, Info } from 'lucide-react'
import { useDB } from '../lib/store'
import { describe, fmt, rate } from '../lib/stats'
import { CANCER_TYPES, oncDerived, kaplanMeier, ENDPOINT_DEFS, isCancerSuspect, isCancerSuggestion, guessCancerType } from '../lib/oncology'
import { Card, Kpi, Select, Modal, Empty, Tip, PALETTE } from '../components/ui'
import { FollowUpSection } from '../components/OncFields'

const MO = 30.4375
const rp = r => (r.den ? `${r.num}/${r.den} (${fmt(r.pct)}%)` : '–')
const stageGroup = s => (!s ? null : s.startsWith('IV') ? 'IV' : s.startsWith('III') ? 'III' : s.startsWith('II') ? 'II' : s.startsWith('I') ? 'I' : s === '0' ? '0' : null)

export default function Oncology() {
  const { derived, db, go, actions } = useDB()
  const [ct, setCt] = useState(''), [yr, setYr] = useState('')
  const [ep, setEp] = useState('OS'), [strat, setStrat] = useState('')
  const [fuEdit, setFuEdit] = useState(null)
  const ptById = useMemo(() => Object.fromEntries(db.patients.map(p => [p.id, p])), [db.patients])

  const all = useMemo(() => derived.filter(o => o.onc?.isCancer).map(o => ({ ...o, od: oncDerived(o, ptById[o.patientId]) })), [derived, ptById])
  const years = [...new Set(all.map(o => o.year))].sort()
  const ops = all.filter(o => (!ct || o.onc.cancerType === ct) && (!yr || o.year === +yr))
  const idx = ops.filter(o => o.od.index)
  const suspects = derived.filter(isCancerSuggestion)
  const dismissed = derived.filter(o => o.onc?.notCancer && !o.onc?.isCancer)
  const [showDis, setShowDis] = useState(false)
  const setNotCancer = (id, v) => actions.mutate(d => { const x = d.operations.find(y => y.id === id); x.onc = { ...(x.onc || {}), notCancer: v } }, `${v ? 'dismiss' : 'restore'} cancer suggestion ${id}`)

  const known = (arr, k) => arr.filter(o => o.od[k] !== null)
  const r0 = rate(ops.filter(o => o.od.r0 === 1).length, known(ops, 'r0').length)
  const lny = describe(ops.map(o => o.onc.ln_total))
  const lnr = describe(ops.map(o => o.od.lnr))
  const m90 = rate(ops.filter(o => o.od.mort90 === 1).length, known(ops, 'mort90').length)
  const m30 = rate(ops.filter(o => o.death).length, ops.length)
  const cx = rate(ops.filter(o => o.anyCx).length, ops.length), mcx = rate(ops.filter(o => o.majorCx).length, ops.length)
  const rec = rate(idx.filter(o => o.od.anyRec === 1).length, known(idx, 'anyRec').length)
  const lrec = rate(idx.filter(o => o.od.localRec === 1).length, known(idx, 'localRec').length)
  const drec = rate(idx.filter(o => o.od.distantRec === 1).length, known(idx, 'distantRec').length)
  // median follow-up — reverse Kaplan–Meier (Schemper & Smith 1996)
  const revKM = kaplanMeier(idx.map(o => o.od.os.time === null ? { time: null } : { time: o.od.os.time, event: 1 - o.od.os.event }))

  // KM
  const key = ep.toLowerCase()
  const groups = useMemo(() => {
    const g = new Map()
    const label = o => strat === 'type' ? o.onc.cancerType : strat === 'stage' ? (stageGroup(o.onc.stage) ? `Stage ${stageGroup(o.onc.stage)}` : null) : strat === 'r' ? (['R0', 'R1', 'R2'].includes(o.onc.r_status) ? o.onc.r_status : null) : 'All'
    for (const o of idx) { const l = label(o); if (!l) continue; if (!g.has(l)) g.set(l, []); g.get(l).push(o.od[key]) }
    return [...g.entries()].sort().map(([l, items], i) => ({ l, km: kaplanMeier(items), color: PALETTE[i % PALETTE.length], excluded: items.filter(x => x.time === null).length }))
  }, [idx, key, strat])
  const totalExcluded = idx.length - groups.reduce((a, g) => a + g.km.n, 0)
  const marks = [0, 12, 24, 36, 48, 60]

  const fuDue = idx.filter(o => { const fu = ptById[o.patientId]?.fu || {}; if (fu.vital === 'Dead') return false; if (!fu.last_fu_date) return true; return (Date.now() - new Date(fu.last_fu_date)) / 864e5 > 183 })
  const byType = CANCER_TYPES.map(t => { const a = ops.filter(o => o.onc.cancerType === t); const ai = a.filter(o => o.od.index); const os = kaplanMeier(ai.map(o => o.od.os)); return { t, n: a.length, r0: rate(a.filter(o => o.od.r0 === 1).length, known(a, 'r0').length), lny: describe(a.map(o => o.onc.ln_total)), m90: rate(a.filter(o => o.od.mort90 === 1).length, known(a, 'mort90').length), rec: rate(ai.filter(o => o.od.anyRec === 1).length, known(ai, 'anyRec').length), os3: os.n && (os.maxT >= 3 * 365.25 || os.at(3 * 365.25) === 0) ? os.at(3 * 365.25) : null, osN: os.n } }).filter(x => x.n)

  return (
    <div className="space-y-4">
      <div><h1 className="flex items-center gap-2 text-2xl font-bold"><Ribbon className="text-violet-600" /> Oncological Outcomes</h1>
        <p className="text-sm text-slate-500">{all.length} cancer operations ({all.filter(o => o.od.index).length} index) · rates แสดง n/denominator โดย denominator = เฉพาะ case ที่ทราบผล (ไม่นับ missing/unknown เป็น “ไม่เกิด”)</p></div>

      {suspects.length > 0 && (
        <Card title={<span className="flex items-center gap-2 text-violet-700"><Flag size={16} /> พบ {suspects.length} operation ที่ diagnosis/pathology ดูเหมือนมะเร็ง แต่ยังไม่ได้ติ๊ก Cancer case</span>} subtitle="ระบบไม่ flag ให้อัตโนมัติ — ตรวจรายการแล้วกด Flag ทีละเคส หรือ Flag ทั้งหมด (ระบบเดา cancer type จาก diagnosis — แก้ได้ภายหลัง)" pad={false}
          right={<button className="btn bg-violet-600 !py-1 text-xs text-white hover:bg-violet-700" onClick={() => { if (confirm(`Flag ทั้ง ${suspects.length} operation เป็น cancer case? (episode = Index, cancer type ตามที่ระบบเดา)`)) actions.mutate(d => { for (const o of suspects) { const x = d.operations.find(y => y.id === o.id); x.onc = { ...(x.onc || {}), isCancer: true, cancerType: guessCancerType(o), episode: x.onc?.episode || 'Index (primary) operation' } } }, `bulk flag ${suspects.length} cancer cases`) }}><Flag size={13} /> Flag ทั้งหมด ({suspects.length})</button>}>
          <div className="max-h-64 overflow-y-auto"><table className="w-full"><tbody>{suspects.map(o => (
            <tr key={o.id}><td className="td tnum whitespace-nowrap text-xs">{o.opDate}</td><td className="td"><div className="text-sm">{o.diagnosis}</div><div className="text-xs text-slate-500">{o.operationName} · {o.pathology}</div></td>
              <td className="td text-xs text-violet-700">{guessCancerType(o)}?</td>
              <td className="td whitespace-nowrap"><button className="btn-ghost !py-1 text-xs" onClick={() => { actions.mutate(d => { const x = d.operations.find(y => y.id === o.id); x.onc = { ...(x.onc || {}), isCancer: true, cancerType: guessCancerType(o), episode: x.onc?.episode || 'Index (primary) operation' } }, `flag cancer ${o.id}`); go(`edit/${o.id}`) }}><Flag size={13} /> Flag & กรอกข้อมูล</button> <button className="btn-ghost !py-1 text-xs text-slate-500" onClick={() => setNotCancer(o.id, true)}>ไม่ใช่ cancer</button></td></tr>))}</tbody></table></div>
        </Card>
      )}

      {dismissed.length > 0 && <div className="text-xs text-slate-500">
        <button className="underline" onClick={() => setShowDis(!showDis)}>{showDis ? 'ซ่อน' : 'แสดง'}รายการที่ระบุว่า “ไม่ใช่ cancer” ({dismissed.length})</button>
        {showDis && <ul className="mt-1 space-y-1">{dismissed.map(o => <li key={o.id} className="flex flex-wrap items-center gap-2"><span>{o.opDate} · {o.diagnosis} · {o.operationName}</span><button className="btn-ghost !py-0.5 text-xs" onClick={() => setNotCancer(o.id, false)}>คืนเข้ารายการแนะนำ</button></li>)}</ul>}
      </div>}
      <div className="card flex flex-wrap gap-2 p-3">
        <Select className="!w-60" value={ct} onChange={setCt} options={CANCER_TYPES} placeholder="ทุก cancer type" />
        <Select className="!w-28" value={yr} onChange={setYr} options={years.map(String)} placeholder="ทุกปี" />
      </div>

      {!all.length ? <Card><Empty>ยังไม่มี cancer case — ติ๊ก “Cancer case” ใน New Operation (step 2) หรือ Flag จากรายการด้านบน</Empty></Card> : <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          <Kpi label="Cancer operations" value={ops.length} sub={`${idx.length} index · ${new Set(ops.map(o => o.patientId)).size} patients`} />
          <Kpi label="R0 resection" value={r0.den ? `${fmt(r0.pct)}%` : '–'} sub={rp(r0)} tone="good" />
          <Kpi label="LN yield" value={lny.n ? fmt(lny.median, 0) : '–'} sub={lny.n ? `median (IQR ${fmt(lny.q1, 0)}–${fmt(lny.q3, 0)}) · LNR ${fmt(lnr.median, 2)} · n=${lny.n}` : 'no data'} />
          <Kpi label="30 / 90-day mortality" value={`${fmt(m30.pct)}% / ${m90.den ? fmt(m90.pct) + '%' : '–'}`} sub={`30d ${m30.num}/${m30.den} · 90d ${rp(m90)}`} tone={m90.num ? 'bad' : 'default'} />
          <Kpi label="Recurrence" value={rec.den ? `${fmt(rec.pct)}%` : '–'} sub={`${rp(rec)} · local ${lrec.num} · distant ${drec.num}`} tone="warn" />
          <Kpi label="Median follow-up" value={revKM.median !== null ? `${fmt(revKM.median / MO, 1)} mo` : '–'} sub="reverse Kaplan–Meier" />
        </div>

        <Card title="Kaplan–Meier survival" subtitle="Index operations only · time zero = วันผ่าตัด · step = event, censored ไม่แสดง"
          right={<div className="flex gap-2"><Select className="!w-28" value={ep} onChange={v => setEp(v || 'OS')} options={['OS', 'DFS', 'RFS', 'CSS']} placeholder="OS" /><Select className="!w-40" value={strat} onChange={setStrat} options={[{ value: 'type', label: 'by cancer type' }, { value: 'stage', label: 'by stage group' }, { value: 'r', label: 'by R status' }]} placeholder="ไม่แบ่งกลุ่ม" /></div>}>
          <p className="mb-2 flex gap-1 text-xs text-slate-500"><Info size={13} className="mt-0.5 shrink-0" />{ENDPOINT_DEFS[ep]}</p>
          {groups.some(g => g.km.n) ? <>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart margin={{ top: 5, right: 20, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                <XAxis type="number" dataKey="m" domain={[0, 'dataMax']} ticks={marks.filter(m => m <= Math.max(...groups.map(g => g.km.maxT / MO)) + 12)} tick={{ fontSize: 11 }} label={{ value: 'Months', position: 'insideBottom', offset: -2, fontSize: 11 }} />
                <YAxis domain={[0, 1]} tickFormatter={v => `${v * 100}%`} tick={{ fontSize: 11 }} />
                <Tooltip {...Tip} formatter={(v, n) => [`${(v * 100).toFixed(1)}%`, n]} labelFormatter={l => `${(+l).toFixed(1)} months`} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {groups.map(g => <Line key={g.l} name={`${g.l} (n=${g.km.n}, events=${g.km.events})`} data={[...g.km.pts.map(p => ({ m: p.t / MO, s: p.s })), { m: g.km.maxT / MO, s: g.km.pts[g.km.pts.length - 1].s }]} dataKey="s" type="stepAfter" stroke={g.color} strokeWidth={2} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
            <div className="mt-2 overflow-x-auto"><table className="w-full text-sm">
              <thead className="bg-slate-50"><tr><th className="th">Group</th><th className="th text-right">n</th><th className="th text-right">Events</th><th className="th text-right">Median</th><th className="th text-right">1-yr</th><th className="th text-right">3-yr</th><th className="th text-right">5-yr</th>{marks.map(m => <th key={m} className="th text-right">at risk {m}m</th>)}</tr></thead>
              <tbody>{groups.map(g => { const ci = t => { const p = [...g.km.pts].reverse().find(x => x.t <= t); return p && p.t > 0 ? ` (${fmt(p.lo * 100, 0)}–${fmt(p.hi * 100, 0)})` : '' }; const at = y => g.km.maxT >= y * 365.25 || g.km.at(y * 365.25) === 0 ? `${fmt(g.km.at(y * 365.25) * 100, 1)}%${ci(y * 365.25)}` : 'NR'; return (
                <tr key={g.l}><td className="td"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.l}</td><td className="td tnum text-right">{g.km.n}</td><td className="td tnum text-right">{g.km.events}</td><td className="td tnum text-right">{g.km.median !== null ? `${fmt(g.km.median / MO, 1)} mo` : 'not reached'}</td>
                  <td className="td tnum text-right">{at(1)}</td><td className="td tnum text-right">{at(3)}</td><td className="td tnum text-right">{at(5)}</td>{marks.map(m => <td key={m} className="td tnum text-right">{g.km.nRisk(m * MO)}</td>)}</tr>) })}</tbody>
            </table></div>
            <p className="mt-2 text-xs text-slate-500">ตัดออก {totalExcluded} index operation จาก {ep} (ไม่มี last follow-up / recurrence status ไม่ทราบ / ไม่เข้าเกณฑ์ curative non-R2 สำหรับ DFS-RFS / ไม่มีข้อมูล stratum) · 95% CI = log(−log) · NR = follow-up ยังไม่ถึง</p>
            {ep === 'CSS' && idx.some(o => o.od.deathUnknownCause) && <p className="mt-1 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={13} /> มี {idx.filter(o => o.od.deathUnknownCause).length} รายเสียชีวิตโดยไม่ทราบสาเหตุ (censored) — ควรทำ sensitivity analysis</p>}
          </> : <Empty>ยังไม่มีข้อมูล follow-up ที่ใช้คำนวณ {ep} ได้ — บันทึก Last follow-up date / Vital status / Recurrence status</Empty>}
        </Card>

        <Card title="Summary by cancer type" pad={false}>
          <div className="overflow-x-auto"><table className="w-full min-w-[800px]">
            <thead className="bg-slate-50"><tr><th className="th">Cancer type</th><th className="th text-right">Operations</th><th className="th text-right">R0</th><th className="th text-right">LN yield<span className="normal-case font-normal"> (nodes)</span> median (IQR)</th><th className="th text-right">90-d mortality</th><th className="th text-right">Recurrence</th><th className="th text-right">3-yr OS (KM)</th></tr></thead>
            <tbody>{byType.map(r => <tr key={r.t}><td className="td font-medium">{r.t}</td><td className="td tnum text-right">{r.n}</td><td className="td tnum text-right">{rp(r.r0)}</td><td className="td tnum text-right">{r.lny.n ? `${fmt(r.lny.median, 0)} (${fmt(r.lny.q1, 0)}–${fmt(r.lny.q3, 0)})` : '–'}</td><td className="td tnum text-right">{rp(r.m90)}</td><td className="td tnum text-right">{rp(r.rec)}</td><td className="td tnum text-right">{r.osN ? (r.os3 !== null ? `${fmt(r.os3 * 100, 1)}% (n=${r.osN})` : `NR (n=${r.osN})`) : '–'}</td></tr>)}</tbody>
          </table></div>
          <p className="px-4 py-2 text-xs text-slate-500">Complications ใน cancer operations: any {rp(cx)} · major (CD ≥ IIIa) {rp(mcx)}</p>
        </Card>

        <Card title={<span className="flex items-center gap-2"><CalendarClock size={16} /> Follow-up due ({fuDue.length})</span>} subtitle="Index cancer cases ที่ยังมีชีวิต และไม่มี follow-up ภายใน 6 เดือน (หรือยังไม่เคยบันทึก)" pad={false}>
          {fuDue.length ? <div className="max-h-96 overflow-y-auto"><table className="w-full">
            <thead className="sticky top-0 bg-slate-50"><tr><th className="th">Patient</th><th className="th">Op date</th><th className="th">Cancer / operation</th><th className="th">Stage</th><th className="th">Last F/U</th><th className="th"></th></tr></thead>
            <tbody>{fuDue.map(o => { const fu = ptById[o.patientId]?.fu || {}; return (
              <tr key={o.id}><td className="td font-mono text-xs">{o.patient.hn}<div className="font-sans text-slate-500">{o.patient.name}</div></td><td className="td tnum text-xs">{o.opDate}</td><td className="td text-sm">{o.onc.cancerType}<div className="text-xs text-slate-500">{o.operationName}</div></td><td className="td text-xs">{o.onc.stage || '–'}</td><td className="td tnum text-xs">{fu.last_fu_date || <span className="text-rose-600">never</span>}</td>
                <td className="td whitespace-nowrap"><button className="btn-primary !py-1 text-xs" onClick={() => setFuEdit({ op: o, onc: structuredClone(o.onc), fu: structuredClone(fu) })}><Pencil size={12} /> Update F/U</button></td></tr>) })}</tbody>
          </table></div> : <Empty>ไม่มี case ค้าง follow-up</Empty>}
        </Card>
      </>}

      <Modal open={!!fuEdit} onClose={() => setFuEdit(null)} title={fuEdit ? `Update follow-up — ${fuEdit.op.patient.hn} · ${fuEdit.op.operationName} (${fuEdit.op.opDate})` : ''} wide>
        {fuEdit && <>
          <FollowUpSection onc={fuEdit.onc} setOnc={v => setFuEdit({ ...fuEdit, onc: v })} fu={fuEdit.fu} setFu={v => setFuEdit({ ...fuEdit, fu: v })} opDate={fuEdit.op.opDate} />
          <div className="mt-4 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setFuEdit(null)}>ยกเลิก</button>
            <button className="btn-primary" onClick={() => { const { rec_status, recurrences, second_primary, second_primary_date } = fuEdit.onc; actions.saveFollowUp(fuEdit.op.patientId, fuEdit.fu, fuEdit.op.id, { rec_status, recurrences, second_primary, second_primary_date }); setFuEdit(null) }}>บันทึก follow-up</button></div>
        </>}
      </Modal>
    </div>
  )
}
