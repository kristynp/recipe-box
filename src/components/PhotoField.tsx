import { useRef, useState, type KeyboardEvent } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import { findPhotos, searchWords, type PhotoCandidate } from '../lib/commonsPhotos'
import { needsCredit, type RecipePhoto } from '../lib/recipePhoto'
import { downloadPhoto } from '../photoImage'

const FIND_ID = 'edit-photo-find'
const CHANGE_ID = 'edit-photo-change'
const PANEL_ID = 'edit-photo-panel'
const WORDS_ID = 'edit-photo-words'
const WORDS_HINT_ID = `${WORDS_ID}-hint`
const WORDS_ERROR_ID = `${WORDS_ID}-error`
const TITLE_ID = 'edit-photo-title'

const OFFLINE = "Couldn't reach Wikimedia Commons. Check your connection and try again."
const UNAVAILABLE = "Wikimedia Commons couldn't search just now. Try again in a minute."
const NO_DOWNLOAD = "Couldn't download that photo. Check your connection and try again, or pick another."
const TOO_LARGE = "Couldn't use that photo. Try another."

type Props = {
  photo: RecipePhoto | null
  /** The recipe's title, to start the search words from. */
  recipeTitle: string
  onChange: (photo: RecipePhoto | null) => void
}

/** "CC BY 2.0, Kari Sullivan" or "CC0": the license, and the author when credit is needed. */
function licenseText(photo: { license: string; author: string }): string {
  return needsCredit(photo.license) ? `${photo.license}, ${photo.author}` : photo.license
}

/**
 * The editor's Photo section. "Find a photo" opens a small panel that searches Wikimedia
 * Commons (only when Search is pressed) and offers up to six photos; picking one downloads
 * a small copy into the recipe draft. Nothing is added without the user's choice.
 */
export function PhotoField({ photo, recipeTitle, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState('')
  const [wordsError, setWordsError] = useState('')
  const [candidates, setCandidates] = useState<PhotoCandidate[]>([])
  const [busy, setBusy] = useState(false)
  // Each message gets a new count, so a repeated message is read out again.
  const [status, setStatus] = useState({ text: '', count: 0 })
  // Only the latest search or download may change the panel (an older one may finish later).
  const latest = useRef(0)
  const focusAfterRender = useFocusAfterRender()

  function say(text: string) {
    setStatus((s) => ({ text, count: s.count + 1 }))
  }

  function openPanel() {
    latest.current++
    setOpen(true)
    setWords(searchWords(recipeTitle))
    setWordsError('')
    setCandidates([])
    setBusy(false)
    say('')
    focusAfterRender(WORDS_ID)
  }

  function closePanel() {
    latest.current++
    setOpen(false)
    setBusy(false)
    say('')
    focusAfterRender(photo ? CHANGE_ID : FIND_ID)
  }

  async function search() {
    if (busy) return
    if (searchWords(words) === '') {
      setWordsError('Enter a word or two about the dish, such as “chickpea stew”.')
      focusAfterRender(WORDS_ID)
      return
    }
    const run = ++latest.current
    setWordsError('')
    setCandidates([])
    setBusy(true)
    say('Searching Wikimedia Commons…')
    const result = await findPhotos(words)
    if (run !== latest.current) return
    setBusy(false)
    if (!result.ok) {
      say(result.error === 'offline' ? OFFLINE : UNAVAILABLE)
      return
    }
    setCandidates(result.candidates)
    const count = result.candidates.length
    say(
      count === 0
        ? 'No photos found. Try fewer or different words, such as the main ingredient.'
        : `${count} ${count === 1 ? 'photo' : 'photos'} found. Pick one to use it.`,
    )
  }

  async function pick(candidate: PhotoCandidate) {
    if (busy) return
    const run = ++latest.current
    setBusy(true)
    say('Downloading the photo…')
    const download = await downloadPhoto(candidate.thumbUrl)
    if (run !== latest.current) return
    setBusy(false)
    if (!download.ok) {
      say(download.error === 'tooLarge' ? TOO_LARGE : NO_DOWNLOAD)
      return
    }
    const { title, pageUrl, license, author } = candidate
    onChange({ dataUrl: download.dataUrl, title, pageUrl, license, author })
    setOpen(false)
    say('Photo chosen. It is saved with the recipe.')
    focusAfterRender(CHANGE_ID)
  }

  function remove() {
    onChange(null)
    say('Photo removed.')
    focusAfterRender(FIND_ID)
  }

  function onWordsKey(event: KeyboardEvent<HTMLInputElement>) {
    // Enter searches; it must not submit (and save) the recipe form around it.
    if (event.key === 'Enter') {
      event.preventDefault()
      void search()
    }
  }

  return (
    <section aria-labelledby={TITLE_ID}>
      <h3 id={TITLE_ID}>Photo</h3>
      {photo ? (
        <div className="photo-chosen">
          <img className="photo-thumb" src={photo.dataUrl} alt={photo.title} width={48} height={48} />
          <p className="meta">{licenseText(photo)}</p>
          <div className="row-actions">
            <button
              type="button"
              id={CHANGE_ID}
              className="small-button"
              aria-expanded={open}
              aria-controls={open ? PANEL_ID : undefined}
              onClick={open ? closePanel : openPanel}
            >
              Change <span className="visually-hidden">photo</span>
            </button>
            <button type="button" className="small-button" onClick={remove}>
              Remove <span className="visually-hidden">photo</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          id={FIND_ID}
          className="small-button"
          aria-expanded={open}
          aria-controls={open ? PANEL_ID : undefined}
          onClick={open ? closePanel : openPanel}
        >
          Find a photo
        </button>
      )}

      {open && (
        <div id={PANEL_ID} className="paste-panel photo-panel">
          <label htmlFor={WORDS_ID}>Search words</label>
          <p id={WORDS_HINT_ID} className="hint">
            Searching sends these words to Wikimedia Commons.
          </p>
          <div className="photo-search">
            <input
              id={WORDS_ID}
              value={words}
              autoComplete="off"
              onChange={(e) => {
                setWords(e.target.value)
                setWordsError('')
              }}
              onKeyDown={onWordsKey}
              aria-invalid={wordsError ? true : undefined}
              aria-describedby={wordsError ? `${WORDS_HINT_ID} ${WORDS_ERROR_ID}` : WORDS_HINT_ID}
            />
            <button type="button" className="small-button" onClick={() => void search()}>
              Search
            </button>
          </div>
          {wordsError && (
            <p id={WORDS_ERROR_ID} className="field-error">
              {wordsError}
            </p>
          )}
          {candidates.length > 0 && (
            <ul className="photo-grid">
              {candidates.map((candidate) => (
                <li key={candidate.pageUrl}>
                  <button type="button" className="photo-choice" onClick={() => void pick(candidate)}>
                    {/* No referrer: Commons isn't told which page shows its images. */}
                    <img src={candidate.thumbUrl} alt={candidate.title} referrerPolicy="no-referrer" />
                    <span className="photo-license">
                      <span className="visually-hidden">,</span> {candidate.license}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="row-actions paste-actions">
            <button type="button" className="small-button" onClick={closePanel}>
              Close <span className="visually-hidden">photo search</span>
            </button>
          </div>
        </div>
      )}
      <p role="status" className="photo-status">
        <span key={status.count}>{status.text}</span>
      </p>
    </section>
  )
}
