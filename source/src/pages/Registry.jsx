import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Pencil, Trash2, AlertCircle, Clock, Eye, EyeOff, Plus } from 'lucide-react'
import { useDB, completeness } from '../lib/store'
import { applyFilter, EMPTY_FILTER } from '../lib/stats'
import { FilterBar, CDBadge, Empty, Modal } from '../components/ui'

const PAGE = 50
export default function Registry({ param = '' }) {
  const { derived, db, go, actions, role, me } = useDB()
  const preset = Object.fromEntries(param.split('&').filter(Boolean).map(x => x.split('=')))
  const [f, setF] = useState(() => ({ ...EMPTY_FILTER, ...(preset.ym ? { year: preset.ym.slice(0, 4), month: String(+preset.ym.slice(5, 7)) } : {}), ...(preset.sub ? { subspecialty: decodeURIComponent(preset.sub) } : {}) }))
  const [onlyIssues, setOnlyIssues] = useState('issues' in preset)
  const [showId, setShowId] = useState(role !== 'Department Head')
  const [page, setPage] = useState(0)
  const [del, setDel] = useState(null)
  const [undo, setUndo] = useState(null), undoT = useRef(null)
  useEffect(() => () => clearTimeout(undoT.current), [])
  const years = [...new Set(derived.map(o => o.year).filter(Boolean))].sort()
  const ops = useMemo(() => {
    let a = applyFilter(derived, f)
    if (onlyIssues) a = a.filter(o => { const c = completeness(o); return !c.ok || c.fuPending || o.importIssues?.length })
    return a
  }, [derived, f, onlyIssues])
  const canEdit = o => role === 'Department Admin' || (role === 'Subspecialty Admin' && o.subspecialty === me?.unit) || (role === 'Surgeon' && (o.surgeons || []).some(s => s.surgeonId === me?.id))
  const ptOps = useMemo(() => derived.reduce((m, o) => (m[o.patientId] = (m[o.patientId] || 0) + 1, m), {}), [derived])
  const rows = ops.slice(page * PAGE, page * PAGE + PAGE)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-2xl font-bold">Patient & Operation Registry</h1><p className="text-sm text-slate-500">{ops.length} operations · {new Set(ops.map(o => o.patientId)).size} patients — คลิกแถวเพื่อแก้ไข</p></div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => setShowId(!showId)}>{showId ? <EyeOff size={15} /> : <Eye size={15} />}{showId ? 'ซ่อน HN/ชื่อ' : 'แสดง HN/ชื่อ'}</button>
          {role !== 'Department Head' && <button className="btn-primary" onClick={() => go('new')}><Plus size={15} /> New operation</button>}
        </div>
      </div>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
        <input className="inp !pl-9" placeholder="ค้นหา HN, ชื่อ, Study ID, Operation ID, diagnosis, operation, pathology…" value={f.q} onChange={e => { setF({ ...f, q: e.target.value }); setPage(0) }} />
      </div>
      <FilterBar f={f} setF={v => { setF(v); setPage(0) }} years={years} surgeons={db.surgeons} catalog={db.catalog} />
      <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={onlyIssues} onChange={e => setOnlyIssues(e.target.checked)} /> แสดงเฉพาะ record ที่ข้อมูลไม่ครบ / follow-up ค้าง / มี import warning</label>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1000px]">
          <thead className="bg-slate-50"><tr>
            <th className="th">Operation ID</th><th className="th">Date</th><th className="th">Patient</th><th className="th">Diagnosis / Operation</th><th className="th">Unit</th><th className="th">Urgency</th><th className="th">Approach</th><th className="th">Role</th><th className="th text-right">Op time<span className="normal-case font-normal"> (min)</span></th><th className="th text-right">EBL<span className="normal-case font-normal"> (mL)</span></th><th className="th">Outcome</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.map(o => {
              const c = completeness(o)
              return (
                <tr key={o.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => go(`edit/${o.id}`)}>
                  <td className="td tnum whitespace-nowrap font-mono text-xs">{o.id}</td>
                  <td className="td tnum whitespace-nowrap">{o.opDate}{o.dateEstimated && <span title="วันที่ประมาณ (ไม่มีวันที่จริงในไฟล์เดิม)" className="ml-1 text-amber-500">*</span>}</td>
                  <td className="td whitespace-nowrap">
                    <div className="font-mono text-xs">{showId ? (o.patient.hn || '—') : o.patient.studyId}</div>
                    <div className="text-xs text-slate-500">{showId ? o.patient.name : ''} {o.sex ? `· ${o.sex[0]}` : ''}{o.age ? ` · ${o.age}y` : ''}{ptOps[o.patientId] > 1 ? <span className="chip ml-1 bg-indigo-50 text-indigo-700">{ptOps[o.patientId]} ops</span> : null}</div>
                  </td>
                  <td className="td max-w-sm"><div className="truncate font-medium" title={o.operationName}>{o.onc?.isCancer && <span className="chip mr-1 bg-violet-100 text-violet-700">Onco</span>}{o.operationName}{o.extraProcedures?.length ? <span className="chip ml-1 bg-slate-100 text-slate-600" title={o.extraProcedures.map(x => x.name).join(' · ')}>+{o.extraProcedures.length} procedure</span> : null}</div><div className="truncate text-xs text-slate-500" title={o.diagnosis}>{o.diagnosis}</div></td>
                  <td className="td whitespace-nowrap text-xs">{o.subspecialty}</td>
                  <td className="td text-xs"><span className={`chip ${o.urgency === 'Emergency' ? 'bg-rose-50 text-rose-700' : o.urgency === 'Urgent' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{o.urgency || '—'}</span></td>
                  <td className="td text-xs">{o.approach}{o.conversion ? <span className="chip ml-1 bg-orange-50 text-orange-700">conv.</span> : null}</td>
                  <td className="td text-xs">{o.myRole}</td>
                  <td className="td tnum text-right">{o.opTime ?? ''}</td>
                  <td className="td tnum text-right">{o.ebl ?? ''}</td>
                  <td className="td whitespace-nowrap"><CDBadge grade={o.maxCD} />{o.death && <span className="chip ml-1 bg-slate-800 text-white">Death</span>}{o.reoperation && <span className="chip ml-1 bg-orange-100 text-orange-800">Re-op</span>}</td>
                  <td className="td whitespace-nowrap" onClick={e => e.stopPropagation()}>
                    {!c.ok && <AlertCircle size={15} className="mr-1 inline text-amber-500" title={`ขาด: ${c.missingReq.join(', ')}`} />}
                    {c.fuPending && <Clock size={15} className="mr-1 inline text-sky-500" title="30-day follow-up ยังไม่ปิด" />}
                    {canEdit(o) && <>
                      <button className="rounded p-1 hover:bg-slate-100" onClick={() => go(`edit/${o.id}`)}><Pencil size={14} /></button>
                      <button className="rounded p-1 text-rose-600 hover:bg-rose-50" onClick={() => setDel(o)}><Trash2 size={14} /></button>
                    </>}
                  </td>
                </tr>)
            })}
          </tbody>
        </table>
        {!rows.length && <Empty>ไม่พบ record</Empty>}
      </div>
      {ops.length > PAGE && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <button className="btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ ก่อนหน้า</button>
          <span className="tnum">หน้า {page + 1} / {Math.ceil(ops.length / PAGE)}</span>
          <button className="btn-ghost" disabled={(page + 1) * PAGE >= ops.length} onClick={() => setPage(page + 1)}>ถัดไป ›</button>
        </div>
      )}
      {undo && <div role="status" className="fixed inset-x-0 bottom-20 z-50 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-full bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg md:bottom-6">
        <span className="truncate">ลบแล้ว: {undo.label}</span>
        <button className="shrink-0 rounded-full bg-white px-3 py-1 font-semibold text-slate-900" onClick={() => { actions.undoDelete(undo); setUndo(null); clearTimeout(undoT.current) }}>เลิกทำ</button>
      </div>}
      <Modal open={!!del} onClose={() => setDel(null)} title="ลบ operation นี้?">
        {del && <>
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm">
            <div className="text-xs text-rose-700">เคสที่จะลบ</div>
            <div className="mt-1 font-semibold">{del.operationName || '—'}</div>
            <div className="mt-0.5 text-slate-700">HN <b className="font-mono">{del.patient?.hn || '—'}</b> {del.patient?.name ? `· ${del.patient.name}` : ''} · วันที่ <b>{del.opDate || '—'}</b></div>
            <div className="mt-0.5 text-xs text-slate-500">{del.id}{del.nCx ? ` · complication ${del.nCx} รายการจะถูกลบด้วย` : ''}</div>
          </div>
          <p className="mt-2 text-xs text-slate-500">ลบแล้วจะลบในทุกเครื่องที่ sync ด้วย · กด "เลิกทำ" ได้ภายใน 10 วินาที</p>
          <div className="mt-4 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setDel(null)}>ยกเลิก</button><button className="btn bg-rose-600 text-white hover:bg-rose-700" onClick={() => { const u = actions.deleteOperation(del.id, del._sid); setDel(null); clearTimeout(undoT.current); setUndo(u ? { ...u, label: `${del.operationName || del.id} (${del.opDate || ''})` } : null); undoT.current = setTimeout(() => setUndo(null), 10000) }}>ลบเคสนี้</button></div>
        </>}
      </Modal>
    </div>
  )
}
