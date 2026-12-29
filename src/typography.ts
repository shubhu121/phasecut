import type { Title } from './project'

function layout(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word
      if (line && ctx.measureText(next).width > width) {
        lines.push(line)
        line = word
      } else line = next
    }
    if (line) lines.push(line)
  }
  return lines
}

export function drawTitles(ctx: CanvasRenderingContext2D, titles: Title[], beat: number) {
  const { width: w, height: h } = ctx.canvas
  for (const cue of titles) {
    const age = beat - cue.beat
    if (age < -1e-7 || age >= cue.duration || !cue.text.trim()) continue
    ctx.save()
    const isShort = w < h
    const safeW = w * (isShort ? 0.75 : 0.82)
    const safeH = h * (isShort ? 0.52 : 0.68)
    const mono = cue.face === 'Mono'
    const face = mono
      ? '500 100px Plex, monospace'
      : cue.face === 'Serif'
        ? 'italic bold 100px Georgia, serif'
        : '850 100px Inter, sans-serif'
    ctx.font = face
    ctx.letterSpacing = mono ? '1px' : '-3px'
    const size = Math.min(w, h) * cue.size * 0.0027
    const lines = layout(ctx, cue.text, (safeW * 100) / size)
    const scale = Math.min(
      size / 100,
      safeW / Math.max(1, ...lines.map((l) => ctx.measureText(l).width)),
      safeH / (lines.length * 112),
    )
    const span = lines.length * 112 * scale
    const center = isShort ? h * 0.46 : h * 0.5
    const y =
      cue.placement === 'Top'
        ? center - (safeH - span) / 2
        : cue.placement === 'Bottom'
          ? center + (safeH - span) / 2
          : center
    const phase = Math.max(0, age) % 1
    let zoom = 1,
      dx = 0,
      dy = 0
    if (cue.animation === 'Punch') zoom = 0.9 + 0.1 * Math.exp(-phase * 8)
    if (cue.animation === 'Slide') dy = scale * 44 * Math.max(0, 1 - phase * 3) ** 3
    if (cue.animation === 'Flicker' && phase < 0.19) {
      dx = scale * 9 * Math.sin(phase * 120)
      ctx.globalAlpha = 0.8 + 0.2 * Math.cos(phase * 99)
    }
    ctx.translate(w * (isShort ? 0.47 : 0.5) + dx, y + dy)
    ctx.scale(scale * zoom, scale * zoom)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0,0,0,.76)'
    ctx.shadowBlur = Math.max(2, scale * 14)
    ctx.shadowOffsetY = scale * 3
    ctx.fillStyle = cue.color
    const total = Array.from(lines.join('')).length
    let visible =
      cue.animation === 'Reveal' ? Math.max(1, Math.ceil((total * age) / (cue.duration * 0.75))) : total
    for (const [i, line] of lines.entries()) {
      const glyphs = Array.from(line)
      const part = glyphs.slice(0, Math.max(0, visible)).join('')
      ctx.fillText(
        part,
        (ctx.measureText(part).width - ctx.measureText(line).width) / 2,
        (i - (lines.length - 1) / 2) * 112,
      )
      visible -= glyphs.length
    }
    ctx.restore()
  }
}
