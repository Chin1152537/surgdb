// Free-text "please specify" box shown when a select is set to 'Other'. Stored next to the value as <key>_other.
export const OTHER = 'Other'
export const otherKey = k => `${k}_other`
export const hasOther = opts => (opts || []).includes(OTHER)
export default function OtherInput({ value, onChange, label }) {
  return <input className="inp mt-1.5" aria-label={`${label || ''} — ระบุ`.trim()} placeholder="ระบุ (เช่น ชื่อ operation)" value={value ?? ''} onChange={e => onChange(e.target.value)} />
}
