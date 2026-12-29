// End-to-end tests for v4.10 features, through the real UI (synthetic data only).
import { test, expect } from '@playwright/test'
import ExcelJS from 'exceljs'
import path from 'node:path'

const DBN = process.env.STAGING === '1' ? 'surgical-db-staging' : 'surgical-db' // test build keeps its own database
const PASS = 'CI-test passphrase 2026'
const CRASH = 'text=หน้านี้เกิดข้อผิดพลาด'
function watch(page) {
  const errs = []
  page.on('pageerror', e => errs.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/i.test(m.text())) errs.push(`console: ${m.text()}`) })
  page.on('dialog', d => d.accept())
  return errs
}
async function signUp(page, start = 'empty') {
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
  await page.getByRole('button', { name: start === 'demo' ? /ลองด้วยข้อมูลตัวอย่างก่อน/ : /เริ่มจากศูนย์/ }).click()
  await expect(page.locator('main')).toBeVisible()
}
const go = (page, h) => page.evaluate(x => { location.hash = x }, h).then(() => page.waitForTimeout(500))
const lbl = (page, t) => page.locator(`label:has-text("${t}")`).first()

test('full form: BMI fills itself; several procedures in one case → registry chip + export rows', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page); await signUp(page)
  await go(page, 'new')
  await lbl(page, 'HN').locator('input').fill('CI-0101')
  await lbl(page, 'Sex').locator('select').selectOption('Female')
  await lbl(page, 'Diagnosis').locator('input').fill('CA rectum')
  await lbl(page, 'Weight (kg)').locator('input').fill('70')
  await expect(lbl(page, 'BMI (kg/m²)').locator('input'), 'no BMI from weight alone').toHaveValue('')
  await lbl(page, 'Height (cm)').locator('input').fill('175')
  await expect(lbl(page, 'BMI (kg/m²)').locator('input')).toHaveValue('22.9')
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
  await lbl(page, 'Operation name').locator('input').fill('Laparoscopic low anterior resection')
  await lbl(page, 'Subspecialty').locator('select').selectOption({ index: 1 })
  await lbl(page, 'Elective / Emergency').locator('select').selectOption({ index: 1 })
  await page.locator('label:has-text("Approach") select').first().selectOption({ index: 1 })
  await page.getByRole('button', { name: /เพิ่ม procedure ในการผ่าตัดเดียวกัน/ }).click()
  await lbl(page, 'Additional procedure 1').locator('input').fill('Diverting loop ileostomy')
  await page.locator('label:has-text("Role") select').last().selectOption('Assistant')
  await page.getByRole('button', { name: 'บันทึก', exact: true }).last().click()
  await expect(page).toHaveURL(/#registry/)
  await expect(page.locator('main tbody')).toContainText('+1 procedure')
  await go(page, 'export')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('button:has-text("Excel (.xlsx)")').first().click()])
  const f = path.join(info.outputDir, 'x.xlsx'); await dl.saveAs(f)
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f)
  const ws = wb.getWorksheet('04b_Procedures'); const names = []; ws.eachRow((r, i) => { if (i > 1) names.push(r.getCell(5).value) })
  expect(names).toEqual(['Laparoscopic low anterior resection', 'Diverting loop ileostomy'])
  expect(errs).toEqual([])
})

