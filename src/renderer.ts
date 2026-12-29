import { level } from './audio'
import { position, type Pad, type Session } from './project'
import { performanceAt } from './performance'
import { drawTitles } from './typography'

type Ctx = CanvasRenderingContext2D
const tau = Math.PI * 2
const two = (i: number) => String(i).padStart(2, '0')

function surface(width: number, height: number) {
  const el = document.createElement('canvas')
  el.width = width
  el.height = height
  return el.getContext('2d')!
}

function noise(seed: number) {
  let n = seed | 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

function grade(pad: Pad) {
  const image = pad.image!
  if (pad.look === 'Original' && pad.contrast === 50) return image
  const c = surface(image.naturalWidth, image.naturalHeight)
  c.filter =
    `contrast(${pad.contrast * 1.6 + 20}%)` +
    (pad.look === 'Negative' ? ' invert(1)' : pad.look === 'Mono' ? ' grayscale(1)' : '')
  c.drawImage(image, 0, 0)
  if (['Posterize', 'Infrared', 'Duotone'].includes(pad.look)) {
    const pixels = c.getImageData(0, 0, c.canvas.width, c.canvas.height)
    const a = pixels.data
    for (let i = 0; i < a.length; i += 4) {
      const v = (a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114) / 255
      if (pad.look === 'Posterize') {
        for (let j = i; j < i + 3; j++) a[j] = Math.round(a[j] / 63.75) * 63.75
      } else if (pad.look === 'Duotone') {
        a[i] = 10 + 245 * v
        a[i + 1] = 8 + 75 * v
        a[i + 2] = 14 + 30 * v
      } else {
        a[i] = v * 540 - 45
        a[i + 1] = v * 530 - 240
        a[i + 2] = Math.max(225 - Math.abs(v - 0.23) * 780, v * 800 - 595)
      }
    }
    c.putImageData(pixels, 0, 0)
  }
  return c.canvas
}

function grain() {
  const c = surface(320, 320)
  const pixels = c.createImageData(320, 320)
  const rand = noise(1874)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = rand() * 255
    pixels.data.set([n, n, n, 255], i)
  }
  c.putImageData(pixels, 0, 0)
  return c.canvas
}

function brackets(ctx: Ctx, x: number, y: number, w: number, h: number, length: number) {
  ctx.beginPath()
  for (const i of [0, 1])
    for (const j of [0, 1]) {
      const a = x + w * i,
        b = y + h * j
      ctx.moveTo(a + length * (1 - 2 * i), b)
      ctx.lineTo(a, b)
      ctx.lineTo(a, b + length * (1 - 2 * j))
    }
  ctx.stroke()
}

function motion(style: Pad['motion'], phase: number) {
  switch (style) {
    case 'Orbit':
      return [Math.sin(phase), Math.cos(phase) * 0.77, Math.sin(phase * 0.5)]
    case 'Drift':
      return [Math.sin(phase * 0.79), Math.sin(phase * 0.4), Math.cos(phase * 0.74)]
    case 'Swing':
      return [Math.cos(phase * 1.3), Math.sin(phase * 2.6) * 0.32, 0]
    case 'Push':
      return [0, 0, -Math.cos(phase)]
    case 'Still':
      return [0, 0, 0]
  }
}

export class Renderer {
  private readonly texture = grain()
  private readonly grading = new WeakMap<HTMLImageElement, { key: string; image: CanvasImageSource }>()
  private readonly source = surface(1, 1)
  private readonly layer = surface(1, 1)
  private readonly split = surface(1, 1)
  private readonly pixel = surface(1, 1)

