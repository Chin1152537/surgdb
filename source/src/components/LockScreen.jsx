import { useState } from 'react'
import { Lock, ShieldCheck, Loader2, Eye, EyeOff, AlertTriangle, KeyRound, ArrowRight, ArrowLeft, Download, Printer, FileSpreadsheet, PlayCircle, FilePlus2, LifeBuoy, Smartphone, LogIn, UserPlus, Cloud, FileUp, ArchiveRestore, Users } from 'lucide-react'
import { passStrength, cryptoAvailable } from '../lib/crypto'
import { SUBSPECIALTIES } from '../lib/constants'
import * as GD from '../lib/gdrive'
import { buildLabel } from '../lib/version'
import { useEffect } from 'react'

const ROLES = ['Surgeon', 'Subspecialty Admin', 'Department Admin', 'Department Head', 'Researcher']
const cleanSite = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)

function PassInput({ value, onChange, placeholder, autoFocus, onEnter }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input type={show ? 'text' : 'password'} autoFocus={autoFocus} className="inp !py-2.5 pr-10" value={value} placeholder={placeholder} autoComplete="new-password"
        onChange={e => onChange(e.target.value)} onKeyDown={e => e.key === 'Enter' && onEnter?.()} />
      <button type="button" tabIndex={-1} className="absolute right-2 top-2.5 text-slate-400" onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
    </div>
  )
}
function Strength({ p }) {
  const st = passStrength(p)
  return <div className="mt-1.5 flex gap-1">{[0, 1, 2, 3].map(i => <div key={i} className={`h-1 flex-1 rounded ${i < st ? ['bg-rose-400', 'bg-amber-400', 'bg-lime-500', 'bg-emerald-600'][st - 1] : 'bg-slate-200'}`} />)}</div>
}
const Steps = ({ n, of }) => <div className="mb-4 flex gap-1.5">{Array.from({ length: of }, (_, i) => <div key={i} className={`h-1.5 flex-1 rounded-full ${i <= n ? 'bg-brand-600' : 'bg-slate-200'}`} />)}</div>

export function kitText(rk, s = {}) {
  return [
    'SURGICAL DATABASE — RECOVERY KIT', '================================', '',
    `ผู้ใช้ / User      : ${s.userName || '-'}${s.userEmail ? ` <${s.userEmail}>` : ''}`,
    `หน่วยงาน / Site    : ${s.institution || '-'}${s.siteCode ? ` (${s.siteCode})` : ''}`,
    `สร้างเมื่อ / Issued : ${new Date().toLocaleString()}`, '',
    'RECOVERY KEY:', '', `    ${rk}`, '',
    'ใช้เมื่อ: ลืมรหัสผ่าน → หน้าล็อก กด “ลืมรหัสผ่าน?” → “ใช้ Recovery key” → ใส่ key นี้ แล้วตั้งรหัสผ่านใหม่ (ข้อมูลอยู่ครบ)',
    'ใช้เปิดไฟล์ backup (.sdbx.json) ที่สร้างหลังวันที่ออก key นี้ได้ด้วย', '',
    'เก็บรักษา:', '- เก็บแยกจากเครื่องที่ใช้งาน (พิมพ์เก็บในที่ปลอดภัย หรือ password manager)', '- ใครได้ key นี้ + เครื่อง/ไฟล์ backup ของคุณ = เปิดข้อมูลได้ → อย่าส่งทาง chat/email',
    '- ถ้าสงสัยว่า key รั่ว: Settings → Security → “สร้าง Recovery Kit ใหม่” (key เดิมจะใช้ไม่ได้ทันที)', '',
    'ไฟล์นี้ไม่มีข้อมูลผู้ป่วย',
  ].join('\n')
}

