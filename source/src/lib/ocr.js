// Fully offline OCR: Tesseract worker + WASM core + English model are embedded in this file.
// Nothing is fetched from the network — the worker's fetch() is replaced by a shim that only
// serves the embedded language model and refuses everything else. The page CSP also blocks network.
// Web (https) build: the 8 MB OCR engine lives in ./ocr/*.txt next to index.html and is loaded only when a
// scan starts (then cached offline by the service worker). Single-file build (file://): embedded as before.
import { createWorker } from 'tesseract.js'
/* global __SPLIT_OCR__ */
let assets = null
async function loadAssets() {
  if (assets) return assets
  if (__SPLIT_OCR__) {
    const get = async f => { const r = await fetch(`./ocr/${f}`); if (!r.ok) throw new Error(`โหลดชุด OCR ไม่สำเร็จ (${r.status}) — ต้องต่อ internet ครั้งแรกที่ใช้ scan`); return r.text() }
    const [workerSrc, coreSrc, engB64] = await Promise.all([get('worker.min.js.txt'), get('core.js.txt'), get('eng.b64.txt')])
    assets = { workerSrc, coreSrc, engB64 }
  } else {
    const [w, c, e] = await Promise.all([import('../ocr-assets/worker.min.js.txt?raw'), import('../ocr-assets/core.js.txt?raw'), import('../ocr-assets/eng.b64.txt?raw')])
    assets = { workerSrc: w.default, coreSrc: c.default, engB64: e.default }
  }
  return assets
}

let workerPromise = null
let progressCb = () => {}

function buildWorkerURL({ workerSrc, coreSrc, engB64 }) {
  const shim = `
    const __B64 = ${JSON.stringify(engB64.trim())};
    let __TD = null;
    const __get = () => { if (!__TD) { const s = atob(__B64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); __TD = u } return __TD };
    self.fetch = async (url) => {
      if (String(url).includes('eng.traineddata')) return new Response(__get(), { status: 200 });
      throw new Error('Network access is disabled (offline OCR): ' + url);
    };
  `
  // core (WASM embedded) is concatenated into the same worker blob — file:// pages have an opaque origin,
  // so a worker cannot importScripts() a second blob URL. TesseractCore becomes a worker global and is reused.
  return URL.createObjectURL(new Blob([shim, '\n', coreSrc, '\n;self.TesseractCore = typeof TesseractCore !== "undefined" ? TesseractCore : self.TesseractCore;\n', workerSrc], { type: 'application/javascript' }))
}

export function hasSIMD() {
  try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])) } catch { return false }
}

export async function getOCR(onProgress) {
  if (onProgress) progressCb = onProgress
  if (!workerPromise) {
    const a = await loadAssets()
    workerPromise = createWorker('eng', 1, {
      workerPath: buildWorkerURL(a),
      workerBlobURL: false,
      corePath: 'embedded-core.js',
      langPath: 'https://offline.invalid',
      cacheMethod: 'none',
      logger: m => progressCb(m),
    }).catch(e => { workerPromise = null; throw e })
  }
  return workerPromise
}

// Light preprocessing: rotate, scale long side to ~2200 px, grayscale + contrast stretch
export async function prepareImage(file, rotate = 0, crop = null) {
  const url = URL.createObjectURL(file)
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
  const sx = crop ? crop.x * img.width : 0, sy = crop ? crop.y * img.height : 0, sw = crop ? crop.w * img.width : img.width, sh = crop ? crop.h * img.height : img.height
  const scale = Math.min(2.5, 2200 / Math.max(sw, sh))
  const w = Math.round(sw * scale), h = Math.round(sh * scale)
  const c = document.createElement('canvas')
  const rot = ((rotate % 360) + 360) % 360
  c.width = rot % 180 ? h : w; c.height = rot % 180 ? w : h
  const ctx = c.getContext('2d')
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate((rot * Math.PI) / 180); ctx.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h)
  const d = ctx.getImageData(0, 0, c.width, c.height), p = d.data
  let lo = 255, hi = 0
  const g = new Uint8ClampedArray(p.length / 4)
  for (let i = 0, j = 0; i < p.length; i += 4, j++) { const v = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; g[j] = v; if (v < lo) lo = v; if (v > hi) hi = v }
  const span = Math.max(1, hi - lo)
  for (let i = 0, j = 0; i < p.length; i += 4, j++) { const v = ((g[j] - lo) * 255) / span; p[i] = p[i + 1] = p[i + 2] = v }
  ctx.putImageData(d, 0, 0)
  URL.revokeObjectURL(url)
  return c
}

export async function recognize(canvas, onProgress) {
  const w = await getOCR(onProgress)
  const { data } = await w.recognize(canvas)
  return { text: data.text, confidence: data.confidence }
}
