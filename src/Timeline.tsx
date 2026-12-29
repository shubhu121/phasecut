import { useMemo, useRef, useState, type ReactNode } from 'react'
import { AudioLines, Copy, Grid2x2, ListMusic, Plus, Scissors, Trash2, Type } from 'lucide-react'
import { Select, Waveform, two, NumberField } from './controls'
import { animations, faces, placements, position, type Edit, type Session, type Title } from './project'
import { Sequencer } from './Sequencer'
import { TakeEditor } from './TakeEditor'

const modes = ['Sequencer', 'Arrange', 'Titles', 'Take'] as const
export type Mode = (typeof modes)[number]
type TimelineProps = {
  session: Session
  time: number
  selected: number
  choose: (i: number) => void
  edit: Edit
  mode: Mode
  view: (mode: Mode) => void
  seek: (seconds: number) => void
  record: () => void
  recording: boolean
  replay: () => void
}
type Panel = {
  session: Session
  time: number
  edit: Edit
  seek: (seconds: number) => void
  nav: ReactNode
}

export function Timeline(props: TimelineProps) {
  const { session, selected, choose, time, edit, mode, view, recording } = props
  const { step, pattern } = position(session, time)
  const nav = useMemo(
    () => (
      <nav className="mode-tabs" aria-label="Timeline">
        {modes.map((item, i) => (
          <button
            key={item}
            aria-label={item}
            disabled={recording && item !== 'Take'}
            onClick={() => view(item)}
            aria-pressed={mode === item}
          >
            {[<Grid2x2 />, <ListMusic />, <Type />, <AudioLines />][i]}
            {item}
            {item === 'Take' && session.take.length > 0 && <i className={recording ? 'rec-dot' : ''} />}
          </button>
        ))}
      </nav>
    ),
    [mode, view, recording, session.take.length > 0],
  )
  if (mode === 'Sequencer')
    return <Sequencer {...{ session, selected, choose, edit, step, nav }} index={pattern} />
  const panel = { ...props, nav }
  if (mode === 'Arrange') return <Arranger {...panel} />
  if (mode === 'Titles') return <Titles {...panel} />
  return <TakeEditor {...panel} />
}

const totalBeats = (s: Session) => (s.track.buffer.duration * s.scene.bpm) / 60
const tint = (i: number) => ['#ff6844', '#76c9b5', '#b09af5', '#e7b65d', '#6daef3'][i % 5]

