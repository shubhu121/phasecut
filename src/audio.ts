export const bands = ['Kick', 'Bass', 'Snare', 'Hats'] as const
export type Band = (typeof bands)[number]
export type Detection = { level: Float32Array; hits: number[] }
export type Track = {
  file: File
  buffer: AudioBuffer
  beats: Record<Band, Detection>
  tempo: number
  peaks: Float32Array
}

const fps = 100

function detect(input: Float32Array, decay: number, gap: number): Detection {
  const sorted = input.slice().sort()
  const ceiling = sorted[Math.floor(input.length * 0.985)] || 1
  const hits: number[] = []
  const level = new Float32Array(input.length)
  let baseline = 0,
    power = 0
  for (let i = 0; i < input.length; i++) {
    const v = Math.min(1, input[i] / ceiling)
    const attack = v - (input[i - 3] || 0) / ceiling
    if (v > Math.max(0.21, baseline * 1.36) && attack > 0.12 && i / fps - (hits.at(-1) ?? -1) > gap) {
      hits.push(i / fps)
      power = Math.min(1, v * 1.5 + 0.22)
    }
    baseline += (v - baseline) * 0.085
    power = Math.max(power * decay, v * 0.45)
    level[i] = power
  }
  return { level, hits }
}

function estimateTempo(beats: Track['beats']) {
  const env = new Float32Array(beats.Kick.level.length)
  bands.forEach((band, b) => {
    for (const hit of beats[band].hits) {
      const i = Math.round(hit * fps)
      for (let j = 0; j < 5 && j + i < env.length; j++) env[i + j] += (5 - j) * [1, 0.36, 0.7, 0.25][b]
    }
  })
  let best = 0,
    tempo = 120
  for (let bpm = 72; bpm <= 180; bpm++) {
    let score = 0
    const period = (fps * 60) / bpm
    for (let n = 1; n <= 4; n++) {
      const lag = Math.round(period * n)
      for (let i = lag; i < env.length; i++) score += (env[i] * env[i - lag]) / Math.sqrt(n)
    }
    score *= 1 - 0.12 * ((bpm - 122) / 60) ** 2
    if (score > best) {
      tempo = bpm
      best = score
    }
  }
  return tempo
}

export async function loadTrack(file: File): Promise<Track> {
  const sampleRate = 48000
  const decoder = new OfflineAudioContext(2, 1, sampleRate)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  const left = buffer.getChannelData(0),
    right = buffer.getChannelData(buffer.numberOfChannels - 1)
  const block = sampleRate / fps
  const length = Math.ceil(buffer.length / block)
  const env = bands.map(() => new Float32Array(length))
  const peaks = new Float32Array(3200)
  const alpha = [94, 255, 3700].map((hz) => 1 - Math.exp((-Math.PI * 2 * hz) / sampleRate))
  let low = 0,
    mid = 0,
    high = 0
  for (let i = 0; i < length; i++) {
    let a = 0,
      b = 0,
      c = 0,
      d = 0
    for (let j = i * block; j < Math.min(buffer.length, (i + 1) * block); j++) {
      const x = (left[j] + right[j]) * 0.5
      low += (x - low) * alpha[0]
      mid += (x - mid) * alpha[1]
      high += (x - high) * alpha[2]
      a += low * low
      b += (mid - low) ** 2
      c += (high - mid) ** 2
      d += (x - high) ** 2
      const k = Math.floor((peaks.length * j) / buffer.length)
      peaks[k] = Math.max(peaks[k], Math.abs(left[j]), Math.abs(right[j]))
    }
    env[0][i] = Math.sqrt(a)
    env[1][i] = Math.sqrt(b)
    env[2][i] = Math.sqrt(c)
    env[3][i] = Math.sqrt(d)
  }
  const beats = {
    Kick: detect(env[0], 0.92, 0.21),
    Bass: detect(env[1], 0.96, 0.17),
    Snare: detect(env[2], 0.89, 0.15),
    Hats: detect(env[3], 0.84, 0.075),
  }
  return { file, buffer, beats, tempo: estimateTempo(beats), peaks }
}

export function level(track: Track, band: Band, t: number) {
  return track.beats[band].level[Math.floor(t * fps)] || 0
}

export class Transport {
  private ctx?: AudioContext
  private gain?: GainNode
  private node?: AudioBufferSourceNode
  private start = 0
  private offset = 0
  private volume = 0.8
  repeat = true

  get playing() {
    return !!this.node
  }
  get time() {
    if (!this.node || !this.ctx) return this.offset
    const t = this.ctx.currentTime - this.start + this.offset
    const end = this.node.buffer!.duration
    return this.repeat ? t % end : Math.min(t, end)
  }
  setVolume(value: number) {
    this.volume = value
    if (this.gain) this.gain.gain.setTargetAtTime(value, this.ctx!.currentTime, 0.012)
  }
  play(track: Track) {
    this.pause()
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.gain = this.ctx.createGain()
      this.gain.gain.value = this.volume
      this.gain.connect(this.ctx.destination)
    }
    void this.ctx.resume()
    const node = this.ctx.createBufferSource()
    node.buffer = track.buffer
    node.loop = this.repeat
    node.connect(this.gain!)
    if (this.offset >= track.buffer.duration) this.offset = 0
    this.start = this.ctx.currentTime
    this.node = node
    node.start(0, this.offset)
    node.onended = () => {
      if (this.node === node) this.pause()
    }
  }
  pause() {
    this.offset = this.time
    this.node?.stop()
    this.node?.disconnect()
    this.node = undefined
  }
  seek(track: Track, time: number) {
    const active = this.playing
    this.pause()
    this.offset = Math.max(0, Math.min(track.buffer.duration, time))
    if (active) this.play(track)
  }
  loop(repeat: boolean) {
    const at = this.time
    this.repeat = repeat
    if (this.node) {
      this.node.loop = repeat
      this.start = this.ctx!.currentTime
      this.offset = at
    }
  }
}
