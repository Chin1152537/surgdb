# ติดตั้ง Surgical Database บน iPad / iPhone (ทำครั้งเดียว ~10–15 นาที)

ขึ้นแค่ **ตัวโปรแกรม** (7 ไฟล์ในโฟลเดอร์ `SurgicalDB-web`) — **ไม่มีข้อมูลผู้ป่วย** ข้อมูลอยู่ในเครื่องคุณเท่านั้น (เข้ารหัส)
⚠️ ห้ามอัปโหลดไฟล์ backup (.sdbx.json), ไฟล์ sync (.sdsync.json) หรือ Excel ข้อมูลผู้ป่วย ขึ้นที่นี่

## A. GitHub Pages (ฟรี)
1. สมัคร / เข้าสู่ระบบ https://github.com
2. มุมขวาบน **+ → New repository** → Repository name: `surgdb` → เลือก **Public** → **Create repository**
3. ในหน้า repo ที่ว่าง คลิกลิงก์ **“uploading an existing file”**
4. ลาก **ไฟล์ทั้ง 7 ไฟล์ข้างใน** โฟลเดอร์ `SurgicalDB-web` (ไม่ใช่ลากทั้งโฟลเดอร์) → กด **Commit changes**
   `index.html, sw.js, manifest.webmanifest, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png`
5. **Settings → Pages** → Source: **GitHub Actions** (deploy ผ่าน `.github/workflows/deploy.yml` — build + smoke test ก่อนทุกครั้ง ถ้า test ไม่ผ่านจะไม่ deploy)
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
แก้โค้ดใน `source/` แล้ว push → GitHub Actions: build → Playwright smoke test (desktop + iPhone: เปิดทุกหน้า, บันทึกเคส, export, log out/unlock) → **ผ่านทั้งหมดจึง deploy**
- ดูผลที่ tab **Actions** · ไม่ผ่าน = กากบาทแดง, เว็บยังเป็นเวอร์ชันเดิม, ดาวน์โหลด `playwright-report` (มี screenshot จุดที่พัง)
- รัน test ในเครื่อง: `cd source && npm ci && npm run build && npx playwright install chromium && npm test`
- เปิดแอปตอนออนไลน์ 1 ครั้ง จะได้เวอร์ชันใหม่ ข้อมูลไม่หาย

## F. Sync อัตโนมัติผ่าน Google Drive (v4.3)

### F1. สร้าง Google OAuth Client ID (ครั้งเดียว ~10 นาที, บัญชี Google ส่วนตัว, ฟรี)
1. เปิด https://console.cloud.google.com → แถบบนสุด **Select a project → New project** → ชื่อ `SurgDB` → Create (แล้วเลือก project นี้)
2. เมนู ☰ → **APIs & Services → Library** → ค้นหา **Google Drive API** → **Enable**
3. เมนู ☰ → **Google Auth Platform** (หรือ APIs & Services → OAuth consent screen) → **Get started**
   - App name: `SurgDB` · User support email: email ของคุณ → Next
   - Audience: **External** → Next · Contact email: email ของคุณ → Next → ติ๊กยอมรับ → **Create**
4. **Audience → Test users → + Add users** → ใส่ Gmail ที่จะใช้ sync → Save (คงสถานะ *Testing* ไว้)
5. **Data Access → Add or remove scopes** → ค้น `drive.appdata` → ติ๊ก `.../auth/drive.appdata` → Update → **Save**
6. **Clients → + Create client**
   - Application type: **Web application** · Name: `SurgDB web`
   - Authorized JavaScript origins: `https://chin1152537.github.io`
   - Authorized redirect URIs: `https://chin1152537.github.io/surgdb/`  (มี / ปิดท้าย)
   - **Create** → คัดลอก **Client ID** (`xxxx.apps.googleusercontent.com`)
7. ส่ง Client ID ให้ Claude ฝังในแอป (Client ID ไม่ใช่ความลับ) — หรือวางเองที่ Sync → ตั้งค่าขั้นสูง

> หน้าจอ login จะเตือน “Google hasn’t verified this app” → กด **Continue** (เพราะยังอยู่โหมด Testing — ใช้ได้กับ test users ที่เพิ่มไว้ ≤100 คน)

### F2. เปิดใช้
1. **iPad** (เครื่องที่มีข้อมูลล่าสุด): Sync ระหว่างเครื่อง → **เชื่อม Google Drive** → login → ได้สถานะ “เปิดอยู่”
2. **PC**: เปิด `https://chin1152537.github.io/surgdb/` ใน Chrome/Edge (กดไอคอน “ติดตั้งแอป” ที่ช่อง URL ได้) → หน้าแรก **“มีข้อมูลบนเครื่องอื่นแล้ว? เพิ่มเครื่องนี้” → ดึงจาก Google Drive** → login → ใส่รหัสผ่านเดิม
   (ถ้าใน `SurgicalDB_v4.html` บน PC มีเคสใหม่ที่ยังไม่ได้ส่ง ให้ส่งไฟล์ Sync ไป iPad ก่อน — หลังจากนี้ใช้ลิงก์เว็บแทนไฟล์ HTML)
3. **iPhone**: เหมือน PC
4. จากนี้ แก้เครื่องไหน → ส่งขึ้น Drive ภายใน ~10 วินาที → เครื่องอื่นรับเมื่อเปิดแอป / สลับกลับมา / ทุก 1 นาที

- Token Google อายุ ~1 ชม. — เปิดแอปใหม่ระบบต่ออายุให้เอง · ถ้าเห็น “Drive · แตะเพื่อเชื่อมต่อใหม่” ที่ sidebar ให้แตะ (ระหว่างนั้นข้อมูลยังบันทึกในเครื่องตามปกติ)
- ข้อมูลใน Drive อยู่ในโฟลเดอร์ซ่อนของแอป (มองไม่เห็นในหน้า Drive) และเข้ารหัส AES-256 ก่อนส่ง

## G. Google Calendar → ตารางผ่าตัดวันนี้ (v4.7)
ใน Google Cloud project เดิม (SurgDB):
1. **APIs & Services → Library** → ค้นหา **Google Calendar API** → **Enable**
2. **Google Auth Platform → Data Access → Add or remove scopes** → ค้น `calendar.events.readonly` → ติ๊ก → Update → **Save**
3. ในแอป: Settings → Sync & Calendar → เปิดสวิตช์ “Google Calendar → ตารางผ่าตัดวันนี้” → **เชื่อม Google Calendar** → login → อนุญาต
- อ่านอย่างเดียว · เฉพาะวันนี้ (ตั้งให้ย้อนหลังได้) · ไม่ดึงล่วงหน้า · ไม่เขียนกลับปฏิทิน
