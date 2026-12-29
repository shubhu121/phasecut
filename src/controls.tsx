import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Activity,
  Aperture,
  AudioLines,
  ChevronDown,
  Film,
  Focus,
  Gauge,
  Move3D,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Zap,
} from 'lucide-react'
import { bands, level, type Track } from './audio'
import { effects, emptyPad, looks, motions, transitions, type Pad, type Scene } from './project'

export const two = (n: number) => String(n).padStart(2, '0')
export function timecode(t: number) {
  const total = Math.floor(t * 100 + 0.00001)
  return `${two(Math.floor(total / 6000))}:${two(Math.floor(total / 100) % 60)}.${two(total % 100)}`
}

export function Select<T extends string>({
  name,
  value,
  values,
  onChange,
  icon,
  disabled,
}: {
  name: string
  value: T
  values: readonly T[]
  onChange: (v: T) => void
  icon?: ReactNode
  disabled?: boolean
}) {
  return (
    <label className="select" title={name}>
      {icon}
      <span>{value}</span>
      <ChevronDown size={14} />
      <select
        disabled={disabled}
        value={value}
        aria-label={name}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Slider({
  name,
  value,
  onChange,
  meter,
}: {
  name: string
  value: number
  onChange: (n: number) => void
  meter?: number
}) {
  return (
    <label className="slider">
      <span>{name}</span>
      <input
        type="range"
        aria-label={name}
        min={0}
        max={100}
        value={value}
        style={{ '--value': `${value}%` } as CSSProperties}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>{value}</output>
      {meter !== undefined && <i style={{ transform: `scaleX(${meter})` }} />}
    </label>
  )
}

export function Inspector({
  pad,
  index,
  change,
  scene,
  configure,
  track,
  time,
}: {
  pad: Pad
  index: number
  change: (p: Partial<Pad>, key?: string) => void
  scene: Scene
  configure: (s: Partial<Scene>, key?: string) => void
  track: Track
  time: number
}) {
  const [tab, select] = useState('Pad FX')
  const controls = useRef<HTMLDivElement>(null)
  const slider = (name: string, k: 'amount' | 'speed' | 'scale' | 'depth' | 'contrast' | 'zoom') => (
    <Slider name={name} value={pad[k]} onChange={(v) => change({ [k]: v }, k)} />
  )
  const reset = () => {
    const { name, src, image, muted } = pad
    change({ ...emptyPad(), name, src, image, muted })
  }
  return (
    <aside className="inspector">
      <div className="tabs">
        {['Pad FX', 'Scene', 'Audio'].map((item, i) => (
          <button
            type="button"
            aria-pressed={tab === item}
            onClick={() => {
              select(item)
              controls.current?.scrollTo(0, 0)
            }}
            key={item}
          >
            {[<SlidersHorizontal />, <Aperture />, <AudioLines />][i]}
            {item}
          </button>
        ))}
      </div>
      <div className="controls" ref={controls} key={tab}>
        {tab === 'Pad FX' && (
          <>
            <section>
              <h3>
                <Zap />
                Glitch <span className="pad-tag">PAD {two(index + 1)}</span>
                <button aria-label="Reset pad effects" title="Reset pad effects" onClick={reset}>
                  <RotateCcw />
                </button>
              </h3>
              <Select
                name="Glitch style"
                value={pad.effect}
                values={effects}
                onChange={(effect) => change({ effect })}
                icon={<span className="slice-icon" />}
              />
              {slider('Intensity', 'amount')}
              {slider('Scale', 'scale')}
              {slider('Speed', 'speed')}
            </section>
            <section>
              <h3>
                <Palette />
                Color
              </h3>
              <Select
                name="Color treatment"
                value={pad.look}
                values={looks}
                onChange={(look) => change({ look })}
                icon={<span className="color-icon" />}
              />
              {slider('Contrast', 'contrast')}
            </section>
            <section>
              <h3>
                <Move3D />
                Motion
              </h3>
              <Select
                name="Pad motion"
                value={pad.motion}
                values={motions}
                onChange={(motion) => change({ motion })}
                icon={<Activity />}
              />
              {slider('Depth', 'depth')}
              {slider('Zoom', 'zoom')}
            </section>
          </>
        )}
        {tab === 'Scene' && (
          <>
            <section>
              <h3>
                <Film />
                Transition
              </h3>
              <Select
                name="Transition"
                value={scene.transition}
                values={transitions}
                onChange={(transition) => configure({ transition })}
              />
            </section>
            <section>
              <h3>
                <Move3D />
                Camera
              </h3>
              <Select
                name="Camera movement"
                value={scene.camera}
                values={motions}
                onChange={(camera) => configure({ camera })}
              />
              <Slider
                name="Travel"
                value={scene.travel}
                onChange={(travel) => configure({ travel }, 'travel')}
              />
            </section>
            <section>
              <h3>
                <Focus />
                Overlay
              </h3>
              <Slider
                name="Grain"
                value={scene.grain}
                onChange={(grain) => configure({ grain }, 'grain')}
              />
              <button
                className="switch"
                role="switch"
                aria-checked={scene.trackers}
                onClick={() => configure({ trackers: !scene.trackers })}
              >
                Frame trackers
                <i />
              </button>
            </section>
          </>
        )}
        {tab === 'Audio' && (
          <>
            <section>
              <h3>
                <Gauge />
                Audio response
              </h3>
              <p>Adjust how much each frequency band drives the image.</p>
            </section>
            {bands.map((b, i) => {
              const key = (['kick', 'bass', 'snare', 'hats'] as const)[i]
              return (
                <section key={key} className="band">
                  <h3>
                    {b}
                    <span>{['Punch', 'Distortion', 'Glitch', 'Texture'][i]}</span>
                  </h3>
                  <Slider
                    name="Amount"
                    value={scene[key]}
                    onChange={(value) => configure({ [key]: value }, key)}
                    meter={level(track, b, time)}
                  />
                </section>
              )
            })}
          </>
        )}
      </div>
    </aside>
  )
}

export function Waveform({
  track,
  time,
  seek,
}: {
  track: Track
  time: number
  seek: (n: number) => void
}) {
  const el = useRef<HTMLCanvasElement>(null)
  const duration = track.buffer.duration
  useEffect(() => {
    const canvas = el.current!
    const render = () => {
      const { width, height } = canvas.getBoundingClientRect()
      const dpr = devicePixelRatio
      canvas.width = width * dpr
      canvas.height = height * dpr
      const c = canvas.getContext('2d')!
      c.scale(dpr, dpr)
      const peaks = track.peaks
      const max = Math.max(...peaks, 0.0001)
      const count = Math.max(2, Math.floor(width / 2.55))
      c.fillStyle = '#a4a4a8'
      for (let i = 0; i < count; i++) {
        const start = Math.floor((i * peaks.length) / count),
          end = Math.max(start + 1, Math.floor(((i + 1) * peaks.length) / count))
        let sum = 0
        for (let j = start; j < end; j++) sum += peaks[j] ** 2
        const h = Math.max(1, Math.min(1, (Math.sqrt(sum / (end - start)) * 1.1) / max) * height)
        c.fillRect((i * width) / count, (height - h) * 0.5, (width / count) * 0.64, h)
      }
    }
    const ro = new ResizeObserver(render)
    ro.observe(canvas)
    render()
    return () => ro.disconnect()
  }, [track])
  const jump = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    seek(Math.max(0, Math.min(1, (e.clientX - box.x) / box.width)) * duration)
  }
  return (
    <div
      className="waveform"
      role="slider"
      aria-label="Seek track"
      tabIndex={0}
      aria-valuemin={0}
      aria-valuenow={time}
      aria-valuemax={duration}
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          e.stopPropagation()
          seek(time + (e.key === 'ArrowLeft' ? -0.5 : 0.5))
        }
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        jump(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) jump(e)
      }}
    >
      <canvas ref={el} />
      <i style={{ width: `${(100 * time) / duration}%` }} />
    </div>
  )
}

export function NumberField({
  name,
  value,
  min,
  max,
  change,
  step = 1,
  disabled = false,
}: {
  name: string
  value: number
  min: number
  max: number
  change: (v: number) => void
  step?: number
  disabled?: boolean
}) {
  const [draft, setDraft] = useState<string>()
  const commit = () => {
    if (draft && Number.isFinite(+draft)) {
      const next = Math.min(max, Math.max(min, +draft))
      if (next !== value) change(next)
    }
    setDraft(undefined)
  }
  return (
    <label className="number-field">
      {name}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={draft ?? Number(value.toFixed(3))}
        aria-label={name}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={commit}
      />
    </label>
  )
}
