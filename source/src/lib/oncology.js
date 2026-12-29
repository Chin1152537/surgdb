// ════════════════════════════════════════════════════════════════════
//  Universal Surgical Oncology module — variables, coding, derived outcomes
// ════════════════════════════════════════════════════════════════════

// Missing-data taxonomy (spec §7): blank = Missing (never entered)
export const NA = 'N/A', UNK = 'Unknown', NR = 'Not recorded'
export const SPECIAL = [UNK, NR, NA]
export const SPECIAL_CODE = { [NA]: 7, [UNK]: 8, [NR]: 9 } // codebook: 7 = Not applicable, 8 = Unknown, 9 = Not recorded, blank = Missing
export const YN = ['Yes', 'No', ...SPECIAL]

export const CANCER_TYPES = [
  'Colorectal cancer', 'Gastric cancer', 'Esophageal cancer', 'Hepatocellular carcinoma', 'Cholangiocarcinoma', 'Gallbladder cancer',
  'Pancreatic cancer', 'Breast cancer', 'Thyroid cancer', 'Adrenal cancer', 'Soft tissue tumor', 'Other surgical malignancy',
]

const T = ['TX', 'T0', 'Tis', 'T1', 'T1a', 'T1b', 'T1c', 'T1mi', 'T2', 'T2a', 'T2b', 'T3', 'T3a', 'T3b', 'T4', 'T4a', 'T4b']
const N = ['NX', 'N0', 'N1', 'N1mi', 'N1a', 'N1b', 'N1c', 'N2', 'N2a', 'N2b', 'N3', 'N3a', 'N3b', 'N3c']
const M = ['M0', 'M1', 'M1a', 'M1b', 'M1c']
const STAGE = ['0', 'I', 'IA', 'IB', 'II', 'IIA', 'IIB', 'IIC', 'III', 'IIIA', 'IIIB', 'IIIC', 'IV', 'IVA', 'IVB', 'IVC']
const MARGIN = ['Negative', 'Positive', ...SPECIAL]

// residual tumor in the resected specimen — "no residual" hides tumor-measurement fields and sets them to N/A
export const NO_RESIDUAL = ['No residual tumor — after neoadjuvant therapy (pCR)', 'No residual tumor — after prior excision / biopsy']
export const RESIDUAL = ['Present', ...NO_RESIDUAL, UNK, NR]
// breast histologic types (WHO Classification of Breast Tumours, 5th ed.; NCCN favourable / special histologies included)
export const BREAST_HISTOLOGY = [
  'Invasive breast carcinoma NST', 'Invasive breast carcinoma NST with medullary pattern', 'Invasive lobular carcinoma', 'Invasive lobular carcinoma — pleomorphic', 'Mixed NST and lobular carcinoma',
  'Tubular carcinoma', 'Cribriform carcinoma', 'Mucinous carcinoma', 'Mucinous cystadenocarcinoma', 'Invasive micropapillary carcinoma',
  'Invasive papillary carcinoma', 'Solid papillary carcinoma', 'Encapsulated papillary carcinoma', 'Apocrine carcinoma',
  'Metaplastic carcinoma', 'Low-grade adenosquamous carcinoma', 'Fibromatosis-like metaplastic carcinoma',
  'Adenoid cystic carcinoma', 'Secretory carcinoma', 'Acinic cell carcinoma', 'Mucoepidermoid carcinoma', 'Tall cell carcinoma with reversed polarity',
  'Neuroendocrine tumor / carcinoma', 'DCIS', 'LCIS — classic', 'LCIS — pleomorphic / florid', 'Paget disease of the nipple', 'Malignant phyllodes tumor', 'Other',
]
// which fields show for the chosen cancer type / residual status
// choosing "no residual" fills the hidden measurement fields with N/A (and the response fields after neoadjuvant); back to "Present" clears those N/A
export function residualPatch(onc, v) {
  const all = [...ONC_MODULES.flatMap(m => m.fields), ...(DISEASE_FIELDS[onc.cancerType] || [])].filter(fd => fd.noResidualHide)
  const p = { residual: v }
  if (NO_RESIDUAL.includes(v)) {
    for (const fd of all) if (fd.type === 'select' || fd.type === 'text') p[fd.key] = NA; else p[fd.key] = ''
    if (v === NO_RESIDUAL[0]) { p.trg = 'TRG 0 (complete)'; if (onc.cancerType === 'Breast cancer') { p.br_pcr = 'Yes'; p.br_rcb = 'RCB-0 (pCR)' } }
  } else if (NO_RESIDUAL.includes(onc.residual)) for (const fd of all) if (onc[fd.key] === NA) p[fd.key] = ''
  return p
}
export const fieldShown = (fd, onc = {}) => (!fd.only || !onc.cancerType || fd.only.includes(onc.cancerType)) && (!fd.not || !fd.not.includes(onc.cancerType)) && !(fd.noResidualHide && NO_RESIDUAL.includes(onc.residual))
export const optionsFor = (fd, onc = {}) => { const o = fd.optionsBy?.[onc.cancerType] || fd.options; const v = onc[fd.key]; return o && v && typeof v === 'string' && !o.includes(v) ? [v, ...o] : o }

// f(key, label, type, options|extra) — type: select | multi | number | int | date | text
const f = (key, label, type, o = {}, extra = {}) => ({ key, label, type, ...(Array.isArray(o) ? { options: o } : o), ...extra })

