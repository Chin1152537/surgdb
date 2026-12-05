// Rule-based extraction of oncology fields from OCR'd pathology report text (offline, no AI service).
// Every finding carries the source line ("evidence") so the user can verify it before saving.

const YES = /\b(present|identified|seen|positive|detected|yes)\b/i
const NO = /\b(absent|not\s+identified|not\s+seen|negative|not\s+detected|no|none)\b/i

const lines = t => t.split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
const fixDigits = s => s.replace(/\b(y?p|c)\s*([TNM])\s*[Oo](?=\b|[a-d])/g, '$1$2 0').replace(/\b(y?p|c)\s*([TNM])\s*[lI|](?=\b|[a-d])/g, '$1$2 1').replace(/\b(y?p|c)([TNM]) (\d)/g, '$1$2$3')
const ev = l => (l.length > 140 ? l.slice(0, 137) + '…' : l)

function presence(L, re, key, label) {
  for (const l of L) {
    const i = l.search(re); if (i < 0) continue
    const before = l.slice(Math.max(0, i - 30), i)
    if (/\b(no|without|absence\s+of)\b(\s+evidence\s+of)?\s*$/i.test(before)) return { key, label, value: 'No', evidence: ev(l) }
    const tail = l.slice(i).replace(re, '').slice(0, 60)
    const n = tail.search(NO), y = tail.search(YES)
    if (n >= 0 && (y < 0 || n <= y)) return { key, label, value: 'No', evidence: ev(l) }
    if (y >= 0) return { key, label, value: 'Yes', evidence: ev(l) }
  }
  return null
}

function marginOf(L, re, key, label) {
  for (const l of L) {
    if (!re.test(l)) continue
    const tail = l.slice(l.search(re))
    let status = null
    if (/\b(free|negative|uninvolved|clear|not\s+involved|no\s+tumou?r|no\s+malignancy)\b/i.test(tail)) status = 'Negative'
    if (/\b(involved|positive)\b/i.test(tail) && !/\bnot\s+involved|uninvolved\b/i.test(tail)) status = 'Positive'
    const d = tail.match(/(\d+(?:\.\d+)?)\s*(mm|cm)\b/i)
    const mm = d ? +(+d[1] * (d[2].toLowerCase() === 'cm' ? 10 : 1)).toFixed(1) : null
    if (!status && mm !== null) status = 'Negative'
    if (status || mm !== null) return [{ key, label, value: status, evidence: ev(l) }, mm !== null ? { key: `${key}_mm`, label: `${label} distance (mm)`, value: mm, evidence: ev(l) } : null].filter(Boolean)
  }
  return []
}

const HISTO = [
  [/signet[\s-]*ring/i, 'Signet-ring cell carcinoma'],
  [/mucinous\s+adenocarcinoma/i, 'Mucinous adenocarcinoma'],
  [/hepatocellular\s+carcinoma/i, 'Hepatocellular carcinoma'],
  [/cholangiocarcinoma/i, 'Cholangiocarcinoma'],
  [/gastrointestinal\s+stromal|\bGIST\b/i, 'GIST'],
  [/neuroendocrine/i, 'Neuroendocrine tumor / carcinoma'],
  [/invasive\s+lobular/i, 'Invasive lobular carcinoma'],
  [/invasive\s+(ductal|breast)\s+carcinoma|no\s+special\s+type|\bNST\b/i, 'Invasive breast carcinoma NST'],
  [/ductal\s+carcinoma\s+in\s+situ|\bDCIS\b/i, 'DCIS'],
  [/papillary\s+(thyroid\s+)?carcinoma/i, 'Papillary thyroid carcinoma'],
  [/follicular\s+(thyroid\s+)?carcinoma/i, 'Follicular thyroid carcinoma'],
  [/medullary\s+(thyroid\s+)?carcinoma/i, 'Medullary thyroid carcinoma'],
  [/anaplastic/i, 'Anaplastic carcinoma'],
  [/adrenocortical/i, 'Adrenocortical carcinoma'],
  [/squamous\s+cell\s+carcinoma/i, 'Squamous cell carcinoma'],
  [/sarcoma/i, 'Sarcoma'],
  [/lymphoma/i, 'Lymphoma'],
  [/adenocarcinoma/i, 'Adenocarcinoma'],
]

