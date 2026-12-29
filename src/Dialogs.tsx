import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, Image, Video, X } from 'lucide-react'
import { dimensions, download, type Session } from './project'
import { Select } from './controls'
import { Renderer } from './renderer'

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section className="dialog-body">
        <h2>
          {title}
          <button title="Close" aria-label="Close" onClick={close}>
            <X />
          </button>
        </h2>
        {children}
      </section>
    </dialog>
  )
}

export function Keys({ close }: { close: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" close={close}>
      {Object.entries({
        'Play / pause': 'Space',
        'Restart track': 'Home',
        'Select image pad': '1 – 8',
        'Record / stop take': 'Shift + R',
        'Step back / forward': '←  →',
        'Randomize pattern': 'R',
        'Fullscreen preview': 'F',
        'Toggle trackers': 'T',
        'Undo / redo': '⌘ / Ctrl + Z / ⇧ Z',
        'Save project': '⌘ / Ctrl + S',
        'Keyboard shortcuts': '?',
      }).map(([key, value]) => (
        <div className="dialog-row" key={key}>
          {key}
          <kbd>{value}</kbd>
        </div>
      ))}
      <p>
        Drop images or a track anywhere. Drag on the preview to frame a pad. Click or paint across the
        grid to layer images on the same beat.
      </p>
    </Modal>
  )
}

export function ExportDialog({
  session,
  close,
  solo,
  time,
}: {
  session: Session
  close: () => void
  solo?: number
  time: number
}) {
  const [format, setFormat] = useState('Video')
  const [res, setRes] = useState('1080p')
  const [rate, setRate] = useState('30 fps')
  const [length, setLength] = useState('Full track')
  const [progress, setProgress] = useState(-1)
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const side = res === '1080p' ? 1920 : 1280
  const [w, h] = dimensions(session.scene.ratio, side)
  const duration = Math.min(
    session.track.buffer.duration,
    length === 'Full track' ? Infinity : parseFloat(length),
  )
  const movie = format === 'Video'
  const stop = () => {
    controller.current?.abort()
    close()
  }
  const run = async () => {
    setError('')
    try {
      if (movie) {
        setProgress(0)
        const task = new AbortController()
        controller.current = task
        const { renderVideo } = await import('./export')
        await renderVideo(session, side, parseInt(rate), duration, task.signal, setProgress)
      } else {
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        new Renderer().draw(c.getContext('2d')!, session, time, solo)
        c.toBlob((blob) => {
          if (blob) download(blob, session.name + '.png')
        })
      }
      close()
    } catch (e) {
      if (!controller.current?.signal.aborted) {
        setProgress(-1)
        setError(e instanceof Error ? e.message : 'Could not export this video.')
      }
    }
  }
  return (
    <Modal title="Export" close={stop}>
      {progress < 0 ? (
        <>
          <div className="format">
            <button aria-pressed={movie} onClick={() => setFormat('Video')}>
              <Video />
              Video
            </button>
            <button aria-pressed={!movie} onClick={() => setFormat('Still')}>
              <Image />
              Current frame
            </button>
          </div>
          <div className="dialog-row">
            Resolution
            <Select name="Resolution" value={res} values={['1080p', '720p']} onChange={setRes} />
          </div>
          {movie && (
            <>
              <div className="dialog-row">
                Frame rate
                <Select
                  name="Frame rate"
                  value={rate}
                  values={['30 fps', '60 fps']}
                  onChange={setRate}
                />
              </div>
              <div className="dialog-row">
                Duration
                <Select
                  name="Duration"
                  value={length}
                  values={['Full track', '4 seconds', '8 seconds', '16 seconds', '30 seconds']}
                  onChange={setLength}
                />
              </div>
            </>
          )}
          <p>
            {w} × {h} ·{' '}
            {movie
              ? `${duration.toFixed(2)} s from the start, with audio. Exports MP4 when supported, otherwise WebM.`
              : 'PNG image of the preview.'}
          </p>
          {error && <p role="alert">{error}</p>}
          <button className="primary" onClick={run}>
            <Download />
            {movie ? 'Render video' : 'Save frame'}
          </button>
        </>
      ) : (
        <>
          <p>
            Rendering {w} × {h} locally · {Math.floor(progress * 100)}%
          </p>
          <progress value={progress} max={1} />
          <button className="plain" onClick={stop}>
            Cancel render
          </button>
        </>
      )}
    </Modal>
  )
}
