import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { withEditor } from './browser.mjs'

const fps = 30
const stills = process.argv.includes('--stills')
const out = 'renders'
mkdirSync(out, { recursive: true })
const audio = existsSync('tools/afterimage.wav')
  ? 'tools/afterimage.wav'
  : 'public/media/afterimage.mp3'

async function prepare() {
  const { sample } = await import('/src/project.ts')
  const { Renderer } = await import('/src/renderer.ts')
  const s = await sample()
  const renderer = new Renderer()
  const W = 1920,
    H = 1080
  function canvas() {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    return c.getContext('2d', { alpha: false })
  }
  const ctx = canvas(),
    live = canvas()
  const mark = new Image()
  mark.src = './mark.svg'
  await mark.decode()
  const clamp = (x) => Math.min(1, Math.max(0, x))
  const out = (x) => 1 - (1 - clamp(x)) ** 4
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x))
  const text = (txt, x, y, size, color = '#faf9f6', weight = 640, mono = false) => {
    ctx.font = `${mono ? 500 : weight} ${size}px ${mono ? 'Plex' : 'Inter'}`
    ctx.letterSpacing = mono ? '2px' : `${-size * 0.062}px`
    ctx.fillStyle = color
    ctx.fillText(txt, x, y)
  }
  function title(t, lines, x, y) {
    ctx.save()
    const a = out(t * 3.9)
    ctx.translate(x - 84 * (1 - a), y + 28 * (1 - a))
    ctx.globalAlpha = a
    ctx.drawImage(mark, 0, -65, 52, 46)
    text('PHASECUT', 76, -27, 35, '#fff', 500, true)
    lines.forEach((line, j) => {
      const show = out((t - j * 0.075) * 3.8)
      ctx.save()
      ctx.beginPath()
      ctx.rect(-10, 147 * j - 5, 1600, 153)
      ctx.clip()
      ctx.translate(0, 147 * j + (1 - show) * 155)
      text(line, 0, 128, 154, 'white', 675)
      ctx.restore()
    })
    ctx.restore()
  }
  function logo(t, sub) {
    const q = out(t * 4.7)
    ctx.save()
    ctx.translate(W / 2, H / 2 + (sub ? -38 : 0))
    ctx.scale(0.92 + 0.08 * q, 0.92 + 0.08 * q)
    ctx.globalAlpha = q
    ctx.drawImage(mark, -477, -86, 194, 172)
    text('Phasecut', -252, 73, 188, '#fff', 720)
    if (sub) {
      ctx.textAlign = 'center'
      ctx.globalAlpha = out((t - 0.19) * 4)
      text('PLAY IMAGES LIKE AN INSTRUMENT', 0, 172, 34, '#e9e9e9', 500, true)
    }
    ctx.restore()
  }
  function panel(img, x, y, w, t, frame = true) {
    const h = (w * img.height) / img.width
    const a = out(t * 4)
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2 + (1 - a) * 125)
    ctx.scale(0.92 + 0.08 * a, 0.92 + 0.08 * a)
    ctx.globalAlpha = a
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, frame ? 22 : 0)
    ctx.shadowColor = '#000b'
    ctx.shadowBlur = 90
    ctx.fillStyle = '#111'
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.clip()
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    if (frame) {
      ctx.strokeStyle = '#ffffff48'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    ctx.restore()
  }
  function darken(left, right) {
    const grad = ctx.createLinearGradient(0, 0, W, 0)
    grad.addColorStop(0, `rgba(4,4,6,${left})`)
    grad.addColorStop(1, `rgba(4,4,6,${right})`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
  }
  const mix = (i) =>
    Math.round(16 + 78 * ease((i - 369) / 31) - 52 * ease((i - 411) / 16) + 45 * ease((i - 449) / 17))
  const lead = { ...s.pads[0] }
  window.compose = async (i, picture) => {
    const t = i / 30
    const shot = picture ? new Image() : null
    if (shot) {
      shot.src = picture
      await shot.decode()
    }
    const fx = t >= 12 && t < 16
    const single = fx ? 0 : t >= 23 ? 0 : undefined
    s.pads[0] = {
      ...lead,
      amount: fx ? mix(i) : lead.amount,
      effect: fx && i >= 420 ? 'RGB split' : 'Slice',
    }
    s.scene.trackers = t < 2 || (t >= 8 && t < 10) || (t >= 16 && t < 23)
    s.sequence.patterns[0].steps[10] = t >= 10.9 ? 160 : 32
    s.sequence.patterns[0].steps[12] = t >= 11.12 ? 192 : 64
    s.sequence.patterns[0].steps[13] = t >= 11.35 ? 193 : 65
    renderer.draw(live, s, t, single)
    ctx.drawImage(live.canvas, 0, 0)
    if (t >= 2 && t < 4) {
      darken(0.79, 0.8)
      logo(t - 2, true)
    } else if (t >= 4 && t < 6) {
      darken(0.95, 0.18)
      title(t - 4, ['Eight', 'images.'], 173, 406)
      const width = 506 + 13 * (t - 4)
      panel(shot, 1070, 540 - (width * shot.height) / shot.width / 2, width, t - 4)
    } else if (t >= 6 && t < 8) {
      darken(0.88, 0.48)
      title(t - 6, ['One track.'], 154, 372)
      panel(shot, 145, 584, 1630, t - 6)
    } else if (t >= 8 && t < 10) {
      const z = 1 + 0.15 * (1 - out((t - 8) * 2.9))
      ctx.drawImage(shot, ((1 - z) * W) / 2, ((1 - z) * H) / 2, W * z, H * z)
    } else if (t >= 10 && t < 12) {
      darken(0.92, 0.52)
      title(t - 10, ['16 steps.'], 150, 224)
      panel(shot, 137, 426, 1646, t - 10)
    } else if (fx) {
      darken(0.93, 0.03)
      title(t - 12, ['Live FX.'], 120, 350)
      panel(shot, 125, 574, 665, t - 12)
    } else if (t >= 23) {
      darken(0.95, 0.98)
      logo(t - 23, false)
    }
    const cut = [2, 4, 6, 8, 10, 12, 16, 23].some((time) => Math.abs(i - time * 30) < 3)
    if (cut) {
      for (let j = 0; j < 13; j++) {
        const y = (i * 37 + j * 291) % H
        const dx = 190 * Math.sin(i * 1.54 + j * 11.1)
        const h = 2 + (((i + j) * 35) % 41)
        ctx.drawImage(ctx.canvas, 0, y, W, h, dx, y, W, h)
      }
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.965).split(',')[1]
  }
  window.mix = mix
  let now = 0
  Object.defineProperty(AudioContext.prototype, 'currentTime', {
    get() {
      return now
    },
  })
  window.tick = async (i) => {
    now = i / 30
    if (i >= 360 && i < 480) {
      const slider = document.querySelector('input[aria-label="Intensity"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, '' + mix(i))
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }
}

await withEditor(
  async (page) => {
    await page.evaluate(prepare)
    await page.addStyleTag({
      content: `*{transition:none!important} .pointer{position:fixed;z-index:99;pointer-events:none;filter:drop-shadow(1px 2px 3px #0008)}`,
    })
    await page.evaluate(() => {
      const node = document.createElement('div')
      node.className = 'pointer'
      node.innerHTML =
        '<svg viewBox="0 0 26 30" style="width:22px;height:25px"><path d="M2 2 L22 16 L13 17 L9 27 Z" fill="white" stroke="#151515" stroke-width="1.7" stroke-linejoin="round"/></svg>'
      node.hidden = true
      document.body.append(node)
    })
    const rect = async (selector) => page.locator(selector).first().boundingBox()
    const bank = await rect('.bank')
    const transport = await rect('.transport')
    const grid = await rect('.sequencer')
    const fx = await rect('.controls section')
    fx.x -= 15
    fx.width += 30
    const screenshot = async (clip) =>
      'data:image/png;base64,' +
      (await page.screenshot({ type: 'png', clip }).then((b) => b.toString('base64')))
    const pads = await screenshot(bank)
    await page.locator('.play').click()
    await page.mouse.move(0, 0)
    const ff = stills
      ? null
      : spawn(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-framerate',
            String(fps),
            '-vcodec',
            'mjpeg',
            '-i',
            '-',
            '-i',
            audio,
            '-vf',
            'scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
            '-color_primaries',
            'bt709',
            '-color_trc',
            'bt709',
            '-colorspace',
            'bt709',
            '-c:v',
            'libx264',
            '-profile:v',
            'high',
            '-preset',
            'fast',
            '-crf',
            '16',
            '-maxrate',
            '22M',
            '-bufsize',
            '38M',
            '-g',
            '60',
            '-bf',
            '2',
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-ar',
            '48000',
            '-ac',
            '2',
            '-movflags',
            '+faststart',
            '-t',
            '24',
            `${out}/phasecut.mp4`,
          ],
          { stdio: ['pipe', 'inherit', 'inherit'] },
        )
    for (let i = 0; i < 720; i++) {
      if ([327, 334, 341].includes(i))
        await page.locator(`[data-cell="7-${i === 327 ? 10 : 11 + (i - 327) / 7}"]`).click()
      if (i === 420) await page.getByLabel('Glitch style').selectOption('RGB split')
      if (
        stills &&
        ![
          0, 22, 40, 52, 83, 150, 202, 228, 247, 275, 318, 343, 372, 402, 440, 472, 502, 530, 561, 589,
          620, 650, 678, 705,
        ].includes(i)
      )
        continue
      let img
      if (i >= 120 && i < 180) img = pads
      if (i >= 180 && i < 480) {
        await page.evaluate((i) => window.tick(i), i)
        await page.evaluate((i) => {
          const cursor = document.querySelector('.pointer')
          const lerp = (x, y, a) => x + (y - x) * Math.max(0, Math.min(1, a))
          cursor.hidden = i < 300
          if (i >= 300 && i < 360) {
            const rect = (n) => document.querySelector(`[data-cell="7-${n}"]`).getBoundingClientRect()
            const r = rect(10)
            cursor.style.left = `${r.x + r.width * 0.5 + lerp(-90, 0, (i - 307) / 20) + lerp(0, rect(12).x - r.x, (i - 327) / 7) + lerp(0, rect(13).x - rect(12).x, (i - 334) / 7)}px`
            cursor.style.top = `${r.top + r.height * 0.45 + lerp(-75, 0, (i - 308) / 19)}px`
          } else if (i >= 360) {
            const r = document.querySelector('input[aria-label="Intensity"]').getBoundingClientRect()
            cursor.style.left = `${r.x + (window.mix(i) / 100) * (r.width - 10) + 5}px`
            cursor.style.top = `${r.y + r.height / 2}px`
          }
        }, i)
        img = await screenshot(i < 240 ? transport : i < 300 ? undefined : i < 360 ? grid : fx)
      }
      const bytes = Buffer.from(
        await page.evaluate(([i, img]) => window.compose(i, img), [i, img]),
        'base64',
      )
      if (stills) writeFileSync(`${out}/${i}.jpg`, bytes)
      else if (!ff.stdin.write(bytes)) await once(ff.stdin, 'drain')
      if (!stills && i % 120 === 0) console.log(`Rendered ${i / fps} s`)
    }
    if (ff) {
      ff.stdin.end()
      const [code] = await once(ff, 'exit')
      if (code !== 0) throw new Error(`ffmpeg exit ${code}`)
    }
  },
  { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 },
)
