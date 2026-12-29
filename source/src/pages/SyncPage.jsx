import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Send, Download as Inbox, Loader2, CheckCircle2, Smartphone, Tablet, Monitor, Pencil, ShieldCheck, AlertTriangle, KeyRound } from 'lucide-react'
import { useDB } from '../lib/store'
import { Card } from '../components/ui'
import * as Drive from '../lib/driveEngine'
import * as GD from '../lib/gdrive'
import { useDrive, ago as ago2 } from '../components/DriveBadge'
import { Cloud, CloudOff, RefreshCw, Settings2, Trash2, History, Undo2, Crown } from 'lucide-react'

function DriveCard({ security, device }) {
  const s = useDrive(), g = device?.gdrive || {}
  const [cid, setCid] = useState(g.clientId || GD.DEFAULT_CLIENT_ID), [adv, setAdv] = useState(!(g.clientId || GD.DEFAULT_CLIENT_ID))
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const url = 'https://chin1152537.github.io/surgdb/'
  if (!GD.canUseDrive()) return (
    <Card title={<span className="flex items-center gap-2"><Cloud size={16} /> Sync อัตโนมัติผ่าน Google Drive</span>}>
      <p className="text-sm text-slate-600">ใช้ได้เมื่อเปิดแอปผ่านลิงก์เว็บ (https) — ตอนนี้เปิดจากไฟล์ในเครื่อง</p>
      <p className="mt-1 text-sm">เปิด <a className="font-mono text-brand-700 underline" href={url}>{url}</a> แล้วเลือก “เข้าสู่ระบบ” ด้วยไฟล์ Sync จากหน้านี้ (ข้อ 1 ด้านล่าง)</p>
    </Card>)
  const connect = async () => {
    setErr(''); setBusy(true)
    try { await security.patchDevice({ gdrive: { ...g, clientId: cid.trim() } }); await GD.signIn(cid.trim(), { intent: 'enable' }); GD.takeIntent(); await Drive.enable(security, cid.trim()) }
    catch (e) { setErr(String(e.message || e)) } finally { setBusy(false) }
  }
  const on = g.enabled
  return (
    <Card title={<span className="flex items-center gap-2"><Cloud size={16} /> Sync อัตโนมัติผ่าน Google Drive {on && <span className="chip bg-emerald-100 text-emerald-700">เปิดอยู่</span>}</span>}
      subtitle="แก้ไขเครื่องไหน อีกเครื่องได้ข้อมูลภายใน ~1 นาที · เก็บในโฟลเดอร์ซ่อนของแอปใน Drive ของคุณ · เข้ารหัสก่อนส่ง — Google อ่านไม่ได้">
      {!on && <>
        <button className="btn-primary w-full justify-center !py-3 text-base" disabled={busy || !cid.trim()} onClick={connect}>{busy ? <Loader2 className="animate-spin" size={18} /> : <Cloud size={18} />} เชื่อม Google Drive</button>
        <p className="mt-2 text-xs text-slate-500">ทำบนทุกเครื่อง ด้วยบัญชี Google เดียวกัน · เครื่องใหม่ที่ยังไม่มีข้อมูล ให้เลือก “เข้าสู่ระบบ → ดึงจาก Google Drive” ที่หน้าแรกแทน</p>
      </>}
      {on && s && <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span>บัญชี: <b>{g.email || '—'}</b></span>
          <span>ส่งล่าสุด: {ago2(s.lastPush)}</span><span>รับล่าสุด: {ago2(s.lastPull)}</span>
          <span className={s.status === 'error' ? 'text-rose-600' : s.status === 'auth' ? 'text-amber-700' : 'text-slate-500'}>{({ idle: 'พร้อม', pending: 'รอส่ง…', syncing: 'กำลังซิงก์…', auth: 'ต้องเชื่อมต่อ Google ใหม่', offline: 'ออฟไลน์', error: 'ผิดพลาด' })[s.status]}</span>
        </div>
        {s.error && <p className="text-xs text-rose-600">{s.error}</p>}
        <div className="flex flex-wrap gap-2">
          {s.status === 'auth' ? <button className="btn-primary" onClick={() => Drive.reconnect(security).catch(e => setErr(e.message))}><Cloud size={15} /> เชื่อมต่อ Google ใหม่</button>
            : <button className="btn-ghost" disabled={s.status === 'syncing'} onClick={() => Drive.syncNow()}><RefreshCw size={15} className={s.status === 'syncing' ? 'animate-spin' : ''} /> Sync ตอนนี้</button>}
          <button className="btn-ghost text-rose-600" onClick={async () => { const del = confirm('หยุด sync ผ่าน Google Drive บนเครื่องนี้?\n\nOK = หยุดและลบไฟล์ของเครื่องนี้ออกจาก Drive\nCancel = ยกเลิก'); if (del) await Drive.disable(security, { deleteMine: true }) }}><CloudOff size={15} /> หยุด sync</button>
        </div>
        {s.files?.length > 0 && <div><div className="lbl">อุปกรณ์ใน Drive</div><ul className="space-y-1 text-sm">{s.files.map(f => <li key={f.id} className="flex items-center gap-2">{f.me ? <b>{f.name} (เครื่องนี้)</b> : f.name}<span className="text-xs text-slate-500">อัปเดต {ago2(f.modified)} · {(f.size / 1024).toFixed(0)} KB</span>{!f.me && <button className="ml-auto flex shrink-0 items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50" title="ลบไฟล์ของเครื่องที่เลิกใช้" onClick={async () => { if (confirm(`ลบไฟล์ของ “${f.name}” ออกจาก Drive? (ใช้เมื่อเลิกใช้เครื่องนั้นแล้ว — ข้อมูลในเครื่องนี้ไม่หาย)`)) { await GD.remove(f.id); Drive.syncNow() } }}><Trash2 size={13} /> ลบไฟล์</button>}</li>)}</ul></div>}
        {s.foreign?.length > 0 && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">ไฟล์จาก {s.foreign.map(f => `“${f.name}”`).join(', ')} ใช้กุญแจคนละชุดกับเครื่องนี้ (ตั้งค่าแยกกัน) — ให้ใช้ “รับข้อมูลจากอีกเครื่อง” ด้วยไฟล์ + รหัสผ่านของเครื่องนั้น 1 ครั้ง หรือเพิ่มเครื่องนั้นใหม่ด้วย “เพิ่มเครื่องนี้ → ดึงจาก Google Drive”</p>}
      </div>}
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      <button className="mt-3 flex items-center gap-1 text-xs text-slate-400" onClick={() => setAdv(!adv)}><Settings2 size={12} /> ตั้งค่าขั้นสูง</button>
      {adv && <label className="mt-1 block"><span className="lbl">Google OAuth Client ID</span><input className="inp font-mono text-xs" value={cid} onChange={e => setCid(e.target.value)} onBlur={() => security.patchDevice({ gdrive: { ...(device?.gdrive || {}), clientId: cid.trim() } })} placeholder="xxxxxxxx.apps.googleusercontent.com" /><span className="mt-1 block text-[11px] text-slate-400">Redirect URI ที่ต้องลงทะเบียน: <span className="font-mono">{GD.redirectUri()}</span></span></label>}
    </Card>
  )
}

const icon = n => (/iphone|android/i.test(n) ? Smartphone : /ipad|tablet/i.test(n) ? Tablet : Monitor)
const ago = t => { if (!t) return 'ยังไม่เคย'; const m = (Date.now() - new Date(t)) / 6e4; return m < 1 ? 'เมื่อสักครู่' : m < 60 ? `${Math.floor(m)} นาทีที่แล้ว` : m < 1440 ? `${Math.floor(m / 60)} ชม.ที่แล้ว` : `${Math.floor(m / 1440)} วันที่แล้ว` }
const fname = (dev) => `SurgicalDB_sync_${dev.replace(/[^\w-]+/g, '_')}_${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}.sdsync.json`

export async function shareOrDownload(blob, name) {
  const file = new File([blob], name, { type: 'application/json' })
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared' } } catch (e) { if (e?.name === 'AbortError') return 'cancel' }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return 'downloaded'
}

export default function SyncPage({ embedded }) {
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
      setMsg(r === 'shared' ? 'ส่งไฟล์แล้ว — เปิดไฟล์นี้ในอีกเครื่อง (Settings → Sync → รับข้อมูล)' : r === 'cancel' ? '' : 'บันทึกไฟล์แล้ว — ส่งไฟล์ให้อีกเครื่อง (AirDrop / Files / USB) แล้วเปิดใน Settings → Sync ของเครื่องนั้น')
    } catch (x) { setErr(String(x.message || x)) } finally { setBusy('') }
  }
  const receive = async (env, pw, force) => {
    setBusy('recv'); setErr(''); setMsg(''); setRep(null)
    try { const r = await security.importSync(env, pw, { force }); setRep(r); setPending(null); setPass(''); loadSnaps() }
    catch (x) {
      if (x.code === 'NEED_PASS') setPending(env)
      else if (x.code === 'MASS_DELETE') { if (confirm(`${x.message}\n\nOK = ยืนยันการลบตามเครื่องนั้น (มี snapshot ให้ย้อนกลับได้)\nCancel = ไม่รับไฟล์นี้`)) { setBusy(''); return receive(env, pw, true) } setMsg('ไม่ได้รับไฟล์นี้ — ข้อมูลเครื่องนี้ไม่เปลี่ยน') }
      else setErr(String(x.message || x))
    }
    finally { setBusy('') }
  }
  const [snaps, setSnaps] = useState([])
  const loadSnaps = () => security.listSnapshots().then(setSnaps).catch(() => { })
  useEffect(() => { loadSnaps() }, [])
  const undo = async x => {
    if (!confirm(`ย้อนข้อมูลเครื่องนี้กลับไปเป็น ${new Date(x.at).toLocaleString()} (${x.label}, ${x.n} เคส)?\n\nมีผลเฉพาะเครื่องนี้ ถ้าต้องการให้เครื่องอื่นตามด้วย ให้กด “ใช้ข้อมูลเครื่องนี้เป็นหลัก” ต่อ`)) return
    setBusy('undo'); setErr('')
    try { await security.undoToSnapshot(x.id); setMsg('ย้อนกลับแล้ว (เฉพาะเครื่องนี้)'); loadSnaps() } catch (e) { setErr(String(e.message || e)) } finally { setBusy('') }
  }
  const master = async () => {
    if (!confirm(`ใช้ข้อมูลเครื่องนี้ (${db?.operations?.length ?? ''} เคส) เป็นหลัก?\n\nเครื่องอื่นจะถูกแทนที่ด้วยข้อมูลของเครื่องนี้ในการ sync ครั้งถัดไป การแก้ไขที่ยังไม่ได้ sync บนเครื่องอื่นจะหาย (แต่ละเครื่องเก็บ snapshot ไว้ให้ย้อนกลับได้)`)) return
    setBusy('master'); setErr('')
    try { await security.makeMaster(); if (Drive.getState().status !== 'off') await Drive.push(); setMsg('ตั้งเป็นเครื่องหลักแล้ว — เครื่องอื่นจะตามเครื่องนี้เมื่อ sync (ถ้าใช้ไฟล์ ให้กด “ส่งข้อมูลไปอีกเครื่อง”)'); loadSnaps() } catch (e) { setErr(String(e.message || e)) } finally { setBusy('') }
  }
  const onFile = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return
    try { await receive(JSON.parse(await f.text())) } catch (x) { setErr('อ่านไฟล์ไม่ได้ — ต้องเป็นไฟล์ .sdsync.json ที่สร้างจากหน้า Sync') }
  }
  const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0)
  const D = icon(device?.name || '')

  return (
    <div className="space-y-4">
      {!embedded && <div><h1 className="text-2xl font-bold">Sync ระหว่างเครื่อง</h1></div>}
      <p className="text-sm text-slate-500">รวมข้อมูลระหว่าง iPad / iPhone / คอมพิวเตอร์ของคุณ — ข้อมูลเข้ารหัสก่อนออกจากเครื่องเสมอ</p>

      <DriveCard security={security} device={device} />
      <h2 className="pt-2 text-sm font-semibold text-slate-500">หรือ sync ด้วยไฟล์ (ไม่ต้องใช้ internet — AirDrop / USB)</h2>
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

      <Card title={<span className="flex items-center gap-2"><History size={16} /> กู้คืนและแก้ปัญหา sync</span>} subtitle="ระบบเก็บสำเนา (เข้ารหัส) ของเครื่องนี้ไว้ก่อน sync ทุกครั้งที่ข้อมูลเปลี่ยน">
        {snaps.length ? <ul className="divide-y divide-slate-100 text-sm">
          {snaps.map(x => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span><b>{new Date(x.at).toLocaleString()}</b> · {x.label} <span className="text-xs text-slate-500">· {x.n} เคส{x.deleted ? ` · sync นั้นลบ ${x.deleted}` : ''}{x.added ? ` · เพิ่ม ${x.added}` : ''}</span></span>
            <button className="btn-ghost !py-1 text-xs" disabled={!!busy} onClick={() => undo(x)}><Undo2 size={13} /> ย้อนกลับไปจุดนี้</button>
          </li>)}
        </ul> : <p className="text-sm text-slate-500">ยังไม่มี — จะเริ่มเก็บเมื่อมีการ sync ที่เปลี่ยนข้อมูล</p>}
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
          <div className="font-semibold text-amber-900">ใช้ข้อมูลเครื่องนี้เป็นหลัก</div>
          <p className="mt-0.5 text-xs text-amber-900">ใช้เมื่อข้อมูลในเครื่องนี้ถูกต้อง แต่เครื่องอื่นเพี้ยน — เครื่องอื่นทุกเครื่องจะเปลี่ยนให้ตรงกับเครื่องนี้ในการ sync ครั้งถัดไป</p>
          <button className="btn mt-2 bg-amber-600 text-white hover:bg-amber-700" disabled={!!busy} onClick={master}>{busy === 'master' ? <Loader2 className="animate-spin" size={15} /> : <Crown size={15} />} ใช้ข้อมูลเครื่องนี้เป็นหลัก</button>
          {db?.sync?.epoch && <p className="mt-1 text-[11px] text-amber-800">เครื่องหลักล่าสุด: “{db.sync.epoch.name}” เมื่อ {new Date(db.sync.epoch.at).toLocaleString()}</p>}
        </div>
      </Card>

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
            : <p className="text-sm text-slate-500">ยังไม่มี — เพิ่มเครื่องใหม่: เปิดแอปบนเครื่องนั้น → หน้าแรกเลือก <b>“เข้าสู่ระบบ”</b> → ดึงจาก Google Drive หรือเลือกไฟล์ Sync จากเครื่องนี้ + ใส่รหัสผ่านเดียวกัน</p>}
        </Card>
      </div>

      <p className="flex items-start gap-1.5 text-xs text-slate-500"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-600" /> ไฟล์ Sync เข้ารหัส AES-256-GCM ด้วยกุญแจเดียวกับฐานข้อมูล — เปิดได้เฉพาะเครื่องของคุณ (หรือผู้ที่รู้รหัสผ่าน) · ส่งตรงด้วย AirDrop ข้อมูลไม่ผ่าน cloud · ลบไฟล์ sync เก่าใน Files ได้หลังรับแล้ว</p>
    </div>
  )
}
