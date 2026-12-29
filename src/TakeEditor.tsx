import { useMemo, useState, type ReactNode } from 'react'
import { AudioLines, Circle, Eraser, Eye, EyeOff, Play, Square, Trash2 } from 'lucide-react'
import { timecode, two, NumberField } from './controls'
import {
  effects,
  looks,
  motions,
  transitions,
  type Edit,
  type Session,
  type TakeEvent,
} from './project'

type Props = {
  session: Session
  time: number
  edit: Edit
  seek: (seconds: number) => void
  nav: ReactNode
  record: () => void
  recording: boolean
  replay: () => void
}
const choices: Record<string, readonly string[]> = {
  effect: effects,
  motion: motions,
  look: looks,
  camera: motions,
  transition: transitions,
}
const labels = { hit: 'Pad', fx: 'Pad FX', scene: 'Scene', pan: 'Camera' }
const colors = { hit: '#ff6844', fx: '#b09af5', scene: '#e7b65d', pan: '#76c9b5' }

function description(e: TakeEvent, pads: Session['pads']) {
  if (e.kind === 'hit') return `${two(e.pad + 1)} · ${pads[e.pad].name}`
  if (e.kind === 'pan') return `${e.x.toFixed(2)}, ${e.y.toFixed(2)}`
  return (
    (e.kind === 'fx' ? two(e.pad + 1) + ' · ' : '') +
    Object.entries(e.change)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')
  )
}

