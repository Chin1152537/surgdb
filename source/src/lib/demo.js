// Synthetic demo dataset — fictitious patients (HN "DEMO-xxxx"), for trying the app before entering real data.
const OPS = [
  ['Laparoscopic cholecystectomy', 'Symptomatic gallstone', 'HPB', 'Laparoscopic', 70, 20],
  ['Laparoscopic appendectomy', 'Acute appendicitis', 'General Surgery', 'Laparoscopic', 55, 10],
  ['Open appendectomy', 'Perforated appendicitis', 'General Surgery', 'Open', 65, 30],
  ['Lichtenstein hernioplasty', 'Right inguinal hernia', 'General Surgery', 'Open', 70, 5],
  ['Laparoscopic TAPP hernioplasty', 'Bilateral inguinal hernia', 'General Surgery', 'Laparoscopic', 95, 5],
  ['Laparoscopic sigmoidectomy', 'Adenocarcinoma of sigmoid colon', 'Colorectal', 'Laparoscopic', 210, 80],
  ['Laparoscopic right hemicolectomy', 'Adenocarcinoma of ascending colon', 'Colorectal', 'Laparoscopic', 190, 100],
  ['Hemorrhoidectomy', 'Grade III hemorrhoids', 'Colorectal', 'Open', 35, 10],
  ['Modified radical mastectomy', 'Invasive ductal carcinoma, left breast', 'Breast', 'Open', 150, 150],
  ['Wide local excision with SLNB', 'Invasive ductal carcinoma, right breast', 'Breast', 'Open', 100, 40],
  ['Exploratory laparotomy with repair of perforated peptic ulcer', 'Perforated duodenal ulcer', 'UGI', 'Open', 90, 50],
  ['Below-knee amputation', 'Diabetic foot gangrene', 'Vascular', 'Open', 80, 150],
  ['Thyroidectomy', 'Multinodular goiter', 'General Surgery', 'Open', 120, 40],
  ['Exploratory laparotomy', 'Blunt abdominal trauma, splenic injury', 'Trauma', 'Open', 110, 600],
]
const CX = [['Surgical site infection', 'Superficial SSI', 'I'], ['Postoperative ileus', 'Prolonged ileus', 'II'], ['Anastomotic leak', 'Anastomotic leak — relaparotomy', 'IIIb'], ['Pneumonia', 'Hospital-acquired pneumonia', 'II']]

export function demoRecords(meId) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const out = { patients: [], operations: [], complications: [], reflections: [], selfScores: {}, catalogTargets: [], report: { cases: 0, skipped: 0, issues: [] } }
  for (let i = 0; i < 40; i++) {
    const [name, dx, sub, ap, t, ebl] = OPS[Math.floor(rnd() * OPS.length)]
    const d = new Date(Date.now() - Math.floor(rnd() * 180 + 1) * 864e5).toISOString().slice(0, 10)
    const key = `DEMO-${String(i + 1).padStart(4, '0')}`, sex = /breast/i.test(sub) || rnd() < 0.45 ? 'Female' : 'Male'
    out.patients.push({ _key: key, hn: key, name: `ผู้ป่วยตัวอย่าง ${i + 1}`, sex })
    const role = rnd() < 0.7 ? 'Primary' : 'Assistant', emerg = /appendicitis|perforat|trauma|gangrene/i.test(dx)
    out.operations.push({ _ptKey: key, opDate: d, sex, age: Math.round(25 + rnd() * 55), asa: ['I', 'II', 'II', 'III'][Math.floor(rnd() * 4)], bmi: Math.round((19 + rnd() * 12) * 10) / 10,
      diagnosis: dx, pathology: '', subspecialty: sub, operationName: name, urgency: emerg ? 'Emergency' : 'Elective', approach: ap, anesthesia: 'GA',
      myRole: role, surgeons: [{ surgeonId: meId, role }], primarySurgeonText: role === 'Assistant' ? 'Staff surgeon (demo)' : '',
      opTime: Math.round(t * (0.75 + rnd() * 0.6)), ebl: Math.round(ebl * (0.5 + rnd())), transfusion: ebl > 300, conversion: ap === 'Laparoscopic' && rnd() < 0.05, drain: ebl > 50,
      woundClass: emerg ? 'Contaminated' : 'Clean-contaminated', reoperation: false, readmission30d: false, mortality30d: false, los: Math.round(1 + rnd() * (emerg ? 8 : 4)),
      followUpComplete: true, notes: 'ข้อมูลตัวอย่าง (demo)', specialty: {}, source: 'DEMO' })
    if (rnd() < 0.15) { const [type, detail, grade] = CX[Math.floor(rnd() * CX.length)]; out.complications.push({ _opIdx: i, date: null, type, detail, grade, treatment: grade === 'IIIb' ? 'Re-operation' : '', timing: 'Postoperative ≤30 d' }); if (grade === 'IIIb') out.operations[i].reoperation = true }
    out.report.cases++
  }
  return out
}
