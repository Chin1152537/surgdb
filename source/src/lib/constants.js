// ───────────────── Lookups (single source of truth for form, import, export) ─────────────────
export const SUBSPECIALTIES = ['General Surgery', 'UGI', 'HPB', 'Breast', 'Vascular', 'Colorectal', 'Trauma']
export const SUBSPECIALTY_COLORS = {
  'General Surgery': '#14a37f', UGI: '#4f7cff', HPB: '#e0a100', Breast: '#c2417a', Vascular: '#d9472b', Colorectal: '#7a5c3a', Trauma: '#334155',
}
export const SEX = ['Male', 'Female']
export const ASA = ['I', 'II', 'III', 'IV', 'V', 'VI']
export const URGENCY = ['Elective', 'Urgent', 'Emergency']
export const APPROACHES = ['Open', 'Laparoscopic', 'Robotic', 'Endoscopic', 'Hybrid', 'Other']
export const ANESTHESIA = ['GA', 'RA', 'SA', 'LA', 'MAC', 'Sedation', 'Other']
export const SURGEON_ROLES = ['Primary', 'Assistant', 'Observer']
// Underlying diseases (multi-select). [code, label]. 'None' = confirmed no comorbidity (≠ missing/empty)
export const COMORBIDITIES = [
  ['DM', 'Diabetes mellitus'], ['HT', 'Hypertension'], ['DLP', 'Dyslipidemia'], ['CAD', 'Coronary artery disease'], ['CHF', 'Heart failure'],
  ['AF', 'Atrial fibrillation / arrhythmia'], ['CVA', 'Stroke / CVA'], ['PAD', 'Peripheral arterial disease'], ['CKD', 'CKD (non-dialysis)'], ['ESRD', 'ESRD on dialysis'],
  ['COPD', 'COPD'], ['Asthma', 'Asthma'], ['Cirrhosis', 'Cirrhosis / chronic liver disease'], ['Hepatitis', 'Chronic HBV / HCV'], ['HIV', 'HIV'],
  ['Malignancy', 'Other active malignancy'], ['Immunosuppression', 'Immunosuppression / chronic steroid'], ['Thyroid', 'Thyroid disease'], ['Dementia', 'Dementia'],
  ['Smoking', 'Current smoker'], ['Anticoagulant', 'Anticoagulant / antiplatelet use'],
]
export const CM_CODES = COMORBIDITIES.map(c => c[0])
// free-text → codes (import / paste): "DM, HT, CKD3" → ['DM','HT','CKD']
const CM_SYN = [[/\bdm\b|diabet|เบาหวาน|t2dm|niddm/i, 'DM'], [/\bht\b|\bhtn\b|hypertens|ความดัน/i, 'HT'], [/dlp|dyslipid|hyperlipid|ไขมัน/i, 'DLP'], [/\bcad\b|\bihd\b|coronary|ischemic heart|\bmi\b|หัวใจขาดเลือด/i, 'CAD'], [/chf|heart failure|hfref|hfpef|หัวใจล้มเหลว/i, 'CHF'], [/\baf\b|atrial fib|arrhythm/i, 'AF'], [/cva|stroke|อัมพ/i, 'CVA'], [/\bpad\b|peripheral arter/i, 'PAD'], [/esrd|dialysis|hd\b|capd|ฟอกไต/i, 'ESRD'], [/ckd|chronic kidney|ไตเรื้อรัง|\bcrf\b/i, 'CKD'], [/copd|emphysema/i, 'COPD'], [/asthma|หอบหืด/i, 'Asthma'], [/cirrho|chronic liver|ตับแข็ง/i, 'Cirrhosis'], [/hbv|hcv|hepatitis b|hepatitis c|ไวรัสตับ/i, 'Hepatitis'], [/\bhiv\b/i, 'HIV'], [/thyroid|ไทรอยด์|graves/i, 'Thyroid'], [/dementia|alzheimer|สมองเสื่อม/i, 'Dementia'], [/smok|บุหรี่/i, 'Smoking'], [/warfarin|doac|anticoag|aspirin|clopidogrel|antiplatelet/i, 'Anticoagulant'], [/steroid|immunosupp|transplant/i, 'Immunosuppression']]
export function parseComorbidities(text) {
  const t = String(text || '').trim(); if (!t) return []
  if (/^(none|no|nil|ไม่มี|-|no ud|no u\/d)$/i.test(t)) return ['None']
  const out = new Set()
  for (const part of t.split(/[,;/+\n]|\band\b|และ/)) { const p = part.trim(); if (!p) continue; const hit = CM_SYN.find(([re]) => re.test(p)); out.add(hit ? hit[1] : p) }
  if (out.has('ESRD')) out.delete('CKD')
  return [...out]
}
export const cmLabel = c => COMORBIDITIES.find(x => x[0] === c)?.[1] || c
export const WOUND_CLASS = ['Clean', 'Clean-contaminated', 'Contaminated', 'Dirty']
export const YESNO = ['Yes', 'No']
export const CD_GRADES = ['I', 'II', 'IIIa', 'IIIb', 'IVa', 'IVb', 'V']
export const CD_RANK = { I: 1, II: 2, IIIa: 3, IIIb: 4, IVa: 5, IVb: 6, V: 7 }
export const CD_DESC = {
  I: 'Any deviation from normal course without need for pharmacological, surgical, endoscopic or radiological intervention (antiemetics, antipyretics, analgesics, diuretics, electrolytes, physiotherapy, bedside wound opening allowed)',
  II: 'Requiring pharmacological treatment beyond Grade I (incl. blood transfusion, TPN)',
  IIIa: 'Surgical, endoscopic or radiological intervention NOT under general anesthesia',
  IIIb: 'Intervention under general anesthesia',
  IVa: 'Life-threatening complication requiring IC/ICU management — single organ dysfunction',
  IVb: 'Life-threatening complication requiring IC/ICU management — multi-organ dysfunction',
  V: 'Death of the patient',
}
export const COMPLICATION_CATEGORIES = [
  'Surgical site infection', 'Wound dehiscence', 'Bleeding / Hematoma', 'Anastomotic leak', 'Chyle / Lymphatic leak',
  'Bile leak', 'Intra-abdominal collection', 'Ileus / Obstruction', 'Stoma complication', 'Flap necrosis / Skin necrosis',
  'Seroma', 'Pneumonia / Respiratory', 'Cardiac (MI / Arrhythmia)', 'Thromboembolic (DVT / PE)', 'Urinary (UTI / Retention)',
  'Acute kidney injury', 'Sepsis', 'Graft / Vascular complication', 'Disease progression', 'Death', 'Other',
]
// default + user-added causes (Settings → Complication causes)
export const getCauses = db => [...COMPLICATION_CATEGORIES.filter(c => c !== 'Other'), ...((db?.settings?.customCauses) || []), 'Other']
export const EVENT_TIMING = ['Intraoperative', 'Postoperative ≤30 d', 'Postoperative >30 d']
export const REFLECTION_CATEGORIES = ['Technical Skill', 'Decision Making', 'Medical Knowledge', 'Communication', 'Teamwork', 'Professionalism', 'Patient Safety']
export const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

