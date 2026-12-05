# Surgical Database — Department of Surgery (Prototype v1)

## เริ่มใช้งาน (2 นาที)
1. ดับเบิลคลิก **`SurgicalDB.html`** → เปิดใน Chrome หรือ Edge (ไม่ต้องติดตั้งอะไร และไม่ต้องต่อ internet)
2. ไปที่ **Settings → Import จาก Excel เดิม** → เลือก `surgical_competency_fixed.xlsx` → ตรวจ preview → กด *Import*
3. จากนี้กรอกเคสใหม่ที่ **New Operation** แทนการกรอก Excel — Dashboard, Learning curve และ Procedure count คำนวณให้เองทั้งหมด
4. **Backup สัปดาห์ละครั้ง** (Settings → Backup ทั้งหมด .json) เก็บไว้ใน drive ของโรงพยาบาล

> ⚠️ ข้อมูลอยู่ใน browser ของเครื่องที่เปิดใช้งานเท่านั้น (IndexedDB) — ไม่มีการส่งข้อมูลออกไปที่ใด
> ถ้าล้าง browser data หรือเปลี่ยนเครื่อง ข้อมูลจะหาย ยกเว้นมี backup (.json) ไว้ → Restore ได้ทันที
> ใช้ browser เดียวกัน และเปิดไฟล์จากตำแหน่งเดิมเสมอ

## โครงสร้างโฟลเดอร์
| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `SurgicalDB.html` | ตัวแอป (single file, offline) |
| `database/schema.sql` | PostgreSQL schema สำหรับ Phase 2 (server, หลายผู้ใช้) — ทดสอบบน PostgreSQL 16 แล้ว |
| `source/` | source code (React + Vite + Tailwind + Recharts + ExcelJS) สำหรับพัฒนาต่อ |

## Data model (relational — ตรงกับ project note)
```
patient_identity (HN, ชื่อ)  ──1:1──  patient (Study ID P-xxxxx, sex)      ← identifiers แยกจาก research data
patient 1──n operation (OP-YYYY-NNNN)
operation 1──n operation_surgeon (Primary / Assistant / Observer)
operation 1──n complication (CX-xxxxx: type, Clavien-Dindo, date, treatment, timing)
operation 1──n followup
operation.specialty_data = ตัวแปรเฉพาะ 6 subspecialty (optional, เปิด/ปิดได้)
→ highest Clavien-Dindo / major complication / 30-d mortality = derived อัตโนมัติ
```

## Oncological outcome module (v1.2)
- ติ๊ก **Cancer case** ใน New Operation (step 2) → มีเพิ่ม step 6 *Oncology* (modules 01–09 + disease-specific 12 cancer types) และ step 7 *Recurrence & survival*
- หน้า **Oncological Outcomes**: R0 rate, LN yield/LNR, 30/90-day mortality, recurrence (local/distant), median follow-up (reverse KM), Kaplan–Meier OS/DFS/RFS/CSS (แยกตาม cancer type / stage / R status), รายการ **Follow-up due** (>6 เดือน) พร้อมปุ่ม Update F/U, รายการเคสที่ diagnosis ดูเหมือนมะเร็งแต่ยังไม่ flag
- Survival status (last F/U, vital status, death) เก็บที่ระดับผู้ป่วย; recurrence เก็บที่ระดับ operation; time zero = index operation
- Missing data: ว่าง = Missing · Unknown · Not recorded · N/A (code 8 / 9 / 7) — recurrence ที่ไม่ทราบจะไม่ถูกนับเป็น "ไม่ recur"
- Export → **Oncology workbook** 12 sheets (+README) แบบ text label + Excel dropdown หรือ numeric codes สำหรับ SPSS/Stata

## v3 — Scan pathology report (offline OCR)
- เมนู **Scan Documents** มี 2 โหมด
  - **Operative note → Operative detail**: op date, operation, diagnosis, urgency, approach, conversion, anesthesia, op time (จาก duration หรือ start/end), EBL, transfusion, drain, intra-op complication, surgeon, findings (ต่อท้าย Op notes) — บันทึกเข้า operation เดิม หรือกด “สร้าง operation ใหม่จาก op note”
  - **Pathology report → Oncology**: ถ่ายรูป/อัปโหลดภาพผลพยาธิ → OCR (Tesseract, English model) ทำงานในเครื่อง 100% → ระบบแยก histology, grade, size, LVI/PNI, margins, LN x/y, pTNM, MMR, ER/PR/HER2/Ki-67 พร้อม “หลักฐาน” จากข้อความ → ผู้ใช้ติ๊กยืนยันก่อนบันทึก