// Shown once after setup / upgrade / regeneration — user must prove the key was saved
export function RecoveryKitPanel({ rk, settings, onDone, doneLabel = 'บันทึกเก็บไว้แล้ว — ไปต่อ' }) {
  const [conf, setConf] = useState(''), [saved, setSaved] = useState(false)
  const last = rk.slice(-4)
  const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + kitText(rk, settings)], { type: 'text/plain' })); a.download = `SurgicalDB_RecoveryKit_${(settings?.userName || 'user').replace(/\s+/g, '_')}.txt`; a.click(); setSaved(true) }
  return (
    <div>
      <div className="print-kit rounded-xl border-2 border-dashed border-brand-500 bg-brand-50 p-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-brand-700">Recovery key</div>
        <div className="mt-2 select-all whitespace-nowrap font-mono text-[15px] font-bold text-ink-900 sm:text-base">{rk}</div>
        <div className="mt-2 text-xs text-slate-600">{settings?.userName || ''}{settings?.siteCode ? ` · ${settings.siteCode}` : ''} · {new Date().toLocaleDateString()}</div>
        <p className="mt-2 hidden text-xs print:block">{kitText(rk, settings).split('\n').slice(13, 22).join(' ')}</p>
      </div>
      <p className="mt-3 text-sm text-slate-600">ใช้ key นี้ตั้งรหัสผ่านใหม่เมื่อ <b>ลืมรหัสผ่าน</b> และเปิดไฟล์ backup ได้ · <b>แสดงครั้งเดียว</b> — เก็บแยกจากเครื่องนี้ ไม่ส่งทาง chat/email</p>
      <div className="mt-3 flex gap-2">
        <button className="btn-ghost flex-1 justify-center" onClick={dl}><Download size={15} /> ดาวน์โหลด (.txt)</button>
        <button className="btn-ghost flex-1 justify-center" onClick={() => { window.print(); setSaved(true) }}><Printer size={15} /> พิมพ์</button>
      </div>
      <label className="mt-3 block"><span className="lbl">ยืนยัน: พิมพ์ 4 ตัวสุดท้ายของ key</span>
        <input className="inp font-mono uppercase" maxLength={4} value={conf} onChange={e => setConf(e.target.value.toUpperCase())} placeholder="••••" /></label>
      <button className="btn-primary mt-3 w-full justify-center !py-2.5" disabled={conf !== last} onClick={onDone}>{doneLabel} <ArrowRight size={16} /></button>
      {!saved && conf !== last && <p className="mt-1 text-center text-[11px] text-slate-400">ดาวน์โหลดหรือพิมพ์ก่อน แล้วยืนยัน 4 ตัวท้าย</p>}
    </div>
  )
}

