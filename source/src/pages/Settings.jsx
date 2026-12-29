import * as Drive from '../lib/driveEngine'
import { useRef, useState } from 'react'
import { Upload, Download, Database, Users, ListChecks, History, AlertTriangle, Plus, Trash2, Loader2, CheckCircle2, ShieldCheck, Lock, KeyRound, PlayCircle } from 'lucide-react'
import { isSealed, passStrength } from '../lib/crypto'
import { useDB } from '../lib/store'
import { importLegacyWorkbook, mergeImport } from '../lib/importExcel'
import { download } from '../lib/exportExcel'
import { SUBSPECIALTIES, DEFAULT_CATALOG, COMPLICATION_CATEGORIES } from '../lib/constants'
import { Card, Field, Select, Modal } from '../components/ui'
import { ROLE_PAGES } from '../App'
import ImportWizard from '../components/ImportWizard'
import SyncPage from './SyncPage'
import ProcFieldsSettings from '../components/ProcFieldsSettings'
import CalendarSettings from '../components/CalendarSettings'
import { buildLabel } from '../lib/version'
import { RecoveryKitPanel } from '../components/LockScreen'

export default function Settings({ tab = '' }) {
  const { db, actions, derived, role, go } = useDB()
  const isAdmin = ['Department Admin', 'Surgeon', 'Subspecialty Admin'].includes(role)
  const TABS = [['', 'ทั่วไป'], ['fields', 'ข้อมูลเฉพาะหัตถการ'], ['sync', 'Sync & Calendar']]
  const head = (
    <div>
      <h1 className="text-2xl font-bold">Settings</h1>
      <p className="text-sm text-slate-500">ข้อมูลเก็บใน browser ของเครื่องนี้แบบเข้ารหัส AES-256 · {derived.length} operations · {db.patients.length} patients · {buildLabel}</p>
      <div className="mt-3 flex gap-1 border-b border-slate-200">{TABS.map(([k, l]) => <button key={k} onClick={() => go(k ? `settings/${k}` : 'settings')} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>)}</div>
    </div>)
  if (tab === 'sync') return <div className="space-y-4">{head}<CalendarSettings /><SyncPage embedded /></div>
  if (tab === 'fields') return <div className="space-y-4">{head}<ProcFieldsSettings /></div>
  return (
    <div className="space-y-4">
      {head}
      {isAdmin && <ImportWizard />}
      <SecurityCard />
      <BackupCard />
      <UserCard />
      {isAdmin && <SurgeonsCard />}
      {isAdmin && <CausesCard />}
      {isAdmin && <CatalogCard />}
      <AuditCard />
      {role === 'Department Admin' || role === 'Surgeon' ? <DangerCard /> : null}
    </div>
  )
}

const Stat = ({ k, v }) => <div className="rounded-lg bg-white p-2"><div className="text-xs text-slate-500">{k}</div><div className="tnum text-lg font-bold">{v}</div></div>

