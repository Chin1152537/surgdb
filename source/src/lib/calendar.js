// Google Calendar → today's case list. Read-only; events are read only for today (and optionally a few days back),
// never ahead, because operations get rescheduled. Nothing is written back to the calendar.
import { api } from './gdrive'

const CAL = 'https://www.googleapis.com/calendar/v3'
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export async function fetchEvents({ daysBack = 0, calendarId = 'primary' } = {}) {
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - daysBack)
  const end = new Date(); end.setHours(23, 59, 59, 999)
  const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '100', fields: 'items(id,summary,description,start,status)' })
  const r = await api(`${CAL}/calendars/${encodeURIComponent(calendarId)}/events?${q}`)
  return ((await r.json()).items || []).filter(e => e.status !== 'cancelled')
}

const HN_RE = /\b([A-Z]{1,3}\s?\d{5,9}|\d{6,9})\b/
const TITLE_RE = /^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|Mr\.?|Mrs\.?|Ms\.?|Miss)\s*/

// "OR(10): 1. นาย ก ข C1234567 Dx Combined hemorrhoid (OP: Hemorrhoidectomy) 2. ..." → one item per numbered patient
export function parseEvent(ev, keywords = ['OR', 'Scope']) {
  const text = `${ev.summary || ''}`.replace(/\s+/g, ' ').trim()
  const kw = keywords.map(k => k.trim()).filter(Boolean)
  const head = kw.find(k => text.toUpperCase().startsWith(k.toUpperCase()))
  if (!head) return []
  const colon = text.indexOf(':')
  const prefix = colon > 0 ? text.slice(0, colon) : head
  const body = colon > 0 ? text.slice(colon + 1) : text.slice(head.length)
  const room = (prefix.match(/\(([^)]*)\)/) || [])[1] || prefix.slice(head.length).trim()
  const isScope = /scope/i.test(head)
  const date = (ev.start?.date || ev.start?.dateTime || '').slice(0, 10)
  const parts = body.split(/(?:^|\s)(\d{1,2})\.\s*/).filter(x => x !== undefined)
  // split gives ['', '1', 'text', '2', 'text'] or ['text'] when not numbered
  const items = []
  if (parts.length >= 3) { for (let i = 1; i < parts.length; i += 2) if (parts[i + 1]?.trim()) items.push({ order: +parts[i], seg: parts[i + 1].trim() }) }
  else if (body.trim()) items.push({ order: 1, seg: body.trim() })
  return items.map(({ order, seg }) => {
    const hnM = seg.match(HN_RE)
    const hn = hnM ? hnM[1].replace(/\s/g, '') : ''
    let name = hnM ? seg.slice(0, hnM.index).trim() : ''
    let rest = hnM ? seg.slice(hnM.index + hnM[0].length).trim() : seg
    let op = ''
    const opM = rest.match(/\(\s*(?:OP|Operation|Op)\s*[:：]?\s*([^)]+)\)/i) || rest.match(/\(([^)]+)\)\s*$/)
    if (opM) { op = opM[1].trim(); rest = (rest.slice(0, opM.index) + rest.slice(opM.index + opM[0].length)).trim() }
    let dx = rest.replace(/^Dx\s*[:：]?\s*/i, '').trim()
    let anesthesia = ''
    if (isScope) {
      if (/under\s*LA\b/i.test(seg)) anesthesia = 'Local'
      const t = (seg.match(/\b(E\s*\+\s*C|EGD\s*\+\s*colonoscopy|E|C|EGD|Colonoscopy|ERCP|EUS)\b/i) || [])[1] || ''
      const map = { 'E+C': 'EGD + Colonoscopy', E: 'EGD', C: 'Colonoscopy' }
      if (!op && t) op = map[t.replace(/\s/g, '').toUpperCase()] || t
      dx = dx.replace(/\bunder\s*LA\b/i, '').replace(/\s+(E\s*\+\s*C|E|C|EGD|Colonoscopy|ERCP|EUS)\s*$/i, '').trim()
    }
    const ttl = (name.match(TITLE_RE) || [])[1] || ''
    const sex = /^(นาย|เด็กชาย|ด\.ช\.|Mr)/i.test(ttl) ? 'Male' : ttl ? 'Female' : ''
    name = name.replace(TITLE_RE, '').trim()
    return { key: `${ev.id}#${order}`, eventId: ev.id, date, room, kind: isScope ? 'Scope' : head.toUpperCase(), order, name, hn, sex, dx, op, anesthesia, raw: seg }
  })
}

export function todaysCases(events, keywords) { return events.flatMap(e => parseEvent(e, keywords)) }

// synthetic events (for trying the feature without connecting a calendar)
export function demoEvents() {
  const d = ymd(new Date())
  return [
    { id: 'demo-or', summary: 'OR(10): 1. นาย สมมติ ทดสอบ C1000001 Dx Combined hemorrhoid (OP: Hemorrhoidectomy) 2. นาง ตัวอย่าง ใจดี C1000002 Dx: Gallbladder polyp (OP: Laparoscopic cholecystectomy)', start: { dateTime: `${d}T09:00:00+07:00` } },
    { id: 'demo-scope', summary: 'Scope(PRM): 1. นาง ทดลอง ระบบ C1000003 Dyspepsia E+C under LA 2. นาย ตัวอย่าง สอง C1000004 Anemia (EGD)', start: { dateTime: `${d}T13:00:00+07:00` } },
    { id: 'demo-other', summary: 'Teaching round', start: { dateTime: `${d}T08:00:00+07:00` } },
  ]
}