export default function LockScreen({ phase, security, legacyInfo, kit, db, lockReason, device }) {
  const [p1, setP1] = useState(''), [p2, setP2] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [fails, setFails] = useState(0), [wait, setWait] = useState(0)
  const [step, setStep] = useState(legacyInfo?.operations > 0 ? 0 : 'welcome')
  const [prof, setProf] = useState({ name: '', email: '', role: 'Surgeon', unit: 'General Surgery', institution: 'Department of Surgery', siteCode: '', backupRemindDays: 7 })
  const [forgot, setForgot] = useState(''), [rk, setRk] = useState(''), [wipeTxt, setWipeTxt] = useState('')
  const [kitDone, setKitDone] = useState(false)
  const [joinEnv, setJoinEnv] = useState(null), [driveFiles, setDriveFiles] = useState(null), [gcid, setGcid] = useState(GD.DEFAULT_CLIENT_ID), [gBusy, setGBusy] = useState(false)
  const loadDrive = async () => {
    setGBusy(true); setErr('')
    try { const fs = (await GD.listDeviceFiles()).sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : -1)); if (!fs.length) throw new Error('ยังไม่มีข้อมูลใน Google Drive — เปิด “เชื่อม Google Drive” บนเครื่องเดิมก่อน (Settings → Sync)'); setDriveFiles(fs); const env = await GD.download(fs[0].id); setJoinEnv({ ...env, _via: 'Google Drive', _gfile: fs[0].id }) }
    catch (e) { setErr(String(e.message || e)) } finally { setGBusy(false) }
  }
  useEffect(() => { if (phase === 'setup' && GD.peekIntent() === 'join' && GD.getToken()) { GD.takeIntent(); setStep('join'); try { setGcid(sessionStorage.getItem('surgdb-gd-cid') || GD.DEFAULT_CLIENT_ID) } catch { } loadDrive() } }, [phase])
  const driveJoin = async () => { try { sessionStorage.setItem('surgdb-gd-cid', gcid.trim()); await GD.signIn(gcid.trim(), { intent: 'join' }); GD.takeIntent(); await loadDrive() } catch (e) { setErr(String(e.message || e)) } }
  if (!cryptoAvailable()) return <Shell><p className="text-sm text-rose-600">Browser นี้ไม่รองรับ Web Crypto — กรุณาใช้ Chrome / Edge / Safari รุ่นใหม่</p></Shell>
  if (phase === 'loading') return <Shell><div className="flex items-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> กำลังโหลด…</div></Shell>
  const P = (k, v) => setProf(p => ({ ...p, [k]: v }))
  const passOK = () => { if (p1.length < 8) return setErr('รหัสผ่านอย่างน้อย 8 ตัวอักษร'), false; if (p1 !== p2) return setErr('รหัสผ่านทั้งสองช่องไม่ตรงกัน'), false; return true }

  const doSetup = async () => {
    if (!passOK()) return
    setBusy(true); setErr('')
    try { await security.setup(p1, { ...prof, siteCode: cleanSite(prof.siteCode), name: prof.name.trim(), email: prof.email.trim() }) } catch (e) { setErr(String(e.message || e)) } finally { setBusy(false) }
  }
  const doUnlock = async () => {
    if (!p1 || wait) return
    setBusy(true); setErr('')
    try { await security.unlock(p1) } catch (e) {
      const n = fails + 1; setFails(n); setErr(e.message); setP1('')
      if (n >= 3) { const s = Math.min(60, 2 ** (n - 2)); setWait(s); const iv = setInterval(() => setWait(w => { if (w <= 1) { clearInterval(iv); return 0 } return w - 1 }), 1000) }
    } finally { setBusy(false) }
  }
  const doRecover = async () => {
    if (!passOK()) return
    setBusy(true); setErr('')
    try { await security.recover(rk, p1) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  // ── after setup / upgrade: Recovery Kit, then (new users) how to start ──
  if (phase === 'kit') {
    if (!kitDone) return (
      <Shell wide>
        {kit.reason === 'setup' && <Steps n={2} of={4} />}
        <div className="mb-1 flex items-center gap-2 text-lg font-semibold"><LifeBuoy className="text-brand-600" /> Recovery Kit — กุญแจสำรองกรณีลืมรหัสผ่าน</div>
        {kit.reason === 'upgrade' && <p className="mb-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">v4.1 เพิ่มระบบกู้รหัสผ่านด้วย Recovery key — เก็บ key นี้ไว้ แล้วถ้าลืมรหัสผ่านจะกู้ข้อมูลได้</p>}
        <RecoveryKitPanel rk={kit.rk} settings={db?.settings} onDone={() => kit.reason === 'setup' ? setKitDone(true) : security.finishKit('none')} doneLabel={kit.reason === 'setup' ? 'บันทึกเก็บไว้แล้ว — ไปต่อ' : 'บันทึกเก็บไว้แล้ว — เข้าใช้งาน'} />
      </Shell>
    )
    const hasData = (db?.operations?.length || 0) > 0
    const Opt = ({ icon: I, title, desc, choice }) => <button className="flex w-full items-start gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-brand-500 hover:bg-brand-50" onClick={() => security.finishKit(choice)}><I className="mt-0.5 shrink-0 text-brand-600" size={20} /><span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-slate-500">{desc}</span></span></button>
    return (
      <Shell wide>
        <Steps n={3} of={4} />
        <div className="mb-1 text-lg font-semibold">พร้อมใช้งานแล้ว 🎉 จะเริ่มอย่างไร?</div>
        {hasData && <p className="mb-3 text-sm text-slate-500">มีข้อมูลเดิม {db.operations.length} operations ย้ายมาแล้ว</p>}
        <div className="mt-3 space-y-2">
          <Opt icon={FileSpreadsheet} choice="import" title="นำเข้าข้อมูลจาก Excel / CSV" desc="ไฟล์ Surgical Competency Tracker เดิม หรือ log ผ่าตัดของโรงพยาบาลอื่น (จับคู่คอลัมน์ให้)" />
          <Opt icon={FilePlus2} choice="none" title={hasData ? 'เข้าใช้งาน' : 'เริ่มจากศูนย์'} desc="บันทึกเคสใหม่ผ่านเมนู New Operation" />
          {!hasData && <Opt icon={PlayCircle} choice="demo" title="ลองด้วยข้อมูลตัวอย่างก่อน" desc="40 เคสสมมติ (HN DEMO-xxxx) ไว้ทดลอง dashboard / export — ลบทิ้งได้ทีเดียวใน Settings" />}
        </div>
      </Shell>
    )
  }

  const doJoin = async () => {
    if (!p1) return
    setBusy(true); setErr('')
    try { if (joinEnv._backup) { await security.restoreJoin(joinEnv, p1); return } await security.join(joinEnv, p1); if (joinEnv._via === 'Google Drive') { const cid = sessionStorage.getItem('surgdb-gd-cid') || gcid; await security.patchDevice({ gdrive: { enabled: true, clientId: cid, seen: {} } }) } } catch (e) { setErr(e.code === 'NEED_PASS' ? 'กรุณาใส่รหัสผ่าน' : e.message) } finally { setBusy(false) }
  }
  // ── first run: onboarding ──
  if (phase === 'setup' && step === 'join') return (
    <Shell wide>
      <div className="mb-1 flex items-center gap-2 text-lg font-semibold"><LogIn className="text-brand-600" /> เข้าสู่ระบบ (มีบัญชีอยู่แล้ว)</div>
      <p className="mb-4 text-sm text-slate-500">ดึงข้อมูลของคุณมาที่เครื่องนี้ แล้วใช้<b>รหัสผ่านเดิม</b> — เลือกแหล่งข้อมูล 1 ทาง</p>
      {GD.canUseDrive() && <div className="mb-3 rounded-xl border border-slate-200 p-3">
        <button className="btn-primary w-full justify-center !py-2.5" disabled={gBusy || !gcid.trim()} onClick={driveJoin}>{gBusy ? <Loader2 size={16} className="animate-spin" /> : <Cloud size={16} />} ดึงจาก Google Drive (แนะนำ)</button>
        {!GD.DEFAULT_CLIENT_ID && <input className="inp mt-2 font-mono text-xs" placeholder="Google OAuth Client ID" value={gcid} onChange={e => setGcid(e.target.value)} />}
        <p className="mt-1 text-[11px] text-slate-500">ใช้เมื่อเครื่องเดิมเปิด “Sync อัตโนมัติผ่าน Google Drive” แล้ว — login บัญชี Google เดียวกัน</p>
        {driveFiles && <p className="mt-1 text-xs text-emerald-700">พบ {driveFiles.length} เครื่องใน Drive — ใช้ข้อมูลล่าสุดจาก “{joinEnv?.fromName}”</p>}
      </div>}
      {GD.canUseDrive() && <div className="mb-2 text-center text-xs text-slate-400">— หรือใช้ไฟล์จากเครื่องอื่น —</div>}
      <label className="btn-ghost mb-2 w-full cursor-pointer justify-center !py-2.5"><FileUp size={16} /><input type="file" accept=".json,application/json" className="hidden" onChange={async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const env = JSON.parse(await f.text()); if (env.format === 'surgdb-sync') { setJoinEnv(env); setErr('') } else if (env.format === 'surgdb-encrypted') { setJoinEnv({ ...env, _backup: true, fromName: f.name }); setErr('') } else throw 0 } catch { setErr('ไม่ใช่ไฟล์ Sync (.sdsync.json) หรือไฟล์ backup (.sdbx.json)') } }} />{joinEnv && joinEnv._via !== 'Google Drive' ? (joinEnv._backup ? `✓ ไฟล์ backup: ${joinEnv.fromName}` : `✓ ไฟล์ Sync จาก “${joinEnv.fromName}” (${joinEnv.n} operations)`) : 'ไฟล์ Sync (.sdsync.json) หรือ Backup (.sdbx.json)'}</label>
      <p className="text-[11px] text-slate-500">ไฟล์ Sync: เครื่องเดิม → Settings → Sync → ส่งข้อมูลไปอีกเครื่อง · ไฟล์ Backup: Settings → Backup</p>
      {joinEnv && <div className="mt-3"><PassInput autoFocus value={p1} onChange={setP1} placeholder="รหัสผ่านเดิม (หรือ recovery key)" onEnter={doJoin} /></div>}
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
      <div className="mt-4 flex gap-2">
        <button className="btn-ghost" onClick={() => { setStep('welcome'); setErr(''); setJoinEnv(null); setP1('') }}><ArrowLeft size={15} /> กลับ</button>
        <button className="btn-primary flex-1 justify-center !py-2.5" disabled={!joinEnv || !p1 || busy} onClick={doJoin}>{busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} เข้าสู่ระบบ</button>
      </div>
    </Shell>
  )
  if (phase === 'setup' && step === 'welcome') return (
    <Shell wide>
      <div className="mb-1 text-xl font-semibold">Surgical Database</div>
      <p className="mb-5 text-sm text-slate-500">Case log · outcomes · oncology · competency — ข้อมูลเก็บในเครื่องของคุณ เข้ารหัสทั้งหมด</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <button className="flex flex-col items-start gap-2 rounded-2xl border-2 border-brand-600 bg-brand-50 p-4 text-left hover:bg-brand-100" onClick={() => { setErr(''); setStep('join') }}>
          <LogIn className="text-brand-700" size={26} />
          <span className="text-base font-semibold text-brand-900">เข้าสู่ระบบ</span>
          <span className="text-xs text-slate-600">มีบัญชีแล้ว — ใช้บนเครื่องอื่นอยู่ หรือมีไฟล์ backup · ดึงข้อมูลเดิมมาเครื่องนี้</span>
        </button>
        <button className="flex flex-col items-start gap-2 rounded-2xl border-2 border-slate-200 p-4 text-left hover:border-brand-500 hover:bg-slate-50" onClick={() => { setErr(''); setStep(0) }}>
          <UserPlus className="text-slate-700" size={26} />
          <span className="text-base font-semibold">สมัครใช้งานใหม่</span>
          <span className="text-xs text-slate-600">ผู้ใช้ใหม่ — สร้างฐานข้อมูลส่วนตัวใหม่ ตั้งรหัสผ่าน และรับ Recovery Kit</span>
        </button>
      </div>
      <p className="mt-4 text-[11px] text-slate-400">ไม่แน่ใจ? ถ้าเคยบันทึกเคสในแอปนี้บน iPad / iPhone / คอมพิวเตอร์เครื่องอื่นแล้ว ให้เลือก “เข้าสู่ระบบ” — ถ้าสมัครใหม่ จะได้ฐานข้อมูลแยกที่ว่างเปล่า</p>
    </Shell>
  )
  if (phase === 'setup') {
    if (step === 0) return (
      <Shell wide>
        <Steps n={0} of={4} />
        <button className="mb-2 flex items-center gap-1 text-xs text-slate-400" onClick={() => setStep('welcome')}><ArrowLeft size={13} /> กลับ</button>
        <div className="mb-1 flex items-center gap-2 text-lg font-semibold"><UserPlus className="text-brand-600" size={20} /> สมัครใช้งานใหม่</div>
        <p className="mb-4 text-sm text-slate-500">บันทึก case log, outcome, complication และ competency ของคุณ — ข้อมูลเก็บ<b>ในเครื่องนี้เท่านั้น</b> เข้ารหัสทั้งหมด ไม่ส่งออกอินเทอร์เน็ต</p>
        {legacyInfo?.operations > 0 && <div className="mb-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">พบข้อมูลจากเวอร์ชันก่อน ({legacyInfo.operations} operations, {legacyInfo.patients} patients) — จะถูกย้ายเข้าที่เก็บแบบเข้ารหัส แล้ว<b>ลบสำเนาที่ไม่เข้ารหัสทิ้ง</b></div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2"><span className="lbl">ชื่อ-นามสกุล *</span><input autoFocus className="inp" value={prof.name} onChange={e => P('name', e.target.value)} placeholder="เช่น นพ. สมชาย ใจดี" /></label>
          <label className="block sm:col-span-2"><span className="lbl">Email (ไม่บังคับ)</span><input type="email" className="inp" value={prof.email} onChange={e => P('email', e.target.value)} placeholder="ใช้ระบุผู้จัดทำใน export / audit log — ไม่ใช้รีเซ็ตรหัสผ่าน" /></label>
          <label className="block"><span className="lbl">บทบาท</span><select className="inp" value={prof.role} onChange={e => P('role', e.target.value)}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
          <label className="block"><span className="lbl">Subspecialty หลัก</span><select className="inp" value={prof.unit} onChange={e => P('unit', e.target.value)}>{SUBSPECIALTIES.map(r => <option key={r}>{r}</option>)}</select></label>
          <label className="block"><span className="lbl">โรงพยาบาล / ภาควิชา</span><input className="inp" value={prof.institution} onChange={e => P('institution', e.target.value)} /></label>
          <label className="block"><span className="lbl">Site code (ไม่บังคับ)</span><input className="inp font-mono uppercase" value={prof.siteCode} onChange={e => P('siteCode', cleanSite(e.target.value))} placeholder="เช่น CNMI" /></label>
        </div>
        {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
        <button className="mt-3 w-full text-center text-xs text-slate-500 underline" onClick={() => { setErr(''); setStep('join') }}>มีบัญชีอยู่แล้ว? เข้าสู่ระบบแทน</button>
        <button className="btn-primary mt-3 w-full justify-center !py-2.5" onClick={() => { if (!prof.name.trim()) return setErr('กรุณาใส่ชื่อ'); if (prof.email && !/^\S+@\S+\.\S+$/.test(prof.email.trim())) return setErr('รูปแบบ email ไม่ถูกต้อง'); setErr(''); setStep(1) }}>ถัดไป <ArrowRight size={16} /></button>
      </Shell>
    )
    return (
      <Shell wide>
        <Steps n={1} of={4} />
        <div className="mb-1 flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="text-brand-600" /> ตั้งรหัสผ่าน</div>
        <p className="mb-4 text-sm text-slate-500">ใช้ปลดล็อกทุกครั้งที่เปิดแอป และถอดรหัสข้อมูล (AES-256) — ขั้นถัดไปจะได้ <b>Recovery key</b> ไว้กู้คืนถ้าลืมรหัสผ่าน</p>
        <div className="space-y-3">
          <div><PassInput autoFocus value={p1} onChange={setP1} placeholder="รหัสผ่าน (≥ 8 ตัว — แนะนำเป็นวลี เช่น 3 คำ + ตัวเลข)" /><Strength p={p1} /></div>
          <PassInput value={p2} onChange={setP2} placeholder="ยืนยันรหัสผ่าน" onEnter={doSetup} />
          <label className="block"><span className="lbl">เตือนให้ backup ทุก</span><select className="inp" value={prof.backupRemindDays} onChange={e => P('backupRemindDays', +e.target.value)}>{[[7, '7 วัน (แนะนำ)'], [14, '14 วัน'], [30, '30 วัน'], [0, 'ไม่เตือน']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {err && <p className="text-sm text-rose-600">{err}</p>}
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => { setErr(''); setStep(0) }}><ArrowLeft size={15} /> กลับ</button>
            <button className="btn-primary flex-1 justify-center !py-2.5" disabled={busy} onClick={doSetup}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />} เข้ารหัสและสร้าง Recovery key</button>
          </div>
        </div>
      </Shell>
    )
  }

  // ── locked ──
  return (
    <Shell>
      <div className="mb-1 flex items-center gap-2 text-lg font-semibold"><Lock className="text-brand-600" /> {lockReason === 'auto' ? 'ล็อกอัตโนมัติ (ไม่ได้ใช้งาน)' : 'เข้าสู่ระบบ'}</div>
      {device?.hint?.name && !forgot && <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-50 p-3"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 text-lg font-bold text-white">{device.hint.name.replace(/^(นพ\.|พญ\.|ดร\.|Dr\.?)\s*/i, '').trim().slice(0, 1)}</div><div><div className="font-semibold">{device.hint.name}</div>{device.hint.email && <div className="text-xs text-slate-500">{device.hint.email}</div>}</div></div>}
      {lockReason === 'logout' && !forgot && <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">ออกจากระบบเรียบร้อย — ข้อมูลบันทึกและเข้ารหัสแล้ว</p>}
      {!forgot && <>
        <p className="mb-4 text-sm text-slate-500">ใส่รหัสผ่านเพื่อเข้าใช้งาน</p>
        <div className="space-y-3">
          <PassInput autoFocus value={p1} onChange={setP1} placeholder="รหัสผ่าน" onEnter={doUnlock} />
          {err && <p className="text-sm text-rose-600">{err}{fails >= 3 ? ` (ผิด ${fails} ครั้ง)` : ''}</p>}
          <button className="btn-primary w-full justify-center !py-2.5" disabled={busy || !!wait || !p1} onClick={doUnlock}>{busy ? <><Loader2 size={16} className="animate-spin" /> กำลังถอดรหัส…</> : wait ? `รอ ${wait} วินาที` : <><KeyRound size={16} /> เข้าสู่ระบบ</>}</button>
          <div className="flex justify-between text-xs"><button className="text-slate-400 hover:text-slate-600" onClick={() => { setForgot('menu'); setErr(''); setP1('') }}>ลืมรหัสผ่าน?</button><button className="text-slate-400 hover:text-slate-600" onClick={() => { setForgot('other'); setErr(''); setP1('') }}>ไม่ใช่คุณ? ใช้บัญชีอื่น</button></div>
        </div>
      </>}
      {forgot === 'menu' && <div className="mt-3 space-y-2">
        <button className="flex w-full items-start gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-brand-500 hover:bg-brand-50" onClick={() => setForgot('rk')}><LifeBuoy className="mt-0.5 shrink-0 text-brand-600" size={20} /><span><span className="block text-sm font-semibold">ใช้ Recovery key</span><span className="block text-xs text-slate-500">จาก Recovery Kit ที่ได้ตอนตั้งค่า → ตั้งรหัสผ่านใหม่ ข้อมูลอยู่ครบ</span></span></button>
        <button className="flex w-full items-start gap-3 rounded-xl border border-rose-200 p-3 text-left hover:bg-rose-50" onClick={() => setForgot('wipe')}><AlertTriangle className="mt-0.5 shrink-0 text-rose-600" size={20} /><span><span className="block text-sm font-semibold text-rose-700">ไม่มี Recovery key</span><span className="block text-xs text-slate-500">ต้องลบข้อมูลในเครื่อง แล้ว restore จากไฟล์ backup</span></span></button>
        <button className="w-full text-center text-xs text-slate-400" onClick={() => setForgot('')}>← กลับไปใส่รหัสผ่าน</button>
      </div>}
      {forgot === 'rk' && <div className="mt-3 space-y-3">
        <label className="block"><span className="lbl">Recovery key</span><input autoFocus className="inp font-mono uppercase" value={rk} onChange={e => setRk(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" /></label>
        <div><PassInput value={p1} onChange={setP1} placeholder="รหัสผ่านใหม่ (≥ 8 ตัว)" /><Strength p={p1} /></div>
        <PassInput value={p2} onChange={setP2} placeholder="ยืนยันรหัสผ่านใหม่" onEnter={doRecover} />
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <button className="btn-primary w-full justify-center !py-2.5" disabled={busy || !rk} onClick={doRecover}>{busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />} ตั้งรหัสผ่านใหม่และปลดล็อก</button>
        <button className="w-full text-center text-xs text-slate-400" onClick={() => setForgot('menu')}>← กลับ</button>
      </div>}
      {forgot === 'other' && <div className="mt-3 space-y-3 text-sm">
        <div className="flex gap-2 rounded-lg bg-slate-50 p-3 text-slate-600"><Users size={18} className="shrink-0 text-slate-500" /><div>แอปบน browser นี้ใช้ได้<b>ทีละ 1 บัญชี</b> (ข้อมูลเข้ารหัสของบัญชีเดิมเก็บอยู่ในเครื่องนี้) · ถ้าจะใช้บัญชีอื่น / สมัครใหม่ ต้องลบข้อมูลบัญชีเดิมออกจากเครื่องนี้ก่อน<br /><span className="text-xs text-slate-500">ข้อมูลบัญชีเดิมไม่หายถ้ามีใน Google Drive, เครื่องอื่น หรือไฟล์ backup — เจ้าของเข้าสู่ระบบกลับมาได้ภายหลัง</span><br /><span className="text-xs text-slate-500">ทางเลือก: ใช้ browser อื่น (เช่น Edge ↔ Chrome) หรือ Chrome profile อื่น สำหรับอีกบัญชี โดยไม่ต้องลบ</span></div></div>
        <button className="btn-ghost w-full justify-center text-rose-700" onClick={() => setForgot('wipe')}>ลบบัญชีนี้ออกจากเครื่องนี้…</button>
        <button className="w-full text-center text-xs text-slate-400" onClick={() => setForgot('')}>← กลับไปเข้าสู่ระบบ</button>
      </div>}
      {forgot === 'wipe' && <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
        <p className="flex gap-1"><AlertTriangle size={14} className="shrink-0" /> ลบข้อมูลบัญชีนี้ในเครื่องนี้ → กลับไปหน้าแรก (เข้าสู่ระบบ / สมัครใหม่) · กู้คืนได้จาก Google Drive, เครื่องอื่น หรือไฟล์ backup เท่านั้น</p>
        <input className="inp mt-2 !py-1" placeholder="พิมพ์ DELETE เพื่อยืนยัน" value={wipeTxt} onChange={e => setWipeTxt(e.target.value)} />
        <button className="btn mt-2 w-full justify-center bg-rose-600 text-white" disabled={wipeTxt !== 'DELETE'} onClick={() => security.wipeEverything()}>ลบข้อมูลทั้งหมดในเครื่องนี้</button>
        <button className="mt-2 w-full text-center text-xs text-slate-500" onClick={() => setForgot('')}>← กลับ</button>
      </div>}
    </Shell>
  )
}

function Shell({ children, wide }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-ink-900 p-4">
      <div className={`w-full ${wide ? 'max-w-lg' : 'max-w-md'} rounded-2xl bg-white p-6 shadow-xl`}>
        <div className="mb-5 text-xs font-medium uppercase tracking-wider text-slate-400">Surgical Database · {buildLabel}</div>
        {children}
        <p className="mt-5 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-400"><ShieldCheck size={13} /> ข้อมูลเข้ารหัส AES-256 ในเครื่องของคุณ · ไม่มี server กลาง</p>
      </div>
    </div>
  )
}
