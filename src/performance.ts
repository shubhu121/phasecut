import type { Pad, Scene, Session, TakeEvent } from './project'

export function performanceAt({ pads, scene, take, takeEnabled }: Session, beat: number) {
  let hit: number | undefined
  let pan = { x: 0, y: 0 }
  if (!takeEnabled || !take.length) return { pads, scene, hit, pan }
  const styles: Partial<Pad>[] = Array.from({ length: 8 }, () => ({}))
  const mix: Partial<Scene> = {}
  for (const e of take) {
    if (e.beat > beat + 1e-7) break
    switch (e.kind) {
      case 'hit':
        hit = beat < e.beat + e.duration ? e.pad : undefined
        break
      case 'pan':
        pan = e
        break
      case 'fx':
        Object.assign(styles[e.pad], e.change)
        break
      case 'scene':
        Object.assign(mix, e.change)
        break
    }
  }
  return { pads: pads.map((p, i) => ({ ...p, ...styles[i] })), scene: { ...scene, ...mix }, hit, pan }
}

export function addEvent(events: TakeEvent[], event: TakeEvent, interval: number) {
  const next = events.slice()
  const index = next.findLastIndex((e) => e.beat <= event.beat)
  const last = next[index]
  const coalesce =
    last &&
    event.beat - last.beat < interval &&
    ((event.kind === 'pan' && last.kind === 'pan') ||
      (event.kind === 'fx' &&
        last.kind === 'fx' &&
        event.pad === last.pad &&
        Object.keys(event.change).join() === Object.keys(last.change).join()) ||
      (event.kind === 'scene' &&
        last.kind === 'scene' &&
        Object.keys(event.change).join() === Object.keys(last.change).join()))
  if (coalesce) next[index] = { ...event, beat: last.beat }
  else next.splice(index + 1, 0, event)
  return next
}
