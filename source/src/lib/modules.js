// ── Procedure-specific modules (layer 2) + user add-on fields (layer 3) ──
// Module data: op.mod[moduleId][key] · Add-on data: op.addon[fieldId]
// Field types: yn (Yes/No) · select · number · text · date. `core` = shown by default; others under "เพิ่มเติม".
// `due` = follow-up time point in days after surgery (appears in the follow-up list when empty and due).
import { STOMA_OPTIONS, guessStoma } from './constants'
const YN = 'yn'
export const MODULES = [
  {
    id: 'lc', name: 'Cholecystectomy', icon: '🟢', match: /cholecyst/i,
    ref: 'Strasberg classification (J Am Coll Surg 1995) · Tokyo Guidelines 2018 · Parkland Grading Scale (Madni 2018)',
    fields: [
      { key: 'indication', label: 'Indication', type: 'select', core: true, options: ['Symptomatic cholelithiasis', 'Acute cholecystitis', 'Chronic cholecystitis', 'Gallstone pancreatitis', 'Choledocholithiasis (post-ERCP)', 'Gallbladder polyp', 'Other'] },
      { key: 'tokyo', label: 'Tokyo grade (acute cholecystitis)', type: 'select', core: true, options: ['Grade I (mild)', 'Grade II (moderate)', 'Grade III (severe)', 'Not applicable'] },
      { key: 'cvs', label: 'Critical View of Safety achieved', type: 'select', core: true, options: ['Yes', 'No', 'Not documented'] },
      { key: 'bdi', label: 'Bile duct injury', type: YN, core: true },
      { key: 'strasberg', label: 'Strasberg class', type: 'select', core: true, showIf: { bdi: 'Yes' }, options: ['A', 'B', 'C', 'D', 'E1', 'E2', 'E3', 'E4', 'E5'] },
      { key: 'bile_leak', label: 'Postoperative bile leak', type: YN, core: true },
      { key: 'subtotal', label: 'Subtotal cholecystectomy', type: 'select', core: true, options: ['No', 'Fenestrating', 'Reconstituting'] },
      { key: 'conv_reason', label: 'Reason for conversion', type: 'select', core: true, showIfOp: { conversion: true }, options: ['Severe inflammation / adhesions', 'Unclear anatomy', 'Bleeding', 'Bile duct injury', 'Equipment', 'Other'] },
      { key: 'parkland', label: 'Parkland grade', type: 'select', options: ['1', '2', '3', '4', '5'] },
      { key: 'preop_ercp', label: 'Pre-operative ERCP', type: YN },
      { key: 'ioc', label: 'Intra-operative cholangiography', type: YN },
      { key: 'icg', label: 'ICG fluorescence cholangiography', type: YN },
      { key: 'spill', label: 'Gallbladder perforation / stone spillage', type: YN },
    ],
  },
  {
    id: 'appy', name: 'Appendectomy', icon: '🟠', match: /append/i,
    ref: 'Alvarado score (1986) · AAST EGS grading for appendicitis',
    fields: [
      { key: 'severity', label: 'Intra-operative finding', type: 'select', core: true, options: ['Normal appendix', 'Uncomplicated (inflamed)', 'Suppurative', 'Gangrenous', 'Perforated – localized abscess', 'Perforated – generalized peritonitis'] },
      { key: 'alvarado', label: 'Alvarado score', type: 'number', min: 0, max: 10, core: true },
      { key: 'ct', label: 'Pre-operative CT', type: YN, core: true },
      { key: 'stump', label: 'Stump closure', type: 'select', core: true, options: ['Endoloop', 'Stapler', 'Polymer clip', 'Suture ligation', 'Other'] },
      { key: 'iaa', label: 'Post-op intra-abdominal abscess', type: YN, core: true },
      { key: 'neg_histo', label: 'Negative appendectomy (normal histology)', type: YN },
      { key: 'aast', label: 'AAST grade', type: 'select', options: ['I', 'II', 'III', 'IV', 'V'] },
    ],
  },
  {
    id: 'hernia_ing', name: 'Inguinal / femoral hernia', icon: '🔵', match: /inguinal|femoral|groin|hernioplasty|herniorrhaphy|lichtenstein|\btapp\b|\btep\b|shouldice/i,
    ref: 'HerniaSurge international guidelines (Hernia 2018) · EHS groin hernia classification (Miserez 2007)',
    fields: [
      { key: 'side', label: 'Side', type: 'select', core: true, options: ['Right', 'Left', 'Bilateral'] },
      { key: 'type', label: 'Hernia type', type: 'select', core: true, options: ['Indirect (L)', 'Direct (M)', 'Pantaloon (L+M)', 'Femoral (F)', 'Other'] },
      { key: 'recurrent', label: 'Primary / recurrent', type: 'select', core: true, options: ['Primary', 'Recurrent'] },
      { key: 'presentation', label: 'Presentation', type: 'select', core: true, options: ['Reducible', 'Incarcerated', 'Strangulated'] },
      { key: 'technique', label: 'Technique', type: 'select', core: true, options: ['Lichtenstein', 'TAPP', 'TEP', 'eTEP', 'Shouldice / tissue repair', 'Plug & patch', 'Other'] },
      { key: 'fixation', label: 'Mesh fixation', type: 'select', core: true, options: ['No mesh', 'No fixation', 'Tacks', 'Glue', 'Sutures', 'Self-gripping'] },
      { key: 'pain_pod1', label: 'Pain NRS POD1', type: 'number', unit: '0–10', min: 0, max: 10, core: true },
      { key: 'pain_dc', label: 'Pain NRS at discharge', type: 'number', unit: '0–10', min: 0, max: 10 },
      { key: 'seroma', label: 'Seroma / hematoma', type: YN },
      { key: 'chronic_pain', label: 'Chronic pain at ≥3 months', type: YN, due: 90 },
      { key: 'recurrence', label: 'Recurrence', type: YN, due: 365 },
      { key: 'rtna', label: 'Return to normal activity', type: 'number', unit: 'days', min: 0, max: 365 },
      { key: 'size', label: 'EHS defect size', type: 'select', options: ['1 (≤1.5 cm)', '2 (1.5–3 cm)', '3 (>3 cm)'] },
    ],
  },
  {
    id: 'hernia_vent', name: 'Ventral / incisional hernia', icon: '🔷', match: /ventral|incisional|umbilical|epigastric|spigelian|parastomal|\bipom\b|rives|\btar\b/i,
    ref: 'EHS classification of primary & incisional abdominal wall hernias (Muysoms 2009)',
    fields: [
      { key: 'kind', label: 'Primary / incisional', type: 'select', core: true, options: ['Primary (umbilical/epigastric)', 'Incisional', 'Parastomal'] },
      { key: 'location', label: 'EHS location', type: 'select', core: true, options: ['M1 subxiphoid', 'M2 epigastric', 'M3 umbilical', 'M4 infraumbilical', 'M5 suprapubic', 'L1 subcostal', 'L2 flank', 'L3 iliac', 'L4 lumbar'] },
      { key: 'width', label: 'Defect width', type: 'number', unit: 'cm', min: 0, max: 40, core: true },
      { key: 'technique', label: 'Technique', type: 'select', core: true, options: ['Suture repair', 'Open onlay', 'Open sublay / Rives-Stoppa', 'IPOM / IPOM-plus', 'eTEP / MILOS', 'TAR', 'Other'] },
      { key: 'pain_pod1', label: 'Pain NRS POD1', type: 'number', unit: '0–10', min: 0, max: 10, core: true },
      { key: 'ssoi', label: 'Surgical site occurrence (seroma/SSI/dehiscence)', type: YN, core: true },
      { key: 'recurrence', label: 'Recurrence', type: YN, due: 365 },
    ],
  },
  {
    id: 'crc', name: 'Colorectal resection', icon: '🟣', match: /colectomy|sigmoid|hemicolectomy|anterior resection|\blar\b|\bapr\b|abdominoperineal|hartmann|proctect|ileocolic|ileocecal|colorectal anast/i,
    ref: 'ISREC grading of anastomotic leakage (Rahbari, Surgery 2010) · ERAS Society guidelines',
    fields: [
      { key: 'resection', label: 'Type of resection', type: 'select', core: true, options: ['Right hemicolectomy', 'Extended right hemicolectomy', 'Left hemicolectomy', 'Sigmoidectomy', 'Anterior resection', 'LAR / ULAR', 'APR', "Hartmann's", 'Total colectomy', 'Other'] },
      { key: 'location', label: 'Lesion location', type: 'select', options: ['Caecum / Ascending', 'Hepatic flexure / Transverse', 'Splenic flexure / Descending', 'Sigmoid', 'Upper rectum', 'Middle rectum', 'Lower rectum', 'Anal canal', 'N/A'] },
      { key: 'anast', label: 'Anastomosis', type: 'select', core: true, options: ['None (end stoma)', 'Stapled', 'Hand-sewn'] },
      { key: 'level', label: 'Anastomosis level', type: 'select', core: true, options: ['Ileocolic', 'Colocolic', 'Colorectal (high)', 'Colorectal (low)', 'Coloanal'] },
      { key: 'stoma', label: 'Stoma', type: 'select', core: true, options: STOMA_OPTIONS, guess: op => guessStoma(op.operationName) },
      { key: 'leak', label: 'Anastomotic leak', type: YN, core: true },
      { key: 'leak_grade', label: 'Leak grade (ISREC)', type: 'select', core: true, showIf: { leak: 'Yes' }, options: ['A – no change in management', 'B – active intervention, no re-laparotomy', 'C – re-laparotomy'] },
      { key: 'eras', label: 'ERAS pathway', type: YN, core: true },
      { key: 'bowel_fn', label: 'Return of bowel function', type: 'number', unit: 'POD', min: 0, max: 30 },
      { key: 'icg', label: 'ICG perfusion assessment', type: YN },
      { key: 'leak_test', label: 'Air leak test', type: 'select', options: ['Not done', 'Negative', 'Positive – repaired'] },
      { key: 'prep', label: 'Bowel preparation', type: 'select', options: ['None', 'Mechanical only', 'Oral antibiotics only', 'Mechanical + oral antibiotics'] },
    ],
  },
  {
    id: 'breast', name: 'Breast surgery', icon: '🩷', match: /mastectomy|breast|lumpectomy|\bslnb\b|\bwle\b|\bbcs\b|axillary|quadrantectomy/i,
    ref: 'ER/PR/HER2/Ki-67 → Oncology tab when “Cancer case” is ticked',
    fields: [
      { key: 'procedure', label: 'Breast procedure', type: 'select', core: true, options: ['Breast-conserving surgery', 'Total / simple mastectomy', 'Modified radical mastectomy', 'Skin-sparing mastectomy', 'Nipple-sparing mastectomy', 'Excision (benign)'] },
      { key: 'axilla', label: 'Axillary surgery', type: 'select', core: true, options: ['None', 'SLNB', 'ALND', 'SLNB → ALND', 'Targeted axillary dissection'] },
      { key: 'recon', label: 'Reconstruction', type: 'select', core: true, options: ['None', 'Immediate implant', 'Immediate autologous flap', 'Oncoplastic', 'Delayed'] },
      { key: 'seroma', label: 'Seroma requiring aspiration', type: YN, core: true },
      { key: 'reexcision', label: 'Re-excision for margin', type: YN, core: true },
      { key: 'drain_days', label: 'Drain duration', type: 'number', unit: 'days', min: 0, max: 60 },
      { key: 'flap_necrosis', label: 'Skin flap necrosis', type: YN },
      { key: 'lymphedema', label: 'Lymphedema at 6 months', type: YN, due: 180 },
    ],
  },
  {
    id: 'stoma', name: 'Stoma creation', icon: '⚪', match: /colostomy|ileostomy|\bstoma\b/i, skipIf: /colectomy|sigmoid|hemicolectomy|anterior resection|\blar\b|\bapr\b|hartmann|proctect/i,
    ref: 'Stoma type options as used in this database (right/left loop transverse colostomy separated)',
    fields: [
      { key: 'stoma', label: 'Stoma type', type: 'select', core: true, options: STOMA_OPTIONS, guess: op => guessStoma(op.operationName) },
      { key: 'indication', label: 'Indication', type: 'select', core: true, options: ['Obstruction', 'Perforation / peritonitis', 'Diversion (protect distal anastomosis/wound)', 'Palliation', 'Fistula / perineal sepsis', 'Other'] },
      { key: 'stoma_cx', label: 'Early stoma complication (necrosis/retraction/high output)', type: YN, core: true },
      { key: 'reversal', label: 'Stoma reversed', type: YN, due: 180 },
    ],
  },
  {
    id: 'ugi', name: 'Upper GI', icon: '🟡', subs: ['UGI'], match: /gastrect|esophag|oesophag|peptic|ulcer|graham|omental patch|gastrojejun|bariatric|sleeve|gastric bypass|fundoplication|hiatal|heller|gastrostomy|jejunostomy|\bgist\b/i,
    ref: 'Boey score for perforated peptic ulcer (Boey 1987)',
    fields: [
      { key: 'procedure', label: 'Procedure category', type: 'select', core: true, options: ['Gastrectomy', 'Esophagectomy', 'Peptic ulcer surgery (perforation/bleeding)', 'Gastrojejunostomy / bypass', 'Bariatric / metabolic', 'Anti-reflux / hiatal hernia', 'Achalasia (Heller myotomy / POEM)', 'Feeding access (gastrostomy / jejunostomy)', 'GIST / local resection', 'Other'] },
      { key: 'indication', label: 'Indication', type: 'select', core: true, options: ['Malignancy', 'Perforation', 'Bleeding', 'Obstruction', 'Benign disease', 'Obesity', 'Nutritional support', 'Other'] },
      { key: 'boey', label: 'Boey score (perforated ulcer)', type: 'select', core: true, options: ['0', '1', '2', '3'] },
      { key: 'perf_size', label: 'Perforation size', type: 'number', unit: 'mm', min: 0, max: 100, core: true },
      { key: 'leak', label: 'Anastomotic / suture-line leak', type: 'select', core: true, options: ['No', 'Yes – conservative', 'Yes – intervention', 'Yes – reoperation'] },
      { key: 'extent', label: 'Extent of gastric resection', type: 'select', options: ['None', 'Wedge / local', 'Distal (subtotal)', 'Proximal', 'Total', 'Completion'] },
      { key: 'reconstruction', label: 'Reconstruction', type: 'select', options: ['None', 'Billroth I', 'Billroth II', 'Roux-en-Y', 'Esophagojejunostomy (Roux-en-Y)', 'Gastric conduit', 'Double tract', 'Other'] },
      { key: 'hp', label: 'H. pylori status', type: 'select', options: ['Positive', 'Negative', 'Not tested'] },
      { key: 'bmi_preop', label: 'Pre-operative BMI (bariatric)', type: 'number', unit: 'kg/m²', min: 15, max: 90 },
    ],
  },
  {
    id: 'hpb', name: 'Liver / pancreas / bile duct', icon: '🟫', match: /hepatect|liver resection|segmentectomy|whipple|pancreat|\bpppd\b|hepaticojejun|choledoch|bile duct|biliary|klatskin/i,
    ref: 'Brisbane 2000 liver resection terminology · ISGPS POPF grading (Bassi 2017)',
    fields: [
      { key: 'hepatectomy', label: 'Type of hepatectomy', type: 'select', core: true, options: ['None', 'Wedge / non-anatomical', 'Segmentectomy', 'Left hepatectomy', 'Right hepatectomy', 'Extended', 'Central'] },
      { key: 'tumor_size', label: 'Tumor size', type: 'number', unit: 'cm', min: 0, max: 40, core: true },
      { key: 'vasc_res', label: 'Vascular resection', type: YN, core: true },
      { key: 'biliary_recon', label: 'Biliary reconstruction', type: YN, core: true },
      { key: 'popf', label: 'Pancreatic fistula (ISGPS)', type: 'select', core: true, options: ['None', 'Biochemical leak', 'Grade B', 'Grade C', 'N/A'] },
      { key: 'bile_leak', label: 'Post-op bile leak', type: YN },
      { key: 'phlf', label: 'Post-hepatectomy liver failure', type: YN },
    ],
  },
  {
    id: 'vasc', name: 'Vascular', icon: '🔴', subs: ['Vascular'], match: /bypass graft|fem.?pop|endarterectomy|embolectomy|thrombectomy|aneurysm|\bevar\b|\bavf\b|arteriovenous|av fistula|angioplasty/i,
    ref: 'Patency definitions per SVS reporting standards',
    fields: [
      { key: 'indication', label: 'Indication', type: 'select', core: true, options: ['CLTI', 'Claudication', 'Aneurysm', 'Trauma', 'Dialysis access', 'Infection / gangrene', 'Acute limb ischemia', 'Other'] },
      { key: 'graft', label: 'Graft / conduit', type: 'select', core: true, options: ['None', 'Autologous vein', 'PTFE', 'Dacron', 'Other'] },
      { key: 'anastomosis', label: 'Anastomosis type', type: 'select', options: ['End-to-end', 'End-to-side', 'Side-to-side', 'N/A'] },
      { key: 'target', label: 'Distal target', type: 'text' },
      { key: 'patency', label: 'Patency at follow-up', type: 'select', core: true, options: ['Primary patency', 'Assisted primary', 'Secondary', 'Occluded', 'N/A'], due: 30 },
      { key: 'maturation', label: 'AVF maturation (usable for dialysis)', type: YN, due: 90 },
    ],
  },
  {
    id: 'trauma', name: 'Trauma', icon: '🚑', subs: ['Trauma'], match: /trauma|splenectomy|splenorrhaphy|stab|gunshot|damage control|packing/i,
    ref: 'AAST organ injury scale · Injury Severity Score',
    fields: [
      { key: 'mechanism', label: 'Injury mechanism', type: 'select', core: true, options: ['Blunt – MVC', 'Blunt – Fall', 'Blunt – Assault', 'Penetrating – Stab', 'Penetrating – Gunshot', 'Other'] },
      { key: 'organ', label: 'Organ injury', type: 'text', core: true },
      { key: 'grade', label: 'Injury grade (AAST)', type: 'select', core: true, options: ['I', 'II', 'III', 'IV', 'V', 'VI'] },
      { key: 'iss', label: 'ISS', type: 'number', min: 1, max: 75, core: true },
      { key: 'dcs', label: 'Damage control surgery', type: YN, core: true },
      { key: 'contamination', label: 'Contamination level', type: 'select', options: ['Clean', 'Clean-contaminated', 'Contaminated', 'Dirty'] },
    ],
  },
  {
    id: 'sti', name: 'Debridement / soft-tissue infection', icon: '🟤', match: /debrid|necrotiz|fasciitis|abscess|incision and drainage|\bi\s*&\s*d\b|fasciotomy|diabetic foot/i,
    ref: 'LRINEC score (Wong, Crit Care Med 2004)',
    fields: [
      { key: 'dx', label: 'Condition', type: 'select', core: true, options: ['Abscess', 'Cellulitis', 'Necrotizing soft-tissue infection', 'Diabetic foot infection', 'Pressure ulcer', 'Infected wound', 'Other'] },
      { key: 'lrinec', label: 'LRINEC score', type: 'number', min: 0, max: 13, core: true },
      { key: 'n_debride', label: 'Number of debridements (this admission)', type: 'number', min: 1, max: 50, core: true },
      { key: 'organism', label: 'Culture organism', type: 'text', core: true },
      { key: 'npwt', label: 'Negative-pressure wound therapy', type: YN, core: true },
      { key: 'amputation', label: 'Amputation required', type: YN },
      { key: 'icu', label: 'ICU admission', type: YN },
    ],
  },
]
export const NOT_ASSESSED = 'Not assessed'
export const MODULE_BY_ID = Object.fromEntries(MODULES.map(m => [m.id, m]))

