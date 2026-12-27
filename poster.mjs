// Shows you each Reel on Telegram, and posts it to Instagram only if you approved it.
//   node poster.mjs preview   lists the queue. Sends nothing.
//   node poster.mjs tick      does whatever is due now. GitHub runs this every half hour.
//   node poster.mjs stay      the same, but it stays awake before 12:45 PM and before 7 PM until it has posted
//   node poster.mjs hello     tells people who messaged the bot their own Telegram ID (used once, for setup)
// API reference: developers.facebook.com/docs/instagram-platform/content-publishing and core.telegram.org/bots/api
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { tg, say, OWNER, reach } from './tg.mjs'

const DIR = process.env.POSTER_DIR || import.meta.dirname
const HOST = process.env.IG_HOST || 'https://graph.facebook.com'
const V = 'v27.0', HOUR = 3600e3, POST_AT = 19, WAIT_FROM = 14
const PAGE = process.env.IG_USER || '30_second_dsa' // the only account this program may post to
// From this day there are two Reels a day. A slot is named by its day: "2026-12-28-lunch" is 12:45 PM, "2026-12-28" is 7 PM.
const TWICE_FROM = process.env.TWICE_FROM || '2026-12-27', LUNCH = 12 * 60 + 45, LUNCH_WAIT = 7.5 * 60, LUNCH_LAST = 16 * 60
const POLL = Number(process.env.POLL_MS || 60000)
if (HOST !== 'https://graph.facebook.com' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(HOST)) throw new Error('IG_HOST may only be Instagram or a local test server')

