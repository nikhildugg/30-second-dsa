// Telegram side of the poster. Talks only to the owner (TG_CHAT); everyone else is ignored.
import fs from 'node:fs'
import net from 'node:net'
net.setDefaultAutoSelectFamilyAttemptTimeout(8000) // the default, 250 ms, is too short for some servers

/** fetch that tries again when the connection could not even be opened, so nothing is ever sent twice. */
export async function reach(url, opt = {}, ms = 60000) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, { ...opt, signal: AbortSignal.timeout(ms) }) } catch (e) {
      const code = e.cause?.code || e.cause?.errors?.[0]?.code || e.name, notSent = ['ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNREFUSED', 'EAI_AGAIN', 'ENOTFOUND', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)
      if (i >= 4 || !(notSent || (opt.method || 'GET') === 'GET')) throw new Error('no connection, ' + code) // never show the address: it can contain a key
      await new Promise(r => setTimeout(r, i * Number(process.env.RETRY_MS || 3000)))
    }
  }
}
const HOST = process.env.TG_HOST || 'https://api.telegram.org'
if (HOST !== 'https://api.telegram.org' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(HOST)) throw new Error('TG_HOST may only be Telegram or a local test server')
export const OWNER = () => String(process.env.TG_CHAT || '').trim()
export async function tg(method, body = {}, file) {
  const token = process.env.TG_TOKEN?.trim()
  if (!token) throw new Error('TG_TOKEN is not set')
  const opt = { method: 'POST' }
  if (file) { opt.body = new FormData(); for (const [k, v] of Object.entries(body)) opt.body.set(k, String(v)); opt.body.set(file.field, new Blob([fs.readFileSync(file.path)]), file.name) }
  else { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body) }
  if (!/^\d+:[\w-]+$/.test(token)) throw new Error('TG_TOKEN does not look right. Copy the whole token from BotFather, like 123456:ABC..., with nothing else.')
  if (method === 'getUpdates' || method === 'getMe') { opt.method = 'GET'; delete opt.body; delete opt.headers; method += '?' + new URLSearchParams(Object.entries(body).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v])) }
  let j
  try { j = await (await reach(`${HOST}/bot${token}/${method}`, opt, 120000)).json() } catch (e) { throw new Error(`Telegram could not be reached (${method.split('?')[0]}): ${e.message}`) }
  if (!j.ok) throw new Error(`Telegram said no (${method.split('?')[0]}): ${j.description}`)
  return j.result
}
export const say = (text, extra = {}) => tg('sendMessage', { chat_id: OWNER(), text, ...extra })
