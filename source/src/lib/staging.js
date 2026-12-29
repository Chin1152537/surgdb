/* global __STAGING__ */
// Staging (test) build: lives on the same origin as the real app (chin1152537.github.io), so it must never touch
// the real app's storage. Everything it keeps in the browser is namespaced: IndexedDB name (see store.js) and every
// localStorage / sessionStorage key (patched here, before any other module runs). Imported first in main.jsx.
export const STAGING = typeof __STAGING__ !== 'undefined' && __STAGING__
export const NS = 'surgdb-staging:'
if (STAGING && typeof Storage !== 'undefined' && !Storage.prototype.__ns) {
  const P = Storage.prototype, g = P.getItem, s = P.setItem, r = P.removeItem
  P.getItem = function (k) { return g.call(this, NS + k) }
  P.setItem = function (k, v) { return s.call(this, NS + k, v) }
  P.removeItem = function (k) { return r.call(this, NS + k) }
  P.__ns = true
  const tag = () => {
    if (document.getElementById('staging-tag')) return
    const t = document.createElement('div'); t.id = 'staging-tag'
    t.textContent = 'ฉบับทดลอง (TEST) · ห้ามใส่ข้อมูลผู้ป่วยจริง'
    t.style.cssText = 'position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:9999;background:#f59e0b;color:#111;font:600 11px system-ui;padding:3px 10px;border-radius:999px;pointer-events:none;opacity:.92'
    document.body.appendChild(t); document.documentElement.style.borderTop = '4px solid #f59e0b'
  }
  if (document.body) tag(); else addEventListener('DOMContentLoaded', tag)
}