export const STOMA_OPTIONS = ['None', 'Loop ileostomy', 'Right loop transverse colostomy', 'Left loop transverse colostomy', 'Loop sigmoid colostomy', 'Loop colostomy (other site)', 'End colostomy', 'End ileostomy', 'Double-barrel stoma']
// suggest stoma type from the operation name (used when the field is still empty)
export function guessStoma(name) {
  const t = (name || '').toLowerCase()
  if (/right\s+loop\s+transverse\s+colostomy/.test(t)) return 'Right loop transverse colostomy'
  if (/left\s+loop\s+transverse\s+colostomy/.test(t)) return 'Left loop transverse colostomy'
  if (/loop\s+sigmoid\s+colostomy/.test(t)) return 'Loop sigmoid colostomy'
  if (/loop\s+ileostomy/.test(t) && !/closure|reversal/.test(t)) return 'Loop ileostomy'
  if (/hartmann|end\s+colostomy/.test(t)) return 'End colostomy'
  if (/end\s+ileostomy/.test(t)) return 'End ileostomy'
  return null
}

// ───────────────── Specialty-specific variables (configurable, optional) ─────────────────
// type: text | number | select | yesno
export const SPECIALTY_FIELDS = {
  'General Surgery': [
    { key: 'gs_procedure_type', label: 'Procedure type', type: 'select', options: ['Hernia', 'Appendix', 'Gallbladder', 'Anorectal', 'Soft tissue', 'Bowel', 'Upper GI', 'Other'] },
    { key: 'gs_hernia_class', label: 'Hernia classification (EHS)', type: 'select', options: ['Primary inguinal – lateral', 'Primary inguinal – medial', 'Femoral', 'Umbilical', 'Epigastric', 'Incisional', 'Recurrent'] },
    { key: 'gs_appendicitis', label: 'Appendicitis severity', type: 'select', options: ['Uncomplicated', 'Gangrenous', 'Perforated', 'Abscess', 'Normal appendix'] },
    { key: 'gs_gb_pathology', label: 'Gallbladder pathology', type: 'select', options: ['Symptomatic cholelithiasis', 'Acute cholecystitis', 'Chronic cholecystitis', 'Polyp', 'Malignancy', 'Other'] },
  ],
  UGI: [
    { key: 'ugi_procedure', label: 'Procedure category', type: 'select', options: ['Gastrectomy', 'Esophagectomy', 'Peptic ulcer surgery (perforation/bleeding)', 'Gastrojejunostomy / bypass', 'Bariatric / metabolic', 'Anti-reflux / hiatal hernia', 'Achalasia (Heller myotomy / POEM)', 'Feeding access (gastrostomy / jejunostomy)', 'GIST / local resection', 'Other'] },
    { key: 'ugi_indication', label: 'Indication', type: 'select', options: ['Malignancy', 'Perforation', 'Bleeding', 'Obstruction', 'Benign disease', 'Obesity', 'Nutritional support', 'Other'] },
    { key: 'ugi_extent', label: 'Extent of gastric resection', type: 'select', options: ['None', 'Wedge / local', 'Distal (subtotal)', 'Proximal', 'Total', 'Completion'] },
    { key: 'ugi_reconstruction', label: 'Reconstruction', type: 'select', options: ['None', 'Billroth I', 'Billroth II', 'Roux-en-Y', 'Esophagojejunostomy (Roux-en-Y)', 'Gastric conduit', 'Double tract', 'Other'] },
    { key: 'ugi_perf_size_mm', label: 'Perforation size (mm)', type: 'number' },
    { key: 'ugi_boey', label: 'Boey score (perforated ulcer)', type: 'select', options: ['0', '1', '2', '3'] },
    { key: 'ugi_hp', label: 'H. pylori status', type: 'select', options: ['Positive', 'Negative', 'Not tested'] },
    { key: 'ugi_leak', label: 'Anastomotic / suture-line leak', type: 'select', options: ['No', 'Yes – conservative', 'Yes – intervention', 'Yes – reoperation'] },
    { key: 'ugi_bmi_preop', label: 'Preoperative BMI (bariatric)', type: 'number' },
  ],
  HPB: [
    { key: 'hpb_tumor_size', label: 'Tumor size (cm)', type: 'number' },
    { key: 'hpb_hepatectomy', label: 'Type of hepatectomy', type: 'select', options: ['Wedge / Non-anatomical', 'Segmentectomy', 'Left hepatectomy', 'Right hepatectomy', 'Extended', 'Central', 'None'] },
    { key: 'hpb_vascular_resection', label: 'Vascular resection', type: 'yesno' },
    { key: 'hpb_biliary_recon', label: 'Biliary reconstruction', type: 'yesno' },
    { key: 'hpb_tokyo_grade', label: 'Tokyo Guidelines grade (cholecystitis)', type: 'select', options: ['I', 'II', 'III', 'N/A'] },
  ],
  Breast: [
    { key: 'br_tumor_size', label: 'Tumor size (cm)', type: 'number' },
    { key: 'br_nodal', label: 'Nodal status', type: 'select', options: ['cN0', 'cN1', 'cN2', 'cN3', 'pN0', 'pN+'] },
    { key: 'br_axilla', label: 'Axillary procedure', type: 'select', options: ['None', 'SLNB', 'ALND', 'SLNB → ALND'] },
    { key: 'br_surgery', label: 'Breast surgery', type: 'select', options: ['Breast conserving surgery', 'Mastectomy', 'Mastectomy + reconstruction', 'Excision biopsy'] },
  ],
  Vascular: [
    { key: 'vs_indication', label: 'Indication', type: 'select', options: ['CLTI', 'Claudication', 'Aneurysm', 'Trauma', 'Dialysis access', 'Infection / Gangrene', 'Other'] },
    { key: 'vs_graft', label: 'Graft type', type: 'select', options: ['None', 'Autologous vein', 'PTFE', 'Dacron', 'Other'] },
    { key: 'vs_anastomosis', label: 'Anastomosis type', type: 'select', options: ['End-to-end', 'End-to-side', 'Side-to-side', 'N/A'] },
    { key: 'vs_distal_target', label: 'Distal target', type: 'text' },
    { key: 'vs_patency', label: 'Patency at follow-up', type: 'select', options: ['Primary patency', 'Assisted primary', 'Secondary', 'Occluded', 'N/A'] },
  ],
  Colorectal: [
    { key: 'cr_tumor_location', label: 'Tumor location', type: 'select', options: ['Caecum / Ascending', 'Hepatic flexure / Transverse', 'Splenic flexure / Descending', 'Sigmoid', 'Upper rectum', 'Middle rectum', 'Lower rectum', 'Anal canal', 'N/A'] },
    { key: 'cr_resection', label: 'Type of resection', type: 'select', options: ['Right hemicolectomy', 'Extended right hemicolectomy', 'Left hemicolectomy', 'Sigmoidectomy', 'Anterior resection', 'LAR / ULAR', 'APR', "Hartmann's", 'Total colectomy', 'None'] },
    { key: 'cr_anastomosis', label: 'Anastomosis', type: 'select', options: ['None', 'Stapled', 'Hand-sewn', 'Intracorporeal', 'Extracorporeal'] },
    { key: 'cr_stoma', label: 'Stoma', type: 'select', options: STOMA_OPTIONS },
    { key: 'cr_leak_test', label: 'Leak test', type: 'select', options: ['Not done', 'Negative', 'Positive – repaired'] },
    { key: 'cr_anastomotic_leak', label: 'Anastomotic leak (ISREC grade)', type: 'select', options: ['No', 'Grade A', 'Grade B', 'Grade C'] },
  ],
  Trauma: [
    { key: 'tr_mechanism', label: 'Injury mechanism', type: 'select', options: ['Blunt – MVC', 'Blunt – Fall', 'Blunt – Assault', 'Penetrating – Stab', 'Penetrating – Gunshot', 'Other'] },
    { key: 'tr_organ', label: 'Organ injury', type: 'text' },
    { key: 'tr_grade', label: 'Injury grade (AAST)', type: 'select', options: ['I', 'II', 'III', 'IV', 'V', 'VI'] },
    { key: 'tr_iss', label: 'ISS', type: 'number' },
    { key: 'tr_contamination', label: 'Contamination level', type: 'select', options: ['Clean', 'Clean-contaminated', 'Contaminated', 'Dirty'] },
    { key: 'tr_dcs', label: 'Damage control surgery', type: 'yesno' },
  ],
}

