import { useEffect, useMemo, useState } from 'react'
import { LayoutDashboard, Table2, PlusCircle, BarChart3, Download, Settings as Cog, Trophy, Stethoscope, Ribbon, ScanText, Lock, CheckCircle2, Loader2, ShieldAlert, LogOut, ArrowLeftRight, Zap, Plus, RefreshCw } from 'lucide-react'
import { useDBProvider, Ctx } from './lib/store'
import { buildDerived } from './lib/stats'
import Dashboard from './pages/Dashboard'
import DashboardV2 from './pages/DashboardV2'
import Registry from './pages/Registry'
import OperationForm from './pages/OperationForm'
import Analytics from './pages/Analytics'
import Competency from './pages/Competency'
import Oncology from './pages/Oncology'
import ScanReport from './pages/ScanReport'
import ExportPage from './pages/ExportPage'
import Settings from './pages/Settings'
import LockScreen from './components/LockScreen'
import * as Drive from './lib/driveEngine'
import QuickEntry from './pages/QuickEntry'
import { lastMode } from './components/EntryModeSwitch'
import { checkUpdate } from './lib/version'
import { getToken, silentRedirect, canUseDrive, peekIntent, takeIntent } from './lib/gdrive'
import DriveBadge from './components/DriveBadge'

const NAV = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['registry', 'Patient Registry', Table2],
  ['new', 'บันทึกเคสใหม่', PlusCircle],
  ['analytics', 'Analytics', BarChart3],
  ['oncology', 'Oncological Outcomes', Ribbon],
  ['scan', 'Scan Documents', ScanText],
  ['competency', 'Competency & Log', Trophy],
  ['export', 'Export Data', Download],
  ['settings', 'Settings & Users', Cog],
]
// What each role may open (prototype RBAC — enforced server-side in production)
export const ROLE_PAGES = {
  'Surgeon': ['dashboard', 'quick', 'registry', 'new', 'analytics', 'oncology', 'scan', 'competency', 'export', 'sync', 'settings'],
  'Subspecialty Admin': ['dashboard', 'quick', 'registry', 'new', 'analytics', 'oncology', 'scan', 'competency', 'export', 'sync', 'settings'],
  'Department Admin': ['dashboard', 'quick', 'registry', 'new', 'analytics', 'oncology', 'scan', 'competency', 'export', 'sync', 'settings'],
  'Department Head': ['dashboard', 'registry', 'analytics', 'oncology', 'export', 'sync', 'settings'],
  'Researcher': ['export', 'sync', 'settings'],
}

