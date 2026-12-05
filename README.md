# Surgical Database (SurgDB)

Personal surgical case log, outcomes, oncological outcomes & competency tracker — **offline, encrypted, runs entirely in the browser**.

**Live app:** https://chin1152537.github.io/surgdb/ (after enabling GitHub Pages)

- ข้อมูลผู้ป่วยเก็บ **ในเครื่องผู้ใช้เท่านั้น** (IndexedDB, AES-256-GCM, key จาก PBKDF2-SHA256) — repo นี้มีแค่ตัวโปรแกรม ไม่มีข้อมูลผู้ป่วย
- ใช้บน iPad / iPhone: เปิดลิงก์ใน Safari → Share → **Add to Home Screen** (ทำงาน offline ได้)
- Sync ระหว่างเครื่อง: เมนู **Sync ระหว่างเครื่อง** (ไฟล์เข้ารหัส ส่งผ่าน AirDrop)
- คู่มือติดตั้ง/ใช้งาน: [`DEPLOY.md`](DEPLOY.md) · รายละเอียดทุกฟีเจอร์: [`source/README_full.md`](source/README_full.md)

## Repository layout
| Path | |
|---|---|
| `index.html`, `sw.js`, `manifest.webmanifest`, `icon-*.png` | Built PWA (served by GitHub Pages) |
| `source/` | React + Vite source (`npm install && npm run build` → `dist/`) |
| `database/schema.sql` | PostgreSQL schema for a future server version |

⚠️ Never commit backups (`.sdbx.json`), sync files (`.sdsync.json`), or Excel/CSV with patient data.