function Arranger({ session, time, seek, edit, nav, view }: Panel & { view: (mode: Mode) => void }) {
  const { sequence, track, scene } = session
  const { sections, patterns } = sequence
  const { section, pattern, beat } = position(session, time)
  const current = sections[section]
  const total = totalBeats(session)
  const goto = (beat: number) => seek((beat * 60) / scene.bpm)
  const lastBeat = Math.ceil(total) - 1
  const end = sections[section + 1]?.beat ?? total
  const drag = useRef<number | null>(null)
  const update = (i: number, changes: Partial<typeof current>, key?: string) => {
    edit(
      {
        sequence: {
          ...sequence,
          sections: sections.map((s, j) => (i === j ? { ...s, ...changes } : s)),
        },
      },
      key,
    )
  }
  const relocate = (i: number, value: number) => {
    const lo = sections[i - 1].beat + 1
    const hi = Math.min(lastBeat, (sections[i + 1]?.beat ?? Infinity) - 1)
    if (hi < lo) return
    const next = Math.min(hi, Math.max(lo, Math.round(value)))
    if (next !== sections[i].beat) update(i, { beat: next }, 'section' + i)
    goto(next)
  }
  const snapped = Math.round(beat)
  const free = (n: number) => n > 0 && n <= lastBeat && !sections.some((s) => s.beat === n)
  const cut = free(snapped)
    ? snapped
    : [current.beat + 16, Math.floor((current.beat + end) / 2), current.beat + 1].find(
        (n) => n < end && free(n),
      )
  const duplicate = (start?: number) => {
    const index = patterns.length
    const name = ['Intro', 'Verse', 'Drop', 'Bridge', 'Outro'][index] ?? `Pattern ${index + 1}`
    const next = [...patterns, { name, steps: patterns[pattern].steps.slice() }]
    const chain =
      start === undefined
        ? sections.map((s, i) => (i === section ? { ...s, pattern: index } : s))
        : [...sections, { beat: start, pattern: index }].sort((a, b) => a.beat - b.beat)
    edit({ sequence: { ...sequence, patterns: next, sections: chain } })
    if (start !== undefined) goto(start)
  }
  const links = sections.filter((s) => s.pattern === pattern).length
  return (
    <section className="sequencer editor-panel">
      <div className="section-heading">
        {nav}
        <div className="spacer" />
        <button
          className="plain compact"
          disabled={cut == null || patterns.length >= 64 || sections.length >= 128}
          onClick={() => duplicate(cut)}
          title="Split at the playhead, or add a new region if already on a boundary"
        >
          <Scissors />
          Add section {cut != null && <span>· Beat {cut + 1}</span>}
        </button>
      </div>
      <div className="panel-content">
        <div className="song-lane">
          <Waveform track={track} time={time} seek={seek} />
          <div className="regions">
            {sections.map((s, i) => {
              if (s.beat >= total) return null
              const name = patterns[s.pattern].name || `Pattern ${s.pattern + 1}`
              const right = Math.min(total, sections[i + 1]?.beat ?? total)
              return (
                <div
                  className="region"
                  key={i}
                  style={{
                    left: `${(s.beat * 100) / total}%`,
                    width: `${((right - s.beat) * 100) / total}%`,
                    color: tint(s.pattern),
                  }}
                >
                  <button
                    aria-label={`Section ${i + 1}: ${name}`}
                    title={`${name} · Beat ${s.beat + 1}`}
                    aria-pressed={i === section}
                    onClick={() => goto(s.beat)}
                  >
                    <small>{two(i + 1)}</small>
                    {name}
                  </button>
                  {i > 0 && (
                    <button
                      className="edge"
                      aria-label={`Move section ${i + 1}`}
                      title="Drag to move cut"
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId)
                        drag.current = i
                        goto(s.beat)
                      }}
                      onPointerMove={(e) => {
                        if (drag.current !== i || !e.currentTarget.hasPointerCapture(e.pointerId))
                          return
                        const r = e.currentTarget.closest('.regions')!.getBoundingClientRect()
                        relocate(i, ((e.clientX - r.left) / r.width) * total)
                      }}
                      onPointerUp={() => (drag.current = null)}
                      onPointerCancel={() => (drag.current = null)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                          e.stopPropagation()
                          e.preventDefault()
                          relocate(i, s.beat + (e.key === 'ArrowLeft' ? -1 : 1))
                        }
                      }}
                    />
                  )}
                </div>
              )
            })}
          </div>
          <div className="needle" style={{ left: `${(beat * 100) / total}%` }} />
        </div>
        <div className="tool-row">
          <label>
            Pattern
            <select
              aria-label="Section pattern"
              value={pattern}
              onChange={(e) => update(section, { pattern: +e.target.value })}
            >
              {patterns.map((p, i) => (
                <option key={i} value={i}>
                  {two(i + 1)} · {p.name || 'Untitled'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Name
            <input
              aria-label="Pattern name"
              maxLength={32}
              value={patterns[pattern].name}
              onChange={(e) =>
                edit(
                  {
                    sequence: {
                      ...sequence,
                      patterns: patterns.map((p, i) =>
                        i === pattern ? { ...p, name: e.target.value } : p,
                      ),
                    },
                  },
                  'pattern-name' + pattern,
                )
              }
            />
          </label>
          <NumberField
            name="Start beat"
            value={current.beat + 1}
            min={section ? sections[section - 1].beat + 2 : 1}
            disabled={!section}
            max={Math.min(lastBeat + 1, sections[section + 1]?.beat ?? lastBeat + 1)}
            change={(v) => relocate(section, v - 1)}
          />
          <button className="plain compact" onClick={() => view('Sequencer')}>
            <Grid2x2 />
            Edit steps
          </button>
          <button
            className="quiet copy-pattern"
            disabled={patterns.length >= 64}
            onClick={() => duplicate()}
            title="Make an independent copy for this section"
            aria-label="Make copy"
          >
            <Copy />
            <span>Make copy</span>
          </button>
          <button
            className="icon-btn"
            aria-label="Remove section"
            title="Remove section"
            disabled={section === 0}
            onClick={() =>
              edit({ sequence: { ...sequence, sections: sections.filter((_, i) => i !== section) } })
            }
          >
            <Trash2 />
          </button>
        </div>
        <p className="hint">
          {links > 1
            ? `Linked to ${links} sections. Edit once to change all, or make a copy.`
            : 'Click the waveform to place a cut. Each new section starts with a copy of the current pattern.'}{' '}
          {sections.length > 1 && 'Drag a divider to move it.'}
        </p>
      </div>
    </section>
  )
}

function Titles({ session, time, seek, edit, nav }: Panel) {
  const { sequence, scene } = session
  const { titles } = sequence
  const total = totalBeats(session)
  const now = (time * scene.bpm) / 60
  const [selected, select] = useState(0)
  const index = Math.min(selected, titles.length - 1)
  const cue = titles.at(index)
  const goto = (n: number) => seek((n * 60) / scene.bpm)
  const set = (titles: Title[], key?: string) => edit({ sequence: { ...sequence, titles } }, key)
  const update = (changes: Partial<Title>, key?: string) => {
    set(
      titles.map((c, i) => (i === index ? { ...c, ...changes } : c)),
      key && key + index,
    )
    if (changes.beat != null) goto(changes.beat)
  }
  const add = () => {
    const beat = Math.min(Math.ceil(total) - 1, Math.round(now))
    const start = cue && beat === cue.beat && beat + cue.duration < total ? beat + cue.duration : beat
    const fresh: Title = {
      ...(cue ?? {
        animation: 'Punch',
        face: 'Bold',
        color: '#ffffff',
        placement: 'Center',
        size: 58,
        duration: 4,
      }),
      beat: start,
      text: 'Your title',
    }
    set([...titles, fresh])
    select(titles.length)
    goto(start)
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('.cue-text')?.select()
      document
        .querySelector<HTMLElement>('.cue-list [aria-pressed=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }
  return (
    <section className="sequencer editor-panel">
      <div className="section-heading">
        {nav}
        <div className="spacer" />
        <button className="plain compact" onClick={add} disabled={titles.length >= 128}>
          <Plus />
          Add title
        </button>
      </div>
      {cue ? (
        <div className="panel-content title-tools">
          <div className="cue-list">
            {titles
              .map((c, i) => ({ c, i }))
              .sort((a, b) => a.c.beat - b.c.beat)
              .map(({ c, i }) => (
                <button
                  key={i}
                  aria-label={`Title ${i + 1}`}
                  aria-pressed={index === i}
                  className={now >= c.beat && now < c.beat + c.duration ? 'on-air' : ''}
                  onClick={() => {
                    select(i)
                    goto(c.beat)
                  }}
                >
                  <small>{c.beat + 1}</small>
                  <span>{c.text || 'Untitled'}</span>
                </button>
              ))}
          </div>
          <div className="cue-form">
            <textarea
              className="cue-text"
              maxLength={160}
              aria-label="Title text"
              placeholder="Enter a title or lyric…"
              value={cue.text}
              onChange={(e) => update({ text: e.target.value }, 'title')}
            />
            <div className="cue-settings">
              <div className="tool-row">
                <NumberField
                  name="Start beat"
                  min={1}
                  max={Math.ceil(total)}
                  step={0.25}
                  value={cue.beat + 1}
                  change={(v) => update({ beat: v - 1 })}
                />
                <NumberField
                  name="Beats"
                  min={0.25}
                  max={256}
                  step={0.25}
                  value={cue.duration}
                  change={(duration) => update({ duration })}
                />
                <Select
                  name="Text animation"
                  values={animations}
                  value={cue.animation}
                  onChange={(animation) => update({ animation })}
                />
                <button
                  className="icon-btn"
                  aria-label="Delete title"
                  title="Delete title"
                  onClick={() => set(titles.filter((_, i) => i !== index))}
                >
                  <Trash2 />
                </button>
              </div>
              <div className="tool-row">
                <Select
                  name="Typeface"
                  values={faces}
                  value={cue.face}
                  onChange={(face) => update({ face })}
                />
                <Select
                  name="Text position"
                  values={placements}
                  value={cue.placement}
                  onChange={(placement) => update({ placement })}
                />
                <label>
                  Size
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={cue.size}
                    aria-label="Text size"
                    style={{ '--value': `${(cue.size - 10) / 0.9}%` } as React.CSSProperties}
                    onChange={(e) => update({ size: +e.target.value }, 'size')}
                  />
                </label>
                <input
                  type="color"
                  aria-label="Text color"
                  value={cue.color}
                  onChange={(e) => update({ color: e.target.value }, 'color')}
                />
              </div>
              <p className="hint">
                Beat {Math.floor(now) + 1} ·{' '}
                {now >= cue.beat && now < cue.beat + cue.duration
                  ? 'On screen'
                  : 'Click a cue to preview it'}{' '}
                · Safe margins adapt to the frame.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="panel-empty">
          <Type />
          <div>
            <h3>Put words on the beat</h3>
            <p>Seek to a beat, then add a title or lyric. It will appear in the preview and export.</p>
          </div>
          <button className="plain compact" onClick={add}>
            Create first cue
          </button>
        </div>
      )}
    </section>
  )
}
