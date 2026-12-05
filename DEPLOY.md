# ติดตั้ง Surgical Database บน iPad / iPhone (ทำครั้งเดียว ~10–15 นาที)

ขึ้นแค่ **ตัวโปรแกรม** (7 ไฟล์ในโฟลเดอร์ `SurgicalDB-web`) — **ไม่มีข้อมูลผู้ป่วย** ข้อมูลอยู่ในเครื่องคุณเท่านั้น (เข้ารหัส)
⚠️ ห้ามอัปโหลดไฟล์ backup (.sdbx.json), ไฟล์ sync (.sdsync.json) หรือ Excel ข้อมูลผู้ป่วย ขึ้นที่นี่

## A. GitHub Pages (ฟรี)
1. สมัคร / เข้าสู่ระบบ https://github.com
2. มุมขวาบน **+ → New repository** → Repository name: `surgdb` → เลือก **Public** → **Create repository**
3. ในหน้า repo ที่ว่าง คลิกลิงก์ **“uploading an existing file”**
4. ลาก **ไฟล์ทั้ง 7 ไฟล์ข้างใน** โฟลเดอร์ `SurgicalDB-web` (ไม่ใช่ลากทั้งโฟลเดอร์) → กด **Commit changes**
   `index.html, sw.js, manifest.webmanifest, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png`
5. **Settings → Pages** → Source: **Deploy from a branch** → Branch: **main** / **(root)** → **Save**
6. รอ 1–2 นาที หน้าเดิมจะแสดงลิงก์ `https://<ชื่อผู้ใช้>.github.io/surgdb/`

(ทางเลือก: Cloudflare Pages → Workers & Pages → Create → Pages → **Upload assets** → ลากโฟลเดอร์ `SurgicalDB-web` → Deploy → ได้ลิงก์ `*.pages.dev`)

## B. ติดตั้งบน iPad / iPhone
1. เปิดลิงก์ใน **Safari** → ปุ่ม **แชร์** (□↑) → **เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)** → เพิ่ม
2. เปิดจาก **ไอคอน SurgDB บนหน้าจอ** เสมอ (ไม่ใช้แท็บ Safari — Safari อาจล้างข้อมูลเว็บที่ไม่ได้เปิดนาน)
3. ใช้ offline ได้หลังเปิดครั้งแรก

## C. ย้ายข้อมูลจากเครื่องเดิมมา iPad (ครั้งแรก)
1. เครื่องเดิม (เช่น PC): เมนู **Sync ระหว่างเครื่อง → ส่งข้อมูลไปอีกเครื่อง** → ได้ไฟล์ `.sdsync.json` → ส่งไป iPad (AirDrop / อีเมลถึงตัวเอง / USB)
2. iPad: เปิดแอป → หน้าแรกกด **“มีข้อมูลบนเครื่องอื่นแล้ว? เพิ่มเครื่องนี้”** → เลือกไฟล์ → ใส่**รหัสผ่านเดียวกับเครื่องเดิม**
3. iPhone ทำเหมือนกัน

## D. ใช้งานประจำ (sync)
- กรอกเคสบนเครื่องไหนก็ได้ → จบวัน: เครื่องนั้น **Sync → ส่งข้อมูลไปอีกเครื่อง → AirDrop**
- อีกเครื่อง: **Sync → รับข้อมูลจากอีกเครื่อง** → เลือกไฟล์ (Files → Downloads) → รวมรายเคส (ไม่เขียนทับ)
- แก้ทั้งสองเครื่อง → sync ไป-กลับ 1 รอบ ทั้งสองเครื่องจะตรงกัน · เคสเดียวกันที่แก้ทั้ง 2 เครื่อง: ฉบับที่แก้ล่าสุดชนะ
- เปลี่ยนรหัสผ่าน / สร้าง Recovery Kit ใหม่ในเครื่องหนึ่ง → ส่ง sync แล้วอีกเครื่องจะใช้รหัสใหม่ตาม

## E. อัปเดตเวอร์ชันใหม่
อัปโหลดไฟล์ชุดใหม่ทับใน repo เดิม (Add file → Upload files → Commit) → เปิดแอปตอนออนไลน์ 1 ครั้ง จะได้เวอร์ชันใหม่ ข้อมูลไม่หาย
