import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import fs from 'node:fs'
const VERSION = '4.8'
const BUILD = new Date().toISOString().slice(0, 16).replace(/\D/g, '')
const SPLIT = process.env.SPLIT_OCR === '1' // web (https) build: OCR engine as separate files, loaded on first scan
const versionFile = () => ({ name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION, build: BUILD }) }) } })
const ocrFiles = () => ({ name: 'ocr-files', generateBundle() { if (!SPLIT) return; for (const f of ['worker.min.js.txt', 'core.js.txt', 'eng.b64.txt']) this.emitFile({ type: 'asset', fileName: `ocr/${f}`, source: fs.readFileSync(`src/ocr-assets/${f}`, 'utf8') }) } })
export default defineConfig({
  plugins: [react(), viteSingleFile(), versionFile(), ocrFiles()],
  define: { __APP_VERSION__: JSON.stringify(VERSION), __APP_BUILD__: JSON.stringify(BUILD), __SPLIT_OCR__: JSON.stringify(SPLIT) },
  build: { chunkSizeWarningLimit: 12000, outDir: SPLIT ? 'dist-web' : 'dist' },
})