// ── Universal modules (apply to every cancer type) ──
export const ONC_MODULES = [
  { id: 'M01', title: '01 · Demographics (at surgery)', sheet: 'Patient', fields: [
    f('cci', 'Charlson Comorbidity Index', 'int', { unit: 'points' }),
    f('ecog', 'ECOG performance status', 'select', ['0', '1', '2', '3', '4', ...SPECIAL]),
    f('smoking', 'Smoking status', 'select', ['Never', 'Former', 'Current', ...SPECIAL]),
  ] },
  { id: 'M02', title: '02 · Diagnosis & preoperative', sheet: 'Operation', fields: [
    f('primary_site', 'Primary tumor site', 'text', { def: 'Organ of origin (ICD-O topography if available)' }),
    f('biopsy_histology', 'Preoperative biopsy histology', 'text'),
    f('cT', 'Clinical T', 'select', [...T, ...SPECIAL]), f('cN', 'Clinical N', 'select', [...N, ...SPECIAL]), f('cM', 'Clinical M', 'select', [...M, ...SPECIAL]),
    f('preop_mets', 'Distant metastasis at diagnosis', 'select', YN),
    f('preop_mets_site', 'Metastatic site(s)', 'multi', ['Liver', 'Lung', 'Peritoneum', 'Bone', 'Brain', 'Distant LN', 'Other']),
    f('neoadjuvant', 'Neoadjuvant treatment', 'select', ['None', 'Chemotherapy', 'Radiotherapy', 'Chemoradiotherapy', 'Short-course RT', 'Total neoadjuvant therapy', 'Targeted / Immunotherapy', 'Endocrine', 'Other', ...SPECIAL]),
    f('neoadj_regimen', 'Neoadjuvant regimen', 'text'),
    f('prev_cancer', 'Previous cancer history', 'select', YN),
  ] },
  { id: 'M03', title: '03 · Operative (oncologic)', sheet: 'Operation', fields: [
    f('episode', 'Operation episode', 'select', ['Index (primary) operation', 'Diverting / non-resectional procedure', 'Operation for recurrence', 'Completion / staged operation', 'Palliative procedure'], { required: true, def: 'Survival analyses use the index operation as time zero' }),
    f('intent', 'Intent', 'select', ['Curative', 'Palliative', 'Diagnostic', ...SPECIAL], { required: true }),
    f('tumor_resected', 'Primary tumor resected', 'select', ['Yes', 'No', UNK], { def: 'No = stoma, bypass, stent, biopsy, exploration — LN adequacy / R status ไม่นำมาคิด' }),
    f('en_bloc', 'En bloc resection', 'select', YN),
    f('multivisceral', 'Multivisceral resection', 'select', YN),
  ] },
  { id: 'M05', title: '05 · Tumor & pathology', sheet: 'Pathology', fields: [
    f('residual', 'Residual tumor in specimen', 'select', RESIDUAL, { def: 'No residual = ไม่พบ tumor cell ใน specimen (เช่น pCR หลัง neoadjuvant หรือ excision ไปแล้วก่อนหน้า)' }),
    f('histology', 'Histological type', 'select', ['Adenocarcinoma', 'Mucinous adenocarcinoma', 'Signet-ring cell carcinoma', 'Squamous cell carcinoma', 'Hepatocellular carcinoma', 'Cholangiocarcinoma', 'Neuroendocrine tumor / carcinoma', 'GIST', 'Invasive breast carcinoma NST', 'Invasive lobular carcinoma', 'DCIS', 'Papillary thyroid carcinoma', 'Follicular thyroid carcinoma', 'Medullary thyroid carcinoma', 'Anaplastic carcinoma', 'Adrenocortical carcinoma', 'Sarcoma', 'Lymphoma', 'Other', ...SPECIAL], { optionsBy: { 'Breast cancer': [...BREAST_HISTOLOGY, ...SPECIAL] }, def: 'ถ้าไม่มี residual tumor ให้ใส่ histology จาก biopsy เดิม' }),
    f('differentiation', 'Differentiation / grade', 'select', ['Well (G1)', 'Moderate (G2)', 'Poor (G3)', 'Undifferentiated (G4)', ...SPECIAL], { not: ['Breast cancer'], noResidualHide: true }),
    f('tumor_size_cm', 'Pathological tumor size', 'number', { unit: 'cm', noResidualHide: true }),
    f('depth', 'Depth of invasion', 'text', { not: ['Breast cancer'], noResidualHide: true }),
    f('lvi', 'Lymphovascular invasion (LVI)', 'select', YN, { noResidualHide: true }), f('pni', 'Perineural invasion (PNI)', 'select', YN, { noResidualHide: true }),
    f('tumor_deposits', 'Tumor deposits', 'select', YN, { only: ['Colorectal cancer'], noResidualHide: true }), f('budding', 'Tumor budding', 'select', ['Bd1 (low)', 'Bd2 (intermediate)', 'Bd3 (high)', ...SPECIAL], { only: ['Colorectal cancer'], noResidualHide: true }),
    f('emvi', 'Extramural vascular invasion (EMVI)', 'select', YN, { only: ['Colorectal cancer'], noResidualHide: true }),
    f('trg', 'Tumor regression grade (post-neoadjuvant)', 'select', ['TRG 0 (complete)', 'TRG 1 (near complete)', 'TRG 2 (partial)', 'TRG 3 (poor/none)', ...SPECIAL], { def: 'AJCC/CAP modified Ryan scheme' }),
    f('mmr', 'MMR / MSI status', 'select', ['pMMR / MSS', 'dMMR / MSI-H', 'MSI-L', ...SPECIAL]),
    f('molecular', 'Other molecular markers', 'text'),
  ] },
  { id: 'M06', title: '06 · Radicality & margins', sheet: 'LN_Margin', fields: [
    f('r_status', 'Resection status', 'select', ['R0', 'R1', 'R2', 'RX', ...SPECIAL], { required: true, def: 'UICC residual tumor classification' }),
    f('prox_margin', 'Proximal margin', 'select', MARGIN), f('prox_margin_mm', 'Proximal margin distance', 'number', { unit: 'mm' }),
    f('distal_margin', 'Distal margin', 'select', MARGIN), f('distal_margin_mm', 'Distal margin distance', 'number', { unit: 'mm' }),
    f('radial_margin', 'Radial margin', 'select', MARGIN), f('radial_margin_mm', 'Radial margin distance', 'number', { unit: 'mm' }),
    f('crm', 'Circumferential resection margin (CRM)', 'select', ['Negative (>1 mm)', 'Positive (≤1 mm)', ...SPECIAL], { only: ['Colorectal cancer', 'Esophageal cancer'] }),
    f('adjacent_invasion', 'Adjacent organ invasion', 'select', YN),
  ] },
  { id: 'M07', title: '07 · Lymph nodes', sheet: 'LN_Margin', fields: [
    f('ln_total', 'Total lymph nodes examined', 'int'), f('ln_pos', 'Positive lymph nodes', 'int'),
    f('ln_largest_mm', 'Largest metastatic LN', 'number', { unit: 'mm' }),
    f('ene', 'Extranodal extension', 'select', YN),
    f('ln_station', 'Positive LN station(s)', 'text'),
    f('lymphadenectomy', 'Extent of lymphadenectomy', 'select', ['None', 'Sampling', 'D1', 'D1+', 'D2', 'D3 / CME', 'Central neck', 'Central + lateral neck', 'SLNB', 'ALND', 'Regional (standard)', 'Extended', 'Other', ...SPECIAL]),
  ] },
  { id: 'M08', title: '08 · Staging', sheet: 'Staging', fields: [
    f('pT', 'pT', 'select', [...T, ...SPECIAL]), f('pN', 'pN', 'select', [...N, ...SPECIAL]), f('pM', 'pM', 'select', [...M, 'cM0', ...SPECIAL]),
    f('ypT', 'ypT', 'select', [...T, NA, ...SPECIAL.filter(x => x !== NA)]), f('ypN', 'ypN', 'select', [...N, NA, UNK, NR]), f('ypM', 'ypM', 'select', [...M, NA, UNK, NR]),
    f('stage', 'Overall stage', 'select', [...STAGE, ...SPECIAL]),
    f('tnm_edition', 'TNM edition', 'select', ['AJCC 8th', 'AJCC 9th', 'UICC 8th', 'Other', ...SPECIAL], { required: true }),
  ] },
  { id: 'M09', title: '09 · Adjuvant treatment', sheet: 'Adjuvant', fields: [
    f('adj_chemo', 'Adjuvant chemotherapy', 'select', YN), f('adj_chemo_regimen', 'Chemotherapy regimen', 'text'),
    f('adj_rt', 'Adjuvant radiotherapy', 'select', YN), f('adj_crt', 'Chemoradiotherapy', 'select', YN),
    f('adj_targeted', 'Targeted therapy', 'select', YN), f('adj_immuno', 'Immunotherapy', 'select', YN), f('adj_endocrine', 'Endocrine therapy', 'select', YN),
    f('adj_start', 'Treatment initiation date', 'date'),
    f('adj_status', 'Completion status', 'select', ['Completed as planned', 'Ongoing', 'Stopped – toxicity', 'Stopped – progression', 'Stopped – patient choice', 'Not given', ...SPECIAL]),
  ] },
]

