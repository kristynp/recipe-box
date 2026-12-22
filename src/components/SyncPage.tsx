import { useEffect, useState, type FormEvent } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import type { SyncController } from '../hooks/useSync'
import { linkFromText, type TakenLink } from '../lib/phoneLink'
import type { RemovalCheck } from '../lib/sync'
import { LIST_HREF } from '../lib/route'
import {
  redactToken,
  shortList,
  statusParts,
  validateSyncForm,
  type SyncField,
  type SyncForm,
} from '../lib/syncMessages'
import { ConfirmPanel } from './ConfirmPanel'
import { InstallHelp } from './InstallHelp'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'
import { PHONE_LINK_HEADING_ID, PhoneLinkPanel } from './PhoneLinkPanel'
import { TextField } from './TextField'

const fieldId = (field: SyncField) => `sync-${field}`
/** GitHub's form for a new fine-grained personal access token. */
const NEW_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new'
const PROBLEM_ID = 'sync-problem'
const CONNECTED_ID = 'sync-connected'
const DISCONNECTED_ID = 'sync-disconnected'
const DISCONNECT_ID = 'sync-disconnect'
const DISCONNECT_QUESTION_ID = 'sync-disconnect-question'
const LINK_BUTTON_ID = 'sync-link-phone'
const PASTE_LINK_ID = 'sync-paste-link'
const REMOVALS_ID = 'sync-removals'
/** The question shown for a phone link just opened; App focuses it on arrival. */
export const LINK_QUESTION_ID = 'sync-link-question'

type Props = {
  sync: SyncController
  /** Settings from a phone link that was just opened, waiting for the user to confirm. */
  pendingLink: TakenLink | null
  /** A link pasted on this page: confirmed the same way as one opened from the address. */
  onPasteLink: (link: TakenLink) => void
  /** The phone link was used or turned down; forget it. */
  onLinkDone: () => void
}

/** The current time, updated every 30 seconds, for "Synced 5 minutes ago". */
function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/**
 * The Sync page: connect this device to a private GitHub repo, see how syncing is going,
 * link a phone, or disconnect. The sync itself lives in hooks/useSync and lib/sync.
 */
export function SyncPage({ sync, pendingLink, onPasteLink, onLinkDone }: Props) {
  const focusAfterRender = useFocusAfterRender()
  const [disconnected, setDisconnected] = useState(false)

  return (
    <section className="card editor" aria-labelledby={PAGE_HEADING_ID}>
      <p className="back">
        <a href={LIST_HREF}>All recipes</a>
      </p>
      <PageHeading>Sync</PageHeading>
      {pendingLink && (
        <LinkConfirm
          link={pendingLink}
          sync={sync}
          onDone={(connected) => {
            onLinkDone()
            focusAfterRender(connected ? CONNECTED_ID : PAGE_HEADING_ID)
          }}
        />
      )}
      {sync.connection ? (
        <Connected
          sync={sync}
          onDisconnected={() => {
            setDisconnected(true)
            focusAfterRender(DISCONNECTED_ID)
          }}
        />
      ) : (
        <>
          {disconnected && (
            <p id={DISCONNECTED_ID} tabIndex={-1} className="notice">
              Disconnected. Your recipes are still on this device and in the repository.
            </p>
          )}
          <ConnectForm sync={sync} onConnected={() => focusAfterRender(CONNECTED_ID)} />
          <PasteLinkForm
            onRead={(link) => {
              onPasteLink(link)
              focusAfterRender(LINK_QUESTION_ID)
            }}
          />
        </>
      )}
      <InstallHelp />
    </section>
  )
}

function LinkConfirm({
  link,
  sync,
  onDone,
}: {
  link: TakenLink
  sync: SyncController
  onDone: (connected: boolean) => void
}) {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const focusAfterRender = useFocusAfterRender()

  // The link opened this page: start at its question.
  useEffect(() => {
    document.getElementById(LINK_QUESTION_ID)?.focus()
  }, [])

  if (link === 'bad') {
    return (
      <div className="confirm" role="group" aria-labelledby={LINK_QUESTION_ID}>
        <p id={LINK_QUESTION_ID} className="confirm-question" tabIndex={-1}>
          This link to connect a device couldn't be read. It may be cut off. On your other device, open Sync and choose
          “Link your phone” to make a new one.
        </p>
        <div className="actions">
          <button type="button" className="button" onClick={() => onDone(false)}>
            OK
          </button>
        </div>
      </div>
    )
  }

  async function connect() {
    if (busy || link === 'bad') return
    setBusy(true)
    setProblem('')
    const result = await sync.connect(link)
    setBusy(false)
    if (result.ok) onDone(true)
    else {
      setProblem(result.message)
      focusAfterRender(PROBLEM_ID)
    }
  }

  return (
    <>
      <ConfirmPanel
        id={LINK_QUESTION_ID}
        question={`Connect this device to ${link.owner}/${link.repo}? Your recipes on this device will be copied to this repository.`}
        confirmLabel={busy ? 'Connecting…' : 'Connect'}
        cancelLabel="Cancel"
        onConfirm={() => void connect()}
        onCancel={() => onDone(false)}
      />
      {problem && (
        <p id={PROBLEM_ID} className="problem" tabIndex={-1}>
          {redactToken(problem, link.token)}
        </p>
      )}
    </>
  )
}

