// Telegram side of the poster. Talks only to the owner (TG_CHAT); everyone else is ignored.
import fs from 'node:fs'
const HOST = process.env.TG_HOST || 'https://api.telegram.org'
if (HOST !== 'https://api.telegram.org' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(HOST)) throw new Error('TG_HOST may only be Telegram or a local test server')
export const OWNER = () => String(process.env.TG_CHAT || '')
export async function tg(method, body = {}, file) {
  const token = process.env.TG_TOKEN
  if (!token) throw new Error('TG_TOKEN is not set')
  const opt = { method: 'POST', signal: AbortSignal.timeout(120000) }
  if (file) { opt.body = new FormData(); for (const [k, v] of Object.entries(body)) opt.body.set(k, String(v)); opt.body.set(file.field, new Blob([fs.readFileSync(file.path)]), file.name) }
  else { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body) }
  let j
  try { j = await (await fetch(`${HOST}/bot${token}/${method}`, opt)).json() } catch (e) { throw new Error(`Telegram could not be reached (${method}): ${e.name}`) } // never show the address: it contains the token
  if (!j.ok) throw new Error(`Telegram said no (${method}): ${j.description}`)
  return j.result
}
export const say = (text, extra = {}) => tg('sendMessage', { chat_id: OWNER(), text, ...extra })