// ── Disease-specific modules ──
export const DISEASE_FIELDS = {
  'Colorectal cancer': [
    f('crc_location', 'Tumor location', 'select', ['Caecum', 'Ascending colon', 'Hepatic flexure', 'Transverse colon', 'Splenic flexure', 'Descending colon', 'Sigmoid colon', 'Rectosigmoid', 'Upper rectum', 'Mid rectum', 'Low rectum', ...SPECIAL]),
    f('crc_av_cm', 'Distance from anal verge', 'number', { unit: 'cm' }), f('crc_cea', 'Preoperative CEA', 'number', { unit: 'ng/mL' }),
    f('crc_tme', 'TME quality (mesorectal grade)', 'select', ['Complete', 'Nearly complete', 'Incomplete', ...SPECIAL]),
    f('crc_crm_mm', 'CRM distance', 'number', { unit: 'mm' }),
    f('crc_leak', 'Anastomotic leak (ISREC)', 'select', ['No', 'Grade A', 'Grade B', 'Grade C', NA, UNK]),
    f('crc_ras', 'RAS status', 'select', ['Wild type', 'Mutant', ...SPECIAL]), f('crc_braf', 'BRAF V600E', 'select', ['Wild type', 'Mutant', ...SPECIAL]),
  ],
  'Gastric cancer': [
    f('gc_location', 'Tumor location', 'select', ['Cardia / GEJ', 'Fundus', 'Body', 'Antrum', 'Pylorus', 'Whole stomach', ...SPECIAL]),
    f('gc_lauren', 'Lauren classification', 'select', ['Intestinal', 'Diffuse', 'Mixed', 'Indeterminate', ...SPECIAL]),
    f('gc_borrmann', 'Borrmann type', 'select', ['I', 'II', 'III', 'IV', ...SPECIAL]),
    f('gc_lnd', 'Lymphadenectomy', 'select', ['D1', 'D1+', 'D2', 'D2+', ...SPECIAL]),
    f('gc_her2', 'HER2 status', 'select', ['Negative', 'Equivocal', 'Positive', ...SPECIAL]),
    f('gc_cytology', 'Peritoneal cytology', 'select', ['CY0', 'CY1', 'Not done', UNK]),
  ],
  'Esophageal cancer': [
    f('ec_location', 'Tumor location', 'select', ['Upper thoracic', 'Middle thoracic', 'Lower thoracic', 'GEJ Siewert I', 'GEJ Siewert II', 'GEJ Siewert III', ...SPECIAL]),
    f('ec_approach', 'Esophagectomy type', 'select', ['Ivor Lewis', 'McKeown (3-field)', 'Transhiatal', 'Other', ...SPECIAL]),
    f('ec_leak', 'Anastomotic leak (ECCG)', 'select', ['No', 'Type I', 'Type II', 'Type III', UNK]),
  ],
  'Hepatocellular carcinoma': [
    f('hcc_cirrhosis', 'Liver cirrhosis', 'select', YN), f('hcc_child', 'Child-Pugh class', 'select', ['A', 'B', 'C', ...SPECIAL]),
    f('hcc_bclc', 'BCLC stage', 'select', ['0', 'A', 'B', 'C', 'D', ...SPECIAL]), f('hcc_afp', 'Preoperative AFP', 'number', { unit: 'ng/mL' }),
    f('hcc_n_tumors', 'Number of tumors', 'int'), f('hcc_satellite', 'Satellite nodules', 'select', YN),
    f('hcc_mvi', 'Microvascular invasion', 'select', YN), f('hcc_macrovi', 'Macrovascular invasion', 'select', YN),
    f('hcc_margin_mm', 'Liver resection margin', 'number', { unit: 'mm' }),
    f('hcc_resection', 'Type of hepatectomy', 'select', ['Non-anatomical / wedge', 'Segmentectomy', 'Sectionectomy', 'Left hepatectomy', 'Right hepatectomy', 'Extended hepatectomy', 'Other', ...SPECIAL]),
    f('hcc_phlf', 'Post-hepatectomy liver failure (ISGLS)', 'select', ['No', 'Grade A', 'Grade B', 'Grade C', UNK]),
  ],
  'Cholangiocarcinoma': [
    f('cca_location', 'Location', 'select', ['Intrahepatic', 'Perihilar', 'Distal', ...SPECIAL]),
    f('cca_bismuth', 'Bismuth-Corlette (perihilar)', 'select', ['I', 'II', 'IIIa', 'IIIb', 'IV', NA, UNK]),
    f('cca_ca199', 'Preoperative CA 19-9', 'number', { unit: 'U/mL' }),
    f('cca_bd_margin', 'Bile duct margin', 'select', MARGIN), f('cca_liver_margin_mm', 'Liver resection margin', 'number', { unit: 'mm' }),
    f('cca_vi', 'Vascular invasion', 'select', YN), f('cca_phlf', 'PHLF (ISGLS)', 'select', ['No', 'Grade A', 'Grade B', 'Grade C', NA, UNK]),
  ],
  'Gallbladder cancer': [
    f('gbc_incidental', 'Incidental (post-cholecystectomy)', 'select', YN),
    f('gbc_cystic_margin', 'Cystic duct margin', 'select', MARGIN), f('gbc_liverbed_margin', 'Liver bed margin', 'select', MARGIN),
    f('gbc_reresection', 'Re-resection performed', 'select', YN), f('gbc_residual', 'Residual disease at re-resection', 'select', YN),
  ],
  'Pancreatic cancer': [
    f('pc_location', 'Tumor location', 'select', ['Head', 'Uncinate', 'Neck', 'Body', 'Tail', ...SPECIAL]),
    f('pc_resectability', 'Resectability (NCCN)', 'select', ['Resectable', 'Borderline resectable', 'Locally advanced', ...SPECIAL]),
    f('pc_ca199', 'Preoperative CA 19-9', 'number', { unit: 'U/mL' }),
    f('pc_neck_margin', 'Pancreatic neck margin', 'select', MARGIN), f('pc_bd_margin', 'Bile duct margin', 'select', MARGIN),
    f('pc_post_margin', 'Posterior / SMA margin', 'select', MARGIN),
    f('pc_vasc_resection', 'Vascular resection', 'select', ['None', 'PV/SMV', 'Arterial', 'PV/SMV + arterial', ...SPECIAL]),
    f('pc_vi', 'Vascular invasion (pathology)', 'select', YN),
    f('pc_popf', 'POPF (ISGPS 2016)', 'select', ['None', 'Biochemical leak', 'Grade B', 'Grade C', NA, UNK]),
    f('pc_dge', 'Delayed gastric emptying (ISGPS)', 'select', ['No', 'Grade A', 'Grade B', 'Grade C', NA, UNK]),
    f('pc_pph', 'Post-pancreatectomy haemorrhage (ISGPS)', 'select', ['No', 'Grade A', 'Grade B', 'Grade C', NA, UNK]),
  ],
  'Breast cancer': [
    f('br_laterality', 'Laterality', 'select', ['Left', 'Right', 'Bilateral', ...SPECIAL]),
    f('br_er', 'ER', 'select', ['Positive', 'Low positive (1–10%)', 'Negative', ...SPECIAL]), f('br_pr', 'PR', 'select', ['Positive', 'Negative', ...SPECIAL]),
    f('br_her2', 'HER2', 'select', ['0', '1+ (HER2-low)', '2+ ISH-negative (HER2-low)', '2+ ISH-positive', '3+', ...SPECIAL]),
    f('br_ki67', 'Ki-67', 'number', { unit: '%' }),
    f('br_grade', 'Nottingham histologic grade', 'select', ['Grade 1', 'Grade 2', 'Grade 3', ...SPECIAL], { noResidualHide: true }),
    f('br_subtype', 'Molecular subtype', 'select', ['Luminal A-like', 'Luminal B-like HER2-negative', 'Luminal B-like HER2-positive', 'HER2-enriched', 'Triple negative', ...SPECIAL]),
    f('br_surgery', 'Breast surgery', 'select', ['Breast conserving surgery', 'Mastectomy', 'Mastectomy + reconstruction', ...SPECIAL]),
    f('br_axilla', 'Axillary surgery', 'select', ['None', 'SLNB', 'SLNB → ALND', 'ALND', 'Targeted axillary dissection', ...SPECIAL]),
    f('br_alnd_levels', 'ALND levels dissected', 'multi', ['Level I', 'Level II', 'Level III']),
    f('br_sln_n', 'Sentinel LN retrieved', 'int'), f('br_sln_pos', 'Sentinel LN positive', 'int'),
    f('br_pcr', 'Pathological complete response', 'select', YN),
    f('br_rcb', 'Residual cancer burden (RCB) class', 'select', ['RCB-0 (pCR)', 'RCB-I', 'RCB-II', 'RCB-III', ...SPECIAL], { def: 'หลัง neoadjuvant therapy' }),
  ],
  'Thyroid cancer': [
    f('th_subtype', 'Histological subtype', 'select', ['PTC classic', 'PTC follicular variant', 'PTC tall cell', 'FTC', 'Oncocytic carcinoma', 'MTC', 'Anaplastic', 'Other', ...SPECIAL]),
    f('th_ete', 'Extrathyroidal extension', 'select', ['None', 'Microscopic', 'Gross (strap muscle)', 'Gross (beyond strap)', ...SPECIAL]),
    f('th_vi', 'Vascular invasion', 'select', YN), f('th_multifocal', 'Multifocality', 'select', YN),
    f('th_central_ln', 'Central LN status', 'select', ['Negative', 'Positive', 'Not dissected', UNK]),
    f('th_lateral_ln', 'Lateral LN status', 'select', ['Negative', 'Positive', 'Not dissected', UNK]),
    f('th_rai', 'Radioactive iodine', 'select', YN), f('th_rai_dose', 'RAI dose', 'number', { unit: 'mCi' }),
    f('th_ata_risk', 'ATA risk', 'select', ['Low', 'Intermediate', 'High', ...SPECIAL]),
  ],
  'Adrenal cancer': [
    f('ad_side', 'Side', 'select', ['Left', 'Right', 'Bilateral', ...SPECIAL]),
    f('ad_functional', 'Hormonal status', 'select', ['Non-functional', 'Cortisol', 'Aldosterone', 'Androgen', 'Mixed', ...SPECIAL]),
    f('ad_weiss', 'Weiss score', 'int'), f('ad_ki67', 'Ki-67', 'number', { unit: '%' }),
    f('ad_ensat', 'ENSAT stage', 'select', ['I', 'II', 'III', 'IV', ...SPECIAL]),
    f('ad_capsule', 'Capsular rupture / tumor spill', 'select', YN),
  ],
  'Soft tissue tumor': [
    f('st_site', 'Site', 'select', ['Extremity', 'Trunk wall', 'Retroperitoneum', 'Head & neck', 'Visceral', 'Other', ...SPECIAL]),
    f('st_depth', 'Depth', 'select', ['Superficial', 'Deep', ...SPECIAL]),
    f('st_fnclcc', 'FNCLCC grade', 'select', ['1', '2', '3', ...SPECIAL]),
    f('st_histotype', 'Histotype', 'text'),
  ],
  'Other surgical malignancy': [f('oth_organ', 'Organ / tumor type', 'text')],
}

