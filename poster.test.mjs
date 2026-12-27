import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
const KEY = 'secret-key-123', TT = '99:tg-secret', ME = 555
// A pretend Instagram and a pretend Telegram. Times are written in India time.
async function world({ twice, reels = 5, onPage = [], status = ['FINISHED'], publishFails, on = 'yes', caption } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-')), ig = [], msgs = [], updates = [], comments = []; let n = 0, uid = 0, clock
  fs.mkdirSync(path.join(dir, 'media'))
  const queue = Array.from({ length: reels }, (_, i) => ({ id: 'r' + (i + 1), video: `media/${i}.mp4`, cover: `media/${i}.jpg`, caption: caption || `Cap ${i + 1}\n#dsa`, comment: `Answer ${i + 1}` }))
  queue.forEach((q, i) => { fs.writeFileSync(path.join(dir, q.video), 'v' + i); fs.writeFileSync(path.join(dir, q.cover), 'c' + i) })
  const put = () => fs.writeFileSync(path.join(dir, 'queue.json'), JSON.stringify(queue)); put()
  const o = { publishFails, igDown: false }
  const srv = http.createServer(async (q, r) => {
    const bufs = []; for await (const c of q) bufs.push(c)
    const raw = Buffer.concat(bufs).toString(), b = raw.startsWith('{') ? JSON.parse(raw) : raw, send = (x, c = 200) => { r.statusCode = c; r.end(JSON.stringify(x)) }
    if (q.method === 'HEAD') return r.end()
    if (q.url.startsWith('/bot')) {
      const U = new URL(q.url, 'http://x'), m = U.pathname.split('/')[2]; if (o.drop > 0) { o.drop--; return q.socket.destroy() }
      if (m === 'getUpdates') return send({ ok: true, result: updates.filter(u => u.update_id >= (o.off = Math.max(o.off || 0, Number(U.searchParams.get('offset')) || 0))) })
      if (m === 'getMe') return send({ ok: true, result: { username: 'test_bot' } })
      if (m !== 'answerCallbackQuery') msgs.push({ m, b, text: b.text || '' }); return send({ ok: true, result: {} })
    }
    const u = q.url.replace('/v27.0/', ''); ig.push({ m: q.method, u, b })
    if (o.igDown) return send({ error: { message: 'down ' + KEY } }, 500)
    if (u.startsWith('debug_token')) return send({ data: { expires_at: o.ends ?? 0 } })
    if (u.startsWith('me/assigned_instagram_accounts?')) return send({ data: o.accounts || [{ id: '5', username: 'personal' }, { id: '77', username: 'page' }] })
    if (u.startsWith('77/media?')) return send({ data: onPage })
    if (u === '77/media') { o.cap = b.caption; return send({ id: 'box' }) }
    if (u.startsWith('box?')) return send({ status_code: status[Math.min(n++, status.length - 1)] })
    if (u === '77/media_publish') { if (o.publishFails !== 'yes') onPage.push({ id: 'm' + (onPage.length + 1), caption: o.cap, timestamp: new Date(Date.parse(clock)).toISOString() }); return o.publishFails ? send({ error: { message: 'bad ' + KEY } }, 500) : send({ id: 'm' + onPage.length }) }
    if (/insights/.test(u)) return send({ data: [{ name: 'views', values: [{ value: 120 }] }, { name: 'likes', values: [{ value: 9 }] }] })
    if (/comments/.test(u)) { if (q.method === 'GET') return send({ data: comments }); comments.push({ id: 'c1', text: b.message }); return send({ id: 'c1' }) }
    send({ error: { message: 'unknown ' + u } }, 404)
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const h = `http://127.0.0.1:${srv.address().port}`
  const run = (mode, env = {}) => new Promise(r => { const p = spawn(process.execPath, [path.join(import.meta.dirname, 'poster.mjs'), mode], { env: { ...process.env, POSTER_DIR: dir, IG_HOST: h, TG_HOST: h, MEDIA_BASE_URL: h + '/files', IG_TOKEN: KEY, IG_USER: 'page', TWICE_FROM: twice ? '2026-12-22' : '2099-01-01', LISTEN_UNTIL: '19', LISTEN_MS: '300', TG_TOKEN: TT, TG_CHAT: String(ME), POSTING_ON: on, POLL_MS: '5', RETRY_MS: '5', ...env } }); let s = ''; p.stdout.on('data', d => s += d); p.stderr.on('data', d => s += d); p.on('close', code => { assert.ok(!s.includes(KEY) && !s.includes(TT), 'a key was printed'); r({ code, o: s }) }) })
  const w = {
    dir, ig, msgs, queue, put, o, run, onPage,
    at: async (d, t, env) => { clock = `2026-12-${d}T${t}:00+05:30`; const r = await run('tick', { FAKE_NOW: clock, ...env }); assert.equal(r.code, 0, r.o); return r },
    tap: (act, from = ME, k = -1) => { const btn = msgs.filter(m => m.b.reply_markup).at(k).b.reply_markup.inline_keyboard[0][act === 'yes' ? 0 : 1]; updates.push({ update_id: ++uid, callback_query: { id: 'q' + uid, from: { id: from }, data: btn.callback_data } }) },
    text: (text, from = ME) => updates.push({ update_id: ++uid, message: { from: { id: from }, chat: { id: from, type: 'private' }, text } }),
    said: s => msgs.filter(m => m.text.includes(s)).length, asked: () => msgs.filter(m => m.b.reply_markup).length,
    published: () => ig.filter(l => l.u === '77/media_publish').length, boxes: () => ig.filter(l => l.u === '77/media' && l.m === 'POST'), state: () => JSON.parse(fs.readFileSync(path.join(dir, 'state.json')))
  }
  return Object.assign(w, { close: () => srv.close() })
}
const T = (name, opt, fn) => test(name, { concurrency: true }, async () => { const w = await world(opt); try { await fn(w) } finally { w.close() } })
T('normal day: sent the evening before, approved, posted next evening', {}, async w => {
  await w.at(21, '19:07'); assert.equal(w.asked(), 1); assert.equal(w.msgs.filter(m => m.m === 'sendVideo').length, 1); assert.equal(w.msgs.filter(m => m.m === 'sendPhoto').length, 1); assert.ok(w.said('Tuesday')); assert.ok(w.said('Answer 1'))
  w.tap('yes'); await w.at(21, '19:37'); assert.equal(w.said('Approved'), 1); assert.equal(w.published(), 0)
  await w.at(22, '13:07'); await w.at(22, '18:37'); assert.equal(w.published(), 0); assert.equal(w.said('still waiting'), 0)
  await w.at(22, '19:07'); assert.equal(w.published(), 1); assert.equal(w.said('Posted to @page'), 1); assert.equal(w.asked(), 2)
  const b = w.boxes()[0].b; assert.equal(b.is_ai_generated, true); assert.equal(b.media_type, 'REELS'); assert.match(b.video_url, /0\.mp4$/); assert.match(b.cover_url, /0\.jpg$/)
  await w.at(22, '19:37'); assert.equal(w.published(), 1); assert.equal(w.asked(), 2)
})
T('no reply: one reminder, nothing posted, asked again for the next day', {}, async w => {
  await w.at(21, '19:07'); await w.at(22, '13:07'); await w.at(22, '13:37'); assert.equal(w.said('still waiting'), 1)
  await w.at(22, '19:07'); assert.equal(w.published(), 0); assert.equal(w.boxes().length, 0); assert.equal(w.said('had not approved'), 1); assert.equal(w.asked(), 2); assert.equal(w.state().slots['2026-12-23'].id, 'r1')
})
T('reject: never posted, reason saved, next Reel sent', {}, async w => {
  await w.at(21, '19:07'); w.tap('no'); w.text('voice wrong at 10 seconds'); await w.at(21, '19:37')
  assert.equal(w.state().rejected.r1.reason, 'voice wrong at 10 seconds'); assert.equal(w.asked(), 2); assert.equal(w.state().slots['2026-12-22'].id, 'r2')
  w.tap('yes'); await w.at(22, '19:07'); assert.equal(w.boxes()[0].b.caption, 'Cap 2\n#dsa'); assert.equal(w.published(), 1)
})
T('approve, then change your mind', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '20:07'); w.tap('no'); await w.at(22, '10:07'); await w.at(22, '19:07'); assert.equal(w.published(), 0) })
T('a stranger cannot approve or give commands', {}, async w => { await w.at(21, '19:07'); w.tap('yes', 666); w.text('/stop', 666); await w.at(21, '19:37'); assert.equal(w.state().slots['2026-12-22'].status, 'waiting'); assert.ok(!w.state().paused); await w.at(22, '19:07'); assert.equal(w.published(), 0) })
T('an old button does nothing', {}, async w => { await w.at(21, '19:07'); await w.at(22, '19:07'); w.tap('yes', ME, 0); await w.at(22, '19:37'); assert.equal(w.said('older message'), 1); assert.equal(w.state().slots['2026-12-23'].status, 'waiting') })
T('a Reel changed after approval is not posted', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37'); w.queue[0].caption = 'New words'; w.put(); await w.at(22, '19:07'); assert.equal(w.published(), 0); assert.equal(w.said('changed after you approved'), 1) })
T('/stop and /go work from the phone', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); w.text('/stop'); await w.at(22, '19:07'); assert.equal(w.published(), 0); w.text('/go'); w.tap('yes'); await w.at(23, '19:07'); assert.equal(w.published(), 1) })
T('the GitHub switch blocks posting', { on: '' }, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '19:07'); assert.equal(w.published(), 0); assert.equal(w.said('switched off in GitHub'), 1) })
T('posted by hand earlier: skipped, next one is offered', { onPage: [{ id: 'h1', caption: 'Cap 1 #dsa', timestamp: '2026-12-20T10:00:00Z' }] }, async w => { await w.at(21, '19:07'); assert.equal(w.state().slots['2026-12-22'].id, 'r2') })
T('posted by hand after approving: not posted twice', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37'); w.onPage.push({ id: 'h1', caption: 'Cap 1\n#dsa', timestamp: '2026-12-22T06:00:00Z' }); await w.at(22, '19:07'); assert.equal(w.published(), 0) })
T('a failure is reported once, tried again, and posted once', { publishFails: 'yes' }, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '19:07'); await w.at(22, '19:37'); assert.equal(w.said('could not be posted'), 1); w.o.publishFails = null; await w.at(22, '20:07'); await w.at(22, '20:37'); assert.equal(w.onPage.length, 1); assert.equal(w.said('Posted to'), 1) })
T('an error that really posted is not repeated', { publishFails: 'but posted' }, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '19:07'); await w.at(22, '19:37'); assert.equal(w.onPage.length, 1); assert.equal(w.said('Posted to'), 1) })
T('a video Instagram rejects is not published', { status: ['ERROR'] }, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '19:07'); assert.equal(w.published(), 0) })
T('Instagram down: you still get the Reel to check', {}, async w => { w.o.igDown = true; await w.at(21, '19:07'); assert.equal(w.asked(), 1) })
T('the answer comes 3 hours later, once', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '19:07'); await w.at(22, '21:07'); assert.equal(w.said('pin it'), 0); await w.at(22, '22:37'); await w.at(22, '23:07'); assert.equal(w.said('pin it'), 1); assert.equal(w.ig.filter(l => l.m === 'POST' && /comments/.test(l.u)).length, 1) })
T('warns once when 3 are left, and when none are left', { reels: 1 }, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37'); assert.equal(w.said('Only 1 Reel left'), 1); await w.at(22, '19:07'); await w.at(22, '19:37'); assert.equal(w.said('No Reels are waiting'), 1) })
T('Sunday report, once', {}, async w => { await w.at(25, '19:07'); w.tap('yes'); await w.at(26, '19:07'); await w.at(27, '11:07'); await w.at(27, '11:37'); assert.equal(w.said('Weekly report'), 1); assert.equal(w.said('120'), 1) })
T('first start at noon offers a Reel for the same evening', {}, async w => { await w.at(21, '12:07'); assert.ok(w.state().slots['2026-12-21']) })
T('/status answers', {}, async w => { w.text('/status'); await w.at(21, '12:07'); assert.equal(w.said('Left: 5'), 1) })
T('stops if an answer is left in a caption', { caption: 'Hi\nPIN: 5' }, async w => { await w.at(21, '19:07'); assert.equal(w.asked(), 0); assert.equal(w.said('queue has a problem'), 1) })
T('hello tells a person only their own ID', {}, async w => { w.text('/start', 777); await w.run('hello'); assert.equal(w.msgs[0].b.chat_id, 777); assert.match(w.msgs[0].text, /777/) })
T('shows if Instagram is connected, and never uses another account', {}, async w => {
  assert.match((await w.run('tick')).o, /connected: @page/); assert.match((await w.run('tick', { IG_TOKEN: '' })).o, /IG_TOKEN is missing/)
  w.o.accounts = [{ id: '5', username: 'personal' }]; assert.match((await w.run('tick')).o, /not for @page.*@personal/)
  await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '19:07'); assert.equal(w.ig.filter(l => l.m === 'POST').length, 0)
})
T('warns once a day before the key ends', {}, async w => { w.o.ends = Date.parse('2026-12-26T00:00Z') / 1000; await w.at(21, '09:07'); await w.at(21, '09:37'); assert.equal(w.said('key ends in 4'), 1) })
T('setup: says which key is missing, and sends the ID by itself, once', {}, async w => {
  let r = await w.run('tick', { TG_TOKEN: '' }); assert.equal(r.code, 0); assert.match(r.o, /TG_TOKEN is missing/)
  r = await w.run('tick', { TG_CHAT: '' }); assert.match(r.o, /nobody has messaged/); w.text('hi', 777); r = await w.run('tick', { TG_CHAT: '' }); assert.match(r.o, /sent your Telegram ID/); await w.run('tick', { TG_CHAT: '' })
  assert.equal(w.said('ID is 777'), 1); assert.equal(w.asked(), 0)
})
T('a dropped connection is tried again', {}, async w => { w.o.drop = 2; await w.at(21, '19:07'); assert.equal(w.asked(), 1) })
T('no connection at all: clear message, no key shown', {}, async w => { w.o.drop = 99; const r = await w.run('tick'); assert.equal(r.code, 1); assert.match(r.o, /could not be reached/) })
T('wrongly pasted keys are explained', {}, async w => { assert.match((await w.run('tick', { TG_TOKEN: 'Use this token: 1:a' })).o, /does not look right/); assert.match((await w.run('tick', { TG_CHAT: '@me' })).o, /only the number/) })
T('a run that starts early stays awake and posts at 7 PM', {}, async w => {
  await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37')
  const r = await w.run('stay', { FAKE_NOW: '2026-12-22T18:59:58+05:30' }); assert.equal(r.code, 0, r.o); assert.equal(w.published(), 1); assert.equal(w.said('Posted to'), 1)
})
T('approving while it is awake counts', {}, async w => { await w.at(21, '19:07'); const p = w.run('stay', { FAKE_NOW: '2026-12-22T18:59:57+05:30' }); setTimeout(() => w.tap('yes'), 1500); await p; assert.equal(w.published(), 1) })
T('a missed evening is reported and asked again', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37'); await w.at(23, '09:07'); assert.equal(w.said('although you approved'), 1); assert.equal(w.published(), 0); assert.equal(w.state().slots['2026-12-23'].status, 'waiting') })
T('after sending a Reel it listens, confirms once and then stops', {}, async w => { const p = w.run('stay', { FAKE_NOW: '2026-12-21T19:07:00+05:30', LISTEN_UNTIL: '23' }); while (!w.asked()) await new Promise(r => setTimeout(r, 50)); w.tap('yes'); w.tap('yes'); const r = await p; assert.equal(r.code, 0, r.o); assert.equal(w.said('Approved'), 1); assert.equal(w.published(), 0) })
T('another hour for one day', {}, async w => {
  await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37'); const f = path.join(w.dir, 'state.json'), s = w.state()
  s.slots = { '2026-12-21': s.slots['2026-12-22'] }; s.hours = { '2026-12-21': 21 }; fs.writeFileSync(f, JSON.stringify(s))
  await w.at(21, '20:50'); assert.equal(w.published(), 0); assert.equal(w.asked(), 1)
  const r = await w.run('stay', { FAKE_NOW: '2026-12-21T20:59:58+05:30' }); assert.equal(r.code, 0, r.o); assert.equal(w.published(), 1); assert.equal(w.asked(), 2); assert.ok(w.state().slots['2026-12-22'])
})
T('a changed Reel is sent again by itself and needs a new tap', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(21, '19:37'); fs.writeFileSync(path.join(w.dir, w.queue[0].video), 'better'); await w.at(21, '20:07'); assert.equal(w.asked(), 2); assert.equal(w.said('was changed'), 1); assert.equal(w.state().slots['2026-12-22'].status, 'waiting'); await w.at(22, '19:07'); assert.equal(w.published(), 0) })
T('late runs still post the same evening', {}, async w => { await w.at(21, '19:07'); w.tap('yes'); await w.at(22, '23:20'); assert.equal(w.published(), 1) })
T('keys can only go to Instagram and Telegram', {}, async w => { assert.equal((await w.run('tick', { IG_HOST: 'https://example.com' })).code, 1); assert.equal((await w.run('tick', { TG_HOST: 'https://example.com' })).code, 1) })
// ---- two a day: 12:45 PM and 7 PM, from 22 December in these tests ----
const caps = w => w.boxes().map(b => b.b.caption.slice(0, 5)), L = '2026-12-22-lunch', E = '2026-12-22'
T('two a day: both arrive together in the evening and post at 12:45 and 7', { twice: true, reels: 8 }, async w => {
  await w.at(21, '19:07'); assert.equal(w.asked(), 2); assert.equal(w.said('12:45 PM?'), 1); assert.equal(w.said('7 PM?'), 1); assert.equal(w.state().slots[L].id, 'r1'); assert.equal(w.state().slots[E].id, 'r2')
  w.tap('yes', ME, 0); w.tap('yes', ME, 1); await w.at(21, '19:37'); assert.equal(w.said('Approved'), 2); assert.equal(w.asked(), 2)
  await w.at(22, '12:44'); assert.equal(w.published(), 0); await w.at(22, '12:45'); assert.deepEqual(caps(w), ['Cap 1']); await w.at(22, '12:55'); await w.at(22, '18:59'); assert.equal(w.published(), 1); assert.equal(w.asked(), 2)
  await w.at(22, '19:00'); assert.deepEqual(caps(w), ['Cap 1', 'Cap 2']); assert.equal(w.asked(), 4); assert.equal(w.state().slots['2026-12-23-lunch'].id, 'r3'); assert.equal(w.state().slots['2026-12-23'].id, 'r4')
})
T('two a day: only the approved one is posted, the other comes back', { twice: true }, async w => {
  await w.at(21, '19:07'); w.tap('yes', ME, 1); await w.at(21, '19:37'); await w.at(22, '10:50'); await w.at(22, '11:20'); assert.equal(w.said('still waiting'), 1)
  await w.at(22, '12:45'); assert.equal(w.published(), 0); assert.equal(w.said('had not approved'), 1); await w.at(22, '19:00'); assert.deepEqual(caps(w), ['Cap 2']); assert.equal(w.state().slots['2026-12-23-lunch'].id, 'r1')
})
T('two a day: rejecting one sends another for the same time', { twice: true }, async w => { await w.at(21, '19:07'); w.tap('no', ME, 0); await w.at(21, '19:37'); assert.equal(w.asked(), 3); assert.equal(w.state().slots[L].id, 'r3'); assert.equal(w.state().slots[E].id, 'r2') })
T('two a day: a late lunch still posts, but not after 4 PM', { twice: true }, async w => {
  await w.at(21, '19:07'); w.tap('yes', ME, 0); w.tap('yes', ME, 1); await w.at(22, '14:30'); assert.deepEqual(caps(w), ['Cap 1']); await w.at(22, '19:00'); assert.equal(w.published(), 2)
  w.tap('yes', ME, 2); await w.at(22, '19:30'); await w.at(23, '16:05'); assert.equal(w.published(), 2); assert.equal(w.said('too late for the lunch'), 1)
})
T('two a day: a run that starts in the morning stays awake and posts at 12:45', { twice: true }, async w => { await w.at(21, '19:07'); w.tap('yes', ME, 0); await w.at(21, '19:37'); const r = await w.run('stay', { FAKE_NOW: '2026-12-22T12:44:58+05:30' }); assert.equal(r.code, 0, r.o); assert.deepEqual(caps(w), ['Cap 1']) })
T('two a day: lunch is posted, an empty evening is filled the same day', { twice: true }, async w => { await w.at(22, '13:10'); assert.equal(w.asked(), 1); assert.equal(w.state().slots[E].id, 'r1'); assert.ok(!w.state().slots[L]) })
T('two a day: with one Reel left it is not sent twice', { twice: true, reels: 1 }, async w => { await w.at(21, '19:07'); await w.at(21, '19:37'); assert.equal(w.asked(), 1); assert.equal(w.said('No Reels are waiting'), 0) })
