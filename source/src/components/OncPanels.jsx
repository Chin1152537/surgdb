import { useMemo, useState } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, BarChart, Bar } from 'recharts'
import { Ribbon, ArrowRight, Info, AlertTriangle, Flag } from 'lucide-react'
import { useDB } from '../lib/store'
import { describe, fmt, rate } from '../lib/stats'
import { tumorResected, CANCER_TYPES, oncDerived, kaplanMeier, ENDPOINT_DEFS, isCancerSuspect, guessCancerType, logRank, rmst, clarkC, LN_BENCHMARKS, lnAdequacy } from '../lib/oncology'
import { LnBadge } from './OncFields'
import { Card, Kpi, Select, Empty, Tip, PALETTE } from './ui'

const MO = 30.4375
export const rp = r => (r.den ? `${r.num}/${r.den} (${fmt(r.pct)}%)` : '–')
const pctOnly = r => (r.den ? `${fmt(r.pct)}%` : '–')
export const stageGroup = s => (!s ? null : s.startsWith('IV') ? 'IV' : s.startsWith('III') ? 'III' : s.startsWith('II') ? 'II' : s.startsWith('I') ? 'I' : s === '0' ? '0' : null)
const known = (arr, k) => arr.filter(o => o.od[k] !== null)
const filled = v => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)
const fmtP = p => (p === null || p === undefined ? '–' : p < 0.001 ? '< 0.001' : p.toFixed(3))

export function useOncOps(ops) {
  return useMemo(() => ops.filter(o => o.onc?.isCancer).map(o => ({ ...o, od: oncDerived(o, o.patient), ln: lnAdequacy(o) })), [ops])
}

export function oncMetrics(c) {
  const idx = c.filter(o => o.od.index)
  return {
    n: c.length, idx,
    r0: rate(c.filter(o => o.od.r0 === 1).length, known(c, 'r0').length),
    lny: describe(c.map(o => o.onc.ln_total)), lnr: describe(c.map(o => o.od.lnr)),
    lnAdq: rate(c.filter(o => o.ln?.adequate === 1).length, c.filter(o => o.ln?.adequate === 0 || o.ln?.adequate === 1).length),
    m30: rate(c.filter(o => o.death).length, c.length),
    m90: rate(c.filter(o => o.od.mort90 === 1).length, known(c, 'mort90').length),
    cx: rate(c.filter(o => o.anyCx).length, c.length), mcx: rate(c.filter(o => o.majorCx).length, c.length),
    rec: rate(idx.filter(o => o.od.anyRec === 1).length, known(idx, 'anyRec').length),
    lrec: rate(idx.filter(o => o.od.localRec === 1).length, known(idx, 'localRec').length),
    drec: rate(idx.filter(o => o.od.distantRec === 1).length, known(idx, 'distantRec').length),
    os: kaplanMeier(idx.map(o => o.od.os)),
    fuMed: kaplanMeier(idx.map(o => (o.od.os.time === null ? { time: null } : { time: o.od.os.time, event: 1 - o.od.os.event }))).median,
    clark: clarkC(idx.map(o => ({ opDate: o.opDate, ...(o.patient?.fu || {}) })), new Date().toISOString().slice(0, 10)),
  }
}

