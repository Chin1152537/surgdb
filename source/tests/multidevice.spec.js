// End-to-end: two real app instances (separate browser storage = two devices) syncing through files,
// replaying the 2026-12-08 incident through the actual UI: Excel import → join → "replace all" on device B → sync back.
import { test, expect } from '@playwright/test'
import ExcelJS from 'exceljs'
import fs from 'node:fs'
import path from 'node:path'

const PASS = 'CI-test passphrase 2026'
const N = 30

async function makeWorkbook(file) { // synthetic legacy "Case Log" workbook — no real patient data
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Case Log')
  ws.addRow(['Month', 'Date', 'HN', 'Name', 'Sex', 'Operation', 'Role'])
  for (let i = 0; i < N; i++) ws.addRow(['Nov 2026', `${1 + (i % 28)}/11/2026`, `E2E${String(i % 27).padStart(4, '0')}`, '', i % 2 ? 'Male' : 'Female', i % 2 ? 'Laparoscopic appendectomy' : 'Laparoscopic cholecystectomy', 'Surgeon'])
  await wb.xlsx.writeFile(file)
}
function watch(page, errs) {
  page.on('pageerror', e => errs.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/i.test(m.text())) errs.push(`console: ${m.text()}`) })
  page.on('dialog', d => d.accept())
}
async function signUp(page) {
  await page.goto('/')
  await page.getByRole('button', { name: /สมัครใช้งานใหม่/ }).click()
  await page.getByPlaceholder(/^เช่น นพ\./).fill('CI Tester')
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
  const pw = page.locator('input[type=password]')
  await pw.nth(0).fill(PASS); await pw.nth(1).fill(PASS)
  await page.getByRole('button', { name: /เข้ารหัสและสร้าง Recovery key/ }).click()
  const rk = (await page.locator('.print-kit .font-mono').first().innerText({ timeout: 30_000 })).trim()
  await page.getByPlaceholder('••••').fill(rk.slice(-4))
  await page.getByRole('button', { name: /บันทึกเก็บไว้แล้ว/ }).click()
  await page.getByRole('button', { name: /เริ่มจากศูนย์/ }).click()
  await expect(page.locator('main')).toBeVisible()
}
const go = (page, h) => page.evaluate(x => { location.hash = x }, h).then(() => page.waitForTimeout(500))
async function importExcel(page, file, replace) {
  await go(page, 'settings')
  await page.locator('input[type=file][accept^=".xlsx"]').setInputFiles(file)
  const btn = replace ? page.getByRole('button', { name: 'แทนที่ข้อมูลทั้งหมด' }) : page.getByRole('button', { name: /เพิ่มต่อจากข้อมูลเดิม/ })
  await btn.click(); await page.waitForTimeout(800)
}
// integrity read through the app's own (de-identified) Excel export: cases, and how many still link to a patient (Patient_ID)
let nExp = 0
async function counts(page) {
  await go(page, 'export')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('button:has-text("Excel (.xlsx)")').first().click()])
  const f = path.join(test.info().outputDir, `export-${++nExp}.xlsx`); await dl.saveAs(f)
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f)
  const ws = wb.getWorksheet('01_Operations'), head = ws.getRow(1).values, hnCol = head.indexOf('Patient_ID')
  let ops = 0, withPatient = 0
  for (let r = 2; r <= ws.rowCount; r++) { const row = ws.getRow(r); if (!row.hasValues) continue; ops++; if (row.getCell(hnCol).value) withPatient++ }
  return { ops, withPatient }
}
async function sendSync(page, dir, name) {
  await go(page, 'settings/sync')
  await page.evaluate(() => { try { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }) } catch { } }) // force download path
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /ส่งข้อมูลไปอีกเครื่อง/ }).click()])
  const f = path.join(dir, name); await dl.saveAs(f); return f
}
async function receiveSync(page, file) {
  await go(page, 'settings/sync')
  await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles(file)
  await page.waitForTimeout(1500)
}

