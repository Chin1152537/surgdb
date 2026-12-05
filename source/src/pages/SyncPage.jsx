import { useRef, useState } from 'react'
import { ArrowLeftRight, Send, Download as Inbox, Loader2, CheckCircle2, Smartphone, Tablet, Monitor, Pencil, ShieldCheck, AlertTriangle, KeyRound } from 'lucide-react'
import { useDB } from '../lib/store'
import { Card } from '../components/ui'

const icon = n => (/iphone|android/i.test(n) ? Smartphone : /ipad|tablet/i.test(n) ? Tablet : Monitor)
const ago = t => { if (!t) return 'ยังไม่เคย'; const m = (Date.now() - new Date(t)) / 6e4; return m < 1 ? 'เมื่อสักครู่' : m < 60 ? `${Math.floor(m)} นาทีที่แล้ว` : m < 1440 ? `${Math.floor(m / 60)} ชม.ที่แล้ว` : `${Math.floor(m / 1440)} วันที่แล้ว` }
const fname = (dev) => `SurgicalDB_sync_${dev.replace(/[^\w-]+/g, '_')}_${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}.sdsync.json`

export async function shareOrDownload(blob, name) {
  const file = new File([blob], name, { type: 'application/json' })
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared' } } catch (e) { if (e?.name === 'AbortError') return 'cancel' }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return 'downloaded'
}

