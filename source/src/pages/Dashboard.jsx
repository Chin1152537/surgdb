import { useMemo, useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Line, ComposedChart, Legend, Cell } from 'recharts'
import { Activity, AlertTriangle, Clock, Droplets, HeartPulse, Scissors, FileWarning, ArrowRight } from 'lucide-react'
import { useDB, completeness } from '../lib/store'
import { applyFilter, summary, EMPTY_FILTER, fmt, fmtPct, groupBy, rate } from '../lib/stats'
import { CD_GRADES, SUBSPECIALTIES, SUBSPECIALTY_COLORS, MONTHS } from '../lib/constants'
import { Card, Kpi, FilterBar, CDBadge, Empty, Tip, CD_COLORS } from '../components/ui'
import { OncSnapshot } from '../components/OncPanels'

export default function Dashboard() {
  const { derived, db, go } = useDB()
  const [f, setF] = useState(EMPTY_FILTER)
  const ops = useMemo(() => applyFilter(derived, f), [derived, f])
  const S = summary(ops)
  const years = [...new Set(derived.map(o => o.year).filter(Boolean))].sort()

  const monthly = useMemo(() => {
    const g = groupBy(ops, o => o.ym)
    return [...g.keys()].sort().map(k => {
      const a = g.get(k)
      const [y, m] = k.split('-')
      return { k: `${MONTHS[+m - 1]} ${y.slice(2)}`, Elective: a.filter(o => o.urgency === 'Elective').length, Urgent: a.filter(o => o.urgency === 'Urgent').length, Emergency: a.filter(o => o.urgency === 'Emergency').length, Other: a.filter(o => !o.urgency).length, cxRate: +(100 * a.filter(o => o.anyCx).length / a.length).toFixed(1), n: a.length }
    })
  }, [ops])

  const cdDist = CD_GRADES.map(g => ({ g, events: ops.flatMap(o => o.cxs).filter(c => c.grade === g).length, ops: ops.filter(o => o.maxCD === g).length }))
  const bySub = SUBSPECIALTIES.map(s => { const a = ops.filter(o => o.subspecialty === s); return { s, n: a.length, any: rate(a.filter(o => o.anyCx).length, a.length), major: rate(a.filter(o => o.majorCx).length, a.length), death: rate(a.filter(o => o.death).length, a.length) } }).filter(x => x.n)
  const types = Object.entries(ops.flatMap(o => o.cxs).reduce((m, c) => (m[c.type || 'Unspecified'] = (m[c.type || 'Unspecified'] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ t, n }))
  const incomplete = ops.filter(o => !completeness(o).ok)
  const fuPending = ops.filter(o => completeness(o).fuPending)

  if (!derived.length) return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <Card><Empty>ยังไม่มีข้อมูล — เริ่มจาก <button className="text-brand-600 underline" onClick={() => go('settings')}>Settings → Import Excel เดิม</button> หรือ <button className="text-brand-600 underline" onClick={() => go('new')}>บันทึก operation ใหม่</button></Empty></Card>
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-2xl font-bold">Clinical Dashboard</h1><p className="text-sm text-slate-500">ตัวเลขทั้งหมดคำนวณอัตโนมัติจาก registry — denominator = จำนวน operation ใน filter ปัจจุบัน (n = {S.n})</p></div>
      </div>
      <FilterBar f={f} setF={setF} years={years} surgeons={db.surgeons} catalog={db.catalog} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total operations" value={S.n} sub={`${new Set(ops.map(o => o.patientId)).size} patients`} icon={Scissors} />
        <Kpi label="Overall complication" value={fmtPct(S.anyCx)} sub={`${S.anyCx.num}/${S.anyCx.den} operations`} icon={AlertTriangle} tone={S.anyCx.pct > 20 ? 'warn' : 'default'} />
        <Kpi label="Major (CD ≥ IIIa)" value={fmtPct(S.majorCx)} sub={`${S.majorCx.num}/${S.majorCx.den} operations`} icon={Activity} tone={S.majorCx.pct > 10 ? 'bad' : 'default'} />
        <Kpi label="Op time (min)" value={`${fmt(S.opTime.mean, 0)} ± ${fmt(S.opTime.sd, 0)}`} sub={`median ${fmt(S.opTime.median, 0)} (IQR ${fmt(S.opTime.q1, 0)}–${fmt(S.opTime.q3, 0)}) · n=${S.opTime.n}`} icon={Clock} />
        <Kpi label="EBL (mL)" value={`${fmt(S.ebl.median, 0)}`} sub={`median (IQR ${fmt(S.ebl.q1, 0)}–${fmt(S.ebl.q3, 0)}) · n=${S.ebl.n}`} icon={Droplets} />
        <Kpi label="30-day mortality" value={fmtPct(S.death)} sub={`${S.death.num}/${S.death.den} operations`} icon={HeartPulse} tone={S.death.num ? 'bad' : 'good'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Monthly case volume & complication rate" subtitle="แท่ง = จำนวน operation ตาม urgency · เส้น = % operation ที่มี complication ≥1 ครั้ง" className="xl:col-span-2">
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={monthly} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="k" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="l" tick={{ fontSize: 11 }} allowDecimals={false} />
              <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} unit="%" />
              <Tooltip {...Tip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="l" dataKey="Elective" stackId="a" fill="#0e8a6b" />
              <Bar yAxisId="l" dataKey="Urgent" stackId="a" fill="#e0a100" />
              <Bar yAxisId="l" dataKey="Emergency" stackId="a" fill="#d9472b" radius={[3, 3, 0, 0]} />
              <Line yAxisId="r" dataKey="cxRate" name="Complication %" stroke="#334155" strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Clavien-Dindo distribution" subtitle="จำนวน operation จำแนกตาม highest grade (worst event)">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={cdDist} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="g" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip {...Tip} formatter={(v, n) => [v, n === 'ops' ? 'Operations (max grade)' : 'Events']} />
              <Bar dataKey="ops" radius={[4, 4, 0, 0]}>{cdDist.map(d => <Cell key={d.g} fill={CD_COLORS[d.g]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <OncSnapshot ops={ops} allOps={derived} />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Outcomes by subspecialty" subtitle="n (%) — denominator = operations ของ unit นั้น" className="xl:col-span-2" pad={false}>
          <table className="w-full">
            <thead className="bg-slate-50"><tr><th className="th">Subspecialty</th><th className="th text-right">Operations</th><th className="th text-right">Any complication</th><th className="th text-right">Major (≥IIIa)</th><th className="th text-right">30-d mortality</th><th className="th w-1/4"></th></tr></thead>
            <tbody>{bySub.map(r => (
              <tr key={r.s}>
                <td className="td font-medium"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: SUBSPECIALTY_COLORS[r.s] }} />{r.s}</td>
                <td className="td tnum text-right">{r.n}</td>
                <td className="td tnum text-right">{r.any.num} ({fmt(r.any.pct)}%)</td>
                <td className="td tnum text-right">{r.major.num} ({fmt(r.major.pct)}%)</td>
                <td className="td tnum text-right">{r.death.num} ({fmt(r.death.pct)}%)</td>
                <td className="td"><div className="h-2 rounded bg-slate-100"><div className="h-2 rounded" style={{ width: `${(r.n / S.n) * 100}%`, background: SUBSPECIALTY_COLORS[r.s] }} /></div></td>
              </tr>))}</tbody>
          </table>
        </Card>
        <Card title="Complication causes" subtitle={`${types.reduce((a, b) => a + b.n, 0)} events`}>
          {types.length ? <div className="space-y-1.5">{types.slice(0, 10).map(t => (
            <div key={t.t} className="flex items-center gap-2 text-sm"><span className="w-44 truncate text-slate-600" title={t.t}>{t.t}</span><div className="h-2 flex-1 rounded bg-slate-100"><div className="h-2 rounded bg-brand-500" style={{ width: `${(t.n / types[0].n) * 100}%` }} /></div><span className="tnum w-6 text-right">{t.n}</span></div>
          ))}</div> : <Empty>ไม่มี complication</Empty>}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Data quality" subtitle="ช่วยให้ dataset พร้อมสำหรับ research">
          <ul className="space-y-2 text-sm">
            <li className="flex items-center justify-between"><span className="flex items-center gap-2"><FileWarning size={15} className="text-amber-500" /> ขาด required fields</span><b className="tnum">{incomplete.length}</b></li>
            <li className="flex items-center justify-between"><span className="flex items-center gap-2"><Clock size={15} className="text-amber-500" /> 30-day follow-up ยังไม่ปิด (&gt;30 วัน)</span><b className="tnum">{fuPending.length}</b></li>
            <li className="flex items-center justify-between"><span>มี Age / ASA / BMI</span><b className="tnum">{ops.filter(o => o.age).length} / {ops.filter(o => o.asa).length} / {ops.filter(o => o.bmi).length}</b></li>
            <li className="flex items-center justify-between"><span>มี Length of stay</span><b className="tnum">{ops.filter(o => o.los !== null && o.los !== undefined && o.los !== '').length}</b></li>
            <li className="flex items-center justify-between"><span>วันที่เป็นค่าประมาณ (วันที่ 1)</span><b className="tnum">{ops.filter(o => o.dateEstimated).length}</b></li>
          </ul>
          <button className="btn-ghost mt-3 w-full justify-center" onClick={() => go('registry')}>ไปแก้ใน Registry <ArrowRight size={14} /></button>
        </Card>
        <Card title="Recent operations" className="xl:col-span-2" pad={false}>
          <table className="w-full"><tbody>{ops.slice(0, 8).map(o => (
            <tr key={o.id} className="cursor-pointer hover:bg-slate-50" onClick={() => go(`edit/${o.id}`)}>
              <td className="td tnum whitespace-nowrap text-slate-500">{o.opDate}</td>
              <td className="td"><div className="font-medium">{o.operationName}</div><div className="text-xs text-slate-500">{o.diagnosis}</div></td>
              <td className="td text-xs">{o.subspecialty}</td>
              <td className="td text-xs">{o.myRole}</td>
              <td className="td"><CDBadge grade={o.maxCD} /></td>
            </tr>))}</tbody></table>
        </Card>
      </div>
    </div>
  )
}