// ───────────────── Procedure catalog (from "🔪 Procedure Count" sheet) ─────────────────
// match: regex on lower-case operation name; unit: optional subspecialty restriction; not: exclusion regex
// A single operation may count toward several catalog items (e.g. EL + ED thoracotomy + packing).
export const DEFAULT_CATALOG = [
  { id: 'p01', group: 'Basic / General', name: 'Appendectomy (open)', target: 10, match: 'open appendectomy' },
  { id: 'p02', group: 'Basic / General', name: 'Appendectomy (laparoscopic)', target: 20, match: 'laparoscopic appendectomy|lap\\.? appendectomy' },
  { id: 'p04', group: 'Basic / General', name: 'Hemorrhoidectomy (open)', target: 10, match: 'hemorrhoidectomy|haemorrhoidectomy' },
  { id: 'p05', group: 'Basic / General', name: 'Incision and drainage', target: 10, match: 'incision and drainage|\\bi&d\\b|coring out' },
  { id: 'p06', group: 'Basic / General', name: 'Inguinal hernia (open)', target: 10, match: 'hernioplasty|lichtenstein|inguinal herniorrhaphy', not: 'umbilical|incisional|tapp|tep' },
  { id: 'p07', group: 'Basic / General', name: 'Laparoscopic TAPP/TEP', target: 5, match: '\\btapp\\b|\\btep\\b' },
  { id: 'p08', group: 'Basic / General', name: 'Incisional/umbilical hernia (open)', target: 5, match: 'incisional hernia|umbilical hernia|umbilical herniorrhaphy' },
  { id: 'p09', group: 'Basic / General', name: 'Laparoscopic IPOM', target: 5, match: '\\bipom\\b' },
  { id: 'p10', group: 'Basic / General', name: 'Wound debridement / closure', target: 10, match: 'debrid|suture wound|wound closure', not: 'amputation', notUnit: 'Vascular' },
  { id: 'p11', group: 'Basic / General', name: 'Feeding / gastrostomy', target: 5, match: 'jejunostomy|gastrostomy|\\bpeg\\b' },
  { id: 'p12', group: 'Basic / General', name: 'Lymph node biopsy', target: 5, match: 'lymph node biopsy|node excision' },
  { id: 'p13', group: 'Colorectal', name: 'Right hemicolectomy (lap)', target: 5, match: 'laparoscopic (extended )?right hemicolectomy' },
  { id: 'p14', group: 'Colorectal', name: 'Left hemicolectomy (lap)', target: 5, match: 'laparoscopic left hemicolectomy' },
  { id: 'p15', group: 'Colorectal', name: 'Anterior resection / LAR (lap)', target: 5, match: 'laparoscopic (low )?anterior resection|laparoscopic u?lar\\b' },
  { id: 'p16', group: 'Colorectal', name: 'Colectomy (open)', target: 5, match: 'hemicolectomy|sigmoidectomy|colectomy', not: 'laparoscopic' },
  { id: 'p17', group: 'Colorectal', name: 'Loop colostomy creation', target: 5, match: 'loop (transverse )?colostomy|loop ileostomy' },
  { id: 'p18', group: 'Colorectal', name: "Hartmann's procedure", target: 5, match: 'hartmann' },
  { id: 'p19', group: 'Colorectal', name: 'Colostomy reversal', target: 5, match: 'closure (ileo|colo)stomy|(ileo|colo)stomy closure|reversal' },
  { id: 'p20', group: 'Colorectal', name: 'Revision / resuture ostomy', target: 3, match: 'resuture ostomy|revision.*stomy|stoma revision' },
  { id: 'p21', group: 'Colorectal', name: 'Fistula surgery', target: 5, match: 'fistul|\\bfips\\b|lift procedure|seton' },
  { id: 'p22', group: 'Colorectal', name: 'Pilonidal sinus excision', target: 5, match: 'pilonidal|karydakis|limberg' },
  { id: 'p23', group: 'HPB', name: 'Laparoscopic cholecystectomy', target: 5, match: 'cholecystectomy|\\blc\\b' },
  { id: 'p24', group: 'HPB', name: 'Limited hepatic resection (assist)', target: 3, match: 'limited resection liver|wedge liver|liver wedge|non-?anatomical (liver|hepatic)' },
  { id: 'p25', group: 'HPB', name: 'Central hepatectomy (assist)', target: 2, match: 'central hepatectomy' },
  { id: 'p26', group: 'HPB', name: 'Whipple / PD (observer/assist)', target: 5, match: 'whipple|pancreaticoduodenectomy|\\bppd\\b' },
  { id: 'p27', group: 'Breast', name: 'Mastectomy with SLNB', target: 10, match: 'mastectomy' },
  { id: 'p28', group: 'Breast', name: 'Wide local excision (BCT) with SLNB/ALND', target: 5, match: '\\bbct\\b|wide local excision' },
  { id: 'p29', group: 'Breast', name: 'Needle-localized excision with SLNB', target: 5, match: '\\bnle\\b|needle locali' },
  { id: 'u01', group: 'Upper GI', name: 'Perforated peptic ulcer repair', target: 5, match: 'graham|cellan|omental patch|ulcer repair|perforat.*(ulcer|duoden|gastric)' },
  { id: 'u02', group: 'Upper GI', name: 'Gastrectomy (subtotal / total)', target: 3, match: 'gastrectomy', not: 'sleeve' },
  { id: 'u03', group: 'Upper GI', name: 'Gastrojejunostomy / bypass', target: 3, match: 'gastrojejunostomy|gastroenterostomy|\\bgj\\b', not: 'roux-en-y gastric bypass|rygb' },
  { id: 'u04', group: 'Upper GI', name: 'Esophagectomy', target: 2, match: 'esophagectomy|oesophagectomy|ivor lewis|mckeown' },
  { id: 'u05', group: 'Upper GI', name: 'Fundoplication / hiatal hernia repair', target: 3, match: 'fundoplication|nissen|toupet|hiatal hernia|hiatoplasty' },
  { id: 'u06', group: 'Upper GI', name: 'Heller myotomy', target: 2, match: 'heller|cardiomyotomy' },
  { id: 'u07', group: 'Upper GI', name: 'Bariatric surgery (sleeve / RYGB)', target: 3, match: 'sleeve|rygb|roux-en-y gastric bypass|bariatric|one anastomosis gastric bypass|oagb' },
  { id: 'p30', group: 'Vascular / Trauma', name: 'Amputation', target: 5, match: 'amputation' },
  { id: 'p31', group: 'Vascular / Trauma', name: 'Debridement (wet gangrene)', target: 5, match: 'debrid', unit: 'Vascular', not: 'amputation' },
  { id: 'p32', group: 'Vascular / Trauma', name: 'Emergency laparotomy (lead)', target: 5, match: '^(re )?el\\b|exploratory laparotomy|explore laparotomy' },
  { id: 'p33', group: 'Vascular / Trauma', name: 'Damage control surgery (assist)', target: 3, match: '\\bdcs\\b|damage control' },
  { id: 'p34', group: 'Vascular / Trauma', name: 'Preperitoneal packing', target: 5, match: 'pre ?-?peritoneal packing' },
  { id: 'p35', group: 'Vascular / Trauma', name: 'ED thoracotomy', target: 3, match: 'ed thoracotomy|resuscitative thoracotomy' },
]

