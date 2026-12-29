import { z } from 'zod'
import { bands, loadTrack, type Track } from './audio'

export const effects = [
  'Slice',
  'RGB split',
  'Blocks',
  'Scanlines',
  'Wave',
  'Echo',
  'Pixelate',
  'Static',
  'None',
] as const
export const looks = ['Original', 'Mono', 'Negative', 'Duotone', 'Posterize', 'Infrared'] as const
export const motions = ['Drift', 'Orbit', 'Push', 'Swing', 'Still'] as const
export const transitions = ['Glitch', 'Cut', 'Dissolve', 'Zoom'] as const
export const clocks = ['1/16', '1/8', '1/4', '1/2', '1 bar', ...bands] as const
export const ratios = ['16:9', '9:16', '4:5', '1:1', '4:3', '21:9'] as const
export const padNames = ['Drift', 'Transit', 'Omen', 'Iris', 'Summit', 'Bloom', 'Echo', 'Surge']
const amount = z.number().min(0).max(100)
const data = z.string().startsWith('data:')
const padStyle = z.object({
  effect: z.enum(effects),
  amount,
  scale: amount,
  speed: amount,
  look: z.enum(looks),
  contrast: amount,
  motion: z.enum(motions),
  depth: amount,
  zoom: amount,
  x: z.number().min(-1).max(1),
  y: z.number().min(-1).max(1),
})
const padSchema = padStyle.extend({
  name: z.string().max(256),
  src: data.nullable(),
  muted: z.boolean(),
})
const sceneStyle = z.object({
  transition: z.enum(transitions),
  trackers: z.boolean(),
  camera: z.enum(motions),
  travel: amount,
  grain: amount,
  kick: amount,
  bass: amount,
  snare: amount,
  hats: amount,
})
const sceneSchema = sceneStyle.extend({
  bpm: z.number().min(30).max(300),
  clock: z.enum(clocks),
  ratio: z.enum(ratios),
})
const steps = z.array(z.number().int().min(0).max(255)).length(16)
const beat = z.number().min(0).max(1_000_000)
const padIndex = z.number().int().min(0).max(7)
export const animations = ['Punch', 'Slide', 'Reveal', 'Flicker', 'Still'] as const
export const placements = ['Center', 'Top', 'Bottom'] as const
export const faces = ['Bold', 'Mono', 'Serif'] as const
export const maxEvents = 12000
const title = z.object({
  beat,
  duration: z.number().min(0.25).max(256),
  text: z.string().max(160),
  animation: z.enum(animations),
  placement: z.enum(placements),
  face: z.enum(faces),
  color: z.string().regex(/^#[a-f0-9]{6}$/i),
  size: z.number().min(10).max(100),
})
const event = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hit'), beat, pad: padIndex, duration: z.number().min(0.0625).max(64) }),
  z.object({ kind: z.literal('fx'), beat, pad: padIndex, change: padStyle.partial() }),
  z.object({ kind: z.literal('scene'), beat, change: sceneStyle.partial() }),
  z.object({
    kind: z.literal('pan'),
    beat,
    x: z.number().min(-1).max(1),
    y: z.number().min(-1).max(1),
  }),
])
const sequence = z
  .object({
    patterns: z
      .array(z.object({ name: z.string().max(32), steps }))
      .min(1)
      .max(64),
    sections: z
      .array(z.object({ beat, pattern: z.number().int().nonnegative() }))
      .min(1)
      .max(128),
    titles: z.array(title).max(128),
  })
  .refine(({ patterns, sections }) =>
    sections.every(
      (s, i) => s.pattern < patterns.length && (i === 0 ? s.beat === 0 : s.beat > sections[i - 1].beat),
    ),
  )
const media = z.object({
  name: z.string().max(80),
  pads: z.array(padSchema).length(8),
  scene: sceneSchema,
  audio: data,
  audioName: z.string().max(256),
})
const schema = z.discriminatedUnion('version', [
  media.extend({ version: z.literal(1), pattern: steps }),
  media.extend({
    version: z.literal(2),
    sequence,
    take: z.array(event).max(maxEvents),
    takeEnabled: z.boolean(),
  }),
])
export const presetSchema = z.object({
  version: z.literal(1),
  sequence,
  scene: sceneSchema,
  pads: z.array(padStyle.extend({ muted: z.boolean() })).length(8),
})

export type Pad = z.infer<typeof padSchema> & { image: HTMLImageElement | null }
export type Scene = z.infer<typeof sceneSchema>
export type Title = z.infer<typeof title>
export type TakeEvent = z.infer<typeof event>
export type Sequence = z.infer<typeof sequence>
export type Session = {
  pads: Pad[]
  sequence: Sequence
  scene: Scene
  track: Track
  name: string
  take: TakeEvent[]
  takeEnabled: boolean
}
export type Edit = (patch: Partial<Session>, key?: string) => void

export function newSequence(steps: number[] = Array(16).fill(0)): Sequence {
  return { patterns: [{ name: 'Intro', steps }], sections: [{ beat: 0, pattern: 0 }], titles: [] }
}
export function writeSteps(sequence: Sequence, index: number, steps: number[]): Sequence {
  return { ...sequence, patterns: sequence.patterns.map((p, i) => (i === index ? { ...p, steps } : p)) }
}

export function dimensions(ratio: Scene['ratio'], longSide = 1920) {
  const [w, h] = ratio.split(':').map(Number)
  const px = (n: number) => 2 * Math.round((longSide * n) / Math.max(w, h) / 2)
  return [px(w), px(h)]
}