- ไฟล์ v3 มี Content-Security-Policy ปิด network ทั้งแอป (fetch / รูป / script ภายนอก ถูกบล็อก) — ภาพไม่ถูกเก็บ
- ข้อจำกัด: อ่านภาษาอังกฤษเท่านั้น, ลายมืออ่านได้ไม่ดี, ต้องใช้ browser ที่รองรับ WebAssembly SIMD (Chrome/Edge/Safari รุ่นใหม่), ไฟล์ขนาด ~10 MB

## Phase 2 (department-wide) — แนวทาง
1. Deploy บน server ที่โรงพยาบาลอนุมัติ: Next.js + PostgreSQL (`schema.sql`) + Supabase Auth (หรือ hospital SSO)
2. RBAC บังคับที่ database ด้วย Row Level Security (มีตัวอย่าง policy ใน schema) — prototype นี้จำลอง role ใน UI เท่านั้น
3. Migrate: นำ backup .json จาก prototype เข้า PostgreSQL (โครงสร้างตรงกัน 1:1)
4. ก่อนเก็บข้อมูลผู้ป่วยบน server: ขอ EC / data governance approval ตาม PDPA และนโยบายโรงพยาบาล

## พัฒนาต่อ (source)
```bash
cd source && npm install && npm run dev     # dev server
npx vite build                               # → dist/index.html (single file)
```

---

## v4 — ใช้ได้หลายโรงพยาบาล + ความปลอดภัย (PDPA)

**1. เข้ารหัสข้อมูล (encryption at rest)**
- ครั้งแรกที่เปิด v4 ต้องตั้งรหัสผ่าน (≥ 8 ตัว) → ข้อมูลทั้งหมดใน browser ถูกเข้ารหัสด้วย AES-256-GCM (key จาก PBKDF2-SHA256 600,000 rounds)
- ลืมรหัสผ่าน → ใช้ **Recovery key** (v4.1) ตั้งรหัสใหม่ได้ · ไม่มีทั้งรหัสและ recovery key = กู้ไม่ได้ → ทำ backup สม่ำเสมอ (`.sdbx.json` เข้ารหัส)
- Auto-lock เมื่อไม่ใช้งาน (ค่าเริ่มต้น 10 นาที, ตั้งได้ใน Settings) · ปุ่ม “ล็อกตอนนี้” ที่ sidebar
- ถ้าเคยใช้ v1–v3 ในเครื่องเดียวกัน v4 จะย้ายข้อมูลเดิมมาเข้ารหัสและ**ลบสำเนาที่ไม่เข้ารหัสทิ้ง** → หลังจากนี้ v1–v3 จะเห็นข้อมูลว่าง (ให้ใช้ v4 ต่อ)

**2. Import จาก Excel / CSV** (Settings → “Import ข้อมูลจาก Excel / CSV” — ปุ่มเดียว: ไฟล์ Surgical Competency Tracker เดิมระบบอ่านอัตโนมัติ, ไฟล์รูปแบบอื่นเข้าหน้าจับคู่คอลัมน์)
- อัปโหลด .xlsx / .csv → เลือก sheet / แถวหัวตาราง → ระบบเดาการจับคู่คอลัมน์ (หัวตารางไทย/อังกฤษ) → แก้ได้ → preview + รายการที่ควรตรวจ → Import
- รองรับปี พ.ศ., วัน/เดือน/ปี หรือ เดือน/วัน/ปี, Y/N/1/0/มี/ไม่มี, ชาย/หญิง, ฉุกเฉิน/นัด, ผู้ช่วย ฯลฯ
- บันทึก mapping ไว้ ครั้งต่อไปที่ไฟล์หัวตารางเดิมจะใช้ให้อัตโนมัติ · import ซ้ำได้ (ข้าม HN + วันที่ + operation ที่ซ้ำ)
- มีปุ่มดาวน์โหลด Template CSV

**3. Site code + Multicenter merge**
- ตั้ง Site code ใน Settings (เช่น CNMI, RAMA) → ทุกไฟล์ export มีคอลัมน์ `Site` และ ID ขึ้นต้นด้วย site (`CNMI-OP-2026-0001`, `CNMI-P-00001`) — ID ภายในระบบไม่เปลี่ยน
- Export → “Multicenter merge”: เลือกไฟล์ .xlsx ที่ export จากแต่ละ site → ตรวจ (ไฟล์มี HN = ปฏิเสธ, Operation_ID ซ้ำ, general/oncology ปนกัน, labels/codes ปนกัน) → รวมเป็น workbook เดียว + sheet `00_Sites`
- รวมในเครื่อง ไม่ส่งข้อมูลออก · ควรรวมเฉพาะ de-identified data ภายใต้ protocol / data-sharing agreement ที่อนุมัติแล้ว · วิเคราะห์โดยคำนึง clustering ตาม site