export const REC_STATUS = ['No recurrence (confirmed at last follow-up)', 'Recurrence', 'Unknown', 'Not assessed']
export const REC_PATTERN = ['Local', 'Regional', 'Distant']
export const VITAL = ['Alive', 'Dead', UNK]
export const DEATH_CAUSE = ['Cancer-related', 'Treatment-related', 'Other cause', UNK]

// ── Cancer suspicion from free text (for flagging legacy cases — never auto-flags) ──
const SUSPECT_RE = /\bca\b|cancer|carcinoma|adenocarcinoma|malignan|metasta|sarcoma|lymphoma|\bgist\b|neoplasm|\bnet\b|cholangio|\bhcc\b/i
export const isCancerSuspect = o => SUSPECT_RE.test(`${o.diagnosis || ""} ${o.pathology || ""} ${o.notes || ""}`)
// suggestion list = looks like cancer, not flagged yet, and not dismissed by the user as "not cancer"
export const isCancerSuggestion = o => !o.onc?.isCancer && !o.onc?.notCancer && isCancerSuspect(o)
export function guessCancerType(o) {
  const t = `${o.diagnosis || ''} ${o.pathology || ''} ${o.operationName || ''}`.toLowerCase()
  const r = [
    [/rect|colon|colonic|sigmoid|caec|cecum|hepatic flexure|splenic flexure|colorectal|anal canal/, 'Colorectal cancer'],
    [/gastric|stomach|antrum/, 'Gastric cancer'], [/esophag|oesophag/, 'Esophageal cancer'],
    [/hcc|hepatocellular/, 'Hepatocellular carcinoma'], [/cholangio|klatskin|bile duct/, 'Cholangiocarcinoma'],
    [/gallbladder/, 'Gallbladder cancer'], [/pancrea|periampullary|ampulla/, 'Pancreatic cancer'],
    [/breast/, 'Breast cancer'], [/thyroid/, 'Thyroid cancer'], [/adrenal/, 'Adrenal cancer'], [/sarcoma|soft tissue/, 'Soft tissue tumor'],
  ]
  for (const [re, ty] of r) if (re.test(t)) return ty
  return 'Other surgical malignancy'
}

