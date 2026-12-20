import { useEffect, useState } from 'react'
import { QrCode } from './QrCode'

export const PHONE_LINK_HEADING_ID = 'phone-link-heading'
const LINK_TEXT_ID = 'phone-link-text'
const WARNING_ID = 'phone-link-warning'

type Props = {
  /** The link that connects a phone; it holds the token. */
  link: string
  onDone: () => void
}

/**
 * The open "Link your phone" panel: a QR code of the link, and the same link as text under
 * a disclosure. It holds the token, so it is shown only while this panel is open, and it
 * closes when the page is hidden (another tab, the phone locked) as well as on Done.
 */
export function PhoneLinkPanel({ link, onDone }: Props) {
  const [copyStatus, setCopyStatus] = useState({ text: '', count: 0 })

  useEffect(() => {
    function onHidden() {
      if (document.visibilityState === 'hidden') onDone()
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [onDone])

  async function copy() {
    let text = 'Link copied.'
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      text = "Couldn't copy. Select the link and copy it instead."
    }
    setCopyStatus((s) => ({ text, count: s.count + 1 }))
  }

  return (
    <section className="phone-link" aria-labelledby={PHONE_LINK_HEADING_ID}>
      <h3 id={PHONE_LINK_HEADING_ID} tabIndex={-1}>
        Link your phone
      </h3>
      <div id={WARNING_ID} className="warning">
        <p>
          <strong>Anyone who scans this can read and change your recipes. Only show it to your own phone.</strong>
        </p>
        <p>
          The link holds your token, so use a token that expires (say, in 90 days). If the link is ever shared, revoke
          the token on GitHub (Settings, Developer settings, Fine-grained tokens) and make a new one.
        </p>
      </div>
      <p>On your phone, point the camera at this code and open the link it finds. The phone then asks to connect.</p>
      <QrCode text={link} label="QR code to connect your phone" />
      <div className="actions">
        <button type="button" className="button button-secondary" onClick={() => void copy()}>
          Copy link
        </button>
        <p role="status" className="meta">
          <span key={copyStatus.count}>{copyStatus.text}</span>
        </p>
      </div>
      <p className="hint">
        On an iPhone, a scanned code opens in Safari, so scanning connects Recipe Box in Safari. Recipe Box added to the
        Home Screen keeps its own storage, apart from Safari: to connect it, choose Copy link here, then on the iPhone
        open Recipe Box from the Home Screen, go to Sync, and paste the link under “Or paste a link from your other
        device”. (Copying on a Mac and pasting on an iPhone needs both signed in to the same Apple Account, with
        Handoff on.)
      </p>
      <details>
        <summary>Show the link as text</summary>
        <label htmlFor={LINK_TEXT_ID}>Link to connect a phone</label>
        <textarea
          id={LINK_TEXT_ID}
          className="link-text"
          readOnly
          rows={4}
          value={link}
          spellCheck={false}
          aria-describedby={WARNING_ID}
        />
      </details>
      <div className="actions">
        <button type="button" className="button" onClick={onDone}>
          Done
        </button>
      </div>
    </section>
  )
}
