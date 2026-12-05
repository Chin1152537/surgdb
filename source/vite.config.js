import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
const VERSION = '4.5'
const BUILD = new Date().toISOString().slice(0, 16).replace(/\D/g, '')
const versionFile = () => ({ name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION, build: BUILD }) }) } })
export default defineConfig({
  plugins: [react(), viteSingleFile(), versionFile()],
  define: { __APP_VERSION__: JSON.stringify(VERSION), __APP_BUILD__: JSON.stringify(BUILD) },
  build: { chunkSizeWarningLimit: 5000 },
})