  private distort(p: Pad, time: number, force: number, impact: number) {
    const img = this.source.canvas
    const c = this.layer
    const w = img.width,
      h = img.height
    const power = (p.amount / 100) * (0.7 + force * 0.61) + impact
    if ((p.effect === 'None' || power === 0) && impact === 0) return img
    c.globalCompositeOperation = 'copy'
    c.drawImage(img, 0, 0)
    c.globalCompositeOperation = 'source-over'
    const tick = Math.floor(time * (3 + p.speed * 0.24))
    const rand = noise((tick * 997) ^ 423)
    const size = 0.35 + p.scale / 56
    const effect = p.effect
    const offset = w * 0.014 * power * size
    if (effect === 'RGB split' || effect === 'Slice' || effect === 'Blocks' || impact > 0.05) {
      const split = this.split
      const shift = Math.max(1, offset * (effect === 'RGB split' ? 1.7 + Math.sin(tick) * 0.5 : 0.55))
      for (const [color, x] of [
        ['#ff0000', shift],
        ['#00ffff', -shift],
      ] as const) {
        split.globalCompositeOperation = 'copy'
        split.drawImage(img, x, 0)
        split.globalCompositeOperation = 'multiply'
        split.fillStyle = color
        split.fillRect(0, 0, w, h)
        c.globalCompositeOperation = color === '#ff0000' ? 'copy' : 'lighter'
        c.drawImage(split.canvas, 0, 0)
      }
      c.globalCompositeOperation = 'source-over'
    }
    if (effect === 'Echo') {
      c.globalCompositeOperation = 'screen'
      for (let i = 1; i <= 4; i++) {
        c.globalAlpha = Math.min(0.65, (power * 0.62) / i)
        c.drawImage(img, i * offset * 5, 0)
      }
      c.globalAlpha = 1
      c.globalCompositeOperation = 'source-over'
    }
    if (effect === 'Pixelate') {
      const pw = Math.max(8, Math.floor(w / (1 + 24 * power * size)))
      const ph = Math.round((pw * h) / w)
      this.pixel.canvas.width = pw
      this.pixel.canvas.height = ph
      this.pixel.drawImage(img, 0, 0, pw, ph)
      c.imageSmoothingEnabled = false
      c.drawImage(this.pixel.canvas, 0, 0, w, h)
      c.imageSmoothingEnabled = true
    }
    if (effect === 'Wave' || effect === 'Scanlines') {
      const dy = Math.max(2, Math.floor(h * 0.004 * size))
      for (let y = 0; y < h; y += dy) {
        const dx =
          effect === 'Wave'
            ? Math.sin(((y / h) * 13) / size + time * (p.speed * 0.14 + 1)) * offset * 3
            : ((y / dy) % 2 ? offset : -offset) * 0.5
        c.drawImage(img, 0, y, w, dy, dx, y, w, dy)
        if (effect === 'Scanlines') {
          c.fillStyle = `rgba(0,0,0,${Math.min(0.9, power * 0.82)})`
          c.fillRect(0, y, w, dy * 0.45)
        }
      }
    }
    if (['Slice', 'Blocks', 'Static'].includes(effect) || impact > 0.05) {
      const blocks = effect === 'Blocks'
      const level = effect === 'Static' ? power * 2 : power
      for (let i = 0; i < (blocks ? 55 : 32) * level + impact * 16; i++) {
        const x = Math.floor(rand() * w * 0.96)
        const y = Math.floor(rand() * h)
        const sw = Math.floor(w * (blocks ? 0.025 + rand() * 0.14 : 0.08 + rand() * 0.6))
        const sh = Math.ceil(h * size * (blocks ? 0.012 + rand() * 0.14 : 0.001 + rand() ** 3 * 0.037))
        const dx = (rand() - 0.5) * w * 0.28 * level
        const stretch = rand() < 0.18
        c.drawImage(img, x, y, stretch ? sw * 0.06 : sw, sh, x + dx, y, sw, sh)
        if (i % 3 === 0) {
          c.fillStyle = i % 2 ? 'rgba(255,70,26,.54)' : 'rgba(250,251,251,.55)'
          c.fillRect(x + dx, y, sw * rand(), Math.max(1, sh * 0.08))
        }
      }
      for (let i = 0; i < level * 9; i++) {
        const x = rand() * w * 0.9,
          y = rand() * h
        for (let j = 0; j < 9; j++) {
          const sy = y + rand() * h * 0.052 * size,
            sw = rand() * w * 0.22
          const dx = (rand() - 0.5) * w * 0.18
          c.drawImage(img, x, sy, sw, 2, x + dx, sy, sw, 2)
        }
      }
    }
    if (effect === 'Static') this.film(c, time, power * 0.67)
    return c.canvas
  }