export default function App() {
  const store = useDBProvider()
  const { db, saveState, phase, security, legacyInfo, kit, lockReason } = store
  const [route, setRoute] = useState(() => (location.hash.slice(1) || 'dashboard'))
  const [snooze, setSnooze] = useState(false)
  const [newVer, setNewVer] = useState(null)
  useEffect(() => { // newer build deployed? check on start, every 15 min and when the app comes back to the foreground
    const run = () => checkUpdate().then(v => v && setNewVer(v))
    run(); const i = setInterval(run, 15 * 60000); const vis = () => document.visibilityState === 'visible' && run()
    document.addEventListener('visibilitychange', vis); return () => { clearInterval(i); document.removeEventListener('visibilitychange', vis) }
  }, [])
  useEffect(() => { const f = () => setRoute(location.hash.slice(1) || 'dashboard'); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  const go = r => { location.hash = r }
  const logout = () => { if (confirm('ออกจากระบบ? ข้อมูลถูกบันทึก (เข้ารหัส) แล้ว — เข้าใช้ใหม่ด้วยรหัสผ่าน')) { location.hash = 'dashboard'; security.lock('logout') } }
  const derived = useMemo(() => (db ? buildDerived(db) : []), [db])
  const { device } = store
  // Google Drive auto-sync: run while unlocked; renew the token silently when the app is opened
  useEffect(() => {
    if (phase !== 'open') return
    if (peekIntent() === 'enable' && getToken()) { takeIntent(); Drive.enable(security).then(() => { location.hash = 'sync' }) } // returned from Google redirect (iPhone/iPad)
    Drive.start(security); return () => Drive.stop()
  }, [phase, !!device?.gdrive?.enabled])
  useEffect(() => {
    const g = device?.gdrive
    if (phase === 'locked' && g?.enabled && canUseDrive() && navigator.onLine && !getToken() && !sessionStorage.getItem('surgdb-gd-silent')) { sessionStorage.setItem('surgdb-gd-silent', '1'); silentRedirect(Drive.clientId(), g.email) }
  }, [phase, device])

  if (phase !== 'open' || !db) return <LockScreen phase={phase} security={security} legacyInfo={legacyInfo} kit={kit} db={db} lockReason={lockReason} device={store.device} />

  const [page, ...rest] = route.split('/'); const param = rest.join('/')
  const role = db.settings.currentRole
  const allowed = ROLE_PAGES[role] || ROLE_PAGES.Surgeon
  const me = db.surgeons.find(s => s.id === db.settings.currentSurgeonId)
  const backupDays = db.settings.lastBackupAt ? (Date.now() - new Date(db.settings.lastBackupAt)) / 864e5 : null
  const remind = +(db.settings.backupRemindDays ?? 7), demoN = db.operations.filter(o => o.source === 'DEMO').length
  const ctx = { ...store, derived, go, me, role }

  let body
  const p = allowed.includes(page === 'edit' ? 'new' : page === 'classic' ? 'dashboard' : page) ? page : allowed[0]
  if (p === 'dashboard') body = <DashboardV2 />
  else if (p === 'classic') body = <Dashboard />
  else if (p === 'registry') body = <Registry key={param || 'all'} param={param || ''} />
  else if (p === 'new') body = <OperationForm key="new" />
  else if (p === 'quick') body = <QuickEntry />
  else if (p === 'edit') body = <OperationForm key={param} editId={param} />
  else if (p === 'analytics') body = <Analytics />
  else if (p === 'competency') body = <Competency />
  else if (p === 'oncology') body = <Oncology />
  else if (p === 'scan') body = <ScanReport />
  else if (p === 'export') body = <ExportPage />
  else if (p === 'sync') { setTimeout(() => go('settings/sync')); body = null }
  else body = <Settings tab={p === 'settings' ? param : ''} />

  return (
    <Ctx.Provider value={ctx}>
      <div className="flex h-full">
        <aside className="hidden w-60 shrink-0 flex-col bg-ink-900 text-slate-300 md:flex">
          <div className="flex items-center gap-2 px-5 py-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white"><Stethoscope size={20} /></div>
            <div><div className="text-sm font-bold leading-tight text-white">Surgical Database</div><div className="text-[11px] text-slate-400">{db.settings.institution}</div></div>
          </div>
          <nav className="mt-2 flex-1 space-y-0.5 px-3">
            {NAV.filter(([k]) => allowed.includes(k)).map(([k, label, Icon]) => {
              const act = p === k || (k === 'new' && ['edit', 'quick'].includes(p))
              return (
                <button key={k} onClick={() => go(k === 'new' ? lastMode() : k)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${act ? 'bg-brand-600 text-white' : 'hover:bg-ink-700 hover:text-white'}`}>
                  <Icon size={17} />{label}
                </button>
              )
            })}
          </nav>
          <div className="space-y-2 border-t border-ink-700 px-5 py-4 text-xs">
            <div className="text-slate-400">ผู้ใช้: <span className="text-slate-200">{me?.name}</span></div>
            <div className="text-slate-400">Role: <span className="text-slate-200">{role}</span></div>
            <DriveBadge onClick={() => go('settings/sync')} />
            <button onClick={logout} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-ink-700 px-2 py-1.5 text-slate-200 hover:border-rose-400 hover:bg-rose-500/10 hover:text-rose-200"><LogOut size={13} /> ออกจากระบบ (Log out)</button>
            <div className="text-[11px] text-slate-500">ล็อกอัตโนมัติเมื่อไม่ใช้งาน {db.settings.autoLockMin ? `${db.settings.autoLockMin} นาที` : '— ปิด'}</div>
            <div className="flex items-center gap-1 text-slate-400">{saveState === 'saved' ? <><CheckCircle2 size={13} className="text-brand-500" /> บันทึกแล้ว (เข้ารหัส)</> : <><Loader2 size={13} className="animate-spin" /> กำลังบันทึก…</>}</div>
            {(backupDays === null || backupDays > 7) && db.operations.length > 0 && (
              <button onClick={() => go('settings')} className="flex items-center gap-1 text-left text-amber-400 hover:underline"><ShieldAlert size={13} /> {backupDays === null ? 'ยังไม่เคย backup' : `backup ล่าสุด ${Math.floor(backupDays)} วันก่อน`}</button>
            )}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-ink-900 p-2 md:hidden">
            {NAV.filter(([k]) => allowed.includes(k)).map(([k, label, Icon]) => (
              <button key={k} onClick={() => go(k === 'new' ? lastMode() : k)} className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs ${p === k || (k === 'new' && p === 'quick') ? 'bg-brand-600 text-white' : 'text-slate-300'}`}><Icon size={14} />{label}</button>
            ))}
            <button onClick={logout} className="ml-auto flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-rose-300"><LogOut size={14} /> Log out</button>
          </div>
          <main className="flex-1 overflow-y-auto">
            {newVer && <div className="flex flex-wrap items-center justify-center gap-2 bg-sky-600 px-4 py-1.5 text-xs text-white"><RefreshCw size={13} /> มีเวอร์ชันใหม่ (v{newVer.version}) <button className="rounded bg-white px-2 py-0.5 font-semibold text-sky-700" onClick={async () => { await security.flushNow(); location.reload() }}>อัปเดตตอนนี้</button><button className="underline opacity-80" onClick={() => setNewVer(null)}>ภายหลัง</button><span className="opacity-75">· ข้อมูลไม่หาย (ต้องใส่รหัสผ่านอีกครั้ง)</span></div>}
            {demoN > 0 && <div className="flex flex-wrap items-center justify-center gap-2 bg-violet-600 px-4 py-1.5 text-xs text-white">กำลังใช้ข้อมูลตัวอย่าง ({demoN} เคสสมมติ, HN DEMO-xxxx) <button className="rounded bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={() => confirm('ลบข้อมูลตัวอย่างทั้งหมด? (ข้อมูลจริงที่บันทึกไว้ไม่ถูกลบ)') && store.actions.removeDemo()}>ลบข้อมูลตัวอย่าง</button></div>}
            {remind > 0 && derived.length > demoN && (backupDays === null || backupDays > remind) && !snooze && <div className="flex flex-wrap items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-xs text-amber-900">{backupDays === null ? 'ยังไม่เคย backup ข้อมูล' : `ไม่ได้ backup มา ${Math.floor(backupDays)} วัน`} — ถ้าเครื่องเสียหรือ browser ล้างข้อมูล ข้อมูลจะหาย <button className="rounded bg-amber-600 px-2 py-0.5 text-white" onClick={() => go('settings')}>Backup ตอนนี้</button><button className="underline" onClick={() => setSnooze(true)}>ภายหลัง</button></div>}
            <div className="mx-auto max-w-[1400px] p-4 md:p-6">{body}</div>
            {allowed.includes('quick') && !['quick', 'new', 'edit'].includes(p) && <button onClick={() => go('quick')} className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg active:scale-95 md:hidden" aria-label="บันทึกด่วน"><Plus size={28} /></button>}
          </main>
        </div>
      </div>
    </Ctx.Provider>
  )
}
