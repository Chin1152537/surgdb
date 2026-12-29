// SurgDB smoke test — runs against the production web build (dist-web) on every push.
// Goal: catch white screens / crashes before they are deployed. Synthetic data only.
import { test, expect } from '@playwright/test'

const DBN = process.env.STAGING === '1' ? 'surgical-db-staging' : 'surgical-db' // test build keeps its own database
const PASS = 'CI-test passphrase 2026'
const ROUTES = ['dashboard', 'registry', 'new', 'quick', 'analytics', 'oncology', 'scan', 'competency', 'export', 'settings', 'settings/fields', 'settings/sync', 'classic']
const CRASH = 'text=หน้านี้เกิดข้อผิดพลาด' // ErrorBoundary screen

// Collect anything that would mean "something broke"
function watch(page) {
  const errs = []
  page.on('pageerror', e => errs.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/i.test(m.text())) errs.push(`console: ${m.text()}`) })
  page.on('dialog', d => d.accept()) // confirm() prompts (log out etc.)
  return errs
}

async function signUp(page, start /* 'demo' | 'empty' */) {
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

async function sweepRoutes(page, errs) {
  for (const r of ROUTES) {
    await test.step(`open #${r}`, async () => {
      await page.evaluate(h => { location.hash = h }, r)
      await page.waitForTimeout(700)
      await expect(page.locator('main'), `#${r} rendered`).toBeVisible()
      await expect(page.locator(CRASH), `#${r} crashed`).toHaveCount(0)
      expect(errs, `errors on #${r}`).toEqual([])
    })
  }
}

test('desktop: sign up → every page → save case → export → log out → unlock', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  const errs = watch(page)
  await signUp(page, 'demo')
  await sweepRoutes(page, errs)

  await test.step('full form: save a case', async () => {
    await page.evaluate(() => { location.hash = 'new' }); await page.waitForTimeout(500)
    await page.locator('label:has-text("HN") input').first().fill('CI-0001')
    await page.locator('label:has-text("Sex") select').first().selectOption('Female')
    await page.locator('label:has-text("Diagnosis") input').first().fill('Acute calculous cholecystitis')
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    const opName = page.locator('label:has-text("Operation name") input').first()
    await opName.fill('Laparoscopic cholecystectomy'); await opName.blur()
    await page.getByRole('button', { name: /เฉพาะหัตถการ/ }).first().click() // module step
    await expect(page.locator(CRASH)).toHaveCount(0)
    await page.getByRole('button', { name: 'บันทึก', exact: true }).last().click()
    await expect(page, 'saving goes to the registry').toHaveURL(/#registry/)
    expect(errs).toEqual([])
  })

  const findCase = async () => {
    await page.evaluate(() => { location.hash = 'registry' }); await page.waitForTimeout(500)
    await page.getByPlaceholder(/^ค้นหา HN/).fill('CI-0001')
    await expect(page.locator('main')).toContainText('CI-0001')
  }
  await test.step('case appears in registry', findCase)

  await test.step('delete shows case details, then Undo brings it back', async () => {
    await page.locator('tr:has-text("CI-0001") button:has(svg.lucide-trash-2)').first().click()
    await expect(page.locator('div.border-rose-200:has-text("เคสที่จะลบ")')).toContainText('CI-0001')
    await page.getByRole('button', { name: 'ลบเคสนี้' }).click()
    await expect(page.getByRole('status')).toContainText('ลบแล้ว')
    await expect(page.locator('main tbody')).not.toContainText('CI-0001')
    await page.getByRole('button', { name: 'เลิกทำ' }).click()
    await expect(page.locator('main tbody')).toContainText('CI-0001')
    expect(errs).toEqual([])
  })

  await test.step('export Excel', async () => {
    await page.evaluate(() => { location.hash = 'export' }); await page.waitForTimeout(500)
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('button:has-text("Excel (.xlsx)")').first().click()])
    expect(dl.suggestedFilename()).toMatch(/\.xlsx$/)
  })

  await test.step('log out → unlock → data still there (encrypted round-trip)', async () => {
    await page.getByRole('button', { name: /ออกจากระบบ \(Log out\)/ }).click()
    const pw = page.getByPlaceholder('รหัสผ่าน', { exact: true })
    await expect(pw).toBeVisible()
    await page.reload()
    await pw.fill(PASS); await pw.press('Enter')
    await expect(page.locator('main')).toBeVisible({ timeout: 30_000 })
    await findCase()
  })
  expect(errs).toEqual([])
})

test('iPhone: sign up empty → quick entry with module → every page', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('iphone'))
  const errs = watch(page)
  await signUp(page, 'empty')

  await test.step('quick entry (FAB) with a module procedure', async () => {
    await page.getByRole('button', { name: 'บันทึกด่วน' }).click()
    await page.getByPlaceholder('เช่น 1234567').fill('CI-0002')
    await page.locator('input[type=number]').first().fill('34')
    await page.getByRole('button', { name: 'ชาย', exact: true }).click()
    const q = page.getByPlaceholder('ค้นหา หรือพิมพ์ชื่อใหม่')
    await q.fill('Laparoscopic appendectomy'); await q.press('Enter') // appendectomy module = v4.5 white-screen path
    await expect(page.locator(CRASH)).toHaveCount(0)
    await page.locator('button.btn-primary:has-text("บันทึก")').last().click()
    await expect(page.locator('main')).toContainText('CI-0002')
    expect(errs).toEqual([])
  })

  await sweepRoutes(page, errs)
})

test('boot: app shell + version.json + service worker file are served', async ({ page, request }, info) => {
  test.skip(!info.project.name.endsWith('desktop'))
  for (const f of ['version.json', 'sw.js', 'manifest.webmanifest']) {
    const r = await request.get(f); expect(r.ok(), f).toBeTruthy()
  }
  const errs = watch(page)
  await page.goto('/')
  await expect(page.getByRole('button', { name: /สมัครใช้งานใหม่/ })).toBeVisible()
  expect(await page.evaluate(() => window.__surgdbBooted)).toBe(true)
  expect(errs).toEqual([])
})

test('iPhone: Drive sync expired → visible reconnect banner (no sidebar on phones)', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('iphone'))
  const errs = watch(page)
  await signUp(page, 'empty')
  // simulate a device that had Drive sync on, but whose Google token has expired
  await page.evaluate(DBN => new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1)
    r.onsuccess = () => {
      const st = r.result.transaction('kv', 'readwrite').objectStore('kv'), g = st.get('device')
      g.onsuccess = () => { const d = g.result; d.gdrive = { ...(d.gdrive || {}), enabled: true, email: 'ci@example.com' }; st.put(d, 'device').onsuccess = res }
      g.onerror = rej
    }
  }), DBN)
  await page.reload()
  const pw = page.getByPlaceholder('รหัสผ่าน', { exact: true })
  await pw.fill(PASS); await pw.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Google Drive sync หยุดอยู่')
  await expect(page.getByRole('button', { name: 'เชื่อมต่อใหม่' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'สถานะ Google Drive sync' })).toBeVisible()
  expect(errs).toEqual([])
})