test('oncology form: breast histology list, other-cancer fields hidden, no residual tumor, comorbidities shared', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page); await signUp(page)
  await go(page, 'new')
  await lbl(page, 'HN').locator('input').fill('CI-0202')
  await lbl(page, 'Diagnosis').locator('input').fill('Right breast cancer')
  await page.getByRole('button', { name: /^DM/ }).first().click() // Underlying disease on the Patient step
  await expect(page.getByRole('button', { name: /^DM/ }).first()).toHaveClass(/bg-brand-600/)
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
  await lbl(page, 'Operation name').locator('input').fill('Modified radical mastectomy')
  await page.getByText(/Cancer case — เปิดบันทึก/).click()
  await lbl(page, 'Cancer type').locator('select').selectOption('Breast cancer')
  await page.getByRole('button', { name: /Oncology \(pathology/ }).first().click()
  await expect(page.locator(CRASH)).toHaveCount(0)
  // comorbidities: same data as Underlying disease
  const onc = page.locator('section:has(h4:has-text("Demographics"))')
  await expect(onc.getByRole('button', { name: /^DM/ })).toHaveClass(/bg-brand-600/)
  await onc.getByRole('button', { name: /^HT/ }).click()
  // breast histology + hidden colorectal fields
  const hist = await lbl(page, 'Histological type').locator('select option').allTextContents()
  for (const t of ['Tubular carcinoma', 'Mucinous carcinoma', 'Metaplastic carcinoma', 'Invasive lobular carcinoma']) expect(hist).toContain(t)
  await expect(page.locator('label:has-text("Tumor deposits")')).toHaveCount(0)
  await expect(page.locator('label:has-text("Tumor budding")')).toHaveCount(0)
  await expect(page.locator('label:has-text("Nottingham histologic grade")')).toHaveCount(1)
  // no residual tumor after neoadjuvant therapy
  await expect(page.locator('label:has-text("Lymphovascular invasion")')).toHaveCount(1)
  await lbl(page, 'Residual tumor in specimen').locator('select').selectOption({ label: 'No residual tumor — after neoadjuvant therapy (pCR)' })
  await expect(page.locator('label:has-text("Lymphovascular invasion")')).toHaveCount(0)
  await expect(page.locator('label:has-text("Pathological tumor size")')).toHaveCount(0)
  await expect(lbl(page, 'Tumor regression grade').locator('select')).toHaveValue('TRG 0 (complete)')
  await expect(lbl(page, 'Pathological complete response').locator('select')).toHaveValue('Yes')
  await expect(page.locator('label:has-text("Total lymph nodes examined")'), 'nodes still enterable').toHaveCount(1)
  // back on the Patient step, HT ticked in the oncology section is there
  await page.locator('main li button', { hasText: 'Patient' }).first().click()
  await expect(page.getByRole('button', { name: /^HT/ }).first()).toHaveClass(/bg-brand-600/)
  expect(errs).toEqual([])
})

test('oncology page: "ไม่ใช่ cancer" removes a suggestion and can be undone', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page); await signUp(page, 'demo')
  await go(page, 'oncology')
  const head = page.locator('text=/พบ \\d+ operation ที่ diagnosis/').first()
  await expect(head).toBeVisible()
  const n = +(await head.innerText()).match(/พบ (\d+)/)[1]
  await page.getByRole('button', { name: 'ไม่ใช่ cancer' }).first().click()
  await expect(page.locator(`text=/พบ ${n - 1} operation ที่ diagnosis/`)).toHaveCount(1)
  await page.getByText(/แสดงรายการที่ระบุว่า/).click()
  await page.getByRole('button', { name: 'คืนเข้ารายการแนะนำ' }).click()
  await expect(page.locator(`text=/พบ ${n} operation ที่ diagnosis/`)).toBeVisible()
  expect(errs).toEqual([])
})

// Google Drive mocked at the network level (no real Google account is used)
async function mockGoogle(page, files = []) {
  await page.route('https://accounts.google.com/**', async r => {
    const u = new URL(r.request().url()), back = u.searchParams.get('redirect_uri'), st = u.searchParams.get('state')
    const to = `${back}#access_token=tok-${Date.now()}&token_type=Bearer&expires_in=3600&scope=${encodeURIComponent(u.searchParams.get('scope'))}&state=${st}`
    // a page that sends the browser back (WebKit in Playwright can't fake an HTTP 302)
    await r.fulfill({ contentType: 'text/html', body: `<!doctype html><script>location.replace(${JSON.stringify(to)})</script>` })
  })
  await page.route('https://www.googleapis.com/**', async r => {
    const u = r.request().url()
    if (/\/about/.test(u)) return r.fulfill({ json: { user: { emailAddress: 'ci@example.com' } } })
    if (/\/files\?/.test(u) && r.request().method() === 'GET') return r.fulfill({ json: { files } })
    if (/upload/.test(u)) return r.fulfill({ json: { id: 'f-me', modifiedTime: new Date().toISOString() } })
    return r.fulfill({ json: {} })
  })
}