export default function SyncPage() {
  const { db, security, device } = useDB()
  const ref = useRef()
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [rep, setRep] = useState(null)
  const [pending, setPending] = useState(null), [pass, setPass] = useState('')
  const [edit, setEdit] = useState(false), [nm, setNm] = useState(device?.name || '')
  const others = Object.entries(db.sync?.devices || {}).filter(([id]) => id !== device?.id)

  const send = async () => {
    setBusy('send'); setErr(''); setMsg(''); setRep(null)
    try {
      const env = await security.exportSync()
      const r = await shareOrDownload(new Blob([JSON.stringify(env)], { type: 'application/json' }), fname(device.name))
      setMsg(r === 'shared' ? 'ส่งไฟล์แล้ว — เปิดไฟล์นี้ในอีกเครื่อง (หน้า Sync → รับข้อมูล)' : r === 'cancel' ? '' : 'บันทึกไฟล์แล้ว — ส่งไฟล์ให้อีกเครื่อง (AirDrop / Files / USB) แล้วเปิดในหน้า Sync ของเครื่องนั้น')
    } catch (x) { setErr(String(x.message || x)) } finally { setBusy('') }
  }
  const receive = async (env, pw) => {
    setBusy('recv'); setErr(''); setMsg(''); setRep(null)
    try { const r = await security.importSync(env, pw); setRep(r); setPending(null); setPass('') }
    catch (x) { if (x.code === 'NEED_PASS') setPending(env); else setErr(String(x.message || x)) }
    finally { setBusy('') }
  }
  const onFile = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return
    try { await receive(JSON.parse(await f.text())) } catch (x) { setErr('อ่านไฟล์ไม่ได้ — ต้องเป็นไฟล์ .sdsync.json ที่สร้างจากหน้า Sync') }
  }
  const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0)
  const D = icon(device?.name || '')

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Sync ระหว่างเครื่อง</h1><p className="text-sm text-slate-500">รวมข้อมูลระหว่าง iPad / iPhone / คอมพิวเตอร์ของคุณ ผ่านไฟล์ที่เข้ารหัส — ไม่ผ่าน server ใดๆ</p></div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Send size={16} /> 1. ส่งข้อมูลจากเครื่องนี้</span>} subtitle="สร้างไฟล์ Sync (เข้ารหัส) ของข้อมูลทั้งหมดในเครื่องนี้">
          <button className="btn-primary w-full justify-center !py-3 text-base" disabled={!!busy} onClick={send}>{busy === 'send' ? <Loader2 className="animate-spin" size={18} /> : <ArrowLeftRight size={18} />} ส่งข้อมูลไปอีกเครื่อง</button>
          <p className="mt-2 text-xs text-slate-500">บน iPhone / iPad จะเปิดเมนูแชร์ → เลือก <b>AirDrop</b> ไปอีกเครื่อง (หรือ “บันทึกไปยัง Files”) · บนคอมพิวเตอร์จะดาวน์โหลดไฟล์</p>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Inbox size={16} /> 2. รับข้อมูลจากอีกเครื่อง</span>} subtitle="เปิดไฟล์ Sync ที่ได้รับ → รวมเข้ากับข้อมูลในเครื่องนี้ (ไม่เขียนทับ)">
          <input ref={ref} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
          <button className="btn-ghost w-full justify-center !py-3 text-base" disabled={!!busy} onClick={() => ref.current.click()}>{busy === 'recv' ? <Loader2 className="animate-spin" size={18} /> : <Inbox size={18} />} เลือกไฟล์ Sync (.sdsync.json)</button>
          <p className="mt-2 text-xs text-slate-500">ไฟล์จาก AirDrop อยู่ในแอป Files → Downloads · ระบบรวมรายเคส: ฉบับที่แก้ล่าสุดชนะ, เคสที่ลบในอีกเครื่องจะถูกลบที่นี่ด้วย</p>
        </Card>
      </div>

      {pending && <Card title={<span className="flex items-center gap-2"><KeyRound size={16} /> ไฟล์นี้มาจากเครื่องที่ตั้งค่าแยกกัน</span>} subtitle={`ใส่รหัสผ่านที่ใช้บนเครื่อง “${pending.fromName}” (หรือ recovery key ของเครื่องนั้น) เพื่อเปิดไฟล์`}>
        <div className="flex gap-2"><input type="password" autoFocus className="inp" value={pass} onChange={e => setPass(e.target.value)} onKeyDown={e => e.key === 'Enter' && receive(pending, pass)} placeholder="รหัสผ่านของเครื่องต้นทาง" /><button className="btn-primary shrink-0" disabled={!pass || !!busy} onClick={() => receive(pending, pass)}>เปิดและรวมข้อมูล</button></div>
        <p className="mt-2 text-xs text-slate-500">เคสที่ซ้ำกัน (HN + วันที่ + operation เดียวกัน) จะถูกรวมเป็นรายการเดียว · แนะนำให้ใช้รหัสผ่านเดียวกันทุกเครื่อง</p>
      </Card>}

      {err && <p className="flex items-center gap-1 text-sm text-rose-600"><AlertTriangle size={15} /> {err}</p>}
      {msg && <p className="flex items-center gap-1 text-sm text-brand-700"><CheckCircle2 size={15} /> {msg}</p>}
      {rep && <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-brand-800"><CheckCircle2 size={17} /> รวมข้อมูลจาก “{rep.from}” แล้ว</div>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          {[['เพิ่มใหม่', sum(rep.added)], ['อัปเดต', sum(rep.updated)], ['ลบตามอีกเครื่อง', sum(rep.deleted)], ['รวมรายการซ้ำ', rep.deduped]].map(([k, v]) => <div key={k} className="rounded-lg bg-white p-2"><div className="text-xs text-slate-500">{k}</div><div className="tnum text-lg font-bold">{v}</div></div>)}
        </div>
        {rep.renumbered > 0 && <p className="mt-2 text-xs text-slate-600">มี {rep.renumbered} รายการที่ได้เลข ID ซ้ำกันระหว่างเครื่อง — ระบบเปลี่ยนเลขให้แล้ว (เครื่องอื่นจะได้เลขเดียวกันหลัง sync ครั้งถัดไป)</p>}
        {rep.passChanged && <p className="mt-2 text-xs text-amber-800">รหัสผ่าน / recovery key ถูกเปลี่ยนจากเครื่องนั้น — ครั้งหน้าใช้<b>รหัสผ่านใหม่</b>ปลดล็อกเครื่องนี้</p>}
        <p className="mt-2 text-xs text-slate-600">ถ้าแก้ไขข้อมูลในเครื่องนี้ด้วย ให้ส่งกลับไปอีกเครื่อง (ข้อ 1) เพื่อให้ทั้งสองเครื่องตรงกัน</p>
      </div>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="เครื่องนี้">
          <div className="flex items-center gap-3">
            <D className="text-brand-600" size={28} />
            {edit ? <div className="flex flex-1 gap-2"><input className="inp" value={nm} onChange={e => setNm(e.target.value)} /><button className="btn-primary" onClick={async () => { await security.renameDevice(nm); setEdit(false) }}>บันทึก</button></div>
              : <div className="flex-1"><div className="font-semibold">{device?.name} <button className="ml-1 text-slate-400" onClick={() => { setNm(device?.name || ''); setEdit(true) }}><Pencil size={13} /></button></div><div className="text-xs text-slate-500">ส่งล่าสุด: {ago(device?.lastOut)} · รับล่าสุด: {ago(device?.lastIn)}</div></div>}
          </div>
          <p className="mt-3 text-xs text-slate-500">ตั้งชื่อให้จำง่าย เช่น “iPad ห้องผ่าตัด” — ชื่อนี้แสดงในเครื่องอื่นตอน sync</p>
        </Card>
        <Card title="เครื่องอื่นที่เคย sync">
          {others.length ? <ul className="space-y-2">{others.map(([id, v]) => { const I = icon(v.name); return <li key={id} className="flex items-center gap-2 text-sm"><I size={18} className="text-slate-400" /> <span className="font-medium">{v.name}</span><span className="text-xs text-slate-500">ข้อมูลล่าสุด {ago(v.lastSeen)}</span></li> })}</ul>
            : <p className="text-sm text-slate-500">ยังไม่มี — เพิ่มเครื่องใหม่: เปิดแอปบนเครื่องนั้น → หน้าแรกเลือก <b>“มีข้อมูลบนเครื่องอื่นแล้ว? เพิ่มเครื่องนี้”</b> → เลือกไฟล์ Sync จากเครื่องนี้ + ใส่รหัสผ่านเดียวกัน</p>}
        </Card>
      </div>

      <p className="flex items-start gap-1.5 text-xs text-slate-500"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-600" /> ไฟล์ Sync เข้ารหัส AES-256-GCM ด้วยกุญแจเดียวกับฐานข้อมูล — เปิดได้เฉพาะเครื่องของคุณ (หรือผู้ที่รู้รหัสผ่าน) · ส่งตรงด้วย AirDrop ข้อมูลไม่ผ่าน cloud · ลบไฟล์ sync เก่าใน Files ได้หลังรับแล้ว</p>
    </div>
  )
}
