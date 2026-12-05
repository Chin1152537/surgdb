// Rule-based extraction of operative-detail fields from OCR'd operative notes (offline).
import { APPROACHES, ANESTHESIA, URGENCY, WOUND_CLASS } from './constants'

const YN = ['Yes', 'No']
export const OP_FIELDS = {
  opDate: { label: 'Operation date', type: 'date' },
  operationName: { label: 'Operation name', type: 'text' },
  diagnosis: { label: 'Diagnosis (post-op)', type: 'text' },
  urgency: { label: 'Elective / Emergency', type: 'select', options: URGENCY },
  approach: { label: 'Surgical approach', type: 'select', options: APPROACHES },
  anesthesia: { label: 'Anesthesia', type: 'select', options: ANESTHESIA },
  opTime: { label: 'Operative time (min)', type: 'int' },
  ebl: { label: 'Estimated blood loss (mL)', type: 'int' },
  transfusion: { label: 'Intraoperative transfusion', type: 'select', options: YN, bool: true },
  conversion: { label: 'Conversion to open', type: 'select', options: YN, bool: true },
  drain: { label: 'Drain insertion', type: 'select', options: YN, bool: true },
  woundClass: { label: 'Wound class', type: 'select', options: WOUND_CLASS },
  intraopComplication: { label: 'Intraoperative complication', type: 'text' },
  primarySurgeonText: { label: 'Surgeon (ตามที่เขียนใน op note)', type: 'text' },
  assistantText: { label: 'Assistant (ตามที่เขียนใน op note)', type: 'text', infoOnly: true },
  findings: { label: 'Operative findings → Op notes', type: 'text', append: 'notes' },
  preopCEA: { label: 'Pre-op CEA (ng/mL) → Oncology', type: 'number', onc: 'crc_cea' },
}

const lines = t => t.split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
const ev = l => (l.length > 140 ? l.slice(0, 137) + '…' : l)
const after = (l, re) => l.slice(l.search(re)).replace(re, '').replace(/^\s*[:.\-–=]+\s*/, '').trim()
const HEAD = /^[A-Za-z][A-Za-z .()/-]{2,40}:\s*/

function toISO(s) {
  const m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/)
  if (!m) return null
  let [, d, mo, y] = m.map(Number); if (y < 100) y += 2000; if (y > 2400) y -= 543 // Buddhist era → CE
  if (mo > 12 && d <= 12) [d, mo] = [mo, d]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
const hm = s => { const m = s.match(/(\d{1,2})[:.](\d{2})/); return m ? +m[1] * 60 + +m[2] : null }

