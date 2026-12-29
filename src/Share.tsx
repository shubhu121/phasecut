import { useEffect, useState } from 'react'
import { Check, Copy, Link2 } from 'lucide-react'
import { Modal } from './Dialogs'
import { presetURL } from './presets'
import type { Session } from './project'

export function Share({
  session,
  apply,
  close,
}: {
  session: Session
  apply: (url: string) => Promise<boolean>
  close: () => void
}) {
  const [include, setInclude] = useState(false)
  const [paste, setPaste] = useState(false)
  const [value, setValue] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setLink('')
    setError('')
    setCopied(false)
    if (!paste)
      void presetURL(session, include)
        .then((url) => {
          if (alive) setLink(url)
        })
        .catch((e) => {
          if (alive) setError(e.message)
        })
    return () => {
      alive = false
    }
  }, [include, session, paste])
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setError('Select the link above and copy it manually.')
    }
  }
  return (
    <Modal title="Share preset" close={close}>
      <div className="format">
        <button aria-pressed={!paste} onClick={() => setPaste(false)}>
          <Link2 />
          Create link
        </button>
        <button aria-pressed={paste} onClick={() => setPaste(true)}>
          Apply link
        </button>
      </div>
      {paste ? (
        <>
          <p>
            Keep your images and audio. Replace the arrangement, effects, titles and take with a preset.
            You can undo this.
          </p>
          <input
            type="text"
            className="preset-link"
            aria-label="Paste preset link"
            value={value}
            placeholder="Paste a Phasecut link"
            onChange={(e) => setValue(e.target.value)}
          />
          <button
            className="primary"
            disabled={!value.trim()}
            onClick={async () => {
              if (await apply(value)) close()
              else setError('This preset link is invalid or incomplete.')
            }}
          >
            Apply preset
          </button>
        </>
      ) : (
        <>
          <p>
            Share patterns, section names, timing, colors and effects. Links open with the demo media.
            Your files, filenames and performance stay private.
          </p>
          {session.sequence.titles.length > 0 && (
            <label className="include">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => {
                  setLink('')
                  setInclude(e.target.checked)
                }}
              />
              Include title text and cues
            </label>
          )}
          <input
            type="text"
            className="preset-link"
            aria-label="Preset link"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <button className="primary" disabled={!link} onClick={copy}>
            {copied ? (
              <>
                <Check />
                Copied
              </>
            ) : (
              <>
                <Copy />
                Copy link
              </>
            )}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