export function matchCatalog(op, catalog) {
  const name = (op.operationName || '').toLowerCase()
  const out = []
  for (const c of catalog) {
    try {
      if (!c.match || !new RegExp(c.match, 'i').test(name)) continue
      if (c.not && new RegExp(c.not, 'i').test(name)) continue
      if (c.unit && op.subspecialty !== c.unit) continue
      if (c.notUnit && op.subspecialty === c.notUnit) continue
      out.push(c.id)
    } catch { /* invalid regex typed by user */ }
  }
  return out
}

// ───────────────── Data dictionary for export (03_Data_Dictionary) ─────────────────
export const DICT_OPERATIONS = [
  ['Operation_ID', 'Unique operation identifier', 'String', 'OP-YYYY-NNNN', '', 'Primary key; one row per operation'],
  ['Patient_ID', 'Study patient ID (de-identified)', 'String', 'P-NNNNN', '', 'Pseudonymous; links multiple operations of the same patient. HN is NOT exported in research datasets'],
  ['Subspecialty', 'Surgical unit', 'Categorical', 'See 04_Lookups', '', 'Unit responsible for the operation'],
  ['Operation_Date', 'Date of operation', 'Date', 'YYYY-MM-DD', '', ''],
  ['Year', 'Year of operation', 'Integer', '', '', 'Derived from Operation_Date'],
  ['Month', 'Month of operation', 'Integer', '1–12', '', 'Derived from Operation_Date'],
  ['Age', 'Age at operation', 'Integer', '', 'years', ''],
  ['Sex', 'Sex', 'Categorical', 'Male / Female', '', ''],
  ['ASA', 'ASA physical status', 'Categorical', 'I–VI', '', 'American Society of Anesthesiologists classification'],
  ['BMI', 'Body mass index', 'Numeric', '', 'kg/m²', ''],
  ['Comorbidities', 'Underlying diseases at time of operation', 'Multi-select (text)', 'Codes separated by “; ” — see Cm_* columns', '', '“None” = confirmed no comorbidity; blank = not recorded'],
  ['Comorbidity_count', 'Number of recorded comorbidities', 'Integer', '0–', '', '0 = None; blank = not recorded'],
  ...[['DM', 'Diabetes mellitus'], ['HT', 'Hypertension'], ['DLP', 'Dyslipidemia'], ['CAD', 'Coronary artery disease'], ['CHF', 'Heart failure'], ['AF', 'Atrial fibrillation / arrhythmia'], ['CVA', 'Stroke / CVA'], ['PAD', 'Peripheral arterial disease'], ['CKD', 'CKD (non-dialysis)'], ['ESRD', 'ESRD on dialysis'], ['COPD', 'COPD'], ['Asthma', 'Asthma'], ['Cirrhosis', 'Cirrhosis / chronic liver disease'], ['Hepatitis', 'Chronic HBV / HCV'], ['HIV', 'HIV'], ['Malignancy', 'Other active malignancy'], ['Immunosuppression', 'Immunosuppression / chronic steroid'], ['Thyroid', 'Thyroid disease'], ['Dementia', 'Dementia'], ['Smoking', 'Current smoker'], ['Anticoagulant', 'Anticoagulant / antiplatelet use']].map(([c, l]) => [`Cm_${c}`, `Comorbidity: ${l}`, 'Binary', '1 = Yes, 0 = No', '', 'Blank when comorbidities not recorded']),
  ['Diagnosis', 'Preoperative diagnosis', 'String', 'Free text', '', ''],
  ['Pathology', 'Final pathology', 'String', 'Free text', '', ''],
  ['Operation_Name', 'Operation performed', 'String', 'Free text', '', 'As recorded by surgeon'],
  ['Procedure_Group', 'Standardized procedure category', 'Categorical', 'Catalog (Settings)', '', 'Auto-mapped from Operation_Name; multiple separated by "; "'],
  ['Other_Procedures', 'Additional procedures in the same operation', 'String', 'Free text', '', 'Separated by "; " — one row per procedure in sheet 04b_Procedures'],
  ['N_Procedures', 'Number of procedures in this operation', 'Integer', '≥1', '', 'Primary + additional'],
  ['Urgency', 'Elective / Urgent / Emergency', 'Categorical', 'See 04_Lookups', '', ''],
  ['Surgical_Approach', 'Surgical approach', 'Categorical', 'See 04_Lookups', '', 'Intention-to-treat approach; see Conversion'],
  ['Surgical_Approach_Other', 'Surgical approach — specify', 'Text', '', '', 'Free text when Surgical_Approach = Other'],
  ['Anesthesia', 'Anesthesia type', 'Categorical', 'See 04_Lookups', '', ''],
  ['Anesthesia_Other', 'Anesthesia — specify', 'Text', '', '', 'Free text when Anesthesia = Other'],
  ['Surgeon_ID', 'Primary surgeon ID', 'String', 'S-NNN', '', 'Pseudonymous surgeon code'],
  ['Primary_Surgeon_Other', 'Primary surgeon (free text)', 'String', '', '', 'Used when the primary surgeon is not in the surgeon list (e.g. assisted cases)'],
  ['Surgeon_Role', 'Role of the logged-in surgeon (personal log)', 'Categorical', 'Primary / Assistant / Observer', '', ''],
  ['Operative_Time', 'Operative time (skin-to-skin)', 'Integer', '', 'minutes', ''],
  ['EBL', 'Estimated blood loss', 'Integer', '', 'mL', ''],
  ['Transfusion', 'Intraoperative transfusion', 'Binary', '1 = Yes, 0 = No', '', ''],
  ['Conversion', 'Conversion to open', 'Binary', '1 = Yes, 0 = No', '', 'Minimally invasive approaches only'],
  ['Drain', 'Drain insertion', 'Binary', '1 = Yes, 0 = No', '', ''],
  ['Wound_Class', 'Surgical wound class', 'Categorical', 'Clean / Clean-contaminated / Contaminated / Dirty', '', 'CDC wound classification'],
  ['Any_Complication', 'Any postoperative complication', 'Binary', '1 = Yes, 0 = No', '', 'Derived: ≥1 row in 02_Complications'],
  ['N_Complications', 'Number of complication events', 'Integer', '', '', 'Derived'],
  ['Max_CD_Grade', 'Highest Clavien-Dindo grade', 'Categorical', 'None, I, II, IIIa, IIIb, IVa, IVb, V', '', 'Derived per operation (worst event)'],
  ['Max_CD_Numeric', 'Highest Clavien-Dindo grade (ordinal)', 'Integer', '0=None 1=I 2=II 3=IIIa 4=IIIb 5=IVa 6=IVb 7=V', '', 'Derived; for ordinal regression'],
  ['Major_Complication', 'Major complication (CD ≥ IIIa)', 'Binary', '1 = Yes, 0 = No', '', 'Derived'],
  ['Reoperation', 'Unplanned return to OR within 30 d', 'Binary', '1 = Yes, 0 = No', '', ''],
  ['Length_of_Stay', 'Postoperative length of stay', 'Integer', '', 'days', 'Discharge date − operation date'],
  ['Discharge_Date', 'Discharge date', 'Date', 'YYYY-MM-DD', '', ''],
  ['Readmission_30d', 'Readmission within 30 d of discharge', 'Binary', '1 = Yes, 0 = No', '', ''],
  ['Mortality_30d', 'Death within 30 d of operation', 'Binary', '1 = Yes, 0 = No', '', ''],
  ['ICU_Admission', 'Postoperative ICU admission', 'Binary', '1 = Yes, 0 = No', '', ''],
  ['FollowUp_Complete', '30-day follow-up completed', 'Binary', '1 = Yes, 0 = No', '', 'Outcomes of 0-rows may be incomplete'],
]
export const DICT_COMPLICATIONS = [
  ['Complication_ID', 'Unique complication event ID', 'String', 'CX-NNNNN', '', 'Primary key; one row per event'],
  ['Operation_ID', 'Linked operation', 'String', '', '', 'Foreign key → 01_Operations'],
  ['Complication_Date', 'Date of onset / diagnosis', 'Date', 'YYYY-MM-DD', '', ''],
  ['Postop_Day', 'Postoperative day of event', 'Integer', '', 'days', 'Complication_Date − Operation_Date'],
  ['Complication_Type', 'Complication cause', 'Categorical', 'See 04_Lookups (default + user-added causes)', '', 'Cause of the complication event; "Death" = fatal event (CD V)'],
  ['Complication_Detail', 'Description', 'String', 'Free text', '', ''],
  ['Clavien_Dindo_Grade', 'Clavien-Dindo grade', 'Categorical', 'I, II, IIIa, IIIb, IVa, IVb, V', '', 'Dindo D, et al. Ann Surg 2004;240:205-13'],
  ['Clavien_Dindo_Numeric', 'Clavien-Dindo (ordinal)', 'Integer', '1–7', '', ''],
  ['Intervention_or_Treatment', 'Treatment given', 'String', 'Free text', '', ''],
  ['Event_Timing', 'Timing of event', 'Categorical', 'See 04_Lookups', '', ''],
]
