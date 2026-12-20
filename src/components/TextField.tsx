import type { InputHTMLAttributes } from 'react'

type Props = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  /** A short hint shown under the label. */
  hint?: string
  error?: string
  /** Asks password managers (1Password, LastPass) not to offer to save or fill this field. */
  ignorePasswordManagers?: boolean
} & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'inputMode' | 'autoComplete' | 'spellCheck' | 'autoCapitalize'
>

/** A labelled text input with an optional hint and error, both tied to the input. */
export function TextField({
  id,
  label,
  value,
  onChange,
  hint,
  error,
  ignorePasswordManagers = false,
  ...inputProps
}: Props) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...(ignorePasswordManagers ? { 'data-1p-ignore': '', 'data-lpignore': 'true' } : {})}
        {...inputProps}
      />
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  )
}