  private film(c: Ctx, time: number, a: number) {
    c.save()
    c.globalAlpha = Math.min(1, a)
    c.translate(-Math.floor(time * 650) % 320, -Math.floor(time * 384) % 320)
    c.fillStyle = c.createPattern(this.texture, 'repeat')!
    c.fillRect(0, 0, c.canvas.width + 320, c.canvas.height + 320)
    c.restore()
  }

  draw(ctx: Ctx, session: Session, t: number, solo?: number) {
    const { track, sequence } = session
    const { step, elapsed, n, start, section, pattern, beat } = position(session, t)
    const { pads, scene, hit, pan } = performanceAt(session, beat)
    const steps = sequence.patterns[pattern].steps
    const { width: w, height: h } = ctx.canvas
    if (this.source.canvas.width !== w || this.source.canvas.height !== h) {
      for (const c of [this.source, this.layer, this.split]) {
        c.canvas.width = w
        c.canvas.height = h
      }
    }
    const rhythm = (t * scene.bpm) / 60
    const kick = (level(track, 'Kick', t) * scene.kick) / 100
    const bass = (level(track, 'Bass', t) * scene.bass) / 100
    const snare = (level(track, 'Snare', t) * scene.snare) / 100
    const hats = (level(track, 'Hats', t) * scene.hats) / 100
    const drive = bass + snare + hats * 0.35
    const cam = motion(scene.camera, (rhythm * tau) / 16)
    const travel = scene.travel / 100
    const u = Math.min(w / 1280, h / 720)
    ctx.fillStyle = '#0a0a0b'
    ctx.fillRect(0, 0, w, h)
    const active = (mask: number) =>
      pads.flatMap((p, i) => (p.image && !p.muted && mask & (1 << i) ? [i] : []))
    const current =
      solo == null ? active(hit == null ? steps[step] : 1 << hit) : pads[solo]?.image ? [solo] : []
    const last = section > 0 && n === 0 ? position(session, start - 0.00001) : null
    const previous = active(
      last ? sequence.patterns[last.pattern].steps[last.step] : steps[(step + 15) % 16],
    )
    const changed = (n > 0 || section > 0) && solo == null && hit == null && current[0] !== previous[0]
    const phase = changed ? Math.max(0, 1 - elapsed / Math.min(0.18, 21 / scene.bpm)) ** 2 : 0
    const transition = scene.transition
    const drawPlane = (index: number, rank: number, alpha: number, background = false) => {
      const p = pads[index],
        image = p.image!
      const key = p.look + ':' + p.contrast
      let frame = this.grading.get(image)
      if (frame?.key !== key) {
        frame = { key, image: grade(p) }
        this.grading.set(image, frame)
      }
      const wave = motion(p.motion, (rhythm * tau) / 12 + index)
      const z = 1.2 - p.depth * 0.01 + 0.56 * rank
      const focal = 1.75
      const projection = focal / (focal + z - cam[2] * travel * 0.48)
      const moveX = (cam[0] * travel * 0.21 + wave[0] * 0.046 + pan.x * 0.5) * projection
      const moveY = (cam[1] * travel * 0.14 + wave[1] * 0.04 + pan.y * 0.5) * projection
      const punch = kick * 0.15 + (transition === 'Zoom' && !background ? phase * 0.43 : 0)
      const size =
        1 +
        Math.abs(moveX) * 2 +
        Math.abs(moveY) * 2 +
        (wave[2] + 1) * 0.046 +
        punch +
        Math.max(0, projection - 0.7) * travel * 0.5 +
        p.zoom * 0.012
      const c = this.source
      c.fillStyle = '#0a0a0b'
      c.fillRect(0, 0, w, h)
      const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * size
      const iw = image.naturalWidth * scale,
        ih = image.naturalHeight * scale
      const x = (w - iw) * 0.5 + moveX * w + p.x * w,
        y = (h - ih) * 0.5 + moveY * h + p.y * h
      c.drawImage(frame.image, x, y, iw, ih)
      const result = this.distort(
        p,
        t,
        drive,
        transition === 'Glitch' && !background ? phase * 0.94 : 0,
      )
      ctx.save()
      ctx.globalAlpha = alpha
      if (background || current.length < 2 || rank === current.length - 1) {
        ctx.drawImage(result, 0, 0)
      } else {
        const factor = Math.min(1.09, projection * 1.02 + 0.05)
        const dw = w * factor,
          dh = h * factor
        ctx.translate(w * (0.5 + moveX * 1.7 + (rank % 2 ? 0.14 : -0.07)), h * (0.5 + moveY * 1.4))
        ctx.rotate((wave[0] + cam[0] * travel) * 0.058)
        ctx.transform(1, cam[0] * travel * 0.11, 0, 1, 0, 0)
        ctx.shadowColor = '#0009'
        ctx.shadowBlur = 30 * u
        ctx.drawImage(result, -dw / 2, -dh / 2, dw, dh)
        ctx.shadowBlur = 0
        if (scene.trackers) {
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 1.3 * u
          brackets(ctx, -dw / 2, -dh / 2, dw, dh, 30 * u)
          ctx.font = `500 ${14 * u}px Plex,monospace`
          ctx.fillStyle = '#0a0a0bd9'
          ctx.fillRect(-dw / 2, -dh / 2 - 24 * u, 210 * u, 24 * u)
          ctx.fillStyle = '#eee'
          ctx.fillText(
            `${two(index + 1)}  ${p.name.slice(0, 9).toUpperCase()}  Z:${z.toFixed(2)}`,
            -dw / 2 + 5 * u,
            -dh / 2 - 7 * u,
          )
        }
      }
      ctx.restore()
    }
    const fade = transition === 'Dissolve' ? phase : 0
    if (fade && previous.length) drawPlane(previous[0], 0, 1, true)
    for (let i = current.length - 1; i >= 0; i--) drawPlane(current[i], i, 1 - fade)
    if (scene.grain) this.film(ctx, t, scene.grain * 0.002)
    if (scene.trackers && current.length) {
      const i = current[0],
        p = pads[i]
      const unit = Math.max(u, Math.min(w, h) / 980)
      const small = Math.max(1, unit * 1.5)
      const m = unit * 27
      ctx.save()
      ctx.lineWidth = small
      ctx.shadowColor = '#0008'
      ctx.shadowBlur = 2 * unit
      ctx.strokeStyle = 'rgba(255,255,255,.9)'
      brackets(ctx, m, m, w - 2 * m, h - 2 * m, 26 * unit)
      ctx.fillStyle = 'white'
      const x = w * (0.58 + cam[0] * 0.065),
        y = h * (0.43 + cam[1] * 0.055)
      brackets(ctx, x - 53 * unit, y - 42 * unit, 106 * unit, 84 * unit, 14 * unit)
      for (const [x, y] of [
        [0.12, 0.34],
        [0.86, 0.67],
        [0.32, 0.75],
        [0.74, 0.21],
      ]) {
        const xx = x * w + cam[0] * 24 * unit,
          yy = y * h + cam[1] * 18 * unit
        ctx.fillRect(xx - 7 * unit, yy, 14 * unit, small)
        ctx.fillRect(xx, yy - 7 * unit, small, 14 * unit)
      }
      ctx.font = `500 ${16 * unit}px Plex,monospace`
      const tag = (value: string, x: number, y: number, right = false) => {
        const ww = ctx.measureText(value).width + 16 * unit
        if (right) x -= ww
        ctx.fillStyle = 'rgba(12,12,13,.82)'
        ctx.fillRect(x, y - 18 * unit, ww, 26 * unit)
        ctx.fillStyle = '#f9f8f7'
        ctx.fillText(value, x + 8 * unit, y)
      }
      tag(`${two(i + 1)}  /  ${p.name.slice(0, 12).toUpperCase()}`, m * 1.6, m * 2.22)
      tag(`${two(step + 1)} : 16`, w - m * 1.6, h - m * 1.62, true)
      for (let j = 0; j < 22; j++) {
        ctx.fillStyle = '#fafaf9'
        const v = (2 + Math.abs(Math.sin(j * 3.47 + t * 5)) ** 3 * (9 + drive * 24)) * unit
        ctx.fillRect(m * 1.6 + j * 5 * unit, h - m * 1.62 - v / 2, unit * 2.5, v)
      }
      ctx.restore()
    }
    drawTitles(ctx, sequence.titles, beat)
  }
}