function RemovalList({ id, heading, ids, titles }: { id: string; heading: string; ids: string[]; titles: ReadonlyMap<string, string> }) {
  if (ids.length === 0) return null
  const names = ids.map((recipeId) => titles.get(recipeId) ?? 'A recipe whose title couldn’t be read')
  return (
    <>
      <p id={id} className="removal-heading">
        {heading}
      </p>
      <ul aria-labelledby={id} className="removal-list">
        {shortList(names).map((name, i) => (
          <li key={i}>{name}</li>
        ))}
      </ul>
    </>
  )
}

/** "Something looks wrong": which recipes a sync would remove, and keep or remove them. */
function RemovalQuestion({ check, sync }: { check: RemovalCheck; sync: SyncController }) {
  return (
    <div className="confirm" role="group" aria-labelledby={REMOVALS_ID}>
      <p id={REMOVALS_ID} className="confirm-question">
        If you didn't mean to remove these, keep them and they will be saved on this device and in the repository again.
      </p>
      <RemovalList
        id="sync-removals-local"
        heading="Would be removed from this device, since they are gone from the repository:"
        ids={check.local}
        titles={check.titles}
      />
      <RemovalList
        id="sync-removals-remote"
        heading="Would be removed from the repository, since they were deleted on this device:"
        ids={check.remote}
        titles={check.titles}
      />
      <div className="actions">
        <button type="button" className="button" onClick={sync.keepRemoved}>
          Keep them
        </button>
        <button type="button" className="button button-secondary" onClick={sync.removeAnyway}>
          Remove them
        </button>
      </div>
    </div>
  )
}

function Connected({ sync, onDisconnected }: { sync: SyncController; onDisconnected: () => void }) {
  const now = useNow()
  const [confirming, setConfirming] = useState(false)
  const [phoneLink, setPhoneLink] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const focusAfterRender = useFocusAfterRender()
  const { headline, detail } = statusParts(sync.status, sync.lastSyncedAt, now)
  const repo = sync.connection ? `${sync.connection.owner}/${sync.connection.repo}` : ''

  function openLink() {
    setPhoneLink(sync.phoneLink())
    focusAfterRender(PHONE_LINK_HEADING_ID)
  }

  function closeLink() {
    setPhoneLink(null)
    focusAfterRender(LINK_BUTTON_ID)
  }

  function disconnect() {
    if (sync.disconnect()) onDisconnected()
    else {
      setConfirming(false)
      setProblem("Couldn't forget the settings: this browser's storage may be turned off.")
      focusAfterRender(PROBLEM_ID)
    }
  }

  return (
    <>
      <p id={CONNECTED_ID} tabIndex={-1}>
        This device syncs with the repository <strong>{repo}</strong>.
      </p>
      <p className="sync-status">
        <span role="status">{sync.redact(headline)}</span>
        {detail && ` ${sync.redact(detail)}`}
      </p>
      {sync.status.kind === 'error' && sync.status.error.kind === 'manyRemovals' && (
        <RemovalQuestion check={sync.status.error} sync={sync} />
      )}
      <div className="actions">
        <button type="button" className="button" onClick={sync.syncNow}>
          Sync now
        </button>
        {!phoneLink && (
          <button id={LINK_BUTTON_ID} type="button" className="button button-secondary" onClick={openLink}>
            Link your phone
          </button>
        )}
      </div>
      {phoneLink && <PhoneLinkPanel link={phoneLink} onDone={closeLink} />}
      <div className="delete-area">
        {confirming ? (
          <ConfirmPanel
            id={DISCONNECT_QUESTION_ID}
            question="Disconnect this device? The token and sync settings will be forgotten here. Your recipes stay on this device and in the repository."
            confirmLabel="Disconnect"
            cancelLabel="Stay connected"
            onConfirm={disconnect}
            onCancel={() => {
              setConfirming(false)
              focusAfterRender(DISCONNECT_ID)
            }}
          />
        ) : (
          <button
            id={DISCONNECT_ID}
            type="button"
            className="button button-secondary"
            onClick={() => {
              setConfirming(true)
              focusAfterRender(DISCONNECT_QUESTION_ID)
            }}
          >
            Disconnect
          </button>
        )}
        {problem && (
          <p id={PROBLEM_ID} className="problem" tabIndex={-1}>
            {sync.redact(problem)}
          </p>
        )}
      </div>
    </>
  )
}

