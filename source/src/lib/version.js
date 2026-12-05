/* global __APP_VERSION__, __APP_BUILD__ */
export const APP_VERSION = __APP_VERSION__, APP_BUILD = __APP_BUILD__
export const buildLabel = `v${APP_VERSION} · ${APP_BUILD.slice(0, 4)}-${APP_BUILD.slice(4, 6)}-${APP_BUILD.slice(6, 8)}`
// Is a newer build deployed? (only meaningful when served over http/https)
export async function checkUpdate() {
  if (!/^https?:$/.test(location.protocol)) return null
  try { const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) return null; const v = await r.json(); return v.build && v.build !== APP_BUILD ? v : null } catch { return null }
}