// Which modules apply to this operation (auto by name, or added manually / already has data)
// every procedure done in this operation (primary + additional), for module / add-on matching
export const procNames = op => [op.operationName, ...(op.extraProcedures || []).map(x => x.name)].map(x => (x || '').trim()).filter(Boolean)
export function modulesFor(op, settings = {}) {
  const off = settings.procModules || {}
  const name = procNames(op).join(' + ')
  return MODULES.filter(m => off[m.id] !== false && (((m.match.test(name) && !(m.skipIf && m.skipIf.test(name))) || (m.subs || []).includes(op.subspecialty)) || (op.mod && op.mod[m.id] && Object.keys(op.mod[m.id]).length) || (op.modAdd || []).includes(m.id)))
}
export function addonsFor(op, settings = {}) {
  const name = procNames(op).join(' + ').toLowerCase(), mods = modulesFor(op, settings).map(m => m.id)
  return (settings.addonFields || []).filter(f => !f.archived && (f.scope === 'all' || (f.scope === 'module' && mods.includes(f.module)) || (f.scope === 'keyword' && f.keyword && name.includes(f.keyword.toLowerCase()))))
}
export const visible = (f, vals, op) => (!f.showIf || Object.entries(f.showIf).every(([k, v]) => vals?.[k] === v)) && (!f.showIfOp || Object.entries(f.showIfOp).every(([k, v]) => op?.[k] === v))

// follow-up items that are due and still empty
export function dueFollowUps(db, today = new Date().toISOString().slice(0, 10)) {
  const out = [], t = new Date(today)
  for (const o of db.operations) {
    if (!o.opDate) continue
    const age = (t - new Date(o.opDate)) / 864e5
    for (const m of modulesFor(o, db.settings)) for (const f of m.fields) if (f.due && age >= f.due && age < f.due + 365 && (o.mod?.[m.id]?.[f.key] ?? '') === '') out.push({ op: o, label: `${m.name}: ${f.label}`, mid: m.id, key: f.key })
    for (const f of addonsFor(o, db.settings)) if (f.due && age >= f.due && age < f.due + 365 && (o.addon?.[f.id] ?? '') === '') out.push({ op: o, label: f.label, aid: f.id })
  }
  return out
}