// Time in India. FAKE_NOW is only for the tests, which run against a local server.
const START = Date.now(), now = () => HOST.startsWith('http://127') && process.env.FAKE_NOW ? Date.parse(process.env.FAKE_NOW) + Date.now() - START : Date.now()
const india = (ms = now()) => new Date(ms + 5.5 * HOUR)
const day = (ms = now()) => india(ms).toISOString().slice(0, 10)
const nice = d => new Date(d + 'T00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })

const read = (f, d) => fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d
const save = s => fs.writeFileSync(path.join(DIR, 'state.json'), JSON.stringify(s, null, 1) + '\n')
/** Prints a line that GitHub also shows on the page of the run. */
const note = s => console.log((process.env.GITHUB_ACTIONS ? '::notice title=Poster::' : '') + s)
/** When a slot posts, in minutes after midnight. state.hours can hold a different hour for one slot, like {"2026-12-26": 21}. */
const postAt = (state, k = day()) => state.hours?.[k] !== undefined ? state.hours[k] * 60 : isLunch(k) ? LUNCH : POST_AT * 60
const isLunch = k => k.endsWith('-lunch'), dayOf = k => k.slice(0, 10), minutes = (t = india()) => t.getUTCHours() * 60 + t.getUTCMinutes()
const twice = d => d >= TWICE_FROM, slotsOf = d => twice(d) ? [d + '-lunch', d] : [d]
const clock = m => { const h = Math.floor(m / 60); return `${(h + 11) % 12 + 1}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}` }
const same = s => (s || '').replace(/\s+/g, ' ').trim()
const wait = ms => new Promise(r => setTimeout(r, ms))
// Fingerprint of exactly what you see in Telegram. If anything changes after you approve, you are asked again.
const print = q => { const h = crypto.createHash('sha256'); for (const f of [q.video, q.cover]) h.update(fs.readFileSync(path.join(DIR, f))); return h.update(q.caption + '\0' + q.comment).digest('hex').slice(0, 16) }

export function problems(queue) {
  const bad = [], ids = new Set()
  for (const q of queue) {
    if (ids.has(q.id)) bad.push(`${q.id}: listed twice`)
    ids.add(q.id)
    if (!q.caption || q.caption.length > 2200) bad.push(`${q.id}: caption is empty or over 2200 characters`)
    if ((q.caption?.match(/#\w+/g) || []).length > 30) bad.push(`${q.id}: more than 30 hashtags`)
    if (/^PIN:/m.test(q.caption || '')) bad.push(`${q.id}: the answer is inside the caption`)
    for (const f of [q.video, q.cover]) if (!f || !fs.existsSync(path.join(DIR, f))) bad.push(`${q.id}: file missing: ${f}`)
  }
  return bad
}

async function call(method, where, body) {
  const token = process.env.IG_TOKEN?.trim()
  if (!token) throw new Error('IG_TOKEN is not set')
  const r = await reach(`${HOST}/${V}/${where}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error(`Instagram said no (${r.status}): ${j.error?.message || 'no details'}`.replaceAll(token, '***'))
  return j
}
let page
// Instagram API with Unified Login: the key can reach the accounts you picked while making it.
const me = async () => {
  if (page) return page
  const all = (await call('GET', 'me/assigned_instagram_accounts?fields=id,username')).data || [], a = all.find(x => x.username === PAGE)
  if (!a) throw new Error(`This Instagram key is not for @${PAGE}. It can reach: ${all.map(x => '@' + x.username).join(', ') || 'no account'}`)
  return page = { user_id: a.id, username: a.username }
}
/** Shows on the run's page whether the Instagram key works. Posts nothing. */
async function checkKey(state) {
  const token = process.env.IG_TOKEN?.trim()
  if (!token) return note('Setup step 3: Instagram is not connected yet. IG_TOKEN is missing.')
  try { note(`Instagram is connected: @${(await me()).username}. Posting is ${process.env.POSTING_ON === 'yes' ? 'ON' : 'OFF'}.`) } catch (e) { return note('Instagram is not connected: ' + e.message.replace(/\n/g, ' | ')) }
  let end; try { end = (await call('GET', 'debug_token?input_token=' + encodeURIComponent(token))).data?.expires_at } catch { return console.log('Could not read when the key ends.') }
  if (!end) return console.log(end === 0 ? 'The key does not end.' : 'Could not read when the key ends.')
  const left = Math.floor((end * 1000 - now()) / (24 * HOUR)); note(`The Instagram key ends in ${left} day(s).`)
  if (left <= 7 && state.keyTold !== day()) { await say(`🔑 The Instagram key ends in ${left} day(s). Make a new one in the Meta app and save it in GitHub as IG_TOKEN.`); state.keyTold = day(); save(state) }
}
const recent = async () => (await call('GET', `${(await me()).user_id}/media?fields=id,caption,timestamp&limit=50`)).data || []

/** Reads your taps and messages. Only the owner counts. */
async function collect(state) {
  const updates = await tg('getUpdates', { offset: (state.offset || 0) + 1, timeout: 0, allowed_updates: ['message', 'callback_query'] })
  for (const u of updates) {
    state.offset = u.update_id
    const from = String((u.callback_query || u.message)?.from?.id || '')
    if (!OWNER() || from !== OWNER()) continue
    if (u.callback_query) {
      const [act, d, mark] = (u.callback_query.data || '').split(':'), slot = state.slots[d], live = slot && slot.print === mark && slot.status !== 'posted'
      await tg('answerCallbackQuery', { callback_query_id: u.callback_query.id }).catch(() => {}) // Telegram forgets old taps, which is fine
      if (!live) { await say('That button is from an older message, so nothing changed.'); continue }
      if (act === 'yes' && slot.status === 'approved') continue // tapped twice
      if (act === 'yes') { slot.status = 'approved'; save(state); await say(`✅ Approved. It will be posted ${nice(dayOf(d))} at about ${clock(postAt(state, d))}.\nChanged your mind? Tap ❌ Reject on the same message before then.`) }
      if (act === 'no') { state.rejected[slot.id] = { at: new Date(now()).toISOString() }; state.lastRejected = slot.id; delete state.slots[d]; save(state); await say('❌ Rejected. It will not be posted.\nReply here with what is wrong, and I will send the next Reel.') }
    } else {
      const text = (u.message.text || '').trim()
      if (text === '/stop') { state.paused = true; await say('⏸ Stopped. Nothing will be posted until you send /go') }
      else if (text === '/go') { state.paused = false; await say('▶️ Posting is on again.') }
      else if (text === '/status' || text === '/start') state.wantStatus = true
      else if (text && !text.startsWith('/') && state.lastRejected) { state.rejected[state.lastRejected].reason = text.slice(0, 500); delete state.lastRejected; await say('📝 Noted, thanks.') }
    }
    save(state)
  }
  save(state)
}

const waiting = (queue, state) => queue.filter(q => !state.posted[q.id] && !state.rejected[q.id])

async function ask(queue, state, d) {
  // Reels you already posted by hand are recognised by their caption.
  try { const m = await recent(); for (const q of waiting(queue, state)) { const old = m.find(x => same(x.caption) === same(q.caption)); if (old) state.posted[q.id] = { media: old.id, at: old.timestamp } } } catch (e) { console.log('Could not check the page: ' + e.message) }
  const item = waiting(queue, state).find(q => !Object.values(state.slots).some(x => x.id === q.id))
  if (!item && Object.values(state.slots).some(x => x.status !== 'posted')) return save(state) // the last one is already with you
  if (!item) { if (state.emptyTold !== queue.length) { await say('📭 No Reels are waiting. Ask Claude for a new batch.'); state.emptyTold = queue.length } return save(state) }
  const mark = print(item), chat_id = OWNER()
  await tg('sendPhoto', { chat_id, caption: 'Cover' }, { field: 'photo', path: path.join(DIR, item.cover), name: 'cover.jpg' })
  await tg('sendVideo', { chat_id, caption: `Reel for ${nice(dayOf(d))}, ${clock(postAt(state, d))}`, width: 1080, height: 1920, supports_streaming: true }, { field: 'video', path: path.join(DIR, item.video), name: item.id + '.mp4' })
  await say(`CAPTION\n${item.caption}\n\nANSWER COMMENT\n${item.comment || '(none)'}\n\nPost this ${nice(dayOf(d))} at about ${clock(postAt(state, d))}?\n\nTap once. If I do not answer right away, your tap is saved and I will confirm it later.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Approve', callback_data: `yes:${d}:${mark}` }, { text: '❌ Reject', callback_data: `no:${d}:${mark}` }]] } })
  state.slots[d] = { id: item.id, print: mark, status: 'waiting' }; save(state)
}

async function publish(item, state) {
  const { user_id, username } = await me()
  const done = (media, at) => { state.posted[item.id] = { media, at }; save(state); return username }
  const find = async () => (await recent()).find(m => same(m.caption) === same(item.caption))
  const old = await find() // posted by hand, or the last run stopped halfway
  if (old) return done(old.id, old.timestamp)
  const base = process.env.MEDIA_BASE_URL?.replace(/\/$/, '')
  if (!base) throw new Error('MEDIA_BASE_URL is not set')
  const [video_url, cover_url] = [item.video, item.cover].map(f => `${base}/${f}`)
  for (const u of [video_url, cover_url]) { const r = await reach(u, { method: 'HEAD' }); if (!r.ok) throw new Error(`Instagram would not be able to open ${u} (${r.status})`) }
  const box = await call('POST', `${user_id}/media`, { media_type: 'REELS', video_url, cover_url, caption: item.caption, share_to_feed: true, is_ai_generated: true })
  let status
  for (let i = 0; i < 6 && status !== 'FINISHED'; i++) {
    await wait(i ? POLL : POLL / 2)
    status = (await call('GET', `${box.id}?fields=status_code`)).status_code
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`Instagram could not process the video (${status})`)
  }
  if (status !== 'FINISHED') throw new Error('Instagram is still processing the video. Nothing was posted.')
  try { return done((await call('POST', `${user_id}/media_publish`, { creation_id: box.id })).id, new Date(now()).toISOString()) }
  catch (e) { await wait(POLL / 2); const m = await find(); if (!m) throw e; return done(m.id, m.timestamp) } // it may have gone through anyway
}

async function comments(queue, state) {
  for (const item of queue) {
    const p = state.posted[item.id]
    if (!p || p.comment || !item.comment || now() - Date.parse(p.at) < 3 * HOUR) continue
    const there = (await call('GET', `${p.media}/comments?fields=id,text&limit=50`)).data?.find(c => same(c.text) === same(item.comment))
    p.comment = there?.id || (await call('POST', `${p.media}/comments`, { message: item.comment })).id; save(state)
    await say(`💬 The answer is now a comment on "${item.caption.split('\n')[0]}"\nOpen Instagram, hold the comment and pin it.`)
  }
}

async function report(queue, state) {
  const rows = []
  for (const item of queue.filter(q => state.posted[q.id]).slice(-10)) {
    try {
      const r = (await call('GET', `${state.posted[item.id].media}/insights?metric=views,likes,comments,saved,shares`)).data || [], n = k => r.find(x => x.name === k)?.values?.[0]?.value ?? '?'
      rows.push({ v: Number(n('views')) || 0, t: `${item.caption.split('\n')[0].slice(0, 60)}\n   👁 ${n('views')}  ❤️ ${n('likes')}  💬 ${n('comments')}  🔖 ${n('saved')}  ↗️ ${n('shares')}` })
    } catch (e) { console.log(`No numbers for ${item.id}: ${e.message}`) }
  }
  if (rows.length) await say('📊 Weekly report, most viewed first\n\n' + rows.sort((a, b) => b.v - a.v).map(r => r.t).join('\n\n'))
}

/** Tells you about a problem once a day instead of every half hour. */
async function alert(state, key, e) {
  console.log(`${key}: ${e.message}`); state.alerts ??= {}
  if (state.alerts[key] === day()) return
  await say(`⚠️ ${key}\n${e.message}\nI will keep trying. If this repeats, send this message to Claude.`); state.alerts[key] = day(); save(state)
}
const attempt = async (state, key, fn) => { try { await fn() } catch (e) { await alert(state, key, e) } }

async function tick() {
  const queue = read('queue.json', []), state = { posted: {}, slots: {}, rejected: {}, ...read('state.json', {}) }
  if (!process.env.TG_TOKEN) return note('Setup step 1: the secret TG_TOKEN is missing. Add the token from BotFather.')
  if (!OWNER()) return hello()
  if (!/^\d+$/.test(OWNER())) throw new Error('TG_CHAT must be only the number the bot sent you.')
  await collect(state)
  await checkKey(state)
  const bad = problems(queue); if (bad.length) return alert(state, 'The queue has a problem', new Error(bad.join('\n')))
  const h = india().getUTCHours(), m = minutes(), today = day(), tomorrow = day(now() + 24 * HOUR), postedToday = () => Object.values(state.posted).some(p => day(Date.parse(p.at)) === today)
  // With two a day, the evening Reel only waits if another one went out in the last 2 hours.
  const tooSoon = () => twice(today) ? Object.values(state.posted).some(p => now() - Date.parse(p.at) < 2 * HOUR) : postedToday()
  for (const d of Object.keys(state.slots)) if (dayOf(d) < today) {
    if (state.slots[d].status !== 'posted') await say(`⏭ Nothing was posted ${nice(dayOf(d))} at ${clock(postAt(state, d))}${state.slots[d].status === 'approved' ? ', although you approved it. GitHub did not run in time, or Instagram had a problem' : ', because you had not approved it'}. The Reel is kept, and I will ask you again.`)
    delete state.slots[d]; save(state)
  }

  // A Reel that changed after you saw it is taken back, and you are asked about the new version below.
  for (const [d, x] of Object.entries(state.slots)) {
    const item = queue.find(q => q.id === x.id)
    if (x.status !== 'posted' && item && print(item) !== x.print && !(dayOf(d) === today && m >= postAt(state, d))) { delete state.slots[d]; save(state); await say('🔄 This Reel was changed. Please ignore the older message. The new version is coming now.') }
  }

  for (const k of slotsOf(today)) {
    const slot = state.slots[k], time = clock(postAt(state, k)), drop = () => { delete state.slots[k]; save(state) }
    if (!slot || slot.status === 'posted') continue
    if (m >= postAt(state, k)) {
      const item = queue.find(q => q.id === slot.id)
      const why = slot.status !== 'approved' ? 'you had not approved it' : state.paused ? 'posting is stopped (/go starts it again)' : process.env.POSTING_ON !== 'yes' ? 'posting is switched off in GitHub' : !item || print(item) !== slot.print ? 'the Reel changed after you approved it' : isLunch(k) && m >= LUNCH_LAST ? 'it was too late for the lunch Reel (GitHub did not run in time, or Instagram had a problem)' : ''
      if (why) { await say(`⏭ Nothing was posted at ${time}, because ${why}. The Reel is kept.`); drop() }
      else if (tooSoon() && !state.posted[item.id]) { drop(); await say('⏭ Something from the queue was already posted today, so I kept this one for later.') }
      else await attempt(state, 'The Reel could not be posted', async () => { const name = await publish(item, state); slot.status = 'posted'; save(state); await say(`🎉 Posted to @${name}\nhttps://www.instagram.com/${name}/`) })
    } else if (slot.status === 'waiting' && !slot.reminded && m >= postAt(state, k) - (isLunch(k) ? 2 : 6) * 60) { await say(`⏰ Today's ${time} Reel is still waiting for you. Scroll up and tap Approve or Reject before ${time}, or nothing will be posted then.`); slot.reminded = true; save(state) }
  }
  await attempt(state, 'The answer comment could not be added', () => comments(queue, state))

  // An empty slot later today is filled now. From 7 PM, all of tomorrow's Reels are sent together.
  const open = [...slotsOf(today).filter(k => m < postAt(state, k) && (twice(today) || !postedToday())), ...(m >= postAt(state) ? slotsOf(tomorrow) : [])]
  if (h >= 8 && state.hold !== today) for (const k of open) if (!state.slots[k]) await attempt(state, 'The next Reel could not be sent to you', () => ask(queue, state, k))

  const left = waiting(queue, state).length
  if (left <= (twice(today) ? 4 : 3) && left > 0 && state.lowTold !== queue.length) { await say(`🔋 Only ${left} Reel${left > 1 ? 's' : ''} left, including the one waiting for you. Ask Claude for a new batch.`); state.lowTold = queue.length; save(state) }
  if (india().getUTCDay() === 0 && h >= 11 && state.reported !== today) { state.reported = today; save(state); await attempt(state, 'The weekly report failed', () => report(queue, state)) }
  note(`Working. ${left} Reel(s) left.`)
  if (state.wantStatus) { delete state.wantStatus; save(state); await say(`${state.paused ? '⏸ Posting is stopped' : process.env.POSTING_ON === 'yes' ? '▶️ Posting is on' : '⏸ Posting is switched off in GitHub'}\nPosted: ${Object.keys(state.posted).length}\nLeft: ${left}\nRejected: ${Object.keys(state.rejected).length}\n\n/stop stops posting, /go starts it again`) }
}

async function hello() {
  const seen = new Set(), bot = await tg('getMe'), updates = await tg('getUpdates', { timeout: 0 })
  for (const u of updates) { const m = u.message; if (m?.chat?.type !== 'private' || seen.has(m.chat.id)) continue; seen.add(m.chat.id); await tg('sendMessage', { chat_id: m.chat.id, text: `Your Telegram ID is ${m.chat.id}\n\nSave this number in GitHub as a secret named TG_CHAT` }) }
  if (updates.length) await tg('getUpdates', { offset: updates.at(-1).update_id + 1, timeout: 0 }) // answer each message only once
  note(seen.size ? `Setup step 2: the bot sent your Telegram ID to you. Save it as the secret TG_CHAT.` : `Setup step 2: the token works, but nobody has messaged the bot. Open t.me/${bot.username} , press Start, send hi, then run this again.`)
}

function preview() {
  const queue = read('queue.json', []), state = { posted: {}, rejected: {}, ...read('state.json', {}) }, bad = problems(queue)
  if (bad.length) throw new Error('Fix these first:\n' + bad.join('\n'))
  for (const q of queue) console.log(`${state.posted[q.id] ? 'POSTED  ' : state.rejected[q.id] ? 'REJECTED' : 'WAITING '} ${q.id}\n   ${q.caption.split('\n')[0]}\n   answer: ${q.comment || '(none)'}${state.rejected[q.id]?.reason ? '\n   reason: ' + state.rejected[q.id].reason : ''}`)
  console.log(`\n${waiting(queue, state).length} waiting. Nothing was sent.`)
}
/** GitHub often starts scheduled runs late or skips some. So a run that starts from 7:30 AM stays awake until 12:45 PM,
    and one from 2 PM until 7 PM, and posts on time.
    After 7 PM it keeps listening until you answer about the next Reel, so your tap is confirmed within seconds. */
async function stay() {
  await tick()
  const ready = process.env.TG_TOKEN && /^\d+$/.test(OWNER()), until = Number(process.env.LISTEN_UNTIL || 23)
  while (ready && Date.now() - START < 5.3 * HOUR) { // GitHub stops the run soon after that
    const t = india(), h = t.getUTCHours(), m = minutes(t), state = read('state.json', {}), at = postAt(state), noon = day() + '-lunch', lunch = twice(day()) && m >= LUNCH_WAIT && m < postAt(state, noon)
    const before = lunch || m >= WAIT_FROM * 60 && m < at, goal = lunch ? postAt(state, noon) : at
    if (!before && !(m >= at && h < until && slotsOf(day(now() + 24 * HOUR)).some(k => state.slots?.[k]?.status === 'waiting'))) return
    const left = before ? (goal - m) * 60 - t.getUTCSeconds() : 25, sec = Math.max(1, Math.min(25, left)), from = Date.now()
    try {
      const news = await tg('getUpdates', { offset: (state.offset || 0) + 1, timeout: sec, allowed_updates: ['message', 'callback_query'] })
      if (!news.length) await wait(Math.max(0, Math.min(sec * 1000, Number(process.env.LISTEN_MS || 25000)) - (Date.now() - from)))
      if (news.length || (before && minutes() >= goal)) await tick()
    } catch (e) { console.log(e.message); await wait(5000) } // a short problem must not end the wait
  }
}
const modes = { preview, stay, tick, hello }
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) (async () => { const m = modes[process.argv[2] || 'preview']; if (!m) throw new Error('Use preview, tick, stay or hello'); await m() })().catch(e => { console.error((process.env.GITHUB_ACTIONS ? '::error title=Poster::' : '') + e.message.replace(/\n/g, ' | ')); process.exitCode = 1 })