export function parseOpNote(raw) {
  const L = lines(raw || '')
  const out = []
  const push = x => { if (x && x.value !== null && x.value !== undefined && x.value !== '' && !out.some(o => o.key === x.key)) out.push(x) }
  const find = re => L.find(l => re.test(l))
  const all = L.join(' \n ')

  { const l = find(/\bHN\b|hospital\s*(no|number)/i); const m = l && l.match(/(?:\bHN\b|hospital\s*(?:no|number))\.?\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{3,})/i); if (m) push({ key: '_hn', label: 'HN', value: m[1], evidence: ev(l) }) }
  { const l = find(/(date\s*(of\s*)?(operation|surgery)|operation\s*date|\bdate\b)/i); const v = l && toISO(l); if (v) push({ key: 'opDate', value: v, evidence: ev(l) }) }

  // Template with an "OPERATION:" box (e.g. CNOR operative-note forms): text between the heading and INCISION/CLOSURE TIME
  { const i = L.findIndex(l => /\bOPERATION\s*:/.test(l) && !/date/i.test(l)), j = L.findIndex((l, k) => k > i && /INCISION\s+TIME|CLOSURE\s+TIME|FINDINGS?\s*:/i.test(l))
    const same = i >= 0 ? (L[i].split(/OPERATION\s*:/)[1] || '').trim() : ''
    if (i >= 0 && (same.match(/[A-Za-z]{3,}/g) || []).length >= 2) push({ key: 'operationName', value: same.slice(0, 200), evidence: ev(L[i]) })
    else if (i >= 0 && j > i) {
      const LABELS = /\b((PRE|POST)\s*OPERATIVE\s*DIA\w*(\s+\d+)?|SWAB\w*|AND\s+INS\.?|TYPE\s+OF\s+WOUN\w*|BLOOD\s+LOSS.*|CULTURE.*|PATHO.*|TOU?R?NIQUET.*|SPECIMEN.*|Clean(-contaminated)?|Contaminated|Dirty|OK)\b/gi
      const parts = [L[i].split(/OPERATION\s*:/)[1] || '', ...L.slice(i + 1, j)].map(x => x.replace(LABELS, ' ').replace(/[|\[\]{}=_~“”"]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(x => /[a-z]{3,}/i.test(x))
      const KEEP = /^(LN|EL|D[1-4]|LAR|APR|TME|CME|ERCP|IPOM|TAPP|TEP|PPPD|VATS|ALND|SLNB|RHV|IOUS|ICG|GIA|of|to|at|in|on|and|with|or|\d[\d\/.,]*,?)$/i
      const clean = w => KEEP.test(w) || (/^[A-Za-z][a-z]{2,}[,.]?$/.test(w) && !/^(.)\1+$/i.test(w) && !/^[A-Z]?[a-z]*[A-Z]/.test(w)) || /^[a-z]{3,}[,.]?$/.test(w)
      const v = parts.map(p => p.split(' ').filter(w => w === '-' || clean(w)).join(' ')).join(' ').replace(/\s*-\s+/g, ' · ').replace(/^·\s*/, '').replace(/\s+/g, ' ').trim()
      if (v.length > 5) push({ key: 'operationName', value: v.slice(0, 200), evidence: 'กล่อง OPERATION (ตรวจสอบคำที่ OCR อ่านผิด)' })
    } }
  { const pats = [/^(name\s+of\s+)?operations?\s*(performed|done)\s*[:\-]?/i, /^(name\s+of\s+)?operations?\s*[:\-]/i, /^procedures?\s*(performed|done)\s*[:\-]?/i, /^procedures?\s*[:\-]/i]
    for (const re of pats) { const l = find(re); if (l) { push({ key: 'operationName', value: l.replace(re, '').trim().slice(0, 160), evidence: ev(l) }); break } } }
  { const l = find(/post[\s-]*op(erative)?\.?\s*diagnosis/i) || find(/(pre[\s-]*op(erative)?\.?\s*)?diagnosis\s*[:\-]/i); if (l) push({ key: 'diagnosis', value: after(l, /(post|pre)?[\s-]*(op(erative)?\.?\s*)?diagnosis/i).replace(/\bOPERATION\s*:.*$/i, '').trim().slice(0, 160), evidence: ev(l) }) }

  // urgency
  { const l = find(/\b(emergency|urgent|elective)\b/i); if (l) { const m = l.match(/\b(emergency|urgent|elective)\b/i)[1].toLowerCase(); push({ key: 'urgency', value: m[0].toUpperCase() + m.slice(1), evidence: ev(l) }) } }

  // approach & conversion (from procedure name first, then whole note)
  { const name = out.find(o => o.key === 'operationName')?.value || ''
    const convL = find(/convert(ed)?\s+(to\s+)?open|conversion\s+to\s+open/i)
    const convNo = convL && (/(no|without)\s+(conversion|convert)|not\s+converted/i.test(convL) || /(convert\w*\s+(to\s+)?open|conversion(\s+to\s+open)?)\s*[:\-]?\s*(no|nil|none|not)\b/i.test(convL))
    const conv = convL && !convNo
    const src = `${name} ${all}`
    const ap = /robot/i.test(name) ? 'Robotic' : /laparoscop|\blap\.?\s|\bLC\b|\bVATS\b|thoracoscop/i.test(name) ? 'Laparoscopic' : /endoscop|\bERCP\b|\bEGD\b|colonoscop/i.test(name) ? 'Endoscopic' : /robot/i.test(src) ? 'Robotic' : /laparoscop/i.test(src) ? 'Laparoscopic' : /\b(open|laparotomy|incision)\b/i.test(src) ? 'Open' : null
    if (ap) push({ key: 'approach', value: conv && ap === 'Open' ? 'Laparoscopic' : ap, evidence: ev(name || find(/laparoscop|robot|laparotomy|open/i) || '') })
    if (convL) push({ key: 'conversion', value: conv ? 'Yes' : 'No', evidence: ev(convL) })
    else if (ap === 'Laparoscopic' || ap === 'Robotic') push({ key: 'conversion', value: 'No', evidence: 'ไม่พบคำว่า converted to open', inferred: true }) }

  // anesthesia
  { const l = find(/an(a)?esthesia|\bGA\b|\bSA\b|spinal|epidural/i)
    if (l) { const t = l.toLowerCase(); const v = /general|\bga\b|ett|endotracheal/.test(t) ? 'GA' : /spinal|\bsa\b|\bsb\b/.test(t) ? 'SA' : /block|regional|epidural|\bra\b/.test(t) ? 'RA' : /local|\bla\b/.test(t) ? 'LA' : /\bmac\b|monitored/.test(t) ? 'MAC' : /sedation/.test(t) ? 'Sedation' : null; if (v) push({ key: 'anesthesia', value: v, evidence: ev(l) }) } }

  // operative time
  { let l = find(/(operative|operation|surgical)\s*time|duration/i), v = null
    if (l) { const t = after(l, /(operative|operation|surgical)\s*time|duration/i); const h = t.match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour)/i), mi = t.match(/(\d+)\s*(min|mins|minutes|นาที)/i); if (h || mi) v = Math.round((h ? +h[1] * 60 : 0) + (mi ? +mi[1] : 0)); else { const n = t.match(/^(\d{2,3})\b/); if (n) v = +n[1] } }
    if (v === null) { const ls = find(/(start|begin|incision|skin\s*in)\s*(time)?\s*[:\-]?\s*\d{1,2}[:.]\d{2}/i), le = find(/(end|finish|close|closure|skin\s*out)\s*(time)?\s*[:\-]?\s*\d{1,2}[:.]\d{2}/i)
      if (ls && le) { const a = hm(ls.slice(ls.search(/start|begin|incision|skin\s*in/i))), b = hm(le.slice(le.search(/end|finish|close|closure|skin\s*out/i))); if (a !== null && b !== null) { v = b - a; if (v < 0) v += 1440; l = ls === le ? ls : `${ls} · ${le}` } } }
    if (v !== null && v > 0 && v < 1440) push({ key: 'opTime', value: v, evidence: ev(l) }) }

  // blood loss
  { const l = find(/blood\s*loss|\bEBL\b/i)
    if (l) { const t = after(l, /(estimated\s+)?blood\s*loss|\bEBL\b/i); const m = t.match(/(\d+(?:,\d{3})?)\s*(ml|cc|mL)?/i); const v = m ? +m[1].replace(',', '') : /minimal|nil|none|negligible/i.test(t) ? 0 : null; if (v !== null) push({ key: 'ebl', value: v, evidence: ev(l), ...(m ? {} : { note: 'minimal / nil → 0' }) }) } }

  // transfusion
  { const l = find(/transfus|\bPRC\b|\bLPRC\b|blood\s+(given|component)/i); if (l) { const no = /\b(no|nil|none|not)\b/i.test(l.slice(0, l.search(/transfus|PRC|blood/i) + 25)) || /:\s*(no|nil|none|-)\b/i.test(l); push({ key: 'transfusion', value: no ? 'No' : 'Yes', evidence: ev(l) }) } }
  // drain
  { const l = find(/\bdrain|\bJ[PD]\s*(no\.?\s*\d|drain)|jackson[\s-]*pratt|redivac|radivac|hemovac|\bICD\b|chest\s+tube/i); if (l) { const no = /\bno\s+drain|drain\s*[:\-]?\s*(no|nil|none|-)(?!\.?\s*\d)\b|without\s+drain/i.test(l); push({ key: 'drain', value: no ? 'No' : 'Yes', evidence: ev(l) }) } }
  // intra-op complication
  { const l = find(/(intra[\s-]*op(erative)?\.?\s*)?complications?\s*[:\-]/i); if (l) { const t = after(l, /(intra[\s-]*op(erative)?\.?\s*)?complications?/i); push({ key: 'intraopComplication', value: /^(no|nil|none|-|not)\b/i.test(t) || !t ? 'None' : t.slice(0, 160), evidence: ev(l) }) } }

  // wound class
  { const i = L.findIndex(l => /wound\s*(class|type)|type\s+of\s+woun|\b(clean[\s-]*contaminated|contaminated|dirty)\b/i.test(l))
    const W = /\b(clean[\s-]*contam\w*|contaminated|dirty|infected|clean)\b/i
    const l = i < 0 ? null : W.test(L[i].replace(/type\s+of\s+woun\w*/i, '')) ? L[i] : [L[i + 1], L[i - 1]].find(x => x && W.test(x)) || null
    if (l) { const v = /clean[\s-]*contam/i.test(l) ? 'Clean-contaminated' : /\bcontaminated/i.test(l) ? 'Contaminated' : /dirty|infected/i.test(l) ? 'Dirty' : /\bclean\b/i.test(l) ? 'Clean' : null; if (v) push({ key: 'woundClass', value: v, evidence: ev(l) }) } }
  // tumor marker mentioned in the note
  { const l = find(/\bCEA\b/); const m = l && l.slice(l.search(/\bCEA\b/)).match(/CEA\s*[:=\-]?\s*(\d+(?:\.\d+)?)/); if (m) push({ key: 'preopCEA', value: +m[1], evidence: ev(l) }) }

  // people
  { const l = find(/^(primary\s+)?surgeon|^operator|\bsurgeon\s*[:\-]/i); if (l) push({ key: 'primarySurgeonText', value: after(l, /(primary\s+)?surgeon|operator/i).split(/\s{2,}|assistant/i)[0].slice(0, 80), evidence: ev(l) }) }
  if (!out.some(o => o.key === 'primarySurgeonText')) { const l = find(/signature/i); const m = l && l.replace(/^.*signature[\s.:\-]*/i, '').match(/([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)?)/); if (m) push({ key: 'primarySurgeonText', value: m[1].replace(/(e{1,2}s{2,}|s{3,}).*$/i, '').replace(/(?<=[a-z]{3})[A-Z].*$/, ''), evidence: ev(l), inferred: true }) }
  { const l = find(/assist(ant)?s?\s*[:\-]/i); if (l) push({ key: 'assistantText', value: after(l, /assist(ant)?s?/i).slice(0, 80), evidence: ev(l) }) }

  // findings (heading + following lines until next "Heading:")
  { const i = L.findIndex(l => /^(operative\s+)?findings?\s*[:\-]?/i.test(l))
    if (i >= 0) { const buf = [after(L[i], /^(operative\s+)?findings?/i)]; for (let j = i + 1; j < L.length && j <= i + 25; j++) { if (/^(procedure|operative\s+procedure|technique|signature|estimated|blood\s+loss|specimen|drain|complication)/i.test(L[j]) || (HEAD.test(L[j]) && !/^[-–]|^(liver|colon|stomach|pancreas|small bowel|peritoneum|lymph)/i.test(L[j]))) break; if (/[a-z]{3,}/i.test(L[j])) buf.push(L[j]) } const v = buf.filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 1200); if (v) push({ key: 'findings', value: v, evidence: ev(L[i]) }) } }

  return out
}
