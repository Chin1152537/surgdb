import { useMemo, useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, LineChart, Line } from 'recharts'
import { AlertTriangle } from 'lucide-react'
import { useDB } from '../lib/store'
import { applyFilter, summary, EMPTY_FILTER, fmt, describe, rate, groupBy } from '../lib/stats'
import { CD_GRADES, SUBSPECIALTIES, APPROACHES } from '../lib/constants'
import { Card, FilterBar, CDBadge, Empty, Tip, CD_COLORS, Select, PALETTE } from '../components/ui'
import { OncAnalyticsTab } from '../components/OncPanels'

const TABS = ['Complications', 'Operative metrics', 'Postoperative outcomes', 'Approach comparison', 'Annual trends', 'Oncological outcomes']
const ds = d => d.n ? `${fmt(d.mean, 0)} ± ${fmt(d.sd, 0)}` : '–'
const mi = d => d.n ? `${fmt(d.median, 0)} (${fmt(d.q1, 0)}–${fmt(d.q3, 0)})` : '–'
const rp = r => r.den ? `${r.num} (${fmt(r.pct)}%)` : '–'

function StatTable({ groups, label }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[800px]">
        <thead className="bg-slate-50"><tr>
          <th className="th">{label}</th><th className="th text-right">n</th>
          <th className="th text-right">Op time<span className="normal-case font-normal"> (min)</span> mean ± SD</th><th className="th text-right">Op time<span className="normal-case font-normal"> (min)</span> median (IQR)</th>
          <th className="th text-right">EBL<span className="normal-case font-normal"> (mL)</span> mean ± SD</th><th className="th text-right">EBL<span className="normal-case font-normal"> (mL)</span> median (IQR)</th>
          <th className="th text-right">Any Cx</th><th className="th text-right">Major Cx</th>
        </tr></thead>
        <tbody>{groups.map(([k, a]) => { const S = summary(a); return (
          <tr key={k}><td className="td font-medium">{k}</td><td className="td tnum text-right">{a.length}</td>
            <td className="td tnum text-right">{ds(S.opTime)}</td><td className="td tnum text-right">{mi(S.opTime)}</td>
            <td className="td tnum text-right">{ds(S.ebl)}</td><td className="td tnum text-right">{mi(S.ebl)}</td>
            <td className="td tnum text-right">{rp(S.anyCx)}</td><td className="td tnum text-right">{rp(S.majorCx)}</td></tr>) })}</tbody>
      </table>
    </div>
  )
}

