// Makes the narration clips once, on this computer, with ElevenLabs.
// The site only plays the finished files: no key or request ever reaches visitors.
//
//   ELEVENLABS_API_KEY=... node tools/voice.mjs            make missing clips
//   ELEVENLABS_API_KEY=... node tools/voice.mjs --all      remake every clip
//   node tools/voice.mjs --voices                          list voices on the account
//
// The key may instead live in ~/.config/mindspace/elevenlabs-key (never in the repo).
// Optional: ELEVENLABS_VOICE_ID to choose the voice.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const root = path.resolve(import.meta.dirname, '..')
const lines = JSON.parse(fs.readFileSync(path.join(root, 'src/voice/lines.json'), 'utf8'))
const out = path.join(root, 'public/voice')
const keyFile = path.join(os.homedir(), '.config/mindspace/elevenlabs-key')
const key = process.env.ELEVENLABS_API_KEY || (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '')
if (!key) { console.error('No ElevenLabs key. Set ELEVENLABS_API_KEY or write it to ' + keyFile); process.exit(1) }
const api = 'https://api.elevenlabs.io/v1'
const headers = { 'xi-api-key': key, 'content-type': 'application/json' }

if (process.argv.includes('--voices')) {
  const r = await fetch(api + '/voices', { headers })
  if (!r.ok) { console.error('ElevenLabs', r.status, await r.text()); process.exit(1) }
  for (const v of (await r.json()).voices) console.log(v.voice_id, v.name, v.labels ? JSON.stringify(v.labels) : '')
  process.exit(0)
}

const voice = process.env.ELEVENLABS_VOICE_ID
if (!voice) { console.error('Choose a voice: run with --voices, then set ELEVENLABS_VOICE_ID'); process.exit(1) }
fs.mkdirSync(out, { recursive: true })
// A manifest records which text and voice made each clip, so edits are remade.
const manifestPath = path.join(out, 'manifest.json')
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {}
const all = process.argv.includes('--all')
let made = 0
for (const [group, set] of Object.entries(lines)) {
  if (group.startsWith('_')) continue
  for (const [name, text] of Object.entries(set)) {
    const id = `${group}-${name}`, file = path.join(out, id + '.mp3')
    const sum = crypto.createHash('sha1').update(voice + '\n' + text).digest('hex').slice(0, 12)
    if (!all && manifest[id] === sum && fs.existsSync(file)) continue
    const r = await fetch(`${api}/text-to-speech/${voice}?output_format=mp3_44100_64`, {
      method: 'POST', headers,
      body: JSON.stringify({
        text, model_id: 'eleven_multilingual_v2',
        // Steady and unhurried: high stability, no added style.
        voice_settings: { stability: 0.75, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 0.9 },
      }),
    })
    if (!r.ok) { console.error(id, 'failed:', r.status, (await r.text()).slice(0, 300)); process.exit(1) }
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
    manifest[id] = sum
    made++
    console.log('made', id, (fs.statSync(file).size / 1024).toFixed(0) + ' KB')
  }
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(made ? `${made} clip(s) made in public/voice` : 'All clips up to date')