test('two devices: Excel "replace all" on one device never deletes cases on the other', async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const dir = info.outputDir; fs.mkdirSync(dir, { recursive: true })
  const xlsx = path.join(dir, 'caselog.xlsx'); await makeWorkbook(xlsx)
  const errs = []
  const A = await (await browser.newContext({ acceptDownloads: true })).newPage(); watch(A, errs)
  const B = await (await browser.newContext({ acceptDownloads: true })).newPage(); watch(B, errs)

  await test.step('PC: sign up + import Excel', async () => { await signUp(A); await importExcel(A, xlsx, false) })
  const base = await counts(A)
  expect(base).toEqual({ ops: N, withPatient: N })

  await test.step('iPad: join from PC sync file', async () => {
    const f = await sendSync(A, dir, 'a1.sdsync.json')
    await B.goto('/')
    await B.getByRole('button', { name: /เข้าสู่ระบบ/ }).first().click()
    await B.locator('input[type=file][accept=".json,application/json"]').setInputFiles(f)
    await B.getByPlaceholder('รหัสผ่านเดิม (หรือ recovery key)').fill(PASS)
    await B.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    await expect(B.locator('main')).toBeVisible({ timeout: 30_000 })
    expect(await counts(B)).toEqual(base)
  })

  await test.step('iPad: Excel "replace all" (the incident action)', async () => {
    await importExcel(B, xlsx, true)
    expect(await counts(B)).toEqual(base)
  })

  await test.step('PC receives iPad file → nothing lost', async () => {
    await receiveSync(A, await sendSync(B, dir, 'b1.sdsync.json'))
    expect(await counts(A)).toEqual(base)
  })

  await test.step('iPad receives PC file → still identical', async () => {
    await receiveSync(B, await sendSync(A, dir, 'a2.sdsync.json'))
    expect(await counts(B)).toEqual(base)
    await receiveSync(A, await sendSync(B, dir, 'b2.sdsync.json'))
    expect(await counts(A)).toEqual(base)
  })
  expect(errs).toEqual([])
})

// ── v4.10: mass-deletion guard + undo, "use this device as master", restore = this device only ──
async function setupPair(browser, info, errs) {
  const dir = info.outputDir; fs.mkdirSync(dir, { recursive: true })
  const xlsx = path.join(dir, 'caselog.xlsx'); await makeWorkbook(xlsx)
  const A = await (await browser.newContext({ acceptDownloads: true })).newPage(); watch(A, errs)
  const B = await (await browser.newContext({ acceptDownloads: true })).newPage(); watch(B, errs)
  await signUp(A); await importExcel(A, xlsx, false)
  const f = await sendSync(A, dir, 'a0.sdsync.json')
  await B.goto('/'); await B.getByRole('button', { name: /เข้าสู่ระบบ/ }).first().click()
  await B.locator('input[type=file][accept=".json,application/json"]').setInputFiles(f)
  await B.getByPlaceholder('รหัสผ่านเดิม (หรือ recovery key)').fill(PASS)
  await B.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
  await expect(B.locator('main')).toBeVisible({ timeout: 30_000 })
  return { A, B, dir }
}
async function deleteCases(page, n) {
  await go(page, 'registry')
  for (let i = 0; i < n; i++) { await page.locator('main tbody tr button:has(svg.lucide-trash-2)').first().click(); await page.getByRole('button', { name: 'ลบเคสนี้' }).click(); await page.waitForTimeout(150) }
}

