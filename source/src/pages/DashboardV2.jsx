import { dueFollowUps } from '../lib/modules'
import TodayCases from '../components/TodayCases'
import { useMemo, useState } from 'react'
import { ArrowUpRight, ArrowDownRight, Minus, Bell, Clock, FileWarning, Microscope, Ribbon, DatabaseBackup, Flag, ChevronRight, CheckCircle2, AlertTriangle, LayoutList } from 'lucide-react'
import { useDB, completeness } from '../lib/store'
import { rate, fmt, describe } from '../lib/stats'
import { MONTHS, SUBSPECIALTIES } from '../lib/constants'
import { oncDerived, lnAdequacy, isCancerSuspect, kaplanMeier } from '../lib/oncology'
import { CDBadge } from '../components/ui'

// Cove categorical palette — fixed order, color follows the subspecialty
const SUB_COLOR = { 'General Surgery': '#257de0', Colorectal: '#f47230', HPB: '#00b894', Breast: '#ee7fac', UGI: '#6a4ce2', Vascular: '#ec4647', Trauma: '#f2a600' }
const SEV = [
  { k: 'none', label: 'ไม่มี complication', color: '#d3d1c7', test: o => !o.anyCx },
  { k: 'minor', label: 'CD I–II', color: '#5dcaa5', test: o => o.maxCDRank >= 1 && o.maxCDRank <= 2 },
  { k: 'mod', label: 'CD IIIa–IIIb', color: '#f2a600', test: o => o.maxCDRank >= 3 && o.maxCDRank <= 4 },
  { k: 'severe', label: 'CD IVa–IVb', color: '#ec4647', test: o => o.maxCDRank >= 5 && o.maxCDRank <= 6 },
  { k: 'death', label: 'CD V (death)', color: '#444441', test: o => o.maxCDRank === 7 },
]
const PERIODS = [['month', 'เดือนนี้'], ['quarter', 'ไตรมาส'], ['year', 'ปีนี้'], ['all', 'ทั้งหมด']]
const MAJOR_TARGET = 10 // % — department target for major complications (CD ≥ IIIa)

const ym = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
function range(kind, now, back = 0) {
  const y = now.getFullYear(), m = now.getMonth()
  if (kind === 'month') { const s = new Date(y, m - back, 1); return [s, new Date(s.getFullYear(), s.getMonth() + 1, 1)] }
  if (kind === 'quarter') { const q = Math.floor(m / 3) - back; const s = new Date(y, q * 3, 1); return [s, new Date(s.getFullYear(), s.getMonth() + 3, 1)] }
  if (kind === 'year') return [new Date(y - back, 0, 1), new Date(y - back + 1, 0, 1)]
  return [new Date(1900, 0, 1), new Date(3000, 0, 1)]
}
const inRange = (o, [s, e]) => o.opDate && new Date(o.opDate) >= s && new Date(o.opDate) < e
const label = (kind, [s]) => kind === 'month' ? `${MONTHS[s.getMonth()]} ${s.getFullYear()}` : kind === 'quarter' ? `Q${Math.floor(s.getMonth() / 3) + 1} ${s.getFullYear()}` : kind === 'year' ? `ปี ${s.getFullYear()}` : 'ข้อมูลทั้งหมด'
const prevLabel = { month: 'vs เดือนก่อน', quarter: 'vs ไตรมาสก่อน', year: 'vs ปีก่อน' }

