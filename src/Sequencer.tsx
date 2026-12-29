import { memo, useRef, type ReactNode } from 'react'
import { Eraser, Eye, EyeOff, Shuffle } from 'lucide-react'
import { Select, two } from './controls'
import { clocks, shuffle, writeSteps, type Session } from './project'

type SequenceProps = {
  session: Session
  edit: (patch: Partial<Session>, key?: string) => void
  step: number
  index: number
  nav: ReactNode
  selected: number
  choose: (index: number) => void
}

export const Sequencer = memo(function Sequencer({
  session,
  edit,
  step,
  index,
  nav,
  selected,
  choose,
}: SequenceProps) {
  const { scene, sequence, pads } = session
  const pattern = sequence.patterns[index].steps
  const update = (steps: number[], key?: string) =>
    edit({ sequence: writeSteps(sequence, index, steps) }, key)
  const paint = useRef<{ on: boolean; id: number } | null>(null)
  const cells = useRef(pattern)
  cells.current = pattern
  const draw = (r: number, col: number) => {
    const bit = 1 << r
    const next = cells.current.slice()
    next[col] = paint.current?.on ? next[col] | bit : next[col] & ~bit
    if (next[col] !== cells.current[col]) {
      cells.current = next
      update(next, `paint${paint.current?.id}`)
    }
  }
  return (
    <section className="sequencer">
      <div className="section-heading">
        {nav}
        <span className="pattern-name">{sequence.patterns[index].name || `Pattern ${index + 1}`}</span>
        <span className="counter">
          <b>{two(step + 1)}</b>
          <span>/</span>16
        </span>
        <div className="spacer" />
        <span className="rate-title">Step rate</span>
        <Select
          name="Step rate"
          values={clocks}
          value={scene.clock}
          onChange={(clock) => edit({ scene: { ...scene, clock } })}
        />
        <span className="divider" />
        <button className="quiet" title="Randomize pattern (R)" onClick={() => update(shuffle(pads))}>
          <Shuffle />
          Randomize
        </button>
        <button className="quiet" title="Clear pattern" onClick={() => update(pattern.map(() => 0))}>
          <Eraser />
          Clear
        </button>
      </div>
      <div
        className="grid"
        onPointerUp={() => (paint.current = null)}
        onPointerCancel={() => (paint.current = null)}
      >
        <div className="steps">
          {pattern.map((_, j) => (
            <span key={j} className={j === step ? 'current' : ''}>
              {two(j + 1)}
            </span>
          ))}
        </div>
        {pads.map((pad, i) => (
          <div
            key={i}
            className={`lane ${pad.muted ? 'muted' : ''} ${i === selected ? 'selected' : ''}`}
          >
            <div className="lane-name">
              <button onClick={() => choose(i)}>
                <span>{two(i + 1)}</span>
                <span>{pad.name}</span>
              </button>
              <button
                aria-label={`${pad.muted ? 'Unmute' : 'Mute'} ${pad.name}`}
                title={pad.muted ? 'Unmute pad' : 'Mute pad'}
                onClick={() =>
                  edit({ pads: pads.map((p, j) => (j === i ? { ...p, muted: !p.muted } : p)) })
                }
              >
                {pad.muted ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <div className="cells">
              {pattern.map((bits, j) => (
                <button
                  key={j}
                  data-cell={`${i}-${j}`}
                  aria-label={`${pad.name}, step ${j + 1}`}
                  className={j === step ? 'current' : ''}
                  aria-pressed={!!(bits & (1 << i))}
                  onClick={(e) => {
                    if (e.detail === 0) {
                      paint.current = { on: !(bits & (1 << i)), id: performance.now() }
                      draw(i, j)
                      paint.current = null
                    }
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.currentTarget.setPointerCapture(e.pointerId)
                    paint.current = { on: !(bits & (1 << i)), id: performance.now() }
                    draw(i, j)
                  }}
                  onPointerMove={(e) => {
                    if (!paint.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                    const cell = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.getAttribute('data-cell')
                    if (cell) {
                      const [row, col] = cell.split('-').map(Number)
                      draw(row, col)
                    }
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
})
