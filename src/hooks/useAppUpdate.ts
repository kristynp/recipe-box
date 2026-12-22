import { useEffect, useRef, useState } from 'react'
import { SKIP_WAITING } from '../lib/serviceWorker'

/** The parts of navigator.serviceWorker this hook uses. */
export type WorkerContainer = Pick<ServiceWorkerContainer, 'register' | 'controller' | 'addEventListener'>

/** Looking for a new version when the app is shown again happens at most this often. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000

type Options = {
  /** The browser's service workers, or null for none (development builds, old browsers). */
  container?: WorkerContainer | null
  /** Where the app is served from ("/recipe-box/"): the worker's folder and scope. */
  base?: string
  reload?: () => void
}

function browserContainer(): WorkerContainer | null {
  return import.meta.env.PROD && 'serviceWorker' in navigator ? navigator.serviceWorker : null
}

/**
 * Registers the service worker (production builds only) and reports when a new version
 * has installed and is waiting. It never reloads on its own, so nothing is lost while
 * editing: `reload` (the "Reload" button) lets the new version take over, then reloads once.
 */
export function useAppUpdate({
  container = browserContainer(),
  base = import.meta.env.BASE_URL,
  reload = () => window.location.reload(),
}: Options = {}): { ready: boolean; reload: () => void } {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  const reloading = useRef(false)

  useEffect(() => {
    if (!container) return
    let stopped = false
    let registration: ServiceWorkerRegistration | null = null
    // Registering looks for a new version too, so the first check counts from now.
    let lastCheck = Date.now()

    // A worker waiting on the very first visit can't happen (the first one takes over at
    // once); with no controller this is a first install, not an update.
    function offer(worker: ServiceWorker) {
      if (!stopped && container?.controller) setWaiting(worker)
    }
    function onUpdateFound() {
      const worker = registration?.installing
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') offer(worker)
      })
    }
    // An app left open for days (common for a home-screen app) looks for a new version
    // when it is shown again, at most once an hour.
    function onVisible() {
      if (document.visibilityState !== 'visible' || !navigator.onLine || !registration) return
      if (Date.now() - lastCheck < UPDATE_CHECK_MS) return
      lastCheck = Date.now()
      registration.update().catch(() => {})
    }

    container
      .register(`${base}sw.js`, { scope: base })
      .then((reg) => {
        if (stopped) return
        registration = reg
        if (reg.waiting) offer(reg.waiting)
        reg.addEventListener('updatefound', onUpdateFound)
      })
      // Without a worker the app still works online; there is nothing to tell the user.
      .catch(() => {})
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      registration?.removeEventListener('updatefound', onUpdateFound)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [container, base])

  function applyUpdate() {
    if (reloading.current) return
    reloading.current = true
    // Already taken over (say, from another tab): its files are in place, so just reload.
    if (!container || !waiting || waiting.state !== 'installed') {
      reload()
      return
    }
    const worker = waiting
    let done = false
    function reloadOnce() {
      if (done) return
      done = true
      reload()
    }
    container.addEventListener('controllerchange', reloadOnce, { once: true })
    // If the new version fails to take over (a newer one replaced it), there will be no
    // controllerchange: reload anyway, as the user asked, rather than leave the button dead.
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') reloadOnce()
    })
    worker.postMessage(SKIP_WAITING)
  }

  return { ready: waiting !== null, reload: applyUpdate }
}