// ── Derived variables ──
const days = (a, b) => (a && b ? Math.round((new Date(b) - new Date(a)) / 864e5) : null)
const num = v => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v)

export function oncDerived(o, patient) {
  const on = o.onc || {}
  const fu = patient?.fu || {}
  const lnT = num(on.ln_total), lnP = num(on.ln_pos)
  const recs = (on.recurrences || []).filter(r => r.date).sort((a, b) => a.date.localeCompare(b.date))
  const firstRec = recs[0]
  const dead = fu.vital === 'Dead' && fu.death_date
  const endAlive = fu.last_fu_date
  const lastContact = dead ? fu.death_date : endAlive
  const recKnown = (on.rec_status === 'Recurrence' && !!firstRec) || on.rec_status === REC_STATUS[0]  // recurrence without a date → excluded
  const sp = on.second_primary === 'Yes' && on.second_primary_date ? on.second_primary_date : null

  // 90-day mortality: 1 if died ≤90 d; 0 if alive with follow-up ≥90 d; null (unknown) otherwise
  const d90 = (o.mortality30d || (dead && days(o.opDate, fu.death_date) <= 90)) ? 1 : (lastContact && days(o.opDate, lastContact) >= 90 ? 0 : null)

  // Survival endpoints (time zero = operation date; months = days / 30.4375)
  const S = (eventDate, censorDate, eligible) => {
    if (!eligible || !o.opDate) return { time: null, event: null }
    if (eventDate) return { time: days(o.opDate, eventDate), event: 1 }
    if (censorDate) return { time: days(o.opDate, censorDate), event: 0 }
    return { time: null, event: null }
  }
  const index = (on.episode || 'Index (primary) operation') === 'Index (primary) operation'
  const curative = on.intent === 'Curative' && !['R2'].includes(on.r_status)
  const os = S(dead ? fu.death_date : null, endAlive, index)
  // RFS (STEEP): first local/regional/distant recurrence or death from any cause
  const rfsEvent = [firstRec?.date, dead ? fu.death_date : null].filter(Boolean).sort()[0]
  const rfs = S(rfsEvent, endAlive, index && curative && (recKnown || dead))
  // DFS (STEEP): RFS events + second primary cancer
  const dfsEvent = [rfsEvent, sp].filter(Boolean).sort()[0]
  const dfs = S(dfsEvent, endAlive, index && curative && (recKnown || dead))
  // CSS: death from cancer = event; other-cause death = censored at death; unknown cause = censored (flagged)
  const css = dead ? (fu.death_cause === 'Cancer-related' ? S(fu.death_date, null, index) : S(null, fu.death_date, index)) : S(null, endAlive, index)

  return {
    lnr: lnT ? +(lnP / lnT).toFixed(3) : null,
    ln_neg: lnT !== null && lnP !== null ? lnT - lnP : null,
    r0: tumorResected(o).value === 'No' ? null : on.r_status === 'R0' ? 1 : ['R1', 'R2'].includes(on.r_status) ? 0 : null,
    mort90: d90,
    anyRec: on.rec_status === 'Recurrence' ? 1 : on.rec_status === REC_STATUS[0] ? 0 : null,
    localRec: on.rec_status === 'Recurrence' ? (recs.some(r => r.pattern === 'Local') ? 1 : 0) : on.rec_status === REC_STATUS[0] ? 0 : null,
    regionalRec: on.rec_status === 'Recurrence' ? (recs.some(r => r.pattern === 'Regional') ? 1 : 0) : on.rec_status === REC_STATUS[0] ? 0 : null,
    distantRec: on.rec_status === 'Recurrence' ? (recs.some(r => r.pattern === 'Distant') ? 1 : 0) : on.rec_status === REC_STATUS[0] ? 0 : null,
    firstRecDate: firstRec?.date || null,
    os, rfs, dfs, css,
    fuDays: lastContact ? days(o.opDate, lastContact) : null,
    index, curative,
    deathUnknownCause: dead && (!fu.death_cause || fu.death_cause === UNK),
  }
}

