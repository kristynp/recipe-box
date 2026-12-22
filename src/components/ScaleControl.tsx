import { useId, useState } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import { formatAmount } from '../lib/amount'
import {
  nextScale,
  originalScale,
  scaleAnnouncement,
  scaledNote,
  type Scale,
} from '../lib/scale'

type Props = {
  /** The recipe's own servings (null scales by a multiplier instead). */
  servings: number | null
  scale: Scale
  onChange: (scale: Scale) => void
}

/** The value between − and +: "6", or "2×" (read as "2 times"). */
function ScaleValue({ scale }: { scale: Scale }) {
  if ('servings' in scale) return <span className="scale-value">{scale.servings}</span>
  const amount = formatAmount(scale.times)
  return (
    <span className="scale-value">
      <span aria-hidden="true">{amount}×</span>
      <span className="visually-hidden">{amount} times</span>
    </span>
  )
}

/**
 * A compact stepper for how much to make: "Servings − 6 +", or "Scale − 2× +" for a recipe
 * without servings. When scaled, a short note and Reset follow on their own line ("Scaled
 * from 4 servings  Reset"), so Reset sits beside what it undoes. Changes are announced
 * politely; focus stays on the button pressed (Reset, which then goes away, hands focus
 * to +).
 */
export function ScaleControl({ servings, scale, onChange }: Props) {
  const id = useId()
  const focusAfterRender = useFocusAfterRender()
  const [announcement, setAnnouncement] = useState('')
  const byServings = 'servings' in scale
  const down = nextScale(servings, scale, -1)
  const up = nextScale(servings, scale, 1)
  const note = scaledNote(servings, scale)

  function change(next: Scale | null) {
    if (!next) return
    onChange(next)
    setAnnouncement(scaleAnnouncement(servings, next))
  }

  function reset() {
    change(originalScale(servings))
    focusAfterRender(`${id}-up`)
  }

  return (
    <div className="scale">
      <div className="scale-stepper" role="group" aria-labelledby={`${id}-label`}>
        <span id={`${id}-label`} className="scale-label">
          {byServings ? 'Servings' : 'Scale'}
        </span>
        <button
          type="button"
          className="small-button scale-button"
          aria-label={byServings ? 'Fewer servings' : 'Scale down'}
          aria-disabled={down === null}
          onClick={() => change(down)}
        >
          −
        </button>
        <ScaleValue scale={scale} />
        <button
          id={`${id}-up`}
          type="button"
          className="small-button scale-button"
          aria-label={byServings ? 'More servings' : 'Scale up'}
          aria-disabled={up === null}
          onClick={() => change(up)}
        >
          +
        </button>
      </div>
      {note && (
        <p className="scale-note">
          <span id={`${id}-note`}>{note}</span>
          <button
            type="button"
            className="small-button"
            aria-describedby={`${id}-note`}
            onClick={reset}
          >
            Reset
          </button>
        </p>
      )}
      <span role="status" className="visually-hidden">
        {announcement}
      </span>
    </div>
  )
}