function Delta({ cur, prev, lowerBetter, unit = '', digits = 0 }) {
  if (prev === null || prev === undefined || cur === null || cur === undefined) return null
  const d = cur - prev
  if (Math.abs(d) < 1e-9) return <span className="inline-flex items-center text-xs text-slate-500"><Minus size={13} /> เท่าเดิม</span>
  const good = lowerBetter ? d < 0 : d > 0
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight
  return <span className={`inline-flex items-center text-xs font-medium ${good ? 'text-emerald-700' : 'text-rose-600'}`}><Icon size={14} />{d > 0 ? '+' : '−'}{fmt(Math.abs(d), digits)}{unit}</span>
}
function Spark({ values, color = '#257de0', hi }) {
  const v = values.map(x => (x === null ? null : x)), max = Math.max(1, ...v.filter(x => x !== null)), n = v.length
  const pts = v.map((x, i) => x === null ? null : [(i / (n - 1)) * 100, 22 - (x / max) * 18]).filter(Boolean)
  return (
    <svg viewBox="0 0 100 24" className="mt-1 h-6 w-full" preserveAspectRatio="none">
      {hi !== undefined && <rect x={(hi / (n - 1)) * 100 - 4} y="0" width="8" height="24" fill={color} opacity=".08" />}
      <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {pts.length > 0 && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.2" fill={color} />}
    </svg>
  )
}
function Tile({ title, children, foot }) {
  return <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70"><div className="text-xs text-slate-500">{title}</div>{children}{foot && <div className="mt-1 text-[11px] text-slate-400">{foot}</div>}</div>
}
const Hero = ({ children }) => <span className="tnum font-serif text-[30px] font-medium leading-tight text-slate-900" style={{ fontFamily: 'Georgia, "Noto Serif Thai", serif' }}>{children}</span>

function Donut({ parts, total, sub }) {
  const R = 15.9, C = 2 * Math.PI * R
  let off = 0
  return (
    <svg viewBox="0 0 42 42" className="h-32 w-32 shrink-0" role="img" aria-label="Case mix by subspecialty">
      <circle cx="21" cy="21" r={R} fill="none" stroke="#eef0f3" strokeWidth="6" />
      {parts.map(p => { const len = (p.n / total) * C; const el = <circle key={p.k} cx="21" cy="21" r={R} fill="none" stroke={p.color} strokeWidth="6" strokeDasharray={`${Math.max(len - 0.6, 0.01)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 21 21)" />; off += len; return el })}
      <text x="21" y="22" textAnchor="middle" style={{ fontSize: 8, fontWeight: 500, fill: '#1a1a1a' }}>{total}</text>
      <text x="21" y="27.5" textAnchor="middle" style={{ fontSize: 3.4, fill: '#666' }}>{sub}</text>
    </svg>
  )
}
function Ring({ pct, color, label: l, sub }) {
  const R = 15, C = 2 * Math.PI * R
  return (
    <div className="flex flex-col items-center text-center">
      <svg viewBox="0 0 36 36" className="h-16 w-16"><circle cx="18" cy="18" r={R} fill="none" stroke="#eef0f3" strokeWidth="4" /><circle cx="18" cy="18" r={R} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 18 18)" /><text x="18" y="21" textAnchor="middle" style={{ fontSize: 8, fill: '#1a1a1a' }}>{Math.round(pct)}%</text></svg>
      <div className="mt-1 text-xs font-medium text-slate-700">{l}</div><div className="text-[11px] text-slate-400">{sub}</div>
    </div>
  )
}

export default function DashboardV2() {
  const { derived, db, go, me } = useDB()
  const [kind, setKind] = useState(() => localStorage.getItem('dash-period') || 'year')
  const [unit, setUnit] = useState('')
  const setK = k => { setKind(k); localStorage.setItem('dash-period', k) }
  const now = new Date()
  const base = useMemo(() => derived.filter(o => !unit || o.subspecialty === unit), [derived, unit])
  const R = range(kind, now), Rp = kind === 'all' ? null : range(kind, now, 1)
  const ops = base.filter(o => inRange(o, R)), prev = Rp ? base.filter(o => inRange(o, Rp)) : null
  const S = o => ({ n: o.length, cx: rate(o.filter(x => x.anyCx).length, o.length), major: rate(o.filter(x => x.majorCx).length, o.length), death: rate(o.filter(x => x.death).length, o.length) })
  const cur = S(ops), pv = prev ? S(prev) : null

  // last 12 months for sparklines & heatmap
  const months = Array.from({ length: 12 }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)))
  const byM = months.map(k => base.filter(o => o.ym === k))
  const maxM = Math.max(1, ...byM.map(a => a.length))
  const yearAll = base.filter(o => inRange(o, range('year', now)))

  // attention inbox (always whole database, not period)
  const fuPending = derived.filter(o => completeness(o).fuPending).length
  const incomplete = derived.filter(o => !completeness(o).ok).length
  const cancer = derived.filter(o => o.onc?.isCancer)
  const lnMissing = cancer.filter(o => lnAdequacy(o).reason === 'ยังไม่ได้กรอก total LN examined').length
  const oncFuDue = cancer.filter(o => { const fu = o.patient?.fu || {}; return (o.onc.episode || 'Index (primary) operation').startsWith('Index') && fu.vital !== 'Dead' && (!fu.last_fu_date || (Date.now() - new Date(fu.last_fu_date)) / 864e5 > 183) }).length
  const suspects = derived.filter(o => !o.onc?.isCancer && isCancerSuspect(o)).length
  const backupDays = db.settings.lastBackupAt ? Math.floor((Date.now() - new Date(db.settings.lastBackupAt)) / 864e5) : null
  const fuMod = dueFollowUps(db)
  const inbox = [
    fuMod.length && { icon: Clock, tone: 'text-sky-600', text: `ติดตามผลเฉพาะหัตถการครบกำหนด (${[...new Set(fuMod.map(x => x.label.split(': ')[1] || x.label))].slice(0, 2).join(', ')})`, n: fuMod.length, to: 'settings/fields' },
    fuPending && { icon: Clock, tone: 'text-amber-600', text: '30-day follow-up ยังไม่ปิด', n: fuPending, to: 'registry/issues' },
    incomplete && { icon: FileWarning, tone: 'text-amber-600', text: 'Record ที่ข้อมูลจำเป็นยังไม่ครบ', n: incomplete, to: 'registry/issues' },
    lnMissing && { icon: Microscope, tone: 'text-amber-600', text: 'Cancer case ยังไม่กรอก lymph node', n: lnMissing, to: 'analytics' },
    oncFuDue && { icon: Ribbon, tone: 'text-violet-600', text: 'Cancer follow-up เกิน 6 เดือน', n: oncFuDue, to: 'oncology' },
    suspects && { icon: Flag, tone: 'text-violet-600', text: 'เคสที่น่าจะเป็นมะเร็ง ยังไม่ flag', n: suspects, to: 'oncology' },
    (+(db.settings.backupRemindDays ?? 7) > 0) && (backupDays === null || backupDays > +(db.settings.backupRemindDays ?? 7)) && derived.length && { icon: DatabaseBackup, tone: 'text-rose-600', text: backupDays === null ? 'ยังไม่เคย backup ข้อมูล' : `ไม่ได้ backup มา ${backupDays} วัน`, n: '', to: 'settings' },
  ].filter(Boolean)

  // case mix
  const mix = SUBSPECIALTIES.map(s => ({ k: s, n: ops.filter(o => o.subspecialty === s).length, color: SUB_COLOR[s] })).filter(x => x.n).sort((a, b) => b.n - a.n)
  // severity
  const sev = SEV.map(s => ({ ...s, n: ops.filter(s.test).length }))
  // competency rings per catalog group (my primary cases vs targets)
  const mine = derived.filter(o => (o.surgeons || []).some(s => s.surgeonId === me?.id && s.role === 'Primary'))
  const groups = [...new Set(db.catalog.map(c => c.group))].map(g => {
    const items = db.catalog.filter(c => c.group === g && c.target > 0)
    const done = items.reduce((a, c) => a + Math.min(c.target, mine.filter(o => o.procedureIds.includes(c.id)).length), 0)
    const tgt = items.reduce((a, c) => a + c.target, 0)
    return { g, pct: tgt ? (100 * done) / tgt : 0, met: items.filter(c => mine.filter(o => o.procedureIds.includes(c.id)).length >= c.target).length, n: items.length }
  }).filter(x => x.n)
  // major events (M&M)
  const major = ops.filter(o => o.majorCx || o.death).slice(0, 5)
  // oncology strip
  const onc = ops.filter(o => o.onc?.isCancer).map(o => ({ ...o, od: oncDerived(o, o.patient), ln: lnAdequacy(o) }))
  const r0 = rate(onc.filter(o => o.od.r0 === 1).length, onc.filter(o => o.od.r0 !== null).length)
  const lnA = rate(onc.filter(o => o.ln.adequate === 1).length, onc.filter(o => o.ln.adequate !== null).length)
  const idx = onc.filter(o => o.od.index)
  const rec = rate(idx.filter(o => o.od.anyRec === 1).length, idx.filter(o => o.od.anyRec !== null).length)
  const os = kaplanMeier(idx.map(o => o.od.os))
  const pctStr = r => (r.den ? `${fmt(r.pct, 0)}%` : '–')
  const opTime = describe(ops.map(o => o.opTime))

  if (!derived.length) return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <div className="text-2xl font-medium">เริ่มต้นใช้งาน</div>
      <p className="mt-2 text-slate-500">Import Excel เดิม หรือบันทึก operation แรก</p>
      <div className="mt-6 flex justify-center gap-2"><button className="btn-primary" onClick={() => go('settings')}>Import Excel</button><button className="btn-ghost" onClick={() => go('new')}>New operation</button></div>
    </div>
  )

  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[22px] font-medium text-slate-900">สวัสดีครับ{me?.name && !/default/i.test(me.name) ? ` ${me.name}` : ''}</div>
          <div className="text-sm text-slate-500">{label(kind, R)} · {cur.n} operations{unit ? ` · ${unit}` : ''}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="inp !w-auto !py-1.5 text-sm" value={unit} onChange={e => setUnit(e.target.value)}><option value="">ทุก unit</option>{SUBSPECIALTIES.map(s => <option key={s}>{s}</option>)}</select>
          <div className="flex rounded-lg bg-slate-100 p-0.5">{PERIODS.map(([k, l]) => <button key={k} onClick={() => setK(k)} className={`rounded-md px-3 py-1 text-sm transition ${kind === k ? 'bg-white font-medium text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>{l}</button>)}</div>
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile title="Operations" foot={kind !== 'all' ? prevLabel[kind] : `ปีนี้ ${yearAll.length}`}>
          <div className="flex items-baseline gap-2"><Hero>{cur.n}</Hero><Delta cur={cur.n} prev={pv?.n} /></div>
          <Spark values={byM.map(a => a.length)} />
        </Tile>
        <Tile title="Complication rate" foot={`${cur.cx.num}/${cur.cx.den} operations`}>
          <div className="flex items-baseline gap-2"><Hero>{pctStr(cur.cx)}</Hero>{pv?.cx.den ? <Delta cur={cur.cx.pct} prev={pv.cx.pct} lowerBetter unit="%" /> : null}</div>
          <Spark values={byM.map(a => (a.length ? (100 * a.filter(o => o.anyCx).length) / a.length : null))} color="#f47230" />
        </Tile>
        <Tile title="Major complication (CD ≥ IIIa)" foot={`${cur.major.num}/${cur.major.den} · เป้า < ${MAJOR_TARGET}%`}>
          <div className="flex items-baseline gap-2"><Hero>{pctStr(cur.major)}</Hero>{pv?.major.den ? <Delta cur={cur.major.pct} prev={pv.major.pct} lowerBetter unit="%" /> : null}</div>
          <div className="mt-2.5 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, ((cur.major.pct || 0) / (MAJOR_TARGET * 2)) * 100)}%`, background: (cur.major.pct || 0) > MAJOR_TARGET ? '#ec4647' : (cur.major.pct || 0) > MAJOR_TARGET / 2 ? '#f2a600' : '#00b894' }} /></div>
          <div className="relative h-0"><div className="absolute -top-2.5 h-3 w-px bg-slate-400" style={{ left: '50%' }} /></div>
        </Tile>
        <Tile title="30-day mortality" foot={`ปีนี้ ${yearAll.filter(o => o.death).length} ราย (${fmt(yearAll.length ? (100 * yearAll.filter(o => o.death).length) / yearAll.length : 0)}%)`}>
          <div className="flex items-baseline gap-2"><Hero>{cur.death.num}</Hero>{cur.death.num === 0 ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 size={13} /> ไม่มี</span> : <span className="text-xs text-rose-600">{pctStr(cur.death)}</span>}</div>
          <div className="mt-2 text-xs text-slate-500">Median op time {opTime.n ? `${fmt(opTime.median, 0)} min` : '–'}</div>
        </Tile>
      </div>

      <TodayCases />
      {/* inbox + case mix */}
      <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
          <div className="mb-1 flex items-center justify-between"><span className="flex items-center gap-2 text-sm font-medium"><Bell size={16} /> ต้องจัดการ</span>{inbox.length > 0 ? <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{inbox.length} รายการ</span> : null}</div>
          {inbox.length ? inbox.map(it => (
            <button key={it.text} onClick={() => go(it.to)} className="flex w-full items-center gap-3 border-t border-slate-100 py-2.5 text-left text-sm hover:bg-slate-50">
              <it.icon size={17} className={it.tone} /><span className="flex-1 text-slate-700">{it.text}</span><span className="tnum font-medium">{it.n}</span><ChevronRight size={15} className="text-slate-300" />
            </button>
          )) : <div className="flex items-center gap-2 border-t border-slate-100 py-6 text-sm text-emerald-700"><CheckCircle2 size={17} /> ไม่มีงานค้าง ข้อมูลครบเรียบร้อย</div>}
        </section>
        <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
          <div className="mb-2 text-sm font-medium">Case mix</div>
          {mix.length ? <div className="flex items-center gap-4">
            <Donut parts={mix} total={cur.n} sub={label(kind, R)} />
            <div className="min-w-0 flex-1 space-y-1">{mix.map(m => (
              <button key={m.k} onClick={() => setUnit(unit === m.k ? '' : m.k)} className="flex w-full items-center gap-2 rounded px-1 text-left text-xs hover:bg-slate-50">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: m.color }} /><span className="flex-1 truncate text-slate-600">{m.k}</span><span className="tnum text-slate-800">{m.n}</span><span className="tnum w-9 text-right text-slate-400">{fmt((100 * m.n) / cur.n, 0)}%</span>
              </button>))}</div>
          </div> : <div className="py-8 text-center text-sm text-slate-400">ไม่มีเคสในช่วงนี้</div>}
        </section>
      </div>

      {/* severity bar */}
      <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
        <div className="mb-2 flex items-center justify-between"><span className="text-sm font-medium">Complication severity</span><span className="text-xs text-slate-500">highest Clavien-Dindo ต่อ operation · n = {cur.n}</span></div>
        {cur.n ? <>
          <div className="flex h-6 gap-0.5 overflow-hidden rounded-lg">{sev.filter(s => s.n).map(s => <div key={s.k} title={`${s.label}: ${s.n}`} style={{ flex: s.n, background: s.color }} />)}</div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{sev.map(s => <span key={s.k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label} <span className="tnum font-medium text-slate-800">{s.n}</span><span className="tnum text-slate-400">({fmt((100 * s.n) / cur.n, 0)}%)</span></span>)}</div>
        </> : <div className="py-4 text-center text-sm text-slate-400">ไม่มีเคสในช่วงนี้</div>}
      </section>

      {/* heatmap + competency */}
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
          <div className="mb-2 flex items-center justify-between"><span className="text-sm font-medium">Volume 12 เดือนล่าสุด</span><span className="text-xs text-slate-400">คลิกเดือนเพื่อดูรายเคส</span></div>
          <div className="grid grid-cols-12 gap-1">{byM.map((a, i) => {
            const t = a.length / maxM, bg = !a.length ? '#f1f2f4' : t > 0.8 ? '#0c447c' : t > 0.6 ? '#185fa5' : t > 0.4 ? '#378add' : t > 0.2 ? '#85b7eb' : '#b5d4f4'
            return <button key={months[i]} title={`${months[i]}: ${a.length} cases`} onClick={() => go(`registry/ym=${months[i]}`)} className="group flex flex-col items-center"><div className="flex h-11 w-full items-center justify-center rounded-md text-[11px] font-medium transition group-hover:ring-2 group-hover:ring-slate-300" style={{ background: bg, color: t > 0.4 ? '#fff' : '#0c447c' }}>{a.length || ''}</div><span className="mt-1 text-[10px] text-slate-400">{MONTHS[+months[i].slice(5) - 1].slice(0, 3)}</span></button>
          })}</div>
          {cur.n > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2">{[
            ['Urgency', [['Elective', '#257de0'], ['Urgent', '#f2a600'], ['Emergency', '#ec4647']].map(([k, c]) => ({ k, c, n: ops.filter(o => o.urgency === k).length }))],
            ['Approach', [['Open', '#888780'], ['Laparoscopic', '#00b894'], ['Robotic', '#6a4ce2'], ['Endoscopic', '#257de0'], ['Hybrid', '#f47230'], ['Other', '#d3d1c7']].map(([k, c]) => ({ k, c, n: ops.filter(o => o.approach === k).length }))],
          ].map(([t, parts]) => (
            <div key={t}><div className="mb-1 text-xs text-slate-500">{t} · {label(kind, R)}</div>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">{parts.filter(x => x.n).map(x => <div key={x.k} title={`${x.k}: ${x.n}`} style={{ flex: x.n, background: x.c }} />)}</div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500">{parts.filter(x => x.n).map(x => <span key={x.k} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: x.c }} />{x.k} <span className="tnum text-slate-700">{fmt((100 * x.n) / cur.n, 0)}%</span></span>)}</div></div>
          ))}</div>}
        </section>
        <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
          <div className="mb-2 flex items-center justify-between"><span className="text-sm font-medium">Competency (as surgeon)</span><button className="text-xs text-slate-400 hover:text-slate-700" onClick={() => go('competency')}>ดูทั้งหมด ›</button></div>
          <div className="grid grid-cols-3 gap-2">{groups.slice(0, 6).map(g => <Ring key={g.g} pct={g.pct} color={g.pct >= 80 ? '#00b894' : g.pct >= 50 ? '#f2a600' : '#ec4647'} label={g.g.replace(' / General', '').replace('Vascular / Trauma', 'Vasc / Trauma')} sub={`ครบ ${g.met}/${g.n}`} />)}</div>
        </section>
      </div>

      {/* M&M + oncology */}
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
          <div className="mb-1 flex items-center justify-between"><span className="flex items-center gap-2 text-sm font-medium"><AlertTriangle size={16} className="text-rose-500" /> Major events (M&amp;M)</span><span className="text-xs text-slate-400">CD ≥ IIIa หรือ death · {label(kind, R)}</span></div>
          {major.length ? major.map(o => (
            <button key={o.id} onClick={() => go(`edit/${o.id}`)} className="flex w-full items-center gap-3 border-t border-slate-100 py-2 text-left hover:bg-slate-50">
              <CDBadge grade={o.maxCD || (o.death ? 'V' : null)} /><span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-800">{o.operationName}</span><span className="block truncate text-xs text-slate-500">{o.opDate} · {o.cxs.map(c => c.type).filter(Boolean).join(', ') || o.notes}</span></span><ChevronRight size={15} className="text-slate-300" />
            </button>)) : <div className="flex items-center gap-2 border-t border-slate-100 py-6 text-sm text-emerald-700"><CheckCircle2 size={17} /> ไม่มี major event ในช่วงนี้</div>}
        </section>
        <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70">
          <div className="mb-2 flex items-center justify-between"><span className="flex items-center gap-2 text-sm font-medium"><Ribbon size={16} className="text-violet-600" /> Oncology</span><button className="text-xs text-slate-400 hover:text-slate-700" onClick={() => go('oncology')}>เปิดหน้า Oncology ›</button></div>
          {onc.length ? <div className="grid grid-cols-2 gap-2">{[
            ['Cancer operations', onc.length, `${idx.length} index`],
            ['R0 resection', pctStr(r0), r0.den ? `${r0.num}/${r0.den}` : 'รอข้อมูล pathology'],
            ['Adequate LN yield', pctStr(lnA), lnA.den ? `${lnA.num}/${lnA.den}` : 'รอข้อมูล LN'],
            ['Recurrence', pctStr(rec), rec.den ? `${rec.num}/${rec.den}` : 'รอ follow-up'],
          ].map(([k, v, s]) => <div key={k} className="rounded-xl bg-violet-50/60 p-3"><div className="text-[11px] text-violet-700">{k}</div><div className="tnum text-xl font-medium text-slate-900">{v}</div><div className="text-[11px] text-slate-500">{s}</div></div>)}
            {os.n > 0 && <div className="col-span-2 text-xs text-slate-500">OS: {os.n} index patients, {os.events} deaths{os.median !== null ? ` · median ${fmt(os.median / 30.4375, 1)} mo` : ' · median not reached'}</div>}
          </div> : <div className="py-6 text-center text-sm text-slate-400">ยังไม่มี cancer case ในช่วงนี้{suspects ? <> · <button className="text-violet-700 underline" onClick={() => go('oncology')}>flag {suspects} เคส</button></> : ''}</div>}
        </section>
      </div>

      <div className="flex justify-end"><button className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-700" onClick={() => go('classic')}><LayoutList size={13} /> Dashboard แบบเดิม (ตารางละเอียด)</button></div>
    </div>
  )
}