// Kaplan–Meier product-limit estimator. items: [{time (days), event 0/1}]
export function kaplanMeier(items) {
  const d = items.filter(x => x.time !== null && x.time >= 0).sort((a, b) => a.time - b.time)
  let atRisk = d.length, s = 1
  const pts = [{ t: 0, s: 1, atRisk, lo: 1, hi: 1 }]
  let varSum = 0
  const times = [...new Set(d.map(x => x.time))]
  for (const t of times) {
    const here = d.filter(x => x.time === t)
    const ev = here.filter(x => x.event === 1).length
    if (ev > 0) {
      s *= 1 - ev / atRisk
      if (atRisk - ev > 0) varSum += ev / (atRisk * (atRisk - ev))
      // log(-log) 95% CI
      const se = Math.sqrt(varSum) / Math.abs(Math.log(s || 1e-9))
      const lo = s > 0 && s < 1 ? Math.pow(s, Math.exp(1.96 * se)) : s, hi = s > 0 && s < 1 ? Math.pow(s, Math.exp(-1.96 * se)) : s
      pts.push({ t, s, atRisk, events: ev, lo, hi })
    }
    atRisk -= here.length
  }
  const median = pts.find(p => p.s <= 0.5)?.t ?? null
  const at = days => { let v = 1; for (const p of pts) { if (p.t <= days) v = p.s; else break } return v }
  const nRisk = days => d.filter(x => x.time >= days).length
  return { pts, median, n: d.length, events: d.filter(x => x.event === 1).length, at, nRisk, maxT: d.length ? d[d.length - 1].time : 0 }
}

export const ENDPOINT_DEFS = {
  OS: 'Overall survival: index operation → death from any cause. Alive patients censored at last follow-up date. Index operations only.',
  RFS: 'Recurrence-free survival (STEEP; Hudis et al. JCO 2007): index operation → first local, regional or distant recurrence, or death from any cause. Curative-intent, non-R2 resections only. Patients with recurrence status Unknown / Not assessed are EXCLUDED (not assumed recurrence-free).',
  DFS: 'Disease-free survival (STEEP): RFS events + second primary cancer. Same eligibility as RFS.',
  CSS: 'Cancer-specific survival: event = death from cancer. Death from other / treatment-related cause censored at date of death. Deaths with unknown cause are censored and flagged — run a sensitivity analysis.',
}