// ───────────── Dashboard snapshot ─────────────
export function OncSnapshot({ ops, allOps }) {
  const { go } = useDB()
  const c = useOncOps(ops)
  const suspects = allOps.filter(o => !o.onc?.isCancer && isCancerSuspect(o)).length
  const M = oncMetrics(c)
  const fuDue = M.idx.filter(o => { const fu = o.patient?.fu || {}; return fu.vital !== 'Dead' && (!fu.last_fu_date || (Date.now() - new Date(fu.last_fu_date)) / 864e5 > 183) }).length
  const byType = CANCER_TYPES.map(t => ({ t: t.replace(/ cancer| carcinoma| surgical malignancy| tumor/i, ''), n: c.filter(o => o.onc.cancerType === t).length })).filter(x => x.n)
  return (
    <Card title={<span className="flex items-center gap-2"><Ribbon size={16} className="text-violet-600" /> Oncological outcomes</span>}
      subtitle={`${c.length} cancer operations (${M.idx.length} index) ใน filter นี้ · denominator = เฉพาะ case ที่ทราบผล`}
      right={<button className="btn-ghost !py-1 text-xs" onClick={() => go('oncology')}>เปิดหน้า Oncology <ArrowRight size={13} /></button>}>
      {!c.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <span>ยังไม่มี operation ที่ติ๊ก Cancer case{suspects ? <> — พบ <b className="text-violet-700">{suspects}</b> เคสที่ diagnosis/pathology ดูเหมือนมะเร็ง</> : ''}</span>
          {suspects > 0 && <button className="btn bg-violet-600 text-white hover:bg-violet-700" onClick={() => go('oncology')}><Flag size={14} /> ไป flag cancer cases</button>}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {[
              ['R0 resection', pctOnly(M.r0), rp(M.r0)],
              ['Adequate LN yield', pctOnly(M.lnAdq), M.lnAdq.den ? `${rp(M.lnAdq)} · median ${fmt(M.lny.median, 0)}` : 'ยังไม่มีข้อมูล LN / benchmark'],
              ['Major Cx (≥IIIa)', pctOnly(M.mcx), rp(M.mcx)],
              ['30 / 90-d mortality', `${pctOnly(M.m30)} / ${pctOnly(M.m90)}`, `90d ${rp(M.m90)}`],
              ['Recurrence', pctOnly(M.rec), `${rp(M.rec)}`],
              ['Local / Distant', `${M.lrec.num} / ${M.drec.num}`, `ของ ${M.rec.den} ที่ทราบสถานะ`],
              ['Median F/U', M.fuMed !== null ? `${fmt(M.fuMed / MO, 1)} mo` : '–', 'reverse KM'],
              ['F/U completeness', M.clark !== null ? `${fmt(M.clark * 100, 0)}%` : '–', `Clark's C · ค้าง F/U ${fuDue} ราย`],
            ].map(([k, v, s]) => <div key={k} className="rounded-lg border border-slate-100 bg-slate-50/60 p-2.5"><div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</div><div className="tnum text-lg font-bold">{v}</div><div className="tnum truncate text-[11px] text-slate-500" title={s}>{s}</div></div>)}
          </div>
          <div>
            {M.os.n ? <>
              <div className="mb-1 text-xs font-semibold text-slate-600">Overall survival (index ops, n={M.os.n}, deaths={M.os.events})</div>
              <ResponsiveContainer width="100%" height={150}>
                <LineChart margin={{ top: 5, right: 10, left: -25, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                  <XAxis type="number" dataKey="m" domain={[0, 'dataMax']} tick={{ fontSize: 10 }} unit="m" />
                  <YAxis domain={[0, 1]} tickFormatter={v => `${v * 100}%`} tick={{ fontSize: 10 }} />
                  <Tooltip {...Tip} formatter={v => `${(v * 100).toFixed(1)}%`} labelFormatter={l => `${(+l).toFixed(1)} mo`} />
                  <Line data={[...M.os.pts.map(p => ({ m: p.t / MO, s: p.s })), { m: M.os.maxT / MO, s: M.os.pts[M.os.pts.length - 1].s }]} dataKey="s" type="stepAfter" stroke="#7c3aed" strokeWidth={2} dot={false} isAnimationActive={false} name="OS" />
                </LineChart>
              </ResponsiveContainer>
            </> : <div className="flex h-full items-center rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">ยังไม่มี last follow-up / vital status — บันทึกที่หน้า Oncology → Follow-up due</div>}
            <div className="mt-2 flex flex-wrap gap-1">{byType.map(x => <span key={x.t} className="chip bg-violet-50 text-violet-700">{x.t} {x.n}</span>)}{suspects > 0 && <button onClick={() => go('oncology')} className="chip bg-amber-50 text-amber-700 hover:underline">ยังไม่ flag {suspects}</button>}</div>
          </div>
        </div>
      )}
    </Card>
  )
}

// ───────────── KM panel with log-rank & RMST ─────────────
export function KMPanel({ c }) {
  const [ep, setEp] = useState('OS'), [strat, setStrat] = useState(''), [tauY, setTauY] = useState('2')
  const idx = c.filter(o => o.od.index)
  const key = ep.toLowerCase()
  const groups = useMemo(() => {
    const g = new Map()
    const label = o => strat === 'type' ? o.onc.cancerType : strat === 'stage' ? (stageGroup(o.onc.stage) ? `Stage ${stageGroup(o.onc.stage)}` : null) : strat === 'r' ? (['R0', 'R1', 'R2'].includes(o.onc.r_status) ? o.onc.r_status : null) : strat === 'approach' ? o.approach : strat === 'urgency' ? o.urgency : strat === 'adj' ? ({ Yes: 'Adjuvant chemo', No: 'No adjuvant chemo' })[o.onc.adj_chemo] : strat === 'majorcx' ? (o.majorCx ? 'Major Cx (≥IIIa)' : 'No major Cx') : 'All'
    for (const o of idx) { const l = label(o); if (!l) continue; if (!g.has(l)) g.set(l, []); g.get(l).push(o.od[key]) }
    return [...g.entries()].sort().map(([l, items], i) => ({ l, items, km: kaplanMeier(items), color: PALETTE[i % PALETTE.length] }))
  }, [idx, key, strat])
  const lr = groups.length > 1 ? logRank(groups.map(g => g.items)) : null
  const tau = +tauY * 365.25
  const marks = [0, 6, 12, 18, 24, 36, 48, 60]
  const maxM = Math.max(0, ...groups.map(g => g.km.maxT / MO))
  return (
    <Card title="Kaplan–Meier survival analysis" subtitle="Index operations · time zero = วันผ่าตัด · ใช้ filter ด้านบน"
      right={<div className="flex flex-wrap gap-2"><Select className="!w-24" value={ep} onChange={v => setEp(v || 'OS')} options={['OS', 'DFS', 'RFS', 'CSS']} placeholder="OS" />
        <Select className="!w-44" value={strat} onChange={setStrat} options={[{ value: 'type', label: 'by cancer type' }, { value: 'stage', label: 'by stage group' }, { value: 'r', label: 'by R status' }, { value: 'approach', label: 'by approach' }, { value: 'urgency', label: 'by urgency' }, { value: 'adj', label: 'by adjuvant chemo' }, { value: 'majorcx', label: 'by major complication' }]} placeholder="ไม่แบ่งกลุ่ม" /></div>}>
      <p className="mb-2 flex gap-1 text-xs text-slate-500"><Info size={13} className="mt-0.5 shrink-0" /><span>{ENDPOINT_DEFS[ep]}</span></p>
      {!groups.some(g => g.km.n) ? <Empty>ยังไม่มีข้อมูลสำหรับ {ep} — ต้องมี Last follow-up date / Vital status{ep !== 'OS' && ep !== 'CSS' ? ' + Recurrence status + Intent = Curative' : ''}</Empty> : <>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart margin={{ top: 5, right: 20, left: -10, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis type="number" dataKey="m" domain={[0, 'dataMax']} ticks={marks.filter(m => m <= maxM + 6)} tick={{ fontSize: 11 }} label={{ value: 'Months', position: 'insideBottom', offset: -2, fontSize: 11 }} />
            <YAxis domain={[0, 1]} tickFormatter={v => `${v * 100}%`} tick={{ fontSize: 11 }} />
            <Tooltip {...Tip} formatter={(v, n) => [`${(v * 100).toFixed(1)}%`, n]} labelFormatter={l => `${(+l).toFixed(1)} months`} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {groups.map(g => <Line key={g.l} name={`${g.l} (n=${g.km.n}, events=${g.km.events})`} data={[...g.km.pts.map(p => ({ m: p.t / MO, s: p.s })), { m: g.km.maxT / MO, s: g.km.pts[g.km.pts.length - 1].s }]} dataKey="s" type="stepAfter" stroke={g.color} strokeWidth={2} dot={false} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
        {lr && <p className="mb-2 text-sm"><b>Log-rank test:</b> χ² = {fmt(lr.chi2, 2)}, df = {lr.df}, <b>p = {fmtP(lr.p)}</b>{groups.some(g => g.km.events < 5) && <span className="ml-2 text-xs text-amber-700">⚠ บางกลุ่มมี events &lt; 5 — ตีความด้วยความระมัดระวัง</span>}</p>}
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-slate-50"><tr><th className="th">Group</th><th className="th text-right">n</th><th className="th text-right">Events</th><th className="th text-right">Median<span className="normal-case font-normal"> (months)</span></th><th className="th text-right">1-yr</th><th className="th text-right">2-yr</th><th className="th text-right">3-yr</th><th className="th text-right">5-yr</th>
            <th className="th text-right">RMST τ=<select className="rounded border border-slate-300 px-1 py-0 text-xs" value={tauY} onChange={e => setTauY(e.target.value)}>{['1', '2', '3', '5'].map(y => <option key={y}>{y}</option>)}</select>y</th>{marks.slice(0, 6).map(m => <th key={m} className="th text-right">at risk {m}m</th>)}</tr></thead>
          <tbody>{groups.map(g => {
            const at = y => { const t = y * 365.25; if (!(g.km.maxT >= t || g.km.at(t) === 0)) return 'NR'; const p = [...g.km.pts].reverse().find(x => x.t <= t); return `${fmt(g.km.at(t) * 100, 1)}%${p && p.t > 0 ? ` (${fmt(p.lo * 100, 0)}–${fmt(p.hi * 100, 0)})` : ''}` }
            return (
              <tr key={g.l}><td className="td whitespace-nowrap"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.l}</td><td className="td tnum text-right">{g.km.n}</td><td className="td tnum text-right">{g.km.events}</td>
                <td className="td tnum text-right">{g.km.median !== null ? fmt(g.km.median / MO, 1) : 'NR'}</td>{[1, 2, 3, 5].map(y => <td key={y} className="td tnum whitespace-nowrap text-right">{at(y)}</td>)}
                <td className="td tnum text-right">{g.km.maxT >= tau ? `${fmt(rmst(g.km, tau) / MO, 1)} mo` : <span title="follow-up สั้นกว่า τ">–</span>}</td>
                {marks.slice(0, 6).map(m => <td key={m} className="td tnum text-right">{g.km.nRisk(m * MO)}</td>)}</tr>)
          })}</tbody>
        </table></div>
        <p className="mt-2 text-xs text-slate-500">ตัดออก {idx.length - groups.reduce((a, g) => a + g.km.n, 0)} index operation (ไม่มีข้อมูล follow-up / recurrence ไม่ทราบ / ไม่เข้าเกณฑ์ / ไม่มีข้อมูล stratum) · 95% CI = log(−log) · NR = not reached · RMST = ค่าเฉลี่ยเวลารอดชีวิตภายใน τ ปี (Royston & Parmar 2013) — แสดงเมื่อ follow-up ≥ τ</p>
      </>}
    </Card>
  )
}

// ───────────── Analytics tab ─────────────
export function OncAnalyticsTab({ ops, allOps }) {
  const { go } = useDB()
  const c = useOncOps(ops)
  const suspects = allOps.filter(o => !o.onc?.isCancer && isCancerSuspect(o))
  const types = CANCER_TYPES.filter(t => c.some(o => o.onc.cancerType === t))

  // data coverage of key oncology fields (helps decide what to complete first)
  const cover = [
    ['Intent', 'intent'], ['R status', 'r_status'], ['Histology', 'histology'], ['pT', 'pT'], ['pN', 'pN'], ['Overall stage', 'stage'],
    ['LN examined', 'ln_total'], ['LN positive', 'ln_pos'], ['LVI', 'lvi'], ['Adjuvant chemo', 'adj_chemo'], ['Recurrence status', 'rec_status'],
  ].map(([l, k]) => { const pathField = ['r_status', 'histology', 'pT', 'pN', 'stage', 'ln_total', 'ln_pos', 'lvi'].includes(k); const den = pathField ? c.filter(o => tumorResected(o).value !== 'No') : c; return { l: pathField ? `${l}*` : l, n: den.filter(o => filled(o.onc[k])).length, d: den.length } })
  cover.push({ l: 'Last follow-up', n: c.filter(o => filled(o.patient?.fu?.last_fu_date)).length, d: c.length }, { l: 'Vital status', n: c.filter(o => filled(o.patient?.fu?.vital)).length, d: c.length })

  // quality indicators
  const crc = c.filter(o => o.onc.cancerType === 'Colorectal cancer'), gc = c.filter(o => o.onc.cancerType === 'Gastric cancer')
  const crmK = crc.filter(o => o.onc.crm && !['Unknown', 'Not recorded', 'N/A'].includes(o.onc.crm))
  const tmeK = crc.filter(o => o.onc.crc_tme && ['Complete', 'Nearly complete', 'Incomplete'].includes(o.onc.crc_tme))
  const mis = c.filter(o => ['Laparoscopic', 'Robotic'].includes(o.approach))
  const tta = c.filter(o => o.onc.adj_start && o.opDate).map(o => (new Date(o.onc.adj_start) - new Date(o.opDate)) / 864e5)
  const ttaD = describe(tta)
  // Textbook oncologic outcome (evaluable only when all components known)
  const tooRows = c.filter(o => o.od.index && o.onc.intent === 'Curative' && o.od.r0 !== null && o.od.mort90 !== null && (o.ln.adequate !== null || o.ln.status === 'No benchmark'))
  const too = rate(tooRows.filter(o => o.od.r0 === 1 && (o.ln.adequate === 1 || o.ln.status === 'No benchmark') && !o.majorCx && !o.readmission30d && !o.reoperation && o.od.mort90 === 0).length, tooRows.length)

  const QI = [
    ['R0 resection (all cancers)', rp(oncMetrics(c).r0), 'Resection status known'],
    ['Adequate LN yield (all benchmarked cancers)', rp(oncMetrics(c).lnAdq), 'ตาม benchmark แยก cancer type — ดูตาราง LN adequacy'],
    ['CRM positive (≤1 mm) — colorectal', rp(rate(crmK.filter(o => o.onc.crm.startsWith('Positive')).length, crmK.length)), 'CRM recorded'],
    ['Complete TME (mesorectal grade) — rectal', rp(rate(tmeK.filter(o => o.onc.crc_tme === 'Complete').length, tmeK.length)), 'TME grade recorded'],
    ['Conversion to open (MIS)', rp(rate(mis.filter(o => o.conversion).length, mis.length)), 'Laparoscopic / robotic'],
    ['Time to adjuvant therapy, median (IQR) days', ttaD.n ? `${fmt(ttaD.median, 0)} (${fmt(ttaD.q1, 0)}–${fmt(ttaD.q3, 0)}) · n=${ttaD.n}` : '–', 'Adjuvant start date recorded'],
    ['Adjuvant started ≤ 8 weeks', rp(rate(tta.filter(d => d <= 56).length, tta.length)), 'CRC: each 4-wk delay ↓OS ~14% (Biagi, JAMA 2011)'],
    ['Textbook oncologic outcome', rp(too), 'R0 + adequate LN + no major Cx/reop/readmission + alive 90 d (Kolfschoten, EJSO 2013)'],
  ]

  // case mix & short-term outcomes by cancer type
  const mix = [['All cancers', c], ...types.map(t => [t, c.filter(o => o.onc.cancerType === t)])].map(([t, a]) => {
    const M = oncMetrics(a)
    return { t, n: a.length, emerg: rate(a.filter(o => o.urgency === 'Emergency' || o.urgency === 'Urgent').length, a.length), mis: rate(a.filter(o => ['Laparoscopic', 'Robotic'].includes(o.approach)).length, a.length), curative: rate(a.filter(o => o.onc.intent === 'Curative').length, a.filter(o => filled(o.onc.intent) && !['Unknown', 'Not recorded'].includes(o.onc.intent)).length), opt: describe(a.map(o => o.opTime)), ebl: describe(a.map(o => o.ebl)), M }
  })

  // stage distribution
  const stageData = types.map(t => { const a = c.filter(o => o.onc.cancerType === t); return { t: t.replace(/ cancer| carcinoma| surgical malignancy| tumor/i, ''), ...Object.fromEntries(['0', 'I', 'II', 'III', 'IV'].map(s => [`Stage ${s}`, a.filter(o => stageGroup(o.onc.stage) === s).length])), 'Not staged': a.filter(o => !stageGroup(o.onc.stage)).length } })
  // recurrence pattern
  const recEvents = c.flatMap(o => (o.onc.recurrences || []).filter(r => r.date).map(r => ({ ...r, t: o.onc.cancerType, days: (new Date(r.date) - new Date(o.opDate)) / 864e5 })))
  const ttr = describe(recEvents.map(r => r.days))

  if (!c.length) return (
    <Card title="Oncological outcomes">
      <Empty>ยังไม่มี cancer case ใน filter นี้{suspects.length ? <> — มี <b className="text-violet-700">{suspects.length}</b> operation ที่ดูเหมือนมะเร็งแต่ยังไม่ได้ flag <button className="ml-1 text-violet-700 underline" onClick={() => go('oncology')}>ไป flag</button></> : ''}</Empty>
    </Card>
  )
  return (
    <div className="space-y-4">
      {suspects.length > 0 && <div className="flex items-center justify-between rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-800"><span><Flag size={14} className="mr-1 inline" /> ยังมี {suspects.length} operation ที่ดูเหมือนมะเร็งแต่ไม่ได้ flag — ไม่ถูกนับในแท็บนี้</span><button className="underline" onClick={() => go('oncology')}>ไป flag</button></div>}

      <Card title="Case mix & short-term outcomes by cancer type" subtitle="n (%) · median (IQR)" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[1100px]">
          <thead className="bg-slate-50"><tr><th className="th">Cancer type</th><th className="th text-right">n</th><th className="th text-right">Urgent/Emerg.</th><th className="th text-right">MIS</th><th className="th text-right">Curative intent</th><th className="th text-right">Op time<span className="normal-case font-normal"> (min)</span></th><th className="th text-right">EBL<span className="normal-case font-normal"> (mL)</span></th><th className="th text-right">Any Cx</th><th className="th text-right">Major Cx</th><th className="th text-right">30-d mort.</th><th className="th text-right">90-d mort.</th><th className="th text-right">R0</th><th className="th text-right">LN yield<span className="normal-case font-normal"> (nodes)</span></th></tr></thead>
          <tbody>{mix.map(r => (
            <tr key={r.t} className={r.t === 'All cancers' ? 'bg-violet-50/50 font-semibold' : ''}><td className="td">{r.t}</td><td className="td tnum text-right">{r.n}</td><td className="td tnum text-right">{rp(r.emerg)}</td><td className="td tnum text-right">{rp(r.mis)}</td><td className="td tnum text-right">{rp(r.curative)}</td>
              <td className="td tnum text-right">{r.opt.n ? `${fmt(r.opt.median, 0)} (${fmt(r.opt.q1, 0)}–${fmt(r.opt.q3, 0)})` : '–'}</td><td className="td tnum text-right">{r.ebl.n ? `${fmt(r.ebl.median, 0)} (${fmt(r.ebl.q1, 0)}–${fmt(r.ebl.q3, 0)})` : '–'}</td>
              <td className="td tnum text-right">{rp(r.M.cx)}</td><td className="td tnum text-right">{rp(r.M.mcx)}</td><td className="td tnum text-right">{rp(r.M.m30)}</td><td className="td tnum text-right">{rp(r.M.m90)}</td><td className="td tnum text-right">{rp(r.M.r0)}</td><td className="td tnum text-right">{r.M.lny.n ? `${fmt(r.M.lny.median, 0)} (${fmt(r.M.lny.q1, 0)}–${fmt(r.M.lny.q3, 0)})` : '–'}</td></tr>))}</tbody>
        </table></div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Oncologic quality indicators" subtitle="denominator = เฉพาะ case ที่มีข้อมูลของตัวชี้วัดนั้น" pad={false}>
          <table className="w-full"><tbody>{QI.map(([k, v, d]) => <tr key={k}><td className="td"><div className="font-medium">{k}</div><div className="text-xs text-slate-500">{d}</div></td><td className="td tnum whitespace-nowrap text-right font-semibold">{v}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Oncology data completeness" subtitle={`จาก ${c.length} cancer operations — กรอกส่วนที่ขาดเพื่อให้ analysis ครบ`}>
          <div className="space-y-1.5">{cover.map(x => (
            <div key={x.l} className="flex items-center gap-2 text-sm"><span className="w-36 shrink-0 text-slate-600">{x.l}</span><div className="h-2 flex-1 rounded bg-slate-100"><div className={`h-2 rounded ${x.n / (x.d || 1) >= 0.8 ? 'bg-brand-500' : x.n / (x.d || 1) >= 0.4 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${(x.n / (x.d || 1)) * 100}%` }} /></div><span className="tnum w-16 text-right text-xs">{x.n}/{x.d}</span></div>
          ))}</div>
          <p className="mt-2 text-[11px] text-slate-500">* pathology fields: denominator = เคสที่ resect primary tumor ({c.filter(o => tumorResected(o).value !== 'No').length}) — ไม่นับ stoma / bypass / biopsy</p>
          <button className="btn-ghost mt-3 w-full justify-center" onClick={() => go('oncology')}>กรอก follow-up ที่หน้า Oncology <ArrowRight size={14} /></button>
        </Card>
      </div>

      <LnAdequacyCard c={c} />

      <KMPanel c={c} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Pathological stage distribution" subtitle="Overall stage grouped (I–IV)">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={stageData} margin={{ left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" /><XAxis dataKey="t" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip {...Tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
              {['Stage 0', 'Stage I', 'Stage II', 'Stage III', 'Stage IV'].map((s, i) => <Bar key={s} dataKey={s} stackId="a" fill={['#c4b5fd', '#a78bfa', '#8b5cf6', '#6d28d9', '#3b0764'][i]} />)}
              <Bar dataKey="Not staged" stackId="a" fill="#e2e8f0" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Recurrence pattern" subtitle={`${recEvents.length} recurrence events · time to recurrence median ${ttr.n ? `${fmt(ttr.median / MO, 1)} mo (IQR ${fmt(ttr.q1 / MO, 1)}–${fmt(ttr.q3 / MO, 1)})` : '–'}`} pad={false}>
          {recEvents.length ? <table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Cancer type</th><th className="th text-right">Local</th><th className="th text-right">Regional</th><th className="th text-right">Distant</th><th className="th text-right">Early (&lt;12 mo)</th><th className="th">Sites</th></tr></thead>
            <tbody>{[...new Set(recEvents.map(r => r.t))].map(t => { const a = recEvents.filter(r => r.t === t); return <tr key={t}><td className="td">{t}</td>{['Local', 'Regional', 'Distant'].map(p => <td key={p} className="td tnum text-right">{a.filter(r => r.pattern === p).length}</td>)}<td className="td tnum text-right">{a.filter(r => r.days < 365.25).length}</td><td className="td text-xs text-slate-600">{[...new Set(a.map(r => r.site).filter(Boolean))].join(', ') || '–'}</td></tr> })}</tbody></table>
            : <Empty>ยังไม่มี recurrence event ที่มีวันที่</Empty>}
          {recEvents.length > 0 && <p className="flex items-center gap-1 px-4 py-2 text-xs text-slate-500"><AlertTriangle size={12} /> นับเป็น event — ผู้ป่วย 1 รายอาจมีหลาย event</p>}
        </Card>
      </div>
    </div>
  )
}

// ───────────── LN yield adequacy by benchmark group ─────────────
export function LnAdequacyCard({ c }) {
  const { go } = useDB()
  const [showList, setShowList] = useState('')
  const rows = LN_BENCHMARKS.map(b => {
    const a = c.filter(o => o.ln.group === b.group)
    const evals = a.filter(o => o.ln.adequate !== null)
    const sub = arr => rate(arr.filter(o => o.ln.adequate === 1).length, arr.filter(o => o.ln.adequate !== null).length)
    return { ...b, a, n: a.length, yld: describe(a.filter(o => o.ln.n !== null && o.ln.status !== 'Not evaluable').map(o => o.ln.n)), adq: sub(a), upfront: sub(a.filter(o => !o.ln.neo)), neo: sub(a.filter(o => o.ln.neo)), hasNeo: a.some(o => o.ln.neo), noLnd: a.filter(o => o.ln.status === 'No lymphadenectomy').length, noRes: a.filter(o => o.ln.status === 'Not applicable').length, ne: a.filter(o => o.ln.status === 'Not evaluable').length, evals }
  })
  const unclassified = c.filter(o => !o.ln.group && o.ln.status !== 'Not applicable')
  const pending = c.filter(o => o.ln.status === 'Not evaluable')
  const fieldOrder = ['Colorectal', 'Breast', 'Hepatobiliary', 'Upper GI']
  const list = showList === 'pending' ? pending : showList ? (rows.find(r => r.group === showList)?.a || []) : []
  return (
    <Card title="Lymph node yield adequacy" subtitle="Benchmark ตาม department note (สอดคล้อง AJCC 8th) · denominator = curative resection ของ primary tumor ที่มี benchmark และมีข้อมูล LN · ไม่นับเคสที่ไม่ได้ resect (stoma / bypass / biopsy)" pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[980px]">
        <thead className="bg-slate-50"><tr><th className="th">Field</th><th className="th">Cancer / procedure</th><th className="th text-right">Benchmark</th><th className="th text-right">Cases</th><th className="th text-right">LN yield<span className="normal-case font-normal"> (nodes)</span> median (IQR)</th><th className="th text-right">Adequate n/N (%)</th><th className="th text-right">Upfront surgery</th><th className="th text-right">Post-neoadjuvant</th><th className="th text-right">No LND</th><th className="th text-right" title="ไม่ได้ resect primary tumor — ไม่นำมาคิด">No resection</th><th className="th text-right">Pending data</th></tr></thead>
        <tbody>{fieldOrder.flatMap(fd => rows.filter(r => r.field === fd).map((r, i) => (
          <tr key={r.group} className={`${r.n ? 'cursor-pointer hover:bg-slate-50' : 'text-slate-400'} ${i === 0 ? 'border-t-2 border-slate-200' : ''}`} onClick={() => r.n && setShowList(showList === r.group ? '' : r.group)}>
            <td className="td text-xs font-semibold">{i === 0 ? fd : ''}</td>
            <td className="td">{r.group}{r.note && <div className="text-[11px] text-slate-400">{r.note}</div>}</td>
            <td className="td tnum text-right">{r.min ? `${r.approx ? '≈' : '≥'}${r.min}` : <span className="text-xs">no minimum</span>}</td>
            <td className="td tnum text-right">{r.n}</td>
            <td className="td tnum text-right">{r.yld.n ? `${fmt(r.yld.median, 0)} (${fmt(r.yld.q1, 0)}–${fmt(r.yld.q3, 0)})` : '–'}</td>
            <td className={`td tnum text-right font-semibold ${r.adq.den ? (r.adq.pct >= 80 ? 'text-brand-700' : r.adq.pct >= 50 ? 'text-amber-600' : 'text-rose-600') : ''}`}>{r.min ? rp(r.adq) : '–'}</td>
            <td className="td tnum text-right">{r.min && r.hasNeo ? rp(r.upfront) : '–'}</td>
            <td className="td tnum text-right">{r.min && r.hasNeo ? rp(r.neo) : '–'}</td>
            <td className="td tnum text-right">{r.noLnd || ''}</td>
            <td className="td tnum text-right text-slate-400">{r.noRes || ''}</td>
            <td className="td tnum text-right">{r.ne ? <span className="text-amber-600">{r.ne}</span> : ''}</td>
          </tr>)))}</tbody>
      </table></div>
      <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-xs text-slate-500">
        {pending.length > 0 && <button className="text-amber-700 underline" onClick={() => setShowList(showList === 'pending' ? '' : 'pending')}>{pending.length} cases ยังประเมินไม่ได้ (ขาดข้อมูล) — ดูรายการ</button>}
        {c.filter(o => o.ln.status === 'Not applicable').length > 0 && <span>{c.filter(o => o.ln.status === 'Not applicable').length} cases ไม่ได้ resect primary tumor (stoma / bypass / biopsy) — ไม่นำมาคิด adequacy</span>}
        {unclassified.length > 0 && <span>{unclassified.length} cases ยังจัดกลุ่ม benchmark ไม่ได้ (ต้องระบุ tumor location / axillary surgery / CCA location หรือเป็น cancer type ที่ไม่มี benchmark)</span>}
        <span>คลิกแถวเพื่อดูรายเคส</span>
      </div>
      {list.length > 0 && (
        <div className="max-h-72 overflow-y-auto border-t border-slate-100"><table className="w-full"><tbody>{list.map(o => (
          <tr key={o.id} className="cursor-pointer hover:bg-slate-50" onClick={() => go(`edit/${o.id}`)}>
            <td className="td font-mono text-xs">{o.id}</td><td className="td tnum text-xs">{o.opDate}</td><td className="td text-sm">{o.operationName}<div className="text-xs text-slate-500">{o.diagnosis}</div></td>
            <td className="td tnum text-right">{o.ln.n ?? '–'}</td><td className="td"><LnBadge a={o.ln} /></td></tr>))}</tbody></table></div>
      )}
    </Card>
  )
}
