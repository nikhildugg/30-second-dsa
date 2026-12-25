// Adds a checked batch to the queue:  node add-batch.mjs "../BATCH-1-READY"
// Copies each video in the format Instagram asks for (128 kbps sound, no edit lists) and reads captions.txt.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const here = import.meta.dirname, from = path.resolve(process.argv[2] || '')
const text = fs.readFileSync(path.join(from, 'captions.txt'), 'utf8').replace(/\r/g, '')
const qf = path.join(here, 'queue.json'), queue = fs.existsSync(qf) ? JSON.parse(fs.readFileSync(qf, 'utf8')) : []
const parts = [...text.matchAll(/^\d+\. .*?: (\S+)\.mp4\n([\s\S]*?)(?=^\d+\. .*?: \S+\.mp4$|(?![\s\S]))/gm)]
if (!parts.length) throw new Error('No Reels found in captions.txt')
for (const [, name, body] of parts) {
  const id = name.replace(/^\d+-/, ''), pin = body.match(/^PIN: (.*)$/m)
  if (queue.some(q => q.id === id)) { console.log('already in the queue:', id); continue }
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(from, name + '.mp4'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-use_editlist', '0', '-movflags', '+faststart', path.join(here, 'media', id + '.mp4')])
  fs.copyFileSync(path.join(from, 'covers', name + '.jpg'), path.join(here, 'media', id + '.jpg'))
  queue.push({ id, video: `media/${id}.mp4`, cover: `media/${id}.jpg`, caption: body.replace(/^PIN: .*$/m, '').trim(), comment: pin?.[1].trim() || '' })
  console.log('added:', id)
}
fs.writeFileSync(qf, JSON.stringify(queue, null, 1) + '\n')