// All oncology variables flattened, for dictionary/codebook/export
export function allOncVars() {
  const out = []
  for (const m of ONC_MODULES) for (const fd of m.fields) out.push({ ...fd, module: m.title, sheet: m.sheet, scope: 'Universal' })
  for (const [ct, fs] of Object.entries(DISEASE_FIELDS)) for (const fd of fs) out.push({ ...fd, module: ct, sheet: 'Disease_specific', scope: `Disease-specific: ${ct}` })
  return out
}

// ── Log-rank test for k groups (Mantel–Haenszel / Peto form) ──
function gammaincQ(a, x) { // regularized upper incomplete gamma Q(a,x)
  if (x <= 0) return 1
  const gln = (z => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); let s = 1.000000000190015; for (const ci of c) s += ci / ++y; return -t + Math.log(2.5066282746310005 * s / z) })(a)
  if (x < a + 1) { let sum = 1 / a, del = sum, ap = a; for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break } return 1 - sum * Math.exp(-x + a * Math.log(x) - gln) }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d
  for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break }
  return Math.exp(-x + a * Math.log(x) - gln) * h
}
export const chisqP = (x, df) => gammaincQ(df / 2, x / 2)

export function logRank(groups) { // groups: [[{time,event}], ...]
  const g = groups.map(a => a.filter(x => x.time !== null && x.time >= 0))
  const k = g.length
  if (k < 2 || g.some(a => !a.length)) return null
  const times = [...new Set(g.flat().filter(x => x.event === 1).map(x => x.time))].sort((a, b) => a - b)
  const O = Array(k).fill(0), E = Array(k).fill(0), V = Array.from({ length: k }, () => Array(k).fill(0))
  for (const t of times) {
    const n = g.map(a => a.filter(x => x.time >= t).length), d = g.map(a => a.filter(x => x.time === t && x.event === 1).length)
    const N = n.reduce((a, b) => a + b, 0), D = d.reduce((a, b) => a + b, 0)
    if (N < 2) continue
    for (let i = 0; i < k; i++) {
      O[i] += d[i]; E[i] += D * n[i] / N
      for (let j = 0; j < k; j++) V[i][j] += D * (N - D) / (N - 1) * (n[i] / N) * ((i === j ? 1 : 0) - n[j] / N)
    }
  }
  // chi2 = (O-E)' V^-1 (O-E) using first k-1 groups
  const m = k - 1, z = O.slice(0, m).map((o, i) => o - E[i]), A = V.slice(0, m).map(r => r.slice(0, m))
  const inv = (M => { const n = M.length, a = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;[a[c], a[p]] = [a[p], a[c]]; if (Math.abs(a[c][c]) < 1e-12) return null; const pv = a[c][c]; for (let j = 0; j < 2 * n; j++) a[c][j] /= pv; for (let r = 0; r < n; r++) if (r !== c) { const fct = a[r][c]; for (let j = 0; j < 2 * n; j++) a[r][j] -= fct * a[c][j] } } return a.map(r => r.slice(n)) })(A)
  if (!inv) return null
  let chi2 = 0
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) chi2 += z[i] * inv[i][j] * z[j]
  return { chi2, df: m, p: chisqP(chi2, m), O, E }
}

// Restricted mean survival time up to tau (days) = area under KM curve
export function rmst(km, tau) {
  let area = 0, prevT = 0, prevS = 1
  for (const p of km.pts.slice(1)) { if (p.t > tau) break; area += prevS * (p.t - prevT); prevT = p.t; prevS = p.s }
  area += prevS * (tau - prevT)
  return area
}

// Clark's completeness of follow-up index C = observed person-time / potential person-time (to study end date)
export function clarkC(rows, endDate) {
  let obs = 0, pot = 0
  for (const r of rows) {
    if (!r.opDate) continue
    const t0 = new Date(r.opDate), end = new Date(endDate)
    const deathD = r.vital === 'Dead' && r.death_date ? new Date(r.death_date) : null
    const lastD = deathD || (r.last_fu_date ? new Date(r.last_fu_date) : t0)
    obs += Math.max(0, (Math.min(lastD, end) - t0) / 864e5)
    pot += Math.max(0, ((deathD && deathD < end ? deathD : end) - t0) / 864e5)
  }
  return pot ? obs / pot : null
}

// ════════ Lymph node yield adequacy (Oncological Surgical Quality) ════════
// Benchmarks per department note pad (consistent with AJCC 8th recommendations; Breast ALND ≥10 = historical benchmark)
export const LN_BENCHMARKS = [
  { group: 'Colon cancer', field: 'Colorectal', min: 12 },
  { group: 'Rectal cancer', field: 'Colorectal', min: 12, note: 'Yield often lower after neoadjuvant therapy — reported separately' },
  { group: 'Breast ALND', field: 'Breast', min: 10, note: 'Historical benchmark' },
  { group: 'Breast SLNB', field: 'Breast', min: null, note: 'No universal minimum' },
  { group: 'HCC', field: 'Hepatobiliary', min: null, note: 'No universal minimum' },
  { group: 'Intrahepatic CCA', field: 'Hepatobiliary', min: 6 },
  { group: 'Perihilar CCA', field: 'Hepatobiliary', min: 15, approx: true, note: 'Target approximately 15' },
  { group: 'Distal CCA', field: 'Hepatobiliary', min: 12 },
  { group: 'Gallbladder cancer', field: 'Hepatobiliary', min: 6 },
  { group: 'Gastric cancer', field: 'Upper GI', min: 16 },
  { group: 'Esophageal cancer', field: 'Upper GI', min: 15 },
  { group: 'Pancreatic cancer', field: 'Upper GI', min: 12 },
]
const BM = Object.fromEntries(LN_BENCHMARKS.map(b => [b.group, b]))
const RECTAL = ['Upper rectum', 'Mid rectum', 'Low rectum']