export function readData(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

async function decode(src: string) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

export async function picture(file: File) {
  let src = await readData(file)
  let image = await decode(src)
  const factor = 2560 / Math.max(image.naturalWidth, image.naturalHeight)
  if (factor < 1 || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type)) {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(image.naturalWidth * Math.min(factor, 1)))
    c.height = Math.max(1, Math.round(image.naturalHeight * Math.min(factor, 1)))
    c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height)
    src = c.toDataURL('image/webp', 0.94)
    image = await decode(src)
  }
  return { name: file.name.replace(/\.[^.]+$/, ''), src, image }
}

export function emptyPad(): Pad {
  return {
    name: 'Empty',
    src: null,
    image: null,
    muted: false,
    effect: 'Slice',
    amount: 58,
    scale: 36,
    speed: 48,
    look: 'Original',
    contrast: 50,
    motion: 'Drift',
    depth: 55,
    zoom: 0,
    x: 0,
    y: 0,
  }
}

async function bundled(name: string) {
  const result = await fetch(`./media/${name}`)
  if (!result.ok) throw new Error(`Could not open ${name}`)
  const blob = await result.blob()
  return new File([blob], name, { type: blob.type })
}

export async function sample(): Promise<Session> {
  const [pads, track] = await Promise.all([
    Promise.all(
      padNames.map(async (name, i) => {
        const file = await bundled(`${name.toLowerCase()}.jpg`)
        return {
          ...emptyPad(),
          ...(await picture(file)),
          name,
          effect: effects[[0, 1, 3, 2, 4, 5, 0, 1][i]],
          depth: [55, 74, 35, 72, 32, 64, 81, 58][i],
          amount: [58, 52, 38, 42, 29, 62, 73, 46][i],
          motion: motions[i % 4],
        }
      }),
    ),
    bundled('afterimage.mp3').then(loadTrack),
  ])
  return {
    pads,
    track,
    name: 'Afterimage',
    sequence: newSequence([1, 1, 4, 132, 2, 34, 8, 8, 16, 80, 32, 160, 64, 65, 4, 10]),
    take: [],
    takeEnabled: true,
    scene: {
      bpm: 120,
      clock: '1/4',
      ratio: '16:9',
      transition: 'Glitch',
      trackers: true,
      camera: 'Orbit',
      travel: 42,
      grain: 23,
      kick: 65,
      bass: 55,
      snare: 60,
      hats: 30,
    },
  }
}

export function shuffle(pads: Pad[]) {
  const ids = pads.flatMap((p, i) => (p.image && !p.muted ? [i] : []))
  const pick = () => 1 << ids[Math.floor(Math.random() * ids.length)]
  if (!ids.length) return Array(16).fill(0) as number[]
  let last = 0
  return Array.from({ length: 16 }, (_, i) => {
    if (i % 2 === 0 || Math.random() < 0.55) last = pick()
    return last | (Math.random() > 0.65 ? pick() : 0)
  })
}

function countHits(hits: number[], time: number) {
  let lo = 0,
    hi = hits.length
  while (lo < hi) {
    const mid = (hi + lo) >> 1
    if (hits[mid] <= time) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function position({ scene, track, sequence }: Session, t: number) {
  const beat = (t * scene.bpm) / 60
  const section = Math.max(
    0,
    sequence.sections.findLastIndex((s) => s.beat <= beat + 1e-7),
  )
  const { beat: startBeat, pattern } = sequence.sections[section]
  const start = (startBeat * 60) / scene.bpm
  const div = clocks.indexOf(scene.clock)
  let n: number, elapsed: number
  if (div < 5) {
    const period = (60 / scene.bpm) * 2 ** (div - 2)
    n = Math.floor((t - start) / period + 1e-7)
    elapsed = Math.max(0, t - start - n * period)
  } else {
    const hits = track.beats[bands[div - 5]].hits
    const lo = countHits(hits, t)
    const before = countHits(hits, start - 0.000001)
    n = Math.max(0, lo - before - 1)
    elapsed = lo > before ? t - hits[lo - 1] : Math.max(0, t - start)
  }
  return { step: n % 16, elapsed, n, section, pattern, start, beat }
}

export function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export async function saveProject(s: Session) {
  const { pads, track, ...fields } = s
  const manifest = {
    ...fields,
    version: 2,
    pads: pads.map(({ image, ...rest }) => rest),
    audioName: track.file.name,
    audio: await readData(track.file),
  }
  download(new Blob([JSON.stringify(manifest)], { type: 'application/json' }), `${s.name}.phasecut`)
}

export async function openProject(file: File): Promise<Session> {
  const project = schema.parse(JSON.parse(await file.text()))
  const { pads, name, scene, audio, audioName } = project
  const blob = await (await fetch(audio)).blob()
  const track = await loadTrack(new File([blob], audioName, { type: blob.type }))
  return {
    name,
    track,
    scene,
    sequence: project.version === 1 ? newSequence(project.pattern) : project.sequence,
    take: project.version === 1 ? [] : project.take.sort((a, b) => a.beat - b.beat),
    takeEnabled: project.version === 1 || project.takeEnabled,
    pads: await Promise.all(
      pads.map(async (pad) => ({ ...pad, image: pad.src ? await decode(pad.src) : null })),
    ),
  }
}