test('iPhone: reconnecting Google comes back unlocked (no passphrase) and the token survives an app restart', async ({ page, context }, info) => {
  test.skip(!info.project.name.endsWith('iphone'))
  const errs = watch(page); await mockGoogle(page)
  await signUp(page)
  await page.evaluate(DBN => new Promise(res => { const r = indexedDB.open(DBN, 1); r.onsuccess = () => { const st = r.result.transaction('kv', 'readwrite').objectStore('kv'), g = st.get('device'); g.onsuccess = () => { const d = g.result; d.gdrive = { ...(d.gdrive || {}), enabled: true, email: 'ci@example.com' }; st.put(d, 'device').onsuccess = res } } }), DBN)
  await page.reload()
  const pw = page.getByPlaceholder('รหัสผ่าน', { exact: true })
  await pw.fill(PASS); await pw.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Google Drive sync หยุดอยู่')
  await page.evaluate(() => { window.open = () => null }) // home-screen app: no popups → full-page redirect
  await page.getByRole('button', { name: 'เชื่อมต่อใหม่' }).click()
  await page.waitForLoadState('load'); await page.waitForTimeout(1500)
  await expect(page.locator('main'), 'back in the app without the lock screen').toBeVisible({ timeout: 15000 })
  await expect(pw).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('surgdb-resume')), 'one-time key removed').toBeNull()
  await expect(page.getByRole('alert')).toHaveCount(0)
  // app restart (new tab, same storage): token still valid → no reconnect banner after unlock
  const p2 = await context.newPage(); watch(p2); await mockGoogle(p2)
  await p2.goto('/'); const pw2 = p2.getByPlaceholder('รหัสผ่าน', { exact: true })
  await pw2.fill(PASS); await pw2.press('Enter')
  await expect(p2.locator('main')).toBeVisible(); await p2.waitForTimeout(1500)
  await expect(p2.getByRole('alert')).toHaveCount(0)
  expect(errs).toEqual([])
})

test('expired or forged resume data never unlocks the app', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  watch(page); await signUp(page)
  await page.getByRole('button', { name: /ออกจากระบบ \(Log out\)/ }).click()
  await page.evaluate(() => sessionStorage.setItem('surgdb-resume', JSON.stringify({ k: btoa('x'.repeat(32)), exp: Date.now() + 60000 })))
  await page.reload()
  await expect(page.getByPlaceholder('รหัสผ่าน', { exact: true }), 'wrong key → lock screen').toBeVisible()
  await page.evaluate(() => sessionStorage.setItem('surgdb-resume', JSON.stringify({ k: 'AAAA', exp: Date.now() - 1000 })))
  await page.reload()
  await expect(page.getByPlaceholder('รหัสผ่าน', { exact: true }), 'expired → lock screen').toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('surgdb-resume'))).toBeNull()
})

test('scan inside the form (paste text): op note fills operative details without leaving the case; conflicts not overwritten', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page); await signUp(page)
  await go(page, 'new')
  await lbl(page, 'HN').locator('input').fill('CI-0303')
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click() // Operative details
  await lbl(page, 'Estimated blood loss').locator('input').fill('100')                  // already typed by the surgeon
  await page.getByRole('button', { name: /Scan op note/ }).click()
  await page.getByRole('button', { name: /วางข้อความ/ }).click()
  await page.locator('[role=dialog] textarea').fill('OPERATIVE NOTE\nHN: CI-0303\nDate of operation: 20/12/2026\nOperation: Laparoscopic cholecystectomy\nEstimated blood loss: 50 ml\nOperative time: 75 min\nFindings: chronic cholecystitis')
  await page.getByRole('button', { name: 'อ่านข้อมูล' }).click()
  const dlg = page.locator('[role=dialog]')
  await expect(dlg).toContainText('ในฟอร์มตอนนี้: 100')
  await expect(dlg.locator('li:has-text("ในฟอร์มตอนนี้: 100") input[type=checkbox]'), 'conflict unticked').not.toBeChecked()
  const dateRow = dlg.locator('li', { hasText: '2026-12-20' }).locator('input[type=checkbox]')
  await expect(dateRow, 'new form already has today → conflict, unticked').not.toBeChecked()
  await dateRow.check()                                                   // surgeon chooses to take the note's date
  await dlg.getByRole('button', { name: /เติมลงฟอร์ม/ }).click()
  await expect(dlg).toHaveCount(0)
  await expect(lbl(page, 'Estimated blood loss').locator('input')).toHaveValue('100')
  await expect(lbl(page, 'Operative time').locator('input')).toHaveValue('75')
  await page.locator('main li button', { hasText: 'Operation' }).first().click()
  await expect(lbl(page, 'Operation name').locator('input')).toHaveValue('Laparoscopic cholecystectomy')
  await expect(lbl(page, 'Operation date').locator('input')).toHaveValue('2026-12-20')
  expect(errs).toEqual([])
})