// Which benchmark group does this cancer operation belong to? null = not covered / cannot be classified
export function lnGroup(o) {
  const on = o.onc || {}
  const txt = `${o.diagnosis || ''} ${o.operationName || ''}`.toLowerCase()
  switch (on.cancerType) {
    case 'Colorectal cancer':
      if (RECTAL.includes(on.crc_location)) return 'Rectal cancer'
      if (on.crc_location && !SPECIAL.includes(on.crc_location)) return 'Colon cancer'
      if (/rect|\blar\b|\bapr\b|anterior resection|tme/.test(txt) && !/rectosigmoid/.test(txt)) return 'Rectal cancer'
      if (/colon|colectomy|cecum|caecum|sigmoid|flexure|hemicolectomy/.test(txt)) return 'Colon cancer'
      return null
    case 'Breast cancer':
      if (['ALND', 'SLNB → ALND'].includes(on.br_axilla)) return 'Breast ALND'
      if (['SLNB', 'Targeted axillary dissection'].includes(on.br_axilla)) return 'Breast SLNB'
      return null
    case 'Hepatocellular carcinoma': return 'HCC'
    case 'Cholangiocarcinoma': return ({ Intrahepatic: 'Intrahepatic CCA', Perihilar: 'Perihilar CCA', Distal: 'Distal CCA' })[on.cca_location] || null
    case 'Gallbladder cancer': return 'Gallbladder cancer'
    case 'Gastric cancer': return 'Gastric cancer'
    case 'Esophageal cancer': return 'Esophageal cancer'
    case 'Pancreatic cancer': return 'Pancreatic cancer'
    default: return null
  }
}

// status: Adequate | Inadequate | No benchmark | No lymphadenectomy | Not evaluable (reason)
export function lnAdequacy(o) {
  const on = o.onc || {}
  const group = lnGroup(o)
  const b = group ? BM[group] : null
  const n = on.ln_total === '' || on.ln_total === null || on.ln_total === undefined || isNaN(+on.ln_total) ? null : +on.ln_total
  const neo = on.neoadjuvant && !['None', ...SPECIAL].includes(on.neoadjuvant)
  const base = { resected: null, group, min: b?.min ?? null, approx: !!b?.approx, n, neo, adequate: null }
  if (!on.cancerType) return { ...base, status: 'Not evaluable', reason: 'no cancer type' }
  const tr = tumorResected(o)
  if (tr.value === 'No') return { ...base, status: 'Not applicable', reason: `ไม่ได้ resect primary tumor${tr.source === 'guessed' ? ' (เดาจากชื่อ operation)' : ''}` }
  if (!group) return { ...base, status: 'Not evaluable', reason: ['Colorectal cancer', 'Breast cancer', 'Cholangiocarcinoma'].includes(on.cancerType) ? `ระบุ ${on.cancerType === 'Colorectal cancer' ? 'tumor location' : on.cancerType === 'Breast cancer' ? 'axillary surgery' : 'CCA location'} เพื่อเลือก benchmark` : 'ไม่มี benchmark สำหรับ cancer type นี้' }
  if (on.intent === 'Palliative' || on.intent === 'Diagnostic') return { ...base, status: 'Not evaluable', reason: 'non-curative intent' }
  if (on.lymphadenectomy === 'None' || (group === 'Breast ALND' || group === 'Breast SLNB' ? on.br_axilla === 'None' : false)) return { ...base, status: 'No lymphadenectomy', adequate: b?.min ? 0 : null }
  if (b.min === null) return { ...base, status: 'No benchmark' }
  if (n === null) return { ...base, status: 'Not evaluable', reason: 'ยังไม่ได้กรอก total LN examined' }
  return { ...base, status: n >= b.min ? 'Adequate' : 'Inadequate', adequate: n >= b.min ? 1 : 0 }
}

// Was the primary tumor removed at this operation? Guessed from the operation name when not recorded.
const RESECT_RE = /ectomy|resection|needle locali|lymph node dissection|\balnd\b|whipple|\bppd\b|\blar\b|\bapr\b|\bular\b|hartmann|\btme\b|\bbct\b|\bnle\b|wide local excision|excision|hepatectomy|segmentectomy|lobectomy|mastectomy|lumpectomy|thyroidectomy|adrenalectomy/i
const NONRESECT_RE = /colostomy|ileostomy|stoma|bypass|gastrojejunostomy|gastroenterostomy|stent|biopsy|exploratory|explore|diagnostic laparoscopy|staging laparoscopy|feeding|jejunostomy|gastrostomy|drainage|debridement|\bi&d\b|incision and drainage|choledochojejunostomy|hepaticojejunostomy|tube/i
export function guessResected(o) {
  const t = o.operationName || ''
  if (RESECT_RE.test(t) && !/closure|reversal|takedown/i.test(t)) return 'Yes'
  if (NONRESECT_RE.test(t)) return 'No'
  return null
}
export const tumorResected = o => {
  const v = o.onc?.tumor_resected
  if (v === 'Yes' || v === 'No') return { value: v, source: 'recorded' }
  if (o.onc?.episode === 'Diverting / non-resectional procedure') return { value: 'No', source: 'episode' }
  const g = guessResected(o)
  return g ? { value: g, source: 'guessed' } : { value: null, source: null }
}