function BackupCard() {
  const { db, actions, security } = useDB()
  const file = useRef()
  const [plain, setPlain] = useState(false)
  const [restoreEnv, setRestoreEnv] = useState(null), [rp, setRp] = useState(''), [rerr, setRerr] = useState(''), [busy, setBusy] = useState(false)
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const backup = async () => {
    if (plain) {
      if (!confirm('Backup แบบไม่เข้ารหัส: ใครเปิดไฟล์ก็อ่าน HN / ชื่อผู้ป่วยได้ — ยืนยัน?')) return
      download(new Blob([JSON.stringify(db)], { type: 'application/json' }), `SurgicalDB_backup_UNENCRYPTED_${stamp()}.json`)
      actions.logEvent('EXPORT', 'backup', 'UNENCRYPTED full backup downloaded')
    } else {
      const env = await security.sealBackup(db)
      download(new Blob([JSON.stringify({ ...env, created: new Date().toISOString(), note: 'Surgical Database encrypted backup — restore in the app with the passphrase in use at backup time' })], { type: 'application/json' }), `SurgicalDB_backup_${stamp()}.sdbx.json`)
      actions.logEvent('EXPORT', 'backup', 'Encrypted full backup downloaded')
    }
    actions.markBackup()
  }
  const doRestore = d => { if (!d.operations || !d.patients) throw new Error('ไม่ใช่ไฟล์ backup ของระบบนี้'); if (confirm(`Restore ${d.operations.length} operations บนเครื่องนี้?\n\nข้อมูลในเครื่องนี้จะถูกแทนที่ด้วยไฟล์ backup แล้วรวมเคสที่ใหม่กว่าจากเครื่องอื่นกลับมาเมื่อ sync — ไม่ลบข้อมูลในเครื่องอื่น\n(ถ้าต้องการให้ทุกเครื่องตามเครื่องนี้ ให้กด “ใช้ข้อมูลเครื่องนี้เป็นหลัก” ในหน้า Sync หลัง restore)`)) security.restoreLocal(d, 'restore from backup').then(() => Drive.syncNow()).catch(x => alert(x.message)) }
  const restore = async e => {
    const f = e.target.files[0]; if (!f) return
    try { const d = JSON.parse(await f.text()); if (isSealed(d)) { setRestoreEnv(d); setRp(''); setRerr('') } else doRestore(d) } catch (x) { alert(x.message) } finally { e.target.value = '' }
  }
  const unlockRestore = async () => { setBusy(true); setRerr(''); try { const d = await security.openBackup(restoreEnv, rp); setRestoreEnv(null); doRestore(d) } catch (x) { setRerr(x.message) } finally { setBusy(false) } }
  return (
    <Card title={<span className="flex items-center gap-2"><Database size={16} /> Backup & Restore</span>} subtitle={`ควร backup อย่างน้อยสัปดาห์ละครั้งไปยัง drive ของโรงพยาบาล · ล่าสุด: ${db.settings.lastBackupAt ? new Date(db.settings.lastBackupAt).toLocaleString() : 'ยังไม่เคย'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={backup}>{plain ? <Download size={15} /> : <Lock size={15} />} Backup ทั้งหมด{plain ? ' (ไม่เข้ารหัส)' : ' (เข้ารหัส)'}</button>
        <input ref={file} type="file" accept=".json" className="hidden" onChange={restore} />
        <button className="btn-ghost" onClick={() => file.current.click()}><Upload size={15} /> Restore จาก backup</button>
        <label className="ml-2 flex items-center gap-1.5 text-xs text-slate-500"><input type="checkbox" checked={plain} onChange={e => setPlain(e.target.checked)} /> ไม่เข้ารหัส (ไม่แนะนำ)</label>
      </div>
      <p className="mt-2 text-xs text-slate-500">ไฟล์ .sdbx.json เข้ารหัส — restore ได้ด้วยรหัสผ่าน <b>หรือ</b> Recovery key ที่ใช้อยู่ตอนสร้าง backup</p>
      {restoreEnv && <div className="mt-3 max-w-md rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="mb-2 text-sm font-medium">ไฟล์ backup เข้ารหัส — ใส่รหัสผ่าน หรือ Recovery key ตอนสร้าง backup</div>
        <div className="flex gap-2"><input type="password" autoFocus className="inp" value={rp} onChange={e => setRp(e.target.value)} onKeyDown={e => e.key === 'Enter' && unlockRestore()} /><button className="btn-primary" disabled={!rp || busy} onClick={unlockRestore}>{busy ? <Loader2 size={14} className="animate-spin" /> : 'ถอดรหัส'}</button><button className="btn-ghost" onClick={() => setRestoreEnv(null)}>ยกเลิก</button></div>
        {rerr && <p className="mt-1 text-xs text-rose-600">{rerr}</p>}
      </div>}
    </Card>
  )
}

function SecurityCard() {
  const { db, actions, security } = useDB()
  const [o, setO] = useState(''), [n1, setN1] = useState(''), [n2, setN2] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const change = async () => {
    setErr(''); setMsg('')
    if (n1.length < 8) return setErr('รหัสใหม่อย่างน้อย 8 ตัวอักษร')
    if (n1 !== n2) return setErr('รหัสใหม่ทั้งสองช่องไม่ตรงกัน')
    setBusy(true)
    try { await security.changePassphrase(o, n1); setMsg('เปลี่ยนรหัสผ่านแล้ว — Recovery key เดิมยังใช้ได้'); setO(''); setN1(''); setN2('') } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const [rkPass, setRkPass] = useState(''), [rkErr, setRkErr] = useState(''), [newRk, setNewRk] = useState(null), [rkBusy, setRkBusy] = useState(false)
  const regen = async () => { setRkErr(''); setRkBusy(true); try { setNewRk(await security.newRecoveryKit(rkPass)); setRkPass('') } catch (x) { setRkErr(x.message) } finally { setRkBusy(false) } }
  return (
    <Card title={<span className="flex items-center gap-2"><ShieldCheck size={16} /> ความปลอดภัย</span>} subtitle="ข้อมูลในเครื่องเข้ารหัส AES-256-GCM (key จาก PBKDF2-SHA256 600,000 รอบ) · รหัสผ่านไม่ถูกเก็บไว้ที่ใด">
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="lbl">ล็อกอัตโนมัติเมื่อไม่ใช้งาน</div>
          <Select value={String(db.settings.autoLockMin ?? 10)} onChange={v => actions.setSettings({ autoLockMin: +v })} options={[['5', '5 นาที'], ['10', '10 นาที'], ['15', '15 นาที'], ['30', '30 นาที'], ['60', '60 นาที'], ['0', 'ไม่ล็อกอัตโนมัติ (ไม่แนะนำ)']].map(([value, label]) => ({ value, label }))} placeholder="—" />
          <p className="mt-1 text-xs text-slate-500">แนะนำ 5–10 นาทีสำหรับเครื่องที่ใช้ร่วมกันใน รพ.</p>
          <button className="btn-ghost mt-3" onClick={() => { location.hash = 'dashboard'; security.lock('logout') }}><Lock size={14} /> ออกจากระบบ (Log out)</button>
        </div>
        <div className="space-y-2">
          <div className="lbl">เปลี่ยนรหัสผ่าน</div>
          <input type="password" className="inp" placeholder="รหัสผ่านปัจจุบัน" value={o} onChange={e => setO(e.target.value)} autoComplete="current-password" />
          <input type="password" className="inp" placeholder="รหัสผ่านใหม่ (≥ 8 ตัว)" value={n1} onChange={e => setN1(e.target.value)} autoComplete="new-password" />
          <div className="flex gap-1">{[0, 1, 2, 3].map(i => <div key={i} className={`h-1 flex-1 rounded ${i < passStrength(n1) ? 'bg-emerald-500' : 'bg-slate-200'}`} />)}</div>
          <input type="password" className="inp" placeholder="ยืนยันรหัสผ่านใหม่" value={n2} onChange={e => setN2(e.target.value)} autoComplete="new-password" />
          {err && <p className="text-xs text-rose-600">{err}</p>}{msg && <p className="text-xs text-emerald-700">{msg}</p>}
          <button className="btn-primary" disabled={!o || !n1 || busy} onClick={change}>{busy ? <Loader2 size={14} className="animate-spin" /> : null} เปลี่ยนรหัสผ่าน</button>
        </div>
      </div>
      <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
        <div>
          <div className="lbl">Recovery Kit (กู้รหัสผ่าน)</div>
          <p className="text-xs text-slate-500">ออกให้ล่าสุด: {db.settings.recoveryKitAt ? new Date(db.settings.recoveryKitAt).toLocaleString() : '—'} · สร้างใหม่เมื่อทำ key หาย หรือสงสัยว่ารั่ว — <b>key เดิมจะใช้ไม่ได้ทันที</b> (backup ที่สร้างก่อนหน้ายังเปิดด้วย key เดิมหรือรหัสผ่านตอนนั้น)</p>
          <div className="mt-2 flex gap-2"><input type="password" className="inp" placeholder="ใส่รหัสผ่านปัจจุบัน" value={rkPass} onChange={e => setRkPass(e.target.value)} /><button className="btn-ghost shrink-0" disabled={!rkPass || rkBusy} onClick={regen}>{rkBusy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} สร้าง Recovery Kit ใหม่</button></div>
          {rkErr && <p className="mt-1 text-xs text-rose-600">{rkErr}</p>}
        </div>
        <div>
          <div className="lbl">เตือนให้ backup ทุก</div>
          <Select value={String(db.settings.backupRemindDays ?? 7)} onChange={v => actions.setSettings({ backupRemindDays: +v })} options={[['7', '7 วัน'], ['14', '14 วัน'], ['30', '30 วัน'], ['0', 'ไม่เตือน']].map(([value, label]) => ({ value, label }))} placeholder="—" />
          <p className="mt-1 text-xs text-slate-500">แสดงแถบเตือนด้านบนเมื่อไม่ได้ backup เกินกำหนด</p>
        </div>
      </div>
      {newRk && <Modal open title="Recovery Kit ใหม่" onClose={() => {}}><div className="max-w-md"><RecoveryKitPanel rk={newRk} settings={db.settings} onDone={() => setNewRk(null)} doneLabel="บันทึกเก็บไว้แล้ว" /></div></Modal>}
    </Card>
  )
}

function UserCard() {
  const { db, actions } = useDB()
  return (
    <Card title={<span className="flex items-center gap-2"><Users size={16} /> ผู้ใช้ปัจจุบัน & Role</span>} subtitle="Prototype: role จำลองสิทธิ์ใน UI (RBAC จริงบังคับที่ server ในเวอร์ชัน production)">
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="ผู้ใช้"><Select value={db.settings.currentSurgeonId} onChange={v => actions.setSettings({ currentSurgeonId: v })} options={db.surgeons.map(s => ({ value: s.id, label: `${s.name} (${s.id})` }))} placeholder="—" /></Field>
        <Field label="Role"><Select value={db.settings.currentRole} onChange={v => actions.setSettings({ currentRole: v })} options={Object.keys(ROLE_PAGES)} placeholder="—" /></Field>
        <Field label="Institution / Department"><input className="inp" defaultValue={db.settings.institution} onBlur={e => actions.setSettings({ institution: e.target.value })} /></Field>
        <Field label="Site code (multicenter)" hint="A–Z/0–9 ≤10 ตัว เช่น CNMI, RAMA — ใช้นำหน้า ID ตอน export"><input className="inp font-mono uppercase" placeholder="เช่น CNMI" defaultValue={db.settings.siteCode || ''} onBlur={e => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10); e.target.value = v; if (v !== (db.settings.siteCode || '')) actions.setSettings({ siteCode: v }) }} /></Field>
      </div>
      <table className="mt-3 w-full text-xs"><tbody>
        {[['Surgeon', 'สร้าง/แก้ไข record ของตัวเอง'], ['Subspecialty Admin', 'review/แก้ไข record ใน unit ตัวเอง'], ['Department Admin', 'จัดการทุก record'], ['Department Head', 'ดู dashboard & report (read-only), export de-identified'], ['Researcher', 'export de-identified dataset เท่านั้น']].map(([r, d]) => <tr key={r}><td className="td font-semibold">{r}</td><td className="td text-slate-600">{d}</td></tr>)}
      </tbody></table>
    </Card>
  )
}

function SurgeonsCard() {
  const { db, actions } = useDB()
  const [n, setN] = useState({ name: '', unit: '', role: 'Surgeon' })
  return (
    <Card title={<span className="flex items-center gap-2"><Users size={16} /> Surgeons</span>} pad={false}>
      <table className="w-full">
        <thead className="bg-slate-50"><tr><th className="th">ID</th><th className="th">Name</th><th className="th">Unit</th><th className="th">Role</th><th className="th">Active</th></tr></thead>
        <tbody>{db.surgeons.map(s => (
          <tr key={s.id}><td className="td font-mono text-xs">{s.id}</td>
            <td className="td"><input className="inp !py-1" defaultValue={s.name} onBlur={e => e.target.value !== s.name && actions.saveSurgeon({ ...s, name: e.target.value })} /></td>
            <td className="td"><Select value={s.unit} onChange={v => actions.saveSurgeon({ ...s, unit: v })} options={SUBSPECIALTIES} /></td>
            <td className="td"><Select value={s.role} onChange={v => actions.saveSurgeon({ ...s, role: v })} options={Object.keys(ROLE_PAGES)} /></td>
            <td className="td"><input type="checkbox" checked={s.active !== false} onChange={e => actions.saveSurgeon({ ...s, active: e.target.checked })} /></td></tr>))}
          <tr className="bg-slate-50/60"><td className="td text-xs text-slate-400">new</td>
            <td className="td"><input className="inp !py-1" placeholder="ชื่อ surgeon" value={n.name} onChange={e => setN({ ...n, name: e.target.value })} /></td>
            <td className="td"><Select value={n.unit} onChange={v => setN({ ...n, unit: v })} options={SUBSPECIALTIES} /></td>
            <td className="td"><Select value={n.role} onChange={v => setN({ ...n, role: v })} options={Object.keys(ROLE_PAGES)} /></td>
            <td className="td"><button className="btn-primary" disabled={!n.name} onClick={() => { actions.saveSurgeon(n); setN({ name: '', unit: '', role: 'Surgeon' }) }}><Plus size={14} /> เพิ่ม</button></td></tr>
        </tbody>
      </table>
    </Card>
  )
}

function ModulesCard() {
  const { db, actions } = useDB()
  return (
    <Card title={<span className="flex items-center gap-2"><ListChecks size={16} /> Specialty modules</span>} subtitle="เปิด/ปิดตัวแปรเฉพาะของแต่ละ subspecialty ใน New Operation (step 5)">
      <div className="flex flex-wrap gap-4">{SUBSPECIALTIES.map(s => (
        <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={db.settings.specialtyEnabled?.[s] !== false} onChange={e => actions.setSettings({ specialtyEnabled: { ...db.settings.specialtyEnabled, [s]: e.target.checked } })} />{s}</label>
      ))}</div>
    </Card>
  )
}

function CatalogCard() {
  const { db, actions, derived } = useDB()
  const [cat, setCat] = useState(db.catalog)
  const dirty = JSON.stringify(cat) !== JSON.stringify(db.catalog)
  const upd = (i, patch) => setCat(c => c.map((x, j) => j === i ? { ...x, ...patch } : x))
  const count = c => { try { const re = new RegExp(c.match, 'i'); return derived.filter(o => re.test(o.operationName || '')).length } catch { return 'regex error' } }
  return (
    <Card title={<span className="flex items-center gap-2"><ListChecks size={16} /> Procedure catalog & targets</span>} subtitle="ใช้ auto-count ใน Competency และ filter “Procedure” — match = keyword/regex บนชื่อ operation (ใช้ | คั่นหลายคำ)"
      right={<div className="flex gap-2">{dirty && <button className="btn-primary" onClick={() => actions.setCatalog(cat)}>บันทึก catalog</button>}<button className="btn-ghost" onClick={() => confirm('คืนค่า catalog เริ่มต้น?') && setCat(DEFAULT_CATALOG)}>Reset default</button></div>} pad={false}>
      <div className="max-h-[480px] overflow-y-auto">
        <table className="w-full">
          <thead className="sticky top-0 bg-slate-50"><tr><th className="th">Group</th><th className="th">Name</th><th className="th">Target</th><th className="th">Match keywords (regex)</th><th className="th">Unit only</th><th className="th text-right">Matches</th><th className="th"></th></tr></thead>
          <tbody>{cat.map((c, i) => (
            <tr key={c.id}>
              <td className="td"><input className="inp !py-1 !text-xs" value={c.group} onChange={e => upd(i, { group: e.target.value })} /></td>
              <td className="td"><input className="inp !py-1" value={c.name} onChange={e => upd(i, { name: e.target.value })} /></td>
              <td className="td"><input type="number" className="inp !w-16 !py-1" value={c.target} onChange={e => upd(i, { target: +e.target.value })} /></td>
              <td className="td"><input className="inp !py-1 font-mono !text-xs" value={c.match} onChange={e => upd(i, { match: e.target.value })} /></td>
              <td className="td"><Select className="!py-1 !text-xs" value={c.unit} onChange={v => upd(i, { unit: v || undefined })} options={SUBSPECIALTIES} placeholder="any" /></td>
              <td className="td tnum text-right text-xs">{count(c)}</td>
              <td className="td"><button className="text-rose-600" onClick={() => setCat(cat.filter((_, j) => j !== i))}><Trash2 size={14} /></button></td>
            </tr>))}</tbody>
        </table>
      </div>
      <div className="p-3"><button className="btn-ghost" onClick={() => setCat([...cat, { id: `c${Date.now()}`, group: 'Other', name: 'New procedure', target: 5, match: '' }])}><Plus size={14} /> เพิ่ม procedure</button></div>
    </Card>
  )
}

function AuditCard() {
  const { db } = useDB()
  const [n, setN] = useState(30)
  return (
    <Card title={<span className="flex items-center gap-2"><History size={16} /> Audit log</span>} subtitle={`${db.audit.length} events — create / update / delete / import / export`} pad={false}>
      <div className="max-h-96 overflow-y-auto"><table className="w-full">
        <thead className="sticky top-0 bg-slate-50"><tr><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Entity</th><th className="th">Detail</th></tr></thead>
        <tbody>{db.audit.slice(0, n).map((a, i) => (
          <tr key={i}><td className="td tnum whitespace-nowrap text-xs">{new Date(a.ts).toLocaleString()}</td><td className="td text-xs">{a.user}<div className="text-slate-400">{a.role}</div></td>
            <td className="td"><span className={`chip ${a.action === 'DELETE' ? 'bg-rose-50 text-rose-700' : a.action === 'CREATE' ? 'bg-brand-50 text-brand-700' : a.action === 'EXPORT' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>{a.action}</span></td>
            <td className="td font-mono text-xs">{a.entity} {a.entityId !== '-' ? a.entityId : ''}</td><td className="td text-xs">{a.summary}</td></tr>))}</tbody>
      </table></div>
      {db.audit.length > n && <div className="p-3"><button className="btn-ghost" onClick={() => setN(n + 100)}>แสดงเพิ่ม</button></div>}
    </Card>
  )
}

