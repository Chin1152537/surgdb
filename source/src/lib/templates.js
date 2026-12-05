// Procedure templates: default values per operation name (saved by the user, or learned from the last case)
export const TPL_FIELDS = ['subspecialty', 'urgency', 'approach', 'anesthesia', 'woundClass', 'drain']
export const TPL_LABEL = { subspecialty: 'Unit', urgency: 'Urgency', approach: 'Approach', anesthesia: 'Anesthesia', woundClass: 'Wound', drain: 'Drain' }
export const tplKey = n => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ')
const pick = o => Object.fromEntries(TPL_FIELDS.filter(k => o[k] !== undefined && o[k] !== null && o[k] !== '').map(k => [k, o[k]]))

export function getTemplate(db, name) {
  const k = tplKey(name); if (!k) return null
  const saved = db.settings.procTemplates?.[k]
  if (saved) return { ...saved.fields, _saved: true, _name: saved.name }
  const last = [...db.operations].filter(o => tplKey(o.operationName) === k).sort((a, b) => (a.opDate < b.opDate ? 1 : -1))[0]
  if (!last) return null
  const f = pick(last); return Object.keys(f).length ? { ...f, _learned: true, _from: last.opDate } : null
}
// fill only fields that are still empty
export function applyTemplate(op, tpl) {
  if (!tpl) return { op, applied: [] }
  const next = { ...op }, applied = []
  for (const k of TPL_FIELDS) if (tpl[k] !== undefined && (next[k] === '' || next[k] === null || next[k] === undefined || (k === 'anesthesia' && next[k] === 'GA' && tpl[k] !== 'GA'))) { next[k] = tpl[k]; applied.push(k) }
  return { op: next, applied }
}
export const templateFrom = (op) => pick(op)

// most-used procedures (last 12 months, then all time), for one-tap selection
export function frequentProcs(db, n = 10) {
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), cnt = {}, name = {}
  for (const o of db.operations) { const k = tplKey(o.operationName); if (!k) continue; cnt[k] = (cnt[k] || 0) + (o.opDate >= since ? 3 : 1); if (!name[k] || o.opDate >= since) name[k] = o.operationName.trim() }
  for (const k of Object.keys(db.settings.procTemplates || {})) if (!cnt[k]) { cnt[k] = 0.5; name[k] = db.settings.procTemplates[k].name }
  return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => name[k])
}
