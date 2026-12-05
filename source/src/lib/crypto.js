// Encryption at rest — Web Crypto API (built into the browser, no network).
// Key: PBKDF2-HMAC-SHA256 (600,000 iterations, 16-byte random salt) → AES-256-GCM (12-byte random IV per save).
// AES-GCM is authenticated: a wrong passphrase or a tampered file fails to decrypt.
export const KDF_ITER = 600000
const te = new TextEncoder(), td = new TextDecoder()

export const b64 = u8 => { let s = ''; const a = new Uint8Array(u8); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s) }
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
export const randomBytes = n => crypto.getRandomValues(new Uint8Array(n))

export function cryptoAvailable() { return !!(globalThis.crypto && crypto.subtle) }

export async function deriveKey(passphrase, salt, iter = KDF_ITER) {
  const base = await crypto.subtle.importKey('raw', te.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

// Envelope stored in IndexedDB / written to backup files
export async function seal(key, salt, iter, obj) {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)))
  return { format: 'surgdb-encrypted', v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) }
}
export async function open(key, env) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct))
  return JSON.parse(td.decode(pt))
}
export const isSealed = x => !!(x && x.format === 'surgdb-encrypted' && x.ct && x.iv && (x.salt || x.keys))

export function passStrength(p) {
  let s = 0
  if (p.length >= 8) s++
  if (p.length >= 12) s++
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++
  if (/\d/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p)) s++
  return Math.min(4, s) // 0–4
}

// ── v2 envelope: random data key (DEK) wrapped twice — by passphrase and by recovery key ──
// Passphrase change / recovery only re-wrap the DEK; the data itself never needs re-encryption.
export const RK_ITER = 100000 // recovery key has ~160 bits of entropy → fewer KDF rounds suffice
const B32 = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0/O/1/I/L to avoid transcription errors (31 symbols)
export function newRecoveryKey() {
  const r = randomBytes(32); let s = ''
  for (let i = 0; i < 32; i++) s += B32[r[i] % 31]
  return s.match(/.{4}/g).join('-') // 8 groups × 4 = 32 symbols ≈ 158 bits
}
export const normRecoveryKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').match(/.{1,4}/g)?.join('-') || ''
export async function newDEK() { return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']) }
export async function wrapDEK(dek, secret, iter) {
  const salt = randomBytes(16), kek = await deriveKey(secret, salt, iter), iv = randomBytes(12)
  const raw = await crypto.subtle.exportKey('raw', dek)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, raw)
  return { salt: b64(salt), iter, iv: b64(iv), ct: b64(ct) }
}
export async function unwrapDEK(w, secret) {
  const kek = await deriveKey(secret, unb64(w.salt), w.iter)
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, kek, unb64(w.ct))
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt'])
}
export async function seal2(dek, keys, obj) {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dek, te.encode(JSON.stringify(obj)))
  return { format: 'surgdb-encrypted', v: 2, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', keys, iv: b64(iv), ct: b64(ct) }
}
export async function open2(dek, env) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, dek, unb64(env.ct))
  return JSON.parse(td.decode(pt))
}
// Open any envelope (v1 or v2) with a passphrase or a recovery key → { data, dek|null, via }
export async function openAny(env, secret) {
  if (env.v === 2) {
    if (env.keys?.pass) { try { const dek = await unwrapDEK(env.keys.pass, secret); return { data: await open2(dek, env), dek, via: 'pass' } } catch { } }
    if (env.keys?.recovery) { try { const dek = await unwrapDEK(env.keys.recovery, normRecoveryKey(secret)); return { data: await open2(dek, env), dek, via: 'recovery' } } catch { } }
    throw new Error('bad secret')
  }
  const key = await deriveKey(secret, unb64(env.salt), env.iter)
  return { data: await open(key, env), dek: null, via: 'v1' }
}
