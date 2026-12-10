/** Synthesized board sounds via WebAudio — no audio assets to license or host. */

export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'illegal' | 'select'

let ctx: AudioContext | null = null
let enabled = true

export function setSoundEnabled(v: boolean) {
  enabled = v
}

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0) {
  const c = ac()
  if (!c || !enabled) return
  const t0 = c.currentTime + when
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  g.gain.setValueAtTime(gain, t0)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g).connect(c.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.02)
}

function noiseBurst(dur: number, gain: number, when = 0, freq = 1800) {
  const c = ac()
  if (!c || !enabled) return
  const t0 = c.currentTime + when
  const len = Math.floor(c.sampleRate * dur)
  const buffer = c.createBuffer(1, len, c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buffer
  const filter = c.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = freq
  const g = c.createGain()
  g.gain.setValueAtTime(gain, t0)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  src.connect(filter).connect(g).connect(c.destination)
  src.start(t0)
}

export function playSound(kind: SoundKind) {
  if (!enabled) return
  switch (kind) {
    case 'move':
      noiseBurst(0.07, 0.25, 0, 900)
      tone(220, 0.08, 'sine', 0.06)
      break
    case 'capture':
      noiseBurst(0.11, 0.35, 0, 1400)
      tone(160, 0.12, 'triangle', 0.1)
      break
    case 'check':
      tone(880, 0.14, 'sine', 0.12)
      tone(1174, 0.18, 'sine', 0.09, 0.08)
      break
    case 'castle':
      noiseBurst(0.07, 0.22, 0, 900)
      noiseBurst(0.07, 0.22, 0.12, 900)
      break
    case 'illegal':
      tone(140, 0.16, 'square', 0.08)
      break
    case 'select':
      tone(520, 0.05, 'sine', 0.05)
      break
  }
}

export function soundForMove(args: { captured?: boolean; castle?: boolean; check?: boolean }): SoundKind {
  if (args.castle) return 'castle'
  if (args.check) return 'check'
  if (args.captured) return 'capture'
  return 'move'
}