---

## v4.1 — ผู้ใช้ใหม่ & กู้รหัสผ่าน

- **Onboarding** ครั้งแรก 4 ขั้น: ข้อมูลผู้ใช้ (ชื่อ, email ไม่บังคับ, บทบาท, subspecialty, โรงพยาบาล, site code) → ตั้งรหัสผ่าน + ความถี่เตือน backup → **Recovery Kit** → เลือกเริ่ม (Import / เริ่มจากศูนย์ / ข้อมูลตัวอย่าง 40 เคส)
- **Recovery Kit**: recovery key 32 ตัวอักษร (แสดงครั้งเดียว, ดาวน์โหลด .txt / พิมพ์, ยืนยัน 4 ตัวท้าย) — ลืมรหัสผ่าน: หน้าล็อก → “ลืมรหัสผ่าน?” → “ใช้ Recovery key” → ตั้งรหัสใหม่ ข้อมูลอยู่ครบ · สร้าง kit ใหม่ได้ใน Settings → ความปลอดภัย (key เดิมใช้ไม่ได้ทันที)
- Email ใช้ระบุตัวผู้ใช้เท่านั้น — **ไม่มีการรีเซ็ตรหัสผ่านทาง email** เพราะระบบ offline ไม่มี server (ตั้งใจเพื่อ PDPA)
- โครงสร้างการเข้ารหัส: data key สุ่ม (AES-256) ถูกห่อ (wrap) 2 ชุด — ด้วยรหัสผ่าน และด้วย recovery key → เปลี่ยนรหัสผ่าน/กู้คืน ไม่ต้องเข้ารหัสข้อมูลใหม่ · ไฟล์ backup เปิดได้ด้วยรหัสผ่านหรือ recovery key ตอนสร้าง
- ผู้ใช้ v4 เดิม: ปลดล็อกครั้งแรกใน v4.1 ระบบอัปเกรดและออก Recovery Kit ให้อัตโนมัติ
- **เตือน backup**: แถบด้านบนเมื่อไม่ได้ backup เกิน 7/14/30 วัน (ตั้งได้) · ข้อมูลตัวอย่างลบได้จากแถบสีม่วงหรือ Settings → Danger zone

---

## v4.2 — ใช้บน iPad / iPhone + Sync ระหว่างเครื่อง

- **PWA**: โฟลเดอร์ `SurgicalDB-web/` (index.html + sw.js + manifest + icons) วางบน GitHub Pages / Cloudflare Pages → Add to Home Screen บน iPad/iPhone → ใช้ offline ได้ · ดูขั้นตอนใน `DEPLOY.md`
- **Sync ระหว่างเครื่อง** (เมนูใหม่): ส่งไฟล์ `.sdsync.json` (เข้ารหัส AES-256-GCM + gzip) ผ่าน AirDrop/Files → อีกเครื่องรวมข้อมูลรายเคส (last-writer-wins, การลบตามไปด้วย, เลข ID ที่ชนกันถูกเปลี่ยนให้ตรงกันทุกเครื่อง, เคสซ้ำ HN+วันที่+operation ถูกรวม)
- **เพิ่มเครื่องใหม่**: หน้าแรก “มีข้อมูลบนเครื่องอื่นแล้ว? เพิ่มเครื่องนี้” + รหัสผ่านเดิม · เปลี่ยนรหัสผ่าน/recovery key แล้ว sync → เครื่องอื่นใช้ตาม
- ข้อมูลบน PC (เปิดไฟล์ HTML) กับบน iPad (เว็บ) เป็นคนละที่เก็บ — ย้าย/รวมด้วย Sync

---

## v4.3 — Sync อัตโนมัติผ่าน Google Drive
- Sync → **เชื่อม Google Drive**: แต่ละเครื่องเขียนไฟล์ของตัวเอง (`surgdb-<device>.json`, เข้ารหัส) ใน appDataFolder ของ Drive ผู้ใช้ → เครื่องอื่นดึงมารวมอัตโนมัติ (หลังแก้ไข ~10 วิ, เปิดแอป/สลับกลับมา, ทุก 1 นาที)
- เพิ่มเครื่องใหม่: หน้าแรก → เพิ่มเครื่องนี้ → **ดึงจาก Google Drive**
- OAuth token flow ไม่ใช้ script ภายนอก, scope `drive.appdata` เท่านั้น, CSP อนุญาต network เฉพาะ `www.googleapis.com`
- ต้องเปิดผ่าน https (GitHub Pages) — ไฟล์ HTML ในเครื่องใช้ sync แบบไฟล์ได้อย่างเดียว · ตั้งค่า Client ID: `DEPLOY.md` ส่วน F
