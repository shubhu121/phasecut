import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  ChevronDown,
  Circle,
  Download,
  File,
  FolderOpen,
  Focus,
  Images,
  ImagePlus,
  Keyboard,
  Maximize,
  Minimize,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  Repeat2,
  RotateCcw,
  Save,
  Share2,
  SkipBack,
  Square,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { loadTrack, Transport } from './audio'
import {
  dimensions,
  emptyPad,
  maxEvents,
  newSequence,
  openProject,
  picture,
  position,
  ratios,
  sample,
  saveProject,
  shuffle,
  writeSteps,
  type Pad,
  type Scene,
  type Session,
  type TakeEvent,
} from './project'
import { Renderer } from './renderer'
import { addEvent, performanceAt } from './performance'
import { readPreset, remix } from './presets'
import { Share } from './Share'
import { Inspector, Select, timecode, two, Waveform } from './controls'
import { Timeline, type Mode } from './Timeline'
import { ExportDialog, Keys, Modal } from './Dialogs'
import './style.css'
import './timeline.css'

const transport = new Transport()
const renderer = new Renderer()
const root = createRoot(document.getElementById('root')!)

function Editor({ initial }: { initial: Session }) {
  const [session, set] = useState(initial)
  const { track, scene, pads, sequence } = session
  const [mode, view] = useState<Mode>('Sequencer')
  const [recording, setRecording] = useState(false)
  const recordKey = useRef('')
  const [selected, select] = useState(0)
  const [solo, focus] = useState<number>()
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [loop, setLoop] = useState(true)
  const [volume, setVolume] = useState(80)
  const previousVolume = useRef(80)
  const [full, setFull] = useState(false)
  const [menu, setMenu] = useState(false)
  const [dialog, show] = useState<'export' | 'keys' | 'rename' | 'share' | null>(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [dragging, drag] = useState(false)
  const [size, resize] = useState(1440)
  const preview = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const current = useRef(session)
  const past = useRef<Session[]>([])
  const future = useRef<Session[]>([])
  const group = useRef('')
  const groupEnd = useRef(0)
  const imageInput = useRef<HTMLInputElement>(null)
  const audioInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const importAt = useRef(0)
  const origin = useRef({ x: 0, y: 0 })
  const { step, pattern: index, beat } = position(session, time)
  const pattern = sequence.patterns[index].steps
  const performanceState = performanceAt(session, beat)
  const lit = performanceState.hit == null ? pattern[step] : 1 << performanceState.hit
  const [width, height] = dimensions(scene.ratio, size)
  const duration = track.buffer.duration
  const pad = pads[selected]
  const close = () => show(null)

  const edit = useCallback((patch: Partial<Session>, key = '') => {
    const before = current.current
    if (
      !key ||
      key !== group.current ||
      (key !== recordKey.current && performance.now() > groupEnd.current)
    ) {
      past.current.push(before)
      if (past.current.length > 36) past.current.shift()
    }
    group.current = key
    groupEnd.current = performance.now() + 650
    future.current = []
    const next = { ...before, ...patch }
    current.current = next
    set(next)
    if (
      patch.sequence ||
      patch.take ||
      patch.takeEnabled != null ||
      patch.pads?.some((p, i) => p.muted !== before.pads[i].muted)
    )
      focus(undefined)
  }, [])
  const capture = useCallback(
    (event: TakeEvent) => {
      const before = current.current
      if (before.take.length >= maxEvents) {
        setMessage('Take limit reached. Stop and edit or clear the take.')
        return
      }
      const beat = Math.round(((transport.time * before.scene.bpm) / 60) * 10000) / 10000
      const take = addEvent(before.take, { ...event, beat }, before.scene.bpm / 1800)
      edit({ take, takeEnabled: true }, recordKey.current)
      setTime(transport.time)
    },
    [edit],
  )
  const change = (patch: Partial<Pad>, key?: string) => {
    if (recording) {
      const { name, src, image, muted, ...style } = patch
      capture({ kind: 'fx', beat: 0, pad: selected, change: style })
      return
    }
    edit({ pads: pads.map((p, i) => (i === selected ? { ...p, ...patch } : p)) }, key && selected + key)
    if (!playing) focus(selected)
  }
  const configure = (s: Partial<Scene>, key?: string) => {
    if (recording) {
      const { ratio, bpm, clock, ...change } = s
      if (Object.keys(change).length) capture({ kind: 'scene', beat: 0, change })
      return
    }
    edit({ scene: { ...scene, ...s } }, key)
  }
  const choose = useCallback(
    (i: number) => {
      select(i)
      if (recordKey.current && current.current.pads[i].image) {
        capture({ kind: 'hit', pad: i, beat: 0, duration: 1 })
      }
      if (!transport.playing) focus(i)
    },
    [capture],
  )
  const seek = (t: number) => {
    transport.seek(track, t)
    setTime(transport.time)
    focus(undefined)
  }
  const finishTake = useCallback(() => {
    if (!recordKey.current) return
    recordKey.current = ''
    group.current = ''
    setRecording(false)
    transport.loop(loop)
  }, [loop])
  const pause = () => {
    transport.pause()
    finishTake()
    setTime(transport.time)
    setPlaying(false)
  }
  const toggle = () => {
    if (transport.playing) {
      pause()
      return
    }
    focus(undefined)
    transport.play(track)
    setPlaying(true)
  }
  const record = () => {
    if (recording) {
      pause()
      return
    }
    view('Take')
    focus(undefined)
    recordKey.current = 'take' + performance.now()
    setRecording(true)
    if (!session.takeEnabled) edit({ takeEnabled: true }, recordKey.current)
    transport.loop(false)
    if (!transport.playing) transport.play(track)
    setPlaying(true)
  }
  const replay = () => {
    if (!session.takeEnabled) edit({ takeEnabled: true })
    seek(0)
    if (!playing) toggle()
  }
  const monitor = (value: number) => {
    if (value > 0) previousVolume.current = value
    transport.setVolume(value / 100)
    setVolume(value)
  }
  const reset = () => {
    pause()
    seek(0)
    select(0)
    setMenu(false)
  }
  const history = (redo = false) => {
    if (recording) return
    const next = (redo ? future : past).current.pop()
    if (!next) return
    if (next.track !== track) reset()
    ;(redo ? past : future).current.push(session)
    current.current = next
    set(next)
    focus(undefined)
    group.current = ''
  }
  const fullscreen = async () => {
    if (full) {
      if (document.fullscreenElement) await document.exitFullscreen()
      setFull(false)
    } else {
      setFull(true)
      try {
        await panel.current?.requestFullscreen?.()
      } catch {
        setFull(true)
      }
    }
  }
  const handle = async (text: string, task: () => Promise<void>, error: string) => {
    setMenu(false)
    setBusy(text)
    try {
      await task()
    } catch {
      setMessage(error)
    } finally {
      setBusy('')
    }
  }
  const open = (file: File) =>
    handle(
      'Opening project',
      async () => {
        const next = await openProject(file)
        reset()
        edit(next)
      },
      'Could not read this Phasecut project.',
    )
  const save = () => handle('Saving project', () => saveProject(session), 'Could not save project.')
  const apply = useCallback(
    async (url: string) => {
      try {
        const preset = await readPreset(url)
        if (recordKey.current) return false
        const next = remix(current.current, preset)
        transport.pause()
        transport.seek(next.track, 0)
        setPlaying(false)
        setTime(0)
        select(0)
        view('Sequencer')
        show((dialog) => (dialog === 'share' ? null : dialog))
        edit(next)
        setMessage('Preset applied · Replace the images or audio to remix')
        return true
      } catch {
        return false
      }
    },
    [edit],
  )
  const importFiles = async (files: File[], index = selected) => {
    if (!files.length) return
    const project = files.find((f) => f.name.endsWith('.phasecut'))
    if (project) return open(project)
    const audio = files.find(
      (f) => f.type.startsWith('audio/') || /\.(mp3|wav|aac|m4a|flac|ogg)$/i.test(f.name),
    )
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (!audio && !images.length) {
      setMessage('Choose an image, audio file, or .phasecut project.')
      return
    }
    await handle(
      audio ? 'Analyzing track' : 'Loading images',
      async () => {
        const items = await Promise.all(images.slice(0, 8).map(picture))
        const nextTrack = audio ? await loadTrack(audio) : null
        const nextPads = pads.slice()
        items.forEach((item, j) => {
          const k = (index + j) % 8
          nextPads[k] = { ...pads[k], ...item, x: 0, y: 0, muted: false }
        })
        if (nextTrack) reset()
        const seed = items.length && !sequence.patterns.some((p) => p.steps.some(Boolean))
        edit({
          pads: nextPads,
          ...(seed ? { sequence: writeSteps(sequence, index, shuffle(nextPads)) } : {}),
          ...(nextTrack ? { track: nextTrack, scene: { ...scene, bpm: nextTrack.tempo } } : {}),
        })
        if (items.length) choose(index)
        if (images.length > 8) setMessage('Loaded the first eight images.')
      },
      'Could not decode media. Try JPG, PNG, MP3 or WAV.',
    )
  }
  const pickImages = (i: number) => {
    if (recording) return
    importAt.current = i
    imageInput.current?.click()
  }

  useEffect(() => {
    const load = () => {
      if (!location.hash.startsWith('#preset=')) return
      void apply(location.href).then((ok) => {
        if (!ok) setMessage('Could not apply this preset link.')
      })
    }
    load()
    window.addEventListener('hashchange', load)
    return () => window.removeEventListener('hashchange', load)
  }, [apply])
  useEffect(() => {
    if (!message) return
    const id = setTimeout(() => setMessage(''), 4000)
    return () => clearTimeout(id)
  }, [message])
  useEffect(() => {
    const onFull = () => setFull(!!document.fullscreenElement)
    const outside = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('fullscreenchange', onFull)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('fullscreenchange', onFull)
      document.removeEventListener('pointerdown', outside)
    }
  }, [])
  useLayoutEffect(() => {
    const fit = () => {
      const node = stage.current!
      const [w, h] = dimensions(scene.ratio)
      const scale = Math.min(node.clientWidth / w, node.clientHeight / h)
      const c = preview.current!
      c.style.width = `${w * scale}px`
      c.style.height = `${h * scale}px`
      resize(Math.min(1920, Math.max(640, Math.round(1920 * scale * devicePixelRatio))))
    }
    const ro = new ResizeObserver(fit)
    ro.observe(stage.current!)
    fit()
    return () => ro.disconnect()
  }, [scene.ratio])
  useLayoutEffect(() => {
    renderer.draw(preview.current!.getContext('2d', { alpha: false })!, session, time, solo)
  }, [session, time, solo, width, height])
  useEffect(() => {
    if (!playing) return
    let id = 0
    const update = () => {
      setTime(transport.time)
      if (transport.playing) id = requestAnimationFrame(update)
      else {
        finishTake()
        setPlaying(false)
      }
    }
    update()
    return () => cancelAnimationFrame(id)
  }, [playing, finishTake])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        dialog ||
        busy ||
        (e.target instanceof HTMLElement && e.target.matches('input:not([type=range]),select,textarea'))
      )
        return
      const cmd = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (cmd && k === 'z') history(e.shiftKey)
      else if (cmd && k === 's') {
        if (!recording) void save()
      } else if (cmd || e.altKey) return
      else if (k === ' ') toggle()
      else if (k === 'home') seek(0)
      else if (k === 'r' && e.shiftKey) {
        if (!e.repeat) record()
      } else if (k === 'r' && !recording) edit({ sequence: writeSteps(sequence, index, shuffle(pads)) })
      else if (k === 'f') void fullscreen()
      else if (k === 't') configure({ trackers: !performanceState.scene.trackers })
      else if (k === 'escape') {
        setMenu(false)
        if (full) void fullscreen()
      } else if (k === '?' && !full) show('keys')
      else if (/^[1-8]$/.test(k)) choose(+k - 1)
      else if ((k === 'arrowleft' || k === 'arrowright') && !(e.target instanceof HTMLInputElement)) {
        const dir = k === 'arrowleft' ? -1 : 1
        const div = ['1/16', '1/8', '1/4', '1/2', '1 bar'].indexOf(scene.clock)
        if (div >= 0) seek(time + ((dir * 60) / scene.bpm) * 2 ** (div - 2))
        else {
          const hits = track.beats[scene.clock as keyof typeof track.beats].hits
          seek(
            dir === 1
              ? (hits.find((t) => t > time + 0.001) ?? duration)
              : (hits.findLast((t) => t < time - 0.001) ?? 0),
          )
        }
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return (
    <main
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        if (!busy && !dialog && !recording) drag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) drag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        drag(false)
        if (!busy && !dialog && !recording) {
          const id = (e.target as HTMLElement).closest<HTMLElement>('[data-pad]')?.dataset.pad
          void importFiles(Array.from(e.dataTransfer.files), id == null ? selected : Number(id))
        }
      }}
    >
      <header>
        <div className="brand">
          <img src="./mark.svg" alt="" />
          Phasecut
        </div>
        <span className="divider" />
        <div className="project" ref={menuRef}>
          <button
            className="project-name"
            disabled={recording}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <span>{session.name}</span>
            <ChevronDown />
          </button>
          {menu && (
            <div className="menu">
              <button
                onClick={() => {
                  reset()
                  edit({
                    ...initial,
                    name: 'Untitled',
                    pads: pads.map(() => emptyPad()),
                    sequence: newSequence(),
                  })
                }}
              >
                <File />
                New project
              </button>
              <button
                onClick={() => {
                  setMenu(false)
                  projectInput.current?.click()
                }}
              >
                <FolderOpen />
                Open project
              </button>
              <button
                onClick={() => {
                  setMenu(false)
                  show('rename')
                }}
              >
                <Pencil />
                Rename
              </button>
              <button onClick={save}>
                <Save />
                Save project
              </button>
              <button
                onClick={() => {
                  reset()
                  edit(initial)
                }}
              >
                <RotateCcw />
                Restore demo
              </button>
            </div>
          )}
        </div>
        <div className="history">
          <button
            title="Undo (Ctrl Z)"
            aria-label="Undo"
            disabled={recording || !past.current.length}
            onClick={() => history()}
          >
            <Undo2 />
          </button>
          <button
            title="Redo (Ctrl Shift Z)"
            aria-label="Redo"
            disabled={recording || !future.current.length}
            onClick={() => history(true)}
          >
            <Redo2 />
          </button>
        </div>
        <div className="spacer" />
        <button
          className="keys"
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          onClick={() => show('keys')}
        >
          <Keyboard />
        </button>
        <span className="divider end" />
        <button
          className="plain share"
          disabled={recording}
          aria-label="Share preset"
          title="Share preset"
          onClick={() => show('share')}
        >
          <Share2 />
          <span>Share</span>
        </button>
        <button
          className="plain save"
          disabled={recording}
          onClick={save}
          title="Save project (Ctrl S)"
        >
          <Save />
          <span>Save</span>
        </button>
        <button
          className="primary"
          onClick={() => {
            pause()
            show('export')
          }}
        >
          <Download />
          Export
        </button>
      </header>
      <div className="workspace">
        <aside className="bank">
          <div className="section-heading">
            <Images />
            <h2>Image pads</h2>
            <div className="spacer" />
            <span className="count">{pads.filter((p) => p.image).length} / 8</span>
          </div>
          <div className="pads">
            {pads.map((p, i) => (
              <div className={`pad ${p.muted ? 'muted' : ''}`} key={i} data-pad={i}>
                <button
                  className="pic"
                  aria-label={`Pad ${i + 1}: ${p.name}`}
                  aria-pressed={selected === i}
                  onClick={() => {
                    choose(i)
                    if (!p.src && !recording) pickImages(i)
                  }}
                  onDoubleClick={() => {
                    if (p.src) pickImages(i)
                  }}
                  title={`${p.name} · ${p.src ? 'Double-click to replace' : 'Load image'}`}
                >
                  {p.src ? <img src={p.src} alt="" draggable="false" /> : <Plus />}
                  <span>{two(i + 1)}</span>
                  {playing && p.src && !p.muted && (lit & (1 << i)) !== 0 && <i />}
                </button>
                {p.src && !recording && (
                  <button
                    className="remove"
                    title="Remove image"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => {
                      edit({
                        pads: pads.map((item, j) => (j === i ? emptyPad() : item)),
                        sequence: {
                          ...sequence,
                          patterns: sequence.patterns.map((p) => ({
                            ...p,
                            steps: p.steps.map((v) => v & ~(1 << i)),
                          })),
                        },
                        take: session.take.filter((e) => !('pad' in e) || e.pad !== i),
                      })
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button
            className="import"
            disabled={recording}
            title="Replace up to 8 images starting at the selected pad"
            onClick={() => pickImages(selected)}
          >
            <ImagePlus />
            Import images
          </button>
        </aside>
        <div ref={panel} className={`preview ${full ? 'fullscreen' : ''}`}>
          <div className="section-heading">
            <Monitor />
            <h2>Preview</h2>
            <div className="spacer" />
            <Select
              name="Aspect ratio"
              disabled={recording}
              value={scene.ratio}
              values={ratios}
              onChange={(ratio) => configure({ ratio })}
            />
            <button
              title="Toggle trackers (T)"
              aria-label="Frame trackers"
              aria-pressed={performanceState.scene.trackers}
              onClick={() => configure({ trackers: !performanceState.scene.trackers })}
            >
              <Focus />
            </button>
            <span className="divider" />
            <button aria-label="Fullscreen preview" title="Fullscreen (F)" onClick={fullscreen}>
              <Maximize />
            </button>
          </div>
          <div className="screen">
            <div ref={stage} className="stage">
              <canvas
                width={width}
                height={height}
                ref={preview}
                aria-label="Live visualizer"
                onPointerDown={(e) => {
                  if (full || (!recording && (playing || !pad.image))) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  const base = recording ? performanceState.pan : pad
                  origin.current = {
                    x: e.clientX - base.x * e.currentTarget.clientWidth,
                    y: e.clientY - base.y * e.currentTarget.clientHeight,
                  }
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                  const clamp = (v: number) => Math.min(0.75, Math.max(-0.75, v))
                  const point = {
                    x: clamp((e.clientX - origin.current.x) / e.currentTarget.clientWidth),
                    y: clamp((e.clientY - origin.current.y) / e.currentTarget.clientHeight),
                  }
                  if (recording) capture({ kind: 'pan', beat: 0, ...point })
                  else if (!playing) change(point, 'move')
                }}
                onDoubleClick={() => {
                  if (!playing) change({ x: 0, y: 0, zoom: 0 })
                }}
              />
              {!pads.some((p) => p.image) && !full && (
                <button className="empty" onClick={() => pickImages(0)}>
                  <ImagePlus />
                  Drop images here
                </button>
              )}
            </div>
          </div>
          {full && (
            <div className="floating">
              <button title="Play or pause" onClick={toggle}>
                {playing ? <Pause /> : <Play />}
              </button>
              <button title="Exit fullscreen" onClick={fullscreen}>
                <Minimize />
              </button>
            </div>
          )}
        </div>
        <Inspector
          {...{ change, configure, time, track }}
          pad={recording ? performanceState.pads[selected] : pad}
          scene={recording ? performanceState.scene : scene}
          index={selected}
        />
      </div>
      <div className="transport">
        <div className="play-group">
          <button aria-label="Restart" title="Restart (Home)" onClick={() => seek(0)}>
            <SkipBack fill="currentColor" />
          </button>
          <button
            className="primary play"
            title={`${playing ? 'Pause' : 'Play'} (Space)`}
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={toggle}
          >
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          <button
            className={`record-trigger ${recording ? 'active' : ''}`}
            aria-label={recording ? 'Finish recording' : 'Record performance'}
            title={recording ? 'Stop recording (Shift R)' : 'Record performance (Shift R)'}
            aria-pressed={recording}
            onClick={record}
          >
            {recording ? <Square fill="currentColor" /> : <Circle fill="currentColor" />}
          </button>
          <button
            aria-pressed={loop}
            disabled={recording}
            aria-label="Loop"
            title="Loop track"
            onClick={() => {
              transport.loop(!loop)
              setLoop(!loop)
            }}
          >
            <Repeat2 />
          </button>
        </div>
        <div className="time">
          <span>{timecode(time)}</span>
          <span>{timecode(duration)}</span>
        </div>
        <span className="divider" />
        <button
          className="track"
          disabled={recording}
          aria-label="Import audio"
          title={`${track.file.name} · Replace audio`}
          onClick={() => audioInput.current?.click()}
        >
          <AudioLines />
          <span>{track.file.name}</span>
          <Upload />
        </button>
        <Waveform {...{ time, track, seek }} />
        <label className="tempo">
          <input
            key={scene.bpm}
            disabled={recording}
            aria-label="Tempo"
            type="number"
            defaultValue={scene.bpm}
            min={30}
            max={300}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const bpm = Number(e.target.value)
              if (bpm >= 30 && bpm <= 300) configure({ bpm })
              else e.target.value = String(scene.bpm)
            }}
          />
          BPM
        </label>
        <span className="divider" />
        <div className="volume">
          <button
            title={volume ? 'Mute' : 'Unmute'}
            aria-label={volume ? 'Mute' : 'Unmute'}
            onClick={() => monitor(volume ? 0 : previousVolume.current)}
          >
            {volume ? <Volume2 /> : <VolumeX />}
          </button>
          <input
            type="range"
            aria-label="Volume"
            min="0"
            max="100"
            value={volume}
            style={{ '--value': `${volume}%` } as CSSProperties}
            onChange={(e) => monitor(+e.target.value)}
          />
        </div>
      </div>
      <Timeline
        {...{ session, edit, selected, choose, time, mode, view, seek, record, recording, replay }}
      />
      <input
        hidden
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          void importFiles(Array.from(e.target.files ?? []), importAt.current)
          e.target.value = ''
        }}
      />
      <input
        hidden
        ref={audioInput}
        type="file"
        accept="audio/*"
        onChange={(e) => {
          void importFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <input
        hidden
        ref={projectInput}
        type="file"
        accept=".phasecut"
        onChange={(e) => {
          if (e.target.files?.[0]) void open(e.target.files[0])
          e.target.value = ''
        }}
      />
      {dialog === 'keys' && <Keys close={close} />}
      {dialog === 'share' && <Share {...{ session, apply, close }} />}
      {dialog === 'export' && <ExportDialog {...{ session, time, solo, close }} />}
      {dialog === 'rename' && (
        <Modal title="Rename project" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (name) {
                edit({ name })
                close()
              }
            }}
          >
            <input
              type="text"
              name="name"
              aria-label="Project name"
              defaultValue={session.name}
              required
              maxLength={80}
            />
            <button className="primary">Rename</button>
          </form>
        </Modal>
      )}
      {(dragging || busy) && <div className="drop">{busy || 'Drop images, audio or a project'}</div>}
      {message && (
        <div className="toast" role="alert">
          {message}
        </div>
      )}
    </main>
  )
}

root.render(
  <div className="loader">
    <img src="./mark.svg" alt="Loading Phasecut" />
  </div>,
)
sample()
  .then((initial) => root.render(<Editor initial={initial} />))
  .catch(() =>
    root.render(
      <div className="loader">
        Could not load the demo. <button onClick={() => location.reload()}>Reload</button>
      </div>,
    ),
  )