export default function Analytics() {
  const { derived, db, go } = useDB()
  const [f, setF] = useState(EMPTY_FILTER)
  const [tab, setTab] = useState(0)
  const [proc, setProc] = useState('')
  const ops = useMemo(() => applyFilter(derived, f), [derived, f])
  const years = [...new Set(derived.map(o => o.year).filter(Boolean))].sort()
  const bySub = [...groupBy(ops, o => o.subspecialty)].sort((a, b) => SUBSPECIALTIES.indexOf(a[0]) - SUBSPECIALTIES.indexOf(b[0]))
  const byAp = [...groupBy(ops, o => o.approach)].sort((a, b) => APPROACHES.indexOf(a[0]) - APPROACHES.indexOf(b[0]))
  const events = ops.flatMap(o => o.cxs.map(c => ({ ...c, op: o })))

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Clinical Analytics</h1><p className="text-sm text-slate-500">n = {ops.length} operations · continuous variables แสดงทั้ง mean ± SD และ median (IQR) · rates แสดง n (%) พร้อม denominator</p></div>
      <FilterBar f={f} setF={setF} years={years} surgeons={db.surgeons} catalog={db.catalog} />
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t, i) => <button key={t} onClick={() => setTab(i)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === i ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>)}
      </div>

      {tab === 5 && <OncAnalyticsTab ops={ops} allOps={derived} />}

      {tab === 0 && <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Highest Clavien-Dindo grade by subspecialty" subtitle="จำนวน operation (stacked by worst grade)">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={bySub.map(([s, a]) => ({ s, ...Object.fromEntries(CD_GRADES.map(g => [g, a.filter(o => o.maxCD === g).length])) }))} margin={{ left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="s" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip {...Tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
                {CD_GRADES.map(g => <Bar key={g} dataKey={g} stackId="a" fill={CD_COLORS[g]} />)}
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card title="Complication & major complication rate by subspecialty" subtitle="% ของ operation ใน unit">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={bySub.map(([s, a]) => ({ s, Any: +(100 * a.filter(o => o.anyCx).length / a.length).toFixed(1), Major: +(100 * a.filter(o => o.majorCx).length / a.length).toFixed(1), n: a.length }))} margin={{ left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="s" tick={{ fontSize: 11 }} /><YAxis unit="%" tick={{ fontSize: 11 }} /><Tooltip {...Tip} formatter={(v, n, p) => [`${v}% (n=${p.payload.n})`, n]} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Any" fill="#e0a100" radius={[3, 3, 0, 0]} /><Bar dataKey="Major" fill="#d9472b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>
        <Card title={`Complication events (${events.length})`} subtitle="1 แถว = 1 event · คลิกเพื่อเปิด operation" pad={false}>
          {events.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px]">
            <thead className="bg-slate-50"><tr><th className="th">ID</th><th className="th">Operation</th><th className="th">Op date</th><th className="th">Unit</th><th className="th">Cause</th><th className="th">Detail</th><th className="th">Grade</th><th className="th">Treatment</th></tr></thead>
            <tbody>{events.map(e => (
              <tr key={e.id} className="cursor-pointer hover:bg-slate-50" onClick={() => go(`edit/${e.op.id}`)}>
                <td className="td font-mono text-xs">{e.id}</td><td className="td max-w-xs truncate">{e.op.operationName}</td><td className="td tnum">{e.op.opDate}</td><td className="td text-xs">{e.op.subspecialty}</td><td className="td text-xs">{e.type}</td><td className="td max-w-xs truncate text-xs" title={e.detail}>{e.detail}</td><td className="td"><CDBadge grade={e.grade} /></td><td className="td text-xs">{e.treatment}</td>
              </tr>))}</tbody></table></div> : <Empty>ไม่มี complication ใน filter นี้</Empty>}
        </Card>
      </>}

      {tab === 1 && <>
        <Card title="By subspecialty" pad={false}><StatTable groups={bySub} label="Subspecialty" /></Card>
        <Card title="By surgical approach" subtitle="⚠ case-mix ต่างกัน — ดู “Approach comparison” เพื่อเทียบภายใน procedure เดียวกัน" pad={false}><StatTable groups={byAp} label="Approach" /></Card>
        <Card title="Median operative time by subspecialty (min)">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bySub.map(([s, a]) => { const d = describe(a.map(o => o.opTime)); return { s, median: d.median && +d.median.toFixed(0), q1: d.q1, q3: d.q3 } })} margin={{ left: -15 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="s" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip {...Tip} formatter={(v, n, p) => [`${v} (IQR ${fmt(p.payload.q1, 0)}–${fmt(p.payload.q3, 0)})`, 'Median']} />
              <Bar dataKey="median" fill="#0e8a6b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </>}

      {tab === 2 && (
        <Card title="Postoperative outcomes" pad={false}>
          <div className="overflow-x-auto"><table className="w-full min-w-[800px]">
            <thead className="bg-slate-50"><tr><th className="th">Group</th><th className="th text-right">n</th><th className="th text-right">LOS<span className="normal-case font-normal"> (days)</span> median (IQR)</th><th className="th text-right">Reoperation</th><th className="th text-right">Readmission 30d</th><th className="th text-right">Mortality 30d</th><th className="th text-right">Conversion (MIS)</th><th className="th text-right">ICU</th><th className="th text-right">F/U complete</th></tr></thead>
            <tbody>{[['All', ops], ...bySub].map(([k, a]) => { const S = summary(a); return (
              <tr key={k} className={k === 'All' ? 'bg-brand-50/50 font-semibold' : ''}><td className="td">{k}</td><td className="td tnum text-right">{a.length}</td><td className="td tnum text-right">{S.los.n ? `${mi(S.los)} · n=${S.los.n}` : '–'}</td><td className="td tnum text-right">{rp(S.reop)}</td><td className="td tnum text-right">{rp(S.readmit)}</td><td className="td tnum text-right">{rp(S.death)}</td><td className="td tnum text-right">{rp(S.conversion)}</td><td className="td tnum text-right">{rp(rate(a.filter(o => o.icu).length, a.length))}</td><td className="td tnum text-right">{rp(S.fuComplete)}</td></tr>) })}</tbody>
          </table></div>
          <p className="px-4 py-3 text-xs text-slate-500">LOS คำนวณเฉพาะ record ที่มีข้อมูล (n แสดงในวงเล็บ) · Conversion denominator = Laparoscopic + Robotic + Endoscopic</p>
        </Card>
      )}

      {tab === 3 && <>
        <Card title="Surgical approach comparison — within the same procedure" subtitle="เลือก procedure เพื่อลด confounding จาก case-mix">
          <div className="mb-4 max-w-md"><Select value={proc} onChange={setProc} options={db.catalog.map(c => ({ value: c.id, label: `${c.name} (${derived.filter(o => o.procedureIds.includes(c.id)).length})` }))} placeholder="— เลือก procedure —" /></div>
          {!proc ? <p className="flex items-center gap-2 text-sm text-amber-700"><AlertTriangle size={15} /> ยังไม่เลือก procedure — การเทียบ approach ข้าม procedure จะ misleading (different case mix)</p> : (() => {
            const a = ops.filter(o => o.procedureIds.includes(proc))
            const g = [...groupBy(a, o => o.approach)]
            return a.length ? <>
              <StatTable groups={g} label="Approach" />
              <div className="mt-2 overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Approach</th><th className="th text-right">LOS<span className="normal-case font-normal"> (days)</span> median (IQR)</th><th className="th text-right">Conversion</th><th className="th text-right">Reoperation</th><th className="th text-right">Mortality</th></tr></thead>
                <tbody>{g.map(([k, x]) => { const S = summary(x); return <tr key={k}><td className="td">{k}</td><td className="td tnum text-right">{mi(S.los)}</td><td className="td tnum text-right">{rp(rate(x.filter(o => o.conversion).length, x.length))}</td><td className="td tnum text-right">{rp(S.reop)}</td><td className="td tnum text-right">{rp(S.death)}</td></tr> })}</tbody></table></div>
              <p className="mt-2 text-xs text-slate-500">Descriptive only — ไม่ได้ปรับ confounder (age, ASA, urgency). สำหรับ inference ให้ export ไปวิเคราะห์ด้วย regression / propensity score</p>
            </> : <Empty>ไม่มี case ของ procedure นี้ใน filter</Empty>
          })()}
        </Card>
      </>}

      {tab === 4 && (() => {
        const yrs = [...groupBy(ops, o => o.year)].sort((a, b) => a[0] - b[0]).map(([y, a]) => { const S = summary(a); return { y: String(y), n: a.length, cx: +fmt(S.anyCx.pct), major: +fmt(S.majorCx.pct), opTime: S.opTime.mean && +S.opTime.mean.toFixed(0), ebl: S.ebl.median, mort: +fmt(S.death.pct) } })
        return <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Operations per year"><ResponsiveContainer width="100%" height={240}><BarChart data={yrs} margin={{ left: -20 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="y" /><YAxis allowDecimals={false} /><Tooltip {...Tip} /><Bar dataKey="n" name="Operations" fill="#0e8a6b" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></Card>
            <Card title="Complication / major / mortality rate (%)"><ResponsiveContainer width="100%" height={240}><LineChart data={yrs} margin={{ left: -20 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="y" /><YAxis unit="%" /><Tooltip {...Tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Line dataKey="cx" name="Any Cx" stroke={PALETTE[1]} strokeWidth={2} /><Line dataKey="major" name="Major Cx" stroke={PALETTE[3]} strokeWidth={2} /><Line dataKey="mort" name="Mortality" stroke={PALETTE[5]} strokeWidth={2} /></LineChart></ResponsiveContainer></Card>
          </div>
          <Card title="Annual summary" pad={false}><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Year</th><th className="th text-right">Operations</th><th className="th text-right">Any Cx %</th><th className="th text-right">Major Cx %</th><th className="th text-right">Mean op time<span className="normal-case font-normal"> (min)</span></th><th className="th text-right">Median EBL<span className="normal-case font-normal"> (mL)</span></th><th className="th text-right">Mortality %</th></tr></thead>
            <tbody>{yrs.map(r => <tr key={r.y}><td className="td">{r.y}</td><td className="td tnum text-right">{r.n}</td><td className="td tnum text-right">{r.cx}</td><td className="td tnum text-right">{r.major}</td><td className="td tnum text-right">{r.opTime ?? '–'}</td><td className="td tnum text-right">{r.ebl ?? '–'}</td><td className="td tnum text-right">{r.mort}</td></tr>)}</tbody></table></Card>
        </>
      })()}
    </div>
  )
}
