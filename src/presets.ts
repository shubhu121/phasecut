import { presetSchema, type Session } from './project'

const marker = '#preset='
export async function presetURL(session: Session, includeTitles: boolean) {
  const preset = presetSchema.parse({
    version: 1,
    scene: session.scene,
    pads: session.pads,
    sequence: { ...session.sequence, titles: includeTitles ? session.sequence.titles : [] },
  })
  const input = new Blob([JSON.stringify(preset)]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(input).arrayBuffer())
  if (bytes.length > 5900)
    throw new Error('This preset is too large for a link. Reduce patterns or omit titles.')
  const encoded = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  return `${location.origin}${location.pathname}${marker}${encoded}`
}

export async function readPreset(url: string) {
  const hash = new URL(url.trim(), location.href).hash
  const value = hash.slice(marker.length)
  if (!hash.startsWith(marker) || !value || value.length > 8000 || !/^[\w-]+$/.test(value))
    throw new Error('Invalid preset')
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const text = new TextDecoder()
  let json = ''
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    json += text.decode(chunk.value, { stream: true })
    if (json.length > 100000) {
      await reader.cancel()
      throw new Error('Preset too large')
    }
  }
  return presetSchema.parse(JSON.parse(json + text.decode()))
}

export function remix(session: Session, preset: Awaited<ReturnType<typeof readPreset>>): Session {
  return {
    ...session,
    scene: preset.scene,
    sequence: preset.sequence,
    take: [],
    takeEnabled: true,
    pads: session.pads.map((p, i) => ({ ...p, ...preset.pads[i] })),
  }
}
