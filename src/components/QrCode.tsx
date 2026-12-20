import { useEffect, useState } from 'react'
import { qrPath } from '../lib/qrSvg'

type Props = { text: string; label: string }

type Drawn = { text: string; size: number; path: string } | { text: string; failed: true }

/**
 * A QR code for `text`, dark on white with a four-module quiet zone. The QR library is
 * loaded only when a code is first shown, so it isn't part of the app's first load.
 */
export function QrCode({ text, label }: Props) {
  const [drawn, setDrawn] = useState<Drawn | null>(null)

  useEffect(() => {
    let live = true
    import('uqr')
      .then(({ encode }) => {
        const { data, size } = encode(text, { ecc: 'L', border: 4 })
        if (live) setDrawn({ text, size, path: qrPath(data) })
      })
      .catch(() => {
        if (live) setDrawn({ text, failed: true })
      })
    return () => {
      live = false
    }
  }, [text])

  if (!drawn || drawn.text !== text) return <p className="qr-placeholder">Making the code…</p>
  if ('failed' in drawn) {
    return <p className="problem">Couldn't make the QR code. Use the link as text, below.</p>
  }
  return (
    <svg
      className="qr"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${drawn.size} ${drawn.size}`}
      width="256"
      height="256"
      shapeRendering="crispEdges"
    >
      <rect width={drawn.size} height={drawn.size} fill="#ffffff" />
      <path d={drawn.path} fill="#000000" />
    </svg>
  )
}
