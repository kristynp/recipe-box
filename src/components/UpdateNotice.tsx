type Props = {
  /** A new version has installed and is waiting. */
  ready: boolean
  onReload: () => void
}

/**
 * One quiet line when a new version is ready, with a button to switch to it. A status
 * region that is always in the page, so the line is read out when it appears; it never
 * takes focus.
 */
export function UpdateNotice({ ready, onReload }: Props) {
  return (
    <p role="status" className="update-notice">
      {ready && (
        <>
          A new version is ready.{' '}
          <button type="button" className="small-button" onClick={onReload}>
            Reload
          </button>
        </>
      )}
    </p>
  )
}