/**
 * Connecting with a link copied on another device, for a phone app that can't open a
 * scanned link itself (an iPhone Home Screen app). The field is a password field and is
 * cleared once read, so the token in the link isn't shown.
 */
function PasteLinkForm({ onRead }: { onRead: (link: TakenLink) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const focusAfterRender = useFocusAfterRender()

  function read(event: FormEvent) {
    event.preventDefault()
    const link = linkFromText(text)
    setText('')
    if (link === 'bad') {
      setError(
        "That isn't a link to connect a device, or it was cut off. On your other device, open Sync, choose “Link your phone”, then “Copy link”, and paste it here.",
      )
      focusAfterRender(PASTE_LINK_ID)
      return
    }
    setError('')
    onRead(link)
  }

  return (
    <form noValidate onSubmit={read} className="paste-link">
      <h3>Or paste a link from your other device</h3>
      <TextField
        id={PASTE_LINK_ID}
        label="Link to connect this device"
        hint="On your other device, open Sync, choose “Link your phone”, then “Copy link”."
        type="password"
        value={text}
        onChange={(v) => {
          setText(v)
          setError('')
        }}
        error={error}
        ignorePasswordManagers
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
      <div className="actions">
        <button type="submit" className="button button-secondary">
          Read link
        </button>
      </div>
    </form>
  )
}

const EMPTY_FORM: SyncForm = { owner: '', repo: '', token: '' }

function ConnectForm({ sync, onConnected }: { sync: SyncController; onConnected: () => void }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<SyncField, string>>>({})
  const [problem, setProblem] = useState('')
  const [checking, setChecking] = useState(false)
  const focusAfterRender = useFocusAfterRender()

  function setField(field: SyncField, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
  }

  async function connect(event: FormEvent) {
    event.preventDefault()
    if (checking) return
    setProblem('')
    const checked = validateSyncForm(form)
    if (!checked.ok) {
      setErrors(Object.fromEntries(checked.errors.map((e) => [e.field, e.message])))
      focusAfterRender(fieldId(checked.errors[0].field))
      return
    }
    setErrors({})
    setChecking(true)
    const result = await sync.connect(checked.value)
    setChecking(false)
    if (result.ok) {
      onConnected()
      return
    }
    // The token typed here isn't saved yet, so it is redacted directly.
    const message = redactToken(result.message, checked.value.token)
    if (result.field) {
      setErrors({ [result.field]: message })
      focusAfterRender(fieldId(result.field))
    } else {
      setProblem(message)
      focusAfterRender(PROBLEM_ID)
    }
  }

  return (
    <>
      <p>
        Keep the same recipes on your phone and laptop by saving them in a private GitHub repository that you own. Your
        recipes go only to that repository. The token that lets this app use it is kept only in this browser.
      </p>
      <h3>Make a token on GitHub</h3>
      <ol className="steps-list">
        <li>
          <a href={NEW_TOKEN_URL}>Open GitHub's new fine-grained token page</a> (sign in if asked). Or, on GitHub, open
          Settings, then Developer settings, then Personal access tokens, then Fine-grained tokens, and choose “Generate
          new token”.
        </li>
        <li>
          Name the token (say, “Recipe Box on my phone”) and set it to expire in 90 days. GitHub emails you before it
          expires; then make a new one the same way, and disconnect and connect again with it.
        </li>
        <li>Under Repository access, choose “Only select repositories” and pick your private recipes repository.</li>
        <li>Under Repository permissions, set Contents to “Read and write”.</li>
        <li>Generate the token, copy it and paste it below.</li>
      </ol>
      <form noValidate onSubmit={(e) => void connect(e)}>
        <TextField
          id={fieldId('owner')}
          label="Owner"
          hint="The GitHub user name the repository belongs to."
          value={form.owner}
          onChange={(v) => setField('owner', v)}
          error={errors.owner}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <TextField
          id={fieldId('repo')}
          label="Repository"
          hint="A private repository, such as recipe-box-data."
          value={form.repo}
          onChange={(v) => setField('repo', v)}
          error={errors.repo}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <TextField
          id={fieldId('token')}
          label="Token"
          hint="Kept only in this browser, on this device. Don't save it in a password manager; it's only for this app."
          type="password"
          value={form.token}
          onChange={(v) => setField('token', v)}
          error={errors.token}
          ignorePasswordManagers
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        {problem && (
          <p id={PROBLEM_ID} className="problem" tabIndex={-1}>
            {sync.redact(problem)}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="button">
            {checking ? 'Checking…' : 'Connect'}
          </button>
        </div>
        <p role="status" className="meta">
          {checking ? 'Checking access to the repository…' : ''}
        </p>
      </form>
    </>
  )
}