function DangerCard() {
  const { actions, db } = useDB()
  const demoN = db.operations.filter(o => o.source === 'DEMO').length
  const [open, setOpen] = useState(false), [txt, setTxt] = useState('')
  return (
    <Card title={<span className="flex items-center gap-2 text-rose-700"><AlertTriangle size={16} /> Danger zone</span>}>
      <div className="flex flex-wrap gap-2">
        <button className="btn-danger" onClick={() => setOpen(true)}>ลบข้อมูลทั้งหมดในเครื่องนี้</button>
        {demoN > 0 && <button className="btn-ghost" onClick={() => confirm(`ลบข้อมูลตัวอย่าง ${demoN} เคส (HN DEMO-xxxx)?`) && actions.removeDemo()}><PlayCircle size={14} /> ลบข้อมูลตัวอย่าง ({demoN})</button>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="ลบข้อมูลทั้งหมด">
        <p className="text-sm">ลบ operations, patients, complications, reflections ทั้งหมดใน browser นี้ — <b>ย้อนกลับไม่ได้</b> ถ้าไม่มี backup พิมพ์ <code>DELETE</code> เพื่อยืนยัน</p>
        <input className="inp mt-3" value={txt} onChange={e => setTxt(e.target.value)} />
        <div className="mt-3 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setOpen(false)}>ยกเลิก</button><button className="btn bg-rose-600 text-white" disabled={txt !== 'DELETE'} onClick={() => { actions.mutate(d => { d.patients = []; d.operations = []; d.complications = []; d.reflections = []; d.selfScores = {} }, 'RESET all clinical data'); setOpen(false) }}>ลบทั้งหมด</button></div>
      </Modal>
    </Card>
  )
}

function CausesCard() {
  const { db, actions, derived } = useDB()
  const [txt, setTxt] = useState('')
  const custom = db.settings.customCauses || []
  const used = name => derived.reduce((a, o) => a + o.cxs.filter(c => c.type === name).length, 0)
  return (
    <Card title={<span className="flex items-center gap-2"><ListChecks size={16} /> Complication causes</span>} subtitle="รายการ “Cause” ในหน้า Postoperative complications — เพิ่มคำเองได้ (หรือเพิ่มจากฟอร์มโดยเลือก “➕ เพิ่ม cause ใหม่…”)">
      <div className="mb-3 flex flex-wrap gap-1.5">{COMPLICATION_CATEGORIES.map(c => <span key={c} className="chip bg-slate-100 text-slate-600">{c}</span>)}</div>
      <div className="lbl">Causes ที่เพิ่มเอง ({custom.length})</div>
      <div className="mb-3 flex flex-wrap gap-1.5">{custom.length ? custom.map(c => (
        <span key={c} className="chip gap-1 bg-brand-50 text-brand-700">{c} <span className="text-slate-400">({used(c)})</span>
          <button title="ลบออกจากรายการ (event เดิมยังเก็บค่านี้ไว้)" className="ml-0.5 text-rose-500 hover:text-rose-700" onClick={() => confirm(`ลบ "${c}" ออกจากรายการ? event ที่ใช้อยู่ ${used(c)} รายการจะยังคงค่าเดิม`) && actions.removeCause(c)}><Trash2 size={11} /></button></span>
      )) : <span className="text-xs text-slate-400">ยังไม่มี</span>}</div>
      <div className="flex max-w-md gap-2"><input className="inp" placeholder="เช่น Chyle ascites, Pancreatitis" value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => e.key === 'Enter' && txt.trim() && (actions.addCause(txt), setTxt(''))} /><button className="btn-primary" disabled={!txt.trim()} onClick={() => { actions.addCause(txt); setTxt('') }}><Plus size={14} /> เพิ่ม</button></div>
    </Card>
  )
}
