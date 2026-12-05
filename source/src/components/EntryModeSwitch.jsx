import { Zap, ClipboardList } from 'lucide-react'
// One menu "บันทึกเคสใหม่" with two modes; the last mode used is remembered on this device
export const lastMode = () => { try { return localStorage.getItem('surgdb-entry-mode') || (matchMedia('(max-width: 768px)').matches ? 'quick' : 'new') } catch { return 'new' } }
export default function EntryModeSwitch({ mode, go }) {
  const set = m => { try { localStorage.setItem('surgdb-entry-mode', m) } catch { } go(m) }
  const B = ({ m, I, t, d }) => <button onClick={() => set(m)} className={`flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left transition ${mode === m ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}><I size={17} className={mode === m ? (m === 'quick' ? 'text-amber-500' : 'text-brand-600') : ''} /><span><span className="block text-sm font-semibold">{t}</span><span className="hidden text-[11px] sm:block">{d}</span></span></button>
  return <div className="flex gap-1 rounded-xl bg-slate-100 p-1"><B m="quick" I={Zap} t="บันทึกด่วน" d="HN + หัตถการ + ถ่ายรูป op note" /><B m="new" I={ClipboardList} t="แบบเต็ม" d="ครบทุกหัวข้อ · complication · oncology" /></div>
}
