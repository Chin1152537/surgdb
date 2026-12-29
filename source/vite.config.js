import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import fs from 'node:fs'
const VERSION = '4.10'
const BUILD = new Date().toISOString().slice(0, 16).replace(/\D/g, '')
const STAGING = process.env.STAGING === '1' // test build (surgdb-staging repo): separate storage, TEST labels
const SPLIT = process.env.SPLIT_OCR === '1' // web (https) build: OCR engine as separate files, loaded on first scan
const versionFile = () => ({ name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION, build: BUILD }) }) } })
const stagingFiles = () => ({ name: 'staging-files', apply: 'build', transformIndexHtml: h => (STAGING ? h.replace(/<title>([^<]*)<\/title>/, '<title>[TEST] $1</title>') : h),
  writeBundle(o) { if (!STAGING) return; const d = o.dir
    const m = JSON.parse(fs.readFileSync(`${d}/manifest.webmanifest`, 'utf8')); m.name = `[TEST] ${m.name}`; m.short_name = 'SurgDB TEST'; fs.writeFileSync(`${d}/manifest.webmanifest`, JSON.stringify(m, null, 2))
    fs.writeFileSync(`${d}/sw.js`, fs.readFileSync(`${d}/sw.js`, 'utf8').replace("'surgdb-", "'surgdb-staging-")) } })
const ocrFiles = () => ({ name: 'ocr-files', generateBundle() { if (!SPLIT) return; for (const f of ['worker.min.js.txt', 'core.js.txt', 'eng.b64.txt']) this.emitFile({ type: 'asset', fileName: `ocr/${f}`, source: fs.readFileSync(`src/ocr-assets/${f}`, 'utf8') }) } })
export default defineConfig({
  plugins: [react(), viteSingleFile(), versionFile(), ocrFiles(), stagingFiles()],
  define: { __APP_VERSION__: JSON.stringify(VERSION), __APP_BUILD__: JSON.stringify(BUILD), __SPLIT_OCR__: JSON.stringify(SPLIT), __STAGING__: JSON.stringify(STAGING) },
  build: { chunkSizeWarningLimit: 12000, outDir: SPLIT ? 'dist-web' : 'dist' },
})
