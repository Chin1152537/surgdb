import { Component } from 'react'
// Never leave the user on a white screen: show what broke and a way back
export default class ErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err, info) { try { console.error('[SurgDB]', err, info?.componentStack) } catch { } }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: null }) }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-rose-200 bg-white p-6 text-sm shadow-sm">
        <div className="text-lg font-semibold text-rose-700">หน้านี้เกิดข้อผิดพลาด</div>
        <p className="mt-1 text-slate-600">ข้อมูลที่บันทึกแล้วไม่หาย — กลับไปหน้าอื่นได้ หรือโหลดแอปใหม่</p>
        <pre className="mt-3 max-h-32 overflow-auto rounded bg-slate-50 p-2 text-xs text-slate-500">{String(this.state.err?.message || this.state.err)}</pre>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => { location.hash = 'dashboard'; this.setState({ err: null }) }}>กลับ Dashboard</button>
          <button className="btn-ghost" onClick={() => location.reload()}>โหลดแอปใหม่</button>
        </div>
        <p className="mt-3 text-xs text-slate-400">ถ้าเกิดซ้ำ ช่วยแคปหน้าจอนี้ส่งให้ผู้พัฒนา (ไม่มีข้อมูลผู้ป่วยในข้อความนี้)</p>
      </div>
    )
  }
}