test('scan pathology report inside the oncology step fills pathology, nodes and staging', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page); await signUp(page)
  await go(page, 'new')
  await lbl(page, 'HN').locator('input').fill('CI-0404'); await lbl(page, 'Diagnosis').locator('input').fill('Left breast cancer')
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
  await page.getByText(/Cancer case — เปิดบันทึก/).click()
  await lbl(page, 'Cancer type').locator('select').selectOption('Breast cancer')
  await page.getByRole('button', { name: /Oncology \(pathology/ }).first().click()
  await page.getByRole('button', { name: /Scan pathology report/ }).click()
  await page.getByRole('button', { name: /วางข้อความ/ }).click()
  await page.locator('[role=dialog] textarea').fill('SURGICAL PATHOLOGY REPORT\nDiagnosis: Invasive ductal carcinoma (NST), histologic grade 2\nTumor size: 2.3 cm\nLymphovascular invasion: present\nLymph nodes: 2/14 positive\npT2 pN1a')
  await page.getByRole('button', { name: 'อ่านข้อมูล' }).click()
  await page.locator('[role=dialog]').getByRole('button', { name: /เติมลงฟอร์ม/ }).click()
  await expect(lbl(page, 'Histological type').locator('select')).toHaveValue('Invasive breast carcinoma NST')
  await expect(lbl(page, 'Nottingham histologic grade').locator('select')).toHaveValue('Grade 2')
  await expect(lbl(page, 'Total lymph nodes examined').locator('input')).toHaveValue('14')
  await expect(lbl(page, 'Positive lymph nodes').locator('input')).toHaveValue('2')
  await expect(page.locator('label:has-text("pT") select').first()).toHaveValue('T2')
  expect(errs).toEqual([])
})

test('"Other" in a select opens a specify box (procedure module + approach); text is cleared when Other is unselected', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page); await signUp(page)
  await go(page, 'new')
  await page.locator('main li button', { hasText: 'Operation' }).first().click()
  await lbl(page, 'Operation name').locator('input').fill('Transverse colectomy')
  await lbl(page, 'Surgical approach').locator('select').selectOption('Other')
  await page.getByLabel('Surgical approach — ระบุ').fill('NOTES')
  await page.locator('main li button', { hasText: 'เฉพาะหัตถการ' }).first().click()
  const res = page.locator('div:has(> span:has-text("Type of resection"))').first()
  await res.locator('select').selectOption('Other')
  const box = page.getByLabel('Type of resection — ระบุ')
  await box.fill('Transverse colectomy with splenic flexure mobilisation')
  await res.locator('select').selectOption('Sigmoidectomy')
  await expect(box, 'box hides when Other is unselected').toHaveCount(0)
  await res.locator('select').selectOption('Other')
  await expect(page.getByLabel('Type of resection — ระบุ'), 'old text was cleared').toHaveValue('')
  await page.getByLabel('Type of resection — ระบุ').fill('Transverse colectomy')
  await page.locator('main li button', { hasText: 'Operation' }).first().click()
  await expect(page.getByLabel('Surgical approach — ระบุ')).toHaveValue('NOTES')
  expect(errs).toEqual([])
})


test('test (staging) build never touches the real app’s storage on the same origin', async ({ page }, info) => {
  test.skip(process.env.STAGING !== '1' || !info.project.name.endsWith('desktop'), 'only for the staging build')
  // pretend the real app already lives in this browser: raw keys + its database
  await page.goto('/')
  await page.evaluate(() => new Promise(res => { localStorage['surgdb-gd-token'] = 'REAL-TOKEN'; sessionStorage['surgdb-resume'] = 'REAL-RESUME'
    const r = indexedDB.open('surgical-db', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { r.result.transaction('kv', 'readwrite').objectStore('kv').put('REAL', 'db-enc-v1').onsuccess = () => { r.result.close(); res() } } }))
  const errs = watch(page); await signUp(page)
  await expect(page.locator('#staging-tag')).toContainText('ฉบับทดลอง')
  await expect(page).toHaveTitle(/\[TEST\]/)
  const s = await page.evaluate(async () => {
    const real = await new Promise(res => { const r = indexedDB.open('surgical-db', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('db-enc-v1'); g.onsuccess = () => { res(g.result); r.result.close() } } })
    return { seen: localStorage.getItem('surgdb-gd-token'), rawTok: localStorage['surgdb-gd-token'], rawResume: sessionStorage['surgdb-resume'], real,
      own: Object.keys(localStorage).filter(k => k.startsWith('surgdb-staging:')).length, dbs: (await indexedDB.databases()).map(d => d.name) }
  })
  expect(s.seen, 'test build cannot read the real token').toBeNull()
  expect(s.rawTok).toBe('REAL-TOKEN'); expect(s.rawResume).toBe('REAL-RESUME')
  expect(s.real, 'real database untouched').toBe('REAL')
  expect(s.dbs).toContain('surgical-db-staging')
  expect(errs).toEqual([])
})
