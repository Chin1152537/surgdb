import { useState } from 'react'
import { CalendarDays, ToggleLeft, ToggleRight } from 'lucide-react'
import { useDB } from '../lib/store'
import { Card } from './ui'
import * as GD from '../lib/gdrive'
import { clientId } from '../lib/driveEngine'

export default function CalendarSettings() {
  const { db, actions } = useDB()
  const cfg = db.settings.calendar || {}
  const [on, setOn] = useState(GD.calOn()), [err, setErr] = useState('')
  const set = p => actions.setSettings({ calendar: { ...cfg, ...p } })
  const toggle = async () => {
    const v = !on
    try { localStorage.setItem('surgdb-cal-on', v ? '1' : '0') } catch { }
    setOn(v); setErr('')
  }
  const connect = async () => { setErr(''); try { await GD.signIn(clientId(), { intent: 'calendar', hint: db.settings.userEmail }); GD.takeIntent(); setOn(true) } catch (e) { setErr(String(e.message || e)) } }
  return (
    <Card title={<span className="flex items-center gap-2"><CalendarDays size={16} /> Google Calendar → ตารางผ่าตัดวันนี้</span>}
      subtitle="อ่าน event ที่ขึ้นต้นด้วยคำที่กำหนด (เช่น OR, Scope) เฉพาะวันนี้ — แยกชื่อ / HN / Dx / operation เป็นรายการรอบันทึก · อ่านอย่างเดียว ไม่แก้ปฏิทิน · ไม่ดึงล่วงหน้า (เผื่อเลื่อนผ่าตัด)"
      right={<button onClick={toggle} className={on ? 'text-brand-600' : 'text-slate-400'} aria-label="เปิด/ปิด">{on ? <ToggleRight size={34} /> : <ToggleLeft size={34} />}</button>}>
      <div className={`grid gap-3 sm:grid-cols-3 ${on ? '' : 'opacity-50'}`}>
        <label className="block sm:col-span-2"><span className="lbl">คำขึ้นต้นชื่อ event (คั่นด้วย ,)</span><input className="inp" defaultValue={cfg.keywords || 'OR, Scope'} onBlur={e => set({ keywords: e.target.value })} /></label>
        <label className="block"><span className="lbl">ดึงย้อนหลัง</span><select className="inp" value={cfg.daysBack ?? 0} onChange={e => set({ daysBack: +e.target.value })}>{[[0, 'วันนี้เท่านั้น'], [1, '+ เมื่อวาน'], [3, '+ 3 วันก่อน'], [7, '+ 7 วันก่อน']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <p className="mt-3 text-xs text-slate-500">รูปแบบที่อ่านได้: <span className="font-mono">OR(10): 1. นาย ก ข C1234567 Dx … (OP: …) 2. …</span> · <span className="font-mono">Scope(PRM): 1. … HN Dx E+C under LA</span> — ถ้าแยกไม่ได้ จะใส่ข้อความเดิมให้แก้เอง</p>
      <p className="mt-1 text-xs text-slate-500">ตั้งค่าเปิด/ปิดแยกแต่ละเครื่อง · ต้องเปิด Google Calendar API และเพิ่ม scope <span className="font-mono">calendar.events.readonly</span> ใน Google Cloud (ดู DEPLOY.md ส่วน G)</p>
      {on && GD.canUseDrive() && (GD.hasScope(GD.CAL_SCOPE) ? <p className="mt-2 text-xs text-emerald-700">เชื่อม Google Calendar แล้ว — ดูรายการได้ที่ Dashboard และ บันทึกด่วน</p> : <button className="btn-primary mt-3 !py-1.5" onClick={connect}><CalendarDays size={15} /> เชื่อม Google Calendar</button>)}
      {on && !GD.canUseDrive() && <p className="mt-2 text-xs text-amber-700">ใช้ได้เมื่อเปิดแอปผ่านลิงก์เว็บ (https)</p>}
      {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}
    </Card>
  )
}
