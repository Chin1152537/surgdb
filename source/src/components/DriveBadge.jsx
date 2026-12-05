import { useEffect, useState } from 'react'
import { Cloud, CloudOff, RefreshCw, AlertTriangle } from 'lucide-react'
import { subscribe } from '../lib/driveEngine'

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
  }
  const [I, c, t] = map[s.status] || map.idle
  return <button onClick={onClick} className="mb-2 flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11px] text-slate-300 hover:bg-ink-700"><I size={13} className={c} /> {t}</button>
}
