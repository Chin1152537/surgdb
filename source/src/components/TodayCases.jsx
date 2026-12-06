import { useEffect, useState } from 'react'
import { CalendarDays, RefreshCw, Check, X, Loader2, PenLine, Eye } from 'lucide-react'
import { useDB } from '../lib/store'
import * as GD from '../lib/gdrive'
import { clientId } from '../lib/driveEngine'
import { fetchEvents, todaysCases, demoEvents } from '../lib/calendar'

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

// "Today's cases" from Google Calendar — shown on Dashboard and Quick Entry when the Calendar switch is on
export default function TodayCases({ compact }) {
  const { db, actions, go } = useDB()
  const cfg = db.settings.calendar || {}, st = db.settings.calStatus || {}
  const [items, setItems] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [demo, setDemo] = useState(false)
  const kw = (cfg.keywords || 'OR, Scope').split(',').map(x => x.trim()).filter(Boolean)
  const authed = GD.hasScope(GD.CAL_SCOPE)
  const load = async (useDemo = demo) => {
    setErr(''); setBusy(true)
    try { const evs = useDemo ? demoEvents() : await fetchEvents({ daysBack: +(cfg.daysBack ?? 0) }); setItems(todaysCases(evs, kw)) }
    catch (e) { setErr(e.code === 'AUTH' ? '' : String(e.message || e)); if (e.code === 'AUTH') setItems(null) }
    finally { setBusy(false) }
  }
  useEffect(() => { if (GD.calOn() && authed) load(false) }, [])
  if (!GD.calOn()) return null
  const recorded = it => st[it.key]?.s === 'done' || db.operations.some(o => o.opDate === it.date && it.hn && db.patients.find(p => p.id === o.patientId)?.hn?.toUpperCase() === it.hn.toUpperCase())
  const mark = (it, s, opId) => { const next = { ...st, [it.key]: { s, d: it.date, ...(opId ? { op: opId } : {}) } }; const cut = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10); for (const k of Object.keys(next)) if ((next[k].d || '') < cut) delete next[k]; actions.setSettings({ calStatus: next }) }
  const record = it => { actions.setDraft('quickPrefill', { ...it, demo }); go('quick') }
  const connect = async () => { try { await GD.signIn(clientId(), { intent: 'calendar', hint: db.settings.userEmail }); GD.takeIntent(); setDemo(false); load(false) } catch (e) { setErr(String(e.message || e)) } }
  const pending = (items || []).filter(it => !recorded(it) && !st[it.key])
  const done = (items || []).filter(it => recorded(it) || st[it.key])
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center gap-2">
        <CalendarDays size={17} className="text-brand-600" /><span className="font-semibold">ตารางผ่าตัด{+(cfg.daysBack ?? 0) ? ` (วันนี้ + ย้อนหลัง ${cfg.daysBack} วัน)` : 'วันนี้'}</span>
        {demo && <span className="chip bg-violet-100 text-violet-700">ตัวอย่าง</span>}
        {items && <span className="text-xs text-slate-500">รอบันทึก {pending.length} · เสร็จ {done.length}</span>}
        {(authed || demo) && <button className="ml-auto text-slate-400 hover:text-brand-700" onClick={() => load()} title="ดึงใหม่">{busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}</button>}
      </div>
      {!authed && !demo && <div className="flex flex-wrap items-center gap-2 text-sm"><button className="btn-primary !py-1.5" onClick={connect}><CalendarDays size={15} /> เชื่อม Google Calendar</button><button className="btn-ghost !py-1.5" onClick={() => { setDemo(true); load(true) }}><Eye size={14} /> ดูตัวอย่าง</button><span className="text-xs text-slate-500">อ่านอย่างเดียว · เฉพาะวันนี้</span></div>}
      {err && <p className="text-xs text-rose-600">{err}</p>}
      {items && items.length === 0 && <p className="text-sm text-slate-500">ไม่พบเคสในปฏิทินวันนี้ (คำขึ้นต้น event: {kw.join(', ')})</p>}
      {items && items.length > 0 && <ul className="divide-y divide-slate-100">
        {[...pending, ...(compact ? [] : done)].map(it => { const ok = recorded(it), skip = st[it.key]?.s === 'skip'; return (
          <li key={it.key} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm ${ok || skip ? 'opacity-50' : ''}`}>
            <span className={`chip ${it.kind === 'Scope' ? 'bg-sky-100 text-sky-800' : 'bg-brand-50 text-brand-800'}`}>{it.kind}{it.room ? ` ${it.room}` : ''} · {it.order}</span>
            {it.date !== today() && <span className="text-xs text-amber-700">{it.date}</span>}
            <span className="min-w-0 flex-1"><b>{it.op || '(ไม่พบชื่อ operation)'}</b><span className="text-slate-500"> · {it.name} {it.hn && <span className="font-mono">{it.hn}</span>}{it.dx ? ` · ${it.dx}` : ''}</span></span>
            {ok ? <span className="flex items-center gap-1 text-xs text-emerald-700"><Check size={13} /> บันทึกแล้ว</span>
              : skip ? <button className="text-xs text-slate-500 underline" onClick={() => { const n = { ...st }; delete n[it.key]; actions.setSettings({ calStatus: n }) }}>ไม่ได้ทำ · เลิกทำ</button>
                : <span className="flex gap-1.5"><button className="btn-primary !px-2.5 !py-1 text-xs" onClick={() => record(it)}><PenLine size={13} /> บันทึก</button><button className="btn-ghost !px-2 !py-1 text-xs" title="เลื่อน / ยกเลิก / ไม่ได้ทำ" onClick={() => mark(it, 'skip')}><X size={13} /> ไม่ได้ทำ</button></span>}
          </li>) })}
      </ul>}
    </section>
  )
}