export function parsePathReport(raw) {
  const text = fixDigits(raw || '')
  const L = lines(text)
  const out = []
  const push = x => { if (!x) return; if (Array.isArray(x)) x.forEach(push); else if (!out.some(o => o.key === x.key)) out.push(x) }
  const find = re => L.find(l => re.test(l))

  // identifiers & dates (used to match the patient — stay on this device)
  { const l = find(/\bHN\b|hospital\s*(no|number)/i); const m = l && l.match(/(?:\bHN\b|hospital\s*(?:no|number))\.?\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{3,})/i); if (m) push({ key: '_hn', label: 'HN (ใช้จับคู่ผู้ป่วย)', value: m[1], evidence: ev(l) }) }
  { const l = find(/(date|collected|received|operat|surgery)/i); const m = l && l.match(/(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/); if (m) push({ key: '_date', label: 'Report / specimen date', value: m[1], evidence: ev(l) }) }

  // histology & grade
  for (const [re, v] of HISTO) { const l = find(re); if (l) { push({ key: 'histology', label: 'Histological type', value: v, evidence: ev(l) }); break } }
  { const l = find(/(well|moderately|poorly|un)[\s-]*differentiated|\bgrade\s*[1-4]\b|\bG[1-4]\b/i)
    if (l) { const t = l.toLowerCase(); const v = /poorly|grade\s*3|\bg3\b/.test(t) ? 'Poor (G3)' : /moderate|grade\s*2|\bg2\b/.test(t) ? 'Moderate (G2)' : /well|grade\s*1|\bg1\b/.test(t) ? 'Well (G1)' : /undifferentiated|grade\s*4|\bg4\b/.test(t) ? 'Undifferentiated (G4)' : null; if (v) push({ key: 'differentiation', label: 'Differentiation', value: v, evidence: ev(l) }) } }

  // size (greatest dimension, cm)
  { const l = find(/(tumou?r\s*size|greatest\s*dimension|size\s*of\s*tumou?r|measur)/i)
    if (l) { const m = l.match(/(\d+(?:\.\d+)?)(?:\s*[x×]\s*(\d+(?:\.\d+)?))?(?:\s*[x×]\s*(\d+(?:\.\d+)?))?\s*(cm|mm)\b/i); if (m) { const nums = [m[1], m[2], m[3]].filter(Boolean).map(Number); const cm = Math.max(...nums) / (m[4].toLowerCase() === 'mm' ? 10 : 1); push({ key: 'tumor_size_cm', label: 'Tumor size (cm)', value: +cm.toFixed(1), evidence: ev(l) }) } } }

  // depth of invasion (free text)
  { const l = find(/(depth\s+of\s+invasion|invades?\s+(into|through)|extends?\s+(into|through))/i); if (l) push({ key: 'depth', label: 'Depth of invasion', value: l.replace(/^.*?(depth\s+of\s+invasion\s*[:\-]?\s*)/i, '').slice(0, 80), evidence: ev(l) }) }

  push(presence(L, /lympho[\s-]*vascular|\bLVI\b|angiolymphatic|lymphatic\s+invasion/i, 'lvi', 'Lymphovascular invasion'))
  push(presence(L, /perineural|\bPNI\b/i, 'pni', 'Perineural invasion'))
  push(presence(L, /extramural\s+(venous|vascular)|\bEMVI\b/i, 'emvi', 'EMVI'))
  push(presence(L, /tumou?r\s+deposits?/i, 'tumor_deposits', 'Tumor deposits'))
  push(presence(L, /extra[\s-]*nodal|extracapsular|\bENE\b/i, 'ene', 'Extranodal extension'))
  { const l = find(/budding/i); const m = l && l.match(/\b(low|intermediate|high|bd\s*[123])\b/i); if (m) { const t = m[1].toLowerCase().replace(/\s/g, ''); push({ key: 'budding', label: 'Tumor budding', value: t === 'low' || t === 'bd1' ? 'Bd1 (low)' : t === 'intermediate' || t === 'bd2' ? 'Bd2 (intermediate)' : 'Bd3 (high)', evidence: ev(l) }) } }
  { const l = find(/regression\s+grade|\bTRG\b/i); const m = l && l.match(/(?:grade|TRG)\s*[:\-]?\s*([0-3])\b/i); if (m) push({ key: 'trg', label: 'Tumor regression grade', value: ['TRG 0 (complete)', 'TRG 1 (near complete)', 'TRG 2 (partial)', 'TRG 3 (poor/none)'][+m[1]], evidence: ev(l) }) }

  // MMR / MSI
  { const mmrL = L.filter(l => /\b(MLH1|PMS2|MSH2|MSH6)\b/i.test(l))
    if (mmrL.length) { const loss = mmrL.some(l => /\b(loss|lost|absent|deficient|negative)\b/i.test(l)); const kept = mmrL.every(l => /\b(retained|intact|preserved|positive)\b/i.test(l)); if (loss || kept) push({ key: 'mmr', label: 'MMR / MSI', value: loss ? 'dMMR / MSI-H' : 'pMMR / MSS', evidence: ev(mmrL.join(' · ')) }) }
    else { const l = find(/\bMSI[-\s]?H\b|\bMSS\b|microsatellite/i); if (l) push({ key: 'mmr', label: 'MMR / MSI', value: /MSI[-\s]?H|instab/i.test(l) && !/stable/i.test(l) ? 'dMMR / MSI-H' : 'pMMR / MSS', evidence: ev(l) }) } }

  // margins
  push(marginOf(L, /proximal\s+(resection\s+)?margin/i, 'prox_margin', 'Proximal margin'))
  push(marginOf(L, /distal\s+(resection\s+)?margin/i, 'distal_margin', 'Distal margin'))
  { const r = marginOf(L, /(circumferential|radial)[\s()a-z]*?margin|\bCRM\b/i, 'radial_margin', 'Radial / circumferential margin')
    push(r)
    const st = r.find(x => x.key === 'radial_margin'), mm = r.find(x => x.key === 'radial_margin_mm')
    if (st || mm) push({ key: 'crm', label: 'CRM (≤1 mm = positive)', value: (mm && mm.value <= 1) || st?.value === 'Positive' ? 'Positive (≤1 mm)' : 'Negative (>1 mm)', evidence: (st || mm).evidence }) }
  { const m = out.filter(o => ['prox_margin', 'distal_margin', 'radial_margin'].includes(o.key))
    if (m.length) push({ key: 'r_status', label: 'Resection status (inferred from margins)', value: m.some(x => x.value === 'Positive') ? 'R1' : 'R0', evidence: 'คำนวณจาก margin ที่อ่านได้ — ตรวจสอบก่อนยืนยัน', inferred: true }) }

  // lymph nodes
  { let pos = null, tot = null, evd = null
    for (const l of L) {
      if (!/lymph|nodes?\b|\bLNs?\b/i.test(l)) continue
      let m = l.match(/(\d+)\s*(?:out\s+)?(?:of|\/)\s*(\d+)\s*(?:\(?\s*(?:regional\s+)?(?:lymph\s+)?nodes?|LNs?)?/i)
      if (m && +m[1] <= +m[2] && +m[2] < 200) { pos = +m[1]; tot = +m[2]; evd = l; break }
      m = l.match(/no\s+(?:metasta\w*|tumou?r|carcinoma)[^\d]{0,40}(\d+)\s*(?:regional\s+)?(?:lymph\s+)?nodes?/i)
      if (m) { pos = 0; tot = +m[1]; evd = l; break }
    }
    if (tot === null) { const lt = find(/(number\s+of\s+)?(lymph\s+)?nodes?\s+(examined|retrieved|identified|found)/i); const lp = find(/(number\s+of\s+)?(lymph\s+)?nodes?\s+(involved|positive|with\s+metasta)/i); const nt = lt && lt.match(/(\d+)/), np = lp && lp.match(/(\d+)/); if (nt) { tot = +nt[1]; evd = lt } if (np) { pos = +np[1]; evd = evd ? `${evd} · ${lp}` : lp } }
    if (tot !== null) push({ key: 'ln_total', label: 'Total lymph nodes examined', value: tot, evidence: ev(evd) })
    if (pos !== null) push({ key: 'ln_pos', label: 'Positive lymph nodes', value: pos, evidence: ev(evd) }) }

  // pTNM
  { const T = ['Tis', 'T0', 'T1', 'T1a', 'T1b', 'T1c', 'T1mi', 'T2', 'T2a', 'T2b', 'T3', 'T3a', 'T3b', 'T4', 'T4a', 'T4b', 'TX'], Nn = ['N0', 'N1', 'N1mi', 'N1a', 'N1b', 'N1c', 'N2', 'N2a', 'N2b', 'N3', 'N3a', 'N3b', 'N3c', 'NX'], Mm = ['M0', 'M1', 'M1a', 'M1b', 'M1c']
    const norm = (p, v, list) => { const c = (p + v).replace(/\s/g, ''); const k = list.find(x => x.toLowerCase() === c.toLowerCase()); return k || null }
    for (const l of L) {
      const m = l.match(/\b(y?)p\s*T\s*(is|[0-4][a-d]?|mi|x)\b(?:.{0,12}?\b(?:y?p)?\s*N\s*([0-3](?:mi|[a-c])?|x)\b)?(?:.{0,12}?\b(?:y?p|c)?\s*M\s*([01][a-c]?)\b)?/i)
      if (!m) continue
      const y = !!m[1], t = norm('T', m[2], T), n = m[3] ? norm('N', m[3], Nn) : null, mm = m[4] ? norm('M', m[4], Mm) : null
      if (t) push({ key: y ? 'ypT' : 'pT', label: y ? 'ypT' : 'pT', value: t, evidence: ev(l) })
      if (n) push({ key: y ? 'ypN' : 'pN', label: y ? 'ypN' : 'pN', value: n, evidence: ev(l) })
      if (mm) push({ key: y ? 'ypM' : 'pM', label: y ? 'ypM' : 'pM', value: mm, evidence: ev(l) })
      if (t) break
    }
    const sl = find(/\bstage\s*(0|I{1,3}V?|IV)[ABC]?\b/i); const sm = sl && sl.match(/\bstage\s*((?:IV|I{1,3}|0)[ABC]?)\b/i); if (sm) push({ key: 'stage', label: 'Overall stage', value: sm[1].toUpperCase(), evidence: ev(sl) })
    const el = find(/AJCC|UICC/i); const em = el && el.match(/(AJCC|UICC)[^\d]{0,10}(\d)/i); if (em) push({ key: 'tnm_edition', label: 'TNM edition', value: `${em[1].toUpperCase()} ${em[2]}th`, evidence: ev(el) }) }

  // breast biomarkers
  { const l0 = find(/\bER\b|estrogen\s+receptor/i); const l = l0 && l0.slice(l0.search(/\bER\b|estrogen\s+receptor/i)).split(/,\s*(?=PR|PgR|HER|Ki)/i)[0]; if (l) { const pct = l.match(/(\d{1,3})\s*%/); const neg = /negative/i.test(l) || (pct && +pct[1] < 1); push({ key: 'br_er', label: 'ER', value: neg ? 'Negative' : pct && +pct[1] <= 10 ? 'Low positive (1–10%)' : /positive/i.test(l) || pct ? 'Positive' : null, evidence: ev(l) }) } }
  { const l0 = find(/\bPR\b|\bPgR\b|progesterone\s+receptor/i); const l = l0 && l0.slice(l0.search(/\bPR\b|\bPgR\b|progesterone/i)).split(/,\s*(?=HER|Ki|ER)/i)[0]; if (l) push({ key: 'br_pr', label: 'PR', value: /negative/i.test(l) ? 'Negative' : /positive|\d+\s*%/i.test(l) ? 'Positive' : null, evidence: ev(l) }) }
  { const l0 = find(/HER[\s-]?2/i); const l = l0 && l0.slice(l0.search(/HER[\s-]?2/i)).split(/,\s*(?=Ki|ER|PR)/i)[0]; const m = l && l.match(/\b(0|1\+|2\+|3\+)/); if (m) push({ key: 'br_her2', label: 'HER2 (IHC)', value: { '0': '0', '1+': '1+ (HER2-low)', '3+': '3+' }[m[1]] || null, raw: m[1], evidence: ev(l) }) }
  { const l0 = find(/ki[\s-]?67/i); const l = l0 && l0.slice(l0.search(/ki[\s-]?67/i)); const m = l && l.match(/(\d{1,3})\s*%/); if (m) push({ key: 'br_ki67', label: 'Ki-67 (%)', value: +m[1], evidence: ev(l) }) }

  return out.filter(x => x.value !== null && x.value !== undefined && x.value !== '')
}
