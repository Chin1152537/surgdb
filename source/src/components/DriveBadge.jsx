import { useEffect, useState } from 'react'
import { Cloud, CloudOff, RefreshCw, AlertTriangle } from 'lucide-react'
import { subscribe, reconnect, syncNow, acceptHold, skipHold } from '../lib/driveEngine'

export const ago = t => { if (!t) return '—'; const m = (Date.now() - new Date(t)) / 6e4; return m < 1 ? 'เมื่อสักครู่' : m < 60 ? `${Math.floor(m)} นาทีที่แล้ว` : m < 1440 ? `${Math.floor(m / 60)} ชม.ที่แล้ว` : `${Math.floor(m / 1440)} วันที่แล้ว` }
export function useDrive() { const [s, setS] = useState(null); useEffect(() => subscribe(setS), []); return s }

export default function DriveBadge({ onClick }) {
  const s = useDrive(); const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(i) }, [])
  if (!s || s.status === 'off') return null
  const last = [s.lastPush, s.lastPull].filter(Boolean).sort().pop()
  const map = {
    idle: [Cloud, 'text-emerald-300', `Drive · ซิงก์ ${ago(last)}`],
    pending: [RefreshCw, 'text-sky-300', 'Drive · รอส่งการแก้ไข…'],
    syncing: [RefreshCw, 'text-sky-300 animate-spin', 'Drive · กำลังซิงก์…'],
    auth: [CloudOff, 'text-amber-300', 'Drive · แตะเพื่อเชื่อมต่อใหม่'],
    offline: [CloudOff, 'text-slate-400', 'Drive · ออฟไลน์ (จะซิงก์เมื่อออนไลน์)'],
    error: [AlertTriangle, 'text-rose-300', 'Drive · ซิงก์ไม่สำเร็จ'],
    hold: [AlertTriangle, 'text-amber-300', 'Drive · รอยืนยันการลบ'],
  }
  const [I, c, t] = map[s.status] || map.idle
  return <button onClick={onClick} className="mb-2 flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11px] text-slate-300 hover:bg-ink-700"><I size={13} className={c} /> {t}</button>
}

// Banner shown on every screen size when Drive sync has stopped (token expired / error).
// iPhone has no sidebar, so without this the user never learns sync stopped.
export function DriveAlert({ security }) {
  const s = useDrive(); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  if (s?.status === 'hold' && s.hold) {
    const run = async fn => { setBusy(true); setErr(''); try { await fn() } catch (e) { setErr(e.message || String(e)) } finally { setBusy(false) } }
    return (
      <div role="alert" className="flex flex-wrap items-center justify-center gap-2 bg-rose-600 px-4 py-2 text-xs font-medium text-white">
        <AlertTriangle size={14} /> Sync หยุดไว้ก่อน: ข้อมูลจาก “{s.hold.name}” จะลบ {s.hold.count} จาก {s.hold.total} เคสในเครื่องนี้
        <button disabled={busy} onClick={() => run(acceptHold)} className="rounded bg-white px-2.5 py-1 font-semibold text-rose-700 disabled:opacity-60">ยืนยันการลบ</button>
        <button disabled={busy} onClick={() => run(skipHold)} className="rounded border border-white/70 px-2.5 py-1 font-semibold disabled:opacity-60">ไม่รับ เก็บข้อมูลเครื่องนี้ไว้</button>
        <span className="w-full text-center font-normal opacity-90">ถ้าไม่แน่ใจ กด “ไม่รับ” ก่อน แล้วตรวจเครื่องนั้น · ระบบเก็บ snapshot ไว้ให้ย้อนกลับได้ทุกครั้งที่ sync</span>
        {err && <span className="w-full text-center">{err}</span>}
      </div>
    )
  }
  if (!s || !['auth', 'error'].includes(s.status)) return null
  const last = [s.lastPush, s.lastPull].filter(Boolean).sort().pop()
  const act = async () => {
    setBusy(true); setErr('')
    try { if (s.status === 'auth') await reconnect(security); else await syncNow() } catch (e) { setErr(e.message || String(e)) } finally { setBusy(false) }
  }
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-xs font-medium text-white">
      {s.status === 'auth' ? <CloudOff size={14} /> : <AlertTriangle size={14} />}
      {s.status === 'auth' ? 'Google Drive sync หยุดอยู่ (หมดเวลาเชื่อมต่อ)' : 'Google Drive ซิงก์ไม่สำเร็จ'} — ข้อมูลเครื่องนี้อาจไม่ล่าสุด · ซิงก์ล่าสุด {ago(last)}
      <button disabled={busy} onClick={act} className="rounded bg-white px-2.5 py-1 font-semibold text-amber-700 disabled:opacity-60">{busy ? 'กำลังเชื่อมต่อ…' : s.status === 'auth' ? 'เชื่อมต่อใหม่' : 'ลองอีกครั้ง'}</button>
      {(err || s.error) && <span className="w-full text-center font-normal opacity-90">{err || s.error}</span>}
    </div>
  )
}

// Compact status dot for the mobile top bar
export function DriveDot({ onClick }) {
  const s = useDrive()
  if (!s || s.status === 'off') return null
  const c = { idle: 'text-emerald-300', pending: 'text-sky-300', syncing: 'text-sky-300 animate-spin', auth: 'text-amber-300', offline: 'text-slate-400', error: 'text-rose-300', hold: 'text-amber-300' }[s.status] || 'text-emerald-300'
  const I = ['auth', 'offline'].includes(s.status) ? CloudOff : ['error', 'hold'].includes(s.status) ? AlertTriangle : ['pending', 'syncing'].includes(s.status) ? RefreshCw : Cloud
  return <button onClick={onClick} aria-label="สถานะ Google Drive sync" className="flex shrink-0 items-center rounded-md px-2 py-1"><I size={15} className={c} /></button>
}