export function TakeEditor({ session, time, edit, seek, nav, record, recording, replay }: Props) {
  const { track, scene, take, takeEnabled, pads } = session
  const seconds = 60 / scene.bpm
  const total = track.buffer.duration / seconds
  const [selection, select] = useState(0)
  const index = Math.min(take.length - 1, selection)
  const event = take[index]
  const latest = take.findLastIndex((e) => e.beat <= time / seconds + 1e-7)
  const update = (value: TakeEvent) => {
    const events = take.map((e, i) => (i === index ? value : e)).sort((a, b) => a.beat - b.beat)
    select(events.indexOf(value))
    edit({ take: events })
    seek(value.beat * seconds)
  }
  const jump = (i: number) => {
    select(i)
    seek(take[i].beat * seconds)
  }
  const first = Math.max(0, Math.min(index - 30, take.length - 80))
  const markers = useMemo(
    () =>
      take.map(
        (e, i) =>
          e.beat < total && (
            <button
              key={i}
              disabled={recording}
              aria-label={`Event ${i + 1}`}
              aria-pressed={index === i && !recording}
              title={`${timecode(e.beat * seconds)} · ${description(e, pads)}`}
              style={{
                left: `${(e.beat * 100) / total}%`,
                width: `${e.kind === 'hit' ? (100 * e.duration) / total : 0}%`,
                background: colors[e.kind],
                top: `${Object.keys(labels).indexOf(e.kind) * 25}%`,
              }}
              data-index={i}
            />
          ),
      ),
    [take, total, recording, index, seconds, pads],
  )
  return (
    <section className="sequencer editor-panel">
      <div className="section-heading">
        {nav}
        <div className="spacer" />
        <button className="quiet" disabled={!event || recording} onClick={replay}>
          <Play />
          Replay
        </button>
        <button className={`plain compact record-btn ${recording ? 'active' : ''}`} onClick={record}>
          {recording ? (
            <>
              <Square fill="currentColor" />
              Stop take
            </>
          ) : (
            <>
              <Circle fill="currentColor" />
              Record take
            </>
          )}
        </button>
      </div>
      {!event && !recording ? (
        <div className="panel-empty">
          <AudioLines />
          <div>
            <h3>Record a performance</h3>
            <p>
              Start from the playhead. Tap pads, adjust effects, or drag the preview to move the camera.
              Edit your take before exporting.
            </p>
          </div>
        </div>
      ) : (
        <div className="panel-content take-content">
          <div className="event-view">
            <div className="event-labels">
              {Object.entries(labels).map(([key, label]) => (
                <span key={key} style={{ color: colors[key as TakeEvent['kind']] }}>
                  {label}
                </span>
              ))}
            </div>
            <div
              className="event-strip"
              aria-label="Performance timeline"
              onClick={(e) => {
                const index = (e.target as HTMLElement).dataset.index
                if (index != null) jump(+index)
                else if (!recording) {
                  const box = e.currentTarget.getBoundingClientRect()
                  seek(((e.clientX - box.x) / box.width) * track.buffer.duration)
                }
              }}
            >
              {markers}
              <div className="needle" style={{ left: `${(100 * time) / track.buffer.duration}%` }} />
            </div>
          </div>
          {recording ? (
            <div className="record-status">
              <i className="rec-dot" />
              Recording · {take.length} events
              <span>{latest >= 0 ? description(take[latest], pads) : 'Tap a pad or press 1–8'}</span>
              <p className="hint">
                Each tap plays for one beat. Drag the preview to pan, or change any Pad FX, Scene or
                Audio control.
              </p>
            </div>
          ) : (
            event && (
              <div className="tool-row take-tools">
                <button
                  className="icon-btn"
                  title={takeEnabled ? 'Bypass take' : 'Enable take'}
                  aria-label={takeEnabled ? 'Bypass take' : 'Enable take'}
                  onClick={() => edit({ takeEnabled: !takeEnabled })}
                >
                  {takeEnabled ? <Eye /> : <EyeOff />}
                </button>
                <select
                  aria-label="Recorded event"
                  value={index}
                  onChange={(e) => jump(+e.target.value)}
                >
                  {first > 0 && <option value={first - 1}>↑ Earlier events</option>}
                  {take.slice(first, first + 80).map((e, j) => (
                    <option key={j + first} value={j + first}>
                      {timecode(e.beat * seconds)} · {labels[e.kind]} · {description(e, pads)}
                    </option>
                  ))}
                  {first + 80 < take.length && <option value={first + 80}>↓ Later events</option>}
                </select>
                <NumberField
                  name="Beat"
                  value={event.beat + 1}
                  min={1}
                  max={Math.max(1, total + 0.999)}
                  step={0.125}
                  change={(v) => update({ ...event, beat: v - 1 })}
                />
                {(event.kind === 'hit' || event.kind === 'fx') && (
                  <select
                    aria-label="Event pad"
                    value={event.pad}
                    onChange={(e) => update({ ...event, pad: +e.target.value })}
                  >
                    {pads.map((p, i) => (
                      <option key={i} value={i}>
                        {two(i + 1)} · {p.name}
                      </option>
                    ))}
                  </select>
                )}
                {event.kind === 'hit' && (
                  <NumberField
                    name="Beats"
                    min={0.0625}
                    max={64}
                    step={0.25}
                    value={event.duration}
                    change={(duration) => update({ ...event, duration })}
                  />
                )}
                {event.kind === 'pan' &&
                  (['x', 'y'] as const).map((axis) => (
                    <NumberField
                      key={axis}
                      name={axis.toUpperCase()}
                      value={event[axis]}
                      min={-1}
                      max={1}
                      step={0.05}
                      change={(v) => update({ ...event, [axis]: v })}
                    />
                  ))}
                {(event.kind === 'fx' || event.kind === 'scene') &&
                  Object.entries(event.change).map(([key, value]) => {
                    const change = (v: string | number | boolean) =>
                      update(Object.assign({}, event, { change: { ...event.change, [key]: v } }))
                    if (typeof value === 'boolean')
                      return (
                        <button key={key} className="plain compact" onClick={() => change(!value)}>
                          {key} {value ? 'on' : 'off'}
                        </button>
                      )
                    if (typeof value === 'string')
                      return (
                        <select
                          key={key}
                          aria-label={key}
                          value={value}
                          onChange={(e) => change(e.target.value)}
                        >
                          {choices[key].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      )
                    const axis = key === 'x' || key === 'y'
                    return (
                      <NumberField
                        key={key}
                        name={key}
                        min={axis ? -1 : 0}
                        max={axis ? 1 : 100}
                        step={axis ? 0.05 : 1}
                        value={value}
                        change={change}
                      />
                    )
                  })}
                <button
                  className="icon-btn"
                  title="Delete event"
                  aria-label="Delete event"
                  onClick={() => edit({ take: take.filter((_, i) => i !== index) })}
                >
                  <Trash2 />
                </button>
                <button
                  className="quiet"
                  onClick={() => {
                    select(0)
                    edit({ take: [], takeEnabled: true })
                  }}
                >
                  <Eraser />
                  Clear take
                </button>
              </div>
            )
          )}
          {!recording && (
            <p className="hint">
              {take.length} events ·{' '}
              {takeEnabled ? 'Included in playback and export' : 'Bypassed in playback and export'} ·
              Record again to overdub. Click a marker to edit.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