test('mass deletion from another device is held for confirmation; snapshot undo brings the cases back', async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = [], { A, B, dir } = await setupPair(browser, info, errs)
  await deleteCases(B, 6)
  expect((await counts(B)).ops).toBe(N - 6)
  // 1) A declines the large deletion
  A.removeAllListeners('dialog'); A.once('dialog', d => d.dismiss())
  await receiveSync(A, await sendSync(B, dir, 'b1.sdsync.json'))
  await expect(A.locator('main')).toContainText('ไม่ได้รับไฟล์นี้')
  expect((await counts(A)).ops, 'nothing deleted on A').toBe(N)
  // 2) A accepts it
  A.on('dialog', d => d.accept())
  await receiveSync(A, await sendSync(B, dir, 'b2.sdsync.json'))
  expect((await counts(A)).ops).toBe(N - 6)
  // 3) undo on A from the snapshot taken before that sync
  await go(A, 'settings/sync')
  await A.getByRole('button', { name: /ย้อนกลับไปจุดนี้/ }).first().click()
  await expect(A.locator('main')).toContainText('ย้อนกลับแล้ว')
  expect(await counts(A)).toEqual({ ops: N, withPatient: N })
  expect(errs).toEqual([])
})

test('"use this device as master": the other device replaces its data with the master\'s', async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = [], { A, B, dir } = await setupPair(browser, info, errs)
  await deleteCases(A, 2)                     // A's (correct) data: N-2
  await importExcel(B, path.join(dir, 'caselog.xlsx'), true) // B gets messed up independently
  await go(A, 'settings/sync'); await A.getByRole('button', { name: /ใช้ข้อมูลเครื่องนี้เป็นหลัก/ }).click()
  await expect(A.locator('main')).toContainText('ตั้งเป็นเครื่องหลักแล้ว')
  await receiveSync(B, await sendSync(A, dir, 'a-master.sdsync.json'))
  expect(await counts(B)).toEqual({ ops: N - 2, withPatient: N - 2 })
  // B's old-epoch file is ignored by A afterwards (A stays as is)
  await receiveSync(A, await sendSync(B, dir, 'b-after.sdsync.json'))
  expect(await counts(A)).toEqual({ ops: N - 2, withPatient: N - 2 })
  expect(errs).toEqual([])
})

test('restore backup affects this device only: newer cases from the other device come back after sync', async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = [], { A, B, dir } = await setupPair(browser, info, errs)
  await go(A, 'settings')
  const [dl] = await Promise.all([A.waitForEvent('download'), A.getByRole('button', { name: /Backup ทั้งหมด/ }).click()])
  const bak = path.join(dir, 'a.sdbx.json'); await dl.saveAs(bak)
  // a new case is added on B after the backup and reaches A
  await go(B, 'new')
  await B.locator('label:has-text("HN") input').first().fill('NEW-0001'); await B.locator('label:has-text("Sex") select').first().selectOption('Male')
  await B.locator('label:has-text("Diagnosis") input').first().fill('Inguinal hernia'); await B.getByRole('button', { name: 'ถัดไป', exact: true }).click()
  await B.locator('label:has-text("Operation name") input').first().fill('Lichtenstein hernioplasty')
  await B.locator('label:has-text("Subspecialty") select').first().selectOption({ index: 1 }); await B.locator('label:has-text("Elective / Emergency") select').first().selectOption({ index: 1 })
  await B.locator('label:has-text("Approach") select').first().selectOption({ index: 1 })
  await B.getByRole('button', { name: 'บันทึก', exact: true }).last().click(); await expect(B).toHaveURL(/#registry/)
  await receiveSync(A, await sendSync(B, dir, 'b1.sdsync.json'))
  expect((await counts(A)).ops).toBe(N + 1)
  // A restores the older backup → this device only
  await go(A, 'settings')
  await A.locator('input[type=file][accept=".json"]').setInputFiles(bak)
  await A.locator('input[type=password]').last().fill(PASS); await A.locator('input[type=password]').last().press('Enter')
  await A.waitForTimeout(800)
  expect((await counts(A)).ops, 'backup state on A').toBe(N)
  // B is untouched; after the next sync A gets the newer case back (nothing deleted anywhere)
  await receiveSync(B, await sendSync(A, dir, 'a1.sdsync.json'))
  expect((await counts(B)).ops, 'B keeps its new case').toBe(N + 1)
  await receiveSync(A, await sendSync(B, dir, 'b2.sdsync.json'))
  expect((await counts(A)).ops, 'newer case merged back to A').toBe(N + 1)
  expect(errs).toEqual([])
})
