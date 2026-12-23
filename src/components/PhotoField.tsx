import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import { findPhotos, searchWords, type PhotoCandidate } from '../lib/commonsPhotos'
import { isOwnPhoto, needsCredit, type CommonsPhoto, type RecipePhoto } from '../lib/recipePhoto'
import { downloadPhoto, preparePhoto, type PrepareResult } from '../photoImage'

const FIND_ID = 'edit-photo-find'
const UPLOAD_ID = 'edit-photo-upload'
/** "Upload a photo" inside the panel that Change opens. */
const UPLOAD_AGAIN_ID = 'edit-photo-upload-again'
const CHANGE_ID = 'edit-photo-change'
const PANEL_ID = 'edit-photo-panel'
const WORDS_ID = 'edit-photo-words'
const WORDS_HINT_ID = `${WORDS_ID}-hint`
const WORDS_ERROR_ID = `${WORDS_ID}-error`
const TITLE_ID = 'edit-photo-title'
const STATUS_ID = 'edit-photo-status'

const OFFLINE = "Couldn't reach Wikimedia Commons. Check your connection and try again."
const UNAVAILABLE = "Wikimedia Commons couldn't search just now. Try again in a minute."
const NO_DOWNLOAD = "Couldn't download that photo. Check your connection and try again, or pick another."
const TOO_LARGE = "Couldn't use that photo. Try another."
const CHOSEN = 'Photo chosen. It is saved with the recipe.'
/** Said when the panel is opened or closed while an upload is still being prepared. */
const NOT_USED = 'Photo not used.'

/** What to say when an uploaded photo can't be used. */
const UPLOAD_ERRORS: Record<Exclude<PrepareResult, { ok: true }>['error'], string> = {
  notImage: "That file isn't a photo. Choose a JPEG or PNG image.",
  tooBig: 'That photo is over 25 MB. Choose a smaller one.',
  unreadable: "Couldn't read that photo. Try a JPEG or PNG.",
  tooLarge: TOO_LARGE,
}

type Props = {
  photo: RecipePhoto | null
  /** The recipe's title, to start the search words from. */
  recipeTitle: string
  onChange: (photo: RecipePhoto | null) => void
}

/** "CC BY 2.0, Kari Sullivan" or "CC0": the license, and the author when credit is needed. */
function licenseText(photo: CommonsPhoto): string {
  return needsCredit(photo.license) ? `${photo.license}, ${photo.author}` : photo.license
}

/**
 * The editor's Photo section. "Upload a photo" opens the device's file picker (on a phone,
 * the camera or photo library); the chosen file is made into a small square JPEG on the
 * device. "Find a photo" opens a small panel that searches Wikimedia Commons (only when
 * Search is pressed) and offers up to six photos; picking one downloads a small copy. With
 * a photo, Change opens that panel with "Upload a photo" at its top. The photo goes into the
 * recipe draft; nothing is added without the user's choice.
 */
export function PhotoField({ photo, recipeTitle, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState('')
  const [wordsError, setWordsError] = useState('')
  const [candidates, setCandidates] = useState<PhotoCandidate[]>([])
  const [busy, setBusy] = useState(false)
  // Each message gets a new count, so a repeated message is read out again.
  const [status, setStatus] = useState({ text: '', count: 0 })
  // True while the status shows why an upload failed; the Upload buttons point to it then.
  const [uploadFailed, setUploadFailed] = useState(false)
  // Only the latest search, download or upload may change the panel (an older one may finish later).
  const latest = useRef(0)
  // The run number of the upload being prepared, or 0 when none is.
  const uploading = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const focusAfterRender = useFocusAfterRender()

  function say(text: string, isUploadError = false) {
    setStatus((s) => ({ text, count: s.count + 1 }))
    setUploadFailed(isUploadError)
  }

  /**
   * Stops any search, download or upload in progress: its result is ignored when it comes.
   * True if that dropped an upload being prepared, so the user can be told.
   */
  function stopWork(): boolean {
    const droppedUpload = uploading.current !== 0 && uploading.current === latest.current
    latest.current++
    uploading.current = 0
    setBusy(false)
    return droppedUpload
  }

  function openPanel() {
    const droppedUpload = stopWork()
    setOpen(true)
    setWords(searchWords(recipeTitle))
    setWordsError('')
    setCandidates([])
    say(droppedUpload ? NOT_USED : '')
    // From Change, the panel starts with "Upload a photo"; from "Find a photo", the search.
    focusAfterRender(photo ? UPLOAD_AGAIN_ID : WORDS_ID)
  }

  function closePanel() {
    const droppedUpload = stopWork()
    setOpen(false)
    say(droppedUpload ? NOT_USED : '')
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
    say(CHOSEN)
    focusAfterRender(CHANGE_ID)
  }

  function chooseFile() {
    fileInput.current?.click()
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Cleared, so choosing the same file again (say, after an error) still counts as a choice.
    event.target.value = ''
    if (!file) return
    const run = ++latest.current
    uploading.current = run
    setBusy(true)
    say('Preparing photo…')
    const prepared = await preparePhoto(file)
    if (run !== latest.current) return
    uploading.current = 0
    setBusy(false)
    if (!prepared.ok) {
      say(UPLOAD_ERRORS[prepared.error], true)
      return
    }
    onChange({ source: 'own', dataUrl: prepared.dataUrl })
    setOpen(false)
    say(CHOSEN)
    focusAfterRender(CHANGE_ID)
  }

  function remove() {
    stopWork()
    onChange(null)
    say('Photo removed.')
    focusAfterRender(UPLOAD_ID)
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
      {/* Out of sight and out of the tab order: the "Upload a photo" buttons open it. */}
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => void upload(e)} />
      {photo ? (
        <div className="photo-chosen">
          <img
            className="photo-thumb"
            src={photo.dataUrl}
            alt={isOwnPhoto(photo) ? 'Your photo' : photo.title}
            width={48}
            height={48}
          />
          {/* An own photo has no license or author to show. */}
          {!isOwnPhoto(photo) && <p className="meta">{licenseText(photo)}</p>}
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
        <div className="row-actions">
          <button
            type="button"
            id={UPLOAD_ID}
            className="small-button"
            onClick={chooseFile}
            aria-describedby={uploadFailed ? STATUS_ID : undefined}
          >
            Upload a photo
          </button>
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
        </div>
      )}

      {open && (
        <div id={PANEL_ID} className="paste-panel photo-panel">
          {photo && (
            <div className="row-actions photo-upload-again">
              <button
                type="button"
                id={UPLOAD_AGAIN_ID}
                className="small-button"
                onClick={chooseFile}
                aria-describedby={uploadFailed ? STATUS_ID : undefined}
              >
                Upload a photo
              </button>
            </div>
          )}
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
      <p id={STATUS_ID} role="status" className="photo-status">
        <span key={status.count}>{status.text}</span>
      </p>
    </section>
  )
}
